import assert from 'node:assert/strict'
import { sawSlots, station, type Saw } from '../src/game/cannon-body.ts'
import { dist, bearing, forward } from '../src/game/geometry.ts'
import { crafts } from '../src/game/recipes.ts'
import { sawDelay, sawWork } from '../src/game/saw.ts'
import { redwoodStrokes, timberTarget, blocksPerCut } from '../src/game/timber.ts'
import { bench, redwoods } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import type { unmade } from '../src/game/orders.ts'
import { Expedition, plans, seconds } from './expedition.ts'

const site = redwoods[0]
const pair = ['g', 'h']
// Carry the blade through the east gate, then pass to the right of the
// ice. The two last bends line the blade up with the southern redwood.
const trail = [
  [19.5, 1.5],
  [21, 1.5],
  [24.5, -1],
  [31.5, -9.5],
  [31, -11],
  [32.5, -13.5],
  [55, -34],
  [62.5, -44.5],
  [63.5, -50],
  [63.5, -57],
  [60.5, -62],
  [60, -67],
].map(([x, z]) => ({ x, z }))
const home = [...trail].reverse()
type Plan = ReturnType<typeof unmade>

// Two of the eight elves take a separate logging assignment while the
// others run the same production and delivery scripts as the control.
export class RedwoodExpedition extends Expedition {
  trips: { day: number; seconds: number; units: number }[] = []
  madeSaw = 0
  lifted = 0
  felled = 0

  day() {
    return super.day(['saw', ...plans[this.strategy]])
  }
  prepare(jobs: Plan) {
    super.prepare(jobs)
    const { s } = this
    if (!s.owned.includes('saw')) return
    if (!this.madeSaw) {
      this.run(
        this.gather('g', 'stone', crafts.saw.stone!),
        this.gather('h', 'wood', crafts.saw.wood!),
      )
      this.run(this.station('g', bench))
      this.run(this.press('g', 'craft', { choice: 'saw' }, bench))
      this.madeSaw = seconds(s.now - s.started)
    } else if (s.patches[site.id]) this.run(this.tool('g', 'axe'))
  }

  *supplies(jobs: Plan) {
    const saw = Object.values(this.s.saws)[0]
    if (!saw || !this.s.patches[site.id]) return yield* super.supplies(jobs)
    yield* this.together(super.supplies(jobs), this.logging(saw))
  }

  *crosscut(c: Saw) {
    const { s } = this
    yield* this.together(
      ...pair.map((id, i) => this.go(id, station(c.motion, sawSlots[i]), c.motion, 0.34)),
    )
    yield* this.together(...pair.map((id) => this.press(id, 'e', {}, c.motion)))
    assert(c.liftedAt)
    this.lifted = seconds(c.liftedAt - s.started)
    for (const q of [...trail, { x: site.x, z: site.z + 1.47 }]) {
      let ticks = 0
      while (dist(c.motion, q) > 0.16) {
        const yaw = bearing(c.motion, q),
          v = forward(yaw)
        const speed = Math.min(1, dist(c.motion, q) * 0.48)
        for (const id of pair) this.input(id, v.x * speed, v.z * speed, yaw)
        assert(ticks++ < 500 && c.liftedAt, 'Failed to carry the saw past ' + JSON.stringify(q))
        yield
      }
      for (const id of pair) this.input(id, 0, 0, c.motion.yaw)
      yield* this.wait(8)
    }
    for (let i = 0; i < redwoodStrokes; i++) {
      while (c.stroke && s.now - c.stroke.at < sawDelay) yield
      assert.equal(sawWork(s, c)?.site, site.id)
      yield* this.together(
        ...pair.map((id) =>
          this.press(id, i % 2 ? 'sawRight' : 'sawLeft', { choice: site.id, id: c.id }, site),
        ),
      )
      assert.equal(s.timber[site.id]?.strokes, i + 1)
    }
    this.felled = seconds(s.now - s.started)
    yield* this.press('g', 'e')
    const fall = s.timber[site.id].fall!
    while (!fall.settled) yield
    yield* this.go('g', { x: site.x, z: site.z + 1.85 }, site, 0.24)
  }
  *logging(c: Saw) {
    const { s } = this
    const elf = s.players.g
    const first = !this.felled
    // The hinge releases the first four. Send a single axe for up to
    // two more full loads per shift. Every piece has to reach the chest.
    for (let i = 0; i < (first ? 1 : 2) && s.patches[site.id]; i++) {
      if (first) yield* this.crosscut(c)
      else {
        const slot = elf.pack.findIndex((t) => t?.kind === 'axe')
        assert(slot >= 0)
        yield* this.press('g', 'equip', { qty: slot + 1 })
        yield* this.route('g', trail)
        yield* this.patch('g', site)
        const point = timberTarget(s, site, elf)!
        const before = s.patches[site.id]
        yield* this.press('g', 'click', { choice: site.id }, point)
        assert.equal(s.patches[site.id], before - blocksPerCut(site))
        while (s.now - elf.chopAt < tune.flight) yield
      }
      for (let j = 0; j < blocksPerCut(site); j++) {
        const d = s.dropped
          .filter((d) => d.source === site.id)
          .sort((a, b) => dist(a, elf) - dist(b, elf))[0]
        assert(d)
        yield* this.go('g', d, d, 1.4)
        yield* this.press('g', 'e', {}, d)
      }
      assert(elf.hand?.kind === 'bundle' && elf.hand.items.every((i) => i === 'wood'))
      const units = elf.hand.items.length
      assert.equal(units, blocksPerCut(site))
      yield* this.route('g', home)
      yield* this.unload('g')
      this.trips.push({ day: s.day, seconds: seconds(s.now - s.started), units })
    }
  }
}
