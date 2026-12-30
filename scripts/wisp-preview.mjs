// Keep the quick start out of the normal campaign and preserve invite links.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const port = Number(process.env.PORT || 4286)
const outDir = '.work/wisp-preview'
await build({
  build: { outDir, emptyOutDir: false },
  resolve: { alias: { './peer.ts': resolve('tests/wisp-preview.ts') } },
  logLevel: 'warn',
})
if (!process.argv.includes('--build-only')) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
  console.log('Play at dusk · ' + site.resolvedUrls.local[0] + '#fen')
}
