// Head-only control. Keep the same production game, camera, crew formation,
// snapshots and UI. Select the original heads through the studio's style switch.
import { build } from 'vite'
import assert from 'node:assert/strict'
let selected = false
await build({
  build: { outDir: '.work/characters/original' },
  plugins: [
    {
      name: 'original-heads',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('/src/scene.ts')) return
        const updated = code.replace(/(style:\s*FaceStyle\s*=\s*)'light'/, "$1'original'")
        assert.notEqual(updated, code)
        selected = true
        return updated
      },
    },
  ],
})
assert(selected)
