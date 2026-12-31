// Only the starting supplies and position change. Leave sync configuration
// to the production client so forwarded previews and invite links work.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const port = Number(process.env.PORT || 4272)
const outDir = '.work/kitchen-preview'
await build({
  build: { outDir, emptyOutDir: true },
  resolve: { alias: { './peer.ts': resolve('tests/kitchen-preview.ts') } },
  logLevel: 'warn',
})
const site = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port, strictPort: true },
})
site.printUrls()
console.log('With ingredients at the Snack bar · ' + site.resolvedUrls.local[0] + '#kitchen')
