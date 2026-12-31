import assert from 'node:assert/strict'
import test from 'node:test'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { elevation, limits } from '../src/game/terrain.ts'
import {
  alongBole,
  boleLength,
  boleRadius,
  cutHeight,
  fell,
  logLength,
  logRise,
  timberPose,
  timberShock,
  timberSites,
  timberStep,
  timberTarget,
  trunkSize,
} from '../src/game/timber.ts'
import { smallTrees } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

const site = timberSites[0]
const click = { choice: site.id }
function standing(n = 2, distance = 1.68) {
  const t = new Trial(n)
  t.by('a', site, 0, -distance)
  t.a.hand = { kind: 'axe', id: ++t.s.serial }
  t.ok('a', 'click', click)
  return t
}
function split(t: Trial) {
  t.by('a', site, 1.58, 0)
  t.ok('a', 'click', click, t.a.yaw, tune.chopDelay)
  return t.s.timber[site.id].fall!
}

test('the notch points at the first cutter. Staying there gets them hit, stepping aside leaves them safe', () => {
  for (const yaw of [0, Math.PI * 0.33, Math.PI, -Math.PI * 0.5])
    for (const stepAside of [true, false]) {
      const t = new Trial()
      const dir = forward(yaw)
      const p = t.by('a', site, 1.75 * dir.x, 1.75 * dir.z)
      p.hand = { kind: 'axe', id: ++t.s.serial }
      t.ok('a', 'click', click)
      const notch = t.s.timber[site.id].notch
      assert(Math.cos(notch - yaw) > 0.99999)
      if (stepAside) t.by('a', site, 1.62 * dir.z, -1.62 * dir.x)
      t.ok('a', 'click', click, p.yaw, tune.chopDelay)
      const f = t.s.timber[site.id].fall!
      assert.equal(f.yaw, notch)
      t.advance(f.end - t.s.now)
      assert.equal(p.hp, stepAside ? 100 : 0)
      assert.deepEqual(f.hits, stepAside ? [] : ['a'])
      assert.equal(t.s.patches[site.id], 15)
    }
})

test('the first piece and notch survive a change of cutter, and falling wood cannot be harvested', () => {
  const t = standing()
  const { s } = t
  assert.equal(s.timber[site.id].notch, bearing(site, t.a))
  assert.equal(s.patches[site.id], 15)
  assert.equal(s.dropped[0].source, site.id)
  t.advance(tune.flight)
  assert.equal(target(t.a, s)?.cut?.id, site.id)
  t.ok('a', 'e')
  assert.equal(s.dropped.length, 0)
  assert.equal(t.a.hand?.kind, 'bundle')
  t.by('a', site, 0, 3.6)
  assert.equal(s.stats.a.wood, 1)
  assert.equal(s.stats.a.resources, 1)
  t.by('b', site, -1.65, 0)
  t.b.hand = { kind: 'axe', id: ++s.serial }
  t.ok('b', 'click', click)
  const f = s.timber[site.id].fall!
  assert(f && f.yaw === s.timber[site.id].notch)
  assert(Math.cos(f.yaw) > 0.9999)
  assert.equal(s.patches[site.id], 15)
  t.advance(f.impact - s.now)
  assert.equal(toolSite(t.b, target(t.b, s)), undefined)
  t.ok('b', 'click', click)
  assert.equal(s.patches[site.id], 15)
  assert.equal(s.dropped.length, 0)
  t.advance(f.end - s.now)
  assert(f.settled)
  const q = alongBole(f.rest, f.yaw, logLength(15) - 0.4)
  const dir = forward(f.yaw + Math.PI / 2)
  t.by('b', q, 1.5 * dir.x, 1.5 * dir.z)
  assert(dist(t.b, site) > 10)
  assert.equal(target(t.b, s)?.label, 'Chop fallen log')
  t.ok('b', 'click', click)
  assert.equal(s.patches[site.id], 14)
  assert.equal(s.dropped.length, 1)
  assert.equal(s.stats.b.wood, 1)
  assert.equal(s.stats.b.resources, 0)
  assert(dist(s.dropped[0], t.b) < tune.reach.drop)
  assert.equal(s.dropped[0].source, site.id)
  assert(logRise(s, alongBole(f.rest, f.yaw, 1)) > 1)
  assert.equal(logRise(s, t.b), 0)
  assert.equal(logRise(s, s.dropped[0]), 0)
  assert(!timberTarget(s, site, site) || dist(timberTarget(s, site, site)!, site) > 1)
})

