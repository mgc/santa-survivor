import { consoleDay, duskDuration, type CampaignDays } from '../src/game/campaign.ts'
import assert from 'node:assert/strict'
import { Trial, type Choice } from './simulation.ts'
import { bearing, dist, forward, type Vec } from '../src/game/geometry.ts'
import { clear, crossesBox, free } from '../src/game/movement.ts'
import { footprint, logPatch, timberTarget } from '../src/game/timber.ts'
import { benchCrow } from '../src/game/crow-flight.ts'
import { approach } from '../src/game/trail-network.ts'
import { pathTo, Pursuit } from '../src/game/navigation.ts'
import { designIds, buyBlock, type Design } from '../src/game/designs.ts'
import {
  chest,
  mill,
  bench,
  bowMat,
  paperMat,
  wrap,
  tree,
  patches,
  smallTrees,
  highIcicles,
  inSquare,
  fen,
  pond,
  type Patch,
} from '../src/game/yard.ts'
import {
  emptyStock,
  ingredientIds,
  productIds,
  hasBow,
  isToy,
  type Ingredient,
  type Item,
  type Product,
  type Toy,
  type Gear,
  type Stock,
} from '../src/game/items.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { flightTime } from '../src/game/drops.ts'
import { emerging, foldTime } from '../src/game/machine.ts'
import { match, unmade, wispNeed } from '../src/game/orders.ts'
import { remaining, target, toolSite } from '../src/game/interaction.ts'
import { dodgeDelay, dodging, mittenDelay } from '../src/game/duel.ts'
import { evade } from './scripted-fight.ts'
import { attackSpec } from '../src/game/combat.ts'
import { isToolWeapon, shotTargets } from '../src/game/damage.ts'
import { slapTarget } from '../src/game/slap.ts'
import { budget, coneTrip, workForToday } from '../src/game/planner.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { wispAt, wispSites } from '../src/game/wisps.ts'
import { tune } from '../src/game/rules.ts'
import type { Action } from '../src/game/player.ts'
import type { Phase } from '../src/game/world.ts'

import { crossesCreek, crossesIce } from './crossing.ts'

// Deterministic movement scripts. No inventory or position writes,
// shortcuts, forced deliveries or time acceleration inside the simulation.
// Each yield is a real 1/30 s step of the same simulation used by the browser worker.
type Script = Generator<void, void, void>
export type Strategy = 'balanced' | 'mechanical' | 'bankWisps' | 'lateVote' | 'debt' | 'wooden'
type Plan = Record<Product, number>
export const plans: Record<Strategy, Design[]> = {
  balanced: [
    'pickaxe',
    'mechanical',
    'electronic',
    'swiftMill',
    'walk',
    // The last timber and ore runs need a head start on the dusk pack.
    'shoes',
    'bag',
    'bigChute',
  ],
  bankWisps: ['pickaxe', 'mechanical', 'electronic', 'swiftMill', 'walk', 'bag', 'shoes'],
  mechanical: ['pickaxe', 'mechanical', 'swiftMill', 'ribbon', 'walk', 'wand', 'shoes'],
  lateVote: ['pickaxe', 'mechanical', 'electronic', 'walk', 'swiftMill', 'bag', 'shoes'],
  debt: ['pickaxe', 'mechanical', 'electronic', 'swiftMill', 'walk', 'bag', 'shoes'],
  wooden: ['walk', 'shoes', 'bag', 'swiftMill', 'bigChute', 'barricade', 'trap', 'cane'],
}
export const seconds = (ms: number) => Number((ms / 1000).toFixed(2))

function partner(site: Vec, pos: Vec) {
  const spot = forward(bearing(site, pos))
  return { x: pos.x + spot.x * 1.03, z: pos.z + spot.z * 1.03 }
}
const stand = (v: Vec, d = 1.75) => ({ x: v.x, z: v.z + d })
// A real wipe is a campaign result. Navigation or interaction failures
// must still fail the simulation, even on Hard.
class CrewDefeated extends Error {}

export class Expedition {
  t: Trial
  private gathering = new Set<string>()
  strategy: Strategy
  lead = 0
  seed: number
  first = 0
  millWait = 0
  madeAt = 0
  dueAt = 0
  fenTrip = 0
  duskDelivery = 0
  wispTime = 0
  wispPickup = 0
  hostile = 0
  spent = 0
  craftedWood = 0
  slaps = 0
  errors: string[] = []
  get s() {
    return this.t.s
  }
  constructor(
    crew: number,
    seed: number,
    strategy: Strategy,
    difficulty: Difficulty = 'easy',
    days: CampaignDays = 5,
  ) {
    this.t = new Trial(crew, seed, difficulty, days)
    // A dedicated courier can wait at the fen for the glow. Pairs on
    // Easy also exercise the shorter route starting at the first glow.
    this.lead = days === 5 && difficulty === 'easy' && crew === 2 ? 0 : 24_000
    this.seed = seed
    this.strategy = strategy
  }
  tick() {
    const s = this.s
    if (this.guards.size && (s.difficulty !== 'easy' || s.phase === 'clearing')) this.patrolYard()
    // Cutting a full load exposes the logger to several low passes.
    // Jump when a crow commits to the dive, even before dusk.
    for (const c of s.crows) {
      if (c.mark && c.targetId && c.hitAt && c.hitAt > s.now && c.hitAt - s.now <= 340) {
        const p = s.players[c.targetId]
        if (p?.hp && !p.y && !p.vy) this.t.send(p.id, 'jump')
      }
    }
    if (s.dusk)
      for (const p of Object.values(s.players)) {
        // A dodge on thin ice can lock out the jump on the next stride.
        if (!p.hp || p.impactAt || dodging(p, s.now) || dist(p, pond) <= pond.r) continue
        // Save a tap for the bite. A slap started in the last quarter
        // second would keep our hands busy right through the dodge.
        if (!p.dodgeAt || s.now - p.dodgeAt >= dodgeDelay) {
          const threat = s.enemies.find(
            (e) =>
              e.attackAt > s.now &&
              e.attackAt - s.now < 250 &&
              dist(p, e.attackPos) < attackSpec(e).radius + 0.2,
          )
          if (threat) {
            if (threat.attackAt - s.now < 85) this.t.send(p.id, 'dodge', {}, bearing(p, threat))
            continue
          }
        }
        if (s.now - p.swingAt < mittenDelay) continue
        const danger = s.enemies.find(
          (e) => e.hp > 0 && dist(p, e) < 2.21 && clear(p, e, undefined, s),
        )
        if (danger) {
          const yaw = bearing(p, danger)
          // A returning elf can be closer than the chasing wolf. Wait for
          // a clear swing instead of knocking their whole load into the snow.
          const aim = slapTarget({ ...p, yaw }, s)
          if (!aim || !('kind' in aim)) continue
          this.t.send(p.id, 'f', {}, yaw)
          this.slaps++
        }
      }
    this.t.step()
  }
  run(...tasks: Generator<void, unknown, void>[]) {
    const s = this.s
    this.gathering.clear()
    let running = tasks
    while (running.length && s.phase === 'working') {
      running = running.filter((g) => !g.next().done)
      if (s.mill.queue.length && !s.mill.running) this.millWait += 1000 / tune.hz
      if (s.dusk && s.enemies.some((e) => dist(e, this.t.a) < 10)) this.hostile++
      this.tick()
    }
    if (running.length && s.phase !== 'defeat')
      this.errors.push('Bell interrupted work on day ' + s.day)
  }
  *wait(n = 1): Script {
    for (let i = 0; i < n; i++) yield
  }
  // On Hard, anyone between jobs can screen the courier and the
  // workshop. Dodge telegraphed strikes and help a fallen teammate
  // once the pack has been dealt with.
  private guards = new Set<string>()
  private routes = new Pursuit()
  private patrol = 0

