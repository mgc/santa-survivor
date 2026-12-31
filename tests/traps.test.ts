import assert from 'node:assert/strict'
import test from 'node:test'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import { target } from '../src/game/interaction.ts'
import { tune } from '../src/game/rules.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function deploy() {
  const t = new Trial()
  const { a, s } = t
  t.by('a', { x: 10, z: 6 }, 0, 0)
  a.hand = { kind: 'trap', id: ++s.serial }
  t.ok('a', 'e', {}, 0)
  t.step()
  assert.equal(s.defenses[0].fireAt, 0)
  return t
}

test('a placed trap can be recovered and moved without losing its identity or repairing it', () => {
  const t = deploy()
  const { a, s } = t
  const trap = s.defenses[0]
  trap.hp -= 60
  const peer = replica(t.game)
  assert.equal(target(a, s)?.label, 'Pick up trap')
  t.ok('a', 'e', { choice: 'trap', id: trap.id })
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.deepEqual(view.players.a.hand, { id: trap.id, kind: 'trap', defenseHP: 25 })
    assert.equal(view.defenses.length, 0)
  }
  // A second old pickup may not deploy it again.
  t.ok('a', 'e', { choice: 'trap', id: trap.id })
  assert.equal(s.defenses.length, 0)
  t.ok('a', 'e', {}, Math.PI)
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.equal(view.players.a.hand, null)
    assert.equal(view.defenses.length, 1)
    const moved = view.defenses[0]
    assert.equal(moved.id, trap.id)
    assert.equal(moved.hp, 25)
    assert(moved.z > a.z && trap.z < a.z)
  }
})

test('only an intact, armed trap within reach and in front can be picked up', () => {
  const t = deploy()
  const { b, s } = t
  const trap = s.defenses[0]
  t.by('b', trap, -3, 0)
  assert(!target(b, s)?.defense)
  t.by('b', trap, -1.35, 0)
  b.yaw = -Math.PI / 2
  assert(!target(b, s)?.defense)
  b.yaw = Math.PI / 2
  trap.hp = 0
  assert(!target(b, s)?.defense)
  trap.hp = 85
  trap.fireAt = s.now
  t.advance(tune.trapReset - 1)
  assert(!target(b, s)?.defense)
  t.advance(1)
  b.hand = { kind: 'bundle', items: ['stick'], id: ++s.serial }
  assert(!target(b, s)?.defense)
  const axe = { kind: 'axe' as const, id: ++s.serial }
  b.hand = axe
  assert.equal(target(b, s)?.defense, trap)
  t.ok('b', 'e')
  assert.equal(b.pack[0], axe)
  assert.deepEqual(b.hand, { id: trap.id, kind: 'trap' })
  assert.equal(s.defenses.length, 0)
})

test('the builder can walk into the jaws and cannot move, jump, act or be lifted until release', () => {
  const t = deploy()
  const { a, b, game, s } = t
  const v = s.defenses[0]
  const walk = () =>
    game.input(a.id, { seq: ++t.sequence, round: s.round, yaw: 0, x: 0, z: -1 }, s.now)
  // Starting from rest on the ice takes longer than walking on snow.
  for (let i = 0; i < tune.hz && !a.trap; i++) {
    walk()
    t.step()
  }
  assert.equal(a.hp, 60)
  assert.equal(a.trap?.until, v.fireAt + 10_000)
  assert.equal(s.blood.length, 1)
  assert.equal(s.blood[0][6], 40)
  assert.equal(s.flashes.at(-1)?.kind, 'cut')
  assert.equal(s.flashes.at(-1)?.victimId, a.id)
  const z = a.z
  t.by('b', a, 1.52, 0)
  assert.match(t.send(b.id, 'lift')!, /standing/)
  assert.equal(target(a, s), undefined)
  t.ok(a.id, 'jump')
  t.ok(a.id, 'f')
  assert.equal(a.impactAt, 0)
  t.advance(a.trap!.until - s.now - 40)
  walk()
  t.step()
  assert.deepEqual([a.vx, a.vz, a.y, a.z], [0, 0, 0, z])
  t.step()
  assert(a.z < z)
  assert.equal(a.hp, 60)
  assert.equal(s.blood.length, 1)
  game.step(v.fireAt + tune.trapReset)
  assert.equal(a.hp, 20)
})

test('a teammate can free a caught elf early without healing them or resetting the trap', () => {
  const t = deploy()
  const { a, b, s } = t
  const trap = s.defenses[0]
  t.by('a', trap, 0, 0)
  t.by('b', trap, 1.55, 0)
  t.step()
  const at = trap.fireAt
  const copy = replica(t.game)
  assert.equal(target(b, s)?.label, 'Free Red from trap')
  t.ok('b', 'e')
  t.advance(305)
  t.by('b', trap, 3.2, 0)
  t.step()
  assert(!b.revive && a.trap)
  t.by('b', trap, 1.55, 0)
  t.holdE('b')
  assert.equal(a.trap, null)
  assert.equal(a.hp, 60)
  assert.equal(a.healAt, 0)
  assert.equal(copy.sync().players.a.trap, null)
  assert.equal(copy.join().players.a.trap, null)
  assert.equal(copy.join().stats.b.rescues, 1)
  assert.equal(s.stats.a.nearDeaths, 0)
  assert.equal(trap.fireAt, at)
  assert(s.now < at + 2000)
  t.ok('a', 'jump')
  assert(a.vy > 0)
})

