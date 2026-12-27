import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { writeFile, mkdir } from 'node:fs/promises'
import { launch, output, encode } from './browser.mjs'
const browser = await launch()
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  optimizeDeps: { include: ['three'] },
  plugins: [
    {
      name: 'silent-study',
      configureServer(vite) {
        vite.middlewares.use('/yard', (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><link rel="icon" href="data:,"><body style="margin:0;overflow:hidden"><script type="module" src="/characters/yard.js"></script>',
          )
        })
      },
      transform(code, id) {
        if (id.endsWith('/src/audio.ts'))
          return 'export function audio(){return {play(){},music(){},fuse(){},ambience(){},reset(){}}}'
      },
    },
  ],
})
const counts = {}
try {
  await server.listen()
  await mkdir(output, { recursive: true })
  const url = server.resolvedUrls.local[0]
  const live = process.argv.includes('--events')
  if (process.argv.includes('--film') || live) {
    const name = live ? 'events' : 'alibi'
    const frames = '.work/characters/' + name
    await mkdir(frames, { recursive: true })
    const page = await browser.open(
      1600,
      900,
      url + (live ? 'yard?light&events' : 'yard?study&alibi'),
    )
    await page.waitForFunction(() => !!window.frame, null, { timeout: 60000 })
    const picked = live
      ? [3, 22, 35, 48, 82, 99, 111, 140, 165, 198, 206, 240, 287, 304, 338, 360, 388]
      : [0, 29, 55, 65, 78, 96, 121, 138, 147, 158, 167, 173, 183]
    const preview = process.argv.includes('--proof')
    const n = live ? 394 : 201
    const cues = new Set()
    for (let i = 0; i < n; i++) {
      const current = await page.evaluate((t) => window.frame(t), live ? i : i / 30)
      if (live) cues.add(current)
      if (!preview || picked.includes(i))
        await page.screenshot({
          path: frames + '/' + String(i).padStart(3, '0') + '.jpg',
          quality: 97,
        })
    }
    if (live) {
      console.log('Game reactions', [...cues])
      assert.deepEqual(cues, new Set(['Smirk', 'Wink', 'Alarm', 'Worry', 'Focus', 'Doubt', 'Grin']))
    }
    if (!preview) encode(name, frames + '/%03d.jpg', n, live ? 20 : 19)
  } else {
    for (const mode of ['lab', 'study', 'light']) {
      const page = await browser.open(1920, 1080, url + 'yard?' + mode)
      await page.waitForFunction(() => !!window.frame, null, { timeout: 60000 })
      for (const view of ['chase', 'row', 'dusk', 'close']) {
        if (mode === 'light' && view !== 'chase' && view !== 'row') continue
        const stats = await page.evaluate((v) => window.frame(v, 0.1), view)
        counts[view] ??= {}
        counts[view][mode] = stats
        await page
          .locator('canvas')
          .first()
          .screenshot({ path: output + '/' + view + '-' + mode + '.jpg', quality: 95 })
        console.log(view, mode, stats)
      }
      await page.close()
    }
    await writeFile(output + '/yard.json', JSON.stringify(counts, null, 2) + '\n')
  }
} finally {
  await server.close()
  await browser.close()
}
