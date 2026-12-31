import assert from 'node:assert/strict'
import test from 'node:test'
import { drawTime } from '../src/game/bow.ts'
import { carcassTarget } from '../src/game/carcasses.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowFall, crowPosition } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { hurt, strike, weaponStats } from '../src/game/damage.ts'
import { flightTime } from '../src/game/drops.ts'
import { swings } from '../src/game/duel.ts'
import { dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { bedStep } from '../src/game/interior.ts'
import { benchSupplies } from '../src/game/machine.ts'
import { free, speed } from '../src/game/movement.ts'
import { capacity } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { crownFor, wornHat } from '../src/game/world.ts'
import { bench, chest, patches, snackbar } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const spot = { x: 0, z: 6 }

for (const kind of ['bear', 'wolf'] as const)
  for (const weapon of ['sword', 'axe'] as const)
    test(
      kind + ' takes a separate ' + weapon + ' swing to harvest, even after a melee kill',
      () => {
        const t = new Trial(1)
        t.ok('a', 'solo')
        const { s, a } = t
        const animal = spawnEnemy(s, kind, spot)
        animal.hp = 1
        t.by('a', animal)
        a.hand = { kind: weapon, id: ++s.serial }
        const { contact, recover } = swings[weapon]
        t.ok('a', 'click')
        t.advance(contact)
        assert.equal(animal.hp, 0)
        assert.equal(s.corpses.length, 1)
        assert.equal(s.corpses[0].id, animal.id)
        assert.equal(s.dropped.length, 0)
        assert.equal(target(a, s)?.label, 'Chop ' + kind + ' carcass')
        t.advance(recover - contact - 100)
        t.send('a', 'e')
        assert.equal(s.dropped.length, 0)
        // Queue just before recovery ends. Rapid taps must not duplicate the loot.
        for (let n = 0; n < 3; n++) t.send('a', 'click')
        t.advance(100)
        assert.equal(a.melee?.carcass, animal.id)
        t.advance(contact - 1)
        assert.equal(s.dropped.length, 0)
        t.advance(1)
        assert.equal(s.corpses.length, 0)
        assert.equal(s.dropped[0].item.id, animal.id)
        assert.notEqual(target(a, s)?.kind, 'drop')
        for (const drop of s.dropped) {
          assert(free(drop, 0.35, s))
          assert(dist(drop, animal) < 1.2)
          assert(!s.dropped.some((d) => d !== drop && dist(drop, d) < 0.67))
        }
        t.advance(recover)
        t.ok('a', 'click')
        t.advance(recover)
        assert.deepEqual(
          s.dropped.map((d) => d.item.kind),
          kind === 'wolf' ? ['meat', 'bone', 'wolfHead'] : ['bearMeat', 'bone'],
        )
        assert.equal(new Set(s.dropped.map((d) => d.item.id)).size, s.dropped.length)
      },
    )

test('a chop checks the tool, aim, range and original body again at contact', () => {
  const t = new Trial()
  const { s, a } = t
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, wolf.hp, spot, 0, true)
  t.step()
  t.by('a', wolf)
  assert.equal(target(a, s)?.blocked, 'Equip an axe or sword')
  for (const kind of ['pickaxe', 'cane', 'boneKnife', 'shotgun'] as const) {
    a.hand = { kind, id: ++s.serial }
    t.ok('a', 'click')
    t.advance(1200)
  }
  assert.equal(s.dropped.length, 0)
  a.hand = { kind: 'axe', id: ++s.serial }
  a.yaw = Math.PI
  assert(!carcassTarget(s, a))
  t.by('a', wolf, 0, 3.6)
  assert(!carcassTarget(s, a))
  t.by('a', wolf)
  t.ok('a', 'click')
  a.z += 3
  t.advance(900)
  assert.equal(s.dropped.length, 0)
  t.by('a', wolf)
  t.ok('a', 'click')
  a.hand = { kind: 'sword', id: ++s.serial }
  t.advance(900)
  assert.equal(s.dropped.length, 0)
  t.ok('a', 'click')
  const second = spawnEnemy(s, 'bear', { x: 0, z: wolf.z + 0.4 })
  strike(s, second, second.hp, t.b)
  assert.equal(carcassTarget(s, a)?.id, second.id)
  t.advance(600)
  assert.equal(s.dropped.length, 0)
  assert.equal(s.corpses.length, 2)
  assert.equal(crownFor(s, t.b)?.by, 'b')
})

