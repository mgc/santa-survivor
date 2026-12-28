// Start a fresh co-op room at Holly Hollow without changing campaign saves.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const outDir = '.work/horse-preview'
await build({
  build: { outDir },
  resolve: { alias: { '../game/shift.ts': resolve('tests/horse-preview.ts') } },
  plugins: [
    {
      name: 'horse-preview',
      transformIndexHtml(html) {
        return html.replace(
          '</head>',
          `<style>
        #order, #guide, #lesson { display:none !important }
      </style></head>`,
        )
      },
    },
  ],
  logLevel: 'warn',
})
if (!process.argv.includes('--build-only')) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4268), strictPort: true },
  })
  site.printUrls()
}
