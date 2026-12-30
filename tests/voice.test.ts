import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  forestCover,
  forestImpulse,
  reflectionGain,
  voiceCutoff,
  voiceObstruction,
} from '../src/client/forest-acoustics.ts'
import { preferredMic } from '../src/client/microphone.ts'
import { stereo, voiceDistance, voiceGain } from '../src/client/spatial.ts'
import { backgroundDip } from '../src/client/voice-background.ts'
import { voiceRates, voiceStats } from '../src/client/voice-stats.ts'
import { validVoice, type VoiceMessage } from '../src/coop/voice.ts'
import { bedside } from '../src/game/interior.ts'
import { timberById } from '../src/game/timber.ts'
import {
  bench,
  chest,
  fen,
  holly,
  mill,
  pond,
  spawn,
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
  assert(Math.abs(voiceGain(10) - 0.74) < 0.01)
  assert(Math.abs(voiceGain(20) - 0.43) < 0.01)
  for (let x = 4; x <= 70; x++) assert(voiceGain(x) < voiceGain(x - 1))
  assert.equal(voiceGain(70), 0)
  assert.equal(voiceGain(200), 0)
  // No sound through the boundary even for positions only centimetres apart.
  assert.equal(voiceGain(voiceDistance({ x: 150, z: 0 }, { x: 150.01, z: 0 })), 0)
  assert.equal(voiceGain(voiceDistance(bedside, { ...bedside, x: bedside.x + 1 })), 1)
})

test('valley calls carry across the workshop without crossing either summit', () => {
  const world = newWorld()
  for (const station of [chest, bench, { ...bench, z: bench.z + 1.6 }, mill, wrap]) {
    for (const landmark of [fen, holly]) {
      const metres = voiceDistance(station, landmark)
      const gain = voiceGain(metres)
      assert(gain > 0.14 && gain < 0.2)
      const obstruction = voiceObstruction(station, landmark, world)
      assert(voiceCutoff(metres, obstruction, 48000) > 2500)
      assert.equal(voiceGain(voiceDistance(landmark, station)), gain)
    }
    for (const peak of [timber, split]) assert.equal(voiceGain(voiceDistance(station, peak)), 0)
  }
  const water = voiceGain(voiceDistance(bench, pond))
  assert(water > 0.13 && water < 0.15)
})

test('only audible, strong, distant calls make room in the background mix', () => {
  const d = voiceDistance(bench, fen)
  const playback = 0.85 * voiceGain(d)
  assert.equal(backgroundDip(10, 0.5, 0.85), 0)
  assert.equal(backgroundDip(d, 0.01, playback), 0)
  assert.equal(backgroundDip(d, 0.1, 0), 0)
  assert.equal(backgroundDip(70, 0.1, voiceGain(70)), 0)
  assert(backgroundDip(69, 0.1, voiceGain(69)) < 0.04)
  const call = backgroundDip(d, 0.1, playback)
  assert(Math.abs(20 * Math.log10(1 - call) + 1.5) < 0.01)
  assert.equal(backgroundDip(d, 1, 1), call)
  assert(backgroundDip(d, 0.025, playback) < call)
  assert(backgroundDip(40, 0.1, voiceGain(40)) < call)
})

test('panning follows the camera with a soft centre for passing players', () => {
  const here = { x: 0, z: 0 }
  const there = { x: 4, z: 0 }
  assert.equal(stereo(here, there, [1, 0, 0]), 0.73)
  assert.equal(stereo(here, there, [-1, 0, 0]), -0.73)
  assert.equal(stereo(here, there, [0, 0, 1]), 0)
  assert.equal(stereo(here, here, [1, 0, 0]), 0)
  assert(stereo(here, { x: 0.01, z: 0 }, [1, 0, 0]) < 0.01)
})

