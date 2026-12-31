import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4, PerspectiveCamera } from 'three'
import { snowGainDb, voiceCutoff, voiceObstruction } from '../src/client/forest-acoustics.ts'
import { preferredMic } from '../src/client/microphone.ts'
import {
  earHeight,
  headY,
  listenerView,
  pan,
  soundDistance,
  soundPosition,
  voiceConditions,
  voiceDistance,
  voiceGain,
} from '../src/client/spatial.ts'
import { backgroundDip } from '../src/client/voice-background.ts'
import { voiceRates, voiceStats } from '../src/client/voice-stats.ts'
import { validVoice, type VoiceMessage } from '../src/coop/voice.ts'
import { bedside } from '../src/game/interior.ts'
import { saddleDrop, saddleHeight } from '../src/game/horse.ts'
import { settledSnow } from '../src/game/snowpack.ts'
import { fell, timberById, trunkSize } from '../src/game/timber.ts'
import {
  bench,
  chest,
  fen,
  holly,
  mill,
  pond,
  selectValley,
  split,
  timber,
  wrap,
} from '../src/game/yard.ts'
import { newWorld } from '../src/game/world.ts'

test('prefer a manual mic, then the system default, then a non-virtual fallback', () => {
  const input = (deviceId: string, label: string, groupId = deviceId) =>
    ({ kind: 'audioinput', deviceId, label, groupId }) as const
  const headset = input('headset', 'USB headset')
  const builtin = input('default', 'Default - Laptop microphone')
  const steam = input('steam', 'Steam Streaming Microphone')
  const camera = { ...headset, kind: 'videoinput' } as const
  assert.equal(preferredMic([camera]), undefined)
  assert.equal(preferredMic([camera, headset, builtin]), builtin)
  assert.equal(preferredMic([camera, headset, steam]), headset)
  assert.equal(preferredMic([builtin, headset, steam], 'headset'), headset)
  assert.equal(preferredMic([builtin, headset, steam], 'steam'), steam)
  assert.equal(preferredMic([steam, headset], 'unplugged'), headset)
  assert.equal(preferredMic([steam]), steam)
  for (const label of [
    'Steam Streaming Microphone',
    'CABLE Output (VB-Audio Virtual Cable)',
    'OBS Virtual Microphone',
  ]) {
    const alias = input('default', 'Default - ' + label, 'driver')
    const duplicate = input('communications', 'Communications', 'driver')
    assert.equal(preferredMic([camera, alias, duplicate, headset]), headset)
  }
})

test('voice rates distinguish a stalled direction from counters that are unavailable or stale', () => {
  const before = { at: 10, sent: 85, received: 40 }
  const next = { at: 1210, sent: 85, received: 100, ping: 0.042 }
  assert.deepEqual(voiceRates(next, before), { sent: 0, received: 50, ping: 42 })
  assert.equal(voiceRates(next).sent, undefined)
  assert.equal(voiceRates({ ...next, sent: 4 }, before).sent, undefined)
  assert.equal(voiceRates({ ...next, at: 6010 }, before).received, undefined)
  assert.equal(voiceRates({ at: 1210 }, before).received, undefined)
})

test('only the selected route supplies ping and a failed stats read clears old data', async () => {
  let reads = 0
  const connection = {
    async getStats() {
      if (++reads === 3) throw new Error('stats unavailable')
      return new Map([
        ['send', { type: 'outbound-rtp', packetsSent: 40 * reads }],
        ['receive', { type: 'inbound-rtp', packetsReceived: 50 * reads }],
        ['route', { type: 'transport', selectedCandidatePairId: 'active' }],
        ['unused', { type: 'candidate-pair', currentRoundTripTime: 0.2 }],
        ['active', { type: 'candidate-pair', currentRoundTripTime: 0.012 }],
      ])
    },
  }
  const read = voiceStats(connection)
  assert.equal(read(0), undefined)
  await Promise.resolve()
  assert.equal(read(900)?.ping, 12)
  assert.equal(reads, 1)
  read(1000)
  await Promise.resolve()
  assert.deepEqual(read(1050), { sent: 40, received: 50, ping: 12 })
  read(2000)
  await Promise.resolve()
  assert.equal(read(2400), undefined)
  assert.equal(reads, 3)
})

