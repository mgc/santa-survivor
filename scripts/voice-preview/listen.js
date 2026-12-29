import {
  forestCover,
  forestReverb,
  reflectionGain,
  voiceCutoff,
  voiceFilter,
  voiceObstruction,
} from '../../src/client/forest-acoustics.ts'
import { voiceDistance, voiceGain, stereo, voiceRange } from '../../src/client/spatial.ts'
import { bench, fen, holly, pond, split, timber } from '../../src/game/yard.ts'
import { newWorld } from '../../src/game/world.ts'
import { random } from '../../src/random.ts'
const el = (id) => document.getElementById(id)
const distance = el('distance'),
  bearing = el('bearing')
const pin = el('pin')
const world = newWorld()
const landmarks = Object.entries({
  'Holly Hollow': holly,
  'Wisp Fen': fen,
  'Wisp Fen pond': pond,
  'Timber Run summit': timber,
  'Split Crown': split,
}).map(([name, p]) => ({
  name,
  blocked: voiceObstruction(bench, p, world),
  d: voiceDistance(bench, p),
  angle: (Math.atan2(p.x - bench.x, bench.z - p.z) * 180) / Math.PI,
}))
const workshop = forestCover(bench, world)
const paths = { clear: 0, trees: 0.8, ridge: 1 }
// Reference settings from the first voice release, for A/B playback only.
function originalGain(metres) {
  if (metres >= 50) return voiceGain(metres)
  return 1 / (1 + (Math.max(0, metres - 3) / 10) ** 1.5)
}
function originalSend(metres, cover) {
  return (0.055 + 0.16 * Math.min(metres / 12, 1)) * (0.5 + 0.5 * cover)
}
for (const { name, d } of landmarks) pin.add(new Option(name + ' · ' + d.toFixed(1) + ' m', name))
const roll = random(1569)
for (let i = 0; i < 118; i++) {
  const x = roll() * 440 - 220,
    z = roll() * 430 - 215
  if (Math.hypot(x, z) < 50 || Math.abs(x) < 23 || Math.abs(z) < 18) continue
  el('woods').insertAdjacentHTML(
    'beforeend',
    '<use href="#tree" opacity="' +
      (0.23 + roll() * 0.5) +
      '" transform="translate(' +
      x +
      ',' +
      z +
      ') scale(' +
      (0.55 + roll() * 0.75) +
      ')"/>',
  )
}
let mode = 'forest',
  ctx,
  gain,
  filter,
  pan,
  send,
  reverb,
  reflections,
  source,
  timer,
  pass = '',
  blocked = 0,
  current,
  busy = false
