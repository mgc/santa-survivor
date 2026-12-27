// This toolbar and solo worker exist only in the local preview build.
import { copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const outDir = '.work/sled-preview'
const buildOnly = process.argv.includes('--build-only')
const toolbar = `
<style>
  #order, #clock, #invite, #guide, #lesson, #context { display: none !important }
  #course {
    position: absolute; top: 1.15rem; left: 1.15rem; padding: .6em .85em;
    color: var(--ivory); pointer-events: auto; text-align: left; display: block;
  }
  #course strong { font-size: 1rem; color: var(--gold) }
  #course nav { display: flex; gap: .42em; font: 600 .8rem/1.35 var(--sans); margin-top: .52em }
  #course a { color: inherit; padding: .34em .67em; border-radius: .36em; text-decoration: none; background: #c7e6ef19 }
  #course a[aria-current], #course a:hover { color: #102831; text-shadow: none; background: var(--gold) }
  #course small { display: block; margin-top: .56em; font: 500 .72rem/1.5 var(--sans); white-space: pre-line }
  #course .video { float: right; font: 600 .72rem/1.5 var(--sans); padding: .12em .58em }
</style>
<section id="course" class="plaque">
  <a class="video" href="/steering.mp4" target="_blank" rel="noopener">Demo ↗</a>
  <strong></strong>
  <nav><a>Push</a><a>Ride</a><a></a></nav>
  <small></small>
</section>
<script type="module">
  import { keyName } from '/src/client/keys.ts'

  const riding = location.hash.startsWith('#ride')
  const yard = location.hash.endsWith('-yard')
  const course = document.querySelector('#course')
  course.querySelector('strong').textContent = yard ? 'Workshop yard' : 'Timber Run'
  const [push, ride, swap] = course.querySelectorAll('nav a')
  push.href = yard ? '#push-yard' : '#push'
  ride.href = yard ? '#ride-yard' : '#ride'
  const current = riding ? ride : push
  current.setAttribute('aria-current', 'page')
  swap.href = (riding ? '#ride' : '#push') + (yard ? '' : '-yard')
  swap.textContent = yard ? 'Loaded trail' : 'Empty sled'
  const go = keyName('W')
  course.querySelector('small').textContent = [
    go + ' to start · Mouse to steer · ' + keyName('S') + ' to brake',
    yard ? 'Try pushing and riding on level snow.' : 'Release ' + go + ' on the slope to glide.',
    'Click to capture · Esc to release · ' + keyName('R') + ' to reset',
  ].join('\\n')
  document.querySelector('#play').append(course)
</script>`

await build({
  build: { outDir, emptyOutDir: !buildOnly },
  resolve: { alias: { './peer.ts': resolve('tests/sled-preview.ts') } },
  plugins: [
    {
      name: 'sled-only',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace(/<link rel="preload"[^>]+shift-ribbon.webp[^>]+>/, '')
            .replace('</body>', toolbar + '</body>'),
      },
    },
  ],
  logLevel: 'warn',
})
await copyFile('evidence/sled/steering.mp4', outDir + '/steering.mp4')
if (!buildOnly) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4264), strictPort: true },
  })
  site.printUrls()
}
