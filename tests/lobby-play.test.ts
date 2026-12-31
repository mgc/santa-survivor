import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { Prediction } from '../src/client/prediction.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { dist } from '../src/game/geometry.ts'
import { ice } from '../src/game/ice.ts'
import { newElf, type Action } from '../src/game/player.ts'
import { Shift } from '../src/game/shift.ts'
import { tune } from '../src/game/rules.ts'
import { pond } from '../src/game/terrain.ts'
import { mill, spawn } from '../src/game/yard.ts'
import { LobbySlaps, lobbyPortrait } from '../src/lobby.ts'
import { replica } from './replica.ts'

function lobby(count = 2) {
  const g = new Shift(409, 1)
  const people = Array.from({ length: count }, (_, i) => g.join(String(i), 10_000))
  let seq = 0
  function press(i: number, key: Action['key'], extra?: Partial<Action>) {
    g.press(String(i), { key, seq: ++seq, yaw: 0, round: g.s.round, ...extra }, g.s.now)
  }
  function move(i: number, x: number, z: number, steps: number) {
    for (let j = 0; j < steps; j++) {
      const now = g.s.now + 1000 / tune.hz
      g.input(String(i), { x, z, yaw: 0, seq: ++seq, round: g.s.round }, now)
      g.step(now)
    }
  }
  return { g, people, press, move }
}

test('A lobby of five waits thirty seconds when only one elf is undecided', () => {
  const { g, press } = lobby(5)
  const doc = replica(g)
  const start = g.s.started
  assert.equal(start, 10_000)
  press(0, 'ready')
  press(1, 'ready')
  assert.equal(g.s.readyDeadline, 0)
  press(2, 'ready')
  assert.equal(g.s.readyDeadline, 0)
  press(3, 'ready')
  const end = start + 35_000
  assert.equal(g.s.readyDeadline, end)
  assert.equal(doc.sync().readyDeadline, end)
  assert.equal(doc.join().readyDeadline, end)
  g.step(start + 31_000)
  press(3, 'difficulty', { choice: 'hard' })
  assert.equal(g.s.readyDeadline, end)
  g.step(end - 1)
  assert.equal(g.s.phase, 'waiting')
  g.step(end)
  assert.equal(g.s.phase, 'working')
  assert.equal(g.s.readyDeadline, 0)
  assert.equal(g.s.dayCrew, 5)
  assert.equal(g.s.difficulty, 'hard')
  assert.equal(g.s.started, end)
})

test('Lobby timers cancel on late joins, withdrawn votes and crews shrinking to four', () => {
  const { g, press } = lobby(4)
  for (const i of [0, 1, 2]) press(i, 'ready')
  g.advance(g.s.now + 60_000)
  assert.equal(g.s.phase, 'waiting')
  assert.equal(g.s.readyDeadline, 0)
  g.join('4')
  assert.equal(g.s.readyDeadline, 0)
  press(4, 'ready')
  const end = g.s.now + 5000
  assert.equal(g.s.readyDeadline, end)
  g.join('5', end - 1)
  assert.equal(g.s.readyDeadline, 0)
  g.advance(end)
  assert.equal(g.s.phase, 'waiting')
  press(5, 'ready')
  assert.equal(g.s.readyDeadline, end + 5000)
  press(5, 'ready')
  assert.equal(g.s.readyDeadline, 0)
  g.disconnect('5', end + 1)
  assert.equal(g.s.readyDeadline, end + 5001)
  g.disconnect('4', end + 2)
  assert.equal(g.s.readyDeadline, 0)
  g.advance(end + 6000)
  assert.equal(g.s.phase, 'waiting')
  press(3, 'ready')
  assert.equal(g.s.phase, 'working')
})

