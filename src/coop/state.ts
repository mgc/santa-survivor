import { initialTuning, readTuning, type TuningDoc } from './tuning.ts'
import { rulesFor, santaStats } from '../game/tuning.ts'
import { duskDuration, isCampaignDays } from '../game/campaign.ts'
import { Counter } from '@automerge/automerge'
import {
  fallWithLoad,
  isSaw,
  carried,
  newCannon,
  resting,
  seatCrew,
  type Load,
} from '../game/cannon-body.ts'
import { ingredientIds, isPriorityDrop, isHat, type Ingredient } from '../game/items.ts'
import { continueFromLobby, newElf, pin, stopAt, type Elf } from '../game/player.ts'
import { bedStep } from '../game/interior.ts'
import { animalHole, icePose, type IceHole } from '../game/ice.ts'
import { healthScale, type Corpse, type Enemy, type Sled, type World } from '../game/world.ts'
import { awardCrown } from '../game/wearables.ts'
import { emptyStats, totals, type Stats, type Total } from '../game/stats.ts'
import type { Shift } from '../game/shift.ts'
import { match, toysOutsideMill } from '../game/orders.ts'
import { strike } from '../game/damage.ts'
import { hangingTargets, patches, selectValley, stickTrees } from '../game/yard.ts'
import { isMapSeed } from '../game/map-seed.ts'
import { syncBarrels } from '../game/drops.ts'
import { dismount, seatRiders, syncStacks } from '../game/hauling.ts'
import { atRest, newHorse, seatHorse, type Horse } from '../game/horse.ts'
import type { HorseSlot } from '../game/mounts.ts'
import { crowTrial, practiceDuration } from '../game/duel.ts'
import { positionForPractice } from '../game/practice.ts'

// The document is a projection of the simulation. In particular, a running
// clock, pose, aim or animation cannot create an Automerge history entry.
function member({
  id,
  i,
  connected,
  ready,
  sleepRound,
  hand,
  pack,
  footwear,
  armor,
  hp,
  on,
  sled,
  pushing,
  hitAt,
  healAt,
  iceExit,
  underIcicle,
  jamAt,
  drinkAt,
  drink,
  tryOn,
  bowRequest,
  swiftUntil,
  jumpUntil,
  strongUntil,
  cocktailUntil,
  quickUntil,
  trap,
  knock,
}: Elf) {
  return {
    id,
    i,
    connected,
    ready,
    sleepRound,
    hand,
    pack,
    footwear,
    armor,
    hp,
    on,
    sled,
    pushing,
    hitAt,
    healAt,
    iceExit,
    underIcicle,
    jamAt,
    drinkAt,
    drink,
    tryOn,
    bowRequest,
    swiftUntil,
    jumpUntil,
    strongUntil,
    cocktailUntil,
    quickUntil,
    trap,
    knock,
  }
}
function parkedLoad<T extends Load>({ motion, ...record }: T) {
  return record
}
function parkedHorse({ motion, ...record }: Horse) {
  return record
}
function shared(s: World) {
  const {
    now,
    serial,
    players,
    stats,
    defeated,
    enemies,
    corpses,
    flashes,
    blood,
    stock,
    sleds,
    horse,
    secondHorse,
    cannon,
    presents,
    saws,
    barrels,
    deadline,
    orders,
    parked,
    delivered,
    tuning,
    ...fields
  } = s
  // A day's progress is derived from the set of staged serials. Concurrent
  // hand-ins cannot overwrite the same order line or count one parcel twice.
  const lines = orders.map((o) => ({ ...o }))
  const unsettled = s.phase === 'working' || s.phase === 'clearing'
  if (unsettled)
    for (const toy of parked) {
      const line = lines.find((o) => o.day === toy.forDay && o.kind === toy.kind)
      if (line) line.done--
    }
  return {
    ...fields,
    // Campaign wildlife can be harvested. Key each animal separately so
    // concurrent kills converge and removing one body leaves the rest alone.
    corpses: Object.fromEntries(
      corpses
        .filter((body) => !s.drill && body.kind !== 'minion')
        .map((body) => [body.kind + ':' + body.id, body]),
    ),
    cannon: cannon && parkedLoad(cannon),
    presents: Object.fromEntries(Object.values(presents).map((box) => [box.id, parkedLoad(box)])),
    saws: Object.fromEntries(Object.values(saws).map((c) => [c.id, parkedLoad(c)])),
    horse: horse && parkedHorse(horse),
    ...(secondHorse && { secondHorse: parkedHorse(secondHorse) }),
    deadline: s.drill ? 0 : deadline,
    orders: lines,
    delivered: unsettled ? delivered - parked.length : delivered,
    parked: Object.fromEntries(parked.map((t) => [t.id, t])),
    // Store base HP so a contested hat can only double the winning elf's health.
    players: Object.fromEntries(
      Object.entries(players).map(([id, p]) => {
        const q = member(p)
        q.hp /= healthScale(s, p)
        return [id, q]
      }),
    ),
    sleds: sleds.map(({ id, cargo, riders, pusher, unloadedAt, hitched, crashAt }) => ({
      id,
      cargo,
      riders,
      pusher,
      unloadedAt,
      ...(crashAt !== undefined && { crashAt }),
      ...(hitched && { hitched }),
    })),
    barrels: barrels.map((b) =>
      b.carrier
        ? { id: b.id, carrier: b.carrier, explosive: b.explosive, explodeAt: b.explodeAt }
        : b,
    ),
  }
}
type Shared = ReturnType<typeof shared>
type LegacyHole = Omit<IceHole, 'openedAt'> & { exit?: Elf['iceExit'] }
type Counts<T> = { [K in keyof T]: Counter }