test('voice has a close conversation zone, a smooth fade and a hard limit', () => {
  assert.equal(voiceGain(0), 1)
  assert.equal(voiceGain(3), 1)
  assert(Math.abs(voiceGain(10) - 0.9) < 0.01)
  assert(Math.abs(voiceGain(20) - 0.7) < 0.01)
  for (let x = 4; x <= 150; x++) assert(voiceGain(x) < voiceGain(x - 1))
  assert(voiceGain(146) > 0.12)
  assert(Math.abs(voiceGain(148) - 0.063) < 0.001)
  assert.equal(voiceGain(150), 0)
  assert.equal(voiceGain(200), 0)
  // No sound through the boundary even for positions only centimetres apart.
  assert.equal(voiceGain(voiceDistance({ x: 150, z: 0 }, { x: 150.01, z: 0 })), 0)
  assert.equal(voiceGain(voiceDistance(bedside, { ...bedside, x: bedside.x + 1 })), 1)
})

test('clear-day calls reach both summits from the workshop', () => {
  const world = newWorld()
  for (const station of [chest, bench, { ...bench, z: bench.z + 1.6 }, mill, wrap]) {
    for (const landmark of [fen, holly]) {
      const metres = voiceDistance(station, landmark)
      const gain = voiceGain(metres)
      if (landmark === fen) assert(gain > 0.25 && gain < 0.35)
      else assert(gain > 0.55 && gain < 0.66)
      const { blocked } = voiceObstruction(station, landmark, world)
      assert(voiceCutoff(metres, blocked, 48000) > 2500)
      assert.equal(voiceGain(voiceDistance(landmark, station)), gain)
    }
    for (const peak of [timber, split]) assert(voiceGain(voiceDistance(station, peak)) > 0.2)
  }
  const water = voiceGain(voiceDistance(bench, pond))
  assert(water > 0.3 && water < 0.31)
})

test('a growing squall cuts off the summits but keeps Wisp Fen within earshot', (t) => {
  // Both summits are over 70 m from the bench on this map.
  selectValley(32)
  t.after(() => selectValley(0))
  const world = newWorld()
  world.phase = 'working'
  world.weather = 'storm'
  world.started = 12000
  world.deadline = world.started + 71000
  const distance = voiceDistance(bench, fen)
  let range = 150,
    gain = voiceGain(68),
    snow = 0
  for (let i = 0; i <= 100; i++) {
    world.now = world.started + (i / 100) * (world.deadline - world.started)
    const air = voiceConditions(world, bench)
    assert.deepEqual(air, voiceConditions(world, fen))
    assert(air.range <= range && air.snow >= snow)
    assert(voiceGain(68, air) <= gain)
    assert.equal(voiceGain(3, air), 1)
    assert.equal(voiceGain(air.range, air), 0)
    assert(voiceGain(air.range - 0.1, air) > 0)
    if (i === 0) assert.equal(voiceGain(distance, air), voiceGain(distance))
    if (i === 31) assert.equal(air.range, 110)
    assert(voiceGain(distance, air) > 0.16)
    if (i >= 62) assert.equal(air.range, 70)
    range = air.range
    gain = voiceGain(68, air)
    snow = air.snow
  }
  const peak = voiceConditions(world, bench)
  for (const summit of [timber, split]) assert.equal(voiceGain(voiceDistance(bench, summit), peak), 0)
  assert(voiceGain(20, peak) < voiceGain(20))
  assert(gain > 0.14 && gain < 0.15)
  assert(voiceGain(69, peak) > 0.07 && voiceGain(69, peak) < 0.08)
  for (let m = 4; m <= 70; m++) assert(voiceGain(m, peak) < voiceGain(m - 1, peak))
  for (const phase of ['clearing', 'siege'] as const) {
    world.phase = phase
    assert.deepEqual(voiceConditions(world, bench), peak)
  }
  assert.equal(voiceConditions(world, bedside).snow, 0)
  assert.equal(voiceGain(10, voiceConditions(world, bedside)), voiceGain(10))
  world.phase = 'tally'
  assert.equal(voiceConditions(world, bench).spatial, false)
  assert.equal(voiceConditions(world, bench).snow, 0)
})