test('An unready elf can walk, jump and swing alone. The clock and workshop wait for Start', () => {
  const {
    g,
    people: [a],
    press,
    move,
  } = lobby(1)
  const doc = replica(g)
  const initial = structuredClone(g.s.patches)
  move(0, 1, 0, 18)
  assert(dist(a, spawn[0]) > 2)
  assert(a.roaming && !a.ready)
  press(0, 'jump')
  move(0, 0, 0, 4)
  assert(a.y > 0)
  press(0, 'f')
  assert.equal(a.swingAt, g.s.now)
  assert.equal(a.impactAt, 0)
  for (const key of ['e', 'x', 'lift', 'snatch', 'click', 'dodge', 'push', 'ride'] as const)
    press(0, key)
  // Release on lost key-up, even if the client disappears or the tab stalls.
  move(0, -1, 0, 3)
  g.advance(g.s.now + tune.inputTimeout + 1)
  for (let n = 0; n < tune.hz; n++) g.step(g.s.now + 1000 / tune.hz)
  assert.equal(a.y, 0)
  assert.equal(a.vx, 0)
  assert.equal(a.vz, 0)
  g.advance(g.s.now + 30 * 60_000)
  assert.equal(g.s.phase, 'waiting')
  assert.equal(g.s.deadline, 0)
  assert.equal(g.s.orders.length, 0)
  assert.deepEqual(g.s.patches, initial)
  assert.equal(a.hand, null)
  assert.equal(g.s.enemies.length, 0)
  doc.sync()
  assert.equal(doc.commits, 0)
  press(0, 'solo')
  assert.equal(g.s.phase, 'working')
  assert.equal(dist(a, g.s.players[0]), 0)
  assert.equal(g.s.players[0].swingAt, 0)
  assert.equal(g.s.players[0].roaming, undefined)
})

test('Each lobby hit costs 5 HP. The twentieth knocks the elf down until both start at full health', () => {
  const {
    g,
    people: [a, b],
    press,
    move,
  } = lobby()
  const doc = replica(g)
  press(1, 'ready')
  for (let i = 1; i <= 20; i++) {
    press(0, 'f')
    const swing = a.swingAt
    assert.equal(a.impactAt, swing + tune.lobbySlapWindup)
    g.step(swing + tune.lobbySlapWindup - 1)
    assert.equal(b.hp, 105 - 5 * i)
    g.step(swing + tune.lobbySlapWindup)
    assert.equal(b.hitAt, g.s.now)
    assert.equal(b.hp, 100 - 5 * i)
    assert.equal(g.s.flashes.filter((f) => f.kind === 'down').length, Number(i === 20))
    press(0, 'f')
    assert.equal(a.swingAt, swing)
    g.step(swing + tune.lobbySlapCooldown)
    const mirror = doc.sync().players[b.id]
    assert.equal(mirror.hp, b.hp)
    assert.equal(mirror.hitAt, b.hitAt)
    assert(mirror.ready)
  }
  assert.equal(doc.join().players[b.id].hp, 0)
  assert.equal(g.s.phase, 'waiting')
  press(0, 'e')
  assert(!a.revive)
  press(1, 'f')
  press(1, 'jump')
  assert.equal(b.swingAt, 0)
  assert.equal(b.vy, 0)
  const start = { ...b }
  move(1, 0, 1, 14)
  assert(dist(start, b) > 0 && dist(start, b) < 0.5)
  g.step(g.s.now + tune.reviveHold + 1)
  assert(!a.revive && !b.hp)
  press(1, 'e')
  assert.equal(b.activity?.kind, 'angel')
  press(0, 'ready')
  for (const s of [g.s, doc.sync()]) {
    assert.equal(s.phase, 'working')
    for (const p of Object.values(s.players)) {
      assert.equal(p.hp, tune.maxHealth)
      assert(!p.revive && !p.hitAt && !p.swingAt && !p.activity)
    }
    assert.equal(s.flashes.length, 0)
  }
})