  protected patrolYard() {
    const s = this.s
    if (this.patrol++ % 2 !== 0) return
    const threats = s.enemies.filter((e) => e.hp && inSquare(e))
    // A crew without bows can clear a Workbench raid by leaving through
    // the north gate together. Waiting under the roof only pauses dives.
    const leave = s.phase === 'clearing' && !threats.length && s.crows.some(benchCrow)
    for (const id of this.guards) {
      const p = s.players[id]
      if (!p.hp) continue
      const threat = threats
        .filter((e) => e.attackAt > s.now && dist(p, e.attackPos) < attackSpec(e).radius + 0.55)
        .sort((a, b) => a.attackAt - b.attackAt)[0]
      if (threat) {
        const to = evade(p, s, threat, threat, 1.68)
        const dir = forward(bearing(p, to))
        this.input(id, dir.x, dir.z, bearing(p, threat))
        continue
      }
      const enemy = threats.sort((a, b) => dist(a, p) - dist(b, p))[0]
      // A returning guard can see a fallen courier across the courtyard.
      const friend = Object.values(s.players).find((q) => !q.hp && (inSquare(q) || dist(q, p) < 12))
      if (friend && !enemy && !p.impactAt && dist(p, friend) < 1.62) {
        const yaw = bearing(p, friend)
        if (!p.revive && target(p, s)?.kind === 'revive') this.t.send(id, 'e', {}, yaw)
        this.input(id, 0, 0, yaw)
        continue
      }
      const goal =
        enemy ??
        friend ??
        (leave ? approach('lane', 2 + p.i * 0.8) : { x: 5 + Math.floor(p.i / 2), z: 1 + (p.i % 2) })
      const dir = forward(bearing(p, this.routes.next(p, goal, tune.radius, s.now)))
      const move = dist(p, goal) > (enemy ? 1.35 : 0.25)
      this.input(p.id, move ? dir.x : 0, move ? dir.z : 0, bearing(p, goal))
    }
  }
  waitForBell() {
    const s = this.s
    // Keep defending through the bell if anything is still in the yard.
    this.guards = new Set(this.t.ids)
    while (s.phase === 'working' || s.phase === 'clearing') {
      assert(s.now < s.deadline + 120_000, 'The crew could not clear the yard')
      if (s.phase === 'working' && s.now + 1000 / tune.hz >= s.deadline) this.t.bell()
      else this.tick()
    }
    this.guards.clear()
  }
  input(id: string, x: number, z: number, yaw: number) {
    this.t.game.input(
      id,
      {
        round: this.s.round,
        seq: ++this.t.sequence,
        x,
        z,
        yaw,
        useHeld: !!this.s.players[id].revive,
      },
      this.s.now,
    )
  }
  *press(id: string, key: Action['key'], args: Choice = {}, face?: Vec): Script {
    const p = this.s.players[id]
    while (p.impactAt || dodging(p, this.s.now)) yield
    const yaw = face ? bearing(p, face) : p.yaw
    const block = this.t.send(id, key, args, yaw)
    while (key === 'e' && p.revive) {
      this.input(id, 0, 0, yaw)
      yield
    }
    if (block)
      throw Error(
        [id, key, JSON.stringify(args), block, 'near', p.x, p.z, 'on', this.s.day].join(' '),
      )
    // A parcel is delivered on the E press. If the bell falls during the
    // usual pause, let deliver() check the parked serial before the shift ends.
    if (face === tree && this.s.deadline - this.s.now <= 5000 / tune.hz) return
    yield* this.wait(5)
  }

