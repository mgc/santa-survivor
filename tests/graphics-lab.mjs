import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { newCannon } from '../src/game/cannon-body.ts'
import { muzzle } from '../src/game/cannon-fire.ts'
import { bearing } from '../src/game/geometry.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'

// Fixed lighting, actor positions and views for material comparisons.
// Short traversals also cover the workshop and water in GPU measurements.
export function studies(route, details = false) {
  function study(
    round,
    x,
    z,
    yaw = 0,
    remaining = 240000,
    weather = 'sun',
    crew = false,
    travel = yaw,
  ) {
    const end = { x: x + 2 * Math.sin(travel), z: z - 2 * Math.cos(travel) }
    const data = route([{ x, z }, end], yaw, false, round)
    const s = data.s
    Object.assign(s, { deadline: s.now + remaining, weather })
    Object.assign(s.players.me, { x, z })
    if (crew) {
      // Spread the six players across the clearing, clear of foreground rocks.
      const actors = [
        [-0.6, 14.77, 0.62],
        [5.51, 14.99, -0.74],
        [-2.85, 15.24, 1.24],
        [7.46, 15.48, -1.11],
        [1.01, 17.48, 0.99],
      ]
      for (const [index, [x, z, face]] of actors.entries()) {
        const i = index + 1
        const id = i === 1 ? 'friend' : 'elf' + i
        s.players[id] = { ...s.players.friend, i, id, x, z, face, yaw: face, aim: face }
      }
    }
    return data
  }
  const night = study(208, 2.51, 16.46, 0, 12000, 'snow', true)
  // Record the fully lit delivery tree as well as the empty daytime shift.
  const star = study(213, 18, 10.5, 0, 12000)
  const watch = study(214, 7.4, 13.65, 0, 12000, 'snow')
  for (const view of [night, star, watch]) {
    for (const order of view.s.orders) order.done = order.qty
    if (view !== night) delete view.s.players.friend
  }
  // Keep identical poses and the game's normal attack lighting. Live AI
  // and moving peers are measured separately through the private relay.
  const raid = watch.s
  raid.phase = 'siege'
  raid.enemies = []
  spawnEnemy(raid, 'santa', { x: 7.4, z: 4.1 })
  spawnEnemy(raid, 'minion', { x: 3.3, z: 5.9 })
  spawnEnemy(raid, 'minion', { x: 11.3, z: 5.2 })
  spawnEnemy(raid, 'wolf', { x: 13.4, z: 7.3 })
  const views = {
    yard: study(201, 2.51, 16.46, 0, 240000, 'sun', true),
    cabin: study(202, -11.5, 3.6),
    mill: study(203, 7, -3.7),
    fen: study(204, 55, -41.4, 0, 240000, 'sun', false, Math.PI / 2),
    bridge: study(205, -31.96, -9.46, -0.92),
    forest: study(206, -6.5, -26),
    dusk: study(207, 2.51, 16.46, 0, 51500),
    night,
    hearth: study(209, -12.6, 4.72, 0, 1000, 'storm'),
    quarry: study(210, -40.9, -76.1, -0.879),
    arch: study(211, 11.76, -77.39, Math.PI),
    summit: study(212, -14.14, -86.2, 1.742, 54000),
    star,
    watch,
  }
  // Extra close views for the playground and GRAPHICS_ONLY. Keep the
  // historical gallery and the 18-route performance sample unchanged.
  if (details) {
    const skate = study(218, 10.3, 6.8, 0.31, 12000, 'snow')
    const lantern = study(219, -7.43, -25.38, 0.15, 12000, 'snow')
    for (const order of skate.s.orders) order.done = order.qty
    Object.assign(skate.s.players.friend, {
      x: 12.3,
      z: 4.69,
      face: 2.96,
      yaw: 2.96,
      aim: 2.96,
    })
    delete lantern.s.players.friend
    const cannon = study(220, 3.86, 12.12, 0.186, 12000, 'snow')
    delete cannon.s.players.friend
    const gun = newCannon({ x: 4.55, z: 9.54, yaw: 1.2 })
    // At the normal 36th still frame the flash is 62 ms old.
    gun.shot = { ...muzzle(gun.motion), owner: 'me', id: 1, at: cannon.s.now + 538 }
    gun.readyAt = gun.shot.at + 60000
    cannon.s.cannon = gun
    // Look along the narrow sheet so Santa and his reflection fit between
    // the tree and the berry bush. The playground animates this encounter.
    const eye = { x: 9.12, z: 5.94 }
    const boss = { x: 16.66, z: 4.91 }
    const frost = study(221, eye.x, eye.z, bearing(eye, boss) - 0.27, 12000, 'snow')
    delete frost.s.players.friend
    frost.s.phase = 'siege'
    frost.s.enemies = []
    const guest = spawnEnemy(frost.s, 'santa', boss)
    guest.yaw = bearing(boss, eye)
    for (const order of frost.s.orders) order.done = order.qty
    Object.assign(views, { skate, lantern, cannon, frost })
  }
  return views
}

