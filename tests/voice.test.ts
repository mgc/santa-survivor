import assert from 'node:assert/strict'
import { test } from 'node:test'
import { forestCover, forestImpulse, reflectionGain } from '../src/client/forest-acoustics.ts'
import { stereo, voiceDistance, voiceGain } from '../src/client/spatial.ts'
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

test('voice has a close conversation zone, a smooth fade and a hard limit', () => {
  assert.equal(voiceGain(0), 1)
  assert.equal(voiceGain(3), 1)
  assert(Math.abs(voiceGain(10) - 0.63) < 0.01)
  for (let x = 4; x <= 70; x++) assert(voiceGain(x) < voiceGain(x - 1))
  assert.equal(voiceGain(70), 0)
  assert.equal(voiceGain(200), 0)
  // No sound through the boundary even for positions only centimetres apart.
  assert.equal(voiceGain(voiceDistance({ x: 150, z: 0 }, { x: 150.01, z: 0 })), 0)
  assert.equal(voiceGain(voiceDistance(bedside, { ...bedside, x: bedside.x + 1 })), 1)
})

test('workshop hears faint voices from Wisp Fen and Holly Hollow but none from the ridge', () => {
  for (const station of [chest, bench, mill, wrap]) {
    for (const landmark of [fen, holly]) {
      const gain = voiceGain(voiceDistance(station, landmark))
      assert(gain > 0.05 && gain < 0.1)
      assert.equal(voiceGain(voiceDistance(landmark, station)), gain)
    }
    for (const peak of [timber, split]) assert.equal(voiceGain(voiceDistance(station, peak)), 0)
  }
  const water = voiceGain(voiceDistance(bench, pond))
  assert(water > 0.045 && water < 0.07)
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
  assert(reflectionGain(20, cover) < 0.25)
})

test('snowy forest has sparse early echoes and a quiet, decorrelated midrange tail', () => {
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
      assert.equal(channel.length, rate * 1.5)
      assert.equal(energy(channel, channel, 0, 0.001), 0)
      const ground = energy(channel, channel, 0.001, 0.01)
      assert(ground > 0 && ground < energy(channel, channel, 0.01, 0.03))
      // Compare equal 200 ms windows 600 ms apart after the discrete echoes.
      const ratio = energy(channel, channel, 0.2, 0.4) / energy(channel, channel, 0.8, 1)
      const rt60 = (0.6 * 60) / (10 * Math.log10(ratio))
      assert(rt60 > 1.25 && rt60 < 1.75)
      const late = energy(channel, channel, 0.05, 1.5)
      assert(late * reflectionGain(10, 1) ** 2 < 0.01)
      assert(Math.abs(energy(left, right, 0.05, 1.5)) < late * 0.2)
    }
  }
})

test('only the active voice session accepts directed, audio-only negotiations', () => {
  const to = crypto.randomUUID()
  const hello = { type: 'voice', id: 'blue', session: crypto.randomUUID(), kind: 'hello' } as const
  const offer: VoiceMessage = {
    ...hello,
    to,
    kind: 'offer',
    attempt: 1,
    value: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',
  }
  assert(validVoice(hello, to))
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