  *go(id: string, to: Vec, look: Vec = to, tolerance = 0.27, r = 0.36): Script {
    // Head out on a job. Do not let an idle guard order override it.
    this.guards.delete(id)
    const p = this.s.players[id]
    const cones =
      ('item' in look && look.item === 'cone') ||
      (p.hand?.kind === 'bundle' && p.hand.items.includes('cone'))
    const crossing = cones ? crossesIce : crossesCreek
    const avoid = (a: Vec, b: Vec, pad: number) =>
      crossing(a, b, pad) ||
      highIcicles.some(
        (q) =>
          this.s.patches[q.id] &&
          crossesBox(a, b, { x: q.x, z: q.z, w: 0.86, d: 0.86, h: q.height }, pad),
      )
    const direct = (q: Vec) => !avoid(p, q, r) && clear(p, q, undefined, this.s, undefined, r)
    let path: Vec[] = []
    let steps = 0,
      lastProgress = 0,
      closest = dist(p, to),
      previous = { x: p.x, z: p.z },
      stuck = 0
    while (dist(p, to) > tolerance) {
      // Give another logger time to finish a fall across our route.
      for (const { fall } of Object.values(this.s.timber)) {
        if (!fall || fall.settled || dist(p, footprint(fall, p)) > 2.8) continue
        // A tree can start to fall when the other logger is already
        // underneath it. Step perpendicular to the trunk before waiting.
        const side = forward(fall.yaw + Math.PI / 2)
        const sign = (p.x - fall.rest.x) * side.x + (p.z - fall.rest.z) * side.z < 0 ? -1 : 1
        while (!fall.settled && dist(p, footprint(fall, p)) < 1.7) {
          this.input(id, sign * side.x, sign * side.z, p.yaw)
          yield
        }
        this.input(id, 0, 0, p.yaw)
        while (!fall.settled) yield
      }
      // A downed courier can still crawl home from a distant grove.
      // Time out a stalled or circling route, even if the elf keeps moving.
      const remaining = dist(p, to)
      if (remaining < closest - 1) {
        closest = remaining
        lastProgress = steps
      }
      if (steps++ - lastProgress > 1600)
        throw Error(
          'Route timeout ' +
            JSON.stringify({ id, day: this.s.day, at: [p.x, p.z], to, path: path.slice(0, 4) }),
        )
      if (!path.length || stuck > 6) {
        if (direct(to)) path = [to]
        else {
          path = pathTo(p, to, r, avoid)
          if (path.length) path.push(to)
        }
        stuck = 0
      }
      if (steps % 6 === 1) {
        for (let j = path.length - 1; j > 0; j--)
          if (direct(path[j])) {
            path.splice(0, j)
            break
          }
      }
      while (path.length > 1 && dist(p, path[0]) < 0.35) path.shift()
      // A return trip can start flush against the chest. Step clear and
      // retry the route next tick if there was no reachable starting node.
      const next = path[0] ?? to,
        d = dist(p, next)
      if (steps % 2 === 1)
        this.input(id, (next.x - p.x) / (d || 1), (next.z - p.z) / (d || 1), bearing(p, next))
      yield
      if (dist(p, previous) < 0.025) stuck++
      else stuck = 0
      previous = { x: p.x, z: p.z }
    }
    this.input(id, 0, 0, bearing(p, look))
    yield* this.wait(5)
  }
  *station(id: string, station: Vec): Script {
    const spot = stand(station, station === tree ? 2.48 : 1.8)
    const p = this.s.players[id]
    // A dodge during the stop can carry us past the mat or delivery ring.
    // Finish the move and step back into position before pressing E.
    do {
      yield* this.go(id, spot, station)
      while (p.impactAt || dodging(p, this.s.now)) yield
    } while (p.hp && dist(p, spot) > 0.6)
  }
  *route(id: string, points: Vec[], tolerance = 0.65): Script {
    for (const p of points) yield* this.go(id, p, p, tolerance)
  }