// Automerge counters are integers. A boosted hit can deal a half-point.
// Keep those halves additive too, without changing the units of older saves.
type DamageCounters = { damage?: Counter; halfHits?: Counter }
function damageCounters(amount: number) {
  return { damage: new Counter(Math.floor(amount)), halfHits: new Counter(2 * (amount % 1)) }
}
function addDamage(row: DamageCounters, amount: number) {
  const whole = Math.floor(amount)
  if (!row.damage) row.damage = new Counter(whole)
  else if (whole) row.damage.increment(whole)
  if (amount === whole) return
  if (row.halfHits) row.halfHits.increment(1)
  else row.halfHits = new Counter(1)
}
function totalDamage(row: DamageCounters) {
  return (row.damage?.value ?? 0) + (row.halfHits?.value ?? 0) / 2
}
// Older rooms can be missing counters added after their campaign began.
type StatCounters = Pick<Stats, 'i' | 'ride'> & Partial<Record<Total, Counter>> & DamageCounters
type Creature = Pick<Enemy, 'id' | 'kind' | 'maxHp'> & {
  // Initial approach only. Until the first motion packet arrives, a new
  // coordinator must not mistake every forest animal for a yard threat.
  spawn?: Pick<Enemy, 'x' | 'z' | 'readyAt' | 'raider'>
  damage: Counter
  halfHits?: Counter
  felled?: boolean
  // The last hit from each source breaks ties when merged damage kills a bear.
  hits?: Record<string, number>
}
export type GameDoc = TuningDoc & {
  // Lets Patchwork recognize a room and offer the package that opens it.
  // Rooms saved by earlier builds don't have it.
  '@patchwork'?: { type: 'santa-survivor'; suggestedImportUrl?: string }
  version: 1
  // Wall time of the last coordinator check-in. Older rooms lack this hint.
  activeAt?: number
  // Keep existing seat holds on their original wall-clock deadlines across a handoff.
  reservedUntil?: Record<string, number>
  coordinator: string
  world: Shared
  stock: Counts<World['stock']>
  // A shot may land on the coordinator while its owner swings locally.
  // Counters merge both contributions even when they have the same author.
  stats?: Record<string, StatCounters>
  // A hand-picked cone or icicle goes straight into a bundle and has no loose ID.
  cuts?: { source: string; id?: number; available: number }[]
  harvested?: Record<string, boolean>
  enemies: Record<string, Creature>
  owners: Record<string, string>
  placed: Record<string, { x: number; z: number; yaw: number }>
  calendar: ReturnType<Shift['calendar']>
}
function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v))
}
function creature(e: Enemy): Creature {
  return {
    id: e.id,
    kind: e.kind,
    maxHp: e.maxHp,
    spawn: { x: e.x, z: e.z, readyAt: e.readyAt, ...(e.raider && { raider: true }) },
    ...damageCounters(e.maxHp - e.hp),
    ...(e.kind === 'bear' && { hits: {} }),
  }
}
function counters(stock: World['stock']) {
  return Object.fromEntries(ingredientIds.map((k) => [k, new Counter(stock[k])])) as Record<
    Ingredient,
    Counter
  >
}
function statCounters(row: Stats) {
  const counts: StatCounters = { i: row.i, ride: row.ride, ...damageCounters(row.damage) }
  for (const key of totals) if (key !== 'damage') counts[key] = new Counter(row[key])
  return counts
}

function readStats(doc: GameDoc, world: Shared) {
  const stats: World['stats'] = {}
  if (doc.stats) {
    for (const [id, stored] of Object.entries(doc.stats)) {
      const row = emptyStats(stored.i)
      for (const key of totals)
        row[key] = key === 'damage' ? totalDamage(stored) : (stored[key]?.value ?? 0)
      row.ride = stored.ride
      stats[id] = row
    }
  } else if (world.phase !== 'waiting' && !world.trial) {
    // Rooms saved before results have no history for earlier shifts.
    for (const p of Object.values(world.players)) stats[p.id] = emptyStats(p.i)
  }
  return stats
}

function holders(s: World) {
  const owners: Record<string, string> = {}
  for (const p of Object.values(s.players))
    for (const item of [p.hand, p.footwear, p.armor, ...p.pack]) if (item) owners[item.id] = p.id
  return owners
}
function campaignState(game: Shift) {
  const s = game.s
  return {
    world: plain(shared(s)),
    stock: counters(s.stock),
    stats: Object.fromEntries(Object.entries(s.stats).map(([id, row]) => [id, statCounters(row)])),
    cuts: [],
    harvested: {},
    calendar: game.calendar(),
    placed: Object.fromEntries(s.sleds.map(({ id, x, z, yaw }) => [id, { x, z, yaw }])),
    enemies: Object.fromEntries(s.enemies.map((e) => [e.id, creature(e)])),
    owners: holders(s),
  }
}
export function createDoc(game: Shift, id: string, packageUrl?: string): GameDoc {
  return {
    '@patchwork': {
      type: 'santa-survivor',
      ...(packageUrl && { suggestedImportUrl: packageUrl }),
    },
    version: 1,
    ...initialTuning(game.s.tuning),
    coordinator: id,
    reservedUntil: {},
    ...campaignState(game),
  }
}

