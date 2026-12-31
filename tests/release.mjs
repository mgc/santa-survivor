// Verify that the process serving this port is serving these exact assets.
// Use a separate source tree and the frozen, local pnpm cache for the rebuild.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { get } from 'node:http'
import { join, relative } from 'node:path'
import { buffer } from 'node:stream/consumers'
const url = 'http://127.0.0.1:' + (process.env.PORT || 4210) + '/'

async function files(folder) {
  return (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((f) => f.isFile())
    .map((f) => relative(folder, join(f.parentPath, f.name)).replaceAll('\\', '/'))
    .sort()
}

const built = 'dist-game'
const paths = await files(built)
assert(paths.includes('index.html'), 'Run pnpm build first')
const check = paths.includes('check/index.html')
const destination = process.env.EVIDENCE_DIR || '.work/evidence/checks'
await mkdir('.work', { recursive: true })
const folder = await mkdtemp('.work/verify-build-')
const run = (...args) => execFileSync('pnpm', args, { cwd: folder, stdio: 'inherit' })
try {
  for (const name of [
    'index.html',
    'LICENSE',
    'art/sun.json',
    'public',
    'src',
    'worker',
    'migrations',
    'tests',
    'scripts',
    'tsconfig.json',
    'vite.config.ts',
    'pnpm-lock.yaml',
    'package.json',
  ])
    await cp(name, join(folder, name), { recursive: true })
  run('install', '--offline', '--frozen-lockfile')
  run('build')
  if (check) run('build:check')
  const independent = join(folder, built)
  assert.deepEqual(await files(independent), paths)
  const manifest = []
  for (const path of paths) {
    const local = await readFile(join(built, path))
    assert(local.equals(await readFile(join(independent, path))), 'New build differs at ' + path)
    // Vite serves .glb.gz with Content-Encoding. Compare the exact bytes
    // on the wire before fetch's transparent decompression.
    const response = await new Promise((resolve, reject) => {
      const options = { signal: AbortSignal.timeout(15000) }
      get(url + path.replace(/index\.html$/, ''), options, resolve).on('error', reject)
    })
    assert.equal(response.statusCode, 200, path)
    assert(local.equals(await buffer(response)), 'Served file differs at ' + path)
    manifest.push({
      path,
      bytes: local.length,
      sha256: createHash('sha256').update(local).digest('hex'),
    })
  }
  const result = {
    url,
    check,
    node: process.version,
    pnpm: execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim(),
    files: paths.length,
    bytes: manifest.reduce((n, f) => n + f.bytes, 0),
    manifest,
  }
  await mkdir(destination, { recursive: true })
  await writeFile(join(destination, 'release.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(paths.length + ' files match on disk, in the separate build and over HTTP at ' + url)
} finally {
  await rm(folder, { recursive: true, force: true })
}
