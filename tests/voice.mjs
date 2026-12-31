import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, fit, freeMouse, look, ready, shot, sleep } from './driver.mjs'
import { bedside } from '../src/game/interior.ts'
import { bench, fen, holly, mill, pond, split, timber, tree, wrap } from '../src/game/yard.ts'

// Observe the real game, Automerge workers and RTCPeerConnections. Only the
// microphone hardware is fake. Never request the developer's actual input.
const options = {
  fakeMicrophone: true,
  async prepareContext(ctx) {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone'])
    await ctx.addInitScript((full) => {
      const request = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.mics = []
      window.calls = []
      window.heard = new Set()
      window.statsQueries = 0
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config) {
          if (window.failNextCall) {
            window.failNextCall = false
            throw new DOMException('WebRTC temporarily unavailable', 'NotSupportedError')
          }
          super(config)
          window.calls.push(this)
        }
        getStats(...args) {
          window.statsQueries++
          return super.getStats(...args)
        }
      }
      navigator.mediaDevices.getUserMedia = async (opts) => {
        const stream = await request(opts)
        window.mics.push(stream.getAudioTracks()[0])
        return stream
      }
      // Follow the filtered voice and any tree reflections to the same panner.
      const connect = AudioNode.prototype.connect
      const next = new WeakMap()
      const bursts = new WeakMap()
      AudioNode.prototype.connect = function (other, ...args) {
        if (!next.has(this)) next.set(this, [])
        next.get(this).push(other)
        if (this instanceof AudioBufferSourceNode && other instanceof PannerNode)
          bursts.set(other, this.buffer)
        return connect.call(this, other, ...args)
      }
      const disconnect = AudioNode.prototype.disconnect
      AudioNode.prototype.disconnect = function (...args) {
        const result = disconnect.apply(this, args)
        if (!args.length) next.delete(this)
        else if (args[0] instanceof AudioNode && next.has(this))
          next.set(
            this,
            next.get(this).filter((node) => node !== args[0]),
          )
        return result
      }
      const source = AudioContext.prototype.createMediaStreamSource
      AudioContext.prototype.createMediaStreamSource = function (stream) {
        const node = source.call(this, stream)
        if (!window.mics.includes(stream.getAudioTracks()[0])) {
          const peak = (input) => {
            const meter = this.createAnalyser()
            meter.fftSize = 8192
            const data = new Float32Array(meter.fftSize)
            connect.call(input, meter)
            return () => {
              meter.getFloatTimeDomainData(data)
              return Math.max(...data)
            }
          }
          if (full) {
            const track = stream.getAudioTracks()[0]
            const signal = peak(node)
            const watch = setInterval(() => {
              if (signal() > 0.001) window.heard.add(track.id)
              if (window.heard.has(track.id) || track.readyState === 'ended') clearInterval(watch)
            }, 80)
          }
          queueMicrotask(() => {
            const gain = next.get(node).find((n) => n instanceof GainNode)
            const [snow] = next.get(gain)
            const [filter] = next.get(snow)
            const pan = next.get(filter).find((n) => n instanceof PannerNode)
            const mix = peak(next.get(pan)[0])
            const direct = [gain, snow, pan].every((n) => next.get(n).length === 1)
            if (!direct || snow.type !== 'peaking' || filter.type !== 'lowpass')
              throw Error('Expected a filtered voice path through one panner')
            const reflection = () => {
              const band = next.get(filter)?.find((n) => n.type === 'bandpass')
              if (!band) return 0
              const [early, late] = next.get(band)
              const [sum] = next.get(early)
              const [half] = next.get(late)
              if (
                band.frequency.value !== 1000 ||
                Math.abs(early.delayTime.value - 0.029) > 0.0001 ||
                Math.abs(late.delayTime.value - 0.068) > 0.0001 ||
                half.gain.value !== 0.5 ||
                next.get(half)[0] !== sum ||
                next.get(sum)[0] !== pan
              )
                throw Error('Expected two quiet tree reflections through the voice panner')
              return sum.gain.value
            }
            window.squelch = () => {
              const clip = bursts.get(pan)
              const samples = clip.getChannelData(0)
              return {
                duration: clip.duration,
                rms: Math.sqrt(samples.reduce((n, x) => n + x * x, 0) / samples.length),
                peak: samples.reduce((n, x) => Math.max(n, Math.abs(x)), 0),
              }
            }
            // The radio uses a second mono path to this same panner.
            window.sampleRadio = () => {
              const gate = next.get(node).find((n) => n !== gain && n instanceof GainNode)
              if (!gate) return
              const [high] = next.get(gate)
              const [presence] = next.get(high)
              const [drive] = next.get(presence)
              const [low] = next.get(drive)
              return {
                gain: gate.gain.value,
                band: [high.frequency.value, low.frequency.value],
                presence: presence.gain.value,
                // Response to a 1/16 amplitude input on a [-1, 1] curve.
                drive: drive.curve[Math.round(((drive.curve.length - 1) * 17) / 32)],
                shaped: drive instanceof WaveShaperNode && next.get(low).includes(pan),
              }
            }
            window.sampleVoice = () => ({
              gain: gain.gain.value,
              cutoff: filter.frequency.value,
              pan: pan.positionX.value,
              depth: pan.positionZ.value,
              model: pan.panningModel,
              rolloff: pan.rolloffFactor,
              snow: snow.gain.value,
              reflection: reflection(),
              peak: mix(),
            })
          })
        }
        return node
      }
    }, process.env.VOICE_FULL === '1')
  },
}
const game = await browserGame()
const d = await driver(game, options)
const connected = (page) =>
  page.waitForFunction(() => window.calls.at(-1)?.connectionState === 'connected', null, {
    timeout: 18000,
  })
