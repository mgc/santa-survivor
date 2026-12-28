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
        return source
          .replace(
            /export function fixedInstances\(mesh: T\.InstancedMesh\) \{[\s\S]*?\n\}/,
            () => {
              methods.push('instances')
              // Pack every slot on each pass, without cached order or buffer sizes.
              return `export function fixedInstances(mesh) {
              let count = 0
              return {
                add(matrix, tint) {
                  mesh.setMatrixAt(count, matrix)
                  if (tint) mesh.setColorAt(count, tint)
                  count++
                },
                finish() {
                  mesh.visible = count > 0
                  mesh.count = count
                  mesh.instanceMatrix.needsUpdate = true
                  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
                  count = 0
                }
              }
            }`
            },
          )
          .replace(/  (sees|casts)\(sphere: T\.Sphere\) \{[\s\S]*?\n  \}/g, (_, name) => {
            methods.push(name)
            return '  ' + name + '() { return true }'
          })
      },
    },
  ],
})
assert.deepEqual(methods.sort(), ['casts', 'instances', 'runs', 'sees', 'snow', 'stock'])

async function capture(path, label) {
  execFileSync('bash', ['scripts/browser.sh', 'forest', path, label], {
    stdio: 'inherit',
    env: { ...process.env, EVIDENCE_DIR: folder, GRAPHICS_CAPTURE: 'all', GRAPHICS_WALK: '1' },
  })
  return JSON.parse(await readFile(join(folder, label, 'draws.json')))
}
const off = await capture(control, 'off')
const on = await capture(game, 'on')
// 14 gallery cameras, 20 route stops, 8 attack frames, 4 close views
// and 6 stages of felling each of 3 tree species.
assert.equal(Object.keys(off).length, 64)
assert.deepEqual(Object.keys(off), Object.keys(on))

// Changing submission order can change individual coverage samples along
// edges. A missing branch or a clipped shadow leaves a connected patch.
function largestPatch(pixels, width) {
  let largest = 0
  for (const first of pixels) {
    pixels.delete(first)
    const queue = [first]
    for (let i = 0; i < queue.length; i++) {
      const index = queue[i]
      const column = index % width
      for (let dx = -1; dx <= 1; dx++) {
        if (column + dx < 0 || column + dx >= width) continue
        for (let dy = -1; dy <= 1; dy++) {
          const next = index + dx + dy * width
          if (pixels.delete(next)) queue.push(next)
        }
      }
    }
    largest = Math.max(largest, queue.length)
  }
  return largest
}

const header =
  'scene,callsOff,callsOn,trianglesOff,trianglesOn,pixels,changed,overOne,overEight,maximum,largestPatch'
const rows = [header]
for (const key of Object.keys(on)) {
  const a = off[key],
    b = on[key]
  assert.equal(a.driver, b.driver)
  for (const view of [a, b]) {
    assert.deepEqual([view.width, view.height], [1920, 1080])
    assert.equal(view.postLoadLinks, 0, 'Shader linked after loading in ' + key)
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
  const pixels = new Set()
  let changed = 0,
    overOne = 0,
    maximum = 0
  for (let i = 0; i < x.length; i += 3) {
    const delta = Math.max(
      Math.abs(x[i] - y[i]),
      Math.abs(x[i + 1] - y[i + 1]),
      Math.abs(x[i + 2] - y[i + 2]),
    )
    if (delta) changed++
    if (delta > 1) overOne++
    if (delta > 8) pixels.add(i / 3)
    maximum = Math.max(maximum, delta)
  }
  const overEight = pixels.size
  const patch = largestPatch(pixels, a.width)
  assert(
    overEight < a.width * a.height * 0.0005,
    key + ' changed ' + overEight + ' pixels by >8',
  )
  assert(patch <= 64, key + ' changed a connected region of ' + patch + ' pixels by >8')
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
      patch,
    ].join(','),
  )
}
await writeFile(join(folder, 'visibility.csv'), rows.join('\n') + '\n')
console.log(rows.join('\n'))