// Diff plain snapshots outside the expensive Automerge proxy. Edit only the
// affected properties; preserving list identities lets concurrent pushes merge.
type Edit = (doc: GameDoc) => void
type Values = Record<string, unknown>
function diff(before: unknown, after: unknown, path: string[], edits: Edit[]) {
  if (before === after) return
  const at = (doc: GameDoc, keys: string[]) =>
    keys.reduce<Values>((p, k) => p[k] as Values, doc as unknown as Values)
  if (Array.isArray(before) && Array.isArray(after)) {
    // Sleds, defenses and birds keep their relative order. Edit surviving
    // rows in place so motion, damage or a trap reset can't reinsert an
    // object another peer has just removed.
    const list = path[1]
    if (path.length === 2 && (list === 'sleds' || list === 'crows' || list === 'defenses')) {
      let next = 0
      for (const row of before) {
        const index = next
        if (row.id === after[index]?.id) {
          diff(row, after[index], [...path, String(index)], edits)
          next++
        } else
          edits.push((doc) => {
            doc.world[list].splice(index, 1)
          })
      }
      if (next < after.length)
        edits.push((doc) => {
          doc.world[list].push(...after.slice(next))
        })
      return
    }
    let start = 0,
      end = 0
    const n = Math.min(before.length, after.length)
    while (start < n && JSON.stringify(before[start]) === JSON.stringify(after[start])) start++
    if (start === before.length && start === after.length) return
    while (
      end < n - start &&
      JSON.stringify(before.at(-1 - end)) === JSON.stringify(after.at(-1 - end))
    )
      end++
    edits.push((doc) =>
      (at(doc, path) as unknown as unknown[]).splice(
        start,
        before.length - start - end,
        ...after.slice(start, after.length - end),
      ),
    )
  } else if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    !Array.isArray(before) &&
    !Array.isArray(after) &&
    (!('id' in before) || ('id' in after && before.id === after.id))
  ) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)]))
      diff((before as Values)[k], (after as Values)[k], [...path, k], edits)
  } else {
    edits.push((doc) => {
      const parent = at(doc, path.slice(0, -1)),
        key = path.at(-1)!
      if (after === undefined) delete parent[key]
      else parent[key] = after
    })
  }
}

function hitchSlot(hitched: NonNullable<Sled['hitched']>): HorseSlot {
  return hitched === true ? 'horse' : hitched
}

// A concurrent insertion into the last seat can leave three claims. Use
// Automerge's converged list order for riders and its single pusher value
// for the handles. Both ends of an attachment must still agree.
function readSleds(
  s: World,
  rows: Shared['sleds'],
  placed: GameDoc['placed'],
  horseMoved: Record<HorseSlot, boolean>,
) {
  const sleds: World['sleds'] = []
  for (const row of rows) {
    let v = sleds.find((q) => q.id === row.id)
    if (!v) {
      const prev = s.sleds.find((q) => q.id === row.id)
      const parked =
        (row.hitched && horseMoved[hitchSlot(row.hitched)]) ||
        prev?.hitched !== row.hitched ||
        prev?.crashAt !== row.crashAt
      v = {
        vx: 0,
        vz: 0,
        ...placed[row.id],
        ...(!parked && prev),
        ...row,
        riders: [],
        pusher: '',
        cargo: [],
      }
      // Break conflicting hitch claims in list order, independently for
      // each horse. A second pair of runners can travel alongside the first.
      if (v.hitched) {
        const h = s[hitchSlot(v.hitched)]
        if (!h || h.tamedAt === null || sleds.some((q) => q.hitched === row.hitched))
          delete v.hitched
      }
      sleds.push(v)
    }
    // A room saved by an earlier build can already contain a split sled.
    for (const item of row.cargo) if (!v.cargo.some((q) => q.id === item.id)) v.cargo.push(item)
    const valid = (p: Elf | undefined) => p?.connected && p.hp > 0 && p.sled === row.id
    const pusher = s.players[row.pusher]
    if (!v.hitched && !v.pusher && valid(pusher) && pusher.pushing) v.pusher = row.pusher
    for (const id of row.riders) {
      const p = s.players[id]
      if (valid(p) && !p.pushing && v.riders.length < 2 && !v.riders.includes(id)) v.riders.push(id)
    }
  }
  s.sleds = sleds
  for (const p of Object.values(s.players)) {
    if (!p.sled && !p.pushing) continue
    const v = sleds.find((q) => q.id === p.sled)
    if (!v || !(p.pushing ? v.pusher === p.id : v.riders.includes(p.id))) dismount(s, p)
  }
  for (const v of sleds) seatRiders(s, v)
}

export class Projection {
  private previous!: Shared
  private encoded = ''
  private encodedTuning = ''
  private excessDrops: number[] = []
  private excessOutput: number[] = []
  private stock!: World['stock']
  private stats!: World['stats']
  private remaining!: World['patches']
  private health!: Map<number, number>
  private pendingKills = new Map<number, Enemy | Corpse>()
  private owners!: Record<string, string>
  private calendar!: GameDoc['calendar']
  remember(game: Shift, world = plain(shared(game.s)), encoded = '') {
    this.encoded = encoded
    this.previous = world
    // Keep the resolved supply separate from the raw document counts
    // that may still need to be repaired after two simultaneous shots.
    this.remaining = world.patches
    this.stock = { ...game.s.stock }
    this.stats = plain(game.s.stats)
    this.health = new Map(game.s.enemies.map((e) => [e.id, e.hp]))
    this.owners = holders(game.s)
    this.calendar = game.calendar()
  }

