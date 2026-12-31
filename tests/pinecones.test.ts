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
import { hangingTargets, orchard, smallTrees, stands } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const coneTargets = hangingTargets.filter((q) => q.patch.item === 'cone')
const holly = coneTargets.find((b) => b.id === 'cone2')!
function aim(t: Trial, weapon: 'bow' | 'shotgun', branch = holly) {
  // Shoot across the opening beside the generated trunk or ledge.
  const south =
    branch === holly ||
    branch.id.startsWith('lowCone') ||
    branch.id === 'ice3' ||
    branch.id === 'ice5'
  const p = t.by('a', branch, south ? 0 : 5, south ? 5 : 0)
  assert(free(p, tune.radius, t.s))
  p.hand = { id: ++t.s.serial, kind: weapon }
  p.angle = Math.atan2(
    elevation(branch.x, branch.z) + branch.height - elevation(p.x, p.z) - bowHeight,
    dist(p, branch),
  )
  assert(shotTargets(t.s, p, weapon).includes(branch), branch.id)
  return p
}

for (const weapon of ['bow', 'shotgun'] as const) {
  test(weapon + ' drops one pinecone or icicle per hit, collectible only after landing', () => {
    assert.equal(coneTargets.length, 9)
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
    p.yaw = bearing(p, holly)
    s.defenses.push({
      kind: 'barricade',
      id: ++s.serial,
      x: p.x,
      z: p.z - 0.8,
      hp: 180,
      hitAt: 0,
      fireAt: 0,
      yaw: 0,
    })
    assert(!shotTargets(s, p, weapon).includes(holly))
    s.defenses.length = 0
    if (weapon === 'bow') {
      p.angle = 0
      t.shoot()
    } else {
      p.z += 6
      t.ok('a', 'click')
    }
    assert.equal(s.dropped.length, 0)
    aim(t, weapon)
    s.patches[holly.id] = 0
    assert(!shotTargets(s, p, weapon).includes(holly))
    if (weapon === 'bow') t.shoot()
    else t.ok('a', 'click', {}, p.yaw, 2000)
    assert.equal(s.dropped.length, 0)
  })
}

function pick(t: Trial, id: string) {
  const p = t.by(id, holly)
  p.y = tune.liftHeight
  p.jumpUntil = t.s.now + 1000
  assert.equal(target(p, t.s)?.label, 'Take pinecone')
  t.ok(id, 'e')
}

test('white pines grow apart from mistletoe and only the two singles can be picked on foot', () => {
  const t = new Trial()
  assert(dist(holly, orchard) >= 5)
  assert.equal(new Set(coneTargets.map((b) => b.patch.trunk!.id)).size, 6)
  let picked = 0
  for (const q of coneTargets) {
    const trunk = q.patch.trunk!
    assert(smallTrees.has(trunk.id))
    assert.equal(stands.get(trunk.id)?.model, 'WhitePine')
    const p = t.by('a', q, 0, 0.65)
    const choice = target(p, t.s)
    assert.equal(choice?.patch?.id, q.id)
    if (q.patch.high) {
      assert(choice?.blocked, q.id)
    } else {
      assert(!choice?.blocked, q.id)
      t.ok('a', 'e')
      assert.equal(t.s.patches[q.id], 0)
      picked++
    }
  }
  assert.equal(picked, 2)
})

test('an axe sheds the remainder of a partly picked bough exactly once for the whole crew', () => {
  const t = new Trial()
  const trunk = holly.patch.trunk!
  const { s } = t
  const peer = replica(t.game)
  pick(t, 'b')
  t.by('b', orchard)
  const a = t.by('a', trunk, 0, 2)
  a.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'click', { choice: trunk.id }, a.yaw, tune.chopDelay)
  const remaining = holly.patch.capacity - 1
  assert.equal(peer.sync().patches[holly.id], remaining)
  assert.equal(s.dropped.length, 1)
  t.fellNotched('a', trunk)
  t.advance(1500)
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.equal(view.patches[holly.id], 0)
    assert.equal(view.patches[trunk.id], 3)
    const loose = view.dropped.filter((d) => d.source === holly.id)
    assert.equal(loose.length, remaining)
    assert.equal(new Set(loose.map((d) => d.item.id)).size, remaining)
    for (const d of loose) {
      assert.equal(d.height, holly.height)
      assert(d.item.kind === 'bundle' && d.item.items[0] === 'cone')
    }
  }
})

test('hand picking and repeated shots use one finite branch supply across reloads', () => {
  const t = new Trial()
  const { s } = t
  s.patches[holly.id] = 3
  const peer = replica(t.game)
  aim(t, 'shotgun')
  t.ok('a', 'click')
  assert.equal(peer.sync().patches[holly.id], 2)
  pick(t, 'b')
  assert.equal(peer.sync().patches[holly.id], 1)
  t.by('b', holly, 0, 5)
  t.ok('a', 'click', {}, t.a.yaw, 1700)
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.equal(view.patches[holly.id], 0)
    assert.equal(view.dropped.length, 2)
    assert.equal(view.players.b.hand?.kind, 'bundle')
  }
})

test('a concurrent pick or second shot cannot duplicate the final pinecone', () => {
  for (const hand of [false, true]) {
    const t = new Trial()
    t.s.patches[holly.id] = 1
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
    assert.equal(t.s.patches[holly.id], 0)
    assert.equal(t.s.dropped.length, hand ? 0 : 1)
    assert.equal(!!t.b.hand, hand)
    const edits = out.changes(t.game)
    const repaired = A.change(merged, (doc) => edits.forEach((edit) => edit(doc)))
    assert.equal(repaired.world.dropped.length, hand ? 0 : 1)
    assert.equal(repaired.cuts?.length, 2)
  }
})
