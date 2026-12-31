import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene } from 'three'
import { destination } from '../src/client/guide.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { stepLength, tune } from '../src/game/rules.ts'
import { limits, pond } from '../src/game/terrain.ts'
import { wispAt, wispSites } from '../src/game/wisps.ts'
import { marshfire, marshLights } from '../src/marshfire.ts'
import { iceSeeds } from './ice-seeds.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function dusk(seed?: number) {
  const t = new Trial(2, seed)
  assert(wispSites.every((v) => !t.s.patches[v.id]))
  t.advance(t.s.deadline - t.s.now - 30_000)
  assert(t.s.dusk)
  t.s.enemies = []
  return t
}

test('the fen varies at dusk and sometimes lights up in the middle', () => {
  const choices = new Set<string>()
  const middle = wispSites.find((v) => dist(v, pond) === 0)!
  let central = 0
  for (let i = 1; i <= 24; i++) {
    const { s } = dusk(i)
    const active = wispSites.filter((v) => s.patches[v.id])
    assert(active.length >= s.dayCrew)
    choices.add(active.map((v) => v.id).join())
    if (s.patches[middle.id]) central++
  }
  assert(choices.size > 6)
  assert(central > 0 && central < 24)
})

test('wandering lights stay apart and cost at least two strides from any bank', () => {
  const { s } = dusk()
  const inset = 2 * stepLength(tune.speed) + tune.speed / tune.hz
  for (let i = 0; i < 600; i++) {
    const lights = wispSites.map((v) => wispAt(s, v, s.started + i * 100))
    for (const [j, q] of lights.entries()) {
      assert(pond.r - dist(pond, q) - tune.reach.wisp >= inset)
      for (const other of lights.slice(j + 1)) assert(dist(q, other) > 0.6)
    }
  }
  for (const v of wispSites) {
    const first = wispAt(s, v)
    assert(
      Array.from({ length: 12 }, (_, i) => wispAt(s, v, s.now + i * 1000)).some(
        (q) => dist(first, q) > 0.22,
      ),
    )
  }
})

test('a late guest, the guide and the pickup prompt follow the same moving target', () => {
  const t = dusk()
  const { s } = t
  const site = wispSites[0]
  for (const v of wispSites) s.patches[v.id] = Number(v === site)
  const p = t.by('a', pond, 0, 7.5)
  p.iceSeed = iceSeeds.safe
  const peer = replica(t.game)
  const guest = peer.join()
  assert.deepEqual(wispAt(guest, site, s.now), wispAt(s, site))
  let caught = false
  for (let i = 0; i < 60; i++) {
    const q = wispAt(s, site)
    assert(dist(destination('wisp', s, p)!, q) < 1e-6)
    const prompt = target(p, s)
    if (prompt?.patch?.id === site.id) {
      assert.deepEqual(prompt.patch, wispAt(guest, site, s.now))
      assert(p.iceSteps >= 2 && p.iceSteps < 3)
      t.ok('a', 'e', {}, bearing(p, q), 0)
      caught = true
      break
    }
    t.game.input('a', { x: 0, z: -1, yaw: 0, seq: ++t.sequence, round: s.round }, s.now)
    t.step()
  }
  assert(caught)
  assert(p.hand?.kind === 'bundle' && p.hand.items[0] === 'wisp')
  assert.equal(peer.sync().patches[site.id], 0)
  assert.equal(peer.join().patches[site.id], 0)
  assert(!target(p, s)?.patch)
})

test('the blue lights track their wisps and stop illuminating the ice on pickup', () => {
  const t = dusk()
  const { s } = t
  const first = wispSites[0],
    second = wispSites[4]
  for (const v of wispSites) s.patches[v.id] = Number(v === first || v === second)
  const p = t.by('a', wispAt(s, first), 0, 0.2)
  const lights = marshLights()
  const update = marshfire(new Scene(), lights)
  const draw = () => {
    update(s, p, s.now, p)
    return lights.fires.value.slice(0, lights.fireCount.value)
  }
  const both = draw()
  assert.equal(both.length, 2)
  for (const v of [first, second]) {
    assert(both.some((fire) => fire.w > 0 && dist(fire, wispAt(s, v)) < 1e-6))
  }
  t.ok('a', 'e', {}, p.yaw, 0)
  const remaining = draw()
  assert.equal(remaining.length, 1)
  assert(dist(remaining[0], wispAt(s, second)) < 1e-6)
  t.by('a', { x: limits.right - 2, z: limits.south - 2 })
  assert.equal(draw().length, 0)
})
