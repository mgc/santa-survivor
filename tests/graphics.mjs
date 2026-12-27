import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { browserGame } from './browser-game.mjs'
const game = await browserGame()
const { url } = game
import { mkdir, writeFile } from 'node:fs/promises'

const folder = process.env.EVIDENCE_DIR || '.work/evidence/graphics'
await mkdir(folder, { recursive: true })

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 685, height: 566 },
    deviceScaleFactor: 1.5,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  await page.screenshot({ path: folder + '/graphics.png' })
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
      },
      null,
      2,
    ) + '\n',
  )
  console.log('WebGL recovery, CPU warning, settings copy, dismissal and invite passed', renderer)
} finally {
  await browser.close()
  await game.close()
}
