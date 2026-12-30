// Keep the audio fixture and its controls out of the public game.
import { resolve } from 'node:path'
import { build, preview } from 'vite'

const outDir = '.work/listener-preview'
const panel = `
<style>
  #order, #clock, #invite, #guide, #lesson, #context, #voice { display:none !important }
  #listen-test { position:absolute; top:1rem; left:1rem; text-align:left; pointer-events:auto;
    padding:.7rem .9rem; font:600 .83rem/1.55 var(--sans); color:var(--ivory) }
  #listen-test strong { color:var(--gold); font-size:1rem }
  #listen-test div { display:flex; gap:.4em; margin:.36rem 0 }
  #listen-test button { padding:.32em .55em; font:inherit; background:#c7e6ef19;
    border:1px solid #c7e6ef36; border-radius:.4em; color:inherit }
  #listen-test button:hover { color:#102831; background:var(--gold); text-shadow:none }
</style>
<section id="listen-test" class="plaque">
  <strong>Headphone test</strong>
  <div><button data-cue="front">B · Light barrel</button>
  <button data-cue="behind">V · Behind you</button>
  <button data-cue="reset">R · Reset</button></div>
  E · Ride Echo or dismount &nbsp; · &nbsp; K · Toggle music
</section>
<script type="module">
  document.querySelector('#play').append(document.querySelector('#listen-test'))
</script>`

await build({
  build: { outDir },
  resolve: { alias: { './peer.ts': resolve('tests/listener-preview.ts') } },
  plugins: [{
    name: 'headphone-test',
    transform(code, id) {
      if (id !== resolve('src/main.ts')) return
      return code + `
        addEventListener('keydown', (event) => {
          if (event.repeat || document.querySelector('dialog[open]')) return
          const cue = { KeyB:'front', KeyV:'behind', KeyR:'reset' }[event.code]
          if (!cue) return
          event.preventDefault()
          event.stopImmediatePropagation()
          room?.send('listen', cue)
        }, true)
        document.querySelector('#listen-test').addEventListener('click', event => {
          if (event.target.dataset.cue) room?.send('listen', event.target.dataset.cue)
          event.target.blur()
        })
      `
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace('</body>', panel + '</body>'),
    },
  }],
  logLevel: 'warn',
})
if (!process.argv.includes('--build-only')) {
  const site = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4285), strictPort: true },
  })
  site.printUrls()
}
