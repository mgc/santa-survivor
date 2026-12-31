// Two independent simulations share the same ridge through motion packets.
// Read a strip from each track atlas, then send the other player up the cut.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  freeMouse,
  keys,
  look,
  phase,
  ready,
  route,
  save,
  shot,
  shots,
  sleep,
  tune,
  until,
} from './driver.mjs'
import { maxDepth, snowCover, squall, support } from '../src/game/snowpack.ts'
import { mapCenter } from '../src/game/terrain.ts'

function inspectAtlas({ low, center }) {
  if (low) localStorage.setItem('santa-survivor:low-graphics', 'yes')
  let seen = 0
  window.addEventListener(
    'webglcontextlost',
    () => {
      seen = 0
      delete window.section
    },
    true,
  )
  const api = WebGL2RenderingContext.prototype
  const viewport = api.viewport
  api.viewport = function (x, y, w, h) {
    viewport.call(this, x, y, w, h)
    if (w !== h || w === seen || (w !== 1024 && w !== 4096) || this.canvas.id !== 'yard') return
    const size = w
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
    window.section = (lane, z = -49.5) => {
      // Match snowUV and snowWorld in src/snow-frame.ts. The origin
      // moves with the valley, even for the same world-space lane.
      const left = Math.floor(((lane - center.x + 71) * size) / 144)
      const width = Math.ceil((2 * size) / 144)
      const rows = Math.ceil((3 * size) / 144)
      const bottom = Math.floor(((z - center.z + 72) * size) / 144)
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
          const offset = Math.abs(((left + i + 0.5) * 144) / size + center.x - 72 - lane)
          if (offset < 0.23) cuts[j] = Math.max(cuts[j], a)
          if (offset > 0.91 && a === 0) untouched++
        }
      // Callers can centre the strip at a stopped elf and measure the
      // leading wall along its direction of travel (towards negative Z).
      const ahead = (threshold) => {
        const j = cuts.findIndex((cut) => cut >= threshold)
        if (j < 1) return null
        // Interpolate across texels as the terrain does, especially on Low.
        const t = (threshold - cuts[j - 1]) / (cuts[j] - cuts[j - 1])
        return z + 1.5 - (((bottom + j - 0.5 + t) * 144) / size + center.z - 72)
      }
      return {
        size,
        peak,
        lip,
        untouched,
        min: Math.min(...cuts),
        rows,
        ...(cuts[0] === 0 && { edge: ahead(10), half: ahead(112) }),
      }
    }
    seen = size
  }
}

async function followTrail(runner, witness, room, report) {
  report.restored = []
  if (process.env.GRAPHICS_LOW !== '1') {
    // Exercise the same winter coat through cached and newly compiled
    // programs. Wait for real frames after resizing before querying GL.
    const { page } = witness
    await page.bringToFront()
    await freeMouse(witness)
    await page.locator('#low-graphics').click()
    for (const quality of ['high', 'low', 'high', 'low']) {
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
      const restored = await page.evaluate(() => window.section(13.5))
      assert.equal(restored.size, quality === 'high' ? 4096 : 1024)
      assert(restored.min > 198, 'the other player’s trench survives a quality change')
      report.restored.push(restored)
    }
    await page.keyboard.press('h')
  }
  // Move the leader off the lane. Only positions on the receiving peer
  // drive this traversal. The fixture never copies the pressure field.
  room.pose(runner.i, 11.5, -52, runner.p.yaw)
  room.pose(witness.i, 13.5, -44, witness.p.yaw)
  await until(() => Math.abs(witness.p.x - 13.5) < 0.1 && Math.abs(witness.p.z + 44) < 0.1)
  await look(witness, 0)
  await keys(witness, 'w')
  await until(() => witness.p.z < -48.6)
  const packed = -witness.p.vz
  await until(() => witness.p.z < -51.6)
  const beyond = -witness.p.vz
  await keys(witness)
  await until(() => Math.abs(witness.p.vz) < 0.1)
  await keys(witness, 's')
  await until(() => witness.p.z > -49)
  const returning = witness.p.vz
  await keys(witness)
  report.trail = { packed, beyond, returning }
  console.log('following another player', report.trail)
  assert(packed > tune.speed * 0.95 && returning > tune.speed * 0.95)
  assert(beyond < tune.speed * 0.55, 'the leader stopped short of the far bank')
  await until(() => Math.abs(witness.p.vz) < 0.1)
  room.pose(witness.i, 9, -47.5, witness.p.yaw)
  await until(() => Math.abs(witness.p.x - 9) < 0.1)
  await look(witness, 1.28)
}