test('a live foe takes precedence and the player can return to the first body', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { s, a } = t
  const bear = spawnEnemy(s, 'bear', spot)
  strike(s, bear, bear.hp, spot, 0, true)
  t.step()
  assert(!crownFor(s, a))
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: spot.z + 0.3 })
  t.by('a', bear)
  a.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'click')
  t.advance(swings.axe.recover)
  assert.equal(wolf.hp, wolf.maxHp - swings.axe.damage)
  assert.equal(s.dropped.length, 0)
  wolf.x += 12
  t.ok('a', 'click')
  t.advance(swings.axe.contact)
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['bearMeat', 'bone'],
  )
})

test('wolf heads and fallen crows travel to the bench before either hat can be worn', () => {
  const t = new Trial()
  const { s, a, b } = t
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, wolf.hp, b)
  t.by('a', wolf)
  const sword = (a.hand = { kind: 'sword', id: ++s.serial })
  t.ok('a', 'click')
  t.advance(swings.sword.contact)
  t.advance(tune.flight)
  const head = s.dropped.find((d) => d.item.kind === 'wolfHead')!
  t.by('a', head, 0, 0.3)
  assert.equal(target(a, s)?.drop, head)
  t.ok('a', 'e')
  assert.equal(a.hand, head.item)
  assert.equal(a.pack[0], sword)
  assert(!crownFor(s, a))
  t.by('a', bench)
  assert.equal(t.send('a', 'craft', { choice: 'wolfHat' }), 'Design not learned')
  assert.equal(a.hand, head.item)

  const bird = perched(0)
  const pos = crowPosition(bird, s.now)
  const fall = crowFall(s, bird, { x: pos.x, z: pos.z + 6 })
  s.corpses.push(fall)
  t.by('b', fall, 0, 1.3)
  t.advance(fall.duration - 1)
  assert.notEqual(target(b, s)?.kind, 'crow')
  t.advance(2)
  assert.equal(target(b, s)?.crow, fall)
  t.ok('b', 'e')
  const body = b.hand!
  assert.equal(body.kind, 'crowBody')
  assert(!crownFor(s, b))
  assert.equal(s.corpses.length, 0)
  t.by('b', bench, 1)
  assert.equal(t.send('b', 'craft', { choice: 'crowHat' }), 'Design not learned')
  assert.equal(b.hand, body)
  // Carry the parts through a real Dream vote. Both recipes unlock together.
  s.bank = 14
  t.next('walk', 'skis', 'millinery')
  assert(!s.owned.includes('shoes'))
  t.by('a', bench)
  t.by('b', bench, 1)
  assert.equal(t.send('a', 'craft', { choice: 'crowHat', qty: 3 }), 'Need 2 crow bodies')
  assert.equal(t.send('a', 'craft', { choice: 'wolfHat', qty: 2 }), 'Need 1 wolf head')
  t.ok('a', 'craft', { choice: 'wolfHat' })
  assert(!a.hand)
  assert.equal(b.hand, body)
  const wolfHat = s.dropped.find((d) => d.item.kind === 'wolfHat')!
  assert.equal(wolfHat.item.id, head.item.id)
  assert(!crownFor(s, a))
  t.advance(tune.flight)
  const normal = speed(a, s)
  t.by('a', wolfHat, 0, 0.5)
  t.ok('a', 'e')
  assert.equal(wornHat(s, a), 'wolfHat')
  assert.equal(speed(a, s), normal)
  assert.equal(a.hp, 200)
  assert.equal(speed(b, s), normal)
  assert(!s.dropped.some((d) => d.item.kind === 'bearCrown'))

  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'crowHat' })
  assert.equal(b.hand, null)
  const crowHat = s.dropped.find((d) => d.item.kind === 'crowHat')!
  assert.equal(crowHat.item.id, body.id)
  t.advance(tune.flight)
  t.by('a', crowHat, 0, 0.5)
  a.hand = { kind: 'axe', id: ++s.serial }
  a.pack = a.pack.map(() => ({ kind: 'sword', id: ++s.serial }))
  const gear = structuredClone([a.hand, a.pack])
  t.ok('a', 'e')
  assert.equal(wornHat(s, a), 'crowHat')
  assert.equal(a.hp, 100)
  assert.equal(speed(a, s), normal)
  assert.deepEqual([a.hand, a.pack], gear)
  const old = s.dropped.find((d) => d.item.kind === 'wolfHat')!
  assert.equal(old.item.id, head.item.id)
  t.by('b', old, 0, 0.5)
  assert.notEqual(target(b, s)?.drop, old)
  t.advance(flightTime(old))
  t.ok('b', 'e')
  assert.equal(wornHat(s, b), 'wolfHat')
  assert.equal(speed(b, s), normal)
  assert.equal(b.hp, 200)
  assert(!s.dropped.includes(old))
  t.next()
  assert.equal(wornHat(t.s, t.a), 'crowHat')
  assert.equal(wornHat(t.s, t.b), 'wolfHat')
  assert.equal(t.b.hp, 200)
  const bear = spawnEnemy(t.s, 'bear', spot)
  strike(t.s, bear, bear.hp, t.a)
  assert.equal(crownFor(t.s, t.a), t.s.crowns[bear.id])
  assert.equal(t.s.dropped.find((d) => d.item.kind === 'crowHat')?.item.id, body.id)
})

