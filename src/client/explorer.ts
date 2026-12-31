import '../hud.css'
import './explorer.css'
import { randomMapSeed, requestedMapSeed } from '../game/map-seed.ts'
import { selectValley } from '../game/yard.ts'
import { valley } from '../game/terrain.ts'
import { icon, installIcons } from './icons.ts'
import { paintLoading } from './paint-loading.ts'
import { valleyIllustration } from './valley-map.ts'
import type { createTour } from './explore-play.ts'

// The atlas can generate, compare and share valleys with no room or WebGL.
// Only load the game renderer if someone actually steps into a map.
const roll = `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M20 10a8 8 0 1 0-1.3 6M20 4v6h-6" /></svg>`
const desktop = !!document.getElementById('yard')
document.title = 'Valley atlas · Santa Survivor'
document.body.className = 'explorer'
document.body.innerHTML = `
  <canvas id="yard" hidden></canvas>
  <div id="atlas">
    <div class="folio">
      <header>
        <div class="brand">${icon('tree')} Santa Survivor</div>
        <h1>Valley atlas</h1>
        <p>Pick a landmark to explore in 3D.</p>
      </header>
      <div class="chart"><div class="map generated" aria-label="Valley landmarks"></div></div>
      <section class="tools">
        <div class="facts" aria-live="polite"></div>
        <form id="seed-form">
          <label>Seed <input type="text" inputmode="numeric" pattern="[0-9]{1,10}" required
            maxlength="10" aria-label="Map seed" autocomplete="off"></label>
          <button type="submit" id="go" title="Open seed">Go</button>
          <button type="button" id="share">${icon('link')} <span>Copy link</span></button>
        </form>
        <button class="reroll gold" data-roll>${roll} New valley <kbd>R</kbd></button>
        <div class="trips">
          <button data-visit="square">${icon('walk')}Walk the square</button>
          <button data-visit="sled">${icon('sled')}Sled run</button>
          <button data-visit="horse">${icon('horseshoe')}Ride the horse</button>
          <button data-visit="cannon">${icon('cannon')}Cannon</button>
        </div>
        <a class="play-map" ${desktop ? '' : 'hidden'}>Play this map <span aria-hidden="true">→</span></a>
        <p class="tour-error" role="alert" hidden></p>
      </section>
    </div>
  </div>
  <div id="travel" role="status" hidden>
    <div>${icon('tree')} <b>Opening the valley…</b><progress max="1"></progress></div>
  </div>
  <div id="tour-bar" hidden>
    <div>
      <button id="atlas-back">${icon('map')} Map <kbd>M</kbd></button>
      <button id="light"></button>
      <button id="again">Restart <kbd>T</kbd></button>
    </div>
    <button data-roll>${roll} New valley <kbd>R</kbd></button>
    <div class="instructions">WASD to move · Drag or use ← → to look · Space to jump · E to use</div>
    <div id="touch-move"></div><button id="touch-jump">Jump</button>
  </div>`
installIcons()

const find = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
const atlas = find('#atlas')
const chart = find('.map')
const shade = find('#travel')
const bar = find('#tour-bar')
const seedField = find<HTMLInputElement>('#seed-form input')
const light = find<HTMLButtonElement>('#light')
const copy = find('#share span')
const canvas = find<HTMLCanvasElement>('#yard')
const error = find('.tour-error')
const instructions = find('#tour-bar .instructions')
const standardControls = instructions.textContent
let tour: ReturnType<typeof createTour> | undefined
let destination = 'square'
let dusk = false
let shared = 0
let navigating = false

function show(seed: number, push = false) {
  selectValley(seed)
  const v = valley!
  const metres = Math.round(v.links.reduce((d, l) => d + l.length, 0))
  const snow = Math.round(v.snow.cover * 100)
  find('.facts').innerHTML = `<span><b>${metres} m</b>of trail</span>
    <span><b>${v.loops}</b>${v.loops === 1 ? 'loop' : 'loops'}</span>
    <span><b>${snow}%</b>snow cover</span>`
  seedField.value = String(seed)
  seedField.setCustomValidity('')
  copy.textContent = 'Copy link'
  error.hidden = true
  find<HTMLAnchorElement>('.play-map').href = '?new&seed=' + seed
  chart.innerHTML = valleyIllustration()
  const url = '?explore&seed=' + seed
  if (push) history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}
