// Exercise the archive as a plain file host, with no SPA fallback or game server.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'node:http'
import { unzipSync } from 'fflate'
import { chromium, devices } from 'playwright'
import sharp from 'sharp'
import { relay } from '../scripts/relay.ts'

const files = unzipSync(await readFile('santa-survivor.zip'))
assert.ok(files['index.html'])
assert((await readFile('LICENSE')).equals(files['LICENSE.txt']))
for (const [name, bytes] of Object.entries(files)) {
  assert.ok((await readFile('dist/' + name)).equals(bytes), name)
  if (name.startsWith('models/')) {
    assert(name.endsWith('.glb.gz'), name)
    const source = await readFile('public/' + name.slice(0, -3))
    assert(gunzipSync(bytes).equals(source), name)
  }
}
const manifest = JSON.parse(new TextDecoder().decode(files['manifest.webmanifest']))
assert.equal(manifest.display, 'fullscreen')
assert(manifest.icons.some((icon) => icon.purpose === 'maskable'))
for (const size of ['192x192', '512x512'])
  assert(manifest.icons.some((icon) => icon.sizes === size && (icon.purpose ?? 'any') === 'any'))
for (const { src, sizes } of [
  ...manifest.icons,
  { src: 'smirk-16.png', sizes: '16x16' },
  { src: 'smirk-32.png', sizes: '32x32' },
  { src: 'apple-touch-icon.png', sizes: '180x180' },
]) {
  const { width, height, format } = await sharp(files[src]).metadata()
  assert.equal(format, 'png')
  assert.equal(width + 'x' + height, sizes)
}