const environments = {
  dry: 'Panning and distance only. Listen for the centre of the voice.',
  yard: 'Snow softens the ground reflection. The surrounding trees are farther away.',
  workshop:
    'Listen at the workbench facing north. The Fen and Hollow carry across the valley. The high ridge is silent.',
  forest: 'Listen for echoes between trunks and the soft tail after the call ends.',
}
// Expand the inner rings so the two elves are easy to place at close range.
const radius = (metres) => 185 * Math.sqrt(metres / voiceRange)
function update() {
  const metres = +distance.value,
    angle = +bearing.value,
    theta = (angle * Math.PI) / 180
  const me = { x: 0, z: 0 },
    remote = { x: metres * Math.sin(theta), z: -metres * Math.cos(theta) }
  const original = pass === 'A'
  const volume = original ? originalGain(metres) : voiceGain(metres)
  const dry = mode === 'dry'
  const rate = ctx?.sampleRate ?? 48000
  const cutoff = dry || original ? rate / 2 : voiceCutoff(metres, blocked, rate)
  const r = radius(metres),
    x = r * Math.sin(theta),
    y = -r * Math.cos(theta)
  el('speaker').setAttribute('transform', 'translate(' + x + ',' + y + ')')
  el('speaker').classList.toggle('far', !volume)
  el('listener').textContent = mode === 'workshop' ? 'Workbench' : 'You'
  el('line').setAttribute('d', 'M 0 0 L ' + x + ' ' + y)
  el('obstacle').setAttribute('transform', 'translate(' + x / 2 + ',' + y / 2 + ')')
  el('obstacle').setAttribute('visibility', !dry && blocked && r > 75 ? 'visible' : 'hidden')
  el('trunks').style.display = blocked < 1 ? '' : 'none'
  el('hill').style.display = blocked === 1 ? '' : 'none'
  for (const [id, value] of Object.entries(paths)) {
    el(id).disabled = dry
    el(id).setAttribute('aria-pressed', !dry && value === blocked)
  }
  const automatic = !Object.values(paths).includes(blocked)
  el('pathLabel').textContent = !volume
    ? ''
    : cutoff === rate / 2
      ? 'Unfiltered'
      : (automatic ? 'Map · ' : '') + (cutoff / 1000).toFixed(1) + ' kHz low-pass'
  el('distanceLabel').textContent = metres.toFixed(1) + ' m'
  el('bearingLabel').textContent =
    angle === 0
      ? 'Straight ahead'
      : Math.abs(Math.round(angle)) + '° ' + (angle < 0 ? 'left' : 'right')
  el('level').textContent =
    volume < 0.0001 ? 'Out of range' : Math.round(20 * Math.log10(volume)) + ' dB'
  el('description').textContent = environments[mode]
  for (const id of Object.keys(environments)) el(id).setAttribute('aria-pressed', id === mode)
  el('woods').style.opacity = { forest: 1, yard: 0.3, dry: 0, workshop: 0.62 }[mode]
  if (!volume) el('status').textContent = 'Silent at ' + voiceRange + ' m and beyond. Move closer.'
  else if (!source) el('status').textContent = 'A · Original mix   →   B · New mix'
  else
    el('status').textContent = original
      ? 'A · Original mix'
      : pass === 'B'
        ? 'B · New mix'
        : 'Playing · New mix'
  busyState(busy)
  if (!ctx) return
  const smooth = (param, value) =>
    source
      ? param.setTargetAtTime(value, ctx.currentTime, 0.04)
      : param.setValueAtTime(value, ctx.currentTime)
  smooth(gain.gain, volume)
  smooth(filter.frequency, cutoff)
  smooth(pan.pan, stereo(me, remote, [1, 0, 0]))
  smooth(reflections.gain, dry || !volume || !source ? 0 : 1)
  const cover = mode === 'yard' ? 0 : mode === 'workshop' ? workshop : 1
  smooth(send.gain, dry ? 0 : (original ? originalSend : reflectionGain)(metres, cover))
}
function init() {
  if (!ctx) {
    ctx = new AudioContext()
    const bus = ctx.createGain()
    bus.gain.value = 0.7
    bus.connect(ctx.destination)
    gain = ctx.createGain()
    gain.channelCountMode = 'explicit'
    gain.channelCount = 1
    send = ctx.createGain()
    send.gain.value = 0
    pan = ctx.createStereoPanner()
    filter = voiceFilter(ctx)
    gain.connect(filter).connect(pan).connect(bus)
    reflections = ctx.createGain()
    filter.connect(send)
    reflections.connect(bus)
  }
  return ctx.resume()
}
function stop() {
  clearTimeout(timer)
  if (source) {
    source.stop()
    source.disconnect()
    source = null
    send.disconnect()
    reverb.disconnect()
  }
  el('play').textContent = 'Play'
  pass = ''
  update()
}
function busyState(value) {
  busy = value
  const out = +distance.value >= voiceRange
  el('play').disabled = busy || (!source && out)
  el('compare').disabled = busy || out
  el('file').disabled = busy
}
async function play(compare = false) {
  if (busy) return
  if (source) {
    stop()
    return
  }
  if (+distance.value >= voiceRange) return
  busyState(true)
  try {
    await init()
    pass = compare ? 'A' : ''
    update()
    current ??= await ctx.decodeAudioData(
      Uint8Array.from(atob('@AUDIO@'), (c) => c.charCodeAt(0)).buffer,
    )
    // A stopped call must not leave a tail behind the next comparison.
    reverb = forestReverb(ctx)
    send.connect(reverb).connect(reflections)
    const playPass = () => {
      source = ctx.createBufferSource()
      source.buffer = current
      const duration = Math.min(current.duration, 8)
      const trim = ctx.createGain()
      source.connect(trim).connect(gain)
      const start = ctx.currentTime + 0.14
      trim.gain.setValueAtTime(1, start + Math.max(0, duration - 0.025))
      trim.gain.linearRampToValueAtTime(0, start + duration)
      update()
      el('play').textContent = 'Stop'
      source.start(start, 0, duration)
      timer = setTimeout(
        () => {
          if (pass !== 'A') return stop()
          source.disconnect()
          pass = 'B'
          playPass()
        },
        duration * 1000 + (pass === 'A' ? 900 : 1350),
      )
    }
    playPass()
  } catch {
    stop()
    el('status').textContent = 'Audio unavailable in this browser.'
  } finally {
    busyState(false)
  }
}
el('play').onclick = () => play()
el('compare').onclick = () => {
  stop()
  play(true)
}
el('file').onchange = async (event) => {
  const file = event.target.files[0]
  if (!file) return
  stop()
  busyState(true)
  try {
    await init()
    current = await ctx.decodeAudioData(await file.arrayBuffer())
    el('name').textContent = file.name
    update()
  } catch {
    el('status').textContent = 'Choose a decodable audio clip such as WAV or MP3.'
  } finally {
    busyState(false)
  }
}
for (const [id, value] of Object.entries(paths))
  el(id).onclick = () => {
    blocked = value
    pin.value = ''
    update()
  }
for (const id of Object.keys(environments))
  el(id).onclick = () => {
    stop()
    if (mode === 'workshop' && id !== mode) freePosition()
    mode = id
    update()
  }
pin.onchange = () => {
  stop()
  if (!pin.value) freePosition()
  const mark = landmarks.find((m) => m.name === pin.value)
  if (mark) {
    blocked = mark.blocked
    distance.value = mark.d
    bearing.value = mark.angle
    mode = 'workshop'
  }
  if (pin.value === 'near') {
    blocked = 0
    distance.value = 16
    bearing.value = 38
    mode = 'forest'
  }
  update()
}
function freePosition() {
  if (!Object.values(paths).includes(blocked)) blocked = 0
  pin.value = ''
}
distance.oninput = bearing.oninput = () => {
  freePosition()
  update()
}
const field = el('field')
function point(e) {
  const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(
    field.getScreenCTM().inverse(),
  )
  freePosition()
  distance.value = voiceRange * (Math.hypot(x, y) / 185) ** 2
  bearing.value = (Math.atan2(x, -y) * 180) / Math.PI
  update()
}
field.onpointerdown = (e) => {
  field.setPointerCapture(e.pointerId)
  point(e)
}
field.onpointermove = (e) => {
  if (field.hasPointerCapture(e.pointerId)) point(e)
}
update()