test('Lobby mittens land at 100 ms and take one early tap for the next 300 ms beat', () => {
  const {
    g,
    people: [a, b],
    press,
  } = lobby()
  const t = g.s.now
  press(0, 'f')
  g.step(t + 99)
  assert.equal(b.hp, 100)
  g.step(t + 100)
  assert.equal(b.hp, 95)
  g.step(t + 199)
  press(0, 'f')
  g.step(t + 300)
  assert.equal(a.swingAt, t, 'a tap during recovery must not schedule a late surprise')
  press(0, 'f')
  g.step(t + 400)
  assert.equal(b.hp, 90)
  g.step(t + 500)
  press(0, 'f')
  g.step(t + 599)
  press(0, 'f')
  assert.equal(a.swingAt, t + 300)
  g.step(t + 600)
  assert.equal(a.swingAt, t + 600)
  g.step(t + 700)
  assert.equal(b.hp, 85)
  g.step(t + 900)
  assert.equal(a.swingAt, t + 600, 'no second queued attack')
  press(0, 'f')
  g.step(t + 1100)
  press(0, 'f')
  press(0, 'unqueue')
  g.step(t + 1200)
  assert.equal(a.swingAt, t + 900, 'opening a menu cancels a buffered tap')
})

test('A buffered slap expires when the tab stalls, the attacker falls or the shift starts', () => {
  for (const interruption of ['stall', 'fall', 'start']) {
    const { g, press } = lobby()
    const t = g.s.now
    press(0, 'f')
    g.step(t + 220)
    press(0, 'f')
    assert.equal(g.s.players[1].hp, 95)
    if (interruption === 'start') {
      press(0, 'ready')
      press(1, 'ready')
      assert.equal(g.s.phase, 'working')
    } else if (interruption === 'fall') g.s.players[0].hp = 0
    const due = t + tune.lobbySlapCooldown
    g.step(interruption === 'stall' ? due + tune.inputTimeout + 1 : due)
    g.step(g.s.now + tune.windup)
    assert.equal(g.s.players[0].swingAt, interruption === 'start' ? 0 : t, interruption)
    assert.equal(g.s.players[1].hp, interruption === 'start' ? 100 : 95, interruption)
  }
})

test('A queued lobby swipe cannot hit a replacement, even when swinging at empty air', () => {
  const {
    g,
    people: [a, b, c],
    press,
  } = lobby(3)
  const t = g.s.now
  c.x += 8
  press(0, 'f')
  g.step(t + 100)
  assert.equal(b.hp, 95)
  g.step(t + 220)
  press(0, 'f')
  b.x += 8
  c.x -= 8
  g.step(t + 300)
  assert.equal(a.swingAt, t + 300)
  assert.equal(a.impactAt, 0)
  c.x += 8
  g.step(t + 520)
  press(0, 'f')
  c.x -= 8
  g.step(t + 600)
  assert.equal(a.swingAt, t + 600)
  assert.equal(a.impactAt, 0)
  g.step(t + 700)
  assert.equal(c.hp, 100)
  assert.equal(b.hp, 95)
})

test('A checked contact drives both poses before HP arrives, then the document confirms it once', () => {
  const { g, people, press } = lobby()
  const [attacker, victim] = people
  g.coordinator = false
  const t = g.s.now
  const timing = new LobbySlaps()
  const draw = (at: number, view = timing) => {
    const actors = lobbyPortrait(people, { x: 2, z: 24 })
    view.update(actors, at)
    return actors
  }
  press(0, 'f')
  const before = draw(t + 85)
  assert.equal(before[0].swingAt, t + 85)
  assert.equal(before[1].hitAt, 0)
  g.step(t + 100)
  const contact = draw(t + 205)
  assert.equal(contact[1].hitAt, t + 205)
  assert.equal(contact[1].hitAt - contact[0].swingAt, tune.lobbySlapWindup)
  assert.equal(victim.hp, 100)
  assert.equal(victim.hitAt, 0)
  assert.equal(attacker.swingAt, t)
  // A second spectator gets the windup and the hit in one packet.
  const late = draw(t + 235, new LobbySlaps())
  assert.equal(late[1].hitAt - late[0].swingAt, tune.lobbySlapWindup)
  // The attacker disconnects. No second flinch, and no transfer of a
  // reaction to a new elf occupying the victim's seat.
  delete attacker.activity
  assert.equal(draw(t + 260)[1].hitAt, contact[1].hitAt)
  victim.hp = 95
  victim.hitAt = t + 100
  assert.equal(draw(t + 342)[1].hitAt, contact[1].hitAt)
  const replacement = [newElf(victim.i, 'visitor')]
  timing.update(replacement, t + 365)
  assert.equal(replacement[0].hitAt, 0)
  assert.equal(draw(t + 720, new LobbySlaps())[1].hitAt, 0)
})

