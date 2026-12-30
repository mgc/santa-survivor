// Separate, local-only build. Keep multiplayer and PWA registration out of it.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const outDir = '.work/winter-preview'
const buildOnly = process.argv.includes('--build-only')
const toolbar = `
<style>
  body:not(.workbench) #play > :not(#guard, #dot, #danger, #winter, #prompt),
  body:not(.workbench, .downhill) #prompt,
  .workbench #play > :not(#prompt, #dot, #belt, #context, #winter), #room, #announcements,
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
  #winter a[aria-current], #winter button[aria-pressed=true] {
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
  #winter footer:has(#winter-days:not([hidden])) { width: min(29em, 43vw) }
  #winter-days:not([hidden]), #winter-gear:not([hidden]), #winter-weather:not([hidden]) {
    display: grid; grid-template-columns: repeat(12, 1fr); gap: .2em; width: 100%; pointer-events: auto;
    border-top: 1px solid #a3e0ed38; padding-top: .5em;
  }
  #winter-gear:not([hidden]) { grid-template-columns: 1fr 1.6fr 1fr 1fr 1fr; gap: .36em; border: 0; padding: 0 }
  #winter-run { font-variant-numeric: tabular-nums; color: var(--ivory) }
  .downhill #prompt { translate: 0 -3.5rem }
  .workbench #winter footer { top: calc(var(--inset) + 5rem); bottom: auto }
  #winter-weather:not([hidden]) { grid-template-columns: 1fr 1fr; gap: .36em; border: 0; padding: 0 }
  #winter-days button, #winter-gear button, #winter-weather button {
    background: #a3e0ed14; padding: .37em 0; font-variant-numeric: tabular-nums;
  }
  #winter-days button:not([aria-pressed=true]) { border-color: #aed7e84a }
  #winter-weather button::before { content: ''; display: block; width: .44em; height: .44em; border-radius: 50%; border: 1px solid currentColor }
  #winter-weather button[aria-pressed=true]::before { background: currentColor }
  #winter-gear button { font-size: 1em }
  #winter-depth { margin-left: auto; font-variant-numeric: tabular-nums; color: var(--gold) }
  #winter-depth:not([hidden]) + #winter-speed { margin-left: 0 }
  #winter footer:has(#winter-days:not([hidden])) small { gap: .75em; justify-content: flex-start }
  #winter [hidden] { display: none }
  @media (max-width: 1199px) {
    #winter footer:has(#winter-days:not([hidden])) { font-size: clamp(12px, 1.32vw, 16px); width: 45vw }
  }
  @media (max-width: 820px) {
    #winter footer:has(#winter-days:not([hidden])) { width: min(29em, 43vw); padding: .7em .85em }
    #winter header { font-size: 12px; padding: .45em }
    #winter footer:has(#winter-days:not([hidden])) small { display: none }
  }
  @media (max-width: 720px) and (orientation: landscape) {
    #winter-days:not([hidden]) { grid-template-columns: repeat(6, 1fr) }
    #winter footer:has(#winter-days:not([hidden])) { gap: .32em; font-size: 11px }
    #winter .tip { gap: .25em .5em }
    #winter strong { width: 100%; text-align: center }
    #winter-depth { margin-left: .5em }
    #winter-depth:not([hidden]) + #winter-speed { margin-left: auto }
  }
  @media (max-width: 820px) and (orientation: portrait) {
    #winter footer:has(#winter-days:not([hidden])) { width: 29em }
  }
</style>
<section id="winter" aria-label="Winter preview">
  <header class="plaque">
    <nav aria-label="Winter scenes"></nav>
    <button id="winter-reset" aria-keyshortcuts="R"><kbd>R</kbd> Replay</button>
    <button id="winter-hide" aria-keyshortcuts="U" title="Press U again to show controls"><kbd>U</kbd> Hide</button>
  </header>
  <footer class="plaque">
    <div id="winter-run" hidden></div>
    <div class="tip">
      <strong aria-live="polite"></strong>
      <span id="winter-depth" aria-label="Fresh snow at your position" hidden></span>
      <span id="winter-speed" aria-label="Your speed" hidden></span>
    </div>
    <div id="winter-days" role="group" aria-label="Day of the shift" hidden></div>
    <div id="winter-weather" role="group" aria-label="Storm forecast" hidden></div>
    <div id="winter-gear" role="group" aria-label="Travel gear" hidden></div>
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
