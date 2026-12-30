// Optional offline quality study. Requires KTX-Software's toktx and ktx.
// Compare the actual data channels at base level. Drivers can add their
// own quantization when transcoding to hardware block formats.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const root = process.env.EVIDENCE_DIR ?? '.work/codec'
await mkdir(root, { recursive: true })
const rows = ['texture,format,bytes,rmseR,rmseG,rmseB,rmse,absoluteP95,max']
const options = {
  etc1s: ['--encode', 'etc1s', '--qlevel', '255', '--clevel', '3'],
  uastc: ['--encode', 'uastc', '--uastc_quality', '3', '--zcmp', '18'],
}
const rgba = (buffer) => sharp(buffer).toColourspace('srgb').ensureAlpha().raw().toBuffer()
for (const key of [
  'paint',
  'relief',
  'ripples',
  'needles',
  'bark',
  'workshop',
  'banks',
  'horizon',
]) {
  const webp = await readFile('public/' + key + '.webp')
  const source = join(root, key + '.png')
  const channels = key === 'horizon' ? 1 : 3
  const png = await sharp(webp)
    .toColourspace(channels === 1 ? 'b-w' : 'srgb')
    .png()
    .toBuffer()
  await writeFile(source, png)
  const original = await rgba(png)
  function compare(format, bytes, image) {
    assert.equal(image.length, original.length)
    let maximum = 0
    const hist = new Uint32Array(256)
    const sum = Array(channels).fill(0)
    for (let p = 0; p < original.length; p += 4) {
      for (let c = 0; c < channels; c++) {
        const e = Math.abs(image[p + c] - original[p + c])
        hist[e]++
        sum[c] += e * e
        maximum = Math.max(e, maximum)
      }
    }
    const n = original.length / 4
    const perChannel = sum.map((s) => Math.sqrt(s / n).toFixed(3))
    const rmse = Math.sqrt(sum.reduce((a, b) => a + b) / (n * channels)).toFixed(3)
    let p95 = 0,
      total = hist[0]
    while (total < 0.95 * n * channels) total += hist[++p95]
    rows.push(
      [
        key,
        format,
        bytes,
        perChannel[0],
        perChannel[1],
        perChannel[2],
        rmse,
        p95,
        maximum,
      ].join(','),
    )
  }
  compare('png', png.length, original)
  const decoded = await rgba(webp)
  assert(original.equals(decoded))
  compare('webp-lossless', webp.length, decoded)
  // The CPU reads the exact horizon byte at every snow vertex.
  if (key === 'horizon') continue
  for (const [format, args] of Object.entries(options)) {
    const file = join(root, key + '-' + format)
    const mipmaps = key === 'workshop' ? [] : ['--genmipmap']
    execFileSync('toktx', [
      '--t2',
      '--assign_oetf',
      'linear',
      ...mipmaps,
      '--threads',
      '1',
      ...args,
      file + '.ktx2',
      source,
    ])
    execFileSync('ktx', [
      'extract',
      '--transcode',
      'rgba8',
      '--raw',
      file + '.ktx2',
      file + '.bin',
    ])
    compare(format, (await readFile(file + '.ktx2')).length, await readFile(file + '.bin'))
  }
}
console.log(rows.join('\n'))
await writeFile(join(root, 'compression.csv'), rows.join('\n') + '\n')