function clock() {
  light.innerHTML = dusk ? icon('sun') + ' Day' : icon('moon') + ' Dusk'
  tour?.lighting(dusk)
}
function showAtlas() {
  tour?.pause()
  bar.hidden = canvas.hidden = true
  atlas.hidden = false
}
function back() {
  showAtlas()
  if (valley) history.replaceState(null, '', '?explore&seed=' + valley.seed)
}
async function visit(place: string, seed?: number) {
  tour?.pause()
  shade.hidden = false
  bar.hidden = true
  const progress = find<HTMLProgressElement>('#travel progress')
  progress.value = 0
  try {
    if (seed !== undefined) {
      await paintLoading()
      if (navigating) return
      show(seed, true)
      // The named meadow disappears with its gate. Save the actual
      // starting point in history so that a reload repeats the visit.
      if (place === 'meadow' && !valley!.nodes.meadow) place = 'square'
    }
    destination = place
    instructions.textContent =
      place === 'oak' || place === 'spruce'
        ? 'Click to chop · Drag to look · WASD to move · T to reset'
        : standardControls
    if (!tour) tour = (await import('./explore-play.ts')).createTour(canvas)
    await tour.open(place, (fraction) => (progress.value = fraction))
    clock()
    atlas.hidden = true
    bar.hidden = canvas.hidden = false
    if (!navigating)
      history.replaceState(
        null,
        '',
        '?explore&seed=' + valley!.seed + '&visit=' + encodeURIComponent(place),
      )
  } catch (reason) {
    console.error(reason)
    back()
    error.textContent = 'Couldn’t open the 3D view. Check that WebGL 2 is enabled and try again.'
    error.hidden = false
  } finally {
    shade.hidden = true
    if (navigating) fromAddress()
  }
}
function reroll() {
  const seed = randomMapSeed(valley?.seed)
  if (bar.hidden) show(seed, true)
  else void visit(destination, seed)
}
function fromAddress() {
  navigating = !shade.hidden
  if (navigating) return
  const params = new URLSearchParams(location.search)
  showAtlas()
  show(requestedMapSeed(params) ?? randomMapSeed())
  // Accept the original direct ride link too. Without a second pasture
  // this rehearsal starts at the ordinary Holly Hollow horse.
  const place = params.get('ride') === 'dark' ? 'dark' : params.get('visit')
  if (
    place &&
    (['west', 'east', 'south', 'north', 'dark', 'bridge', 'fork', 'oak', 'spruce'].includes(
      place,
    ) ||
      [...atlas.querySelectorAll<HTMLElement>('[data-visit],[data-pin]')].some(
        (b) => (b.dataset.visit ?? b.dataset.pin) === place,
      ))
  )
    void visit(place)
}
window.addEventListener('popstate', fromAddress)
find('#seed-form').onsubmit = (event) => {
  event.preventDefault()
  const seed = requestedMapSeed(new URLSearchParams({ seed: seedField.value }))
  if (seed === undefined) {
    seedField.setCustomValidity('Enter a number from 0 to 4294967295.')
    seedField.reportValidity()
    return
  }
  seedField.blur()
  if (seed !== valley?.seed) show(seed, true)
}
seedField.oninput = () => seedField.setCustomValidity('')
seedField.onfocus = () => seedField.select()
find('#share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href)
    copy.textContent = 'Copied!'
    clearTimeout(shared)
    shared = window.setTimeout(() => (copy.textContent = 'Copy link'), 2000)
  } catch {
    window.prompt('Copy this valley link', location.href)
  }
}
document.addEventListener('click', (event) => {
  if (!shade.hidden) return
  const button = (event.target as Element).closest('button')
  if (!button) return
  const place = button.dataset.visit ?? button.dataset.pin
  if (place) void visit(place)
  if ('roll' in button.dataset) reroll()
})
find('#atlas-back').onclick = back
find('#again').onclick = () => void visit(destination)
light.onclick = () => {
  dusk = !dusk
  clock()
}
document.addEventListener('keydown', (event) => {
  if (
    event.repeat ||
    !shade.hidden ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.target === seedField
  )
    return
  if (event.code === 'KeyR') reroll()
  if (bar.hidden) return
  if (event.code === 'KeyM' || event.code === 'Escape') back()
  if (event.code === 'KeyT') void visit(destination)
})
fromAddress()
document.body.hidden = false
