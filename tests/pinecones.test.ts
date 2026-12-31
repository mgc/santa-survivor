import assert from 'node:assert/strict'
import test from 'node:test'
import * as A from '@automerge/automerge'
import { createDoc, Projection } from '../src/coop/state.ts'
import { bowHeight } from '../src/game/bow.ts'
import { shotTargets } from '../src/game/damage.ts'
import { flightTime } from '../src/game/drops.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { elevation } from '../src/game/terrain.ts'
import { forest, hangingTargets, orchard, smallTrees, stands } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const coneTargets = hangingTargets.filter((q) => q.patch.item === 'cone')
const pair = coneTargets.find((b) => b.patch.high === 1)!
function aim(t: Trial, weapon: 'bow' | 'shotgun', branch = pair) {
  // Find a clear line of sight to this branch, out of the other trees.
  for (let i = 0; i < 24; i++) {
    const yaw = (i * Math.PI) / 12
    const p = t.by('a', branch, 5 * Math.sin(yaw), 5 * Math.cos(yaw))
    if (!free(p, tune.radius, t.s)) continue
    p.hand = { id: ++t.s.serial, kind: weapon }
    p.angle = Math.atan2(
      elevation(branch.x, branch.z) + branch.height - elevation(p.x, p.z) - bowHeight,
      dist(p, branch),
    )
    const hits = shotTargets(t.s, p, weapon)
    if (hits.length === 1 && hits[0] === branch) return p
  }
  assert.fail('No clear shot to ' + branch.id)
}

for (const weapon of ['bow', 'shotgun'] as const) {
  test(weapon + ' drops one pinecone or icicle per hit, collectible only after landing', () => {
    for (const branch of hangingTargets) {
      const t = new Trial()
      const { s } = t
      const a = aim(t, weapon, branch)
      const peer = replica(t.game)
      if (weapon === 'bow') {
        t.shoot(a.yaw, a.angle, 0)
        assert.equal(s.dropped.length, 0)
        t.advance(300)
        assert.equal(Object.keys(s.arrows).length, 0)
      } else {
        t.ok('a', 'click')
        assert(
          s.flashes
            .at(-1)
            ?.spread?.hits.some(
              (p) => dist(p, branch) < 0.01 && p.y === elevation(p.x, p.z) + branch.height,
            ),
        )
      }
      const drops = s.dropped.filter((q) => q.source === branch.id)
      assert.equal(drops.length, 1)
      const drop = drops[0]
      assert.equal(drop.height, branch.height)
      assert.equal(dist(drop.from, branch), 0)
      assert(dist(drop, branch) < tune.reach.drop && free(drop, 0.32, s))
      assert.deepEqual(drop.item, { id: drop.item.id, kind: 'bundle', items: [branch.patch.item] })
      for (const view of [s, peer.sync(), peer.join()]) {
        assert.equal(view.patches[branch.id], branch.patch.capacity - 1)
        assert.deepEqual(
          view.dropped.find((d) => d.source === branch.id),
          drop,
        )
      }
      t.by('a', drop, 0, 0.45)
      t.advance(flightTime(drop) - 1)
      assert.notEqual(target(a, s)?.drop, drop)
      t.advance(1)
      assert.equal(target(a, s)?.drop, drop)
      t.ok('a', 'e')
      assert.deepEqual(a.hand, drop.item)
      assert.equal(a.pack[0]?.kind, weapon)
      assert.equal(peer.sync().players.a.hand?.id, drop.item.id)
      assert(!peer.join().dropped.some((q) => q.item.id === drop.item.id))
    }
  })

  test(weapon + ' checks cover, aim and remaining supply before dislodging a cone', () => {
    const t = new Trial()
    const { s } = t
    const p = aim(t, weapon)
    p.yaw += Math.PI / 2
    assert.deepEqual(shotTargets(s, p, weapon), [])
    p.yaw = bearing(p, pair)
    s.defenses.push({
      kind: 'barricade',
      id: ++s.serial,
      x: p.x + (pair.x - p.x) * 0.16,
      z: p.z + (pair.z - p.z) * 0.16,
      hp: 180,
      hitAt: 0,
      fireAt: 0,
      yaw: 0,
    })
    assert(!shotTargets(s, p, weapon).includes(pair))
    s.defenses.length = 0
    if (weapon === 'bow') {
      p.angle = 0
      t.shoot()
    } else {
      p.x += p.x - pair.x
      p.z += p.z - pair.z
      t.ok('a', 'click')
    }
    assert.equal(s.dropped.length, 0)
    aim(t, weapon)
    s.patches[pair.id] = 0
    assert(!shotTargets(s, p, weapon).includes(pair))
    if (weapon === 'bow') t.shoot()
    else t.ok('a', 'click', {}, p.yaw, 2000)
    assert.equal(s.dropped.length, 0)
  })
}

