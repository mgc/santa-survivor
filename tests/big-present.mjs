// Stage supplies and players only. Both browser seats use the real relay,
// upgrade vote, workbench, packing, lift input, carry and settlement.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  dist,
  face,
  key,
  keys,
  phase,
  ready,
  save,
  shot,
  sleep,
  until,
} from './driver.mjs'
import { bench, tree } from '../src/game/yard.ts'
import { station } from '../src/game/cannon-body.ts'
import { stage } from '../src/game/orders.ts'

const filming = process.env.CAPTURE_MOTION === '1' || process.env.CAPTURE_CREW === '1'
const game = await browserGame({ staged: true })
const d = await driver(game, {
  prepareContext: (ctx) =>
    ctx.addInitScript(() => {
      localStorage.setItem('no-music', 'yes')
      // Inspect the actual rendered gift on each client without any game hooks.
      const scenes = []
      window.__THREE_DEVTOOLS__ = new EventTarget()
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
        if (detail.isScene) scenes.push(detail)
      })
      window.readPresent = () => {
        const box = scenes
          .flatMap((s) => s.children)
          .find((o) => o.name === 'BigPresent' && o.visible)
        return box && { ...box.position, size: box.scale.toArray() }
      }
    }),
})
const g = game.room,
  crew = d.crew
