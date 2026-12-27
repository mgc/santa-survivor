// Production game, local snapshots. Reuse the graphics lab's fixed clock and GPU timer.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Vector3 } from 'three'
import { Follow } from '../src/camera.ts'
import { elevation } from '../src/game/terrain.ts'
import { lobbyPortrait } from '../src/lobby.ts'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { newElf } from '../src/game/player.ts'
import { auditGraphics, pairedRuns, studies } from '../tests/graphics-lab.mjs'
import { replay, route } from '../tests/forest-benchmark.mjs'
import { encode, rate } from './browser.mjs'

const dir = process.env.EVIDENCE_DIR || '.work/characters/profile'
const film = process.argv[2] === '--film'
const pair = !film && process.argv[2]
const { yard, mill, night, watch } = studies(route)

function lobby(n, slot = 0) {
  const t = structuredClone(yard)
  Object.assign(t.s, {
    phase: 'waiting',
    players: {},
    enemies: [],
    crows: [],
    round: 500 + n,
    deadline: 0,
    started: 0,
  })
  for (let i = 0; i < n; i++) {
    const id = i === slot ? 'me' : 'elf' + i
    t.s.players[id] = newElf(i, id)
  }
  t.poses = Array.from({ length: 300 }, () => ({}))
  return t
}

function eyeContact() {
  const t = structuredClone(yard)
  t.s.round = 590
  for (const [i, p] of Object.values(t.s.players).entries()) {
    const yaw = i % 2 ? Math.PI : 0
    Object.assign(p, {
      x: 2.51 + (Math.floor(i / 2) - 1) * 2.6,
      z: i % 2 ? 14.6 : 16.46,
      yaw,
      face: yaw,
      aim: yaw,
    })
  }
  t.poses = Array.from({ length: 300 }, () => ({}))
  return t
}

const cases = { yard, mill, night, watch, social: eyeContact(), lobby: lobby(6) }
// Compare projected heads with the actual desktop interface. Transform
// each point into the panel's coordinates to account for the tilted letter.
async function checkFaces(page, view, width, height) {
  const { s } = view
  const people = [s.players.me, ...Object.values(s.players).filter((p) => p.id !== 'me')]
  const follow = new Follow()
  follow.reset(people[0])
  follow.resize(width, height)
  follow.update(people[0], 1 / 60, people, undefined, s)
  const c = follow.camera
  const blocks = await page
    .locator('#lobby .panel, #santa-letter, #lobby .wordmark, #room')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const bounds = node.getBoundingClientRect()
        const transform = getComputedStyle(node).transform
        const { a, b, c, d } = new DOMMatrixReadOnly(
          transform === 'none' ? undefined : transform,
        ).inverse()
        return {
          name: node.id || node.className,
          cx: bounds.x + bounds.width / 2,
          cy: bounds.y + bounds.height / 2,
          width: node.offsetWidth,
          height: node.offsetHeight,
          a,
          b,
          c,
          d,
        }
      }),
    )
  assert.equal(blocks.length, 4)
  for (const actor of lobbyPortrait(people, c.position)) {
    const head = new Vector3(actor.x, elevation(actor.x, actor.z) + 1.43, actor.z)
    const r = (height * 0.242 * c.projectionMatrix.elements[5]) / (2 * head.distanceTo(c.position))
    const q = head.project(c)
    for (const block of blocks) {
      const x = ((q.x + 1) * width) / 2 - block.cx,
        y = ((1 - q.y) * height) / 2 - block.cy
      const dx = Math.abs(block.a * x + block.c * y) - block.width / 2
      const dy = Math.abs(block.b * x + block.d * y) - block.height / 2
      assert(
        Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) > r,
        [width, height, people.length, actor.name, block.name, { dx, dy, r }]
          .map((v) => JSON.stringify(v))
          .join(' '),
      )
    }
  }
}

