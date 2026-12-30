// One High and one Low viewport observe the same two traversals. Read a
// small strip from each track atlas after the walk, outside the game loop.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  freeMouse,
  keys,
  look,
  ready,
  save,
  shots,
  sleep,
  tune,
  until,
} from './driver.mjs'
import { snowCover, squall, support } from '../src/game/snowpack.ts'

function inspectAtlas(low) {
  if (low) localStorage.setItem('santa-survivor:low-graphics', 'yes')
  const size = low ? 1024 : 4096
  const api = WebGL2RenderingContext.prototype
  const viewport = api.viewport
  api.viewport = function (x, y, w, h) {
    viewport.call(this, x, y, w, h)
    if (w !== size || h !== size || this.canvas.id !== 'yard') return
    const field = this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)
    if (!field) return
    const attachment = (slot) =>
      this.getFramebufferAttachmentParameter(
        this.DRAW_FRAMEBUFFER,
        slot,
        this.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE,
      )
    if (
      attachment(this.COLOR_ATTACHMENT0) !== this.TEXTURE ||
      attachment(this.DEPTH_ATTACHMENT) !== this.NONE
    )
      return
    window.section = (lane) => {
      const left = Math.floor(((lane + 71) * size) / 144)
      const width = Math.ceil((2 * size) / 144)
      const rows = Math.ceil((3 * size) / 144)
      const bottom = Math.floor(((108 - 49.5) * size) / 144)
      const pixels = new Uint8Array(width * rows * 4)
      const previous = this.getParameter(this.READ_FRAMEBUFFER_BINDING)
      this.bindFramebuffer(this.READ_FRAMEBUFFER, field)
      this.readPixels(left, bottom, width, rows, this.RGBA, this.UNSIGNED_BYTE, pixels)
      this.bindFramebuffer(this.READ_FRAMEBUFFER, previous)
      let peak = 0,
        lip = 0,
        untouched = 0
      const cuts = Array(rows).fill(0)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < width; i++) {
          const index = 4 * (i + j * width)
          const a = pixels[index + 3]
          peak = Math.max(peak, a)
          lip = Math.max(lip, pixels[index + 1])
          const offset = Math.abs(((left + i + 0.5) * 144) / size - 72 - lane)
          if (offset < 0.23) cuts[j] = Math.max(cuts[j], a)
          if (offset > 0.91 && a === 0) untouched++
        }
      return { size, peak, lip, untouched, min: Math.min(...cuts), rows }
    }
    api.viewport = viewport
  }
}

const game = await browserGame({ staged: true })
const d = await driver(game, {
  prepareContext: (ctx, i) =>
    ctx.addInitScript(inspectAtlas, !!i || process.env.GRAPHICS_LOW === '1'),
})
const { crew, room } = d
try {
  const [runner, witness] = await d.pair()
  await ready(crew)
  await Promise.all(
    crew.map((a) => a.page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 15000 })),
  )
  room.change((s) => {
    s.weather = 'storm'
    s.started = s.now
    s.deadline = s.now + 300000
  })
  await agree(crew, (a) => a.s.weather === 'storm' && squall(a.s) < 0.1)
  await shots(crew, 'flurries')
  room.change((s) => {
    s.started = s.now - 222000
    s.deadline = s.now + 78000
  })
  await agree(crew, (a) => squall(a.s) === 1 && snowCover(a.s) > 0.8)
  await sleep(450)
  await shots(crew, 'squall')
  room.change((s) => {
    s.weather = 'sun'
    s.day = 3
    s.lastStormDay = 2
    s.started = s.now - 60000
    s.deadline = s.now + 240000
  })
  await agree(crew, (a) => a.s.weather === 'sun' && snowCover(a.s) === 1)
  room.pose(witness.i, 9, -47.5, witness.p.yaw)
  await until(() => Math.abs(witness.p.x - 9) < 0.1)
  await look(witness, 1.28, 62)
  const report = {}
  for (const shoes of [false, true]) {
    const name = shoes ? 'shoes' : 'boots'
    if (shoes) room.change((s) => s.owned.push('walk', 'shoes'))
    await agree(crew, (a) => a.s.owned.includes('shoes') === shoes)
    const lane = shoes ? 15.5 : 13.5
    room.pose(runner.i, lane, -44, runner.p.yaw)
    await until(() => Math.abs(runner.p.x - lane) < 0.1 && Math.abs(runner.p.z + 44) < 0.1)
    await look(runner, 0, shoes ? 0 : 68)
    await sleep(340)
    await keys(runner, 'w')
    await until(() => runner.p.z < -48.6)
    const speed = -runner.p.vz
    await until(() => runner.p.z < -50.5)
    await keys(runner)
    await agree(
      crew,
      (a) => a.s.players[runner.id].z < -50 && Math.abs(a.s.players[runner.id].vz) < 0.1,
    )
    await sleep(450)
    await shots(crew, name)
    const samples = await Promise.all(
      crew.map((a) => a.page.evaluate((x) => window.section(x), lane)),
    )
    report[name] = { speed, samples }
    console.log(name, speed, samples)
    assert(shoes ? speed > tune.speed : speed < tune.speed * 0.5)
    const expected = Math.round((1 - (shoes ? support.shoes : support.boots)) * 255)
    for (const sample of samples) {
      assert(Math.abs(sample.peak - expected) <= 2, 'pressure corresponds to foot support')
      assert(sample.lip > 60 && sample.untouched > 0, 'raised rim and undisturbed snow beside it')
      if (!shoes) assert(sample.min > 198, 'continuous trench along the entire boot lane')
    }
  }
  if (process.env.GRAPHICS_LOW !== '1') {
    // Exercise the same winter coat through cached and newly compiled
    // programs. Wait for real frames after resizing before querying GL.
    const { page } = witness
    await page.bringToFront()
    await freeMouse(witness)
    await page.locator('#low-graphics').click()
    for (const quality of ['high', 'low', 'high']) {
      await page.locator('#modal [data-graphics=' + quality + ']').click()
      await page.waitForFunction((high) => {
        const canvas = document.querySelector('#yard')
        return (canvas.width === Math.floor(innerWidth * Math.min(devicePixelRatio, 1.35))) === high
      }, quality === 'high')
      const error = await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
        return document.querySelector('#yard').getContext('webgl2').getError()
      })
      assert.equal(error, 0, 'coat and shadow samplers after restoring ' + quality)
    }
    await page.keyboard.press('h')
  }
  await save('winter', report)
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await game.close()
}
