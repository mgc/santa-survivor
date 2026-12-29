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
import { gameOutput } from '../../src/audio.ts'
import { elfPitch, prepareElfVoice } from '../../src/client/elf-voice.ts'
import { loadWorkshop, playWorkshop } from './workbench.js'
import { recordCall } from './record.js'
import { previousForest, referenceMix } from './reference.js'
const el = (id) => document.getElementById(id)
const distance = el('distance'),
  bearing = el('bearing')
const pin = el('pin')
const reference = el('reference')
const noise = el('workNoise')
const record = el('record')
const voiceVolume = 0.85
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
const paths = { clear: 0, trees: 0.65, ridge: 1 }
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
  output,
  layers,
  stopNoise,
  capture,
  gain,
  filter,
  pan,
  send,
  reverb,
  reflections,
  pitch,
  source,
  timer,
  pass = '',
  blocked = 0,
  current,
  busy = false
const environments = {
  dry: 'Panning and distance only. Listen for the centre of the voice.',
  yard: 'Snow softens the ground reflection. The surrounding trees are farther away.',
  workshop: 'You’re facing north at the workbench. Try the same call with and without the mill.',
  forest: 'Listen for the short, soft reflections just after the call ends.',
}
const compareElf = () => reference.value === 'elf'
const extendedEcho = () => pass === 'A' && !compareElf()
const playLabel = () => (compareElf() ? 'Play elf' : 'Play')
// Expand the inner rings so the two elves are easy to place at close range.
const radius = (metres) => 185 * Math.sqrt(metres / voiceRange)
function update() {
  const metres = +distance.value,
    angle = +bearing.value,
    theta = (angle * Math.PI) / 180
  const me = { x: 0, z: 0 },
    remote = { x: metres * Math.sin(theta), z: -metres * Math.cos(theta) }
  const dry = mode === 'dry'
  const rate = ctx?.sampleRate ?? 48000
  const cover = mode === 'yard' ? 0 : mode === 'workshop' ? workshop : 1
  const prior = extendedEcho()
    ? referenceMix(reference.value, metres, blocked, pin.value, cover, rate)
    : null
  const volume = prior?.gain ?? voiceGain(metres)
  const cutoff = dry ? rate / 2 : (prior?.cutoff ?? voiceCutoff(metres, blocked, rate))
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
  const [first, second] = compareElf()
    ? ['Normal voice', 'Elf voice']
    : reference.value === 'snow'
      ? ['Long echoes', 'Soft snow']
      : [reference.selectedOptions[0].textContent, 'New mix']
  if (capture) return
  if (!volume) el('status').textContent = 'Silent at ' + voiceRange + ' m and beyond. Move closer.'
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
  smooth(filter.frequency, cutoff)
  smooth(pan.pan, stereo(me, remote, [1, 0, 0]))
  smooth(reflections.gain, dry || !volume || !source ? 0 : 1)
  smooth(send.gain, dry ? 0 : (prior?.send ?? reflectionGain(metres, cover)))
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
    send.disconnect()
    reverb?.disconnect()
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
  el('play').disabled = busy || (!source && out)
  el('compare').disabled = busy || out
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
      // Each pass gets its own impulse so no tail leaks into the other take.
      reverb = forestReverb(ctx, extendedEcho() ? previousForest : undefined)
      send.connect(reverb).connect(reflections)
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
          extendedEcho() && reference.value !== 'snow' ? null : position,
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
  if (pin.value === 'near' || pin.value === 'close') {
    blocked = 0
    distance.value = pin.value === 'close' ? 6 : 16
    bearing.value = pin.value === 'close' ? 0 : 38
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
if (document.body.hasAttribute('data-elf')) {
  document.title = 'Elf voice · Santa Survivor'
  document.querySelector('h1').textContent = 'Try your elf voice'
  el('intro').textContent =
    'Compare the normal call with Elf voice, five semitones higher. Record a line to hear your own voice both ways.'
  reference.value = 'elf'
  noise.checked = false
  pin.value = 'close'
} else pin.value = 'Wisp Fen'
pin.onchange()
