// Three independent peers. Stage the weather, equipment and starting
// positions. From the first stroke through the revival and final pickup
// all three clients run on the real clock with ordinary controls.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  face,
  gpu,
  key,
  look,
  ready,
  revive,
  save,
  shot,
  shots,
  sleep,
  target,
  tune,
  until,
} from './driver.mjs'
import { cutLoad, walkTo } from './journey.mjs'
import { timberById, timberTarget } from '../src/game/timber.ts'
import { free } from '../src/game/movement.ts'
import { forward } from '../src/game/geometry.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const g = game.room
const crew = d.crew
const site = timberById.get('wood0')
const names = ['Red', 'Blue', 'Green']
const report = {
  setup:
    'Three Chromium clients, independent game peers, staged gear and starting poses. Normal gameplay at real speed. Music off.',
  trees: [],
  loads: [],
  cues: {},
  audio: [],
  errors: d.errors,
}
const mark = (name) => {
  report.cues[name] = Date.now()
}

async function place(a, x, z, yaw, dy = 0) {
  assert(free({ x, z }, tune.radius, g.s), 'blocked start ' + [x, z])
  g.pose(a.i, x, z, yaw)
  await until(() => dist(a.p, { x, z }) < 0.14, 2500, 'place ' + a.i)
  await sleep(210)
  await look(a, yaw, dy)
}

async function clearGuide(a) {
  if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
}

function gear(...ids) {
  g.change((s, people) => {
    s.weather = 'sun'
    for (const i of ids) {
      const p = people[i]
      if (p.hand?.kind !== 'axe') p.hand = { kind: 'axe', id: ++s.serial }
    }
  })
}

const drops = (s, id) => s.dropped.filter((d) => d.source === id)
async function first(a, tree) {
  await until(() => target(a.p, a.s)?.patch?.id === tree.id, 3000, 'aim ' + tree.id)
  await key(a, 'c')
  await agree(
    crew,
    (q) =>
      q.s.timber[tree.id] &&
      q.s.patches[tree.id] === tree.capacity - 1 &&
      drops(q.s, tree.id).length === 1,
  )
  await until(() => target(a.p, a.s)?.cut?.id === tree.id)
  assert.equal(a.p.hand.kind, 'axe')
}
async function second(a, tree) {
  await until(() => a.s.now - a.p.chopAt >= tune.chopDelay)
  await key(a, 'c')
  await agree(crew, (q) => q.s.timber[tree.id]?.fall)
  const fall = a.s.timber[tree.id].fall
  assert.equal(fall.yaw, a.s.timber[tree.id].notch)
  for (const q of crew) {
    assert.equal(q.s.patches[tree.id], tree.capacity - 1)
    assert.deepEqual(q.s.timber[tree.id].fall, fall)
  }
  return fall
}

async function settled(tree, expected) {
  await agree(crew, (q) => q.s.timber[tree.id]?.fall?.settled, 5000, tree.id + ' never settled')
  const fall = crew[0].s.timber[tree.id].fall
  const hits = fall.hits.map((id) => crew[0].s.players[id].name)
  assert.deepEqual(hits, expected)
  for (const a of crew) {
    assert.deepEqual(a.s.timber[tree.id].fall, fall)
    assert.equal(a.s.patches[tree.id], tree.capacity - 1)
    assert.equal(drops(a.s, tree.id).length, 1)
  }
  const entry = {
    site: tree.id,
    firstCut: crew[0].s.timber[tree.id].notch,
    ms: Math.round(fall.impact - fall.at),
    yaw: fall.yaw,
    rest: fall.rest,
    hits,
  }
  report.trees.push(entry)
  console.log('Landed', entry)
}

