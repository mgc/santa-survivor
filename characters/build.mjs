import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  // A second checkout is optional. Both actors share Three.js and the
  // current costume pack. Only the offline viewer imports the reference.
  resolve: {
    alias: { 'reference-elf': resolve(process.argv[2] ?? '.', 'src/elf.ts') },
    dedupe: ['three'],
  },
  build: {
    write: false,
    minify: true,
    license: { fileName: 'notices.txt' },
    lib: { entry: resolve('characters/main.js'), formats: ['iife'], name: 'ElfStudies' },
  },
})
const files = [result].flat().flatMap((g) => g.output)
const chunks = files.filter((f) => f.type === 'chunk')
assert.equal(chunks.length, 1)
const license = await readFile('LICENSE', 'utf8')
const notices = files.find((f) => f.fileName === 'notices.txt')
const safe = (code) => code.replace(/<\/script/gi, '<\\/script')
// The live rig sets up a snack for its bite animation, even in the studio.
const cast = await Promise.all(
  ['cast', 'heads', 'snacks'].map((name) => readFile('public/models/' + name + '.glb', 'base64')),
)
const paint = await readFile('public/paint.webp', 'base64')
const [page, style] = await Promise.all(
  ['index.html', 'style.css'].map((p) => readFile('characters/' + p, 'utf8')),
)
// Keep the generated GLSL blocks free of trailing and mixed indentation.
const bundle = chunks[0].code.replace(/[ \t]+$/gm, '').replace(/^ +(?=\t)/gm, '')
const html = page
  .replace('/* style */', () => style)
  .replace(
    '<!-- sources -->',
    () =>
      '<script id="cast" type="text/plain">' +
      JSON.stringify(cast) +
      '</script><script id="paint" type="text/plain">' +
      paint +
      '</script>',
  )
  .replace(
    '<!-- license -->',
    () => '<script type="text/plain">' + safe(license + '\n' + notices.source) + '</script>',
  )
  .replace('<!-- bundle -->', () => '<script>' + safe(bundle) + '</script>')
await mkdir('evidence/characters', { recursive: true })
await writeFile('evidence/characters/index.html', html)
console.log('Offline study', Buffer.byteLength(html), 'bytes')
