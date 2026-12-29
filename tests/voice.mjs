import { browserGame } from './browser-game.mjs'
import { assert, driver, fit, ready, shot, sleep } from './driver.mjs'
import { bedside } from '../src/game/interior.ts'

// Observe the real game, Automerge workers and RTCPeerConnections. Only the
// microphone hardware is fake. Never request the developer's actual input.
const options = {
  fakeMicrophone: true,
  async prepareContext(ctx) {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone'])
    await ctx.addInitScript(() => {
      const request = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.mics = []
      window.calls = []
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config) {
          super(config)
          window.calls.push(this)
        }
      }
      navigator.mediaDevices.getUserMedia = async (opts) => {
        const stream = await request(opts)
        window.mics.push(stream.getAudioTracks()[0])
        return stream
      }
      // Meter the incoming voice alone, including its reflected sound.
      const connect = AudioNode.prototype.connect
      const next = new WeakMap()
      AudioNode.prototype.connect = function (other, ...args) {
        if (!next.has(this)) next.set(this, [])
        next.get(this).push(other)
        return connect.call(this, other, ...args)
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
          queueMicrotask(() => {
            const gain = next.get(node).find(n => n instanceof GainNode)
            const pan = next.get(gain).find(n => n instanceof StereoPannerNode)
            const send = next.get(gain).find(n => n instanceof GainNode)
            const mix = peak(next.get(pan)[0])
            const wet = peak(next.get(next.get(send)[0])[0])
            window.sampleVoice = () => ({
              gain: gain.gain.value, pan: pan.pan.value, send: send.gain.value,
              peak: mix(), reflected: wet(),
            })
          })
        }
        return node
      }
    })
  },
}
const game = await browserGame()
const d = await driver(game, options)
const connected = (page) => page.waitForFunction(() =>
  window.calls.at(-1)?.connectionState === 'connected', null, {timeout: 18000})
const sound = (page) => page.waitForFunction(() => window.sampleVoice?.().peak > 0.002)
const quiet = async (page) => {
  await sleep(550)
  for (let i = 0; i < 10; i++) {
    assert((await page.evaluate(() => window.sampleVoice().peak)) < 0.001)
    await sleep(75)
  }
}
try {
  const [red, blue] = await d.pair()
  const a = red.page, b = blue.page
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0,0])
  await shot(red, 'lobby')
  await a.click('#voice')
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
  await a.locator('#voice-status').filter({hasText: 'Microphone blocked'}).waitFor()
  assert.equal(await a.isVisible('#voice-settings'), false)
  await a.click('[data-voice=listen]')
  await a.waitForSelector('#voice-settings')
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0,0])
  await b.keyboard.press('y')
  await b.click('[data-voice=push]')
  await Promise.all([connected(a), connected(b)])
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  assert.deepEqual(await b.evaluate(() => window.calls[0].getConfiguration().iceServers.flatMap(s=>s.urls)), ['stun:stun.cloudflare.com:3478'])
  await a.locator('#voice-crew small').filter({hasText:'Connected'}).waitFor()
  await shot(red, 'listen')
  await b.keyboard.press('x')
  await b.keyboard.down('t')
  await sound(a)
  assert.equal(await a.evaluate(() => window.sampleVoice().reflected), 0)
  await a.waitForSelector('#voice-crew .positive')
  await shot(red, 'talk')
  await b.keyboard.up('t')
  await quiet(a)
  await b.keyboard.down('t')
  await sound(a)
  await b.evaluate(() => dispatchEvent(new Event('blur')))
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await b.keyboard.up('t')
  console.log('Listen only requires no mic. Holding T sends audio. Key release and blur mute it.')
  await b.keyboard.press('y')
  await b.click('[data-voice=open]')
  await sound(a)
  await a.click('#voice-crew button')
  await quiet(a)
  await a.click('#voice-crew button')
  await sound(a)
  await a.locator('#voice-volume').press('Home')
  await quiet(a)
  await a.locator('#voice-volume').press('End')
  await sound(a)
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
  await shot(red, 'yard')
  console.log('Open mic, individual mute, two-way connection and shift transition OK.')
  await a.keyboard.press('y')
  await a.click('[data-voice=open]')
  await sound(b)
  await a.click('[data-voice=listen]')
  assert.equal(await a.evaluate(() => window.mics[0].readyState), 'ended')
  await quiet(b)
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  await a.click('#voice-leave')
  await b.waitForFunction(() => window.calls.every(c => c.connectionState === 'closed'))
  await a.click('[data-voice=listen]')
  await b.waitForFunction(() => window.calls.length === 2)
  await Promise.all([connected(a), connected(b)])
  await sound(a)
  await b.keyboard.press('y')
  await b.click('#voice-leave')
  assert.equal(await b.evaluate(() => window.mics[0].readyState), 'ended')
  // Closing the dialog must invalidate a still-pending permission prompt.
  await b.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = (opts) => new Promise(resolve => {
      window.grantLate = () => resolve(allow(opts))
    })
  })
  await b.click('[data-voice=open]')
  await b.keyboard.press('Escape')
  await b.evaluate(() => window.grantLate())
  await b.waitForFunction(() => window.mics[1]?.readyState === 'ended')
  assert.deepEqual(d.errors, [])
  console.log('Mic replacement, audio both ways, leaving and rejoining with the same seat OK.')
} catch (e) {
  for (const a of d.crew) {
    console.log(await a.page.evaluate(() => ({
      hidden: document.hidden, mics: window.mics.map(m => [m.enabled, m.readyState]),
      status:document.querySelector('#voice-status')?.textContent,
      calls:window.calls.map(c=>[c.signalingState,c.connectionState,c.iceConnectionState]),
      audio:window.sampleVoice?.(),
    })).catch(()=>{}))
    await shot(a,'failed-'+a.i).catch(()=>{})
  }
  throw e
} finally {
  await d.browser.close()
  await game.close()
}