const prefix = '/games/santa/'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const name = path.slice(path.startsWith(prefix) ? prefix.length : 1) || 'index.html'
  if (!Object.hasOwn(files, name)) return res.writeHead(404).end()
  // One host treats .gz as a static file. The other decodes at the HTTP
  // layer, so the model loader must accept a plain GLB payload as well.
  if (path.startsWith(prefix) && name.endsWith('.glb.gz')) res.setHeader('Content-Encoding', 'gzip')
  res.setHeader('Content-Type', types[extname(name)] ?? 'application/octet-stream')
  res.end(files[name])
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
// Saved invites are available during lookup, before the worker joins.
const joinedInvite = '#lobby:not([aria-busy]) ~ #room #invite'
const sync = await relay(0)
const gpu = process.env.GALLIUM_DRIVER === 'd3d12'
// A fresh normal profile can check real install eligibility. Incognito cannot.
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  viewport: { width: 800, height: 600 },
  headless: !gpu,
  args: gpu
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
  for (const [device, path] of [
    ['iPhone SE', '/'],
    ['iPhone 13', '/'],
    ['iPhone 13 landscape', '/'],
    ['Pixel 7', '/#invite'],
    ['iPad Pro 11', prefix + '?practice#invite'],
  ]) {
    const page = await context.browser().newPage(devices[device])
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    // Even the first tap should work without waiting for the game entry module.
    const pending = Promise.withResolvers()
    await page.route('**/assets/index-*.js', async (route) => {
      await pending.promise
      await route.continue()
    })
    const poster = page.waitForResponse('**/face-santa.jpg')
    await page.goto(origin + path, { waitUntil: 'commit' })
    const preview = page.getByRole('button', { name: 'Play trailer' })
    await preview.waitFor()
    assert.equal(await page.title(), 'Santa Survivor')
    assert.equal(await page.locator('link[rel=icon]').count(), 2)
    const meta = (key) => page.locator('meta[property="og:' + key + '"]').getAttribute('content')
    assert.equal(await meta('title'), manifest.name)
    assert.equal(await meta('description'), manifest.description)
    const image = new URL(await meta('image'))
    assert.equal(image.href, 'https://santa.horse/face-santa.jpg')
    const art = await sharp(files[image.pathname.slice(1)]).metadata()
    assert.equal('image/' + art.format, await meta('image:type'))
    assert.equal(String(art.width), await meta('image:width'))
    assert.equal(String(art.height), await meta('image:height'))
    assert.equal(await meta('type'), 'video.other')
    const video = new URL(await meta('video'))
    assert.equal(video.href, 'https://santa.horse/santa-survivor-trailer.mp4')
    assert.equal(await meta('video:secure_url'), video.href)
    assert.equal(await meta('video:type'), 'video/mp4')
    const discord = await page
      .locator('head script[id="discord:component-embed"][type="application/json"]')
      .textContent()
    assert.ok(Buffer.byteLength(discord) <= 3000, 'Discord component embed exceeds 3,000 bytes')
    const { component } = JSON.parse(discord)
    assert.equal(component.type, 17)
    const [text, gallery, actions] = component.components
    const site = await meta('url')
    assert.equal(site, 'https://santa.horse/')
    assert.equal(text.type, 10)
    assert.equal(text.content, `## [${manifest.name}](${site})\n${manifest.description}`)
    assert.equal(gallery.type, 12)
    assert.equal(gallery.items[0].media.url, video.href)
    assert.equal(actions.type, 1)
    assert.deepEqual(actions.components, [{ type: 2, style: 5, label: 'Play Now', url: site }])
    const player = page.locator('video')
    const base = new URL('.', origin + path)
    const localVideo = new URL(video.pathname.slice(1), base).href
    assert.equal((await poster).url(), new URL(image.pathname.slice(1), base).href)
    assert.equal(await player.evaluate((el) => el.src), localVideo)
    assert.equal(await player.getAttribute('preload'), 'none')
    assert.ok(await player.evaluate((el) => el.playsInline && el.paused && !el.autoplay))
    assert.ok(!requests.includes(localVideo))
    assert.equal(
      await page.getByRole('link', { name: 'Extended gameplay on YouTube' }).getAttribute('href'),
      'https://youtu.be/xkUV7s7YH2k',
    )
    const copy = page.getByText(
      'Work together to make the toys on the list. Miss one and you’ll face Santa.',
      { exact: true },
    )
    const before = await copy.boundingBox()
    assert.ok(before && before.height > 0)
    const lineHeight = await copy.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
    const maxLines = page.viewportSize().width < 480 ? 3 : 2
    assert.ok(Math.round(before.height / lineHeight) <= maxLines, device)
    const tapEarly = device === 'iPhone 13' || device === 'Pixel 7'
    if (!tapEarly) {
      pending.resolve()
      await page.waitForLoadState('load')
      assert.ok(!requests.includes(localVideo))
    }
    if (device === 'Pixel 7') {
      await page.route(localVideo, (route) => route.abort(), { times: 1 })
      await preview.tap()
      await page.getByRole('button', { name: 'Retry trailer' }).waitFor()
    }
    await page.locator('.trailer button').tap()
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
    pending.resolve()
    await page.waitForLoadState('load')
    assert.ok(requests.includes(localVideo))
    assert.ok(await player.evaluate((el) => !el.controls && !el.paused && !el.muted))
    assert.equal(await player.evaluate((el) => String(el.videoWidth)), await meta('video:width'))
    assert.equal(await player.evaluate((el) => String(el.videoHeight)), await meta('video:height'))
    assert.equal(await player.evaluate((el) => el.textTracks.length), 0)
    assert.ok(requests.every((url) => url.startsWith(origin + '/')))
    const reveal = page.getByRole('button', { name: 'Show video controls' })
    assert.ok(await reveal.isVisible())
    assert.equal(await reveal.locator('svg').count(), 0)
    if (device === 'iPhone SE') {
      await player.evaluate((el) => el.pause())
    } else if (device === 'iPad Pro 11') {
      // This plain file server doesn't support seeking with Range requests.
      await player.evaluate((el) => {
        el.playbackRate = 8
      })
      await page.waitForFunction(() => document.querySelector('video').ended)
    } else {
      await reveal.tap()
      assert.ok(await player.evaluate((el) => !el.paused))
    }
    await reveal.waitFor({ state: 'detached' })
    assert.ok(await player.evaluate((el) => el.controls))
    assert.deepEqual(await copy.boundingBox(), before)
    const bounds = await player.boundingBox()
    assert.ok(bounds.y + bounds.height <= page.viewportSize().height, device)
    assert.equal(page.url(), origin + path)
    assert.equal(await page.locator('#yard, #loading').count(), 0)
    assert.equal(
      await page.getByRole('link', { name: /GitHub/ }).getAttribute('href'),
      'https://github.com/mgc/santa-survivor',
    )
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(
      requests.filter((url) =>
        /\/(main-|worker-|three-|math-|models\/|sound\/|shift-ribbon\.webp|sw\.js)|\.css$/.test(url),
      ),
      [],
    )
    await page.close()
    console.log('Verified trailer without game downloads on ' + device)
  }
  for (const path of ['/', prefix + '?practice']) {
    const page = await context.newPage()
    // Exercise the fallback decoder in addition to the regular browser suites.
    if (path === '/')
      await page.addInitScript(() => {
        delete window.DecompressionStream
      })
    page.setDefaultTimeout(90000)
    const errors = []
    const paths = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(msg.text().slice(0, 300))
    })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (/youtube|ytimg|\.mp4$|face-santa\.jpg/.test(request.url()))
        errors.push('Unexpected trailer on desktop')
    })
    page.on('response', (response) => {
      const url = new URL(response.url())
      if (url.origin !== origin) return
      if (!response.ok() || !url.pathname.startsWith(path.split('?')[0])) {
        errors.push(response.status() + ' ' + url.pathname)
      }
      paths.push(url.pathname)
    })
    // Keep public rooms untouched. Only the worker's relay address changes.
    await page.addInitScript((url) => {
      const stages = (window.workerStages = [])
      const progress = () => document.querySelector('#load-progress').value
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args)
          const models = performance
            .getEntriesByType('resource')
            .filter((r) => new URL(r.name).pathname.endsWith('.glb.gz'))
          stages.push(['start', progress(), models.length])
          this.addEventListener('message', ({ data }) => {
            if (data.type === 'ready') stages.push(['ready', progress()])
          })
        }
        postMessage(message, ...args) {
          if (message?.url && 'practice' in message) {
            const initial = performance
              .getEntriesByType('resource')
              .map((r) => new URL(r.name).pathname.split('/').pop())
              .filter((name) => name.endsWith('.glb.gz'))
            stages.push(['join', progress(), initial])
            message = { ...message, url }
          }
          super.postMessage(message, ...args)
        }
      }
      navigator.clipboard.writeText = async (text) => {
        window.copied = text
      }
    }, sync.url)
    // Delay only a fresh host. On retry the invite needs its worker to
    // fetch the saved seed before the scene can be built.
    if (path !== '/') {
      await page.route(
        '**/assets/worker-*.js',
        async (route) => {
          await page.waitForFunction(() => document.querySelector('#load-progress').value >= 92)
          await route.continue()
        },
        { times: 1 },
      )
    }
    await page.goto(origin + path)
    await page.locator(joinedInvite).waitFor()
    const stages = await page.evaluate(() => window.workerStages)
    assert.deepEqual(
      stages.map(([stage]) => stage),
      ['start', 'ready', 'join'],
    )
    assert.equal(paths.filter((p) => /\/worker-.*\.js$/.test(p)).length, 1)
    const initial = stages[2][2]
    assert.deepEqual(
      initial.sort(),
      ['beasts', 'cast', 'grove', 'horse', 'kit', 'landmarks', 'mill', 'outpost', 'snacks'].map(
        (name) => name + '.glb.gz',
      ),
    )
    assert.equal(stages[0][2], 0, 'worker starts in parallel with the model downloads')
    assert.ok(stages[0][1] < 61, 'worker starts before the scene is built')
    assert.ok(stages[2][1] >= 92, 'room opens after the scene is prepared')
    assert.ok(page.url().startsWith(origin + path + '#') && new URL(page.url()).hash.length > 1)
    assert.equal(
      await page.locator('#error a').evaluate((link) => link.href),
      new URL('index.html?new', origin + path).href,
    )
    await page.locator('#invite').click()
    await page.waitForFunction(() => window.copied === location.href)
    await page.keyboard.press('Enter')
    // Audio loads on the first rendered snapshot, after navigation has settled.
    if (!paths.some((p) => p.includes('/sound/'))) await page.waitForResponse('**/sound/*')
    await page.waitForLoadState('networkidle')
    assert.deepEqual(errors, [])
    for (const pattern of [
      /\/worker-.*\.js$/,
      /\.wasm$/,
      /\/models\/.*\.glb\.gz$/,
      ...['paint', 'ripples', 'banks', 'workshop', 'needles', 'relief', 'bark'].map(
        (name) => new RegExp('/' + name + '\\.webp$'),
      ),
      /\/sound\//,
    ]) {
      assert.ok(
        paths.some((p) => pattern.test(p)),
        'Missing ' + pattern + ' on ' + path,
      )
    }
    // Launch from the deployment directory, never a saved room or practice session.
    const base = origin + path.split('?')[0]
    await page.waitForFunction(
      async (scope) => (await navigator.serviceWorker.getRegistration())?.scope === scope,
      base,
    )
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), base)
    const cdp = await context.newCDPSession(page)
    const app = await cdp.send('Page.getAppManifest')
    assert.deepEqual(app.errors, [])
    assert.equal(app.url, base + 'manifest.webmanifest')
    assert.equal(app.manifest.id, base)
    assert.equal(app.manifest.scope, base)
    assert.equal(app.manifest.startUrl, base)
    assert.equal(app.manifest.shortcuts[0].url, base + '?practice')
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [])
    if (path === '/') {
      await page.click('#info')
      await page.getByRole('button', { name: 'Install Santa Survivor' }).waitFor()
      await page.keyboard.press('Escape')
    }
    const invite = page.url()
    await context.setOffline(true)
    const offline = await page.reload()
    assert(offline.fromServiceWorker())
    await page.getByText(/You're offline/).waitFor()
    await context.setOffline(false)
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.locator(joinedInvite).waitFor()
    const lookup = await page.evaluate(() =>
      window.workerStages.find(([stage]) => stage === 'join'),
    )
    assert.ok(lookup[1] < 92, 'reopening an invite looks up its seed before building the scene')
    assert.equal(page.url(), invite)
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Verified assets, invite, installability and offline retry at ' + path)
  }
  // A worker can already be running when local seat setup fails. An early
  // module failure on retry must also leave the prepared yard reusable.
  const page = await context.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((url) => {
    const stages = (window.workerStages = [])
    const uuid = crypto.randomUUID.bind(crypto)
    window.Worker = class extends Worker {
      constructor(...args) {
        if (stages.length === 2) {
          stages.push('failed')
          throw Error('Simulated worker constructor failure')
        }
        super(...args)
        stages.push('start')
        if (stages.length === 1) {
          crypto.randomUUID = () => {
            crypto.randomUUID = uuid
            throw Error('Simulated seat failure')
          }
        }
      }
      terminate() {
        stages.push('stop')
        super.terminate()
      }
      postMessage(message, ...args) {
        if (message?.url) {
          stages.push('join')
          message = { ...message, url }
        }
        super.postMessage(message, ...args)
      }
    }
  }, sync.url)
  await page.goto(origin)
  await page.locator('#retry').click()
  await page.locator('#retry').click()
  await page.locator(joinedInvite).waitFor()
  assert.deepEqual(await page.evaluate(() => window.workerStages), [
    'start',
    'stop',
    'failed',
    'start',
    'join',
  ])
  assert.deepEqual(errors, [])
  await page.close()
  console.log('Recovered from seat and worker startup failures without duplicate joins')
} finally {
  await context.close()
  await sync.close()
  server.close()
}
