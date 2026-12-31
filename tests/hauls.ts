import assert from 'node:assert/strict'
import { Expedition, seconds } from './expedition.ts'
import { bearing, dist, type Vec } from '../src/game/geometry.ts'
import { cargoSize } from '../src/game/hauling.ts'
import { tune } from '../src/game/rules.ts'
import { chest, patches, routes } from '../src/game/yard.ts'
import { target } from '../src/game/interaction.ts'
import type { Sled } from '../src/game/world.ts'

type Run = Generator<void, void, void>
function* follow(e: Expedition, route: Vec[], riding?: Sled): Run {
  const p = e.t.a
  const driver = e.s.sleds.find((v) => v.id === p.sled) ?? p
  for (const q of route) {
    let n = 0
    while (dist(driver, q) > (riding ? (q === route.at(-1) ? 1.28 : 3.6) : 0.49)) {
      const d = dist(driver, q)
      if (++n > 430) throw Error('Stuck at ' + JSON.stringify({ p, q, riding }))
      e.input('a', (q.x - driver.x) / d, (q.z - driver.z) / d, bearing(driver, q))
      yield
    }
  }
  e.input('a', 0, 0, 0)
  yield* e.wait(riding ? 31 : 7)
}

// A controlled start at the head of the central lane. Keep the same standing
// tree, runner and route. Exclude the one-time Workbench prices and time.
export function haulTrial(withSled: boolean) {
  const e = new Expedition(2, 47, 'balanced'),
    { t } = e,
    { a, s } = t
  const log = patches.find((q) => q.id === 'wood3')!
  // Leave the passenger well outside the falling tree's reach.
  const parking = routes.timber.find((p) => p.z > log.z && dist(p, log) > 16)!
  const trail = [
    { x: -6.5, z: -6.2 },
    ...routes.lane.slice(0, -1).reverse(),
    ...routes.timber.slice(routes.timber.indexOf(parking), -1).reverse(),
  ]
  s.owned.push('sled')
  a.pack[0] = { kind: 'axe', id: ++s.serial }
  t.by('a', trail[0], 0, 0)
  const start = s.now
  const outbound: number[] = [],
    downhill: number[] = []
  if (withSled) {
    a.hand = { kind: 'sled', id: ++s.serial }
    t.ok('a', 'e', {}, 0)
    t.ok('a', 'push')
    assert(a.pushing)
    const v = s.sleds[0]
    t.by('b', v, 1.56, 0)
    t.ok('b', 'ride')
    assert.equal(v.riders.length, 1)
  }
  const count = withSled ? 1 : 4
  for (let i = 0; i < count; i++) {
    const beginning = s.now
    e.run(follow(e, trail))
    outbound.push(seconds(s.now - beginning))
    const v = s.sleds[0]
    if (v) t.ok('a', 'push')
    for (let j = 0; j < (v ? 4 : 1); j++) {
      t.ok('a', 'equip', { qty: 1 })
      e.run(e.patch('a', log))
      e.run(e.takeLoad('a', log, tune.capacity))
      assert.equal(t.a.hand?.kind, 'bundle', JSON.stringify({ j, a, v, elapsed: s.now - a.chopAt }))
      if (v) {
        if (dist(a, v) > tune.reach.sled) e.run(e.go('a', v))
        assert.equal(target({ ...a, yaw: bearing(a, v) }, s)?.kind, 'sled')
        t.ok('a', 'e', {}, bearing(a, v))
        assert.equal(cargoSize(v), (j + 1) * 4)
      }
    }
    const back = [...trail].reverse()
    if (v) {
      t.ok('b', 'ride')
      t.ok('a', 'ride')
      t.ok('b', 'ride')
      assert.deepEqual(v.riders, ['a', 'b'])
    }
    const depart = s.now
    e.run(follow(e, back, v))
    downhill.push(seconds(s.now - depart))
    if (v) {
      assert.equal(cargoSize(v), 16)
      assert.equal(target(a, s)?.kind, 'sled')
      t.ok('a', 'e', {}, bearing(a, v))
    } else {
      e.run(e.go('a', { x: -5, z: -2 }))
      e.run(e.station('a', chest))
      t.ok('a', 'e', {}, bearing(a, chest))
    }
  }
  assert.equal(s.stock.wood, 16)
  assert.equal(s.patches[log.id], log.capacity - 16)
  return {
    mode: withSled ? 'sled' : 'walking',
    riders: withSled ? 2 : 0,
    wood: s.stock.wood,
    trips: count,
    outbound,
    downhill,
    total: seconds(s.now - start),
  }
}