// Position the two real peers on either side of range and room boundaries.
const staged = await browserGame({ staged: true })
const scene = await driver(staged, options)
try {
  const [red, blue] = await scene.pair()
  const a = red.page, b = blue.page
  await ready(scene.crew)
  for (const page of [a,b]) {
    await page.keyboard.press('y')
    await page.click(page === a ? '[data-voice=listen]' : '[data-voice=open]')
    await page.waitForSelector('#voice-settings')
    await page.keyboard.press('y')
  }
  await Promise.all([connected(a), connected(b)])
  const sending = active => b.waitForFunction(active =>
    !!window.calls[0]?.getSenders()[0]?.track === active, active)
  await sending(true)
  await sound(a)
  await a.waitForFunction(() => window.sampleVoice().send > 0.02)
  const clearing = await a.evaluate(() => window.sampleVoice())
  assert(clearing.gain > 0.98 && clearing.send < 0.05)
  staged.room.pose(0, -6.5, -28)
  staged.room.pose(1, -6.5, -38)
  await a.waitForFunction(() => {
    const {gain,send,reflected} = window.sampleVoice()
    return gain > 0.58 && gain < 0.68 && send > 0.17 && reflected > 0.0002
  })
  await shot(red, 'forest')
  staged.room.pose(1, -6.5, -51)
  await sending(false)
  await quiet(a)
  staged.room.pose(1, -6.5, -30)
  await sending(true)
  await sound(a)
  staged.room.pose(0, bedside.x, bedside.z)
  await sending(false)
  await quiet(a)
  staged.room.pose(1, bedside.x + 2, bedside.z)
  await sending(true)
  await sound(a)
  await a.waitForFunction(() => window.sampleVoice().send < 0.001 && window.sampleVoice().reflected < 0.00001)
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  assert.deepEqual(scene.errors, [])
  console.log('Clear yard, forest reflections, range cutoff, cabin separation and return to range OK.')
} finally {
  await scene.browser.close()
  await staged.close()
}
