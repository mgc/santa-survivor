import assert from 'node:assert/strict'
import test from 'node:test'
import * as A from '@automerge/automerge'
import { destination } from '../src/client/guide.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { settleIcicle, walkUnderIce } from '../src/game/damage.ts'
import { flightTime } from '../src/game/drops.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { birchTrees, hangingTargets, highIcicles, patches, smallTrees } from '../src/game/yard.ts'
import { Expedition } from './expedition.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const sites = patches.filter((p) => p.item === 'ice')

test('the original 64 icicles hang from three standing birches and three Split Crown ledges', () => {
  assert.deepEqual(
    sites.map((p) => [p.id, p.capacity]),
    [4, 12, 12, 12, 12, 12].map((n, i) => ['ice' + i, n]),
  )
  assert.equal(sites.filter((p) => p.trunk).length, 3)
  assert.equal(
    sites.filter((p) => !p.high).reduce((n, p) => n + p.capacity, 0),
    40,
  )
  assert.equal(highIcicles.length, 2)
  assert.equal(highIcicles.filter((q) => q.patch.trunk).length, 1)
  for (const site of sites) {
    assert(site.iceMount)
    if (site.trunk) {
      assert(birchTrees.some((tree) => tree === site.trunk))
      assert(smallTrees.has(site.trunk.id), 'the birch is still choppable')
    }
    const q = hangingTargets.find((q) => q.patch === site)!
    assert(free(q, tune.radius), site.id)
    assert.equal(q.height > 3, !!site.high)
    const e = new Expedition(2, 1, 'wooden')
    e.run(e.patch('a', site))
    const { a, s } = e.t
    assert.equal(a.hp, tune.maxHealth)
    assert.equal(target(a, s)?.patch, site)
    if (site.high) {
      a.jumpUntil = s.now + 1000
      a.y = tune.liftHeight
      assert.match(e.t.send('a', 'e')!, /Lift a friend/)
      assert.equal(s.patches[site.id], site.capacity)
    } else {
      e.t.ok('a', 'e')
      assert(a.hand?.kind === 'bundle' && a.hand.items[0] === 'ice')
      assert.equal(s.patches[site.id], site.capacity - 1)
    }
  }
})

test('a falling birch sheds the remaining ice once, even if the room reloads', () => {
  for (const site of sites) {
    if (!site.trunk) continue
    const t = new Trial()
    const { a, s } = t
    const tree = site.trunk
    t.by('a', tree, 1.7, 0)
    a.hand = { kind: 'axe', id: ++s.serial }
    s.patches[site.id] = 3
    const peer = replica(t.game)
    t.ok('a', 'click', { choice: tree.id })
    assert.equal(s.patches[site.id], 3)
    t.ok('a', 'click', { choice: tree.id }, a.yaw, tune.chopDelay)
    const fall = s.timber[tree.id].fall!
    t.advance(fall.at - s.now)
    assert.equal(s.patches[site.id], 0)
    t.advance(fall.end - s.now)
    for (const view of [s, peer.sync(), peer.join()]) {
      assert.equal(view.dropped.filter((d) => d.source === site.id).length, 3)
      assert.equal(view.patches[site.id], 0)
      assert.equal(view.patches[tree.id], 3)
    }
  }
})

test('a pair can pick from the side and the guide accounts for height and ranged weapons', () => {
  for (const q of highIcicles) {
    const t = new Trial(2, 1)
    const a = t.by('a', q, 1.7, 0)
    const b = t.by('b', q, 2.8, 0)
    assert(!destination('ice', t.s, a)?.high)
    a.hand = { kind: 'bow', id: ++t.s.serial }
    assert.match(destination('ice', t.s, a)!.label, /Shoot down/)
    a.hand = null
    t.ok('a', 'lift', {}, bearing(a, b))
    t.step(10)
    assert.equal(destination('ice', t.s, b)?.high, 1)
    t.ok('b', 'e', {}, bearing(b, q))
    assert(b.hand?.kind === 'bundle' && b.hand.items[0] === 'ice')
    assert.equal(t.s.patches[q.id], q.patch.capacity - 1)
    assert.equal(a.hp, tune.maxHealth)
  }
})

test('only stocked high icicles get a single 30% roll per pass, including across handover', () => {
  const t = new Trial()
  const q = highIcicles[0]
  let rolls = 0
  const check = () => walkUnderIce(t.s, [t.a], () => (++rolls === 1 ? 0.3 : 0.29999))
  for (const site of sites.filter((p) => !p.high)) {
    t.by('a', site, 0, 0)
    check()
  }
  t.by('a', q, 1.25, 0)
  check()
  assert.equal(rolls, 0)
  const other = replica(t.game)
  t.by('a', q, 0, 0)
  check()
  assert.equal(other.sync().players.a.underIcicle?.id, q.id)
  const next = other.join()
  Object.assign(next.players.a, { x: q.x, z: q.z })
  walkUnderIce(next, [next.players.a], () => assert.fail('rerolled on handover'))
  for (let i = 0; i < 150; i++) check()
  assert.equal(rolls, 1)
  assert.equal(t.a.hp, tune.maxHealth)
  t.by('a', q, 1.25, 0)
  check()
  t.by('a', q, 0, 0)
  check()
  assert.equal(rolls, 2)
  const impact = t.a.underIcicle!.hitAt!
  assert.equal(other.sync().players.a.underIcicle?.hitAt, impact)
  const takeover = other.join()
  takeover.now = impact
  settleIcicle(takeover, takeover.players.a)
  settleIcicle(takeover, takeover.players.a)
  assert.equal(takeover.players.a.hp, 0)
  assert.equal(takeover.blood.length, 1)
  assert.equal(takeover.dropped.length, q.patch.capacity)
  t.advance(impact - t.s.now - 1)
  assert.equal(t.a.hp, tune.maxHealth)
  t.advance(1)
  assert.equal(t.a.hp, 0)
  t.by('b', q, 0, 0)
  walkUnderIce(t.s, [t.b], () => assert.fail('a bare branch cannot collapse'))
})