test('a wounded elf keeps the same health fraction on swapping hats, syncing and rejoining', () => {
  const t = new Trial()
  const { s, a } = t
  a.hp = 63
  const peer = replica(t.game)
  const check = (hp: number) => {
    for (const world of [s, peer.sync(), peer.join()]) assert.equal(world.players.a.hp, hp)
  }
  t.by('a', spot)
  const item = { id: ++s.serial, kind: 'wolfHat' as const }
  s.dropped.push({ ...spot, item, from: spot, at: s.now - 1000 })
  t.ok('a', 'e')
  check(126)
  assert(hurt(s, a, 25))
  check(101)
  const bear = spawnEnemy(s, 'bear', spot)
  strike(s, bear, bear.hp, a)
  check(50.5)
  const dropped = s.dropped.find((d) => d.item.id === item.id)!
  t.advance(flightTime(dropped))
  t.by('a', dropped, 0, 0.4)
  t.ok('a', 'e')
  check(101)
})

test('reviving, feeding and regenerating a wolfskin wearer can refill the extra heart', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('b', spot)
  s.dropped.push({
    ...spot,
    item: { id: ++s.serial, kind: 'wolfHat' },
    from: spot,
    at: s.now - 1000,
  })
  t.ok('b', 'e')
  t.by('a', b)
  assert(hurt(s, b, 200))
  t.holdE('a')
  assert.equal(b.hp, 100)
  a.hand = { id: ++s.serial, kind: 'handJam' }
  assert.equal(target(a, s)?.elf, b)
  t.ok('a', 'e')
  assert.equal(b.hp, 200)
  b.hp = 198
  t.advance(12_000)
  t.step(2 * tune.hz)
  assert.equal(b.hp, 200)
})

