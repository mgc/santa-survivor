// Rehearse the first gift with two late arrivals. Every assertion uses
// either a live browser's HUD or the state received by that browser.
import {
  action,
  agree,
  assert,
  deliver,
  dist,
  face,
  gpu,
  key,
  menu,
  paper,
  ready,
  shot,
  shots,
  sleep,
  take,
  tune,
  until,
} from './driver.mjs'
import { arrive, collect, store, walkTo } from './journey.mjs'
import { patches, tree } from '../src/game/yard.ts'

export async function relay(d, report) {
  const [red, blue] = await d.pair()
  const crew = d.crew
  const link = red.page.url()
  const green = await d.open(link, 2)
  report.view = await gpu(red)
  await agree(crew, (a) => Object.keys(a.s.players).length === 3)
  await ready(crew)
  const { started, deadline } = red.s
  report.initial = crew.map((a) => a.p.name)
  report.orders = red.s.orders
  const events = (report.events = [])
  await collect(
    red,
    patches.find((q) => q.id === 'wood'),
    2,
  )
  await store(red)
  await arrive(red, 'mill')
  await menu(red, 'queue', 'car')
  await Promise.all([
    walkTo(blue, { x: 13.84, z: 2.4 }).then(() => face(blue, tree)),
    walkTo(green, { x: 8.71, z: 1.18 }).then(() => face(green, red.p)),
  ])
  await agree(crew, (a) => a.s.mill.output[0]?.kind === 'car', 19000)
  const id = (report.id = red.s.mill.output[0].id)

  async function record(step, at, wrap, tip) {
    // There must be exactly one copy of the tag across the whole room.
    await agree(
      crew,
      (a) => {
        const s = a.s
        if (
          s.started !== started ||
          s.deadline !== deadline ||
          Object.keys(s.players).length !== crew.length ||
          s.made !== 1 ||
          s.delivered !== Number(at === 'fir') ||
          s.orders[0].done !== s.delivered
        )
          return false
        const places = [
          ...Object.values(s.players).map((p) => [p.name, p.hand]),
          ...s.mill.output.map((o) => ['chute', o]),
          ...s.dropped.map((o) => ['snow', o.item]),
          ...s.parked.map((o) => ['fir', o]),
          ...s.shelf.map((o) => ['shelf', o]),
          ['paper', s.fold?.toy],
        ].filter(([, item]) => item?.id === id)
        return places.length === 1 && places[0][0] === at && places[0][1].wrap === wrap
      },
      4000,
      'custody of car ' + id + ' · ' + step,
    )
    const lessons = await Promise.all(
      crew.map(async (a) => {
        const match = at === a.p.name || at === 'snow' || at === 'chute' ? tip : 'Gather 2 oak wood'
        const hint = a.page.locator('#lesson')
        await hint.filter({ hasText: match }).waitFor({ state: 'visible', timeout: 3500 })
        return [a.p.name, await hint.innerText()]
      }),
    )
    events.push({
      step,
      seconds: (red.s.now - started) / 1000,
      at,
      wrap,
      delivered: red.s.delivered,
      lessons: Object.fromEntries(lessons),
    })
    console.log('car', id, step, at, crew.length, 'views')
  }
  async function pickup(a) {
    const dropped = () => a.s.dropped.find((c) => c.item.id === id)
    await until(() => a.s.now >= dropped().at + tune.flight)
    const q = dropped()
    if (dist(a.p, q) > 1.72) await walkTo(a, q, 0.85)
    await face(a, q)
    await action(a, 'drop')
    await until(() => a.p.hand?.id === id, 2350, 'pick up tagged car')
  }
  await record('ready', 'chute', undefined, 'Pick it up')
  await shot(red, 'ready')
  assert.equal(await take(red), id)
  await record('take', 'Red', undefined, 'wrapping table')
  await arrive(red, 'tree')
  await red.page
    .locator('#prompt')
    .filter({ hasText: 'wrapping table' })
    .waitFor({ state: 'visible' })
  await key(red, 'Space')
  await until(() => red.p.y > 0.5)
  await until(() => red.p.y === 0)
  await action(red, 'tree')
  await record('redirect', 'Red', undefined, 'wrapping table')
  await shot(red, 'wrong-tree')
  await key(red, 'x')
  await record('drop loose', 'snow', undefined, 'Pick up the toy')
  await walkTo(red, { x: 18, z: 4.23 })
  await face(red, tree)
  await shot(blue, 'loose')
  const gold = await d.open(link, 3)
  const violet = await d.open(link, 4)
  await record('late arrivals', 'snow', undefined, 'Pick up the toy')
  await shot(violet, 'arrival')
  await pickup(blue)
  await record('recover loose', 'Blue', undefined, 'wrapping table')
  await shot(blue, 'recovered')
  await Promise.all([
    arrive(blue, 'wrap'),
    walkTo(green, { x: 12.54, z: -0.52 }, 0.19),
    walkTo(gold, { x: 8.1, z: 0.78 }),
    walkTo(violet, { x: 15.51, z: 3.1 }),
  ])
  await face(green, blue.p)
  await paper(blue)
  await record('wrap', 'Blue', 'basic', 'present under the tree')
  await shot(blue, 'wrapped')
  await walkTo(blue, { x: 11.64, z: -1.55 }, 0.19)
  await Promise.all([face(green, blue.p), face(blue, green.p), face(gold, blue.p)])
  await key(green, 'f')
  await agree(crew, (a) => a.s.dropped.some((t) => t.item.id === id))
  await shots([green, blue], 'slap')
  await record('slap', 'snow', 'basic', 'Pick up the parcel')
  await shot(gold, 'save')
  await Promise.all([walkTo(blue, { x: 12.7, z: -3.86 }), walkTo(green, { x: 12.42, z: 2.1 })])
  await pickup(gold)
  await record('recover parcel', 'Gold', 'basic', 'present under the tree')
  await arrive(gold, 'tree')
  await shot(gold, 'before-x')
  await key(gold, 'x')
  await record('drop wrapped', 'snow', 'basic', 'Pick up the parcel')
  await walkTo(gold, { x: 19.8, z: 1.96 })
  await face(violet, tree)
  await shot(violet, 'after-x')
  await pickup(violet)
  await record('pick up at roots', 'Violet', 'basic', 'present under the tree')
  await arrive(violet, 'tree')
  report.seconds = await deliver(violet)
  await record('deliver', 'fir', 'basic')
  // Repeating E on the empty roots cannot repeat the credit.
  await sleep(300)
  await action(violet, 'tree')
  await record('repeat E', 'fir', 'basic')
  report.final = red.s.parked[0]
  await shots([red, violet], 'delivered')

  // The whole crew gets a second lesson. Feed the next car out of a
  // bundle at the mill. Nobody needs to visit the chest for this one.
  await collect(
    red,
    patches.find((q) => q.id === 'wood'),
    2,
  )
  await arrive(red, 'mill')
  const held = red.p.hand
  assert.deepEqual(held.items, ['wood', 'wood'])
  assert.equal(red.s.stock.wood, 0)
  const lesson = red.page.locator('#lesson')
  await lesson.filter({ hasText: 'mill can use your bundle' }).waitFor()
  await shot(red, 'second-bundle')
  await menu(red, 'queue', 'car')
  await agree(crew, (a) => !!a.s.mill.running && !a.s.players[red.p.id].hand && !a.s.stock.wood)
  const second = await take(red)
  assert.notEqual(second, id)
  await lesson.filter({ hasText: 'wrapping table' }).waitFor()
  await arrive(red, 'wrap')
  await paper(red)
  await lesson.filter({ hasText: 'present under the tree' }).waitFor()
  await arrive(red, 'tree')
  const seconds = await deliver(red)
  await agree(crew, (a) => a.s.made === 2 && a.s.delivered === 2 && a.s.parked[1]?.id === second)
  await Promise.all(
    crew.map(async (a) => {
      await a.page.locator('#lesson').filter({ hasText: 'Gather 2 oak wood' }).waitFor()
      await a.page.locator('#context').filter({ hasText: 'Hide guide' }).waitFor()
    }),
  )
  await shot(red, 'second-delivered')
  report.second = { id: second, inputs: held.items, seconds, guideActive: crew.length }
  console.log('Second car made with a held bundle. Guide still active in', crew.length, 'views')
}