const sound = (page) => page.waitForFunction(() => window.sampleVoice?.().peak > 0.002)
const quiet = async (page, settle = 550) => {
  await sleep(settle)
  for (let i = 0; i < 15; i++) {
    assert((await page.evaluate(() => window.sampleVoice().peak)) < 0.001)
    await sleep(75)
  }
}
try {
  const [red, blue] = await d.pair()
  const a = red.page,
    b = blue.page
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  assert(await a.isHidden('#voice-reminder'))
  assert(await b.isHidden('#voice-reminder'))
  await shot(red, 'lobby')
  await a.click('#voice')
  const tips = a.locator('#voice-settings + p:has(+ .voice-privacy)')
  assert.match(await tips.innerText(), /150 m.*cabin door\.\s+Hold T with a Walkie Talkie/)
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'true')
  await shot(red, 'default')
  // Changing the effect alone must never request mic access.
  await a.click('#voice-elf')
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'false')
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  await shot(red, 'off')
  await a.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = async () => {
      media.getUserMedia = allow
      throw new DOMException('Blocked', 'NotAllowedError')
    }
  })
  await a.click('[data-voice=open]')
  await a.locator('#voice-status').filter({ hasText: 'Microphone blocked' }).waitFor()
  assert.equal(await a.isVisible('#voice-settings'), false)
  await a.click('[data-voice=listen]')
  await a.waitForSelector('#voice-settings')
  assert.equal(await a.isVisible('#voice-input'), false)
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  await b.bringToFront()
  await b.locator('#voice-reminder').filter({ hasText: 'Press Y to join' }).waitFor({ timeout: 8000 })
  await b.waitForSelector('#voice.inviting')
  assert.deepEqual(await b.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  assert(await a.isHidden('#voice-reminder'))
  await shot(blue, 'invite')
  const caller = red.id < blue.id ? a : b
  await caller.evaluate(() => {
    window.failNextCall = true
  })
  await b.keyboard.press('y')
  assert(await b.isHidden('#voice-reminder'))
  assert.equal(await b.locator('#voice.inviting').count(), 0)
  // Blue's first call uses the default effect without touching the switch.
  await b.waitForSelector('#voice-elf[aria-checked=true]')
  assert.equal(await b.evaluate(() => window.mics.length), 0)
  await b.click('[data-voice=push]')
  await caller.locator('#voice-crew small').filter({ hasText: 'Retrying' }).waitFor()
  await Promise.all([connected(a), connected(b)])
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  assert.deepEqual(
    await b.evaluate(() => window.calls[0].getConfiguration().iceServers.flatMap((s) => s.urls)),
    ['stun:stun.cloudflare.com:3478'],
  )
  await a.locator('#voice-crew small').filter({ hasText: 'Connected' }).waitFor()
  assert.equal(await b.innerText('#voice-db'), 'Muted')
  assert.equal(
    await b.textContent('#voice-device option:checked'),
    await b.evaluate(() => window.mics[0].label),
  )
  await b.locator('.voice-link').filter({ hasText: 'Send muted' }).waitFor()
  assert(
    await b.evaluate(() => {
      window.elfTrack = window.calls[0].getSenders()[0].track
      return window.elfTrack !== window.mics[0] && !window.elfTrack.enabled
    }),
  )
  await b.keyboard.down('t')
  assert(await b.evaluate(() => window.elfTrack.enabled))
  await b.waitForFunction(() => Number(document.querySelector('#voice-level').ariaValueNow) > -40)
  await b
    .locator('.voice-link')
    .filter({ hasText: /Send [1-9]\d* pkt\/s/ })
    .waitFor()
  await a
    .locator('.voice-link')
    .filter({ hasText: /Receive [1-9]\d* pkt\/s/ })
    .waitFor()
  await b.waitForFunction(() => Number(document.querySelector('#voice-level').ariaValueNow) > -40)
  await shot(blue, 'mic')
  await b.keyboard.up('t')
  assert.equal(await b.innerText('#voice-db'), 'Muted')
  assert.equal(await b.evaluate(() => window.elfTrack.enabled), false)
  await quiet(a)
  const saved = await game.room.repo.find(new URL(a.url()).hash.slice(1))
  assert.doesNotMatch(
    JSON.stringify(saved.doc()),
    /"voice"|candidate:|a=fingerprint:|Fake Default Audio/,
  )
  await shot(red, 'listen')
  await b.keyboard.press('x')
  const polls = await b.evaluate(() => window.statsQueries)
  await b.keyboard.down('t')
  await sound(a)
  assert.equal(await a.evaluate(() => window.sampleVoice().snow), 0)
  await a.waitForSelector('#voice-crew .positive')
  await shot(red, 'talk')
  await b.keyboard.up('t')
  await quiet(a)
  assert.equal(await b.evaluate(() => window.statsQueries), polls)
  await b.keyboard.down('t')
  await sound(a)
  await b.evaluate(() => dispatchEvent(new Event('blur')))
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await b.keyboard.up('t')
  console.log('Listen only requires no mic. Holding T sends audio. Key release and blur mute it.')
  await b.keyboard.press('y')
  await b.click('[data-voice=open]')
  await sound(a)
  // Return to the original microphone in place and release the processed track.
  await b.click('#voice-elf')
  await b.waitForFunction(() => window.calls[0].getSenders()[0].track === window.mics[0])
  assert.equal(await b.evaluate(() => window.elfTrack.readyState), 'ended')
  await sound(a)
  await a.click('#voice-crew button')
  await quiet(a)
  await a.locator('#voice-crew small').filter({ hasText: 'Audio in · Muted' }).waitFor()
  await shot(red, 'muted')
  await a.click('#voice-crew button')
  await sound(a)
  await a.locator('#voice-volume').press('Home')
  await quiet(a)
  assert.match(await a.innerText('#voice-status'), /volume is zero/)
  await a.locator('#voice-volume').press('End')
  await sound(a)
  await a.keyboard.press('y')
  await a.keyboard.press('n')
  await a.keyboard.press('y')
  await a.locator('#voice-status').filter({ hasText: 'Sound is off' }).waitFor()
  await a.locator('#voice-crew small').filter({ hasText: 'Audio in · Muted' }).waitFor()
  await a.keyboard.press('y')
  await a.keyboard.press('n')
  await a.keyboard.press('y')
  await b.keyboard.press('t')
  await quiet(a)
  await b.click('#voice-mute')
  await sound(a)
  await a.setViewportSize({ width: 320, height: 640 })
  await fit(red, ['#voice-dialog', '#voice-crew', '#voice-leave'])
  await shot(red, 'narrow')
  await a.setViewportSize({ width: 1280, height: 720 })
  await a.keyboard.press('Escape')
  await b.keyboard.press('y')
  await ready(d.crew)
  await sound(a)
  await a.waitForFunction(() => Math.abs(window.sampleVoice().pan) > 0.1)
  const voice = await a.evaluate(() => window.sampleVoice())
  assert.equal(voice.model, 'HRTF')
  assert.equal(voice.rolloff, 0)
  assert(voice.depth < 0)
  await a.keyboard.press('h')
  await a.waitForSelector('[data-hrtf][aria-checked=true]')
  await shot(red, 'hrtf-controls')
  for (const model of ['equalpower', 'HRTF']) {
    await a.click('[data-hrtf]')
    await a.waitForFunction((model) => window.sampleVoice().model === model, model)
    await sound(a)
    assert.equal(await b.evaluate(() => window.sampleVoice().model), 'HRTF')
  }
  await a.keyboard.press('h')
  await shot(red, 'yard')
  console.log('Open mic, individual mute, two-way connection and shift transition OK.')
  await a.keyboard.press('y')
  await a.click('[data-voice=open]')
  await sound(b)
  // The same WebRTC connection can work in just one direction. Remove
  // Red's sender while keeping its local input and Blue's sender live.
  await a.evaluate(() => window.calls.at(-1).getSenders()[0].replaceTrack(null))
  await a.locator('.voice-link').filter({ hasText: 'No mic track' }).waitFor()
  // This part of the test is outdoors. Allow the 0.6 s impulse and the
  // analyser window to drain, then check a full fake-mic pulse interval.
  await quiet(b, 1750)
  await sound(a)
  await a.evaluate(() => window.calls.at(-1).getSenders()[0].replaceTrack(window.mics[0]))
  await sound(b)
  // Chromium's fake capture device exposes multiple working inputs. Changing
  // devices must not unmute a muted player or renegotiate the connection.
  await a.keyboard.press('t')
  await a.click('#voice-elf')
  await a.waitForSelector('#voice-elf[aria-checked=true]')
  await a.waitForFunction(() => window.calls[0].getSenders()[0].track !== window.mics[0])
  assert(
    await a.evaluate(() => {
      window.elfTrack = window.calls[0].getSenders()[0].track
      return !window.elfTrack.enabled && !window.mics[0].enabled
    }),
  )
  const device = a.locator('#voice-device')
  await a.waitForFunction(() => !document.querySelector('#voice-device').disabled)
  await a.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = async () => {
      media.getUserMedia = allow
      throw new DOMException('Gone', 'NotFoundError')
    }
  })
  await device.selectOption({ index: 1 })
  await a.locator('#voice-status').filter({ hasText: 'previous microphone' }).waitFor()
  assert.equal(await a.evaluate(() => window.mics[0].readyState), 'live')
  assert.equal(await a.evaluate(() => window.elfTrack.readyState), 'live')
  assert.equal(
    await device.inputValue(),
    await a.evaluate(() => window.mics[0].getSettings().deviceId),
  )
  const [selected] = await device.selectOption({ index: 1 })
  await a.waitForFunction(() => window.mics[0].readyState === 'ended')
  assert.equal(await device.inputValue(), selected)
  assert.equal(await a.evaluate(() => window.mics[1].enabled), false)
  await a.waitForFunction(() => {
    const next = window.calls[0].getSenders()[0].track
    return (
      window.elfTrack.readyState === 'ended' &&
      next?.readyState === 'live' &&
      next !== window.mics[1] &&
      !next.enabled
    )
  })
  await quiet(b, 1750)
  await a.keyboard.press('t')
  await sound(b)
  await a.setViewportSize({ width: 320, height: 640 })
  await fit(red, ['#voice-elf', '#voice-device', '#voice-level', '.voice-link', '#voice-leave'])
  await shot(red, 'mic-narrow')
  await a.setViewportSize({ width: 1280, height: 720 })
  await a.click('[data-voice=listen]')
  assert(await a.evaluate(() => window.mics.every((m) => m.readyState === 'ended')))
  assert.equal(await a.locator('#voice-device option').count(), 0)
  await a.waitForFunction(() => !window.calls.at(-1).getSenders()[0].track)
  await quiet(b, 1750)
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  await a.click('#voice-leave')
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'true')
  await b.waitForFunction(() => window.calls.every((c) => c.connectionState === 'closed'))
  await a.click('[data-voice=push]')
  await a.waitForSelector('#voice-input')
  assert.equal(await device.inputValue(), selected)
  assert.equal(await a.evaluate(() => window.mics.at(-1).enabled), false)
  await sound(a)
  await a.click('[data-voice=listen]')
  assert(await a.evaluate(() => window.mics.every((m) => m.readyState === 'ended')))
  await b.waitForFunction(() => window.calls.length === 2)
  await Promise.all([connected(a), connected(b)])
  await sound(a)
  // The network adapter reconnects a dropped seat. Voice must tear down
  // the previous call and join again without another microphone prompt.
  game.room.sockets[1].terminate()
  await b.waitForFunction(() => window.calls[1].connectionState === 'closed')
  await b.waitForFunction(() => window.calls.length >= 3, null, { timeout: 18000 })
  await Promise.all([connected(a), connected(b)])
  await sound(a)
  assert.equal(await b.evaluate(() => window.mics.length), 1)
  await b.keyboard.press('h')
  await b.locator('[data-voice-menu]').getByText('Mic on').waitFor()
  await b.click('[data-voice-menu]')
  await b.click('#voice-leave')
  assert.equal(await b.evaluate(() => window.mics[0].readyState), 'ended')
  assert.equal(await b.getAttribute('#voice-elf', 'aria-checked'), 'false')
  // Closing the dialog must invalidate a still-pending permission prompt.
  await b.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = (opts) =>
      new Promise((resolve) => {
        window.grantLate = () => resolve(allow(opts))
      })
  })
  await b.click('[data-voice=open]')
  await b.waitForFunction(() => !!window.grantLate)
  await b.keyboard.press('Escape')
  await b.evaluate(() => window.grantLate())
  await b.waitForFunction(() => window.mics[1]?.readyState === 'ended')
  // Both switches persist, but a reload never joins voice.
  for (const value of ['false', 'true']) {
    if (value === 'true') await b.click('#voice-elf')
    assert.equal(await b.evaluate(() => localStorage.getItem('santa-survivor:elf-voice')), value)
    if (await b.isVisible('#voice-dialog')) await b.keyboard.press('Escape')
    if (!(await b.isVisible('[data-hrtf]'))) await b.keyboard.press('h')
    await b.click('[data-hrtf]')
    await b.reload()
    await b.waitForSelector('#play:visible', { timeout: 27000 })
    await b.keyboard.press('h')
    await b.waitForSelector('[data-hrtf][aria-checked=' + value + ']')
    await b.keyboard.press('h')
    await b.keyboard.press('y')
    await b.waitForSelector('#voice-dialog[open]')
    assert.equal(await b.getAttribute('#voice-elf', 'aria-checked'), value)
    assert.deepEqual(await b.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  }
  assert.deepEqual(d.errors, [])
  console.log(
    'Mic replacement, reconnect, permission cancellation and saved Elf voice and HRTF choices OK.',
  )
} catch (e) {
  for (const a of d.crew) {
    console.log(
      await a.page
        .evaluate(() => ({
          hidden: document.hidden,
          mics: window.mics.map((m) => [m.enabled, m.readyState]),
          status: document.querySelector('#voice-status')?.textContent,
          calls: window.calls.map((c) => [
            c.signalingState,
            c.connectionState,
            c.iceConnectionState,
          ]),
          audio: window.sampleVoice?.(),
        }))
        .catch(() => {}),
    )
    await shot(a, 'failed-' + a.i).catch(() => {})
  }
  throw e
} finally {
  await d.browser.close()
  await game.close()
}