test('12 Days keeps crows from the same roost distinct on the shelf and through a batch craft', () => {
  const t = new Trial(2, 72566, 'easy', 12)
  const { s, a } = t
  const ids = []
  s.bank = 17
  while (s.day < s.days) {
    if (s.day === 11) t.next('walk', 'skis', 'millinery')
    else t.next()
    const bird = s.crows.find((c) => c.id === 0)
    if (!bird) continue
    const body = { ...crowFall(s, bird, spot), ...spot }
    s.crows = s.crows.filter((c) => c !== bird)
    s.corpses.push(body)
    t.advance(body.duration)
    t.by('a', body)
    t.ok('a', 'e')
    assert.equal(a.hand?.kind, 'crowBody')
    ids.push(a.hand!.id)
    t.by('a', chest)
    t.ok('a', 'e')
    assert.equal(a.hand, null)
  }
  assert(ids.length >= 2)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(
    s.shelf.map((item) => item.id),
    ids,
  )
  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'crowHat', qty: ids.length })
  assert(!s.shelf.length)
  const hats = s.dropped.filter((d) => d.item.kind === 'crowHat')
  assert.deepEqual(
    hats.map((d) => d.item.id),
    ids,
  )
  assert(hats.every((d) => free(d, 0.35, s)))
  assert(hats.every((d) => hats.every((other) => other === d || dist(d, other) > 0.67)))
})

test('the bear crown adds one slot, drops excess safely, and can pass to another elf', () => {
  const t = new Trial()
  const { s, a, b } = t
  const bear = spawnEnemy(s, 'bear', spot)
  strike(s, bear, bear.hp, a)
  assert.equal(capacity(a, s), 5)
  assert.equal(capacity(b, s), 4)
  a.strongUntil = s.now + 8000
  assert.equal(capacity(a, s), 9)
  a.hand = { id: ++s.serial, kind: 'bundle', items: Array(9).fill('stick') }
  const pos = { x: 0, z: 10 }
  const item = { id: ++s.serial, kind: 'wolfHat' as const }
  s.dropped.push({ ...pos, item, from: pos, at: s.now - 1000 })
  t.by('a', pos)
  t.ok('a', 'e')
  assert.equal(wornHat(s, a), 'wolfHat')
  assert.equal(capacity(a, s), 8)
  assert.equal(a.hand.items.length, 8)
  const surplus = s.dropped.find((d) => d.item.kind === 'bundle')!.item
  assert(surplus.kind === 'bundle')
  assert.deepEqual(surplus.items, ['stick'])
  const crown = s.dropped.find((d) => d.item.kind === 'bearCrown')!
  assert.notEqual(crown.item.id, bear.id)
  t.advance(flightTime(crown))
  t.by('b', crown, 0, 0.3)
  t.ok('b', 'e')
  assert.equal(wornHat(s, b), 'bearCrown')
  assert.equal(capacity(b, s), 5)
  assert(!s.dropped.includes(crown))
  // Another bear replaces the crown with a new one. The old serial survives.
  const second = spawnEnemy(s, 'bear', spot)
  strike(s, second, second.hp, b)
  assert.equal(s.dropped.find((d) => d.item.kind === 'bearCrown')?.item.id, crown.item.id)
  assert.equal(capacity(b, s), 5)
})

test('the crow hat lets its wearer jump for low pinecones without a hotdog', () => {
  const t = new Trial()
  const { s, a, b } = t
  const low = patches.find((q) => q.item === 'cone' && q.high === 1)!
  const high = patches.find((q) => q.item === 'cone' && q.high === 2)!
  const id = ++s.serial
  s.crowns[id] = { ...spot, at: s.now, yaw: 0, by: a.id, kind: 'crowHat' }
  t.by('a', low)
  assert.match(t.send('a', 'e')!, /Jump to reach/)
  t.ok('a', 'jump')
  t.ok('b', 'jump')
  assert.equal(a.vy, tune.highJump)
  assert.equal(b.vy, tune.jump)
  t.step(16)
  assert(a.y >= tune.liftHeight)
  t.ok('a', 'e')
  assert(a.hand?.kind === 'bundle')
  assert.deepEqual(a.hand.items, ['cone'])
  assert.equal(s.patches[low.id], low.capacity - 1)

  t.by('a', high, 0, -1.65)
  t.ok('a', 'jump')
  t.step(16)
  assert.match(t.send('a', 'e')!, /Stack 3 elves/)
  s.crowns[id].by = b.id
  t.by('a', low)
  t.ok('a', 'jump')
  assert.equal(a.vy, tune.jump)
  assert.equal(a.jumpUntil, 0)
})