test('reflection level follows distance and trees still standing around the listener', () => {
  const world = newWorld()
  const trail = { x: -6.5, z: -28 }
  const cover = forestCover(trail, world)
  assert(cover > forestCover(spawn[0], world))
  for (const id of timberById.keys()) world.patches[id] = 0
  assert.equal(forestCover(trail, world), 0)
  assert(reflectionGain(10, cover) > reflectionGain(10, 0))
  assert(reflectionGain(10, cover) > reflectionGain(1, cover))
  assert(reflectionGain(10, cover) > 0.32)
  assert(reflectionGain(20, cover) < 0.42)
  assert(reflectionGain(20, 0) < 0.1)
})

test('terrain screens voices in both directions and cutting a tree opens the path', () => {
  const world = newWorld()
  const tree = timberById.get('wood0')!
  const left = { x: tree.x - 4, z: tree.z }
  const right = { x: tree.x + 4, z: tree.z }
  assert.equal(voiceObstruction(left, left, world), 0)
  const trunk = voiceObstruction(left, right, world)
  assert(trunk > 0.5 && trunk < 0.7)
  assert.equal(trunk, voiceObstruction(right, left, world))
  world.patches[tree.id] = 0
  assert.equal(voiceObstruction(left, right, world), 0)
  for (const id of timberById.keys()) world.patches[id] = 0
  const north = { x: -55, z: -95 },
    south = { x: -55, z: -65 }
  assert.equal(voiceObstruction(north, south, world), 1)
  assert.equal(voiceObstruction(south, north, world), 1)
  assert.equal(voiceObstruction(bench, holly, world), 0)
})

test('open air preserves nearby speech and progressively softens distant voices', () => {
  for (const rate of [44100, 48000]) {
    assert.equal(voiceCutoff(10, 0, rate), rate / 2)
    assert(voiceCutoff(30, 0, rate) > voiceCutoff(50, 0, rate))
    assert(voiceCutoff(50, 0, rate) > voiceCutoff(65, 0, rate))
    assert(voiceCutoff(10, 0.6, rate) < 4000)
    assert(voiceCutoff(10, 0.6, rate) > voiceCutoff(60, 0.6, rate))
    assert(voiceCutoff(10, 1, rate) < 1200 && voiceCutoff(10, 1, rate) > 1000)
  }
})

test('snow retains stereo width but softens late echoes before the next syllable', () => {
  for (const rate of [44100, 48000]) {
    const left = forestImpulse(rate, 0)
    const right = forestImpulse(rate, 1)
    assert.deepEqual(left, forestImpulse(rate, 0))
    const energy = (a: Float32Array, b: Float32Array, start: number, end: number) => {
      let sum = 0
      for (let i = Math.round(start * rate); i < end * rate; i++) sum += a[i] * b[i]
      return sum
    }
    for (const channel of [left, right]) {
      assert.equal(channel.length, rate * 0.6)
      assert.equal(energy(channel, channel, 0, 0.001), 0)
      const ground = energy(channel, channel, 0.001, 0.01)
      assert(ground > 0 && ground < energy(channel, channel, 0.01, 0.03))
      // Compare equal 100 ms windows 240 ms apart after the discrete echoes.
      const ratio = energy(channel, channel, 0.1, 0.2) / energy(channel, channel, 0.34, 0.44)
      const rt60 = (0.24 * 60) / (10 * Math.log10(ratio))
      assert(rt60 > 0.45 && rt60 < 0.6)
      const late = energy(channel, channel, 0.05, 0.6)
      const reflected = late * reflectionGain(10, 1) ** 2
      assert(reflected > 0.0002 && reflected < 0.0006)
      assert(Math.abs(energy(left, right, 0.05, 0.6)) < late * 0.2)
    }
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
  assert(!validVoice(hello, ''))
  assert(validVoice(offer, to))
  assert(!validVoice(offer, crypto.randomUUID()))
  assert(!validVoice({ ...offer, session: 'old' }, to))
  assert(!validVoice({ ...offer, value: offer.value + 'm=video 9\r\n' }, to))
  assert(!validVoice({ ...offer, value: offer.value + 'a'.repeat(16384) }, to))
  assert(!validVoice({ ...offer, attempt: 0 }, to))
  assert(!validVoice({ ...offer, kind: 'ice' }, to))
  assert(validVoice({ ...offer, kind: 'ice', value: 'candidate:1 1 udp ...' }, to))
})
