// Forward just the site port. Use the same public relay (or VITE_SYNC_URL)
// as the normal game so a remote browser can reach the room.
import { build, preview } from 'vite'

const port = Number(process.env.PORT || 4270)
const outDir = '.work/bow-preview'
await build({
  build: { outDir, emptyOutDir: true },
  logLevel: 'warn',
})
const site = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port, strictPort: true },
})
console.log(site.resolvedUrls.local[0] + '?practice&bow')
console.log(site.resolvedUrls.local[0] + '?practice&bow=crows')
console.log(site.resolvedUrls.local[0] + '?practice&shotgun')
