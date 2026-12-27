// Keep the preview and its multiplayer rooms local to this machine.
import { build, preview } from 'vite'
import { relay } from './relay.ts'

const port = Number(process.env.PORT || 4270)
const sync = await relay(Number(process.env.SYNC_PORT || 4271))
const outDir = '.work/bow-preview'
await build({
  build: { outDir, emptyOutDir: true },
  define: { 'import.meta.env.VITE_SYNC_URL': JSON.stringify(sync.url) },
  logLevel: 'warn',
})
const site = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port, strictPort: true },
})
console.log(site.resolvedUrls.local[0] + '?practice&bow')