test('Two guest contacts on one tick add up and refreshed poses cannot repeat either hit', () => {
  const {
    g,
    people: [a, b, c],
    press,
  } = lobby(3)
  const host = new Shift(undefined, 1)
  host.localSeat = a.id
  new Projection().read(host, createDoc(g, a.id), g.s.now, true)
  g.coordinator = false
  const doc = replica(host)
  const before = beforeStep(g.s)
  for (const attacker of [b, c]) press(attacker.i, 'f')
  g.step(g.s.now + tune.lobbySlapWindup)
  assert.equal(a.hp, tune.maxHealth)
  const stream = new MotionStream()
  const packets = [b, c].map((p) => {
    const m = stream.frame(g, p.id, before)!
    assert.deepEqual(m.pose?.activity, { kind: 'slap', victim: a.id, at: g.s.now })
    return m
  })
  // Contacts made together can arrive on separate host ticks. The same
  // contact timestamp must not hide the second health change on a replica.
  stream.receive(host, packets[0], a.id)
  host.step(g.s.now + 75)
  assert.equal(doc.sync().players[a.id].hp, 95)
  stream.receive(host, packets[1], a.id)
  host.step(g.s.now + 110)
  assert.equal(host.s.players[a.id].hp, 90)
  assert.equal(doc.sync().players[a.id].hp, 90)
  for (const packet of packets) stream.receive(host, { ...packet, tick: packet.tick + 1 }, a.id)
  host.step(g.s.now + 200)
  assert.equal(host.s.players[a.id].hp, 90)
  // A seat reattachment clears the old attack along with its input state.
  host.disconnect(b.id, host.s.now)
  host.join(b.id, host.s.now)
  host.step(host.s.now + 50)
  assert.equal(host.s.players[a.id].hp, 90)
  const actors = lobbyPortrait(Object.values(host.s.players), { x: 2, z: 25 })
  assert(!actors[0].roaming && actors[1].roaming && actors[2].roaming)
  assert.equal(actors[0].hitAt, g.s.now)
  for (const p of [a, b, c])
    host.press(p.id, { key: 'ready', seq: 1, round: host.s.round, yaw: 0 }, host.s.now)
  assert.equal(host.s.phase, 'working')
  for (const packet of packets) stream.receive(host, { ...packet, tick: packet.tick + 2 }, a.id)
  host.step(host.s.now + 35)
  assert.equal(host.s.players[a.id].hp, tune.maxHealth)
})

test('A lobby slip on thin ice lands on the surface and clears at the first shift', () => {
  const {
    g,
    people: [p],
    move,
    press,
  } = lobby(1)
  Object.assign(p, { x: pond.x, z: pond.z + 2, vx: 5, iceSteps: ice.steps - 0.01 })
  move(0, 1, 0, 1)
  assert(p.slip && !p.slip.water)
  move(0, 0, 0, tune.hz)
  assert(p.slip && p.hp === tune.maxHealth)
  assert.deepEqual(g.s.iceHoles, {})
  press(0, 'solo')
  assert.equal(g.s.phase, 'working')
  assert(!g.s.players[p.id].slip)
  assert.equal(g.s.players[p.id].hp, tune.maxHealth)
})

