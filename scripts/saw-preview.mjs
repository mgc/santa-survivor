// Give two players a ready-to-craft first morning in a separate build.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const grove = process.argv.includes('--redwoods')
const outDir = grove ? '.work/redwoods-preview' : '.work/saw-preview'
await build({
  build: { outDir },
  define: { __REDWOODS__: JSON.stringify(grove) },
  resolve: { alias: { '../game/shift.ts': resolve('tests/saw-preview.ts') } },
  logLevel: 'warn',
})
if (!process.argv.includes('--build-only')) {
  const site = await preview({
    build: { outDir },
    preview: {
      host: '127.0.0.1',
      port: Number(process.env.PORT ?? (grove ? 4280 : 4278)),
      strictPort: true,
    },
  })
  site.printUrls()
}