test('voice returns to the clear-day mix as soon as the storm ends, even over deep drifts', () => {
  const world = newWorld()
  world.phase = 'working'
  const clear = voiceConditions(world, bench)
  assert.equal(clear.range, 150)
  assert.equal(clear.snow, 0)
  world.weather = 'storm'
  world.day = 4 // Opening snow has settled away.
  world.now = world.deadline = 100000
  const storm = voiceConditions(world, bench)
  assert.equal(storm.snow, 0.4)
  world.lastStormDay = world.day
  world.day = 5
  assert.equal(settledSnow(world), 1)
  for (const weather of ['sun', 'fog', 'snow'] as const) {
    world.weather = weather
    assert.deepEqual(voiceConditions(world, bench), clear)
  }
  // A consecutive storm starts with peak wind and full drifts.
  world.weather = 'storm'
  world.now = world.started
  const repeat = voiceConditions(world, bench)
  assert.equal(repeat.range, 70)
  assert.equal(repeat.snow, 1)
  // A later storm builds up over the partially settled layer.
  world.day = 7
  assert.deepEqual(voiceConditions(world, bench), clear)
  world.now = world.deadline
  assert(voiceConditions(world, bench).snow > storm.snow)
  assert.equal(voiceConditions(world, bench).range, 70)
})

test('snow on a random map only affects voice once the forecast storm starts', (t) => {
  const world = newWorld()
  world.phase = 'working'
  world.deadline = 100000
  const clear = voiceConditions(world, bench)
  t.after(() => selectValley(0))
  selectValley(7)
  const settled = settledSnow(world)
  assert(settled > 0)
  assert.deepEqual(voiceConditions(world, bench), clear)
  world.weather = 'storm'
  world.stormTiming = { onset: 0.1, peak: 0.7 }
  assert.deepEqual(voiceConditions(world, bench), clear)
  world.now = 40000
  const squall = voiceConditions(world, bench)
  assert(Math.abs(squall.range - 110) < 0.01)
  assert(squall.snow > settled)
})

test('only audible, strong, distant calls make room in the background mix', () => {
  const d = voiceDistance(bench, fen)
  const playback = 0.85 * voiceGain(d)
  assert.equal(backgroundDip(10, 0.5, 0.85), 0)
  assert.equal(backgroundDip(d, 0.01, playback), 0)
  assert.equal(backgroundDip(d, 0.1, 0), 0)
  assert.equal(backgroundDip(150, 0.1, voiceGain(150)), 0)
  assert(backgroundDip(149, 0.1, voiceGain(149)) < 0.04)
  const call = backgroundDip(d, 0.1, playback)
  assert(Math.abs(20 * Math.log10(1 - call) + 1.5) < 0.01)
  assert.equal(backgroundDip(d, 1, 1), call)
  assert.equal(backgroundDip(14, 0.1, 1, 70), 0)
  assert.equal(backgroundDip(32, 0.1, 0.14, 70), call)
  assert.equal(backgroundDip(70, 0.1, 0, 70), 0)
  assert(backgroundDip(d, 0.025, playback) < call)
  assert(backgroundDip(40, 0.1, voiceGain(40)) < call)
})

