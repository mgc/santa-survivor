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
  assert.deepEqual(errors, [])
  console.log('Offline comparison, explicit recording, cancellation and late mic cleanup passed.')
} finally {
  await browser.close()
}
