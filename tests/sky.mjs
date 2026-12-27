import { browserGame } from './browser-game.mjs'
// Isolated clock, built client, ordinary mouse drags, four viewport sizes.
// From impl-v1 after a build, source scripts/graphics.sh and run
// xvfb-run -a -s '-screen 0 1920x1200x24' node tests/sky.mjs
import sharp from 'sharp'
process.env.EVIDENCE_DIR ??= '.work/sky-review'
const { driver, ready, save, gpu, look, shot, sleep, assert, agree, tune } =
  await import('./driver.mjs')
const { eve } = await import('./scenes.mjs')
// Count implausibly saturated cyan marks in the strip containing the
// western and eastern cliffs. These three views caught the original ice
// artifact. The cutoffs exclude blue sky, snow, sky haze, HUD and elf.
async function cliffPixels(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let cyan = 0
  for (let i = 3 * info.width * 120; i < 3 * info.width * 340; i += 3) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    if (r < 91 && b - r > 70 && g - r > 56 && b > g) cyan++
  }
  return cyan
}
// The upward turn beside the porch used to put the inside of a glowing
// lantern across the sky, between the order card and the middle of the view.
async function lanternPixels(png) {
  const strip = await sharp(png)
    .extract({ left: 240, top: 0, width: 385, height: 60 })
    .removeAlpha()
    .raw()
    .toBuffer()
  let orange = 0
  for (let i = 0; i < strip.length; i += 3) {
    if (strip[i] > 212 && strip[i + 1] > 35 && strip[i + 1] < 172 && strip[i + 2] < 85) orange++
  }
  return orange
}
async function sample(a) {
  return a.page.evaluate(async () => {
    const intervals = []
    let prior = await new Promise(requestAnimationFrame)
    for (let i = 0; i < 120; i++) {
      const next = await new Promise(requestAnimationFrame)
      intervals.push(next - prior)
      prior = next
    }
    intervals.sort((a, b) => a - b)
    return {
      frames: intervals.length,
      meanFps: +((1000 * intervals.length) / intervals.reduce((a, b) => a + b)).toFixed(1),
      medianMs: +intervals[59].toFixed(2),
      p95Ms: +intervals[113].toFixed(2),
    }
  })
}
const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 900)
  const room = game.room
  await ready(d.crew)
  const report = {
    mode: 'sky',
    clock: 'isolated fixture',
    errors: d.errors,
    renderers: await Promise.all(d.crew.map(gpu)),
    cyan: {},
    views: [],
  }
  console.log(report.renderers)
  await shot(red, 'start')
  await Promise.all(d.crew.map((a) => a.page.keyboard.press('j')))
  // The morning ribbon covers the treetops and its gold trim falls inside
  // the porch lantern sample. Wait for the actual sky to be visible.
  await Promise.all(
    d.crew.map((a) =>
      a.page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 12_000 }),
    ),
  )
  let up = -183
  async function views(...rows) {
    for (const pair of rows) {
      pair.forEach(([, x, z], i) => room.pose(i, x, z, d.crew[i].p.yaw))
      await sleep(127)
      await Promise.all(d.crew.map((a, i) => look(a, pair[i][3], up)))
      up = 0
      await sleep(417)
      await Promise.all(
        d.crew.map(async (a, i) => {
          const name = pair[i][0]
          report.views.push({
            name,
            ...a.page.viewportSize(),
            x: a.p.x,
            z: a.p.z,
            yaw: a.p.yaw,
            ms: a.s.deadline - a.s.now,
            weather: a.s.weather,
          })
          const image = await shot(a, name)
          if (name === 'south-east') report.orange = await lanternPixels(image)
          if (['east', 'west-on-bridge', 'southwest'].includes(name))
            report.cyan[name] = await cliffPixels(image)
        }),
      )
      console.log('captured', pair.map((t) => t[0]).join(' '))
    }
  }
  await views(
    [
      ['lane', -6.5, 3, -0.12],
      ['courtyard', 2.5, 16.5, -0.02],
    ],
    [
      ['west-gate', -12, 6, -1.57],
      ['east-gate', -3, 8, 1.57],
    ],
    [
      ['south-fence', 3, 9, Math.PI],
      ['southwest', 13, 9, -2.35],
    ],
    [
      ['south-east', -8, -1, 2.33],
      ['west-on-bridge', -37, -10, -1.57],
    ],
    [
      ['crown', -44, -77, 1.216],
      ['timber', 12, -79, Math.PI],
    ],
    [
      ['north', -12, -75, -0.2],
      ['notch', -44, -77, -1.08],
    ],
    [
      ['east', 55, -40, 0.734],
      ['runestones', 51, -42, 0],
    ],
    [
      ['summit', 35, -78, 0.99],
      ['south-ridge', -12, -87, Math.PI],
    ],
  )
  await red.page.setViewportSize({ width: 1728, height: 720 })
  await blue.page.setViewportSize({ width: 1024, height: 768 })
  const cross = [
    ['wide', 2.5, 16.5, -0.16],
    ['narrow', 12, -79, Math.PI],
  ]
  await views(cross)
  room.change((s) => {
    s.weather = 'fog'
  })
  await views([
    ['fog', 2.5, 16.5, -0.16],
    ['fog-south', 12, -79, Math.PI],
  ])
  room.change((s) => {
    s.weather = 'snow'
  })
  await views([
    ['snow', 2.5, 16.5, -0.16],
    ['snow-south', 12, -79, Math.PI],
  ])
  room.change((s) => {
    s.weather = 'sun'
  })
  await red.page.setViewportSize({ width: 1440, height: 900 })
  await blue.page.setViewportSize({ width: 1280, height: 720 })
  room.advance(room.s.deadline - room.s.now - tune.duskStart + 22000)
  await agree(d.crew, (a) => a.s.dusk)
  await views(
    [
      ['dusk', 2.5, 16.5, -0.32],
      ['dusk-crown', -44, -77, 1.22],
    ],
    [
      ['dusk-south', 12, -79, Math.PI],
      ['dusk-fen', 55, -40, -0.19],
    ],
  )
  room.advance(room.s.deadline - room.s.now - tune.duskStart + 38000)
  await views(
    [
      ['night', 2.5, 16.5, -0.32],
      ['night-crown', -44, -77, 1.22],
    ],
    [
      ['night-south', 12, -79, Math.PI],
      ['night-fen', 55, -40, -0.19],
    ],
  )
  await views([
    ['moon', 2.5, 16.5, -0.16],
    ['night-seam', 3, 9, Math.PI],
  ])
  report.night = await Promise.all(d.crew.map(sample))
  console.log('dual night', report.night, 'cyan', report.cyan)
  room.change((s) => {
    s.weather = 'storm'
  })
  await views([
    ['night-storm', 2.5, 16.5, -0.32],
    ['night-fen-storm', 55, -40, -0.19],
  ])
  assert(d.crew.every((a) => a.s.phase === 'working' && a.s.dusk))
  await eve(d, room)
  room.change((s) => {
    s.enemies.find((e) => e.kind === 'santa').hp = s.retreat
  })
  room.advance(56)
  await agree(d.crew, (a) => a.s.phase === 'freedom')
  await sleep(630)
  await shot(red, 'freedom')
  room.advance(1420)
  await sleep(283)
  await shot(blue, 'freedom-motion')
  report.network = d.network()
  await save('sky', report)
  assert.deepEqual(d.errors, [])
  assert(report.orange < 50, 'porch lantern obstructing the sky ' + report.orange)
  for (const [view, n] of Object.entries(report.cyan)) assert(n < 24, view + ' cliff marks ' + n)
} finally {
  await d.browser.close()
  await game.close()
}