test('the four extra oak clearings each have room to fell an oak and harvest sixteen logs', () => {
  const t = new Trial()
  const { a, s } = t
  const oaks = timberSites.filter((q) => /^wood1[0-3]$/.test(q.id))
  assert.equal(oaks.length, 4)
  a.hand = { kind: 'axe', id: ++s.serial }
  for (const oak of oaks) {
    const strike = () => t.ok('a', 'click', { choice: oak.id }, a.yaw, tune.chopDelay)
    t.by('a', oak)
    assert(free(a, tune.radius, s))
    assert.equal(toolSite(a, target(a, s)), oak.id)
    strike()
    t.fellNotched('a', oak)
    const fall = s.timber[oak.id].fall!
    t.by('a', alongBole(fall.rest, fall.yaw, 0.5), 1.48, 0)
    assert(free(a, tune.radius, s))
    for (let i = 0; i < 15; i++) {
      assert.equal(toolSite(a, target(a, s)), oak.id)
      strike()
    }
    assert.equal(s.patches[oak.id], 0)
    assert.equal(s.dropped.filter((d) => d.source === oak.id).length, 16)
  }
})

test('beside intersecting logs, E picks up loose wood while C still names the aimed log', () => {
  const t = standing()
  const f = split(t)
  t.advance(f.end - t.s.now)
  const strike = alongBole(f.rest, f.yaw, 3)
  t.by('a', strike, 1.65, 0)
  const loose = t.s.dropped[0]
  Object.assign(loose, { x: t.a.x - 0.4, z: t.a.z, source: timberSites[1].id })
  const q = target(t.a, t.s)
  assert.equal(q?.drop, loose)
  assert.equal(toolSite(t.a, q), site.id)
  t.ok('a', 'e')
  assert.equal(t.s.dropped.length, 0)
  assert.equal(t.s.patches[site.id], 15)
})

test('the falling trunk knocks down multiple people once, misses the branches and leaves the cutter safe', () => {
  for (const step of [1000 / 120, 1000 / 30, 170, 4000]) {
    const t = standing(6, 1.025)
    const { s } = t
    const victim = t.by('b', site, 0.16, -5)
    const held = (victim.hand = { kind: 'axe' as const, id: ++s.serial })
    const tip = t.by('c', site, 0, -12)
    const needles = t.by('d', site, 1.4, -9)
    const protectedElf = t.by('e', site, -0.2, -7)
    const distant = t.by('f', site, 0, -17)
    const f = split(t)
    // Preserve the game's short grace period following a rescue.
    protectedElf.healAt = f.impact - 80
    while (!f.settled) t.advance(Math.min(f.end - s.now, step))
    assert.equal(victim.hp, 0)
    assert.equal(tip.hp, 0)
    assert.deepEqual(f.hits.slice().sort(), ['b', 'c'])
    assert.equal(t.a.hp, 100)
    for (const missed of [distant, needles, protectedElf]) assert.equal(missed.hp, 100)
    assert.equal(victim.hand, null)
    assert.equal(s.dropped.filter((d) => d.item.id === held.id).length, 1)
    assert(victim.knock && dist(victim.knock.from, victim) > 1.9)
    assert(free(victim, tune.radius - 0.001, s))
    assert.equal(s.flashes.filter((e) => e.kind === 'down').length, step === 4000 ? 2 : 0)
    assert.equal(s.blood.length, 2)
    t.advance(tune.knockTime + 1)
    t.by('d', victim, 1.25, 0)
    assert.equal(target(needles, s)?.kind, 'revive')
    t.holdE('d')
    assert.equal(victim.hp, 50)
    assert.equal(victim.knock, null)
    t.by('b', site, 0.16, -5)
    t.advance(3500)
    assert.equal(victim.hp, 50)
    assert.equal(s.blood.length, 2)
  }
})