for (const weapon of ['bow', 'shotgun'] as const)
  test('the crow hat leaves ' + weapon + ' damage unchanged', () => {
    for (const shooter of [false, true]) {
      const t = new Trial()
      const { s, a, b } = t
      const target = spawnEnemy(s, 'bear', { x: 0, z: 7 }, 20_000)
      t.by('a', target, 0, 3)
      t.by('b', a, 10, 0)
      const id = ++s.serial
      s.crowns[id] = { ...spot, at: s.now, yaw: 0, by: shooter ? a.id : b.id, kind: 'crowHat' }
      a.hand = { id: ++s.serial, kind: weapon }
      if (weapon === 'bow') {
        t.ok('a', 'draw')
        t.ok('a', 'loose', {}, 0, drawTime)
        s.crowns[id].by = shooter ? b.id : a.id
        t.advance(300)
      } else t.ok('a', 'click')
      assert.equal(target.maxHp - target.hp, weaponStats[weapon].damage)
    }
  })

test('the workbench spends one bone per knife in hand, belt, helper and shelf order', () => {
  const t = new Trial()
  const { a, b, s } = t
  const bone = () => ({ kind: 'bone' as const, id: ++s.serial })
  const [hand, belt, shared, shelf, privateBone] = Array.from({ length: 5 }, bone)
  a.hand = hand
  a.pack[0] = belt
  b.hand = shared
  b.pack[0] = privateBone
  s.shelf.push(shelf)
  const choice = 'boneKnife'
  t.by('a', snackbar)
  assert.equal(t.send('a', 'craft', { choice }), 'Choose a design')
  t.by('a', bench)
  const stock = { ...s.stock }
  assert.equal(t.send('a', 'craft', { choice }), 'Design not learned')
  assert.equal(a.hand, hand)
  s.owned.push('boneKnife')
  assert.equal(t.send('a', 'craft', { choice, qty: 4 }), 'Need 1 bone')
  t.by('b', bench, 0.9)
  assert.equal(t.send('a', 'craft', { choice, qty: 6 }), 'Need 2 bones')
  const ids = [hand, belt, shared, shelf].map((item) => item.id)
  assert.deepEqual(benchSupplies(s, a).extras.bone, ids)
  t.ok('a', 'craft', { choice, qty: 4 })
  assert.deepEqual(
    [a.hand, ...s.dropped.map((d) => d.item)],
    ids.map((id) => ({ kind: choice, id })),
  )
  assert(!a.pack[0] && !b.hand && !s.shelf.length)
  assert.equal(b.pack[0], privateBone)
  assert.deepEqual(s.stock, stock)
  assert.equal(t.send('a', 'craft', { choice }), 'Need 1 bone')
})

test('early sleep preserves a wolf and separates yesterday’s crow from the next flock', () => {
  const t = new Trial()
  const { s, a } = t
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, wolf.hp, a)
  t.step()
  const bird = perched(0)
  const place = { x: 5, z: 6 }
  s.corpses.push({ ...crowFall(s, bird, spot), ...place })
  t.by('a', bedStep(a.i), 0, 0)
  t.ok('a', 'e')
  assert(!s.bedtime)
  t.by('b', bedStep(t.b.i), 0, 0)
  t.ok('b', 'e')
  assert(s.bedtime)
  t.reveal()
  t.unanimous()
  assert.equal(s.day, 2)
  t.by('a', wolf)
  assert.equal(carcassTarget(s, a)?.id, wolf.id)
  assert.equal(s.dropped.length, 1)
  const old = s.dropped[0]
  assert.equal(old.item.kind, 'crowBody')
  assert.equal(dist(old, place), 0)
  const next = { ...crowFall(s, bird, spot), x: -5, z: 6 }
  s.corpses.push(next)
  t.advance(next.duration + 1)
  t.by('a', next)
  t.ok('a', 'e')
  assert.equal(a.hand?.kind, 'crowBody')
  assert.notEqual(a.hand?.id, old.item.id)
  t.by('b', old)
  t.ok('b', 'e')
  assert.equal(t.b.hand?.id, old.item.id)
  assert.equal(s.dropped.length, 0)
})
