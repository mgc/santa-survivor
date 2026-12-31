// Rebuild away from the served directory. The five original PCM recordings
// and the porch bell are supplied recordings with no generator in art/.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { join } from 'node:path'

const out = process.env.EVIDENCE_DIR || '.work/evidence/checks'
await mkdir('.work', { recursive: true })
const work = await mkdtemp('.work/art-check-')
const master = ['chime', 'clack', 'mill', 'slap', 'step'].map((k) => 'public/sound/' + k + '.wav')
master.push('public/sound/cabin-bell.mp3')
const files = async (root) => {
  const all = [
    'public/paint.webp',
    'public/relief.webp',
    'public/ripples.webp',
    'public/needles.webp',
    'public/bark.webp',
    'public/workshop.webp',
    'public/banks.webp',
  ]
  for (const dir of ['public/models', 'public/sound'])
    for (const name of await readdir(join(root, dir))) all.push(join(dir, name))
  return all.sort()
}
const digest = async (path) =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('hex')

try {
  for (const name of ['art', 'scripts', 'src', ...master])
    await cp(name, join(work, name), { recursive: true })
  const opts = { cwd: work, encoding: 'utf8' }
  execFileSync('bash', ['scripts/art.sh'], opts)
  execFileSync('python3', ['art/foley.py'], opts)
  const models = execFileSync('node', ['art/validate.mjs'], opts)
  const originals = await files('.')
  assert.deepEqual(await files(work), originals)
  const hashes = [],
    verified = []
  for (const name of originals) {
    const hash = await digest(name)
    assert.equal(await digest(join(work, name)), hash, name)
    hashes.push(hash + '  ' + name)
    verified.push(name + ': OK' + (master.includes(name) ? ' (supplied recording)' : ''))
  }
  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'assets.sha256'), hashes.join('\n') + '\n')
  await writeFile(join(out, 'reproducibility.txt'), verified.join('\n') + '\n')
  await writeFile(join(out, 'models.txt'), models)
  console.log(
    verified.length - master.length,
    'rebuilt assets and',
    master.length,
    'supplied recordings match',
  )
} finally {
  await rm(work, { recursive: true, force: true })
}