test('a sidestep during the fall avoids the strike. Impact feedback uses the whole trunk and decays', () => {
  const t = standing()
  const { s } = t
  t.by('b', site, 0, -8)
  const f = split(t)
  t.advance(f.impact - s.now - 680)
  const q = alongBole(f.rest, f.yaw, 10)
  const now = f.impact + 25
  assert.equal(timberShock(s, q, f.impact - 1), 0)
  assert(Math.abs(timberShock(s, q, now)) > 0.65)
  assert.equal(timberShock(s, { x: q.x + 27, z: q.z }, now), 0)
  assert.equal(timberShock(s, q, f.impact + 500), 0)
  for (let i = 0; i < 20; i++) {
    t.game.input('b', { seq: ++t.sequence, round: s.round, x: 1, z: 0, yaw: 0 }, s.now)
    t.step()
  }
  t.advance(f.end - s.now)
  assert.equal(t.b.hp, 100)
  assert.deepEqual(f.hits, [])
})

test('the bell closes a mid-air fall once. No impact or damage carries over into the next shift', () => {
  const t = standing()
  const { s } = t
  t.advance(s.deadline - s.now - 1100)
  const f = split(t)
  t.by('b', site, 0, -5)
  assert(s.deadline < f.impact)
  t.next()
  assert.equal(s.day, 2)
  assert.equal(t.b.hp, 100)
  assert(f.settled)
  assert.deepEqual(f.hits, [])
  assert.equal(s.patches[site.id], 15)
  assert.deepEqual(timberPose(site, f, s.now), f.rest)
  assert.equal(timberShock(s, t.b, s.now), 0)
})

test('a short trunk downs the cutter, but misses someone beyond the tip or under a bough', () => {
  for (const id of ['forest11', 'forest12', 'forest14', 'forest15']) {
    const t = new Trial(4)
    const { s } = t
    const tree = smallTrees.get(id)!
    const size = trunkSize(id)
    const cutter = t.by('a', tree, 0, -1.76)
    const rescuer = t.by('b', tree, 1.7, 0)
    const side = t.by('c', tree, 1.3, -1.8)
    const beyond = t.by('d', tree, 0, -size.length - 2)
    cutter.hand = { kind: 'axe', id: ++s.serial }
    t.ok('a', 'click', { choice: id })
    assert.equal(s.timber[id].notch, bearing(tree, cutter))
    assert.equal(s.dropped.length, 1)
    t.ok('a', 'click', { choice: id }, cutter.yaw, tune.chopDelay)
    const f = s.timber[id].fall!
    assert.equal(f.site, id)
    assert.equal(s.patches[id], 3)
    t.advance(f.end - s.now)
    assert.deepEqual(f.hits, ['a'], id)
    assert(cutter.knock && dist(cutter.knock.from, cutter) > 1, id)
    for (const p of [rescuer, side, beyond]) assert.equal(p.hp, 100)
    t.advance(tune.knockTime + 1)
    t.by('b', cutter, 1.25, 0)
    assert.equal(target(rescuer, s)?.kind, 'revive')
    t.holdE('b')
    assert.equal(cutter.hp, 50)
    assert.equal(cutter.knock, null)
  }
})

test('stick trees give a faint local pulse that dies away well before a timber shock', () => {
  const peak = (p: typeof site) => {
    const { s } = new Trial()
    const tree = { at: s.now, notch: 0 }
    const f = fell(p, tree, ++s.serial, s.now)
    s.timber[p.id] = { ...tree, fall: f }
    const at = alongBole(f.rest, f.yaw, 1)
    const pulse = (ms: number, offset = 0) =>
      Math.abs(timberShock(s, { x: at.x + offset, z: at.z }, f.impact + ms))
    if (p.item === 'stick') {
      assert.equal(pulse(-1), 0)
      assert.equal(pulse(20, 9), 0)
      assert.equal(pulse(210), 0)
      assert(pulse(20, 6) < pulse(20) * 0.5)
    } else {
      assert(pulse(20, 9) > 0.5 && pulse(210) > 0.02)
    }
    return Math.max(...Array.from({ length: 460 }, (_, i) => pulse(i)))
  }
  const large = peak(site)
  for (const p of [
    smallTrees.get('forest302')!,
    smallTrees.get('forest11')!,
    smallTrees.get('forest284')!,
  ]) {
    const small = peak(p)
    assert(small > 0 && small < 0.06 * large)
  }
})

