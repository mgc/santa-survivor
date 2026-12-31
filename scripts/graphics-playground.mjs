// Package two actual renderers into one self-contained HTML file for local use.
// No URLs to a dev server, worker, CDN, or relay. The game build stays untouched.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { build } from 'vite'
import { setupDuel } from '../lab/encounter.js'
import { Shift } from '../src/game/shift.ts'
import { studies } from '../tests/graphics-lab.mjs'

// Parent of the first lighting change in the rewritten history. A local
// revision argument also lets a new lab compare with its own starting point.
const revision = process.argv[2] ?? 'd4b3ecb047121130db22f9a251ea3133598a35a0'
const reference = execFileSync(
  'git',
  ['rev-parse', '--verify', '--end-of-options', revision + '^{commit}'],
  { encoding: 'utf8' },
).trim()
const maps = ['banks', 'bark', 'needles', 'paint', 'relief', 'ripples', 'workshop']
const textures = maps.map((map) => map + '.webp')
const assets = execFileSync('git', ['ls-tree', '--name-only', reference, 'public/'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(
    (path) =>
      path === 'public/paint.png' ||
      path === 'public/horizon.webp' ||
      textures.includes(path.slice(7)),
  )
const source = unzipSync(
  execFileSync(
    'git',
    ['archive', '--format=zip', reference, 'src', 'art/sun.json', 'public/models', ...assets],
    { maxBuffer: 64 * 1024 * 1024 },
  ),
)

// Use the same poses and lighting presets as the captured comparison.
const setups = studies((_, yaw, sled, round) => {
  assert(!sled)
  const game = new Shift(8127, 0)
  const now = 1734999236000
  for (const id of ['me', 'friend']) game.join(id, now)
  for (const id of ['me', 'friend']) game.press(id, { round: 0, key: 'ready', seq: 1, yaw }, now)
  const s = game.s
  Object.assign(s, { round, started: now - 60000 })
  Object.assign(s.players.me, { yaw, aim: yaw, face: yaw })
  return { s }
}, true)
// Start just outside the former branch transition. A straight walk
// takes both nearby spruces past the camera on the right of the pool.
setups.spruce = structuredClone(setups.forest)
const walk = setups.spruce.s
walk.round = 215
Object.assign(walk.players.me, { x: 63.76, z: -31.28 })
delete walk.players.friend

// See the snow and the whole string of lit bulbs at the workshop.
setups.christmas = structuredClone(setups.star)
setups.christmas.s.round = 216
Object.assign(setups.christmas.s.players.me, { x: 18, z: 4.45 })

// A solo practice approach with the original siege AI and attack clocks.
setups.santa = structuredClone(setups.watch)
setupDuel(setups.santa.s)

const resources = {},
  aliases = {}
async function loadAssets() {
  for (const [path, bytes] of Object.entries(source)) {
    if (!path.startsWith('public/') || path.endsWith('/')) continue
    const name = path.slice('public/'.length)
    resources['original/' + name] = Buffer.from(bytes).toString('base64')
  }
  // Enumerate each side independently. The current scene also loads
  // newer packs such as the cabin interior.
  const models = (await readdir('public/models')).filter((file) => file.endsWith('.glb'))
  for (const name of [...models.map((file) => 'models/' + file), ...textures]) {
    const path = 'public/' + name
    const fresh = await readFile(path)
    if (source[path] && fresh.equals(source[path])) aliases['lab/' + name] = 'original/' + name
    else resources['lab/' + name] = fresh.toString('base64')
  }
}

await mkdir('.work', { recursive: true })
const tmp = await mkdtemp(resolve('.work/playground-'))
try {
  // Let Vite resolve the reference's relative imports and the very same
  // installed Three.js dependency from the parent worktree.
  for (const [path, bytes] of Object.entries(source)) {
    if (path.startsWith('public/') || path.endsWith('/')) continue
    const dest = join(tmp, path)
    await mkdir(dirname(dest), { recursive: true })
    await writeFile(dest, bytes)
  }
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    resolve: {
      alias: { '@original': join(tmp, 'src'), '@lab': resolve('src') },
      dedupe: ['three'],
    },
    plugins: [
      {
        name: 'pack-local-renderers',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('/src/audio.ts'))
            return "export const screams = ['silent']; export function audio(){return {play(){},music(){},fuse(){},ambience(){},updatePans(){},recorder(){},stopRecordersExcept(){},reset(){}}}"
          if (id.endsWith('/src/models.ts')) {
            const root = id.startsWith(tmp.replaceAll('\\', '/')) ? 'original/' : 'lab/'
            return code.replaceAll('import.meta.env.BASE_URL', JSON.stringify(root))
          }
        },
      },
    ],
    build: {
      write: false,
      minify: true,
      license: { fileName: 'notices.txt' },
      lib: { entry: resolve('lab/main.js'), formats: ['iife'], name: 'Playground' },
    },
  })
  const files = [result].flat().flatMap((group) => group.output)
  const main = files.filter((f) => f.type === 'chunk')
  assert.equal(main.length, 1)
  const notices = files.find((f) => f.fileName === 'notices.txt')
  assert(notices)
  // The original checkout predates the license file. Include the project
  // license from the current checkout alongside Vite's dependency notices.
  const license = existsSync('LICENSE') ? await readFile('LICENSE', 'utf8') : ''
  const get = (path) => readFile('lab/' + path, 'utf8')
  await loadAssets()
  const safe = (code) => code.replace(/<\/script/gi, '<\\/script')
  const style = await get('style.css')
  const html = (await get('index.html'))
    .replace('<!-- revision -->', reference.slice(0, 7))
    .replace('/* style */', () => style)
    .replace(
      '<!-- sources -->',
      () =>
        '<script type="application/json" id="payload">' +
        safe(JSON.stringify({ setups, resources, aliases })) +
        '</script>',
    )
    .replace(
      '<!-- license -->',
      () =>
        '<script type="text/plain" id="notices">' +
        safe(license + '\n' + notices.source) +
        '</script>',
    )
    .replace('<!-- bundle -->', () => '<script>' + safe(main[0].code) + '</script>')
  await writeFile('graphics-playground.html', html)
  console.log(
    'Open graphics-playground.html · ' +
      (Buffer.byteLength(html) / 1048576).toFixed(1) +
      ' MiB · original ' +
      reference.slice(0, 7),
  )
} finally {
  await rm(tmp, { recursive: true })
}