function pick(t: Trial, id: string) {
  const p = t.by(id, pair, 0, 0.55)
  p.y = tune.liftHeight
  p.jumpUntil = t.s.now + 1000
  assert.equal(target(p, t.s)?.label, 'Take pinecone')
  t.ok(id, 'e')
}

test('ten percent of the small spruces grow one cone apiece, away from mistletoe', () => {
  const t = new Trial()
  const spruces = forest.filter((p) => stands.get(p.id)?.model === 'BlueSpruce')
  assert.equal(coneTargets.length, Math.round(spruces.length / 10))
  assert.equal(new Set(coneTargets.map((b) => b.patch.trunk!.id)).size, coneTargets.length)
  const tiers = [0, 0, 0]
  for (const q of coneTargets) {
    const trunk = q.patch.trunk!
    assert(smallTrees.has(trunk.id))
    assert.equal(stands.get(trunk.id)?.model, 'BlueSpruce')
    assert(dist(q, orchard) >= 5)
    assert(free(q, tune.radius, t.s))
    assert.equal(q.patch.capacity, 1)
    const tier = q.patch.high!
    tiers[tier]++
    assert(q.height > tune.liftHeight * tier + 1)
    assert(q.height < tune.liftHeight * tier + 2.1)
    const p = t.by('a', q, 0, 0.35)
    const choice = target(p, t.s)
    assert.equal(choice?.patch?.id, q.id)
    if (q.patch.high) {
      assert(choice?.blocked, q.id)
    } else {
      assert(!choice?.blocked, q.id)
      t.ok('a', 'e')
      assert.equal(t.s.patches[q.id], 0)
      p.hand = null
    }
  }
  assert(tiers[0] && tiers[2] && tiers[1] > tiers[0] + tiers[2])
})

test('felling sheds a single unpicked cone once for the whole crew', () => {
  for (const picked of [false, true]) {
    const t = new Trial()
    const trunk = pair.patch.trunk!
    const { s } = t
    const peer = replica(t.game)
    if (picked) pick(t, 'b')
    t.by('b', orchard)
    const a = t.by('a', trunk, 0, 2)
    a.hand = { kind: 'axe', id: ++s.serial }
    t.ok('a', 'click', { choice: trunk.id }, a.yaw, tune.chopDelay)
    const remaining = picked ? 0 : 1
    assert.equal(peer.sync().patches[pair.id], remaining)
    assert.equal(s.dropped.length, 1)
    t.fellNotched('a', trunk)
    t.advance(1500)
    for (const view of [s, peer.sync(), peer.join()]) {
      assert.equal(view.patches[pair.id], 0)
      assert.equal(view.patches[trunk.id], 3)
      const loose = view.dropped.filter((d) => d.source === pair.id)
      assert.equal(loose.length, remaining)
      assert.equal(new Set(loose.map((d) => d.item.id)).size, remaining)
      for (const d of loose) {
        assert.equal(d.height, pair.height)
        assert(d.item.kind === 'bundle' && d.item.items[0] === 'cone')
      }
    }
  }
})

test('the second shot cannot dislodge another cone, even across reloads', () => {
  const t = new Trial()
  const { s } = t
  const peer = replica(t.game)
  aim(t, 'shotgun')
  t.ok('a', 'click')
  assert.equal(peer.sync().patches[pair.id], 0)
  t.ok('a', 'click', {}, t.a.yaw, 1700)
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.equal(view.patches[pair.id], 0)
    assert.equal(view.dropped.length, 1)
  }
})

test('a concurrent pick or second shot cannot duplicate the final pinecone', () => {
  for (const hand of [false, true]) {
    const t = new Trial()
    const start = A.from(createDoc(t.game, 'a'))
    function take(serial: number, byHand: boolean) {
      const client = new Trial()
      const projection = new Projection()
      projection.read(client.game, start, t.s.now, true)
      client.s.serial = serial
      if (byHand) pick(client, 'b')
      else {
        aim(client, 'shotgun')
        client.ok('a', 'click')
      }
      const edits = projection.changes(client.game)
      return A.change(A.clone(start), (doc) => edits.forEach((edit) => edit(doc)))
    }
    const merged = A.merge(take(300, false), take(400, hand))
    const out = new Projection()
    out.read(t.game, merged, t.s.now)
    assert.equal(t.s.patches[pair.id], 0)
    assert.equal(t.s.dropped.length, hand ? 0 : 1)
    assert.equal(!!t.b.hand, hand)
    const edits = out.changes(t.game)
    const repaired = A.change(merged, (doc) => edits.forEach((edit) => edit(doc)))
    assert.equal(repaired.world.dropped.length, hand ? 0 : 1)
    assert.equal(repaired.cuts?.length, 2)
  }
})
