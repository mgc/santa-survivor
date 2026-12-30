// Separate, local-only build. Keep multiplayer and PWA registration out of it.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const outDir = '.work/winter-preview'
const buildOnly = process.argv.includes('--build-only')
const toolbar = `
<style>
  #play > :not(#guard, #dot, #danger, #winter), #room, #announcements,
  .scenic #play, .scenic #fps { display: none !important }
  #winter nav, #winter header, #winter footer, #winter button, #winter small {
    display: flex; align-items: center; justify-content: center; gap: .45em;
  }
  #winter header, #winter footer {
    position: absolute;
    width: max-content; max-width: calc(100% - var(--inset) * 2);
    padding: .7em 1em; font: 600 .8rem/1.35 var(--sans); text-align: center;
  }
  #winter header {
    top: var(--inset); left: 50%; transform: translateX(-50%); flex-wrap: wrap; pointer-events: auto;
  }
  #winter nav { flex-wrap: wrap; gap: .12em }
  #winter a, #winter button {
    text-decoration: none; padding: .38em .68em; border-radius: .35em;
    color: var(--ivory); white-space: nowrap;
  }
  #winter a:hover { color: var(--gold); background: #c7e6ef19 }
  #winter a[aria-current] {
    color: var(--ink); background: var(--gold); text-shadow: none; filter: none;
  }
  #winter button { padding: .32em .65em; font-size: .92em }
  #winter footer {
    bottom: var(--inset); left: var(--inset); flex-direction: column;
    align-items: flex-start; padding: .78em 1.12em;
  }
  #winter strong { font: bold 1.15em/1.15 Georgia, serif; color: var(--gold) }
  #winter .tip {
    display: flex; width: 100%; flex-wrap: wrap; align-items: center;
    gap: .4em 1em; text-align: left;
  }
  #winter-speed {
    margin-left: auto; min-width: 5.4em; padding: .12em .5em; border-radius: .3em;
    background: #a3e0ed22; color: var(--ivory); font-variant-numeric: tabular-nums;
    white-space: nowrap; text-align: center;
  }
  #winter small { font-size: .95em; color: var(--ice); flex-wrap: wrap; gap: 1em }
  #winter small span { display: inline-flex; align-items: center; gap: .45em }
</style>
<section id="winter" aria-label="Winter preview">
  <header class="plaque">
    <nav aria-label="Winter scenes"></nav>
    <button id="winter-reset" aria-keyshortcuts="R"><kbd>R</kbd> Replay</button>
    <button id="winter-hide" aria-keyshortcuts="U" title="Press U again to show controls"><kbd>U</kbd> Hide</button>
  </header>
  <footer class="plaque">
    <div class="tip">
      <strong aria-live="polite"></strong>
      <span id="winter-speed" aria-label="Your speed" hidden></span>
    </div>
    <small></small>
  </footer>
</section>`

await build({
  build: { outDir, emptyOutDir: !buildOnly },
  resolve: {
    alias: {
      './peer.ts': resolve('tests/winter-preview.ts'),
      './coop/session.ts': resolve('tests/winter-controls.ts'),
    },
  },
  plugins: [
    {
      name: 'winter-preview',
      load: (id) => (id === resolve('src/client/install.ts') ? 'export {}' : null),
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace(/<template id="mobile">[\s\S]*?<\/script>/, '')
            .replace(/<link rel="preload"[^>]+shift-ribbon.webp[^>]+>/, '')
            .replace(/<title>.*?<\/title>/, '<title>Winter preview · Santa Survivor</title>')
            .replace('<div id="play" hidden>', '$&' + toolbar),
      },
    },
  ],
  logLevel: 'warn',
})
if (!buildOnly) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4277), strictPort: true },
  })
  site.printUrls()
}