try {
  const [red, blue] = await d.pair()
  const green = await d.open(red.page.url(), 2)
  await ready(crew)
  report.graphics = await gpu(red)
  gear(0)
  await Promise.all([
    place(red, site.x, site.z - 1.68, Math.PI, 5),
    place(blue, -11.5, -32.2, 1.36, -32),
    place(green, site.x - 0.15, site.z - 6.8, Math.PI - 0.03, -20),
  ])
  await Promise.all(
    crew.map((a) => a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })),
  )
  await Promise.all(crew.map(clearGuide))
  await sleep(2750)
  await shots(crew, 'standing')
  await sleep(880)
  mark('first')
  await first(red, site)
  await shots([red, blue], 'notch')
  await red.page.locator('#context').filter({ hasText: 'Fell tree' }).waitFor()
  await sleep(1010)
  mark('sidestep')
  red.dragStep = 18
  await walkTo(red, { x: site.x - 1.55, z: site.z - 0.9 }, 0.3, false)
  await face(red, site)
  await walkTo(red, { x: site.x - 1.62, z: site.z - 0.13 }, 0.26, false)
  await face(red, site)
  assert.equal(target(red.p, red.s)?.cut?.id ?? target(red.p, red.s)?.patch?.id, site.id)
  await shot(red, 'aside')
  await sleep(520)
  mark('second')
  const fall = await second(red, site)
  const at = async (ms) => until(() => red.s.now >= fall.impact + ms)
  const start = { x: green.p.x, z: green.p.z }
  await at(-960)
  await shots([red, blue], 'lean')
  await at(-366)
  await shot(blue, 'break')
  await at(185)
  await shots(crew, 'impact')
  await settled(site, ['Green'])
  await agree(crew, (q) => !q.s.players[green.id].hp)
  assert.equal(red.p.hp, 100)
  assert.equal(blue.p.hp, 100)
  const displaced = dist(start, green.p)
  assert(displaced > 1.5 && displaced < 2.4)
  report.knock = {
    distance: displaced,
    from: start,
    to: { x: green.p.x, z: green.p.z },
    hp: green.p.hp,
  }
  await sleep(560)
  await shots(crew, 'down')
  await sleep(445)
  await face(blue, green.p, 54)
  await walkTo(blue, green.p, 1.68, false)
  await until(() => target(blue.p, blue.s)?.kind === 'revive')
  await sleep(420)
  await shot(blue, 'help')
  await sleep(300)
  mark('revive')
  await revive(blue)
  await agree(crew, (q) => q.s.players[green.id].hp >= 50 && !q.s.players[green.id].knock)
  report.revive = green.p.hp
  await sleep(940)
  await shots(crew, 'revived')
  console.log('Rescued Green', report.knock, report.revive)
  // Approach the butt, keeping both the first chip and the log in reach.
  await Promise.all([
    walkTo(red, { x: site.x - 1.53, z: site.z - 1.85 }, 0.25, false),
    walkTo(blue, { x: -11.49, z: -34.4 }, 0.35, false),
  ])
  await Promise.all([walkTo(blue, { x: -10.33, z: -34.4 }, 0.25, false)])
  await Promise.all([
    face(red, timberTarget(red.s, site, red.p), 24),
    look(blue, 1.48, 0),
    look(green, 2.52, 12),
  ])
  await sleep(600)
  await shots([red, blue], 'fallen')
  for (let i = 0; i < 4; i++) {
    if (i) {
      await key(red, 'x')
      await until(() => !red.p.hand)
      await key(red, '1')
      await until(() => red.p.hand?.kind === 'axe')
      await face(red, timberTarget(red.s, site, red.p))
    }
    await sleep(530)
    mark('cut' + i)
    await cutLoad(red, site, 4, async () => {
      await agree(crew, (q) => drops(q.s, site.id).length === 4)
      await shots([red, blue], 'load' + i)
      await sleep(i === 0 ? 440 : 140)
    })
    const left = (3 - i) * 4
    await agree(
      crew,
      (q) => q.s.patches[site.id] === left && q.s.players[red.id].hand?.items?.length === 4,
    )
    assert.deepEqual(red.p.hand.items, Array(4).fill('wood'))
    report.loads.push({ left, picked: red.p.hand.items.length })
    await sleep(235)
    await shot(red, 'picked' + i)
  }
  mark('done')
  assert(!timberTarget(red.s, site, red.p))
  await sleep(715)
  await shots(crew, 'stump')
  await sleep(1280)
  console.log('Harvested', report.loads)

  // A guest cuts down the steep bank. Put Green beside the crown but
  // clear of the hard trunk. The needles must not knock Green down.
  await key(red, 'x')
  await until(() => !red.p.hand)
  const hill = timberById.get('wood6')
  const yaw = (150 * Math.PI) / 180,
    dir = forward(yaw)
  const beside = (distance, offset) => [
    hill.x + dir.x * distance - dir.z * offset,
    hill.z + dir.z * distance + dir.x * offset,
  ]
  gear(1)
  await Promise.all([
    place(blue, ...beside(1.75, 0), yaw - Math.PI, 19),
    place(red, ...beside(5, 8.2), yaw - Math.PI / 2, -37),
    place(green, ...beside(8, 1.9), yaw - Math.PI, -20),
  ])
  await Promise.all(crew.map(clearGuide))
  await sleep(2210)
  await shots(crew, 'ridge')
  await sleep(800)
  mark('hill')
  const healthy = green.p.hp
  await first(blue, hill)
  await sleep(650)
  const slide = await second(blue, hill)
  await until(() => red.s.now >= slide.impact - 560)
  await shots(crew, 'downhill')
  await until(() => red.s.now >= slide.impact + 240)
  await shots(crew, 'powder')
  await settled(hill, ['Blue'])
  await agree(crew, (q) => !q.s.players[blue.id].hp)
  assert(green.p.hp >= healthy && !green.p.knock)
  await sleep(1200)
  await shots(crew, 'rest')
  await sleep(1050)
  await face(green, blue.p)
  await walkTo(green, blue.p, 1.68, false)
  await until(() => target(green.p, green.s)?.kind === 'revive')
  await shot(green, 'help-blue')
  await revive(green)
  await agree(crew, (q) => q.s.players[blue.id].hp >= 50)
  await sleep(950)

  // Two guest woodcutters on the same ridge at the same time.
  const west = timberById.get('wood10'),
    east = timberById.get('wood7')
  gear(1, 2)
  await Promise.all([
    place(blue, west.x, west.z + 1.7, 0, -20),
    place(green, east.x, east.z + 1.7, 0, 30),
    place(red, (west.x + east.x) / 2, (west.z + east.z) / 2 + 10, 0, 5),
  ])
  await Promise.all(crew.map(clearGuide))
  await sleep(2220)
  await shots(crew, 'double')
  await sleep(720)
  mark('pair')
  await Promise.all([first(blue, west), first(green, east)])
  await sleep(550)
  await Promise.all(
    [
      [blue, west, 1],
      [green, east, -1],
    ].map(async ([a, tree, k]) => {
      await walkTo(a, { x: tree.x + 1.64 * k, z: tree.z + 0.12 }, 0.28, false)
      await face(a, tree)
    }),
  )
  await sleep(430)
  const [left, right] = await Promise.all([second(blue, west), second(green, east)])
  assert.notEqual(left.id, right.id)
  await until(() => red.s.now >= left.impact - 530)
  await shot(red, 'two-trees')
  await until(() => red.s.now >= left.impact + 150)
  await shot(red, 'two-clouds')
  await Promise.all([settled(west, []), settled(east, [])])
  await sleep(1140)
  await shots(crew, 'together')
  await sleep(970)
  for (const a of [red, blue]) {
    const events = await a.page.evaluate(async () =>
      (await window.readAudio()).events.filter((e) => e.name?.startsWith('timber-')),
    )
    const count = (name) => events.filter((e) => e.name === name).length
    for (const name of ['timber-crash', 'timber-snow', 'timber-rush', 'timber-strain'])
      assert.equal(count(name), 4, name + ' ' + a.p.name)
    assert.equal(count('timber-split'), 8)
    report.audio.push({
      listener: names[a.i],
      events: events.map(({ name, at }) => ({ name, at })),
    })
  }
  assert.deepEqual(d.errors, [])
  report.network = d.network()
  await save('felling', report)
  await d.finishVideo()
  console.log('Three clients agreed on every impact, pickup and landing. Sound events passed.')
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