  changes(game: Shift): Edit[] {
    const s = game.s,
      edits: Edit[] = []
    // Merged nonlethal hits need a final strike. A guest's lethal hit
    // already recorded the fall, so only the crown transfer remains.
    if (game.coordinator && s.round === this.previous.round)
      for (const [id, animal] of this.pendingKills) {
        if ('hp' in animal) {
          const source = { x: animal.x, z: animal.z, owner: animal.hitBy }
          strike(s, animal, animal.hp, source)
        } else awardCrown(s, animal)
        edits.push((doc) => {
          doc.enemies[id].felled = true
        })
      }
    if (game.coordinator || s.round !== this.previous.round) this.pendingKills.clear()
    if (s.phase === 'waiting' && s.round !== this.previous.round) {
      // Replace the campaign together so in-flight pickups, stock changes
      // and restart requests stay on the old objects. Keep room metadata.
      const fresh = campaignState(game)
      this.excessDrops = []
      this.excessOutput = []
      this.remember(game, fresh.world)
      return [(doc) => Object.assign(doc, fresh)]
    }
    const draft = shared(s)
    const fresh = draft.round !== this.previous.round
    for (const p of Object.values(draft.players)) {
      const old = this.previous.players[p.id]
      // Passive regeneration runs locally. Damage and deliberate healing are shared.
      if (
        !fresh &&
        old &&
        old.hp > 0 &&
        p.hp >= old.hp &&
        old.hitAt === p.hitAt &&
        old.healAt === p.healAt &&
        old.jamAt === p.jamAt &&
        old.drinkAt === p.drinkAt
      )
        p.hp = old.hp
    }
    // An early guest pickup publishes the hand immediately. Writing null
    // over the running job could erase the coordinator's next paid job.
    // Keep the document baseline until the coordinator settles the claim.
    if (!game.coordinator && this.previous.mill.running && !draft.mill.running && !fresh) {
      draft.mill = { ...draft.mill, running: this.previous.mill.running }
      draft.made = this.previous.made
    }
    // Poses and the clock usually change without changing this projection.
    // Reuse the detached copy on an exact match. diff then skips the whole
    // world by identity, while counters and the calendar still run below.
    // remember() on a remote read invalidates the key, including repairs.
    const encoded = JSON.stringify(draft)
    const next: Shared = encoded === this.encoded ? this.previous : JSON.parse(encoded)
    // Two killing blows can concurrently create the same key. If the
    // second creation arrives after the first body was collected, its
    // addition survives a map deletion. Remember the claim until dawn.
    if (!fresh && next !== this.previous && this.previous.corpses) {
      for (const key in this.previous.corpses)
        if (!next.corpses[key])
          edits.push((doc) => {
            if (!doc.harvested) doc.harvested = {}
            doc.harvested[key] = true
          })
    }
    // Replace the whole collection each round so a shot sent concurrently
    // with a reset stays on the old map, even if it was empty here.
    if (fresh) {
      // Dawn reuses crow IDs. Give the new day its own map so
      // a late hit cannot put yesterday's bird back on the snow.
      if (next.phase === 'working') {
        edits.push((doc) => {
          doc.world.corpses = next.corpses
          doc.harvested = {}
        })
        this.previous.corpses = next.corpses
      }
      edits.push((doc) => {
        doc.world.arrows = next.arrows
        doc.world.cannon = next.cannon
        doc.world.presents = next.presents
        doc.world.presentCrafts = next.presentCrafts
        doc.world.saws = next.saws
        doc.world.horse = next.horse
        if (next.secondHorse) doc.world.secondHorse = next.secondHorse
        else if (doc.world.secondHorse) delete doc.world.secondHorse
      })
      this.previous.arrows = next.arrows
      this.previous.cannon = next.cannon
      this.previous.presents = next.presents
      this.previous.presentCrafts = next.presentCrafts
      this.previous.saws = next.saws
      this.previous.horse = next.horse
      if (next.secondHorse) this.previous.secondHorse = next.secondHorse
      else delete this.previous.secondHorse
    }
    // A practice retry reuses the crow IDs. Give the new flock its
    // own list so a last shot from the previous round can't hit it.
    if (fresh && crowTrial(next.trial?.kind)) {
      edits.push((doc) => {
        doc.world.crows = next.crows
      })
      this.previous.crows = next.crows
    }
    // A fresh reader needs matching endpoints at the last horse checkpoint.
    // Between checkpoints the pair travels together in motion packets.
    for (const { id, x, z, yaw, hitched, crashAt } of s.sleds) {
      const prev = this.previous.sleds.find((v) => v.id === id)
      const slot = hitched && hitchSlot(hitched)
      const checkpoint = slot && (fresh || this.previous[slot]?.revision !== next[slot]?.revision)
      if (!prev || prev.hitched !== hitched || prev.crashAt !== crashAt || checkpoint)
        edits.push((doc) => {
          doc.placed[id] = { x, z, yaw }
        })
    }
    for (const { id } of this.previous.sleds)
      if (!s.sleds.some((v) => v.id === id))
        edits.push((doc) => {
          delete doc.placed[id]
        })
    // Each extraction creates a uniquely numbered loose piece. Keep its ID
    // after pickup so two first cuts can't overwrite the same sparse count.
    if (fresh && next.phase === 'working' && next.day === 1) {
      edits.push((doc) => {
        doc.cuts = []
        // A last hit in the old game cannot crown a player on replay.
        doc.world.crowns = next.crowns
      })
      this.previous.crowns = next.crowns
    } else {
      const picked = new Map<string, number>()
      for (const { id } of hangingTargets) {
        const used = this.remaining[id] - next.patches[id]
        if (used > 0) picked.set(id, used)
      }
      for (const { source, item } of next.dropped) {
        if (!source || this.remaining[source] === next.patches[source]) continue
        if (this.previous.dropped.some((d) => d.item.id === item.id)) continue
        const available = this.remaining[source] ?? stickTrees.get(source)!.capacity
        if (picked.has(source)) picked.set(source, picked.get(source)! - 1)
        edits.push((doc) => {
          if (!doc.cuts) doc.cuts = []
          doc.cuts.push({ source, id: item.id, available })
        })
      }
      for (const [source, count] of picked) {
        const available = this.remaining[source]
        if (count > 0)
          edits.push((doc) => {
            if (!doc.cuts) doc.cuts = []
            for (let i = 0; i < count; i++) doc.cuts.push({ source, available })
          })
      }
    }
    // Remove contested final pieces before applying edits indexed against
    // the accepted drops. Concurrent removals target the same list entries.
    for (const i of this.excessDrops)
      edits.push((doc) => {
        doc.world.dropped.splice(i, 1)
      })
    this.excessDrops = []
    for (const i of this.excessOutput)
      edits.push((doc) => {
        doc.world.mill.output.splice(i, 1)
      })
    this.excessOutput = []
    diff(this.previous, next, ['world'], edits)
    if (game.coordinator) diff(this.calendar, game.calendar(), ['calendar'], edits)
    diff(this.owners, holders(s), ['owners'], edits)
    for (const k of ingredientIds) {
      const delta = s.stock[k] - this.stock[k]
      if (delta) edits.push((doc) => doc.stock[k].increment(delta))
    }
    for (const [id, row] of Object.entries(s.stats)) {
      const old = this.stats[id]
      if (!old) {
        const counts = statCounters(row)
        edits.push((doc) => {
          doc.stats ??= {}
          doc.stats[id] = counts
        })
        continue
      }
      for (const key of totals) {
        const delta = row[key] - old[key]
        if (delta)
          edits.push((doc) => {
            const counts = doc.stats![id]
            if (key === 'damage') return addDamage(counts, delta)
            const counter = counts[key]
            if (counter) counter.increment(delta)
            else counts[key] = new Counter(delta)
          })
      }
      if (old.ride < row.ride)
        edits.push((doc) => {
          doc.stats![id].ride = row.ride
        })
    }
    if (fresh)
      edits.push((doc) => {
        doc.enemies = Object.fromEntries(s.enemies.map((e) => [e.id, creature(e)]))
      })
    else
      for (const e of s.enemies) {
        const hp = this.health.get(e.id)
        if (hp === undefined)
          edits.push((doc) => {
            doc.enemies[e.id] = creature(e)
          })
        else if (hp > e.hp) {
          const fall = !e.hp && e.kind === 'bear' && !game.coordinator && next.corpses['bear:' + e.id]
          // Keep the claim locally too in case this guest takes over the room.
          if (fall && fall.kind === 'bear') this.pendingKills.set(e.id, fall)
          edits.push((doc) => {
            const entry = doc.enemies[e.id]
            addDamage(entry, hp - e.hp)
            if (fall) return
            if ((e.kind === 'wolf' || e.kind === 'bear') && !e.hp) entry.felled = true
            else if (e.kind === 'bear') {
              if (!entry.hits) entry.hits = {}
              entry.hits[e.hitBy ?? ''] = e.hitAt
            }
          })
        }
      }
    s.enemies = s.enemies.filter((e) => e.hp > 0)
    this.remember(game, next, encoded)
    return edits
  }