const all = (fn) => Promise.all(crew.map(fn))
const current = (a) => Object.values(a.s.presents)[0]
async function place(a, spot, face) {
  g.pose(a.i, spot.x, spot.z, face)
  await until(() => dist(a.p, spot) < 0.17, 4500, 'approach')
  await sleep(460)
}
try {
  const [red, blue] = await d.pair()
  await ready(crew)
  g.change((s) => {
    s.made = 5
    for (const line of s.orders)
      for (let i = 0; i < line.qty; i++)
        stage(s, { kind: line.kind, id: ++s.serial, wrap: 'basic' })
  })
  g.advance(g.s.deadline - g.s.now)
  await phase(crew, 'tally')
  g.advance(g.s.deadline - g.s.now)
  await phase(crew, 'snowflake')
  await red.page.click('[data-node="bigPresent"]')
  await red.page.waitForSelector('[data-buy="bigPresent"]')
  await sleep(1300)
  await shot(red, 'wrapping')
  if (filming) await sleep(1400)
  await red.page.click('[data-buy="bigPresent"]')
  await agree(crew, (a) => a.s.chosen.bigPresent && a.s.bank === 0)
  await all((a) => a.page.click('[data-ready]'))
  await phase(crew, 'working')
  // Fill one ring with earlier gifts, leaving four new toys to deliver.
  const regular = 15
  g.change((s) => {
    s.weather = 'sun'
    s.orders = [
      { day: s.day, kind: 'car', qty: 2, done: 0 },
      { day: s.day, kind: 'train', qty: 1, done: 0 },
      { day: s.day, kind: 'bird', qty: 1, done: 0 },
    ]
    for (let i = 0; i < regular; i++) {
      const order = s.orders[i % s.orders.length]
      order.qty++
      stage(s, { kind: order.kind, id: ++s.serial, wrap: 'basic' })
    }
    s.stock.stick = 8
  })
  await all((a) => place(a, { x: bench.x + (a.i ? 0.5 : -1), z: bench.z + 1.75 }, bench))
  await key(blue, 'Tab')
  await blue.page.waitForSelector('[data-craft="bigPresent"]')
  await shot(blue, 'workbench')
  if (filming) await sleep(1900)
  await blue.page.click('[data-craft="bigPresent"]')
  await agree(crew, (a) => current(a) && a.s.stock.stick === 0, 4500, 'guest craft')
  const m = current(red).motion
  console.log('Crafted', m.x, m.z)
  await all((a) => place(a, station(m, a.i ? 1 : 4), m))
  await red.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
  await shot(red, 'empty')
  if (filming) await sleep(580)
  const toys = ['train', 'car', 'bird', 'car']
  for (const [i, kind] of toys.entries()) {
    const elf = crew[i % 2]
    g.change((s, people) => {
      s.made++
      people[elf.i].hand = { id: ++s.serial, kind }
    })
    await until(() => elf.p.hand?.kind === kind, 3000, 'toy in hand')
    if (filming) await sleep(600)
    await key(elf, 'e')
    await agree(crew, (a) => current(a).toys.length === i + 1, 4500, 'pack ' + i)
    if (i === 2) {
      await sleep(550)
      await shot(red, 'packing')
    }
  }
  if (!filming) {
    const last = current(blue).toys.at(-1).id
    await sleep(250)
    await key(blue, 'r')
    await agree(
      crew,
      (a) => current(a).toys.length === 3 && a.s.players[blue.id].hand?.id === last,
      4500,
      'unpack',
    )
    await sleep(250)
    await key(blue, 'e')
    await agree(
      crew,
      (a) => current(a).toys.at(-1).id === last && !a.s.players[blue.id].hand,
      4500,
      'repack',
    )
  }
  await sleep(850)
  await shot(red, 'full')
  await all((a) => key(a, 'e'))
  await agree(crew, (a) => current(a)?.liftedAt != null, 4500, 'lift')
  await sleep(1700)
  await shot(red, 'lift')
  const readBox = (a) => a.page.evaluate(() => window.readPresent())
  const raised = await all(readBox)
  for (const box of raised) assert.deepEqual(box.size, [1, 1, 1])
  console.log(
    'Lifted',
    crew.map((a) => a.p.yaw),
  )
  await all((a) => keys(a, 'w'))
  await agree(crew, (a) => current(a)?.motion.x > 6, 13500, 'pull together')
  await shot(blue, 'carry')
  await agree(crew, (a) => current(a)?.motion.x > 13, 30000, 'approach tree')
  await shot(red, 'approach')
  await agree(crew, (a) => a.s.parked.length === regular + 4 && !current(a), 18000, 'delivery')
  await all((a) => keys(a))
  await sleep(900)
  await shot(blue, 'delivered')
  const landed = await all(readBox)
  for (const [i, box] of landed.entries()) {
    assert.deepEqual(box.size, raised[i].size)
    assert.ok(raised[i].y - box.y > 0.45)
    assert.ok(Math.abs(dist(box, tree) - 3.5) < 0.01)
  }
  console.log('Landed on both clients', landed)
  if (filming) await sleep(1600)
  await place(blue, { x: tree.x - 5, z: tree.z + 2.2 }, landed[0])
  await place(red, { x: tree.x - 1.6, z: tree.z + 5.7 }, tree)
  await face(red, { x: tree.x - 1.05, z: tree.z + 1.4 }, 72)
  await sleep(950)
  await shot(red, 'gift-ring')
  if (filming) await sleep(1800)
  for (const a of crew)
    assert.equal(
      a.s.orders.reduce((n, o) => n + o.done, 0),
      regular + 4,
    )
  g.advance(g.s.deadline - g.s.now)
  await phase(crew, 'tally')
  await sleep(3400)
  await shot(red, 'tally')
  for (const a of crew) {
    assert.equal(a.s.tally.bigPresentBonus, 8)
    assert.equal(a.s.tally.earned, 12)
    assert.equal(a.s.bank, 12)
  }
  if (filming) {
    await sleep(1800)
    await save('big-present', { errors: d.errors, tally: red.s.tally })
    await d.finishVideo()
  }
  assert.deepEqual(d.errors, [])
  console.log('Big present delivered for 12 points on both peers')
} catch (e) {
  console.log(
    crew.map((a) => ({
      hand: a.p?.hand,
      pose: [a.p?.x, a.p?.z, a.p?.yaw],
      box: a.s && current(a),
    })),
  )
  await d.debug()
  throw e
} finally {
  await d.browser.close()
  await game.close()
}