test('A missed slap stays a miss. Leaving, returning and canceling Ready leave the shift paused', () => {
  const {
    g,
    people: [a, b],
    press,
    move,
  } = lobby(3)
  press(1, 'ready')
  press(0, 'f')
  g.disconnect(b.id, g.s.now)
  g.step(g.s.now + tune.lobbySlapWindup)
  assert(!a.activity)
  assert.equal(a.impactAt, 0)
  g.join(b.id)
  assert(!b.ready)
  move(1, 0, -1, 12)
  press(1, 'ready')
  press(2, 'difficulty', { choice: 'hard' })
  move(1, 0, 1, 6)
  assert(b.roaming && b.ready)
  press(1, 'ready')
  assert(!b.ready && b.roaming)
  assert.equal(g.s.phase, 'waiting')
  assert.equal(g.s.difficulty, 'hard')
})

test('Reloading a roaming seat returns it to the lineup on the other screens', () => {
  const {
    g,
    people: [host, guest],
    move,
  } = lobby()
  const observer = new Shift(undefined, 1)
  const saved = createDoc(g, host.id)
  new Projection().read(observer, saved, g.s.now, true)
  const receiver = new MotionStream()
  const prediction = new Prediction(observer.s.players[host.id])
  const view = (source: Shift) => {
    const packet = new MotionStream().frame(source, guest.id, beforeStep(source.s))!
    receiver.receive(observer, packet, host.id)
    prediction.reconcile(observer.s.players[host.id], observer.s)
    prediction.advance({ x: 0, z: 0, yaw: 0 }, 1 / 60)
    return prediction.remotes.get(guest.id)!
  }
  move(1, 0, 1, 20)
  assert(view(g).roaming)
  receiver.forget(guest.id)
  const fresh = new Shift(undefined, 1)
  new Projection().read(fresh, saved, g.s.now, true)
  const guestView = view(fresh)
  assert(!observer.s.players[guest.id].roaming)
  assert(!guestView.roaming)
  assert.equal(dist(guestView, spawn[guest.i]), 0)
})

test('The final Ready carries motion but no stale attacks into day one for both replicas', () => {
  const {
    g,
    people: [a, b],
    press,
    move,
  } = lobby()
  const doc = replica(g)
  const remote = doc.sync()
  move(0, 0, -1, 17)
  move(1, 1, 0, 12)
  Object.assign(remote.players[0], a)
  Object.assign(remote.players[1], b)
  press(0, 'ready')
  doc.sync()
  press(1, 'jump')
  move(1, 0, -1, 4)
  press(1, 'f')
  assert(b.y > 0 && b.swingAt)
  // The first player also coasts while the second one jumps.
  for (const p of [a, b]) Object.assign(remote.players[p.id], p)
  press(1, 'ready')
  for (const next of [g.s, doc.sync()]) {
    assert.equal(next.phase, 'working')
    for (const prev of [a, b]) {
      const p = next.players[prev.id]
      assert.equal(dist(p, prev), 0)
      assert.equal(p.y, prev.y)
      assert.equal(p.vy, prev.vy)
      assert(!p.roaming && !p.ready && !p.swingAt && !p.impactAt && !p.activity)
    }
  }
  const x = g.s.players[0].x
  press(0, 'f', { round: 0 })
  g.input(a.id, { seq: 512, round: 0, x: 1, z: 0, yaw: 0 }, g.s.now)
  g.step(g.s.now + 35)
  assert.equal(g.s.players[0].x, x)
  assert.equal(g.s.players[0].swingAt, 0)
})

