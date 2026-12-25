import assert from 'node:assert/strict'
import { Trial, type Choice } from './simulation.ts'
import { bearing, dist, forward, type Vec } from '../src/game/geometry.ts'
import { clear, free } from '../src/game/movement.ts'
import { pathTo } from '../src/game/navigation.ts'
import { designIds, buyBlock, type Design } from '../src/game/designs.ts'
import {
  chest,
  mill,
  bench,
  wrap,
  tree,
  patches,
  routes,
  east,
  fen,
  type Patch,
} from '../src/game/yard.ts'
import {
  emptyStock,
  ingredientIds,
  productIds,
  isToy,
  type Ingredient,
  type Product,
  type Toy,
  type Gear,
  type Stock,
} from '../src/game/items.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { match, unmade, wispNeed } from '../src/game/orders.ts'
import { target } from '../src/game/interaction.ts'
import { budget } from '../src/game/planner.ts'
import { tune } from '../src/game/rules.ts'
import type { Action } from '../src/game/player.ts'
import type { Phase } from '../src/game/world.ts'

// Deterministic movement scripts. No inventory or position writes, server
// shortcuts, forced deliveries or time acceleration inside the simulation.
// Each yield is a real 1/30 s step of the same simulation used by Colyseus.
type Script = Generator<void, void, void>
export type Strategy = 'balanced' | 'mechanical' | 'bankWisps' | 'lateAxe' | 'debt' | 'handOnly'
type Plan = Record<Product, number>
export const plans: Record<Strategy, Design[]> = {
  balanced: [
    'axe',
    'pickaxe',
    'electronic',
    'mechanical',
    'swiftMill',
    'walk',
    'bag',
    'shoes',
    'bigChute',
  ],
  bankWisps: ['axe', 'pickaxe', 'electronic', 'mechanical', 'swiftMill', 'walk', 'bag', 'shoes'],
  mechanical: [
    'axe',
    'pickaxe',
    'mechanical',
    'swiftMill',
    'ribbon',
    'walk',
    'screwdriver',
    'shoes',
  ],
  lateAxe: ['axe', 'pickaxe', 'mechanical', 'electronic', 'walk', 'swiftMill', 'bag', 'shoes'],
  debt: ['axe', 'pickaxe', 'mechanical', 'electronic', 'swiftMill', 'walk', 'bag', 'shoes'],
  handOnly: ['walk', 'shoes', 'bag', 'swiftMill', 'bigChute', 'trap', 'barricade', 'cane'],
}
export const seconds = (ms: number) => Number((ms / 1000).toFixed(2))

const throughGate = [
  { x: 2, z: 1.55 },
  east,
  ...[...routes.east].reverse().slice(1, [...routes.east].reverse().indexOf(fen) + 1),
]
const stand = (v: Vec, d = 1.75) => ({ x: v.x, z: v.z + d })
export class Expedition {
  t: Trial
  strategy: Strategy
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
  slaps = 0
  errors: string[] = []
  get s() {
    return this.t.s
  }
  constructor(crew: number, seed: number, strategy: Strategy) {
    this.t = new Trial(crew, seed)
    this.seed = seed
    this.strategy = strategy
  }
  tick() {
    const s = this.s
    if (s.dusk)
      for (const p of Object.values(s.players)) {
        if (!p.hp || p.impactAt || s.now - p.swingAt < tune.cooldown) continue
        const danger = s.enemies.find(
          (e) => e.hp > 0 && dist(p, e) < 2.21 && clear(p, e, undefined, s),
        )
        if (danger) {
          this.t.send(p.id, 'f', {}, bearing(p, danger))
          this.slaps++
        }
      }
    this.t.step()
  }
  run(...tasks: Script[]) {
    const s = this.s
    let running = tasks
    while (running.length && s.phase === 'working') {
      running = running.filter((g) => !g.next().done)
      if (s.mill.queue.length && !s.mill.running) this.millWait += 1000 / tune.hz
      if (s.dusk && s.enemies.some((e) => dist(e, this.t.a) < 10)) this.hostile++
      this.tick()
    }
    if (running.length) this.errors.push('Bell interrupted work on day ' + s.day)
  }
  *wait(n = 1): Script {
    for (let i = 0; i < n; i++) yield
  }
  input(id: string, x: number, z: number, yaw: number) {
    this.t.game.input(id, { round: this.s.round, seq: ++this.t.sequence, x, z, yaw }, this.s.now)
  }
  *press(id: string, key: Action['key'], args: Choice = {}, face?: Vec): Script {
    const p = this.s.players[id]
    while (p.impactAt) yield
    const yaw = face ? bearing(p, face) : p.yaw
    const block = this.t.send(id, key, args, yaw)
    if (block)
      throw Error(
        [id, key, JSON.stringify(args), block, 'near', p.x, p.z, 'on', this.s.day].join(' '),
      )
    yield* this.wait(5)
  }

