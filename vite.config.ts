import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import wasm from 'vite-plugin-wasm'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [
    {
      name: 'release-notices',
      apply: 'build',
      buildStart() {
        console.info('Before publishing, update “Recent changes” in index.html from recent commits.')
        this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: readFileSync('LICENSE') })
      },
    },
  ],
  worker: {
    format: 'es',
    plugins: () => [
      wasm(),
      {
        name: 'worker-licenses',
        // Vite's license report only covers the main bundle.
        generateBundle(_, bundle) {
          const notices = new Map<string, string>()
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk') continue
            for (const id of chunk.moduleIds) {
              const pkg = id.match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
              if (!pkg || notices.has(pkg)) continue
              const { name, version, license } = JSON.parse(
                readFileSync(join(pkg, 'package.json'), 'utf8'),
              )
              const file = readdirSync(pkg).find((f) => /^licen[cs]e(\.|$)/i.test(f))
              const text = file ? readFileSync(join(pkg, file), 'utf8').trim() : ''
              notices.set(pkg, '## ' + name + ' ' + version + ' (' + license + ')\n\n' + text)
            }
          }
          // The forecast worker uses only game code. Its empty report
          // must not overwrite the networking worker's dependency notices.
          if (!notices.size) return
          this.emitFile({
            type: 'asset',
            fileName: 'worker-licenses.md',
            source: [...notices.values()].sort().join('\n\n'),
          })
        },
      },
    ],
  },
  resolve: {
    alias: [{ find: /^@automerge\/subduction$/, replacement: '@automerge/subduction/base64' }],
  },
  optimizeDeps: {
    exclude: [
      '@automerge/automerge',
      '@automerge/automerge-repo',
      '@automerge/automerge-repo-subduction',
      '@automerge/automerge-repo-subduction-network-websocket',
    ],
  },
  build: {
    outDir: 'dist-game',
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: {
      output: {
        // Split the two reusable runtimes from the game and its art code.
        codeSplitting: {
          groups: [
            { name: 'math', test: /three[.]core[.]js/, priority: 2 },
            { name: 'three', test: /node_modules\/three\// },
          ],
        },
      },
    },
  },
})