  approach(id: string, site: Patch, retry = false, paired = false) {
    const p = this.s.players[id]
    const spots = Array.from({ length: 16 }, (_, i) => {
      const dir = forward((i * Math.PI) / 8)
      return { x: site.x + dir.x * 1.68, z: site.z + dir.z * 1.68 }
    })
      .filter((q) => free(q, 0.48, this.s))
      .filter((q) => {
        if (!paired) return true
        // Leave a clear second footprint behind the lifter. A generated
        // tree can stand right where the picker would otherwise stop.
        const other = partner(site, q)
        return free(other, 0.48, this.s) && clear(q, other, undefined, this.s)
      })
      .filter((q) => {
        // Stepping around a sapling exposes a different part of a fallen log.
        const strike = timberTarget(this.s, site, q)
        if (!strike || !clear(q, strike, site.id, this.s)) return false
        if (!this.s.timber[site.id]?.fall) return true
        const facing = { ...p, ...q, yaw: bearing(q, strike) }
        return toolSite(facing, target(facing, this.s)) === site.id
      })
      .sort((a, b) => {
        const gap = (v: Vec) => Math.min(...this.s.dropped.map((d) => dist(v, d)))
        return (retry && gap(b) - gap(a)) || dist(a, p) - dist(b, p)
      })
    assert(spots.length, site.id + ' has no reachable pickup')
    // After a gate fight the nearest approach to a pile can offer wolf
    // meat. Circle round until E selects the resource we came for.
    if (!site.tool && !site.high) {
      const pickup = spots.find(
        (q) => target({ ...p, ...q, yaw: bearing(q, site) }, this.s)?.patch?.id === site.id,
      )
      if (pickup) return pickup
    }
    return spots[0]
  }
  *patch(id: string, site: Patch): Script {
    const fall = this.s.timber[site.id]?.fall
    while (fall && !fall.settled) yield
    if (fall) {
      const p = this.s.players[id]
      // Aim beside the section that will still be there for the last
      // stroke of this load, even when arriving from the narrow end.
      const left = Math.max(1, this.s.patches[site.id] - tune.capacity)
      const log = logPatch(site, fall, left, p)
      const across = forward(fall.yaw + Math.PI / 2)
      const beside = [-1, 1]
        .map((k) => ({ x: log.x + 1.55 * across.x * k, z: log.z + 1.55 * across.z * k }))
        .filter((q) => free(q, 0.46, this.s) && clear(q, log, log.id, this.s))
        .sort((a, b) => dist(p, a) - dist(p, b))[0]
      if (beside) {
        yield* this.go(id, beside, log, 0.21)
        return
      }
    }
    const strike = timberTarget(this.s, site, this.s.players[id])!
    yield* this.go(id, this.approach(id, strike), strike, 0.24)
  }
  *takeLoad(id: string, site: Patch, units: number): Script {
    const p = this.s.players[id]
    if (site.tool) {
      for (let cut = 0; cut < units; ) {
        // Finish dodging before aiming. A hit can leave the logger down
        // or move the cut point by several metres during a wolf attack.
        while (
          p.hp &&
          (this.s.now - p.chopAt < tune.chopDelay || dodging(p, this.s.now) || p.impactAt)
        )
          yield
        if (!p.hp || p.hand?.kind !== site.tool) return
        const tree = this.s.timber[site.id]
        if (tree && !tree.fall) {
          // Work from the side of the hinge, beside the first piece.
          const side = forward(tree.notch + Math.PI / 2)
          const piece = this.s.dropped.find((d) => d.source === site.id) ?? p
          const spot = [-1, 1]
            .map((k) => ({ x: site.x + 1.57 * side.x * k, z: site.z + 1.57 * side.z * k }))
            .filter((q) => free(q, 0.42, this.s) && clear(q, site, site.id, this.s))
            .sort((a, b) => dist(a, piece) - dist(b, piece))[0]
          assert(spot)
          // A wolf in the path of a swing blocks a named timber strike.
          // Step back into place after a dodge and retry the same notch.
          yield* this.go(id, spot, site, 0.22)
          while (!tree.fall) {
            if (!p.hp || p.hand?.kind !== site.tool) return
            if (dist(p, spot) > 0.6) yield* this.go(id, spot, site, 0.22)
            yield* this.press(id, 'click', { choice: site.id }, site)
          }
          if (!p.hp) return
          const fall = this.s.timber[site.id].fall!
          while (!fall.settled) yield
          if (dist(p, fall.rest) > tune.reach.patch - 0.15) yield* this.patch(id, site)
        }
        if (!p.hp || p.hand?.kind !== site.tool) return
        const before = remaining(this.s, site)
        const point = timberTarget(this.s, site, p)!
        // Dodging a bite can carry a miner out of reach between swings.
        if (dist(p, point) > tune.reach.patch) yield* this.go(id, point, point, 1.48)
        // A small tree can hide the end of a log. Check the same prompt
        // as the player and step to the exposed side before swinging.
        if (!p.hp || p.hand?.kind !== site.tool) return
        const pointAt = timberTarget(this.s, site, p)!
        const facing = { ...p, yaw: bearing(p, pointAt) }
        if (tree?.fall && toolSite(facing, target(facing, this.s)) !== site.id) {
          const spot = this.approach(id, pointAt)
          yield* this.go(id, spot, pointAt, 0.21)
        }
        // A wolf can cross the swing even when the log is still highlighted.
        // Keep defending and re-aim after it moves or the logger dodges.
        const strike = timberTarget(this.s, site, p)!
        const aim = { ...p, yaw: bearing(p, strike) }
        if (isToolWeapon(site.tool) && shotTargets(this.s, aim, site.tool).some((q) => 'hp' in q)) {
          yield
          continue
        }
        yield* this.press(id, 'click', { choice: site.id }, strike)
        if (!p.hp) return
        assert.equal(this.s.patches[site.id], before - 1, site.id + ' swing')
        cut++
      }
      while (this.s.now - p.chopAt < tune.flight) yield
    }
    for (let i = 0; i < units; i++) {
      const piece =
        site.tool &&
        this.s.dropped
          .filter((d) => d.source === site.id)
          .sort((a, b) => dist(a, p) - dist(b, p))[0]
      if (piece && dist(p, piece) > tune.reach.drop) yield* this.go(id, piece, piece, 1.45)
      if (!site.tool) {
        // A wolf killed near the trail can leave meat over a stick pile.
        const prompt = target({ ...p, yaw: bearing(p, site) }, this.s)
        if (prompt?.kind !== 'gather' || prompt.patch?.id !== site.id)
          yield* this.go(id, this.approach(id, site, true), site, 0.1)
      }
      yield* this.press(id, 'e', {}, piece || site)
    }
  }
  // When the oaks run out, bring a four-stick load to the Workbench.
  // The crafted bundle still needs a separate trip to the chest.
  *makeWood(id: string, count: number): Script {
    yield* this.tool(id, 'axe')
    const sticksNeeded = () => {
      const jobs = unmade(this.s)
      return (
        crafts.wood.stick! +
        jobs.bird * recipes.bird.inputs.stick! +
        jobs.walkieTalkie * recipes.walkieTalkie.inputs.stick!
      )
    }
    for (let n = 0; n < count; n++) {
      while (true) {
        if (this.s.stock.stick < sticksNeeded())
          yield* this.gather(id, 'stick', crafts.wood.stick!, true)
        yield* this.station(id, bench)
        if (this.s.stock.stick >= sticksNeeded()) break
      }
      yield* this.press(id, 'craft', { choice: 'wood' }, bench)
      this.craftedWood++
      yield* this.unload(id)
    }
  }
  *gather(
    id: string,
    k: Ingredient,
    n: number,
    preferTool = false,
    farEnd = false,
  ): Generator<void, number, void> {
    const requested = n
    const p = this.s.players[id]
    while (n > 0) {
      const sites = (k === 'stick' && preferTool ? [...smallTrees.values()] : patches).filter(
        (q) =>
          q.item === k &&
          !q.high &&
          remaining(this.s, q) &&
          (!q.tool || p.hand?.kind === q.tool || p.pack.some((g) => g?.kind === q.tool)),
      )
      if (!sites.length && k === 'wood' && this.s.days === 12 && this.s.difficulty === 'hard') {
        yield* this.makeWood(id, n)
        n = 0
        break
      }
      assert(sites.length, 'Ran out of ' + k + ' day ' + this.s.day)
      const cost = (q: Patch) =>
        (farEnd && this.s.days === 12
          ? -dist(chest, q)
          : dist(p, q) + (farEnd && q.x < 10 ? 80 : 0)) + (preferTool && !q.tool ? 110 : 0)
      sites.sort((a, b) => cost(a) - cost(b))
      // Two loggers approaching the last stand should not race for the
      // same four logs. Wait for a partner to finish cutting if necessary.
      const q = sites.find((site) => !this.gathering.has(site.id))
      if (!q) {
        yield
        continue
      }
      this.gathering.add(q.id)
      if (q.tool) {
        const slot = p.pack.findIndex((t) => t?.kind === q.tool)
        if (p.hand?.kind !== q.tool) {
          assert(slot >= 0, 'Missing ' + q.tool)
          yield* this.press(id, 'equip', { qty: slot + 1 })
        }
      }
      yield* this.patch(id, q)
      // A rescue on the trail can leave the miner alive but empty-handed.
      if (!p.hp || (q.tool && p.hand?.kind !== q.tool)) {
        this.gathering.delete(q.id)
        return requested - n
      }
      const units = Math.min(n, tune.capacity, remaining(this.s, q))
      yield* this.takeLoad(id, q, units)
      this.gathering.delete(q.id)
      // A downed hauler drops their load. Let the others keep working
      // and count only the bundles that actually reached the chest.
      if (!p.hp) return requested - n
      if (p.hand?.kind !== 'bundle')
        throw Error(
          'Expected bundle near ' + q.id + ' but got ' + JSON.stringify([p, target(p, this.s)]),
        )
      if (!p.hand.items.every((i) => i === k))
        throw Error('Wrong pickup at ' + q.id + ' ' + JSON.stringify(p.hand))
      n -= p.hand.items.length
      yield* this.unload(id)
    }
    if (this.s.difficulty === 'hard') this.guards.add(id)
    return requested - n
  }
  // Walk the stack between trees, then separate so the base can
  // bring home a bundle of sticks.
  *pine(
    base: string,
    picker: string,
    cones: number,
    sticks: number,
  ): Generator<void, number, void> {
    while (cones > 0) {
      const route = coneTrip(this.s, cones)
      const n = route.length
      assert(n, 'No paired branches left')
      for (const [j, site] of route.entries()) {
        const pos = this.approach(base, site, false, j === 0)
        if (!j) {
          const other = partner(site, pos)
          yield* this.together(this.go(base, pos, site), this.go(picker, other, site))
          yield* this.press(base, 'lift', {}, this.s.players[picker])
        } else yield* this.go(base, pos, site)
        assert.equal(this.s.players[picker].on, base)
        yield* this.press(picker, 'e', {}, site)
      }
      const load = this.s.players[picker].hand
      assert(
        load?.kind === 'bundle' &&
          load.items.length === n &&
          load.items.every((item) => item === 'cone'),
      )
      yield* this.press(picker, 'lift')
      cones -= n
      const stack = Math.min(tune.capacity, sticks)
      yield* this.together(this.unload(picker), this.gather(base, 'stick', stack))
      sticks -= stack
    }
    return sticks
  }
  *unload(id: string): Script {
    yield* this.station(id, chest)
    const p = this.s.players[id]
    // A courier returning with wisps can dodge past the chest even while
    // helping a fallen teammate. Recheck reach after that first rescue.
    let helped = false
    while (p.hand) {
      while (dodging(p, this.s.now) || p.impactAt) yield
      if (dist(p, chest) > tune.reach.chest) yield* this.station(id, chest)
      else if (!helped && target(p, this.s)?.kind === 'revive') {
        yield* this.press(id, 'e', {}, chest)
        helped = true
      } else break
    }
    // A teammate can use the last ingredient as we approach. An empty
    // hand pressing E here could pick up an unrelated drop.
    if (!p.hand) return
    // After helping, a second downed elf or a drop can still take
    // priority over the chest. Use its explicit Store action in that case.
    const prompt = target({ ...p, yaw: bearing(p, chest) }, this.s)
    const intercepted = prompt?.kind === 'drop' || prompt?.kind === 'revive'
    yield* this.press(id, intercepted ? 'store' : 'e', {}, chest)
    assert(!p.hand, 'Bundle did not unload')
  }
  *together(...tasks: Generator<void, unknown, void>[]): Script {
    while (tasks.length) {
      tasks = tasks.filter((task) => !task.next().done)
      yield
    }
  }
  *build(id: string, k: Gear): Script {
    // A queued bird can take the second woodcutter's sticks as soon as
    // they reach the chest. Recheck the whole recipe after each haul.
    while (true) {
      const i = ingredientIds.find((i) => (crafts[k][i] ?? 0) > this.s.stock[i])
      if (!i) break
      const missing = crafts[k][i]! - this.s.stock[i]
      yield* this.gather(id, i, missing, i === 'wood' && this.s.owned.includes('axe'))
    }
    yield* this.station(id, bench)
    yield* this.press(id, 'craft', { choice: k }, bench)
    assert.equal(this.s.players[id].hand?.kind, k)
  }
  *tool(id: string, k: 'axe' | 'pickaxe'): Script {
    const p = this.s.players[id]
    if (p.pack.some((t) => t?.kind === k) || p.hand?.kind === k) return
    yield* this.build(id, k)
    const slot = p.pack.indexOf(null)
    assert(slot >= 0)
    yield* this.press(id, 'equip', { qty: slot + 1 })
  }
  *snowshoes(wearers = 4): Script {
    const { s } = this
    if (!s.owned.includes('shoes')) return
    // Equip the loggers, maker and courier. Each pair costs sticks, a
    // trip to the bench and a pickup, including on the solo route.
    const crew = this.t.ids.slice(0, wearers).filter((id) => !s.players[id].footwear)
    const trips = []
    let missing = crew.length * crafts.shoes.stick! - s.stock.stick
    for (const id of crew) {
      if (missing <= 0) break
      const qty = Math.min(tune.capacity, missing)
      trips.push(this.gather(id, 'stick', qty))
      missing -= qty
    }
    yield* this.together(...trips)
    for (const id of crew) {
      const p = s.players[id]
      yield* this.station(id, bench)
      yield* this.press(id, 'craft', { choice: 'shoes' }, bench)
      const pair = s.dropped.findLast((d) => d.item.kind === 'shoes')!
      while (s.now < pair.at + flightTime(pair)) yield
      yield* this.press(id, 'e', {}, pair)
      assert.deepEqual(p.footwear, pair.item)
    }
  }
  *wisps(id: string, count: number): Script {
    const p = this.s.players[id],
      s = this.s
    // A solo elf has just delivered the last parcel beside the east gate.
    // Doubling back to the chest first can cost the whole return trip.
    const solo = s.dayCrew === 1
    if (!solo) yield* this.station(id, chest)
    this.guards.delete(id)
    // High-volume, Medium and Hard routes pre-position before the first glow.
    while (s.now < s.deadline - duskDuration(s.days) - this.lead) yield
    const begin = s.now
    // Route from the courier's actual position to the bank. The nearest
    // gate and even the side of the valley vary between campaigns.
    yield* this.go(id, fen, pond, 0.65)
    while (!s.dusk) yield
    // Follow the moving light, hopping before a full stride on thin ice.
    // Head for the trail as soon as the last light is in hand.
    let picked = 0
    while (picked < count || dist(p, pond) <= pond.r) {
      assert(p.hp, 'Courier down at Wisp Fen')
      const q =
        picked === count
          ? fen
          : wispSites
              .filter((v) => s.patches[v.id])
              .map((v) => wispAt(s, v))
              .sort((a, b) => dist(a, p) - dist(b, p))[0]
      assert(q, 'Missing wild wisp')
      const d = dist(p, q) || 1
      const yaw = bearing(p, q)
      if (p.iceSteps >= 0.6) this.t.send(id, 'jump', {}, yaw)
      this.input(id, (q.x - p.x) / d, (q.z - p.z) / d, yaw)
      const aim = picked < count ? target({ ...p, yaw }, s) : undefined
      if (aim?.patch?.item === 'wisp' && !aim.blocked) {
        this.t.ok(id, 'e', {}, yaw, 0)
        picked++
        assert(p.hand?.kind === 'bundle' && p.hand.items.length === picked)
        this.wispPickup++
      }
      yield
    }
    const bundle = p.hand
    yield* this.go(id, fen, chest, 0.65)
    yield* this.station(id, chest)
    // A gate attack can knock the bundle loose. Retrieve those same
    // wisps after a rescue before continuing to the workshop.
    if (bundle && p.hp && !p.hand) yield* this.recover(bundle, id)
    yield* this.unload(id)
    this.fenTrip = seconds(s.now - begin)
    this.wispTime = seconds(s.now - (s.deadline - duskDuration(s.days)))
    if (s.difficulty === 'hard') {
      this.guards.add(id)
      return
    }
    // Run parallel lanes across the yard. They are close enough for a
    // paired slap, but far enough apart to keep a bite from catching both.
    const maker = this.t.b
    if (s.days === 12) return
    const end = s.now + (this.lead ? 21_000 : 9500)
    while (s.now < end) {
      const danger = s.enemies.some((e) => dist(e, maker) < 20)
      if (maker.hp && !danger && end - s.now < 6400) break
      if (!p.hp) break
      if (maker.hp && danger) {
        const lane = { x: p.x < 3 ? 8 : -2, z: 1 }
        // Turn back early if a bear occupies the end of the lane. Trying
        // to slap it out of the way can take the rest of the shift.
        for (const tick of this.go(id, lane, maker, 0.5)) {
          yield tick
          if (
            dist(p, lane) < 2.5 &&
            s.enemies.some((e) => e.kind === 'bear' && dist(e, lane) < 2.5)
          ) {
            this.input(id, 0, 0, bearing(p, maker))
            break
          }
        }
        continue
      }
      // Stay within rescue range from this side. The far side can be
      // blocked, and a hit can move the courier during a rescue.
      if (dist(p, maker) > 1.5) yield* this.go(id, maker, maker, 1.5)
      if (!maker.hp && target(p, s)?.kind === 'revive') yield* this.press(id, 'e', {}, maker)
      yield
    }
  }
  *supplies(jobs: Plan): Script {
    const stock: Stock = emptyStock()
    for (const k of productIds)
      for (const a of ingredientIds) stock[a] += jobs[k] * (recipes[k].inputs[a] ?? 0)
    const s = this.s
    const extra = this.t.ids[2]
    const tasks: Generator<void, unknown, void>[] = []
    // The third elf can split a large timber-only run when nobody
    // needs to mine or head out to the fen.
    const partner =
      this.t.ids[3] ??
      (s.days === 12 || (!stock.ore && !stock.wisp && stock.wood > 34) ? extra : undefined)
    const splitLoad = (wood: number, ore: number) =>
      s.days === 12 ? wood >= 12 && wood + ore > 16 : wood > 20 && wood + ore > 28
    const picker = this.t.ids[5]
    // Craft a second axe before allocating sticks to birds and radios.
    if (partner && splitLoad(stock.wood - s.stock.wood, Math.max(0, stock.ore - s.stock.ore)))
      yield* this.tool(partner, 'axe')
    // Reserve every trip before the first queued job can use its inputs.
    for (const item of ingredientIds) stock[item] = Math.max(0, stock[item] - s.stock[item])
    if (stock.cone) {
      assert(extra)
      if (picker) {
        // In a large crew, send a separate pair to the
        // boughs while the cutters and miner make their own trips.
        const bring = Math.min(stock.cone, stock.stick)
        stock.stick -= bring
        tasks.push(this.pine(this.t.ids[4], picker, stock.cone, bring))
      } else stock.stick = yield* this.pine('a', extra, stock.cone, stock.stick)
    }
    const optional =
      this.strategy === 'bankWisps' &&
      s.day >= 2 &&
      s.day < s.days &&
      (s.days === 5 || s.stock.wisp < 2)
        ? 3
        : 0
    // Even crews that skip early trips need a wisp in the chest for
    // tomorrow's mandatory console. Gather it while today's toys finish.
    const save =
      s.days === 12 &&
      s.day >= consoleDay - 1 &&
      s.day < s.days &&
      s.owned.includes('electronic') &&
      s.stock.wisp <= wispNeed(s)
    const wisps = Math.max(stock.wisp, optional, Number(save))
    if (extra) {
      // Split long logging trips between opposite trail ends. Leave enough
      // daylight for the miner to return before the evening pack arrives.
      if (partner && splitLoad(stock.wood, stock.ore)) {
        // A partial load still costs a round trip through the snow. Count
        // mining trips for every recipe when sharing the logging runs.
        const trips = Math.ceil(stock.wood / tune.capacity) + Math.ceil(stock.ore / tune.capacity)
        const amount = Math.min(stock.wood, Math.floor(trips / 2) * tune.capacity)
        stock.wood -= amount
        tasks.push(this.gather(partner, 'wood', amount, true, s.day > 1))
        if (partner === extra) {
          yield* this.together(this.haul(stock), ...tasks)
          if (wisps) yield* this.wisps(extra, wisps)
          return
        }
      }
      const fruit = stock.berry
      stock.berry = 0
      // Collect the radios' sticks on the berry route while the miner
      // brings back ore. Both jobs can finish well before the wisp trip.
      const sticks = jobs.walkieTalkie ? stock.stick : 0
      stock.stick -= sticks
      yield* this.together(this.haul(stock), this.assist(extra, fruit, sticks, wisps), ...tasks)
    } else {
      yield* this.haul(stock)
      if (wisps) yield* this.wisps('a', wisps)
    }
  }
  *assist(id: string, fruit: number, sticks: number, wisps: number): Script {
    if (fruit) yield* this.gather(id, 'berry', fruit)
    if (sticks) yield* this.gather(id, 'stick', sticks)
    if (wisps) yield* this.wisps(id, wisps)
  }
  *haul(need: Stock): Script {
    // A car batch keeps the mill busy during a first berry or ore run.
    if (need.wood > 8 && (need.berry || need.ore)) {
      yield* this.gather('a', 'wood', 8, this.s.day > 1)
      need.wood -= 8
      for (const item of ['berry', 'ore'] as const) {
        if (!need[item]) continue
        // If the order takes at least three mining trips, make two before
        // logging again so the mill can keep making robots and consoles.
        const loads = item === 'ore' && need.ore > 2 * tune.capacity ? 2 : 1
        const units = Math.min(loads * tune.capacity, need[item])
        const collected = yield* this.gather('a', item, units)
        need[item] = Math.max(0, need[item] - collected)
      }
    }
    for (const item of ingredientIds) {
      const count = need[item]
      if (item === 'wisp' || item === 'cone' || !count) continue
      yield* this.gather('a', item, count, item === 'wood' && this.s.day > 1)
    }
  }
  *useMat(mat: Vec): Script {
    const { b } = this.t
    // Turn in place between the two mats. Walk back after a knockback.
    while (!b.hp || b.impactAt || dodging(b, this.s.now)) yield
    if (dist(b, stand(wrap, 1.8)) > 0.27) yield* this.station('b', wrap)
    yield* this.press('b', 'e', {}, mat)
  }
  *recover(item: Item, id = 'b'): Script {
    const drop = this.s.dropped.find((d) => d.item.id === item.id)
    assert(drop)
    yield* this.go(id, drop, drop, 0.5)
    yield* this.press(id, 'e', {}, drop)
    assert.equal(this.s.players[id].hand, item)
  }
  *deliver(toy: Toy, parcelsLeft = 1): Script {
    const s = this.s,
      b = this.t.b
    const earnBonus = s.owned.includes('ribbon')
    if (!toy.wrap && s.fold?.toy !== toy) {
      yield* this.station('b', wrap)
      // Make a double-bonus parcel while the mill waits for supplies.
      const idle = !s.mill.running && !s.mill.output.length && s.mill.queue.length
      const paper =
        earnBonus && idle && s.owned.includes('fancy')
          ? 'fancy'
          : s.owned.includes('bag')
            ? 'bag'
            : 'basic'
      if (paper === 'basic') yield* this.press('b', 'e', { choice: paper }, paperMat)
      else yield* this.press('b', 'wrap', { choice: paper }, wrap)
    }
    while (!toy.wrap || !b.hp) yield
    // The bow upgrade leaves wrapped parcels on the paper mat. A bite
    // during folding can also interrupt the automatic pickup.
    if (s.fold?.toy === toy) yield* this.useMat(paperMat)
    // Allow the planner's walk and handling time plus each remaining
    // fold. Skip the optional detour when the order is close to the bell.
    const circuit = 7800 + foldTime(s.owned.includes('bag') ? 'bag' : 'basic')
    // Leave a safety margin on the last day when there is no tomorrow
    // to make up for a dropped gift or a late pickup.
    const reserve = s.day === s.days ? 15_000 : 0
    const timeForBow = s.deadline - s.now > (parcelsLeft - 1) * circuit + 3200 + tune.tieBow + reserve
    if (earnBonus && timeForBow && !hasBow(toy) && !s.tying) yield* this.useMat(bowMat)
    if (s.tying?.toy === toy) {
      while (!toy.bow || !b.hp) yield
      yield* this.useMat(bowMat)
    }
    assert.equal(b.hand, toy)
    // A downed runner drops the parcel. After a revive, fetch that
    // same serial and check that it actually reached the tree.
    while (!s.parked.some((parcel) => parcel.id === toy.id)) {
      while (!b.hp) yield
      if (!b.hand) yield* this.recover(toy)
      yield* this.station('b', tree)
      // The slower crossing can include a fall and a revive en route.
      if (b.hp && b.hand === toy) yield* this.press('b', 'e', {}, tree)
    }
    assert.equal(b.hand, null)
    const time = seconds(s.now - s.started)
    if (!this.first) this.first = time
    this.dueAt = time
    if (recipes[toy.kind].inputs.wisp && s.dusk)
      this.duskDelivery = seconds(s.now - (s.deadline - duskDuration(s.days)))
  }
  protected canCollect() {
    return this.s.mill.output.length > 0
  }
  *production(jobs: Plan, surplus?: 'store' | 'deliver'): Script {
    const { b } = this.t,
      s = this.s
    const count = Object.values(jobs).reduce((a, b) => a + b, 0)
    yield* this.station('b', mill)
    const pending = { ...jobs }
    for (let i = 0; i < count; i++) {
      let room = tune.queue - s.mill.queue.reduce((n, q) => n + q.qty, 0)
      for (const k of ['console', 'robot', 'walkieTalkie', 'car', 'train', 'bird'] as const)
        if (pending[k] && room > 0) {
          const qty = Math.min(room, pending[k])
          yield* this.press('b', 'queue', { choice: k, qty }, mill)
          pending[k] -= qty
          room -= qty
        }
      while (!this.canCollect() || !b.hp) {
        if (s.difficulty === 'hard') {
          if (s.now > s.deadline - duskDuration(s.days) - 5000) this.guards.add('b')
          yield
          continue
        }
        // Meet an early courier at the chest. If they left at dusk, kite
        // in the open yard to avoid getting pinned while waiting for them.
        if (b.hp && s.dusk && s.enemies.some((e) => dist(e, b) < 6))
          yield* this.go('b', { x: b.x < 2 ? 11 : -2, z: this.lead ? -1.9 : 0 }, mill, 0.5)
        else yield
      }
      if (this.guards.has('b')) {
        while (!b.hp || s.enemies.some((e) => e.hp && dist(e, b) < 5)) yield
      }
      this.guards.delete('b')
      if (dist(b, mill) > tune.reach.mill) yield* this.station('b', mill)
      // A wolf can fall in front of the chute. Step to the other side
      // of it for the toy instead of taking the meat.
      for (const dx of [-1.95, 1.95]) {
        if (!target({ ...b, yaw: bearing(b, mill) }, s)?.drop) break
        yield* this.go('b', { x: mill.x + dx, z: mill.z + 0.86 }, mill)
      }
      if (!this.madeAt) this.madeAt = seconds(s.now - s.started)
      const serial = (s.mill.output[0] ?? emerging(s))!.id
      while (!b.hp) yield
      yield* this.press('b', 'e', {}, mill)
      // A bite during pickup can drop the toy or leave it in the chute.
      // After a revive find that exact parcel before starting a new job.
      if (!b.hp) {
        while (!b.hp) yield
        const drop = s.dropped.find((d) => d.item.id === serial)
        if (drop) yield* this.recover(drop.item)
        else if (!b.hand) {
          yield* this.station('b', mill)
          yield* this.press('b', 'e', {}, mill)
        }
      }
      const toy = b.hand
      assert(isToy(toy) && toy.id === serial)
      const extra = !match(s, toy.kind)
      if (extra && !surplus) throw Error('Unexpected extra')
      if (extra && surplus === 'store') {
        yield* this.station('b', chest)
        yield* this.press('b', 'e', {}, chest)
        assert(s.shelf.includes(toy))
      } else yield* this.deliver(toy, count - i)
      if (i < count - 1) yield* this.station('b', mill)
    }
    if (s.difficulty === 'hard') this.guards.add('b')
  }
  // Even a parcel knocked loose before the bell counts against unmade.
  *finishOvernight(): Script {
    const { s, b } = this.t
    // Cancel only unstarted units before rebuilding the queue from debt.
    // Otherwise an old job can consume sticks earmarked for the first axe.
    if (s.mill.queue.length) {
      yield* this.station('b', mill)
      while (s.mill.queue.length) yield* this.press('b', 'cancel', { id: s.mill.queue[0].id }, mill)
    }
    if (isToy(b.hand)) yield* this.deliver(b.hand)
    if (s.fold) yield* this.deliver(s.fold.toy)
    if (s.tying) yield* this.deliver(s.tying.toy)
    for (const { item } of [...s.dropped]) {
      if (!isToy(item) || !match(s, item.kind)) continue
      yield* this.recover(item)
      yield* this.deliver(item)
    }
    while (s.mill.running || s.mill.output.length) {
      yield* this.station('b', mill)
      while (!s.mill.output.length) yield
      yield* this.press('b', 'e', {}, mill)
      assert(isToy(b.hand))
      yield* this.deliver(b.hand)
    }
  }
  prepare(jobs: Plan) {
    const s = this.s
    if (s.fold || s.tying || s.orders.some((o) => o.day < s.day && o.done < o.qty)) {
      this.run(this.finishOvernight())
      Object.assign(jobs, unmade(s, workForToday(s)))
    }
    this.run(this.tool('a', 'axe'))
    if (s.owned.includes('shoes') && !this.t.a.footwear) this.run(this.snowshoes())
    if (s.owned.includes('pickaxe') && (jobs.robot || jobs.console || jobs.walkieTalkie))
      this.run(this.tool('a', 'pickaxe'))
    const cones = jobs.bird - s.stock.cone
    if (cones > 0 && !this.t.ids[2]) {
      const sticks = Math.max(0, jobs.bird * recipes.bird.inputs.stick! - s.stock.stick)
      this.run(this.pine('a', 'b', cones, sticks))
    }
  }
  day(priorities = plans[this.strategy]) {
    const { s } = this
    // On Hard, save for snowshoes so haulers can get home before the pack.
    if (s.difficulty === 'hard') priorities = ['walk', 'shoes', ...priorities]
    assert.equal(s.phase, 'working')
    this.first =
      this.madeAt =
      this.millWait =
      this.dueAt =
      this.duskDelivery =
      this.fenTrip =
      this.wispTime =
      this.wispPickup =
      this.hostile =
      this.slaps =
        0
    this.craftedWood = 0
    const startStock = { ...s.stock },
      day = s.day,
      weather = s.weather
    const offer = s.orders.filter((o) => o.day === day).map((o) => o.qty + ' ' + o.kind)
    const debt = s.orders.filter((o) => o.day < day).reduce((n, o) => n + o.qty - o.done, 0)
    const work = { ...s, orders: workForToday(s) }
    const due = wispNeed(work)
    const forecast = budget(work, [])
    assert(forecast.ok, JSON.stringify([s.day, forecast]))
    const jobs = unmade(work)
    if (this.strategy === 'debt' && day === 1) jobs.car--
    this.prepare(jobs)
    this.guards = new Set(s.difficulty === 'hard' ? this.t.ids : [])
    this.run(this.supplies(jobs), this.production(jobs))
    // Use spare daylight to stockpile sticks for both birds and the
    // four-to-one wood recipe. No resources are granted or staged.
    if (
      s.days === 12 &&
      s.difficulty === 'hard' &&
      s.day >= 5 &&
      s.day < 12 &&
      s.deadline - s.now > 64_000 &&
      s.stock.stick < 24 &&
      this.t.ids.length > 2
    ) {
      this.run(this.gather('a', 'stick', 8, true))
    }
    this.waitForBell()
    if ((s.phase as Phase) === 'defeat') throw new CrewDefeated('Crew down on day ' + day)
    const tally = s.tally!
    assert(tally, 'Expected tally, got ' + s.phase)
    const outstanding = tally.missing.reduce((n, o) => n + o.qty - o.done, 0)
    const before = designIds.filter((d) => !s.owned.includes(d)).length
    this.t.reveal()
    const picked: Design[] = []
    if ((s.phase as Phase) === 'snowflake') {
      if (!(day === 1 && this.strategy === 'lateVote')) {
        for (const d of priorities) {
          if (s.owned.includes(d)) continue
          if (buyBlock(s, d)) break
          this.t.ok('a', 'buy', { choice: d })
          picked.push(d)
        }
      }
      this.t.advance(90_000)
      this.t.unanimous()
    }
    const spending = tally.bank - s.bank
    this.spent += spending
    return {
      day,
      weather,
      offer,
      debt,
      outstanding,
      startStock,
      craftedWood: this.craftedWood,
      wispsRequired: due,
      fenTrip: this.fenTrip,
      duskToStock: this.wispTime,
      duskToTree: this.duskDelivery,
      wispsPicked: this.wispPickup,
      slaps: this.slaps,
      predatorExposure: seconds((this.hostile * 1000) / tune.hz),
      firstToy: this.madeAt,
      firstParcel: this.first,
      finalParcel: this.dueAt,
      millWaiting: seconds(this.millWait),
      made: tally.made,
      earnings: tally.earned,
      unlocks: picked,
      spent: spending,
      bank: s.bank,
      remainingDesigns: before - picked.length,
    }
  }
  campaign(shifts: number = this.s.days) {
    const days: ReturnType<Expedition['day']>[] = []
    try {
      while (days.length < shifts) days.push(this.day())
    } catch (error) {
      if (!(error instanceof CrewDefeated)) throw error
    }
    return {
      crew: this.t.ids.length,
      seed: this.seed,
      strategy: this.strategy,
      difficulty: this.s.difficulty,
      days,
      outcome: this.s.phase,
      score: this.s.score,
      spent: this.spent,
      errors: this.errors,
    }
  }
}

// A second pilot collects at the start of emergence and invests spare
// daylight in two extra loads of logs before the final shift.
export class PreparedCrew extends Expedition {
  protected canCollect() {
    return super.canCollect() || !!emerging(this.s)
  }
  waitForBell() {
    const { s } = this
    if (s.day >= 2 && s.day < s.days && s.deadline - s.now > 74_000)
      this.run(this.gather('a', 'wood', 8, true))
    super.waitForBell()
  }
}
