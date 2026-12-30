import {
  action,
  agree,
  assert,
  bearing,
  diff,
  dist,
  face,
  go,
  key,
  keys,
  look,
  menu,
  paper,
  route,
  shot,
  shots,
  sleep,
  station,
  take,
  tune,
  until,
  use,
  deliver,
  folder,
} from './driver.mjs'
import { audioReport } from './audio.mjs'
import { wood, berry, mill, chest, tree, wrap } from '../src/game/yard.ts'

export async function starter(a, patch, n) {
  if (a.p.z < 0) await go(a, a.p.x, -1.44)
  await go(a, patch.x + Math.sign(-patch.x) * 1.18, patch.z + 1.24)
  await face(a, patch)
  await use(a, n)
  await until(() => a.p.hand?.items?.length === n, 1600, 'gather ' + patch.x)
  await look(a, 0)
}
export async function unload(a, x = chest.x) {
  const items = a.p.hand.items.slice()
  await station(a, 'chest', x, -4.26)
  await action(a, 'chest')
  await until(() => !a.p.hand, 1900, 'unload ' + items)
}
export async function start(d, report) {
  const [red, blue] = d.crew
  const both = (test, ms, why) => agree(d.crew, test, ms, why)
  await shot(red, 'day-one')
  await Promise.all([starter(red, wood, 4), starter(blue, berry, 1)])
  console.log('gathered wood and berries')
  await Promise.all([unload(red, chest.x - 0.43), unload(blue, chest.x + 0.63)])
  await both((a) => a.s.stock.wood === 4 && a.s.stock.berry === 1, 2000, 'unload both views')
  console.log('pooled')
  await Promise.all([route(red, [0.5, -1.86], [mill.x, -1.95]), go(blue, 1.3, 0.7)])
  await station(red, 'mill')
  await menu(red, 'queue', 'car', 3)
  await both((a) => !!a.s.mill.running && a.s.mill.queue[0]?.qty === 2, 1800, 'job')
  const started = red.s.mill.running
  console.log('started #' + started.id, started.duration + ' ms')
  if (report.mode === 'full' || report.mode === 'first') {
    await shot(red, 'mill')
    await look(red, 2.92)
    await shot(red, 'reverse')
    await go(red, mill.x, -2.46)
    await shot(red, 'back-away')
    await look(red, 0)
    await station(red, 'mill')
  }
  await go(blue, wrap.x + 0.48, -1.31)
  await look(blue, -0.68)
  await until(() => red.s.mill.output[0], 17500, 'first wooden car')
  await sleep(175)
  await shot(red, 'chute')
  const id = await take(red)
  assert.equal(red.s.now >= started.finish, true)
  await go(red, mill.x + 2.46, -4.47)
  await station(red, 'wrap')
  await action(red, 'wrap')
  await both((a) => a.s.fold?.toy.id === id)
  await shot(red, 'wrapping')
  await until(() => red.p.hand?.wrap === 'basic')
  await go(red, wrap.x - 0.75, -1.87)
  // With extra transport delay both players may coast a little past their
  // marks. Walk into reach before aiming the slap.
  if (dist(blue.p, red.p) > tune.slapRange - 0.14) await go(blue, red.p.x, red.p.z, 1.41)
  await face(blue, red.p)
  await look(red, 1.12)
  assert(dist(blue.p, red.p) < tune.slapRange, 'slap reach')
  await shots(d.crew, 'meet')
  await key(blue, 'f')
  await until(() => blue.p.swingAt > 0, 1000, 'no windup')
  await shots(d.crew, 'swing')
  await both(
    (a) => a.s.dropped.some((c) => c.item.id === id && c.item.wrap === 'basic'),
    1600,
    'no drop',
  )
  await shots(d.crew, 'impact')
  await until(() => blue.s.now > blue.s.dropped[0].at + tune.flight)
  const drop = blue.s.dropped[0]
  if (dist(blue.p, drop) > 1.88) await go(blue, drop.x, drop.z, 0.81)
  await face(blue, drop)
  await action(blue, 'drop')
  await both(
    (a) => a.s.players[blue.p.id].hand?.id === id && !a.s.dropped.length,
    1900,
    'dropped toy',
  )
  console.log('slap and recovery · both views')
  await shots(d.crew, 'recover')
  await look(blue, 1.29)
  await station(blue, 'tree', tree.x - 2.1, tree.z + 1.38)
  await shot(blue, 'at-tree')
  const timing = await deliver(blue)
  await both(
    (a) =>
      a.s.parked.length === 1 &&
      a.s.parked[0].id === id &&
      a.s.parked[0].forDay === 1 &&
      a.s.phase === 'working',
  )
  report.first = { toy: red.s.parked[0], seconds: timing, duration: started.duration, slap: true }
  console.log('first delivered', timing)
  await sleep(330)
  await shot(blue, 'delivery')
  if (report.mode === 'first' || report.mode === 'full') {
    for (let i = 0; i < 5; i++) {
      await look(blue, 1.045 * (i + 2))
      await shot(blue, 'orbit' + i)
    }
    await look(blue, 0)
    await go(blue, 10.55, 3.51)
    await go(red, 10.54, 2.22)
    await face(blue, red.p)
    await key(blue, 'q')
    await both((a) => a.s.players[red.p.id].on === blue.p.id, 1600, 'lift')
    await sleep(600)
    await shots(d.crew, 'lift')
    await key(red, 'q')
    await both((a) => !a.s.players[red.p.id].on)
    await sleep(655)
    assert(dist(red.p, blue.p) >= 0.68, 'rider landed on the carrier')
    await shots(d.crew, 'lowered')
    await go(red, 1.4, 6)
    await go(blue, -1, 4)
  }
  if (report.mode === 'full') {
    report.audio = {
      red: await audioReport(red.page, folder + 'mix-red'),
      blue: await audioReport(blue.page, folder + 'mix-blue'),
    }
  }
}