test('a source between the elf and the chase camera stays behind as the camera moves', () => {
  const me = { x: 0, z: 0 }
  const source = pan({ x: 1, z: 3 })
  const camera = new PerspectiveCamera()
  camera.position.set(2, 4, 7)
  camera.updateMatrixWorld()
  const view = listenerView(new Matrix4(), me, camera.matrixWorld)
  const rear = soundPosition(view, source, true)
  assert(rear.model === 'HRTF' && rear.x > 0 && rear.z > 0.9)
  const stereo = soundPosition(view, source, false)
  assert(stereo.model === 'equalpower' && stereo.x > 0)
  camera.position.set(-1, 1, 0.5)
  camera.updateMatrixWorld()
  listenerView(view, me, camera.matrixWorld)
  assert.deepEqual(soundPosition(view, source, true), rear)
  assert.deepEqual(soundPosition(view, source, false), stereo)
  camera.rotation.y = Math.PI
  camera.updateMatrixWorld()
  listenerView(view, me, camera.matrixWorld)
  const turned = soundPosition(view, source, true)
  assert(turned.x < 0 && turned.z < -0.9)
  assert(soundPosition(view, source, false).x < 0)
})

test('HRTF uses camera tilt and elf head height for terrain, jumps and the saddle', () => {
  const camera = new PerspectiveCamera()
  const me = { x: 0, y: 3, z: 8 }
  const view = listenerView(new Matrix4(), me, camera.matrixWorld)
  const source = pan({ x: 0, z: 4 })
  const cue = soundPosition(view, source, true)
  assert(Math.abs(cue.y + 0.6) < 1e-10 && Math.abs(cue.z + 0.8) < 1e-10)
  assert.equal(soundDistance(me, source.at), 5)
  assert.equal(voiceDistance(me, source.at), voiceDistance(source.at, me))
  assert.equal(voiceDistance(me, source.at), 5)
  assert(soundPosition(view, pan(timber), true).y > 0)
  assert.equal(headY({ ...me, horse: 'front', y: saddleHeight }), saddleHeight + earHeight - saddleDrop)
  camera.rotation.x = -Math.atan2(3, 4)
  camera.updateMatrixWorld()
  listenerView(view, me, camera.matrixWorld)
  const front = soundPosition(view, source, true)
  assert(Math.abs(front.x) < 1e-10 && Math.abs(front.y) < 1e-10 && front.z < -0.999)
  assert(soundPosition(view, pan(source.at, 1, 0, 0), true).y < 0)
})

test('close voices stay stable and a hoof directly under the listener sounds below', () => {
  const view = listenerView(new Matrix4(), { x: 1, z: 3 }, new Matrix4())
  const center = soundPosition(view, undefined, true)
  assert.deepEqual(center, { model: 'equalpower', x: 0, y: 0, z: -1 })
  assert.deepEqual(soundPosition(view, pan({ x: 1, z: 3 }), true), center)
  assert(Math.abs(soundPosition(view, pan({ x: 1.01, z: 3 }), true).x) < 0.01)
  const below = soundPosition(view, pan({ x: 1, z: 3 }, 1, 0, 0), true)
  assert.deepEqual(below, { model: 'HRTF', x: 0, y: -1, z: 0 })
})

test('snow leaves close chat clear and strongly damps calls across the yard', () => {
  assert.equal(snowGainDb(0), 0)
  assert.equal(snowGainDb(3), 0)
  assert(snowGainDb(10) < -9 && snowGainDb(10) > -9.5)
  assert(snowGainDb(20) < -14 && snowGainDb(20) > -14.5)
  for (let d = 4; d <= 70; d++) assert(snowGainDb(d) < snowGainDb(d - 1))
  assert(snowGainDb(40) < -15.8)
  assert(snowGainDb(70) >= -16)
})

