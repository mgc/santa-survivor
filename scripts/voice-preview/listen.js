import {
  snowGainDb,
  treeLimit,
  voiceCutoff,
  voiceFilters,
  voiceObstruction,
} from '../../src/client/forest-acoustics.ts'
import {
  voiceConditions,
  voiceDistance,
  voiceGain,
  pan as soundPoint,
  voiceRange,
} from '../../src/client/spatial.ts'
import { bench, fen, holly, pond, split, timber } from '../../src/game/yard.ts'
import { newWorld } from '../../src/game/world.ts'
import { random } from '../../src/random.ts'
import { gameOutput, positionSound, spatialPanner } from '../../src/audio.ts'
import { elfPitch, prepareElfVoice } from '../../src/client/elf-voice.ts'
import { benchView, loadWorkshop, playWorkshop } from './workbench.js'
import { recordCall } from './record.js'
import { referenceMix } from './reference.js'
const el = (id) => document.getElementById(id)
const distance = el('distance'),
  bearing = el('bearing')
const pin = el('pin')
const reference = el('reference')
const noise = el('workNoise')
const record = el('record')
const voiceVolume = 0.85
const world = newWorld()
// Use the game's shift clock and snowpack for both listening presets.
const shift = { ...world, phase: 'working', day: 2, started: 0, now: 75, deadline: 100 }
const clearDay = voiceConditions(shift, bench)
const weather = {
  storm: voiceConditions({ ...shift, weather: 'storm' }, bench),
  drifts: voiceConditions({ ...shift, weather: 'storm', day: 3, lastStormDay: 2 }, bench),
}
const landmarks = Object.entries({
  'Holly Hollow': holly,
  'Wisp Fen': fen,
  'Wisp Fen pond': pond,
  'Timber Run summit': timber,
  'Split Crown': split,
}).map(([name, p]) => ({
  name,
  point: p,
  path: voiceObstruction(bench, p, world),
  d: voiceDistance(bench, p),
  angle: (Math.atan2(p.x - bench.x, bench.z - p.z) * 180) / Math.PI,
}))
const paths = {
  clear: { blocked: 0, trees: 0 },
  trees: { blocked: treeLimit, trees: 1 },
  ridge: { blocked: 1, trees: 0 },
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
let mode = 'outdoors',
  ctx,
  output,
  layers,
  stopNoise,
  capture,
  gain,
  filters,
  pan,
  pitch,
  source,
  timer,
  pass = '',
  path = paths.clear,
  current,
  busy = false
const environments = ['dry', 'outdoors']
const comparisons = {
  elf: ['Normal voice', 'Elf voice'],
  hrtf: ['Stereo', 'HRTF'],
  echo: ['No reflections', 'Tree reflections'],
  storm: ['Clear day', 'Full storm'],
  drifts: ['Clear day', 'Second storm'],
  gentle: ['Gentle snow', 'Strong snow damping'],
  snow: ['No snow damping', 'Strong snow damping'],
}
const compareElf = () => reference.value === 'elf'
const compareEcho = () => reference.value === 'echo'
const compareWeather = () => weather[reference.value]
const listeningWeather = () =>
  mode === 'dry' || pass === 'A' ? clearDay : (compareWeather() ?? clearDay)
const compareSnow = () => ['snow', 'gentle'].includes(reference.value)
const historic = () => pass === 'A' && ['previous', 'live'].includes(reference.value)
const useHrtf = () => !historic() && !(pass === 'A' && reference.value === 'hrtf')
const playLabel = () => (compareElf() ? 'Play elf' : 'Play')
// Expand the inner rings so the two elves are easy to place at close range.
const radius = (metres) => 185 * Math.sqrt(metres / voiceRange)
distance.max = voiceRange + 20
el('clearLimit').textContent = voiceRange + ' m'
el('stormLimit').textContent = weather.storm.range + ' m'
el('stormRing').setAttribute('r', radius(weather.storm.range))
el('nearRing').setAttribute('r', radius(10))
function update() {
  const metres = +distance.value,
    angle = +bearing.value,
    theta = (angle * Math.PI) / 180
  const mark = landmarks.find((m) => m.name === pin.value)
  const remote = mark?.point ?? {
    x: bench.x + metres * Math.sin(theta),
    z: bench.z - metres * Math.cos(theta),
  }
  const dry = mode === 'dry'
  const { blocked, trees } = path
  const rate = ctx?.sampleRate ?? 48000
  const prior =
    historic() || (pass === 'A' && compareSnow())
      ? referenceMix(reference.value, metres, blocked, pin.value, rate)
      : null
  const air = listeningWeather()
  const snow = dry ? 0 : (prior?.snow ?? snowGainDb(metres, air.snow))
  const volume = prior?.gain ?? voiceGain(metres, air)
  const cutoff = dry ? rate / 2 : (prior?.cutoff ?? voiceCutoff(metres, blocked, rate, air.snow))
  el('stormRing').setAttribute('stroke', air.storm ? '#f5ce84' : 'inherit')
  const r = radius(metres),
    x = r * Math.sin(theta),
    y = -r * Math.cos(theta)
  el('speaker').setAttribute('transform', 'translate(' + x + ',' + y + ')')
  el('speaker').classList.toggle('far', !volume)
  el('listener').textContent = mark ? 'Workbench' : 'You'
  el('line').setAttribute('d', 'M 0 0 L ' + x + ' ' + y)
  el('obstacle').setAttribute('transform', 'translate(' + x / 2 + ',' + y / 2 + ')')
  el('obstacle').setAttribute('visibility', !dry && blocked && r > 75 ? 'visible' : 'hidden')
  el('trunks').style.display = trees ? '' : 'none'
  el('hill').style.display = trees ? 'none' : ''
  for (const [id, value] of Object.entries(paths)) {
    el(id).disabled = dry
    el(id).setAttribute('aria-pressed', !dry && value.blocked === blocked && value.trees === trees)
  }
  const automatic = !!mark
  el('pathLabel').textContent = !volume
    ? ''
    : cutoff === rate / 2
      ? 'Clear path'
      : (automatic ? 'Map · ' : '') + (cutoff / 1000).toFixed(1) + ' kHz low-pass'
  el('distanceLabel').textContent = metres.toFixed(1) + ' m'
  el('bearingLabel').textContent =
    angle === 0
      ? 'Straight ahead'
      : Math.abs(Math.round(angle)) + '° ' + (angle < 0 ? 'left' : 'right')
  el('level').textContent =
    volume < 0.0001 ? 'Out of range' : Math.round(20 * Math.log10(volume)) + ' dB'
  el('description').textContent = dry
    ? 'Distance and direction only. Choose Outdoors to hear snow and terrain.'
    : compareEcho()
      ? trees
        ? 'Listen for a faint return just after each syllable. Both passes use the same snow and terrain filters.'
        : 'Choose Trees to compare reflections. Clear paths and ridges alone produce none.'
      : metres <= 3
        ? 'Snow leaves speech unchanged within 3 m. Move the caller farther away to hear the effect.'
        : 'Snow damping at 300 Hz · ' +
          snow.toFixed(1) +
          ' dB. Listen for softer vowels and a muted S sound.'
  for (const id of environments) el(id).setAttribute('aria-pressed', id === mode)
  el('woods').style.opacity = dry ? 0 : 0.62
  const [first, second] = comparisons[reference.value] ?? [
    reference.selectedOptions[0].textContent,
    'New mix',
  ]
  if (capture) return
  if (!volume)
    el('status').textContent =
      (pass === 'B' ? 'B · ' + second + ' · ' : '') +
      'Silent at ' + (prior?.range ?? air.range) + ' m and beyond.'
  else if (!source) el('status').textContent = 'A · ' + first + '   →   B · ' + second
  else
    el('status').textContent =
      pass === 'A' ? 'A · ' + first : (pass === 'B' ? 'B · ' : 'Playing · ') + second
  el('play').textContent = source ? 'Stop' : playLabel()
  busyState(busy)
  if (!ctx) return
  const smooth = (param, value) =>
    source
      ? param.setTargetAtTime(value, ctx.currentTime, 0.04)
      : param.setValueAtTime(value, ctx.currentTime)
  smooth(gain.gain, volume)
  smooth(filters.snow.gain, snow)
  smooth(filters.terrain.frequency, cutoff)
  const reflect = !dry && volume && !historic() && !(compareEcho() && pass === 'A')
  filters.reflect(reflect ? trees : 0, !!source)
  positionSound(pan, benchView, soundPoint(remote), source ? 0.04 : 0, useHrtf())
}
function init() {
  if (!ctx) {
    ctx = new AudioContext()
    output = gameOutput(ctx)
    const bus = ctx.createGain()
    bus.gain.value = voiceVolume
    bus.connect(output)
    gain = ctx.createGain()
    gain.channelCountMode = 'explicit'
    gain.channelCount = 1
    pan = spatialPanner(ctx)
    filters = voiceFilters(pan)
    gain.connect(filters.snow)
    pan.connect(bus)
  }
  return ctx.resume()
}
function endPass() {
  stopNoise?.()
  stopNoise = null
  if (pitch) {
    pitch.port.postMessage('stop')
    pitch.disconnect()
    pitch = null
  }
  if (source) {
    source.stop()
    source.disconnect()
    source = null
  }
}
function stop() {
  clearTimeout(timer)
  endPass()
  pass = ''
  update()
}
function busyState(value) {
  busy = value
  const out = +distance.value >= voiceRange
  const limit = mode === 'dry' ? voiceRange : (compareWeather()?.range ?? voiceRange)
  el('play').disabled = busy || (!source && +distance.value >= limit)
  el('compare').disabled =
    busy ||
    out ||
    (compareEcho() && (mode === 'dry' || !path.trees)) ||
    ((compareSnow() || compareWeather()) && (mode === 'dry' || +distance.value <= 3))
  el('file').disabled = busy
  reference.disabled = noise.disabled = busy
  record.disabled = busy && !capture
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
    if (compareElf()) await prepareElfVoice(ctx)
    if (noise.checked) layers ??= await loadWorkshop()
    pass = compare ? 'A' : ''
    update()
    current ??= await ctx.decodeAudioData(
      Uint8Array.from(atob('@AUDIO@'), (c) => c.charCodeAt(0)).buffer,
    )
    const playPass = () => {
      source = ctx.createBufferSource()
      source.buffer = current
      const duration = Math.min(current.duration, 8)
      const trim = ctx.createGain()
      source.connect(trim)
      if (compareElf() && pass !== 'A') {
        pitch = elfPitch(ctx)
        trim.connect(pitch)
      }
      const voice = pitch ?? trim
      voice.connect(gain)
      const start = ctx.currentTime + (noise.checked ? 0.55 : 0.14)
      if (noise.checked) {
        const position = () => ({
          metres: +distance.value,
          playback: gain.gain.value * voiceVolume,
        })
        stopNoise = playWorkshop(
          layers,
          output,
          voice,
          start - 0.5,
          duration + 1.35,
          historic() ? null : position,
          useHrtf(),
          listeningWeather(),
        )
      }
      trim.gain.setValueAtTime(1, start + Math.max(0, duration - 0.025))
      trim.gain.linearRampToValueAtTime(0, start + duration)
      update()
      source.start(start, 0, duration)
      timer = setTimeout(
        () => {
          if (pass !== 'A') return stop()
          endPass()
          pass = 'B'
          // Settle the new mix before the clip starts, including complete silence.
          update()
          playPass()
        },
        (start - ctx.currentTime + duration) * 1000 + (compareElf() && !noise.checked ? 420 : 1000),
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
reference.onchange = noise.onchange = stop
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
    event.target.value = ''
  }
}
record.hidden = !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder
function cancelRecording() {
  if (!capture) return
  capture.abort()
  capture = null
  record.textContent = 'Record 3 s'
  record.classList.remove('active')
  busyState(false)
  update()
}
addEventListener('pagehide', cancelRecording)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelRecording()
})
record.onclick = async () => {
  if (capture) return cancelRecording()
  stop()
  const request = new AbortController()
  capture = request
  busyState(true)
  record.textContent = 'Cancel'
  record.classList.add('active')
  el('status').textContent = 'Waiting for microphone permission…'
  try {
    await init()
    const bytes = await recordCall(request.signal, () => {
      el('status').textContent = 'Recording for 3 seconds · Call out now!'
    })
    const clip = await ctx.decodeAudioData(bytes)
    if (capture !== request) return
    cancelRecording()
    if (!clip.getChannelData(0).some((v) => Math.abs(v) > 0.003)) {
      el('status').textContent = 'No voice detected. Check the microphone and try again.'
      return
    }
    current = clip
    el('name').textContent = 'Your call'
  } catch {
    if (capture !== request) return
    cancelRecording()
    el('status').textContent = 'Could not record. Check mic access or choose a clip.'
  }
}
for (const [id, value] of Object.entries(paths))
  el(id).onclick = () => {
    path = value
    pin.value = ''
    update()
  }