test('Holding a direction across Ready keeps full speed for host and guest without renewing it', () => {
  const host = lobby()
  const guest = lobby()
  guest.g.coordinator = false
  host.move(0, 0, 1, 10)
  guest.move(1, 0, 1, 10)
  const pressed = host.g.s.now
  host.g.advance(pressed + 180)
  host.press(0, 'ready')
  host.press(1, 'ready')
  new Projection().read(guest.g, createDoc(host.g, '0'), host.g.s.now)
  for (const [index, { g }] of [host, guest].entries()) {
    const p = g.s.players[index]
    assert.equal(g.s.phase, 'working')
    assert.equal(p.vz, tune.speed)
    const z = p.z
    g.step(g.s.now + 1000 / tune.hz)
    assert.equal(p.vz, tune.speed)
    assert(Math.abs(p.z - z - tune.speed / tune.hz) < 1e-6)
    // With no fresh input the original timeout must still stop the elf.
    g.step(pressed + tune.inputTimeout + 1)
    assert(p.vz < tune.speed)
  }
})

test('The camera frames the original lineup until the shift starts, even from a moving tenth seat', () => {
  for (const index of [0, 1, 9]) {
    const { g, people } = lobby(10)
    const me = people[index]
    const guest = people[(index + 1) % 10]
    const camera = new Follow()
    camera.reset(me)
    camera.resize(1280, 720)
    const advance = () => camera.update(me, 1 / 60, people, undefined, g.s)
    advance()
    const start = camera.camera.matrixWorld.clone()
    guest.roaming = true
    guest.x += 12
    guest.z -= 6
    me.roaming = true
    me.yaw = camera.yaw
    for (let i = 0; i < 120; i++) {
      me.z -= 0.06
      me.y = Math.sin(i / 10) ** 2
      advance()
      assert.deepEqual(camera.camera.matrixWorld, start)
    }
    // Even the automatic over-the-shoulder view at the mill must wait.
    Object.assign(me, { x: mill.x, z: mill.z + 2, y: 0 })
    for (let i = 0; i < 30; i++) advance()
    assert.deepEqual(camera.camera.matrixWorld, start)
    camera.yaw += 0.52
    camera.pitch += 0.08
    advance()
    assert.deepEqual(camera.camera.matrixWorld, start)
    me.x += 4
    me.z += 9
    advance()
    assert.deepEqual(camera.camera.matrixWorld, start)
    assert.equal(camera.yaw, me.yaw)
    camera.reset(me, true)
    assert.equal(camera.yaw, me.yaw)
    const playing = { ...g.s, phase: 'working' as const }
    camera.update(me, 0, people, undefined, playing)
    assert(
      camera.camera.matrixWorld.elements.every((v, i) => Math.abs(v - start.elements[i]) < 1e-10),
    )
    const chase = new Follow()
    chase.reset(me)
    // Both axes unlock immediately, including during the opening dolly.
    camera.yaw = chase.yaw = me.yaw + 0.52
    camera.pitch = chase.pitch = 0.25
    chase.resize(1280, 720)
    for (let i = 0; i < 160; i++) {
      me.z -= 0.025
      camera.update(me, 1 / 60, people, undefined, playing)
      chase.update(me, 1 / 60, people, undefined, playing)
    }
    assert(camera.camera.position.distanceTo(chase.camera.position) < 0.001)
  }
})

test('Prediction only moves an elf under local control, and ignores stale round input', () => {
  const {
    g,
    people: [me],
  } = lobby()
  const prediction = new Prediction(me)
  prediction.reconcile(me, g.s)
  const input = { x: 1, z: 0, yaw: 0, round: g.s.round, seq: 1 }
  prediction.advance(input, 1 / 30)
  assert.equal(dist(me, prediction.local), 0)
  me.roaming = true
  prediction.sent(input)
  prediction.reconcile(me, g.s)
  const x = prediction.local.x
  assert(x > me.x)
  prediction.advance(input, 1 / 30)
  assert(prediction.local.x > x)
  const next = newElf(me.i)
  prediction.reconcile(next, { ...g.s, round: 1, phase: 'working' })
  assert.equal(dist(next, prediction.local), 0)
})
