import type { CampaignDays } from '../src/game/campaign.ts'
import assert from 'node:assert/strict'
import { bearing, type Vec } from '../src/game/geometry.ts'
import { designs, priceFor, type Design } from '../src/game/designs.ts'
import type { Action } from '../src/game/player.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { tune } from '../src/game/rules.ts'
import { weaponStats } from '../src/game/damage.ts'
import { drawTime } from '../src/game/bow.ts'
import { Shift } from '../src/game/shift.ts'
import { chest, bench, mill, wrap, tree, selectValley } from '../src/game/yard.ts'

// Keep references captured by rule fixtures (trees, branches and roosts)
// on the same generated valley as their controlled-clock campaigns.
let sampleMap: number
export function trialMap(seed: number) {
  selectValley(seed)
  sampleMap = seed
}
trialMap(1)

export type Choice = Pick<Action, 'choice' | 'qty' | 'angle' | 'id' | 'price'>

// Controlled-clock fixture. Only deterministic rule tests place actors
// directly. The expedition driver moves through the real physics instead.
export class Trial {
  game: Shift
  sequence = 0
  ids: string[] = []
  get s() {
    return this.game.s
  }
  get a() {
    return this.s.players.a
  }
  get b() {
    return this.s.players.b
  }
  constructor(
    crew = 2,
    seed = 72566,
    difficulty: Difficulty = 'easy',
    days: CampaignDays = 5,
    mapSeed = sampleMap,
  ) {
    this.game = new Shift(seed, mapSeed)
    for (const id of 'abcdefghij'.slice(0, crew)) {
      this.game.join(id, 1_000_000)
      this.ids.push(id)
    }
    if (difficulty !== 'easy') this.ok('a', 'difficulty', { choice: difficulty })
    if (this.s.days !== days) this.ok('a', 'campaign', { qty: days })
    this.unanimous()
  }
  send(id: string, key: Action['key'], args: Choice = {}, yaw = this.s.players[id].yaw, delay = 0) {
    const quote =
      key === 'buy' && args.choice && Object.hasOwn(designs, args.choice)
        ? priceFor(this.s, args.choice as Design)
        : undefined
    return this.game.press(
      id,
      { key, seq: ++this.sequence, round: this.s.round, yaw, price: quote, ...args },
      this.s.now + delay,
    )
  }
  ok(id: string, key: Action['key'], args: Choice = {}, yaw = this.s.players[id].yaw, delay = 150) {
    assert.equal(
      this.send(id, key, args, yaw, delay),
      undefined,
      id + ' ' + key + ' ' + JSON.stringify(args),
    )
  }
  shoot(yaw = this.a.yaw, angle = this.a.angle, travel = 350) {
    this.ok('a', 'draw', { angle }, yaw, weaponStats.bow.cooldown)
    this.ok('a', 'loose', { angle }, yaw, drawTime)
    this.advance(travel)
  }
  unanimous() {
    for (const id of this.ids) this.ok(id, 'ready', {}, 0, 0)
  }
  advance(ms: number) {
    this.game.advance(this.s.now + ms)
  }
  holdE(id: string, args: Choice = {}) {
    this.ok(id, 'e', args)
    const at = this.s.now
    for (const ms of [350, tune.reviveHold]) {
      this.game.input(
        id,
        {
          x: 0,
          z: 0,
          yaw: this.s.players[id].yaw,
          round: this.s.round,
          seq: ++this.sequence,
          useHeld: ms < tune.reviveHold,
        },
        at + ms,
      )
      this.game.advance(at + ms)
    }
  }
  step(n = 1) {
    for (let i = 0; i < n; i++) this.game.step(this.s.now + 1000 / tune.hz)
  }
  by(id: string, v: Vec, dx = 0, dz = v === tree ? 2.5 : 1.65) {
    const p = this.s.players[id]
    Object.assign(p, { x: v.x + dx, z: v.z + dz, vx: 0, vz: 0, y: 0, vy: 0 })
    p.face = p.yaw = bearing(p, v)
    return p
  }
  fellNotched(id: string, site: Vec & { id: string }) {
    this.by(id, site, 1.56, 0)
    this.ok(id, 'click', { choice: site.id }, bearing(this.s.players[id], site), tune.chopDelay)
    const fall = this.s.timber[site.id].fall!
    this.advance(fall.end - this.s.now)
    // Work from beside the stump, in reach of both the butt and the first piece.
    return this.by(id, fall.rest, 1.36, site.z - fall.rest.z + 0.34)
  }
  settings(id: string, k: 'mill' | 'bench' | 'chest' | 'wrap') {
    return this.by(id, { mill, bench, chest, wrap }[k])
  }
  bell() {
    assert.equal(this.s.phase, 'working')
    this.game.advance(this.s.deadline)
  }
  reveal() {
    assert.equal(this.s.phase, 'tally')
    this.game.advance(this.s.deadline)
  }
  next(...choices: Design[]) {
    this.bell()
    this.reveal()
    if (this.s.phase === 'snowflake') {
      for (const choice of choices) this.ok('a', 'buy', { choice })
      this.unanimous()
    }
  }
  siege() {
    for (let i = 0; i < this.s.days; i++) this.next()
    assert.equal(this.s.phase, 'siege')
  }
}
