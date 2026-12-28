import { resolve } from 'node:path'
import { build, preview } from 'vite'

const port = Number(process.env.PORT || 4274)
const outDir = '.work/recorder-preview'
await build({
  build: { outDir, emptyOutDir: true },
  resolve: { alias: { './peer.ts': resolve('tests/recorder-preview.ts') } },
  logLevel: 'warn',
})
const site = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port, strictPort: true },
})
site.printUrls()
console.log('Recorder with wildlife · ' + site.resolvedUrls.local[0] + '#recorder')
console.log('First outdoor note · ' + site.resolvedUrls.local[0] + '#hunt')
console.log('Wisp Fen wolf from the yard · ' + site.resolvedUrls.local[0] + '#fen')
console.log('Recorder before dusk · ' + site.resolvedUrls.local[0] + '#music')