// Position the two real peers on either side of range and room boundaries.
// The same generated valley used for the distance table in docs/voice.md.
const staged = await browserGame({ staged: true, mapSeed: 32 })
const scene = await driver(staged, { ...options, audio: true })
try {
  const [red, blue] = await scene.pair()
  const a = red.page,
    b = blue.page
  await ready(scene.crew)
  for (const page of [a, b]) {
    await page.keyboard.press('y')
    await page.click(page === a ? '[data-voice=listen]' : '[data-voice=open]')
    await page.waitForSelector('#voice-settings')
    await page.keyboard.press('y')
  }
  await Promise.all([connected(a), connected(b)])
  const sending = (active) =>
    b.waitForFunction((active) => !!window.calls[0]?.getSenders()[0]?.track === active, active)
  await sending(true)
  await sound(a)
  await a.waitForFunction(() => window.sampleVoice().gain > 0.98)
  const clearing = await a.evaluate(() => window.sampleVoice())
  assert.equal(clearing.snow, 0)
  assert.equal(clearing.reflection, 0)
  await a.waitForFunction(() => window.mixer('forest')?.at(-2) === 1)
  staged.room.pose(0, -14, -28)
  staged.room.pose(1, -14, -38)
  await a.waitForFunction(() => {
    const { gain, snow, cutoff } = window.sampleVoice()
    return gain > 0.89 && gain < 0.91 && snow < -9 && snow > -10 && cutoff > 7000 && cutoff < 8000
  })
  await shot(red, 'forest')
  // Stand directly in front of the workbench and call from the map pins.
  staged.room.pose(0, bench.x, bench.z + 1.6)
  const move = async (mark) => {
    staged.room.pose(1, mark.x, mark.z)
    await agree(scene.crew, (p) => dist(p.s.players[blue.id], mark) < 1.5)
  }
  for (const [mark, level] of [
    [holly, 0.263],
    [fen, 0.426],
    [pond, 0.402],
  ]) {
    await move(mark)
    await a.waitForFunction(
      ({ x, level }) => {
        const { gain, peak, pan, cutoff, snow } = window.sampleVoice()
        return (
          Math.abs(gain - level) < 0.01 &&
          peak > 0.001 &&
          pan * x > 0 &&
          snow < -15.8 &&
          cutoff > 2500 &&
          cutoff < 3400
        )
      },
      { x: mark.x, level },
    )
    await sending(true)
    // Only the line to Holly Hollow crosses standing trunks here.
    if (mark !== holly) await a.waitForFunction(() => window.sampleVoice().reflection === 0)
    else
      await a.waitForFunction(() => {
        const { reflection } = window.sampleVoice()
        return reflection > 0.07 && reflection < 0.08
      })
    if (mark === fen) {
      // Only the listener should hear the background ease back. Even an
      // active remote microphone must stop affecting it when muted here.
      await a.waitForFunction(() => window.mixer('forest').at(-2) < 0.95)
      assert((await a.evaluate(() => window.mixer('forest').at(-2))) >= 0.84)
      assert.equal(await b.evaluate(() => window.mixer('forest').at(-2)), 1)
      await a.keyboard.press('y')
      await a.click('#voice-crew button')
      await a.waitForFunction(() => window.mixer('forest').at(-2) > 0.99)
      assert.equal(await a.evaluate(() => window.sampleVoice().reflection), 0)
      await a.click('#voice-crew button')
      await a.waitForFunction(() => window.mixer('forest').at(-2) < 0.95)
      await a.keyboard.press('y')
    }
  }
  // Across the valley diagonal, move through the final 4 m fade.
  const room = staged.room
  const farCorner = { x: -53, z: -82 }
  room.pose(0, 48, 34)
  await move({ x: -50, z: -74 }) // 146 m including elevation
  await a.waitForFunction(() => {
    const { gain, peak } = window.sampleVoice()
    return gain > 0.12 && gain < 0.14 && peak > 0.001
  })
  await move({ x: -53, z: -74 }) // 148 m
  await a.waitForFunction(() => {
    const { gain, peak } = window.sampleVoice()
    return gain > 0.05 && gain < 0.08 && peak > 0.001
  })
  await move(farCorner)
  await sending(false)
  await quiet(a)
  assert.equal(await a.evaluate(() => window.sampleVoice().reflection), 0)
  assert((await a.evaluate(() => window.mixer('forest').at(-2))) > 0.98)
  await a.keyboard.press('y')
  await a.locator('#voice-crew small').filter({ hasText: 'Out of range' }).waitFor()
  assert.match(await a.innerText('.voice-link'), /m away · Audio paused/)
  await a.keyboard.press('y')
  // Both summits are now in reach until the storm closes in.
  room.pose(0, bench.x, bench.z + 1.6)
  for (const summit of [split, timber]) {
    await move(summit)
    await sending(true)
    await sound(a)
  }
  room.change((s) => {
    s.day = 2
    s.weather = 'storm'
    s.started = s.now - 210000
    s.deadline = s.now + 90000
  })
  await sending(false)
  await quiet(a)
  assert.equal(await a.evaluate(() => window.sampleVoice().reflection), 0)
  assert((await a.evaluate(() => window.mixer('forest').at(-2))) > 0.98)
  await a.keyboard.press('y')
  await a.locator('#voice-crew small').filter({ hasText: 'Out of range' }).waitFor()
  await a.locator('#voice-range').filter({ hasText: '70 m' }).waitFor()
  await shot(red, 'storm-summit')
  await a.keyboard.press('y')

  // A level line across the valley reaches the two-metre storm fade.
  room.pose(0, -36, 11)
  const across = (metres) => move({ x: -36 + metres, z: 11 })
  await across(68)
  await sending(true)
  await a.waitForFunction(() => {
    const { gain, snow, cutoff, peak } = window.sampleVoice()
    return gain > 0.14 && gain < 0.15 && snow < -18 && cutoff < 2800 && peak > 0.001
  })
  await a.waitForFunction(() => window.mixer('forest').at(-2) < 0.95)
  await across(69)
  await a.waitForFunction(() => {
    const { gain, peak } = window.sampleVoice()
    return gain > 0.065 && gain < 0.08 && peak > 0.001
  })
  await across(70)
  await sending(false)
  await quiet(a)
  assert((await a.evaluate(() => window.mixer('forest').at(-2))) > 0.98)
  room.pose(0, -19, 13)
  await move({ x: -9, z: 13 })
  await sending(true)
  await a.waitForFunction(() => {
    const { gain, snow, cutoff } = window.sampleVoice()
    return gain > 0.82 && gain < 0.84 && snow < -12 && cutoff < 5400 && cutoff > 4500
  })
  room.change((s) => {
    s.day = 3
    s.weather = 'sun'
    s.lastStormDay = 2
    s.started = s.now
    s.deadline = s.now + 300000
  })
  await a.waitForFunction(() => {
    const { gain, snow, cutoff, peak } = window.sampleVoice()
    return gain > 0.89 && Math.abs(snow + 9.3) < 0.2 && cutoff > 7300 && peak > 0.001
  })
  await move({ x: 11, z: 13 })
  await a.waitForFunction(() => {
    const { gain, snow, cutoff, peak } = window.sampleVoice()
    return (
      gain > 0.53 &&
      gain < 0.55 &&
      Math.abs(snow + 15.45) < 0.2 &&
      cutoff > 3400 &&
      cutoff < 3500 &&
      peak > 0.001
    )
  })
  await a.keyboard.press('y')
  await a.locator('#voice-range').filter({ hasText: '150 m' }).waitFor()
  await a.keyboard.press('y')
  await move({ x: -17, z: 13 })
  await a.waitForFunction(
    () => window.sampleVoice().gain > 0.99 && window.sampleVoice().snow > -0.1,
  )
  await sound(a)
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  console.log('Clear-day 150 m range, storm cutoff at 70 m and speech over deep drifts OK.')
  staged.room.pose(0, bedside.x, bedside.z)
  await sending(false)
  await quiet(a)
  await a.keyboard.press('y')
  await a.locator('.voice-link').filter({ hasText: 'Cabin door' }).waitFor()
  await a.keyboard.press('y')
  staged.room.pose(1, bedside.x + 2, bedside.z)
  await sending(true)
  await sound(a)
  await a.waitForFunction(
    () => Math.abs(window.sampleVoice().snow) < 0.001 && window.sampleVoice().cutoff > 18000,
  )
  assert.equal(await a.evaluate(() => window.sampleVoice().reflection), 0)
  console.log(
    'Nearby speech, snow damping, tree reflections, range cutoff and cabin separation OK.',
  )

  // Build the pair in the real mill and pick up one on each peer.
  await freeMouse(red)
  room.pose(0, mill.x - 0.68, mill.z + 1.65)
  room.pose(1, mill.x + 0.68, mill.z + 1.65)
  await agree(scene.crew, (p) => dist(p.p, mill) < 2)
  // The cabin exit fades to black and temporarily blocks station input.
  await a.locator('#prompt').filter({ hasText: 'Magic Mill' }).waitFor()
  await a.locator('#voice').click({ trial: true })
  await Promise.all([look(red, 0), look(blue, 0)])
  await a.keyboard.press('Tab')
  await a.waitForSelector('[data-queue="car"]')
  const radio = a.locator('[data-queue="walkieTalkie"]')
  assert.equal(await radio.count(), 0)
  room.change((s) => {
    s.day = 4
    s.owned.push('pickaxe', 'mechanical', 'electronic')
    s.orders = [{ day: s.day, kind: 'walkieTalkie', qty: 2, done: 0 }]
    s.stock.ore = s.stock.stick = 8
    s.stock.wisp = 2
    s.players[blue.id].pack[1] = { kind: 'axe', id: ++s.serial }
    s.enemies = []
  })
  await radio.waitFor()
  assert.match(await radio.locator('..').innerText(), /4 sticks \+ 4 ore \+ 1 wisp each/)
  await a.click('[data-quantity="1"]')
  await radio.filter({ hasText: 'Queue ×2' }).waitFor()
  await shot(red, 'radio-recipe')
  await radio.click()
  await agree(scene.crew, (p) => p.s.mill.running?.kind === 'walkieTalkie')
  room.advance(14100)
  await agree(scene.crew, (p) => p.s.mill.output.length === 2)
  await shot(blue, 'radio-chute')
  for (const elf of scene.crew) {
    await elf.page.locator('#prompt').filter({ hasText: 'Take Walkie Talkie' }).waitFor()
    await elf.page.keyboard.press('e')
    await agree(scene.crew, (p) => p.s.players[elf.id].hand?.kind === 'walkieTalkie')
  }
  const receiver = red.p.hand.id
  const transmitter = blue.p.hand.id
  assert.notEqual(receiver, transmitter)
  assert.equal(red.s.stock.ore + red.s.stock.stick + red.s.stock.wisp, 0)
  // Listen only stays private. Even at arm's length we should hear one
  // filtered voice, with no second copy through the outdoor filters.
  await a.keyboard.press('t')
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  await b.keyboard.down('t')
  await a.waitForFunction(() => {
    const dry = window.sampleVoice()
    return (
      window.sampleRadio?.()?.gain > 0.99 &&
      dry.gain < 0.001 &&
      dry.reflection === 0 &&
      Math.abs(dry.snow) < 0.001
    )
  })
  assert.equal(await a.evaluate(() => window.sampleVoice().model), 'equalpower')
  const opening = await a.evaluate(() => window.squelch())
  assert(opening.duration < 0.11 && opening.rms > 0.06 && opening.peak < 0.5)
  // A mid-call swap should keep the same transmitter and receiver.
  await b.keyboard.press('2')
  await a.keyboard.press('1')
  await agree(
    scene.crew,
    ({ s }) =>
      s.players[red.id].pack[0]?.id === receiver &&
      s.players[blue.id].pack[1]?.id === transmitter &&
      s.players[blue.id].hand?.kind === 'axe',
  )
  await b.locator('#slots span[title="Walkie Talkie"] svg').waitFor()
  await b.locator('#context').filter({ hasText: 'to broadcast' }).waitFor()
  await b.waitForSelector('#voice.broadcasting')
  assert((await a.evaluate(() => window.sampleRadio().gain)) > 0.99)
  await b.keyboard.up('t')
  await a.waitForFunction(
    () => window.sampleRadio().gain < 0.001 && window.sampleVoice().gain > 0.99,
  )
  const closing = await a.evaluate(() => window.squelch())
  assert(closing.duration > 2 * opening.duration && closing.duration < 0.3)
  assert(closing.rms > opening.rms && closing.peak < 0.5)
  await sound(a)
  room.pose(0, 48, 34)
  await move(farCorner)
  // Open mic never broadcasts by itself, even when both elves have sets.
  await sending(false)
  await quiet(a, 1150)
  await b.keyboard.down('t')
  await b.waitForSelector('#voice.broadcasting')
  await sending(true)
  await a.waitForFunction(() => window.sampleRadio?.()?.gain > 0.99)
  await sleep(400) // Past the opening squelch and analyser window.
  await sound(a)
  const signal = await a.evaluate(() => window.sampleRadio())
  assert(signal.shaped)
  assert.deepEqual(signal.band, [685, 2420])
  assert(signal.presence >= 8 && signal.drive > 0.16)
  assert((await a.evaluate(() => window.sampleVoice().gain)) < 0.001)
  await shot(blue, 'radio-on-air')
  await a.keyboard.press('y')
  await a.locator('#voice-crew small').filter({ hasText: 'Radio in' }).waitFor()
  await shot(red, 'radio-listener')
  await a.click('#voice-crew button')
  await quiet(a)
  await a.click('#voice-crew button')
  await a.keyboard.press('y')
  await sound(a)
  // Set the receiver on the snow. Walk away from it without releasing T.
  await a.keyboard.press('1')
  await agree(scene.crew, (p) => p.s.players[red.id].hand?.id === receiver)
  await a.keyboard.press('x')
  await agree(scene.crew, (p) => p.s.dropped.some((d) => d.item.id === receiver))
  const drop = red.s.dropped.find((d) => d.item.id === receiver)
  await sleep(500)
  await sound(a)
  // It lands at our own feet. Check its direction once we're 1.4 m away.
  room.pose(0, bedside.x, bedside.z)
  await sending(false)
  await a.waitForFunction(() => window.sampleRadio().gain < 0.001)
  await quiet(a)
  room.pose(0, drop.x, drop.z + 1.4)
  await sending(true)
  await a.waitForFunction(
    () => window.sampleRadio().gain > 0.99 && window.sampleVoice().model === 'HRTF',
  )
  await sound(a)
  await b.keyboard.up('t')
  await sending(false)
  await quiet(a)
  assert(await b.evaluate(() => window.mics[0].enabled))
  assert.equal(await b.evaluate(() => window.calls.length), 1)

  // A press can make a single call from a locally muted open mic.
  // Releasing the key must not leave that microphone on.
  await b.keyboard.press('y')
  await b.click('#voice-mute')
  await b.keyboard.press('y')
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await b.keyboard.down('t')
  await sending(true)
  await sound(a)
  await b.keyboard.up('t')
  await sending(false)
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await quiet(a)

  // Red picks up the set again. A late arrival in listen-only mode
  // should hear Blue through Red's radio, with no set or mic of their own.
  await look(red, 0)
  await a.keyboard.press('e')
  await agree(scene.crew, (p) => p.s.players[red.id].hand?.id === receiver)
  await a.keyboard.press('3')
  await agree(scene.crew, (p) => p.s.players[red.id].pack[2]?.id === receiver)
  const green = await scene.open(a.url(), 2, 820, 580)
  const c = green.page
  await c.waitForSelector('#play:visible')
  await c.waitForSelector('#voice-reminder', { timeout: 8000 })
  assert.deepEqual(await c.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  await shot(green, 'join-working')
  await c.locator('#voice-reminder').waitFor({ state: 'hidden', timeout: 7000 })
  // Another heartbeat must not restart the invitation.
  await sleep(2200)
  assert(await c.isHidden('#voice-reminder'))
  assert.equal(await c.locator('#voice.inviting').count(), 0)
  room.pose(2, red.p.x + 2, red.p.z)
  await agree(scene.crew, (p) => dist(p.s.players[green.id], red.p) < 3)
  assert.equal(green.p.hand, null)
  await b.keyboard.press('y')
  await b.click('[data-voice=push]')
  await b.keyboard.press('y')
  await b.keyboard.down('t')
  await sending(true)
  await sound(a)
  await c.keyboard.press('y')
  await c.click('[data-voice=listen]')
  await c
    .locator('#voice-crew small')
    .filter({ hasText: 'Speaking · Radio in' })
    .waitFor({ timeout: 18000 })
  await sleep(400)
  await sound(c)
  assert.equal(await c.evaluate(() => window.mics.length), 0)
  await shot(green, 'radio-bystander')
  room.pose(2, bedside.x, bedside.z)
  await c.locator('#voice-crew small').filter({ hasText: 'Radio in' }).waitFor({ state: 'hidden' })
  await quiet(c)
  await sound(a)
  // In push mode, losing the transmitter mid-press must cut the mic.
  await b.keyboard.press('2')
  await agree(scene.crew, (p) => p.s.players[blue.id].hand?.id === transmitter)
  await b.waitForSelector('#voice.broadcasting')
  await b.keyboard.press('x')
  await sending(false)
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await b.keyboard.up('t')
  await quiet(a)
  assert.equal(await b.evaluate(() => window.calls.length), 2)

  // Take the same radios through a live call at the wrapping table.
  // The receiver goes quiet as soon as wrapping starts and keeps its tag.
  const loose = blue.s.dropped.find((d) => d.item.id === transmitter)
  room.pose(1, loose.x, loose.z + 1.4)
  room.pose(0, wrap.x, wrap.z + 2)
  await Promise.all([look(red, 0), look(blue, 0)])
  await b.locator('#prompt').filter({ hasText: 'Walkie Talkie' }).waitFor()
  await b.keyboard.press('e')
  await agree(scene.crew, (p) => p.s.players[blue.id].hand?.id === transmitter)
  // The wrapping table is within 150 m of both corners. Use the cabin
  // door to isolate the radio when the receiver gets wrapped.
  room.pose(1, bedside.x, bedside.z)
  await sending(false)
  await b.keyboard.down('t')
  await sending(true)
  await sound(a)
  await a.keyboard.press('3')
  await a.locator('#prompt').filter({ hasText: 'Wrap' }).waitFor()
  await a.keyboard.press('e')
  await agree(scene.crew, (p) => p.s.fold?.toy.id === receiver)
  await sending(false)
  await shot(red, 'radio-wrapping')
  await quiet(a)
  await agree(scene.crew, (p) => p.s.players[red.id].hand?.wrap === 'basic')
  assert.equal(red.p.hand.id, receiver)
  await b.keyboard.up('t')
  room.pose(0, tree.x, tree.z + 2.48)
  await a.locator('#prompt').filter({ hasText: 'Deliver' }).waitFor()
  await a.keyboard.press('e')
  await agree(scene.crew, (p) => p.s.orders[0].done === 1)
  assert.equal(red.s.parked[0].id, receiver)
  assert.deepEqual(scene.errors, [])
  console.log('Walkie Talkies, belt swaps, squelch, push, mute, bystanders and delivery OK.')
} catch (e) {
  await scene.debug()
  throw e
} finally {
  await scene.browser.close()
  await staged.close()
}

// Optional stress check. Ten rendered clients can exceed the memory budget
// of smaller test machines. Check each decoded track before the mixed bus.
if (process.env.VOICE_FULL === '1') {
  const room = await browserGame()
  const full = await driver(room, options)
  try {
    const host = await full.open(room.url, 0, 820, 580)
    const link = await full.invite(host)
    for (let seat = 1; seat < 10; seat += 3) {
      await Promise.all([0, 1, 2].map((i) => full.open(link, seat + i, 560, 420)))
    }
    await agree(
      full.crew,
      (a) => Object.values(a.s.players).filter((p) => p.connected).length === 10,
      15000,
    )
    await Promise.all(
      full.crew.map(async ({ page }) => {
        await page.keyboard.press('y')
        await page.click('[data-voice=open]', { timeout: 18000 })
        await page.waitForFunction(
          () => {
            const active = window.calls.filter((c) => c.connectionState === 'connected')
            return (
              active.length === 9 &&
              active.every((c) => window.heard.has(c.getReceivers()[0].track.id))
            )
          },
          null,
          { timeout: 45000 },
        )
      }),
    )
    await host.page.waitForFunction(
      () => {
        const rows = [...document.querySelectorAll('.voice-link')]
        return (
          rows.length === 9 &&
          rows.every((row) => /Send \d+ pkt\/s · Receive \d+ pkt\/s/.test(row.textContent))
        )
      },
      null,
      { timeout: 12000 },
    )
    await shot(host, 'full-crew')
    await fit(host, ['#voice-dialog', '#voice-input', '#voice-crew', '#voice-leave'])
    assert(
      await host.page
        .locator('#voice-dialog')
        .evaluate((d) => d.scrollHeight <= d.clientHeight + 1),
    )
    assert.deepEqual(full.errors, [])
    console.log('All 10 seats received audio from all 9 other players.')
  } finally {
    await full.browser.close()
    await room.close()
  }
}
