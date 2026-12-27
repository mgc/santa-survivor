// One artifact for root and subdirectory deployments. Keep the archive
// outside the publish directory so it cannot end up in its own next build.
// Before publishing, refresh “Recent changes” in the About dialog in index.html.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { zipSync } from 'fflate'
import { build, loadEnv } from 'vite'

const outDir = 'dist'
const { VITE_SYNC_URL } = loadEnv('production', process.cwd())
if (VITE_SYNC_URL && new URL(VITE_SYNC_URL).protocol !== 'wss:') {
  throw new Error(
    'A static HTTPS deployment needs a wss:// relay. Unset VITE_SYNC_URL for the public default.',
  )
}

await build({ base: './', build: { outDir, emptyOutDir: true } })
const files = {}
for (const entry of await readdir(outDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const path = join(entry.parentPath, entry.name)
  const name = relative(outDir, path).replaceAll('\\', '/')
  files[name] = await readFile(path)
}
const archive = zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) })
await writeFile('santa-survivor.zip', archive)
console.log(
  'Static site in dist/ · santa-survivor.zip · ' +
    Object.keys(files).length +
    ' files · ' +
    (archive.length / 1048576).toFixed(1) +
    ' MiB',
)