// Join and leave in a single round so the camera and idle clocks run continuously.
// The replay advances two 60 Hz updates for every recorded frame.
async function waitingRoom(page) {
  const frames = join(dir, 'waiting')
  await mkdir(frames, { recursive: true })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForFunction(() => document.querySelector('#yard').width === innerWidth, null, {
    polling: 32,
  })
  const first = lobby(1)
  await page.evaluate((v) => window.measure({ ...v, capture: 'movie' }), first)
  await loadPaper(page)
  let frame = 0
  for (const [size, seconds] of [
    [1, 2.4],
    [2, 1.8],
    [3, 1.6],
    [4, 1.6],
    [5, 1.6],
    [6, 5],
    [5, 1.2],
    [4, 1.2],
    [3, 1.2],
    [2, 1.2],
    [1, 2.2],
  ]) {
    const view = lobby(size)
    for (let n = 0; n < Math.round(seconds * rate); n++) {
      await page.evaluate(
        (players) => window.advance({}, players),
        n === 0 ? view.s.players : undefined,
      )
      await page.screenshot({
        path: join(frames, String(frame++).padStart(3, '0') + '.jpg'),
        quality: 96,
      })
    }
    await checkFaces(page, view, 1280, 720)
    console.log(size, frame)
  }
  encode('waiting', join(frames, '%03d.jpg'), frame)
}

async function loadPaper(page) {
  await page.evaluate(async () => {
    const letter = new Image()
    letter.src = '/santa-letter.webp'
    await letter.decode()
    await document.fonts.ready
  })
}

async function capture(page, url) {
  await page.addInitScript(auditGraphics)
  await page.goto(url)
  await page.waitForFunction(() => window.booted?.(), null, { polling: 100 })
  if (film) return waitingRoom(page)
  let round = 600
  for (const [width, height, sizes] of [
    [1280, 720, [1, 2, 3, 4, 5, 6]],
    [1024, 576, [1, 2, 6]],
    [1280, 800, [1, 2, 3, 4, 5, 6]],
    [1366, 768, [1, 2, 6]],
    [1440, 900, [2, 5, 6]],
    [1536, 864, [2, 6]],
    [1920, 1080, [1, 2, 6]],
    [1920, 1200, [1, 5, 6]],
    [2560, 1080, [6]],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => document.querySelector('#yard').width === innerWidth, null, {
      polling: 32,
    })
    for (const n of sizes) {
      const view = lobby(n, width === 1280 ? 0 : n - 1)
      view.s.round = round++
      const { driver, calls, triangles } = await page.evaluate((data) => window.measure(data), {
        ...view,
        capture: 'all',
      })
      if (round === 601) await loadPaper(page)
      await page.screenshot({
        path: join(dir, 'lobby-' + width + 'x' + height + '-' + n + '.jpg'),
        quality: 95,
      })
      await checkFaces(page, view, width, height)
      if (round === 601) console.log(driver, calls, triangles)
      console.log(width, height, n)
    }
  }
}

await mkdir(dir, { recursive: true })
const server = await preview({
  build: { outDir: process.env.BROWSER_BUILD || 'dist-game' },
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch({
  headless: !process.env.DISPLAY,
  args: process.env.DISPLAY
    ? [
        '--use-gl=angle',
        '--use-angle=gl',
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--disable-software-rasterizer',
      ]
    : ['--enable-unsafe-swiftshader'],
})
try {
  const url = server.resolvedUrls.local[0]
  const errors = []
  // Both passes are required for a report. They can run separately
  // on hosts with short-lived GPU sessions.
  const slot = process.env.GRAPHICS_SWAP
  if (slot !== undefined) assert(slot === '0' || slot === '1')
  const runs = pair && slot === undefined ? [0, 1] : [Number(slot ?? 0)]
  for (const run of runs) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    page.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.error(msg.text())
        errors.push(msg.text())
      }
    })
    await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()))
    await page.addInitScript(replay)
    if (pair) {
      process.env.GRAPHICS_SWAP = String(run)
      await pairedRuns(page, url, resolve(pair), cases, errors, dir, 'pair' + run)
    } else await capture(page, url)
    await page.close()
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
  await server.close()
}
