// Exercise the self-contained file as a player opens it, with no game
// server, microphone hardware or network permissions.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import '../scripts/voice-preview/build.mjs'

const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url())
  })
  await page.addInitScript(() => {
    window.inputs = []
    window.filters = []
    const treeBands = new Set()
    const connect = AudioNode.prototype.connect
    const disconnect = AudioNode.prototype.disconnect
    AudioNode.prototype.connect = function (to, ...args) {
      if (this.type === 'lowpass' && to.type === 'bandpass') treeBands.add(to)
      return connect.call(this, to, ...args)
    }
    AudioNode.prototype.disconnect = function (...args) {
      treeBands.delete(args[0])
      return disconnect.apply(this, args)
    }
    window.treeBands = () => Array.from(treeBands, (band) => band.frequency.value)
    const makeFilter = AudioContext.prototype.createBiquadFilter
    AudioContext.prototype.createBiquadFilter = function () {
      const node = makeFilter.call(this)
      window.filters.push(node)
      return node
    }
    window.snowResponse = () => {
      const snow = window.filters.find((node) => node.type === 'peaking')
      const hz = Float32Array.of(150, 300, 500, 3000)
      const magnitude = new Float32Array(hz.length)
      snow.getFrequencyResponse(hz, magnitude, new Float32Array(hz.length))
      return Array.from(magnitude, (g) => 20 * Math.log10(g))
    }
    AudioContext.prototype.createConvolver = () => {
      throw Error('Tree reflections should not require a convolver')
    }
    const panner = AudioContext.prototype.createPanner
    AudioContext.prototype.createPanner = function () {
      const node = panner.call(this)
      window.voicePanner ??= node
      return node
    }
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints)
      window.inputs.push(...stream.getTracks())
      return stream
    }
  })
  await page.goto(pathToFileURL('.work/Voices-in-the-snow.html').href)
  assert.equal(await page.inputValue('#pin'), 'woodland')
  assert.equal(await page.inputValue('#reference'), 'echo')
  assert.equal(await page.isChecked('#workNoise'), false)
  await page.click('#compare')
  const status = (text) => page.locator('#status').filter({ hasText: text }).waitFor()
  await status(/^A · No reflections$/)
  const treeMix = () =>
    page.evaluate(() => ({
      snow: window.snowResponse()[1],
      cutoff: document.querySelector('#pathLabel').textContent,
      spatial: window.voicePanner.panningModel,
    }))
  const before = await treeMix()
  assert(before.snow < -15.8 && before.cutoff === '2.6 kHz low-pass' && before.spatial === 'HRTF')
  assert.deepEqual(await page.evaluate(() => window.treeBands()), [])
  await status(/^B · Tree reflections$/)
  assert.deepEqual(await treeMix(), before)
  assert.deepEqual(await page.evaluate(() => window.treeBands()), [1000])
  await page.click('#play')
  for (const path of ['clear', 'ridge']) {
    await page.click('#' + path)
    assert(await page.isDisabled('#compare'))
    assert.deepEqual(await page.evaluate(() => window.treeBands()), [])
    await page.click('#trees')
    assert(await page.isEnabled('#compare'))
    assert.deepEqual(await page.evaluate(() => window.treeBands()), [1000])
  }
  await page.selectOption('#pin', 'snowfield')
  await page.selectOption('#reference', 'gentle')
  await page.click('#compare')
  await status(/^A · Gentle snow$/)
  const level = await page.textContent('#level')
  assert.equal(await page.textContent('#pathLabel'), '10.8 kHz low-pass')
  assert.equal(await page.evaluate(() => window.voicePanner.panningModel), 'HRTF')
  // Web Audio can apply a new filter one render quantum after the UI updates.
  await page.waitForFunction(() => Math.abs(window.snowResponse()[1] + 4.5) < 0.05)
  await status(/^B · Strong snow damping$/)
  await page.waitForFunction(() => window.snowResponse()[1] < -15.8)
  const [low, center, mid, high] = await page.evaluate(() => window.snowResponse())
  assert(low < -8 && mid < -10 && center > -16 && high > -1)
  assert.equal(await page.textContent('#level'), level)
  assert.equal(await page.textContent('#pathLabel'), '3.3 kHz low-pass')
  assert.equal(await page.evaluate(() => window.voicePanner.panningModel), 'HRTF')
  await page.click('#play')
  await page.selectOption('#reference', 'snow')
  await page.click('#compare')
  await status(/^A · No snow damping$/)
  await page.waitForFunction(() => window.snowResponse().every((db) => Math.abs(db) < 0.01))
  assert.equal(await page.textContent('#pathLabel'), '10.8 kHz low-pass')
  await page.click('#play')
  await page.click('#dry')
  assert(await page.isDisabled('#compare'))
  await page.selectOption('#pin', 'Wisp Fen')
  await page.check('#workNoise')
  await page.selectOption('#reference', 'previous')
  await page.click('#compare')
  await status(/^A · Earlier distance mix$/)
  assert.equal(await page.textContent('#level'), '-24 dB')
  await status(/^B · New mix$/)
  assert.equal(await page.textContent('#level'), '-11 dB')
  assert.equal(await page.evaluate(() => window.inputs.length), 0)
  await page.click('#play')

  await page.selectOption('#reference', 'hrtf')
  await page.click('#compare')
  await status(/^A · Stereo$/)
  assert.equal(await page.evaluate(() => window.voicePanner.panningModel), 'equalpower')
  await status(/^B · HRTF$/)
  assert.equal(await page.evaluate(() => window.voicePanner.panningModel), 'HRTF')
  await page.click('#play')

  // Only Record should request capture. Stopping mid-call must keep the
  // preceding take playable and release every track, including a late grant.
  const stopped = () =>
    page.evaluate(
      () => window.inputs.length > 0 && window.inputs.every((t) => t.readyState === 'ended'),
    )
  await page.click('#record')
  await status('Recording for')
  await page.locator('#name').filter({ hasText: 'Your call' }).waitFor()
  assert(await stopped())
  await page.click('#record')
  await status('Recording for')
  await page.click('#record')
  assert(await stopped())
  assert.equal(await page.textContent('#name'), 'Your call')

  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia
    window.inputs.length = 0
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((resolve) => (window.grant = resolve))
      return open(constraints)
    }
  })
  await page.click('#record')
  await page.waitForFunction(() => !!window.grant)
  await page.click('#record')
  await page.evaluate(() => window.grant())
  await page.waitForFunction(() => window.inputs.length > 0)
  assert(await stopped())
  await page.selectOption('#pin', 'Split Crown')
  assert(await page.isEnabled('#play'))
  await page.locator('#distance').fill('149')
  assert(await page.isEnabled('#play'))
  await page.locator('#distance').fill('150')
  assert(await page.isDisabled('#play'))

  await page.goto(pathToFileURL('.work/Storm-voice.html').href)
  assert.equal(await page.inputValue('#reference'), 'storm')
  assert.equal(await page.textContent('#clearLimit'), '150 m')
  assert.equal(await page.textContent('#stormLimit'), '70 m')
  assert.equal(await page.inputValue('#distance'), '16')
  await page.click('#compare')
  await status(/^A · Clear day$/)
  assert.equal(await page.textContent('#level'), '-2 dB')
  await status(/^B · Full storm$/)
  assert.equal(await page.textContent('#level'), '-4 dB')
  await page.waitForFunction(() => window.snowResponse()[1] < -17)
  await page.click('#play')
  await page.selectOption('#reference', 'drifts')
  await page.waitForFunction(() => window.snowResponse()[1] < -24)
  assert.equal(await page.textContent('#pathLabel'), '1.7 kHz low-pass')
  assert.equal(await page.textContent('#level'), '-4 dB')
  await page.selectOption('#pin', 'Wisp Fen')
  await page.check('#workNoise')
  await page.selectOption('#reference', 'storm')
  assert(await page.isEnabled('#play'))
  assert.equal(await page.textContent('#level'), '-16 dB')
  await page.selectOption('#pin', 'Timber Run summit')
  assert(await page.isDisabled('#play'))
  await page.click('#compare')
  await status(/^A · Clear day$/)
  assert.equal(await page.textContent('#level'), '-13 dB')
  await status(/^B · Full storm · Silent at 70 m/)
  assert.equal(await page.textContent('#level'), 'Out of range')
  await page.click('#play')
  assert.equal(await page.evaluate(() => window.inputs.length), 0)

  // Feed the same calibration tone to both passes. Measure the audio just
  // before the distance filter so the test covers the actual worklet.
  await page.goto(pathToFileURL('.work/Elf-voice.html').href)
  assert.equal(await page.inputValue('#reference'), 'elf')
  assert.equal(await page.isChecked('#workNoise'), false)
  await page.evaluate(() => {
    AudioContext.prototype.decodeAudioData = async function () {
      const clip = this.createBuffer(1, this.sampleRate, this.sampleRate)
      const data = clip.getChannelData(0)
      for (let i = 0; i < data.length; i++)
        data[i] = 0.25 * Math.sin((2 * Math.PI * 210 * i) / this.sampleRate)
      return clip
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (target instanceof BiquadFilterNode) {
        const meter = this.context.createAnalyser()
        meter.fftSize = 8192
        meter.smoothingTimeConstant = 0
        connect.call(this, meter)
        const bins = new Float32Array(meter.frequencyBinCount)
        window.pitch = () => {
          meter.getFloatFrequencyData(bins)
          const peak = Math.max(...bins)
          return peak < -45 ? 0 : (bins.indexOf(peak) * this.context.sampleRate) / meter.fftSize
        }
      }
      return connect.call(this, target, ...args)
    }
  })
  await page.click('#compare')
  await status(/^A · Normal voice$/)
  await page.waitForFunction(() => Math.abs(window.pitch() - 210) < 5)
  await status(/^B · Elf voice$/)
  await page.waitForFunction(() => Math.abs(window.pitch() - 210 * 2 ** (5 / 12)) < 5)
  await page.click('#play')
  assert.equal(await page.evaluate(() => window.inputs.length), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Offline comparisons, elf pitch, explicit recording, cancellation and mic cleanup passed.',
  )
} finally {
  await browser.close()
}