  *go(id: string, to: Vec, look: Vec = to, tolerance = 0.27, r = 0.36): Script {
    const p = this.s.players[id]
    let path: Vec[] = []
    let steps = 0,
      previous = { x: p.x, z: p.z },
      stuck = 0
    while (dist(p, to) > tolerance) {
      if (steps++ > 1600)
        throw Error(
          'Route timeout ' +
            JSON.stringify({ id, day: this.s.day, at: [p.x, p.z], to, path: path.slice(0, 4) }),
        )
      if (!path.length || stuck > 6) {
        path = clear(p, to, undefined, this.s, undefined, r) ? [to] : [...pathTo(p, to, r), to]
        stuck = 0
      }
      if (steps % 6 === 1) {
        for (let j = path.length - 1; j > 0; j--)
          if (clear(p, path[j], undefined, this.s, undefined, r)) {
            path.splice(0, j)
            break
          }
      }
      while (path.length > 1 && dist(p, path[0]) < 0.35) path.shift()
      const next = path[0],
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
    yield* this.go(id, stand(station, station === tree ? 2.48 : 1.8), station)
  }
  *route(id: string, points: Vec[], tolerance = 0.65): Script {
    for (const p of points) yield* this.go(id, p, p, tolerance)
  }

  *patch(id: string, site: Patch): Script {
    const p = this.s.players[id]
    const spots = Array.from({ length: 16 }, (_, i) => {
      const dir = forward((i * Math.PI) / 8)
      return { x: site.x + dir.x * 1.68, z: site.z + dir.z * 1.68 }
    })
      .filter((q) => free(q, 0.48, this.s) && clear(q, site, site.id, this.s))
      .sort((a, b) => dist(a, p) - dist(b, p))
    assert(spots.length, site.id + ' has no reachable pickup')
    yield* this.go(id, spots[0], site, 0.24)
  }
  *gather(id: string, k: Ingredient, n: number, preferTool = false): Script {
    const p = this.s.players[id]
    while (n > 0) {
      const sites = patches.filter(
        (q) =>
          q.item === k &&
          !q.high &&
          this.s.patches[q.id] &&
          (!q.tool || this.s.owned.includes(q.tool)),
      )
      const cost = (q: Patch) => dist(p, q) + (preferTool && !q.tool ? 110 : 0)
      sites.sort((a, b) => cost(a) - cost(b))
      const q = sites[0]
      assert(q, 'Ran out of ' + k + ' day ' + this.s.day)
      if (q.tool) {
        const slot = p.pack.findIndex((t) => t?.kind === q.tool)
        if (p.hand?.kind !== q.tool) {
          assert(slot >= 0, 'Missing ' + q.tool)
          yield* this.press(id, 'equip', { qty: slot + 1 })
        }
      }
      yield* this.patch(id, q)
      const units = q.tool ? 1 : Math.min(n, tune.capacity, this.s.patches[q.id])
      for (let i = 0; i < units; i++) yield* this.press(id, 'e', {}, q)
      if (p.hand?.kind !== 'bundle')
        throw Error(
          'Expected bundle near ' + q.id + ' but got ' + JSON.stringify([p, target(p, this.s)]),
        )
      if (!p.hand.items.every((i) => i === k))
        throw Error('Wrong pickup at ' + q.id + ' ' + JSON.stringify(p.hand))
      n -= p.hand.items.length
      yield* this.station(id, chest)
      yield* this.press(id, 'e', {}, chest)
      assert(!p.hand, 'Bundle did not unload')
    }
  }
  *build(id: string, k: Gear): Script {
    for (const i of ingredientIds) {
      const missing = (crafts[k][i] ?? 0) - this.s.stock[i]
      if (missing > 0)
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
  *wisps(id: string, count: number): Script {
    const p = this.s.players[id],
      s = this.s
    yield* this.station(id, chest)
    while (!s.dusk) yield
    const begin = s.now
    yield* this.route(id, throughGate)
    for (let j = 0; j < count; j++) {
      const q = patches
        .filter((v) => v.item === 'wisp' && s.patches[v.id])
        .sort((a, b) => dist(a, p) - dist(b, p))[0]
      assert(q, 'Missing wild wisp')
      yield* this.patch(id, q)
      yield* this.press(id, 'e', {}, q)
      assert(p.hand?.kind === 'bundle' && p.hand.items.length === j + 1)
      this.wispPickup++
    }
    yield* this.route(id, [...throughGate].reverse())
    yield* this.station(id, chest)
    yield* this.press(id, 'e', {}, chest)
    this.fenTrip = seconds(s.now - begin)
    this.wispTime = seconds(s.now - (s.deadline - tune.duskStart))
  }
  *supplies(jobs: Plan): Script {
    const stock: Stock = emptyStock()
    for (const k of productIds)
      for (const a of ingredientIds) stock[a] += jobs[k] * (recipes[k].inputs[a] ?? 0)
    const s = this.s
    const logging = s.owned.includes('axe')
    const need = ingredientIds.map((a) => [a, Math.max(0, stock[a] - s.stock[a])] as const)
    const wait = need.find((v) => v[0] === 'wisp')![1]
    for (const [item, count] of need) {
      if (item === 'wisp' || !count) continue
      yield* this.gather('a', item, count, item === 'wood' && logging)
    }
    const optional = this.strategy === 'bankWisps' && s.day >= 2 && s.day < 5 ? 3 : 0
    if (wait || optional) yield* this.wisps('a', Math.max(wait, optional))
  }
  *deliver(toy: Toy): Script {
    const s = this.s,
      b = this.t.b
    yield* this.station('b', wrap)
    const paper = s.owned.includes('ribbon') ? 'ribbon' : s.owned.includes('bag') ? 'bag' : 'basic'
    if (paper === 'basic') yield* this.press('b', 'e', {}, wrap)
    else yield* this.press('b', 'wrap', { choice: paper }, wrap)
    while (!toy.wrap) yield
    assert.equal(b.hand, toy)
    yield* this.station('b', tree)
    yield* this.press('b', 'e', {}, tree)
    assert.equal(b.hand, null)
    const time = seconds(s.now - s.started)
    if (!this.first) this.first = time
    this.dueAt = time
    if (toy.kind === 'console' && s.dusk)
      this.duskDelivery = seconds(s.now - (s.deadline - tune.duskStart))
  }
  *production(jobs: Plan, surplus?: 'store' | 'deliver'): Script {
    const { b } = this.t,
      s = this.s
    const count = Object.values(jobs).reduce((a, b) => a + b, 0)
    yield* this.station('b', mill)
    const pending = { ...jobs }
    for (let i = 0; i < count; i++) {
      let room = tune.queue - s.mill.queue.reduce((n, q) => n + q.qty, 0)
      for (const k of ['console', 'robot', 'car', 'train', 'bird'] as const)
        if (pending[k] && room > 0) {
          const qty = Math.min(room, pending[k])
          yield* this.press('b', 'queue', { choice: k, qty }, mill)
          pending[k] -= qty
          room -= qty
        }
      while (!s.mill.output.length) yield
      if (!this.madeAt) this.madeAt = seconds(s.now - s.started)
      yield* this.press('b', 'e', {}, mill)
      const toy = b.hand
      assert(isToy(toy))
      const extra = !match(s, toy.kind)
      if (extra && !surplus) throw Error('Unexpected extra')
      if (extra && surplus === 'store') {
        yield* this.station('b', chest)
        yield* this.press('b', 'e', {}, chest)
        assert(s.shelf.includes(toy))
      } else yield* this.deliver(toy)
      if (i < count - 1) yield* this.station('b', mill)
    }
  }
  day() {
    const { s } = this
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
    const startStock = { ...s.stock },
      day = s.day,
      weather = s.weather
    const offer = s.orders.filter((o) => o.day === day).map((o) => o.qty + ' ' + o.kind)
    const debt = s.orders.filter((o) => o.day < day).reduce((n, o) => n + o.qty - o.done, 0)
    const due = wispNeed(s)
    const forecast = budget(s, [])
    assert(forecast.ok, JSON.stringify([s.day, forecast]))
    const jobs = unmade(s)
    if (this.strategy === 'debt' && day === 1) jobs.car--
    if (s.owned.includes('axe')) this.run(this.tool('a', 'axe'))
    if (s.owned.includes('pickaxe') && (jobs.robot || jobs.console))
      this.run(this.tool('a', 'pickaxe'))
    this.run(this.supplies(jobs), this.production(jobs))
    if (s.phase === 'working') {
      while (s.now + 1000 / tune.hz < s.deadline) this.tick()
      this.t.bell()
    }
    const tally = s.tally!
    assert(tally, 'Expected tally, got ' + s.phase)
    const outstanding = tally.missing.reduce((n, o) => n + o.qty - o.done, 0)
    const before = designIds.filter((d) => !s.owned.includes(d)).length
    this.t.reveal()
    const picked: Design[] = []
    if ((s.phase as Phase) === 'snowflake') {
      if (!(day === 1 && this.strategy === 'lateAxe')) {
        for (const d of plans[this.strategy]) {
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
  campaign() {
    const days = Array.from({ length: 5 }, () => this.day())
    return {
      crew: this.t.ids.length,
      seed: this.seed,
      strategy: this.strategy,
      days,
      outcome: this.s.phase,
      score: this.s.score,
      spent: this.spent,
      errors: this.errors,
    }
  }
}
