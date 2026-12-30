import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { deserialize } from 'node:v8'
import { readMotion } from '../../src/coop/pose-wire.ts'
import { stats } from './stats.mjs'
import { fileURLToPath } from 'node:url'
import { codec as uri } from './wire.mjs'
import assert from 'node:assert/strict'
const { encodeEphemeral } = await import(uri)
const dir = process.argv[2] || '.work/evidence/playthrough'
const outDir = '.work/cost-build'
const rounds = Number(process.env.ROUNDS || 16)
assert(Number.isInteger(rounds) && rounds > 0)
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  resolve: { alias: { 'motion-codec': fileURLToPath(uri) } },
  build: {
    outDir,
    lib: {
      entry: 'tests/playthrough/replay-worker.mjs',
      formats: ['es'],
      fileName: () => 'cost-worker.js',
    },
  },
})
await writeFile(outDir + '/index.html', '<!DOCTYPE html>')
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: {
    host: '127.0.0.1',
    port: 0,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
})
const browser = await chromium.launch({ args: ['--disable-gpu'] })
const saved = {}
try {
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0])
  const names = process.argv.length > 3 ? process.argv.slice(3) : ['yard', 'battle', 'tow', 'fen10']
  for (const segment of names) {
    assert(/^[a-z0-9]+$/.test(segment))
    const input = deserialize(await readFile(dir + '/' + segment + '.packets'))
    assert(input.length > 0)
    const records = []
    for (const [origin, m] of input) {
      const encoded = encodeEphemeral({ origin, message: readMotion(m) })
      const len = Buffer.alloc(4)
      len.writeUInt32LE(encoded.length)
      records.push(len, Buffer.from(encoded))
    }
    await writeFile(outDir + '/' + segment + '.data', Buffer.concat(records))
    const result = await page.evaluate(
      ({ segment, rounds }) =>
        new Promise((resolve, reject) => {
          const w = new Worker('/cost-worker.js', { type: 'module' })
          w.onerror = (e) => reject(Error(e.message + ':' + e.lineno))
          w.onmessage = ({ data }) => {
            w.terminate()
            resolve(data)
          }
          w.postMessage({ segment, rounds })
        }),
      { segment, rounds },
    )
    console.log(segment, input.length, 'reps', result.reps, 'rounds', rounds)
    const rows = {}
    for (const key of ['send', 'read', 'receive']) {
      const values = (i) =>
        result.tests.filter((t) => t.label === key && t.group === i).map((t) => t.us)
      const named = values(0),
        newer = values(1),
        delta = newer.map((v, i) => v - named[i])
      rows[key] = { named: stats(named), compact: stats(newer), diff: stats(delta) }
      console.log(
        key,
        stats(named).p50,
        stats(newer).p50,
        'median paired diff',
        stats(delta).p50,
        'faster',
        delta.filter((v) => v < 0).length,
      )
    }
    saved[segment] = { ...result, rows }
    await writeFile(dir + '/costs.json', JSON.stringify(saved, null, 2) + '\n')
  }
} finally {
  await browser.close()
  await server.close()
}