  // Hydrate game objects, never hand a CRDT proxy to mutable physics code.
  read(game: Shift, doc: GameDoc, now: number, first = false) {
    const s = game.s,
      w = plain(doc.world)
    // Old saves without a seed must agree even before a host is elected.
    if (!isMapSeed(w.mapSeed)) w.mapSeed = 0
    const mapChanged = w.mapSeed !== s.mapSeed
    const reset = first || mapChanged || w.round !== s.round
    selectValley(w.mapSeed)
    const freshCrew =
      reset &&
      (w.phase === 'waiting' ||
        w.phase === 'working' ||
        w.phase === 'clearing' ||
        w.phase === 'siege')
    const startingShift =
      reset &&
      !first &&
      !mapChanged &&
      s.phase === 'waiting' &&
      w.phase === 'working' &&
      w.day === 1
    // A game saved before the selector always used five shifts, even on Hard.
    if (!isCampaignDays(w.days)) w.days = 5
    const encoded = JSON.stringify({
      difficultyTuning: doc.difficultyTuning,
      proposedDifficultyTuning: doc.proposedDifficultyTuning,
    })
    if (encoded !== this.encodedTuning || first) {
      this.encodedTuning = encoded
      const tuning = readTuning(JSON.parse(encoded))
      if (Object.keys(tuning.active).length || Object.keys(tuning.proposed).length)
        s.tuning = tuning
      else delete s.tuning
    }
    if (w.shiftDuskMs === undefined) {
      // Legacy rooms started this shift on the built-in schedule.
      if (w.phase === 'working') w.shiftDuskMs = duskDuration(w.days)
      else delete s.shiftDuskMs
    }
    const storedHoles = w.iceHoles
    if (!storedHoles) {
      w.iceHoles = {}
      // Preserve an active rescue in a room from the single-pond build.
      const old = (w as Shared & { iceHole?: LegacyHole }).iceHole
      if (old) {
        const { x, z, at, victim, exit } = old
        w.iceHoles.fen = { x, z, at, openedAt: at, victim: exit ? '' : victim }
        if (exit && w.players[victim]) w.players[victim].iceExit = exit
      }
    }
    // A snatch or a slap can race the coordinator packing that same
    // serial. The boxed copy wins, including after the crew hands it in.
    const packed = new Set<number>()
    for (const box of Object.values(w.presents ?? {}))
      for (const toy of box.toys) packed.add(toy.id)
    for (const toy of Object.values(w.parked)) if (toy.present) packed.add(toy.id)
    const players: World['players'] = {}
    for (const q of Object.values(w.players)) {
      // Rooms saved before fountains have no drink timestamp.
      q.cocktailUntil ??= 0
      q.drinkAt ??= 0
      q.drink ??= null
      q.tryOn ??= null
      q.footwear ??= null
      q.armor ??= null
      q.bowRequest ??= null
      q.underIcicle ??= null
      if (w.phase !== 'working' || q.sleepRound !== w.round || !q.connected || !q.hp)
        q.sleepRound = null
      const prev = s.players[q.id],
        p = (!freshCrew && prev) || newElf(q.i, q.id, w.day)
      if (startingShift) continueFromLobby(p, prev)
      // Preserve local regeneration during play. In the lobby distinct
      // attacks can have the same contact time and still lower HP twice.
      if (
        !freshCrew &&
        w.phase !== 'waiting' &&
        prev &&
        prev.hitAt === q.hitAt &&
        prev.healAt === q.healAt &&
        prev.jamAt === q.jamAt &&
        prev.drinkAt === q.drinkAt &&
        prev.hp > 0 &&
        q.hp > 0
      )
        q.hp = prev.hp / healthScale(s, prev)
      q.hp *= healthScale(w, q)
      // A remote dismount can arrive before its first pose on foot. Clear
      // the derived seat height and runner velocity along with the claim.
      if (p.sled && p.sled !== q.sled) dismount(s, p)
      if ((freshCrew || !prev) && w.trial) positionForPractice(p, w.trial.kind)
      // Poses normally belong to their seat. Apply each shared landing
      // once. A new trap or knockdown takes priority over an old rescue.
      const previousLoad = carried(s, p.id)
      if (previousLoad) {
        const next = isSaw(previousLoad)
          ? w.saws?.[previousLoad.id]
          : 'toys' in previousLoad
            ? w.presents?.[previousLoad.id]
            : w.cannon
        if (!next?.grips[p.id]) p.iceSteps = 0
      }
      if (!reset) {
        if (w.cannon && w.cannon.revision !== s.cannon?.revision)
          fallWithLoad(s, p, w.cannon.landing)
        for (const group of ['presents', 'saws'] as const)
          for (const key in w[group]) {
            const load = w[group][key]
            if (load.revision !== s[group][load.id]?.revision) fallWithLoad(s, p, load.landing)
          }
      }
      const spot = icePose(w, q)
      // Joining mid-shift need not wait for a walking pose to place a
      // sleeper in the cabin. The bed is fixed by the durable seat number.
      if (q.sleepRound && q.sleepRound !== p.sleepRound) stopAt(p, bedStep(q.i))
      if (spot && (first || spot.at !== icePose(s, p)?.at)) stopAt(p, spot)
      if (q.knock && p.knock?.id !== q.knock.id)
        Object.assign(p, q.knock.to, { vx: 0, vy: 0, vz: 0, y: 0, skiGlide: false })
      if (q.trap && q.trap.until > now && q.trap.until !== p.trap?.until) pin(p, q.trap)
      Object.assign(p, q)
      p.horse = null
      if (reset || !p.hp || !p.connected || p.on || p.sled) {
        p.slip = null
        p.iceSteps = 0
      }
      if (p.hand && (packed.has(p.hand.id) || doc.owners[p.hand.id] !== p.id)) p.hand = null
      if (p.armor && doc.owners[p.armor.id] !== p.id) p.armor = null
      if (p.footwear && doc.owners[p.footwear.id] !== p.id) p.footwear = null
      p.pack = p.pack.map((v) => (v && !packed.has(v.id) && doc.owners[v.id] === p.id ? v : null))
      players[q.id] = p
    }
    const enemies: Enemy[] = []
    if (reset) this.pendingKills.clear()
    // Santa's damage is a merged counter. Recompute his ceiling and
    // retreat together, without turning an HP edit into a hit or a heal.
    const boss =
      w.phase === 'siege' && !w.drill && w.dayCrew
        ? santaStats(
            rulesFor({ difficulty: w.difficulty, days: w.days, tuning: s.tuning }),
            w.dayCrew,
          )
        : undefined
    if (boss) w.retreat = boss.retreat
    for (const entry of Object.values(doc.enemies)) {
      const { id, kind, maxHp: initialHp, felled, hits, spawn } = entry
      const maxHp = kind === 'santa' && boss ? boss.maxHp : initialHp
      const hp = Math.max(kind === 'santa' ? w.retreat : 0, maxHp - totalDamage(entry))
      const prev = s.enemies.find((e) => e.id === id)
      if (!hp) {
        const fall = kind === 'bear' && w.corpses?.['bear:' + id]
        if (felled) this.pendingKills.delete(id)
        else if (fall && fall.kind === 'bear') this.pendingKills.set(id, fall)
        else if (
          !reset &&
          game.coordinator &&
          prev?.hp &&
          (kind === 'bear' || (kind === 'wolf' && !w.drill))
        ) {
          const last = Object.entries(hits ?? {}).sort(
            ([a, x], [b, y]) => y - x || a.localeCompare(b),
          )[0]
          this.pendingKills.set(id, { ...prev, hitBy: last?.[0] || undefined })
        }
        continue
      }
      const hole = animalHole(w, id)
      enemies.push({
        x: 0,
        z: 0,
        yaw: 0,
        hitAt: 0,
        attackAt: 0,
        readyAt: 0,
        stunUntil: 0,
        attackPos: { x: 0, z: 0 },
        ...spawn,
        ...prev,
        ...(hole?.animal && {
          x: hole.x,
          z: hole.z,
          yaw: hole.animal.yaw,
          attackAt: 0,
          slide: null,
        }),
        id,
        kind,
        maxHp,
        hp,
      })
    }
    const barrels = w.barrels.map((b) => ({ x: 0, z: 0, ...b }))
    for (const k of ingredientIds) s.stock[k] = Math.max(0, doc.stock[k].value)
    // Resolve concurrent hand-ins at the same position by serial, keeping
    // earlier deliveries ahead of later ones even after a coordinator change.
    const parked = Object.values(w.parked).sort(
      (a, b) => (a.stageIndex ?? 0) - (b.stageIndex ?? 0) || a.id - b.id,
    )
    // An unrelated stock edit must never rewind a moving load to the fen.
    // On release the durable parked pose takes priority over old packets.
    const cannon = w.cannon
      ? {
          ...w.cannon,
          motion:
            !reset && s.cannon?.revision === w.cannon.revision
              ? s.cannon.motion
              : resting(w.cannon.parked),
        }
      : null
    const saws: World['saws'] = {}
    for (const id in w.saws) {
      const saw = w.saws[id],
        old = s.saws[saw.id]
      saws[saw.id] = {
        ...saw,
        motion: !reset && old?.revision === saw.revision ? old.motion : resting(saw.parked),
      }
    }
    const presents: World['presents'] = {}
    for (const box of Object.values(w.presents ?? {})) {
      const prev = s.presents[box.id]
      const motion = !reset && prev?.revision === box.revision ? prev.motion : resting(box.parked)
      presents[box.id] = { ...box, motion }
    }
    const horseMoved = {
      horse: reset || s.horse?.revision !== w.horse?.revision,
      secondHorse: reset || s.secondHorse?.revision !== w.secondHorse?.revision,
    }
    function readHorse(slot: HorseSlot) {
      const record = w[slot]
      if (!record) return
      const previous = s[slot]
      const motion = horseMoved[slot] || !previous ? atRest(record.parked, now) : previous.motion
      if (record.riders.length && motion.mode !== 'ride') {
        motion.mode = 'ride'
        motion.until = 0
      }
      return { ...record, motion }
    }
    const horse = readHorse('horse') ?? null
    const secondHorse = readHorse('secondHorse')
    const bodies = Object.entries(w.corpses ?? {})
      .filter(([key]) => !doc.harvested?.[key])
      .map(([, body]) => body)
      .sort((a, b) => a.at - b.at || a.id - b.id)
    Object.assign(s, w, {
      players,
      stats: readStats(doc, w),
      runId: w.runId,
      startCrew: w.startCrew,
      stormTiming: w.stormTiming,
      benchRaid: w.benchRaid ?? 'quiet',
      gateWolves: w.gateWolves ?? 0,
      lastStormDay: w.lastStormDay,
      stormAtDefeat: w.stormAtDefeat,
      restartRound: w.restartRound,
      readyDeadline: w.readyDeadline ?? 0,
      corpses: [
        ...bodies,
        ...(freshCrew ? [] : s.corpses.filter((body) => w.drill || body.kind === 'minion')),
      ],
      barrels,
      sleds: s.sleds,
      enemies,
      now,
      parked,
      cannon,
      saws,
      horse,
      ...(secondHorse && { secondHorse }),
      presents,
      presentCrafts: w.presentCrafts ?? {},
      tying: w.tying ?? null,
      chosenPrices: w.chosenPrices ?? {},
    })
    if (!secondHorse) delete s.secondHorse
    // Rooms created before archery or tree felling can lack these collections.
    s.arrows = w.arrows ?? {}
    s.crowns = w.crowns ?? {}
    s.timber = w.timber ?? {}
    s.axeStrokes = w.axeStrokes ?? {}
    readSleds(s, w.sleds, doc.placed, horseMoved)
    if (packed.size) {
      s.shelf = s.shelf.filter((item) => !packed.has(item.id))
      for (const v of s.sleds) v.cargo = v.cargo.filter((item) => !packed.has(item.id))
    }
    seatHorse(s)
    // Automerge preserves causal insertion order. If the last piece was
    // struck twice, every peer keeps the same drop, including late joiners.
    const counts: World['patches'] = {}
    const excess = new Set<number>()
    // A piece picked into a bundle takes precedence over a concurrent
    // shot or collapse. All other loose pieces retain causal list order.
    const cuts = doc.cuts ?? []
    for (const { source, id, available } of cuts) {
      counts[source] ??= available
      if (id === undefined && counts[source] > 0) counts[source]--
    }
    for (const { source, id } of cuts) {
      if (id === undefined) continue
      if (counts[source] > 0) counts[source]--
      else excess.add(id)
    }
    s.patches = { ...w.patches, ...counts }
    // Older rooms lack the extra oaks, redwoods and single low cones.
    for (const p of patches)
      if ((p.item === 'wood' && p.tool) || p.item === 'cone') s.patches[p.id] ??= p.capacity
    this.excessDrops = []
    // A cut and its meal, a snowball and its cone, or a bone and its knife
    // share one serial. A worn hat also claims its loose drop's serial.
    const tracked = (d: World['dropped'][number]) =>
      isPriorityDrop(d.item) ||
      d.item.kind === 'boneKnife' ||
      d.item.kind === 'hotdog' ||
      d.item.kind === 'bearrito' ||
      d.item.kind === 'iceCream'
    if (packed.size || excess.size || w.dropped.some(tracked)) {
      const claimed = new Set([...s.shelf, ...s.sleds.flatMap((v) => v.cargo)].map((v) => v.id))
      s.dropped = w.dropped.filter((d, i) => {
        const id = d.item.id
        if (tracked(d)) {
          const worn = isHat(d.item.kind) && s.crowns[id]
          if (!worn && !claimed.has(id) && !doc.owners[id]) {
            claimed.add(id)
            return true
          }
        } else if (!excess.has(id) && !packed.has(id)) return true
        this.excessDrops.unshift(i)
        return false
      })
    }
    // A pickup and a timed completion edit different properties. Prefer
    // the serial that has already left the mill, even if it has since been
    // wrapped or delivered. Preserve the order of unrelated chute entries.
    if (s.fold && (w.parked[s.fold.toy.id] || packed.has(s.fold.toy.id))) s.fold = null
    if (s.tying && (w.parked[s.tying.toy.id] || packed.has(s.tying.toy.id))) s.tying = null
    this.excessOutput = []
    if (s.mill.running || s.mill.output.length) {
      const seen = new Set([...parked, ...toysOutsideMill(s)].map((t) => t.id))
      s.mill.output = s.mill.output.filter(({ id }, i) => {
        if (seen.has(id)) {
          this.excessOutput.unshift(i)
          return false
        }
        seen.add(id)
        return true
      })
      if (s.mill.running && seen.has(s.mill.running.id)) {
        s.mill = { ...s.mill, running: null }
        s.made++
      }
    }
    if (s.phase === 'working' || s.phase === 'clearing')
      for (const toy of parked) {
        const line = match(s, toy.kind)
        toy.forDay = line?.day ?? 0
        if (line) line.done++
        s.delivered++
      }
    if (s.drill) s.deadline = now + practiceDuration(s.trial?.kind)
    if (freshCrew) {
      s.blood = []
      s.flashes = []
      delete s.defeated
    }
    if (s.phase === 'defeat' && !s.defeated) s.defeated = structuredClone(Object.values(players))
    for (const p of Object.values(players)) {
      if (p.on && !players[p.on]) p.on = ''
      if (!p.connected) game.pads.delete(p.id)
      else if (reset || !game.pads.has(p.id))
        game.attach(p.id, startingShift ? game.pads.get(p.id) : undefined)
    }
    for (const id of game.pads.keys()) if (!players[id]) game.pads.delete(id)
    for (const b of barrels) if (b.carrier && !players[b.carrier]) delete b.carrier
    syncStacks(s)
    syncBarrels(s)
    seatCrew(s)
    game.resumeCalendar(doc.calendar.frozenAt, doc.calendar.waveAt)
    this.remember(game)
    if (!doc.stats) this.stats = {}
    if (w.cannon === undefined && game.coordinator && !s.drill && s.phase !== 'waiting')
      s.cannon = newCannon()
    if (
      w.horse === undefined &&
      game.coordinator &&
      !s.drill &&
      s.day >= 3 &&
      s.phase !== 'waiting'
    )
      s.horse = newHorse(now)
    // Diff against the stored counts and claims to persist any corrections.
    // A later dismount must not promote a stale claim.
    if (w.mill.running && !s.mill.running) {
      this.previous.mill.running = w.mill.running
      this.previous.made = w.made
    }
    if (w.fold && !s.fold) this.previous.fold = w.fold
    if (w.tying && !s.tying) this.previous.tying = w.tying
    if (packed.size) {
      this.previous.shelf = w.shelf
      for (const q of Object.values(w.players)) {
        if (q.hand && packed.has(q.hand.id)) this.previous.players[q.id].hand = q.hand
        if (q.pack.some((v) => v && packed.has(v.id))) this.previous.players[q.id].pack = q.pack
      }
      for (const id of packed) if (doc.owners[id]) this.owners[id] = doc.owners[id]
    }
    // Create missing maps before diffing individual cuts in an older room.
    if (!storedHoles) {
      this.previous.iceHoles = storedHoles
      for (const q of Object.values(this.previous.players)) q.iceExit = null
    }
    if (!w.presents) this.previous.presents = w.presents
    if (!w.presentCrafts) this.previous.presentCrafts = w.presentCrafts
    if (!w.timber) this.previous.timber = w.timber
    if (!w.saws) this.previous.saws = w.saws
    if (!w.crowns) this.previous.crowns = w.crowns
    // Include any obsolete rows in the baseline so the next commit prunes them.
    this.previous.corpses = w.corpses
    if (!w.axeStrokes) this.previous.axeStrokes = w.axeStrokes
    this.previous.patches = w.patches
    this.previous.sleds = w.sleds
    for (const { id, sled, pushing } of Object.values(w.players)) {
      this.previous.players[id].sled = sled
      this.previous.players[id].pushing = pushing
    }
  }
}
