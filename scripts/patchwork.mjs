// Build the Patchwork package in patchwork/. Publish that directory with pushwork.
import { copyFile, rm } from 'node:fs/promises'
import { build } from 'vite'

await build({ base: './', build: { outDir: 'patchwork/dist/game', emptyOutDir: true } })
// Patchwork's own service worker serves these files.
await rm('patchwork/dist/game/sw.js')
await copyFile('THIRD_PARTY.md', 'patchwork/dist/game/THIRD_PARTY.md')
await copyFile('patchwork/index.js', 'patchwork/dist/index.js')
