import { browserGame } from './browser-game.mjs'
import { build } from 'vite'
import { cutLoad } from './journey.mjs'
// Stage both cameras around the trail. The cuts, dropped loads and
// returning the axe to hand all use the same controls as a live crew.
import {
  agree,
  assert,
  dist,
  driver,
  gpu,
  key,
  look,
  ready,
  save,
  shot,
  sleep,
  target,
  tune,
  until,
} from './driver.mjs'
import { patches } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  // Exercise the real shader in a separate canvas with and without MSAA.
  // Keep all probe code and synchronous readbacks out of the game bundle.
  const [probe] = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'tests/spruce-probe.ts', name: 'SpruceProbe', formats: ['iife'] },
    },
  })
  const page = await d.browser.newPage()
  await page.route(game.url, (route) => route.fulfill({ contentType: 'text/html', body: '<body>' }))
  await page.goto(game.url)
  await page.addScriptTag({ content: probe.output[0].code })
  const spruces = []
  for (const aa of [true, false]) {
    const result = await page.evaluate((enabled) => window.SpruceProbe.probe(enabled), aa)
    spruces.push(result)
    console.log('Spruce and ground coverage passed with', result.samples, 'MSAA samples')
    console.table(result.transitions)
    console.table(result.wind)
    console.table(result.forks)
    console.log('Change in ink due to frost', result.frost)
  }
  await page.close()
  const [red, blue] = await d.pair(1408, 792)
  const room = game.room
  await ready(d.crew)
  const views = []
  const sites = []
  const cut = { site: 'wood0', remaining: [], loads: [] }
  const view = await gpu(red)
  await key(red, 'j')
  room.change((s, [p]) => {
    s.weather = 'sun'
    assert(s.owned.includes('axe'))
    p.hand = { kind: 'axe', id: ++s.serial }
  })
  async function pose(a, x, z, yaw) {
    room.pose(a.i, x, z, a.p.yaw)
    await until(() => dist(a.p, { x, z }) < 0.15, 2500, 'camera at ' + x + ', ' + z)
    await look(a, yaw)
  }
  async function capture(a, name) {
    const { x, z, yaw } = a.p
    views.push({ name, seat: a.i, x, z, yaw })
    await shot(a, name)
  }
  // Compare both approaches to the signs, low branches on the slopes,
  // the near and distant timber silhouettes and the shoulder boughs.
  for (const [name, x, z, yaw] of [
    ['yard', 1.74, 14.29, 0.074],
    ['gate', -20.2, -1.8, -0.677],
    ['distance', -6.56, -5.33, 0.083],
    ['lane', -6, -15, 0],
    ['split-view', -6.53, -28, Math.PI],
    ['side', -4.684, -29.04, 0.99],
    ['uphill', -6, -24.8, 0.36],
    ['ridge-west', -20.7, -42.3, -2.64],
    ['ridge-east', 1.79, -53, -0.805],
    ['arch', 11.76, -77.39, Math.PI],
    ['timber', 12, -79, Math.PI],
    ['timber-east', 20, -79, Math.PI / 2],
    ['timber-clearing', 35, -70, 0.14],
    ['logs', 12, -77, -0.053],
    ['mark', 11.25, -82.58, -0.654],
    ['cone', 10, -74.4, -0.914],
    ['fen', 37.18, -67.2, 2.46],
    ['quarry', -40.9, -76.1, -0.879],
    ['orchard', -49.6, -18.2, 0.55],
    ['orchard-approach', -37.8, -10.02, -1.22],
    ['summit', -14.14, -86.2, 1.742],
    ['split-lettering', -6.48, -20.6, -0.34],
  ]) {
    await pose(red, x, z, yaw)
    await sleep(510)
    await capture(red, name)
  }
  for (const site of patches.filter((p) => p.tool === 'axe')) {
    await pose(red, site.x, site.z + 1.65, 0)
    await until(() => target(red.p, red.s)?.patch?.id === site.id, 1800, site.id)
    const q = target(red.p, red.s)
    assert.equal(q.blocked, undefined)
    assert.equal(red.s.patches[site.id], site.capacity)
    const prompt = red.page.locator('#prompt')
    await prompt.getByText('Chop wood').waitFor({ state: 'visible' })
    assert.equal(
      await prompt.locator('small').textContent(),
      site.capacity + ' left · Hold to repeat · E to pick up',
    )
    sites.push({ id: site.id, label: q.label, left: red.s.patches[site.id] })
  }
  assert.equal(sites.length, 14)
  await Promise.all([pose(red, -4.684, -29.04, 0.99), pose(blue, -6.48, -23.16, 0.201)])
  await sleep(520)
  await capture(blue, 'cut-before')
  cut.remaining.push(red.s.patches[cut.site])
  const site = patches.find((p) => p.id === cut.site)
  for (let i = 0; i < 4; i++) {
    if (i === 3) await capture(red, 'last-log')
    assert.equal(target(red.p, red.s)?.patch?.id, cut.site)
    // A snapshot can arrive while the browser is still equipping the axe.
    await red.page
      .locator('#prompt')
      .getByText(i ? 'Chop fallen log' : 'Chop wood')
      .waitFor({ state: 'visible' })
    await cutLoad(red, site, 4, async () => {
      await agree(d.crew, (a) => a.s.dropped.filter((d) => d.source === cut.site).length === 4)
      if (!i) await Promise.all([capture(red, 'loose-logs'), capture(blue, 'loose-logs-side')])
    })
    const { items } = red.p.hand
    assert(items.every((v) => v === 'wood'))
    cut.loads.push(items.length)
    const left = cut.remaining.at(-1) - items.length
    await agree(d.crew, (a) => a.s.patches[cut.site] === left, 1800, 'stock diverged')
    cut.remaining.push(left)
    if (left) {
      await key(red, 'x')
      await until(() => !red.p.hand, 1800, 'drop logs')
      await key(red, '1')
      await until(() => red.p.hand?.kind === 'axe', 1800, 'equip axe')
      await until(() => red.s.now - red.p.chopAt >= tune.chopDelay, 1800, 'axe cooldown')
    }
  }
  assert.deepEqual(cut.remaining, [16, 12, 8, 4, 0])
  await sleep(650)
  await Promise.all([capture(blue, 'cut-after'), capture(red, 'spent')])
  await Promise.all([look(red, 0.46, 77), look(blue, 0.882)])
  await sleep(500)
  await Promise.all([capture(red, 'cut-stump'), capture(blue, 'cut-return')])
  await pose(red, -5.99, -27.34, 0.99)
  await sleep(510)
  await capture(red, 'stump')
  assert.deepEqual(d.errors, [])
  await save('trees', {
    mode: 'trees',
    spruces,
    clock: 'isolated fixture',
    view,
    views,
    sites,
    cut,
    errors: d.errors,
    network: d.network(),
  })
  console.log('Trees', views.length, 'views', sites.length, 'timber sites', cut)
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
