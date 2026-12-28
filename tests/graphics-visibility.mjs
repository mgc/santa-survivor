// A slower reference submits all nearby scenery to both render lists,
// draws snow square by square and submits the original individual supplies.
// Everything else, including the LOD and shadow shaders, stays identical.
// Compare composited browser images before encoding the web gallery.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'
import sharp from 'sharp'

const game = process.argv[2] ?? 'dist-game'
const folder = process.env.EVIDENCE_DIR ?? '.work/visibility'
await mkdir(folder, { recursive: true })
const control = await mkdtemp(join(folder, 'unculled-'))
const methods = []
await build({
  build: { outDir: control },
  plugins: [
    {
      name: 'submit-hidden-scenery',
      enforce: 'pre',
      transform(source, id) {
        if (id.endsWith('/src/stock.ts')) {
          methods.push('stock')
          return 'export function batchStock(scene, stock) { scene.add(stock) }'
        }
        if (id.endsWith('/src/snow-grid.ts')) {
          return source
            .replace('!frustum.intersectsBox(bounds)', () => {
              methods.push('snow')
              return 'false'
            })
            .replace('if (run &&', () => {
              methods.push('runs')
              return 'if (false && run &&'
            })
        }
        if (!id.endsWith('/src/scenery-view.ts')) return
        return source.replace(
          /  (sees|casts)\(sphere: T\.Sphere\) \{[\s\S]*?\n  \}/g,
          (_, name) => {
            methods.push(name)
            return '  ' + name + '() { return true }'
          },
        )
      },
    },
  ],
})
assert.deepEqual(methods.sort(), ['casts', 'runs', 'sees', 'snow', 'stock'])

async function capture(path, label) {
  execFileSync('bash', ['scripts/browser.sh', 'forest', path, label], {
    stdio: 'inherit',
    env: { ...process.env, EVIDENCE_DIR: folder, GRAPHICS_CAPTURE: 'all', GRAPHICS_WALK: '1' },
  })
  return JSON.parse(await readFile(join(folder, label, 'draws.json')))
}
const off = await capture(control, 'off')
const on = await capture(game, 'on')
assert.equal(Object.keys(off).length, 34)
assert.deepEqual(Object.keys(off), Object.keys(on))

const header =
  'scene,callsOff,callsOn,trianglesOff,trianglesOn,pixels,changed,overOne,overEight,maximum'
const rows = [header]
for (const key of Object.keys(on)) {
  const a = off[key],
    b = on[key]
  assert.equal(a.driver, b.driver)
  for (const view of [a, b]) {
    assert.deepEqual([view.width, view.height], [1920, 1080])
    assert(view.triangles > 0)
  }
  assert(b.triangles <= a.triangles && b.calls <= a.calls)
  const raw = async (label) =>
    sharp(join(folder, label, key + '.png'))
      .removeAlpha()
      .raw()
      .toBuffer()
  const [x, y] = await Promise.all(['off', 'on'].map(raw))
  assert.equal(x.length, 1920 * 1080 * 3)
  assert.equal(x.length, y.length)
  let changed = 0,
    overOne = 0,
    overEight = 0,
    maximum = 0
  for (let i = 0; i < x.length; i += 3) {
    const delta = Math.max(
      Math.abs(x[i] - y[i]),
      Math.abs(x[i + 1] - y[i + 1]),
      Math.abs(x[i + 2] - y[i + 2]),
    )
    if (delta) changed++
    if (delta > 1) overOne++
    if (delta > 8) overEight++
    maximum = Math.max(maximum, delta)
  }
  rows.push(
    [
      key,
      a.calls,
      b.calls,
      a.triangles,
      b.triangles,
      x.length / 3,
      changed,
      overOne,
      overEight,
      maximum,
    ].join(','),
  )
}
await writeFile(join(folder, 'visibility.csv'), rows.join('\n') + '\n')
console.log(rows.join('\n'))