test('every stick tree settles on local terrain with a usable trunk that shrinks over three cuts', () => {
  const { s } = new Trial()
  for (const p of smallTrees.values()) {
    const size = trunkSize(p.id)
    const lengths = [0, 1, 2, 3].map((n) => logLength(n, size))
    assert.equal(lengths[0], 0)
    assert(
      lengths[0] < lengths[1] &&
        lengths[1] < lengths[2] &&
        lengths[2] < lengths[3] &&
        lengths[3] < size.length,
    )
    for (const notch of [0, p.x, Math.PI, -p.z]) {
      const f = fell(p, { at: s.now, notch }, ++s.serial, s.now)
      assert(
        f.contact > 0 && f.contact <= size.length + 0.0001 && f.end > f.impact && f.impact > f.at,
        p.id,
      )
      let clearance = Infinity,
        lastPiece = Infinity
      for (let j = 0; j <= 48; j++) {
        const u = (size.length * j) / 48
        const a = alongBole(f.rest, f.yaw, u)
        clearance = Math.min(clearance, a.y - elevation(a.x, a.z) - boleRadius(u, size))
        if (u <= lengths[1]) lastPiece = clearance
      }
      // Nothing sinks through the terrain and the last piece still rests on it.
      assert(clearance > -0.04 && lastPiece < 0.04, p.id)
    }
  }
})

// Exercise every five-degree notch orientation around each tree,
// especially the convex shoulders of the ridges around Timber Run.
test('every big tree settles on the snow with a rigid trunk, bounded rebound and exact notch bearing', () => {
  const { s } = new Trial()
  assert.equal(timberSites.length, 14)
  for (const tree of timberSites) {
    for (let i = 0; i < 72; i++) {
      const yaw = (i * Math.PI) / 36
      const f = fell(tree, { notch: yaw, at: s.now }, ++s.serial, s.now)
      assert.equal(f.yaw, yaw)
      const label = tree.id + ' at ' + i * 5 + ' degrees'
      const start = timberPose(tree, f, f.at)
      assert.equal(start.tilt, 0)
      assert(Math.abs(start.y - elevation(tree.x, tree.z) - cutHeight) < 1e-5)
      assert(f.impact > f.at + 1900 && f.impact < f.at + 2700 && f.impact < f.end, label)
      assert.deepEqual(timberPose(tree, f, f.end), f.rest)
      assert(Math.abs(f.rest.tilt - Math.PI / 2) < Math.PI / 5, label)
      assert(dist(tree, f.rest) > 1.05 && dist(tree, f.rest) < 4.5, label)
      let lowest = Infinity
      for (let j = 0; j <= 32; j++) {
        const u = (boleLength * j) / 32
        const a = alongBole(f.rest, f.yaw, u)
        lowest = Math.min(lowest, a.y - elevation(a.x, a.z) - boleRadius(u))
        // A crown can pass the edge of a generated valley. The butt
        // must stay in reach so the entire tree can still be harvested.
        if (u <= 1.5)
          assert(
            a.x > limits.left && a.x < limits.right && a.z > limits.north && a.z < limits.south,
            label,
          )
      }
      assert(lowest > -0.04 && lowest < 0.04, label)
      for (const u of [0, boleLength]) {
        let floor = Infinity
        for (let at = f.impact; at <= f.end; at += timberStep * 2) {
          const q = alongBole(timberPose(tree, f, at), f.yaw, u)
          floor = Math.min(floor, q.y)
          // Include the rise to the final resting angle on steep slopes.
          const rest = alongBole(f.rest, f.yaw, u)
          assert(q.y - Math.max(floor, rest.y) < 0.85, label)
        }
      }
    }
  }
})