test('a trap skips jumpers and revive protection, then injures just one elf and respects knockdown', () => {
  const t = deploy()
  const { a, b, s } = t
  const v = s.defenses[0]
  t.by('b', v, 0, 0)
  t.ok('b', 'jump')
  t.step(9)
  assert(b.y > 0)
  assert.equal(v.fireAt, 0)
  b.healAt = s.now
  t.step(18)
  assert.equal(b.y, 0)
  assert.equal(v.fireAt, 0)
  t.advance(2000)
  t.by('a', v, 0.75, 0)
  b.hp = 32
  t.step()
  assert.equal(b.hp, 0)
  assert.equal(a.hp, 100)
  assert.equal(b.trap, null)
  assert.deepEqual(
    s.flashes.map((f) => f.kind),
    ['down'],
  )
  assert.equal(target(a, s)?.kind, 'revive')
})

test('riders pass over the jaws, but a caught pusher lets go without spilling the cargo', () => {
  const t = deploy()
  const { a, b, s } = t
  const trap = s.defenses[0]
  const bow = { kind: 'bow' as const, id: ++s.serial }
  const sled = {
    id: ++s.serial,
    x: trap.x,
    z: trap.z - 0.65,
    yaw: 0,
    vx: 0,
    vz: 0,
    riders: [] as string[],
    pusher: '',
    cargo: [bow],
  }
  s.sleds.push(sled)
  t.by('b', sled, 1.2, 0)
  t.ok('b', 'ride')
  t.step()
  assert.equal(trap.fireAt, 0)
  assert.equal(b.hp, 100)
  t.by('a', trap, 0, 0)
  t.ok('a', 'push')
  t.step()
  assert.equal(a.trap?.id, trap.id)
  assert.equal(a.hp, 60)
  assert.equal(a.sled, 0)
  assert.equal(sled.pusher, '')
  assert.deepEqual(sled.riders, [b.id])
  assert.deepEqual(sled.cargo, [bow])
})

test('a trap rescue cannot turn into a revive when the trapped elf goes down', () => {
  const t = deploy()
  const { a, b, s } = t
  t.by('a', s.defenses[0], 0, 0)
  t.by('b', a, 1.45, 0)
  t.step()
  t.ok('b', 'e')
  assert(b.revive?.trapUntil)
  t.advance(350)
  hurt(s, a, a.hp)
  t.step()
  assert(!b.revive && !a.trap)
  t.advance(tune.reviveHold)
  assert.equal(a.hp, 0)
  assert.equal(target(b, s)?.label, 'Revive Red')
  t.holdE('b')
  assert.equal(a.hp, 50)
})

test('a trap interrupts an active rescue and the remaining hold cannot revive a teammate', () => {
  const t = deploy()
  const { a, b, s } = t
  t.by('a', s.defenses[0], 0, 0)
  t.by('b', a, 1.25, 0)
  b.hp = 0
  t.ok('a', 'e')
  assert.equal(a.revive?.id, b.id)
  t.step()
  assert.equal(a.revive, null)
  t.holdE('a')
  assert.equal(b.hp, 0)
})

test('a catch is projected to a guest and stale motion cannot carry them past the trap', () => {
  const t = deploy()
  const { b, game, s } = t
  const copy = replica(game)
  const stream = new MotionStream()
  const stale = stream.frame(game, b.id, beforeStep(s))!
  assert(stale.pose)
  t.by('b', s.defenses[0], 0, 0)
  t.step()
  const guest = copy.sync().players.b
  assert.deepEqual(guest.trap, b.trap)
  assert.deepEqual([guest.hp, guest.x, guest.z], [60, b.x, b.z])
  assert.deepEqual(copy.join().players.b.trap, b.trap)
  stream.receive(game, stale, 'a')
  assert.equal(b.x, b.trap?.x)
  assert.equal(b.z, b.trap?.z)
})

test('sprung jaws spray blood and cue the struck species, including a single lethal wolf cry', () => {
  for (const kind of ['bear', 'wolf', 'minion', 'santa'] as const) {
    const t = deploy()
    const { s } = t
    const foe = spawnEnemy(s, kind, s.defenses[0], 0)
    foe.attackAt = s.now + 50
    t.step()
    assert.equal(foe.hp, foe.maxHp - tune.trapDamage)
    assert.equal(foe.attackAt, 0)
    assert.equal(foe.stunUntil, s.now + (kind === 'santa' ? 1_150 : 7_000))
    assert.equal(s.blood[0][6], tune.trapDamage)
    const cut = s.flashes.at(-1)!
    assert.equal(cut.kind, 'cut')
    assert.equal(cut.enemyKind, kind)
    assert.equal(cut.weapon, undefined)
    if (kind === 'wolf') {
      foe.hp = 1
      t.advance(tune.trapReset)
      t.step()
      assert.deepEqual(
        s.flashes.map((f) => f.kind),
        ['wolfDeath'],
      )
      assert.equal(s.blood.length, 2)
    }
  }
})
