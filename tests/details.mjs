import { browserGame } from './browser-game.mjs'
import { onIce } from '../src/game/ice.ts'
// Two built clients, deterministic positions around the upgraded workshop.
process.env.EVIDENCE_DIR ??= '.work/evidence/details'
const {
  driver,
  ready,
  save,
  gpu,
  key,
  keys,
  look,
  shots,
  shot,
  sleep,
  assert,
  agree,
  until,
  revive,
} = await import('./driver.mjs')
// The two sled runs need snow west of the workshop, ice at (12, 7.5)
// and the quarry barrels clear of both lanes to the north.
const game = await browserGame({ staged: true, mapSeed: 1663 })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 810)
  const room = game.room
  await ready(d.crew)
  const report = {
    mode: 'details',
    clock: 'isolated fixture',
    errors: d.errors,
    renderers: await Promise.all(d.crew.map(gpu)),
    views: [],
  }
  console.log(report.renderers)
  await Promise.all(d.crew.map((p) => key(p, 'j')))
  async function capture(name, ms = 440, who) {
    await sleep(ms)
    report.views.push({
      name,
      when: red.s.now,
      red: [red.p.x, red.p.z, red.p.face],
      blue: [blue.p.x, blue.p.z, blue.p.face],
    })
    console.log(name)
    if (who) await shot(who, name)
    else await shots(d.crew, name)
  }
  async function place(a, b) {
    room.pose(0, a[0], a[1], a[2])
    room.pose(1, b[0], b[1], b[2])
    await sleep(92)
    await Promise.all([look(red, a[2], a[3] || 0), look(blue, b[2], b[3] || 0)])
  }
  await place([1.4, 13.3, 0.26, 88], [2.31, 11.53, 1.718, 8])
  await capture('boots', 611, blue)
  room.change((s) => {
    s.owned.push('walk', 'shoes', 'mechanical', 'electronic', 'bigChute', 'swiftMill', 'sled')
    for (const p of Object.values(s.players)) p.footwear = { kind: 'shoes', id: ++s.serial }
  })
  await agree(d.crew, (a) => a.s.owned.includes('shoes'))
  await capture('shoes')
  await keys(red, 'w')
  await capture('stride', 137, blue)
  await keys(red)
  await place([18, 3.87, 0, -123], [21.72, 1.47, -0.259, -53])
  await capture('approach')
  room.change((s) => {
    s.parked = Array.from({ length: 36 }, (_, i) => ({
      id: ++s.serial,
      kind: 'car',
      wrap: ['basic', 'ribbon', 'fancy'][i % 3],
      forDay: 1,
    }))
  })
  await capture('parcels')
  room.change((s) => {
    s.parked = []
  })
  await keys(red, 'w')
  await until(() => red.p.z < 0.3)
  await keys(red)
  await capture('under', 550)
  await look(red, Math.PI * 0.94, 12)
  await capture('out', 550, red)
  await look(red, 2.08)
  await capture('side', 430, red)
  await place([7.32, -5.12, 0, 45], [10.25, -4.51, -0.651, 33])
  await capture('idle', 973)
  room.change((s) => {
    s.mill.running = {
      id: ++s.serial,
      kind: 'robot',
      duration: 6400,
      finish: s.now + 6400,
      lastBoost: 0,
    }
  })
  const start = room.s.now
  for (const t of [465, 1583, 2639, 3520, 4762, 5581]) {
    await until(() => red.s.now >= start + t)
    await capture('mill-' + t, 0)
  }
  await until(() => red.s.mill.output.length)
  await capture('complete')
  await place([0.92, 13.45, 0, -10], [1.886, 10.01, 1.57, 13])
  function load(s, ingredients) {
    const v = s.sleds[0]
    v.cargo = []
    for (let i = 0; i < ingredients.length; i += 4)
      v.cargo.push({ id: ++s.serial, kind: 'bundle', items: ingredients.slice(i, i + 4) })
  }
  room.change((s) => {
    s.sleds.push({
      id: ++s.serial,
      x: 0.92,
      z: 12,
      yaw: 0,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [],
    })
    load(s, Array(16).fill('ore'))
  })
  await agree(d.crew, (a) => a.s.sleds.length === 1)
  await key(red, 'g')
  await agree(d.crew, (a) => a.s.sleds[0].pusher === red.p.id)
  await capture('ore', 721)
  await keys(red, 'w')
  await capture('push', 173)
  await keys(red)
  room.pose(1, 1.83, red.p.z - 3.91, 1.57)
  await capture('rest', 642)
  room.change((s) =>
    load(s, [
      'ore',
      'stick',
      'ice',
      'stone',
      'berry',
      'cone',
      'ore',
      'wood',
      'wisp',
      'wood',
      'cone',
      'berry',
      'wood',
      'stick',
      'wood',
      'ore',
    ]),
  )
  await capture('mix')
  room.change((s) => {
    load(s, ['wood', 'stone', 'berry', 'ore'])
    for (const kind of ['axe', 'sword', 'shotgun', 'bow', 'pickaxe', 'trap', 'turret', 'barricade'])
      s.sleds[0].cargo.push({ id: ++s.serial, kind })
  })
  await capture('tools')
  room.change((s) => load(s, Array(16).fill('wood')))
  await capture('wood')
  await key(red, 'g')
  await agree(d.crew, (a) => !a.s.sleds[0].pusher)
  await key(red, 'v')
  await agree(d.crew, (a) => a.s.sleds[0].riders.includes(red.p.id))
  await capture('ride')
  await key(red, 'v')
  await agree(d.crew, (a) => !a.s.sleds[0].riders.length)
  // Starting well outside the blast, drive on the ground for the
  // entire collision. No fuse command or scripted impact is injected.
  report.impacts = []
  for (const [side, button] of [
    [-1, 'g'],
    [1, 'v'],
  ]) {
    const barrel = red.s.barrels.find((v) => Math.sign(v.x) === side)
    const x = barrel.x - 8 * side,
      z = barrel.z,
      yaw = (side * Math.PI) / 2
    assert.equal(onIce(x, z), side > 0, 'snow by the cabin and ice by the workshop')
    room.change((s) => {
      Object.assign(s.sleds[0], { x, z, yaw, vx: 0, vz: 0 })
      load(s, Array(16).fill('ore'))
    })
    await place([x - 1.45 * side, z, yaw, -35], [barrel.x - 4.6 * side, z + 6.9, 0.45 * side, -38])
    await key(red, button)
    await agree(d.crew, (a) => !!a.s.players[red.p.id].sled)
    await capture('run-' + button)
    for (const { page } of d.crew)
      assert.doesNotMatch(
        await page.innerText('#play'),
        /explosive|barrel|instant blast|sled impact/i,
      )
    const life = red.p.hp,
      at = red.s.now
    await keys(red, 'w')
    await agree(
      d.crew,
      (a) => a.s.flashes.some((f) => f.kind === 'blast' && f.barrelId === barrel.id),
      button === 'v' ? 3700 : 2200,
    )
    await keys(red)
    const impact = red.s.flashes.find((f) => f.kind === 'blast')
    const ms = impact.at - at
    if (button === 'v') assert(ms > 2500 && ms < 3500)
    else assert(ms > 400 && ms < 1900)
    for (const a of d.crew) {
      assert(!a.s.flashes.some((f) => f.kind === 'fuse'))
      const hit = a.s.players[red.p.id]
      assert.equal(hit.hp, 0)
      assert.equal(hit.knock.id, barrel.id)
      assert.equal(hit.sled, 0)
      assert.equal(a.s.players[blue.p.id].hp, 100)
      assert(!a.s.barrels.some((b) => b.id === barrel.id))
    }
    report.impacts.push({ button, ms, damage: life - red.p.hp })
    await capture('impact-' + button, 118)
    await sleep(1140)
    room.pose(1, red.p.x - side, red.p.z, red.p)
    await blue.page.locator('#prompt').filter({ hasText: 'Revive Red' }).waitFor()
    await revive(blue)
    await agree(d.crew, (a) => a.s.players[red.p.id].hp === 50)
  }
  assert.equal(red.s.barrels.length, 2)
  assert(red.s.barrels.every((b) => b.z < -70))
  await place([1.4, 13.3, 0.26, 88], [2.31, 11.53, 1.718, 8])
  room.change((s) => {
    s.sleds = []
    s.owned = s.owned.filter((t) => t !== 'shoes')
    for (const p of Object.values(s.players)) p.footwear = null
  })
  await capture('reset', 524, blue)
  console.log('done', report.views.length)
  report.network = d.network()
  await save('details', report)
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await game.close()
}