test('terrain screens voices in both directions and cutting a tree opens the path', () => {
  const world = newWorld()
  const tree = timberById.get('wood0')!
  const left = { x: tree.x - 4, z: tree.z }
  const right = { x: tree.x + 4, z: tree.z }
  const clear = { blocked: 0, trees: 0 }
  assert.deepEqual(voiceObstruction(left, left, world), clear)
  const trunk = voiceObstruction(left, right, world)
  assert(trunk.blocked > 0.5 && trunk.blocked < 0.7)
  assert(trunk.trees > 0.9 && trunk.trees <= 1)
  assert.deepEqual(trunk, voiceObstruction(right, left, world))
  const z = tree.z + trunkSize(tree.id).radius + 0.2
  const grazing = voiceObstruction({ ...left, z }, { ...right, z }, world)
  assert(grazing.trees > 0 && grazing.trees < trunk.trees)
  const cut = { at: world.now, notch: 0 }
  world.timber[tree.id] = { ...cut, fall: fell(tree, cut, ++world.serial, world.now) }
  assert.deepEqual(voiceObstruction(left, right, world), clear)
  delete world.timber[tree.id]
  world.patches[tree.id] = 0
  assert.deepEqual(voiceObstruction(left, right, world), clear)
  for (const id of timberById.keys()) world.patches[id] = 0
  const north = { x: -56, z: -62 },
    south = { x: -56, z: -32 }
  assert.deepEqual(voiceObstruction(north, south, world), { blocked: 1, trees: 0 })
  assert.deepEqual(voiceObstruction(south, north, world), { blocked: 1, trees: 0 })
  assert.deepEqual(voiceObstruction(bench, holly, world), clear)
})

test('open air preserves nearby speech and progressively softens distant voices', () => {
  for (const rate of [44100, 48000]) {
    assert.equal(voiceCutoff(3, 0, rate), rate / 2)
    assert(voiceCutoff(10, 0, rate) > 7000 && voiceCutoff(10, 0, rate) < 8000)
    assert(voiceCutoff(40, 0, rate) > 3200 && voiceCutoff(40, 0, rate) < 3400)
    assert(voiceCutoff(40, 0.65, rate) < voiceCutoff(40, 0, rate))
    assert(voiceCutoff(30, 0, rate) > voiceCutoff(50, 0, rate))
    assert(voiceCutoff(50, 0, rate) > voiceCutoff(65, 0, rate))
    assert(voiceCutoff(10, 0.6, rate) < 4000)
    assert(voiceCutoff(10, 0.6, rate) > voiceCutoff(60, 0.6, rate))
    assert(voiceCutoff(10, 1, rate) < 1200 && voiceCutoff(10, 1, rate) > 1000)
  }
})

test('only the active voice session accepts directed, audio-only negotiations', () => {
  const to = crypto.randomUUID()
  const hello = {
    type: 'voice',
    id: 'blue',
    session: crypto.randomUUID(),
    kind: 'hello',
  } as const
  const offer: VoiceMessage = {
    ...hello,
    to,
    kind: 'offer',
    attempt: 1,
    value: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',
  }
  assert(validVoice(hello, to))
  assert(validVoice({ ...hello, radio: 123 }, to))
  for (const radio of [0, -3, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert(!validVoice({ ...hello, radio }, to))
  assert(validVoice(hello))
  assert(validVoice({ ...hello, kind: 'bye' }))
  assert(!validVoice({ ...hello, session: 'old' }))
  assert(!validVoice(offer))
  assert(!validVoice({ ...offer, kind: 'ice', value: 'candidate:1 1 udp ...' }))
  assert(!validVoice({ ...offer, kind: 'answer', to: '' }, ''))
  assert(validVoice(offer, to))
  assert(!validVoice(offer, crypto.randomUUID()))
  assert(!validVoice({ ...offer, session: 'old' }, to))
  assert(!validVoice({ ...offer, value: offer.value + 'm=video 9\r\n' }, to))
  assert(!validVoice({ ...offer, value: offer.value + 'a'.repeat(16384) }, to))
  assert(!validVoice({ ...offer, attempt: 0 }, to))
  assert(!validVoice({ ...offer, kind: 'ice' }, to))
  assert(validVoice({ ...offer, kind: 'ice', value: 'candidate:1 1 udp ...' }, to))
})