export function auditGraphics(buffers) {
  // The release turns off expensive shader diagnostics. Check every
  // linked program during the untimed visual audit, including hidden LODs.
  const gl = WebGL2RenderingContext.prototype
  // Check the format that actually reached the driver. The depth
  // attachment and multisampled canvas must match the original build.
  window.shadowStorage = []
  for (const name of ['texStorage2D', 'texImage2D']) {
    const allocate = gl[name]
    gl[name] = function (...args) {
      const [, , internalFormat, width, height] = args
      if (this.canvas.id === 'yard' && (width === 3072 || width === 3840) && height === width) {
        const format =
          ['R8', 'RGBA8', 'DEPTH_COMPONENT24', 'DEPTH_COMPONENT32F'].find(
            (f) => this[f] === internalFormat,
          ) ?? internalFormat
        window.shadowStorage.push({ width, height, format })
      }
      return allocate.apply(this, args)
    }
  }
  window.programLinks = 0
  const link = gl.linkProgram
  gl.linkProgram = function (p) {
    link.call(this, p)
    if (this.canvas.id === 'yard') window.programLinks++
    if (!this.getProgramParameter(p, this.LINK_STATUS)) {
      const logs = this.getAttachedShaders(p).map((shader) => this.getShaderInfoLog(shader))
      throw new Error(
        'WebGL shader link failed: ' + this.getProgramInfoLog(p) + ' ' + logs.join(' '),
      )
    }
  }

  if (buffers) {
    // Cumulative bytes requested through WebGL, including load and warm-up.
    // These count API calls, not resident memory or traffic on the GPU bus.
    const totals = { allocations: 0, allocatedBytes: 0, updates: 0, updatedBytes: 0 }
    window.bufferTraffic = totals
    for (const name of ['bufferData', 'bufferSubData']) {
      const submit = gl[name]
      gl[name] = function (...args) {
        const [target, , , start = 0, count = 0] = args
        if (
          this.canvas.id === 'yard' &&
          (target === this.ARRAY_BUFFER || target === this.ELEMENT_ARRAY_BUFFER)
        ) {
          const allocate = name === 'bufferData'
          const src = args[allocate ? 1 : 2]
          // Both overloads use element offsets and lengths. A zero length
          // means the remainder of the view, including for a DataView.
          const unit = src.BYTES_PER_ELEMENT ?? 1
          const bytes =
            typeof src === 'number' ? src : count ? count * unit : src.byteLength - start * unit
          if (allocate) {
            totals.allocations++
            totals.allocatedBytes += bytes
          } else {
            totals.updates++
            totals.updatedBytes += bytes
          }
        }
        return submit.apply(this, args)
      }
    }
  }

  // Count submissions in the capture process only. Some browsers also
  // provide multi-draw extensions, which this renderer doesn't use.
  for (const name of [
    'drawElements',
    'drawElementsInstanced',
    'drawArrays',
    'drawArraysInstanced',
  ]) {
    const submit = gl[name]
    gl[name] = function (...args) {
      if (window.draws && this.canvas.id === 'yard') {
        const count = name.startsWith('drawElements') ? args[1] : args[2]
        const instances = name.endsWith('Instanced') ? args.at(-1) : 1
        window.draws.calls++
        if (args[0] === this.TRIANGLES) window.draws.triangles += (count / 3) * instances
      }
      return submit.apply(this, args)
    }
  }
}

export async function pairedRuns(page, url, pair, cases, errors, results, label) {
  // Both clients see the same origin. Only the reference frame's asset
  // requests are served from the other production directory.
  const swapped = process.env.GRAPHICS_SWAP === '1'
  await page.route(url + '**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    // Both Vite builds use plain ASCII paths. Keep local file lookups
    // inside the reference build, including on Windows.
    assert(/^\/[a-zA-Z0-9_./-]*$/.test(path) && !path.includes('..'), 'Invalid asset path')
    if (path === '/pair.html')
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<style>iframe{position:fixed;left:0;top:0;border:0;width:100%;height:100%}</style>' +
          ['a', 'b']
            .map((name) => '<iframe name="' + name + '" src="/?' + name + '"></iframe>')
            .join(''),
      })
    const name = path === '/' ? new URL(request.url()).search.slice(1) : request.frame().name()
    if (name !== (swapped ? 'b' : 'a')) return route.continue()
    return route.fulfill({ path: join(pair, path === '/' ? 'index.html' : path) })
  })
  await page.goto(url + 'pair.html')
  await page.waitForFunction(
    () => frames.length === 2 && frames[0].booted?.() && frames[1].booted?.(),
    null,
    { polling: 100 },
  )
  if (process.env.GRAPHICS_MOVIE) {
    assert(!swapped, 'Movie order must be original, then graphics lab')
    const { movie } = await import('./graphics-movie.mjs')
    return movie(page, cases, errors, join(results, label))
  }
  const output = { swapped, routes: {} }
  for (const [key, data] of Object.entries(cases)) {
    const result = await page.evaluate(async (input) => {
      const waiting = []
      let first = 0
      window.nextFrame = (slot, fn) => {
        waiting[slot] = fn
        if (!waiting[0] || !waiting[1]) return
        const a = waiting[first],
          b = waiting[1 - first]
        waiting.length = 0
        first = 1 - first
        requestAnimationFrame((t) => {
          a(t)
          requestAnimationFrame(b)
        })
      }
      return Promise.all(
        [0, 1].map((slot) => frames[slot].measure({ ...structuredClone(input), slot })),
      )
    }, data)
    assert.deepEqual(errors, [])
    if (swapped) result.reverse()
    const [before, after] = result
    for (const item of result) {
      assert.equal(item.driver, before.driver)
      assert(!isSoftwareRenderer(item.driver))
      assert.equal(item.width, page.viewportSize().width)
      assert.equal(item.height, page.viewportSize().height)
      assert.equal(item.gpu.length, 300)
    }
    const delta = after.gpu.map((v, i) => v - before.gpu[i])
    const median = (xs) => +xs.toSorted((a, b) => a - b)[149].toFixed(4)
    console.log(key, median(before.gpu), median(after.gpu), 'paired delta', median(delta))
    output.routes[key] = {
      driver: before.driver,
      before: before.gpu,
      after: after.gpu,
      beforeCPU: before.cpu,
      afterCPU: after.cpu,
    }
  }
  await mkdir(results, { recursive: true })
  await writeFile(join(results, label + '.json'), JSON.stringify(output) + '\n')
}
