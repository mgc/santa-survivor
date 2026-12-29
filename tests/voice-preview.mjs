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
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints)
      window.inputs.push(...stream.getTracks())
      return stream
    }
  })
  await page.goto(pathToFileURL('.work/Voices-in-the-snow.html').href)
  assert.equal(await page.inputValue('#pin'), 'Wisp Fen')
  assert(await page.isChecked('#workNoise'))
  await page.click('#compare')
  const status = (text) => page.locator('#status').filter({ hasText: text }).waitFor()
  await status(/^A · Previous preview$/)
  assert.equal(await page.textContent('#level'), '-24 dB')
  await status(/^B · New mix$/)
  assert.equal(await page.textContent('#level'), '-16 dB')
  assert.equal(await page.evaluate(() => window.inputs.length), 0)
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
  assert(await page.isDisabled('#play'))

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