// Valley 355 has two clear lanes of deep powder at x=13.5 and 15.5.
// The default fixture puts a fence across both lanes at z=-49.66.
const game = await browserGame({ staged: true, mapSeed: 355 })
const d = await driver(game, {
  prepareContext: (ctx, i) =>
    ctx.addInitScript(inspectAtlas, {
      low: !!i || process.env.GRAPHICS_LOW === '1',
      center: mapCenter,
    }),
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
  await agree(crew, (a) => squall(a.s) === 1 && snowCover(a.s) * maxDepth > 1.1)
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
    if (shoes)
      room.change((s) => {
        s.owned.push('walk', 'shoes')
        s.players[runner.id].footwear = { kind: 'shoes', id: ++s.serial }
      })
    await agree(crew, (a) => !!a.s.players[runner.id].footwear === shoes)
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
    if (!shoes) {
      report.contact = await Promise.all(
        crew.map((a) =>
          a.page.evaluate(({ x, z }) => window.section(x, z - 1.5), a.s.players[runner.id]),
        ),
      )
      console.log('contact', report.contact)
      for (const { half, edge } of report.contact) {
        assert(half > 0.02 && half < 0.37, 'the wall meets the front of the boots')
        assert(edge > half && edge < 0.55, 'undisturbed snow immediately beyond the toes')
      }
      await followTrail(runner, witness, room, report)
    }
  }
  await save('winter', report)
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await game.close()
}

// A real browser worker joins the coordinator's invite. Keep accepting
// motion with the graphics context lost, then recover the cut and walk it.
async function restoredTrail() {
  const game = await browserGame({ mapSeed: 1 })
  const d = await driver(game, {
    prepareContext: (ctx) =>
      ctx.addInitScript(inspectAtlas, { low: process.env.GRAPHICS_LOW === '1', center: mapCenter }),
  })
  const { room } = d
  let input
  try {
    const host = await room.join()
    const guest = await d.open(game.url + '#' + room.roomId, 1, 1440, 900)
    const { page } = guest
    host.send('ready')
    await page.click('#ready')
    await phase([guest], 'working')
    await page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 15000 })
    room.change((s) => Object.assign(s, { day: 3, weather: 'sun', lastStormDay: 2 }))
    await until(() => snowCover(guest.s) === 1)
    // Walk from spawn through the east gate to the bank along the fence.
    await look(guest, 0)
    await route(guest, [3.5, 1.6], [25.96, 1.6], [25.96, 10.44], [24.65, 10.44, 0.18])
    await look(guest, Math.PI)
    const lane = guest.p.x
    room.pose(host.p.i, lane, 12, Math.PI)
    await until(() => Math.abs(guest.s.players[host.id].z - 12) < 0.1)
    guest.forcingLoss = true
    await page.evaluate(() => {
      window.loss = document
        .querySelector('#yard')
        .getContext('webgl2')
        .getExtension('WEBGL_lose_context')
      window.loss.loseContext()
    })
    await page.locator('#interrupted').waitFor()
    const drive = (z) =>
      host.peer.command({
        type: 'input',
        data: { round: room.s.round, seq: ++host.seq, x: 0, z, yaw: Math.PI },
      })
    input = setInterval(() => drive(1), 45)
    await until(() => host.p.z >= 16.5)
    const first = host.p.vz
    await until(() => host.p.z >= 18.6)
    clearInterval(input)
    drive(0)
    await until(() => guest.s.players[host.id].z >= 18.55)
    room.pose(host.p.i, 28.25, 18.7)
    await until(() => guest.s.players[host.id].x > 27)
    await page.evaluate(() => window.loss.restoreContext())
    await page.locator('#interrupted').waitFor({ state: 'hidden', timeout: 17000 })
    guest.forcingLoss = false
    await page.waitForFunction((x) => window.section?.(x, 14).min > 198, lane)
    const cut = await page.evaluate((x) => window.section(x, 14), lane)
    await shot(guest, 'restored-trail')
    await keys(guest, 'w')
    await until(() => guest.p.z > 16.35)
    const packed = guest.p.vz
    await until(() => guest.p.z > 19.92)
    const beyond = guest.p.vz
    await keys(guest)
    await save('restored-trail', { first, packed, beyond, cut })
    console.log('after graphics recovery', { first, packed, beyond, cut })
    assert(first < 2.5 && packed > 5.4 && beyond < 3.5)
    assert.deepEqual(d.errors, [])
  } finally {
    clearInterval(input)
    await d.browser.close()
    await game.close()
  }
}
await restoredTrail()