for (const id of environments)
  el(id).onclick = () => {
    stop()
    mode = id
    update()
  }
pin.onchange = () => {
  stop()
  if (!pin.value) freePosition()
  const mark = landmarks.find((m) => m.name === pin.value)
  if (mark) {
    path = mark.path
    distance.value = mark.d
    bearing.value = mark.angle
    mode = 'outdoors'
  }
  if (['near', 'close', 'snowfield', 'woodland'].includes(pin.value)) {
    path = pin.value === 'woodland' ? paths.trees : paths.clear
    distance.value = { close: 6, near: 16, snowfield: 40, woodland: 40 }[pin.value]
    bearing.value = pin.value === 'near' ? 38 : 0
    mode = 'outdoors'
  }
  update()
}
function freePosition() {
  if (!Object.values(paths).includes(path)) path = paths.clear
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
if (document.body.hasAttribute('data-elf')) {
  document.title = 'Elf voice · Santa Survivor'
  document.querySelector('h1').textContent = 'Try your elf voice'
  el('intro').textContent =
    'Compare the normal call with Elf voice, five semitones higher. Record a line to hear your own voice both ways.'
  reference.value = 'elf'
  noise.checked = false
  pin.value = 'close'
} else if (document.body.hasAttribute('data-storm')) {
  document.querySelector('h1').textContent = 'Calling through a snowstorm'
  el('intro').textContent =
    'Compare a clear day with a full storm at 16 m. Try 68 m for a faint call or Timber Run summit for the cutoff. Choose Clear vs second storm to hear back-to-back storms.'
  reference.value = 'storm'
  pin.value = 'near'
} else pin.value = 'woodland'
pin.onchange()