test('a solo icicle hit still counts when the impact lands on the final bell', () => {
  const solo = new Trial(1)
  solo.ok('a', 'solo')
  solo.advance(solo.s.deadline - solo.s.now - 180)
  solo.by('a', highIcicles[0], 0, 0)
  walkUnderIce(solo.s, [solo.a], () => 0)
  assert.equal(solo.a.underIcicle?.hitAt, solo.s.deadline)
  solo.bell()
  assert.equal(solo.s.phase, 'defeat')
  assert.equal(solo.s.defeated![0].hp, 0)
})

test('a collapse downs the walker, spills blood and leaves every remaining icicle for pickup', () => {
  for (const q of highIcicles) {
    const t = new Trial(2, 1)
    const { a, b, s } = t
    const peer = replica(t.game)
    t.by('a', q, 5, 0)
    a.hand = { kind: 'shotgun', id: ++s.serial }
    t.ok('a', 'click')
    assert.equal(peer.sync().patches[q.id], q.patch.capacity - 1)
    t.advance(900)
    t.by('b', q, 0, 0)
    t.game.coordinator = false
    t.step()
    assert.equal(b.hp, tune.maxHealth)
    t.game.coordinator = true
    t.step()
    const leading = s.dropped.find((d) => d.shard?.hitAt)!
    assert.equal(leading.shard?.index, 0)
    assert.equal(leading.shard?.hitAt, b.underIcicle?.hitAt)
    assert.equal(s.blood.length, 0)
    t.step(6)
    assert.equal(s.blood.length, 1)
    assert.equal(s.blood[0][6], tune.maxHealth)
    assert(s.flashes.some((f) => f.kind === 'icicle' && f.victimId === b.id))
    assert(s.flashes.some((f) => f.kind === 'down' && f.victimId === b.id))

    for (const view of [s, peer.sync(), peer.join()]) {
      assert.equal(view.players.b.hp, 0)
      assert.equal(view.patches[q.id], 0)
      const pieces = view.dropped.filter((d) => d.source === q.id)
      assert.equal(pieces.length, q.patch.capacity)
      assert.equal(new Set(pieces.map((d) => d.item.id)).size, pieces.length)
      for (const d of pieces) {
        assert(d.item.kind === 'bundle' && d.item.items[0] === 'ice')
        assert(free(d, tune.radius, view) && dist(d, q) < tune.reach.drop)
      }
    }
    t.advance(flightTime(s.dropped.at(-1)!))
    t.by('a', b, 1.4, 0)
    assert.match(target(a, s)!.label, /Revive/)
    t.holdE('a')
    assert.equal(peer.sync().players.b.hp, 50)
    const piece = target(a, s)!.drop!
    assert.equal(piece.source, q.id)
    t.ok('a', 'e')
    assert.deepEqual(a.hand, piece.item)
    assert.equal(peer.sync().dropped.length, q.patch.capacity - 1)
  }
})

test('a simultaneous shot or hand pick and a collapse cannot duplicate the last icicle', () => {
  const q = highIcicles[0]
  for (const action of ['shot', 'lift']) {
    const t = new Trial(3)
    t.s.patches[q.id] = 1
    const start = A.from(createDoc(t.game, 'a'))
    function attempt(collapse: boolean) {
      const client = new Trial(3)
      const projection = new Projection()
      projection.read(client.game, start, t.s.now, true)
      client.s.serial = collapse ? 300 : 400
      if (collapse) {
        const c = client.by('c', q, 0, 0)
        walkUnderIce(client.s, [c], () => 0)
        client.advance(200)
        assert.equal(c.hp, 0)
      } else if (action === 'lift') {
        const a = client.by('a', q, 1.7, 0)
        const b = client.by('b', q, 2.8, 0)
        client.ok('a', 'lift', {}, bearing(a, b))
        client.ok('b', 'e', {}, bearing(b, q))
      } else {
        client.by('a', q, 5, 0).hand = { kind: 'shotgun', id: ++client.s.serial }
        client.ok('a', 'click')
      }
      assert.equal(client.s.patches[q.id], 0)
      const edits = projection.changes(client.game)
      return A.change(A.clone(start), (doc) => edits.forEach((edit) => edit(doc)))
    }
    const merged = A.merge(attempt(true), attempt(false))
    const projection = new Projection()
    projection.read(t.game, merged, t.s.now)
    assert.equal(t.s.players.c.hp, 0)
    assert.equal(t.s.patches[q.id], 0)
    assert.equal(t.s.dropped.length, action === 'lift' ? 0 : 1)
    assert.equal(!!t.b.hand, action === 'lift')
  }
})
