import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { browserGame } from './browser-game.mjs'
import { freeMouse } from './driver.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

const game = await browserGame()
const { url } = game

const folder = process.env.EVIDENCE_DIR || '.work/evidence/graphics'
await mkdir(folder, { recursive: true })

const errors = []
function observe(page) {
  page.setDefaultTimeout(90000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (/GL_INVALID|Shader Error/.test(m.text())) errors.push(m.text())
  })
}
async function resolution(page, low) {
  await page.waitForFunction((low) => {
    const canvas = document.querySelector('#yard')
    const w = innerWidth * Math.min(devicePixelRatio, 1.35)
    return low ? canvas.width < 0.8 * w : canvas.width === Math.floor(w)
  }, low)
  assert.equal(
    await page.evaluate(() => document.querySelector('#yard').getContext('webgl2').getError()),
    0,
  )
}

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 685, height: 566 },
    deviceScaleFactor: 1.5,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  observe(page)
  // Block only the first load. The reload button should recover into a real
  // SwiftShader game with no special flags or overrides in the game itself.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('retried')) return
    sessionStorage.setItem('retried', '1')
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : original.call(this, kind, ...args)
    }
  })
  await game.attach(page)
  await page.goto(url)
  const warning = page.locator('#graphics-warning')
  await warning.getByText('WebGL 2 unavailable').waitFor()
  assert.equal(await page.isVisible('main'), false)
  assert.equal(await warning.locator('[data-graphics]').count(), 0)
  assert.equal(page.url(), url)
  await warning.getByText('Reload game').click()
  await warning.getByText('Software rendering detected').waitFor()
  await page.waitForSelector('#status:text("Waiting for an elf")', { timeout: 90000 })
  assert.match(await warning.innerText(), /Use graphics acceleration when available/)
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('#yard').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  assert.match(renderer, /SwiftShader/i)
  await resolution(page, true)
  // An automatic choice should not follow the player to an accelerated
  // browser session.
  const remembered = (tab) =>
    tab.evaluate(() => localStorage.getItem('santa-survivor:low-graphics'))
  assert.equal(await remembered(page), null)
  const high = warning.getByRole('button', { name: 'High', exact: true })
  const low = warning.getByRole('button', { name: 'Low', exact: true })
  assert.equal(await low.getAttribute('aria-pressed'), 'true')
  const indicator = page.getByRole('button', { name: 'Low Graphics Mode', exact: true })
  assert.match(await indicator.innerText(), /🥔\s*Low Graphics Mode/)
  await page.screenshot({ path: folder + '/graphics.png' })
  await high.click()
  await resolution(page, false)
  assert.equal(await high.getAttribute('aria-pressed'), 'true')
  assert.equal(await indicator.isVisible(), false)
  await low.click()
  await resolution(page, true)
  assert.equal(await remembered(page), 'yes')
  // Opening Controls before dismissing the warning must leave both sets
  // of buttons reachable and in agreement.
  await indicator.click()
  const controls = page.locator('#modal .graphics-options')
  await controls.locator('[data-graphics=low][aria-pressed=true]').waitFor()
  assert.equal(await warning.isVisible(), false)
  await controls.locator('[data-graphics=high]').click()
  assert.equal(await remembered(page), null)
  await page.keyboard.press('h')
  await high.waitFor()
  assert.equal(await high.getAttribute('aria-pressed'), 'true')
  assert.equal(await indicator.isVisible(), false)
  await low.click()
  await warning.getByTitle('Copy settings address').click()
  await warning.getByText('Copied').waitFor()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    'chrome://settings/system',
  )
  await warning.getByRole('button', { name: 'Dismiss graphics warning' }).click()
  assert.equal(await warning.count(), 0)
  await page.click('#invite')
  await page.waitForFunction(() =>
    document.querySelector('#note').textContent.includes('Invite copied'),
  )
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), page.url())
  const room = page.url()
  await indicator.press('Enter')
  await controls.locator('[data-graphics=low][aria-pressed=true]:focus').waitFor()
  await page.screenshot({ path: folder + '/controls.png' })
  await controls.locator('[data-graphics=high]').click()
  await resolution(page, false)
  await controls.locator('[data-graphics=low]').click()
  await resolution(page, true)
  assert.equal(page.url(), room)
  await page.keyboard.press('h')
  await page.click('#ready')
  await page.click('#solo-continue')
  await page.waitForSelector('#play')
  await resolution(page, true)
  // Starting a solo shift can capture the cursor for camera movement.
  await freeMouse({ page })
  await indicator.click()
  await controls.locator('[data-graphics=low][aria-pressed=true]').waitFor()
  await page.keyboard.press('h')
  await indicator.waitFor()
  assert.equal(page.url(), room)
  await page.close()

  // A fresh client hides its renderer name. Pace callbacks below 20 FPS
  // even on a fast machine, without a test mode or hooks in the game.
  const masked = await browser.newPage({ viewport: { width: 960, height: 540 } })
  observe(masked)
  await game.attach(masked)
  await masked.addInitScript(() => {
    const ext = WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension = function (name) {
      return name === 'WEBGL_debug_renderer_info' ? null : ext.call(this, name)
    }
    const raf = requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), 70)
  })
  await masked.goto(url)
  await masked.waitForSelector('#yard:visible')
  await resolution(masked, false)
  const slow = masked.locator('#graphics-warning')
  await slow.getByText('Low frame rate detected').waitFor()
  await slow.locator('[data-graphics=low][aria-pressed=true]').waitFor()
  await resolution(masked, true)
  await masked.locator('#low-graphics').waitFor()
  assert.equal(await remembered(masked), null)
  await masked.screenshot({ path: folder + '/slow.png' })
  await slow.locator('[data-graphics=high]').click()
  await slow.locator('.dismiss').click()
  await resolution(masked, false)
  // An explicit override must not be undone by the same slow welcome.
  await masked.waitForTimeout(4500)
  assert.equal(await slow.count(), 0)
  await resolution(masked, false)
  // A deliberate Low selection survives a reload and doesn't trigger a
  // second warning on an unidentified renderer.
  await masked.keyboard.press('h')
  await masked.locator('#modal [data-graphics=low]').click()
  await masked.reload()
  await masked.waitForSelector('#status:text("Waiting for an elf")')
  await resolution(masked, true)
  assert.equal(await slow.count(), 0)
  await masked.setViewportSize({ width: 360, height: 640 })
  await masked.locator('#low-graphics').click()
  await masked.locator('#modal [data-graphics=low][aria-pressed=true]').waitFor()
  assert.deepEqual(errors, [])
  await writeFile(
    folder + '/software.json',
    JSON.stringify(
      {
        renderer,
        errors,
        unavailable: true,
        recovered: true,
        warning: true,
        dismissed: true,
        invite: true,
        controls: true,
        indicator: true,
        slowWelcome: true,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(
    'WebGL recovery, automatic Low, manual overrides, settings copy and invite passed',
    renderer,
  )
} finally {
  await browser.close()
  await game.close()
}
