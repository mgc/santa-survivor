import { forestCover, forestReverb, reflectionGain } from '../../src/client/forest-acoustics.ts'
import { voiceDistance, voiceGain, stereo, voiceRange } from '../../src/client/spatial.ts'
import { bench, fen, holly, pond, split, timber } from '../../src/game/yard.ts'
import { newWorld } from '../../src/game/world.ts'
import { random } from '../../src/random.ts'
const el = (id) => document.getElementById(id)
const distance = el('distance'),
  bearing = el('bearing')
const pin = el('pin')
const landmarks = Object.entries({
  'Holly Hollow': holly,
  'Wisp Fen': fen,
  'Wisp Fen pond': pond,
  'Timber Run summit': timber,
  'Split Crown': split,
}).map(([name, p]) => ({
  name,
  d: voiceDistance(bench, p),
  angle: (Math.atan2(p.x - bench.x, bench.z - p.z) * 180) / Math.PI,
}))
const workshop = forestCover(bench, newWorld())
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
  pan,
  send,
  reflections,
  source,
  timer,
  dry = false,
  current,
  busy = false
const environments = {
  dry: 'Panning and distance only. Listen for the centre of the voice.',
  yard: 'Snow softens the ground reflection. The surrounding trees are farther away.',
  workshop:
    'Listen at the workbench facing north. The Fen and Hollow carry across the valley. The high ridge is silent.',
  forest: 'Listen for scattered echoes between trunks and a soft midrange tail.',
}
// Expand the inner rings so the two elves are easy to place at close range.
const radius = (metres) => 185 * Math.sqrt(metres / voiceRange)
function update() {
  const metres = +distance.value,
    angle = +bearing.value,
    theta = (angle * Math.PI) / 180
  const me = { x: 0, z: 0 },
    remote = { x: metres * Math.sin(theta), z: -metres * Math.cos(theta) }
  const volume = voiceGain(metres)
  const r = radius(metres),
    x = r * Math.sin(theta),
    y = -r * Math.cos(theta)
  el('speaker').setAttribute('transform', 'translate(' + x + ',' + y + ')')
  el('speaker').classList.toggle('far', !volume)
  el('listener').textContent = mode === 'workshop' ? 'Workbench' : 'You'
  el('line').setAttribute('d', 'M 0 0 L ' + x + ' ' + y)
  el('distanceLabel').textContent = metres.toFixed(1) + ' m'
  el('bearingLabel').textContent =
    angle === 0
      ? 'Straight ahead'
      : Math.abs(Math.round(angle)) + '° ' + (angle < 0 ? 'left' : 'right')
  el('level').textContent =
    volume < 0.0001 ? 'Out of range' : Math.round(20 * Math.log10(volume)) + ' dB'
  el('description').textContent = environments[mode]
  const scene = dry ? 'dry' : mode
  for (const id of Object.keys(environments)) el(id).setAttribute('aria-pressed', id === scene)
  el('woods').style.opacity = { forest: 1, yard: 0.3, dry: 0, workshop: 0.62 }[scene]
  const target = mode === 'dry' ? 'forest' : el(mode).textContent.toLowerCase()
  if (!volume) el('status').textContent = 'Silent at ' + voiceRange + ' m and beyond. Move closer.'
  else if (!source) el('status').textContent = 'Dry first, then the ' + target + '.'
  else el('status').textContent = dry ? 'A  ·  Dry' : 'Playing  ·  ' + el(scene).textContent
  busyState(busy)
  if (!ctx) return
  const smooth = (param, value) =>
    source
      ? param.setTargetAtTime(value, ctx.currentTime, 0.04)
      : param.setValueAtTime(value, ctx.currentTime)
  smooth(gain.gain, volume)
  smooth(pan.pan, stereo(me, remote, [1, 0, 0]))
  smooth(reflections.gain, scene === 'dry' || !volume ? 0 : 1)
  smooth(
    send.gain,
    scene === 'dry'
      ? 0
      : reflectionGain(metres, scene === 'yard' ? 0 : scene === 'workshop' ? workshop : 1),
  )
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
    gain.connect(pan).connect(bus)
    reflections = ctx.createGain()
    gain.connect(send).connect(forestReverb(ctx)).connect(reflections).connect(bus)
  }
  return ctx.resume()
}
function stop() {
  clearTimeout(timer)
  if (source) {
    source.stop()
    source.disconnect()
    source = null
  }
  el('play').textContent = 'Play'
  dry = false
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
  if (compare && mode === 'dry') mode = 'forest'
  busyState(true)
  try {
    await init()
    dry = compare
    update()
    current ??= await ctx.decodeAudioData(
      Uint8Array.from(atob('@AUDIO@'), (c) => c.charCodeAt(0)).buffer,
    )
    const playPass = (isDry) => {
      source = ctx.createBufferSource()
      source.buffer = current
      dry = isDry
      const duration = Math.min(current.duration, 8)
      const trim = ctx.createGain()
      source.connect(trim).connect(gain)
      const start = ctx.currentTime + 0.14
      trim.gain.setValueAtTime(1, start + Math.max(0, duration - 0.025))
      trim.gain.linearRampToValueAtTime(0, start + duration)
      update()
      el('play').textContent = 'Stop'
      el('status').textContent = isDry
        ? 'A  ·  Dry'
        : (compare ? 'B  ·  ' : 'Playing  ·  ') + el(mode).textContent
      source.start(start, 0, duration)
      timer = setTimeout(
        () => (isDry ? playPass(false) : stop()),
        duration * 1000 + (isDry ? 570 : 1350),
      )
    }
    playPass(compare)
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
for (const id of Object.keys(environments))
  el(id).onclick = () => {
    stop()
    mode = id
    update()
  }
pin.onchange = () => {
  stop()
  const mark = landmarks.find((m) => m.name === pin.value)
  if (mark) {
    distance.value = mark.d
    bearing.value = mark.angle
    mode = 'workshop'
  }
  if (pin.value === 'near') {
    distance.value = 10
    bearing.value = 38
    mode = 'forest'
  }
  update()
}
distance.oninput = bearing.oninput = () => {
  pin.value = ''
  update()
}
const field = el('field')
function point(e) {
  const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(
    field.getScreenCTM().inverse(),
  )
  pin.value = ''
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
