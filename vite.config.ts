import { defineConfig } from 'vite'
export default defineConfig({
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
            { name: 'net', test: /node_modules\/(?:@colyseus|msgpackr)\// },
          ],
        },
      },
    },
  },
})
