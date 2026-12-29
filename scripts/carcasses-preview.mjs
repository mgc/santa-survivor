import { resolve } from 'node:path'
import { build, preview } from 'vite'

// Only this local build accepts the shortcut. Invitations still join the
// host's actual room and ordinary games keep the usual starting conditions.
const outDir = '.work/carcasses-preview'
await build({
  build: { outDir, emptyOutDir: true },
  resolve: { alias: { './peer.ts': resolve('tests/carcasses-preview.ts') } },
  logLevel: 'warn',
})
if (!process.argv.includes('--build-only')) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4282), strictPort: true },
  })
  console.log('Fallen animals by the workshop · ' + site.resolvedUrls.local[0] + '#carcasses')
  console.log('Dream Upgrades and stocked chest · ' + site.resolvedUrls.local[0] + '#millinery')
}
