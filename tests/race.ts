import { Client, type Room } from '@colyseus/sdk'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { bearing, dist, type Vec } from '../src/game/geometry.ts'
import { type World } from '../src/game/world.ts'
import { berry, wood, mill, stations } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import { url } from '../src/endpoint.ts'

const client = new Client(url)
class Driver {
  room: Room
  s!: World
  seq = 0
  constructor(room: Room) {
    this.room = room
    room.onMessage('snap', (s: World) => (this.s = s))
    room.onMessage('blocked', () => {})
  }
  get p() {
    return this.s.players[this.room.sessionId]
  }
  async until(ok: () => boolean, timeout = 9000) {
    const end = Date.now() + timeout
    while (!this.s || !ok()) {
      if (Date.now() > end) throw Error('SDK timeout ' + JSON.stringify(this.s))
      await sleep(20)
    }
  }
  move(x: number, z: number, yaw: number) {
    this.room.send('input', { x, z, yaw, round: this.s.round, seq: ++this.seq })
  }
  async go(x: number, z: number, aim: Vec) {
    await this.until(() => {
      const p = this.p,
        d = dist(p, { x, z }),
        yaw = bearing(p, aim)
      if (d < 0.27) {
        this.move(0, 0, yaw)
        return true
      }
      this.move((x - p.x) / d, (z - p.z) / d, yaw)
      return false
    })
    await sleep(175)
  }
  act(key = 'e', yaw = this.p.yaw) {
    const packet = { key, yaw, round: this.s.round, seq: ++this.seq }
    this.room.send('press', packet)
    this.room.send('press', packet)
  }
  async supply() {
    const i = this.p.i
    if (i) await this.go(11.2, 11.6, berry)
    else await this.go(-4.56, 20.87, wood)
    for (let j = 0; j < 3; j++) {
      this.act()
      await sleep(165)
    }
    assert.equal(this.p.bag.length, 3)
    if (!i) await this.go(-7.8, 16, mill)
    await this.go(i ? -8.44 : -9.56, -4.64, mill)
    this.act()
  }
}
const a = new Driver(await client.create('workshop'))
const b = new Driver(await client.joinById(a.room.roomId))
const pair = [a, b]
try {
  a.room.send('ready')
  await b.until(() => Object.keys(b.s.players).length === 2)
  assert.equal(b.s.phase, 'waiting')
  await assert.rejects(client.joinById(a.room.roomId), (e) => {
    console.log('third join refused', String(e))
    return /locked|full|available|join|seat/i.test(String(e))
  })
  b.room.send('ready')
  const both = (fn: (d: Driver) => boolean, timeout?: number) =>
    Promise.all(pair.map((d) => d.until(() => fn(d), timeout)))
  await both((d) => d.s.phase === 'working')
  await Promise.all(pair.map((d) => d.supply()))
  await both(
    (d) =>
      !!d.s.machines.mill.finish &&
      d.s.machines.mill.stock.wood === 1 &&
      d.s.machines.mill.stock.berry === 2,
  )
  const due = a.s.machines.mill.finish
  await both((d) => d.s.machines.mill.output?.id === 1, stations.mill.recipe.duration + 2000)
  assert(a.s.now >= due && a.s.now - due < 300)
  for (const d of pair) d.act()
  await both((d) => !d.s.machines.mill.output)
  const owners = pair.map((d) =>
    Object.entries(d.s.players)
      .filter(([, p]) => p.toy?.id === 1)
      .map(([id]) => id),
  )
  assert.equal(owners[0].length, 1)
  assert.deepEqual(owners[0], owners[1])
  console.log('One owner after concurrent and repeated chute grabs')
  const [carrier, slapper] = a.p.toy ? [a, b] : [b, a]
  slapper.act('f', bearing(slapper.p, carrier.p))
  await both((d) => d.s.dropped.length === 1)
  const snow = a.s.dropped[0]
  assert.equal(snow.toy.id, 1)
  await both((d) => d.s.now > snow.at + tune.flight)
  for (const d of pair) d.act('e', bearing(d.p, snow))
  await both((d) => !d.s.dropped.length)
  for (const d of pair)
    assert.equal(Object.values(d.s.players).filter((p) => p.toy?.id === 1).length, 1)
  console.log('Only one recovery of the same car from snow')
} finally {
  await Promise.all(pair.map((d) => d.room.leave()))
}
