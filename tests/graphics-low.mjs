// Exercise real software WebGL, including resolution changes during play.
// Keep screen captures and menu transitions outside the interval samples.
import { mkdir, writeFile } from 'node:fs/promises'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { browserGame } from './browser-game.mjs'
import { assert, driver, gpu, keys, sleep, until } from './driver.mjs'
import { frames } from './sampling.mjs'
import { fight } from './skirmish.mjs'

const folder = process.env.EVIDENCE_DIR ?? '.work/evidence/graphics-low'
const height = Number(process.env.GRAPHICS_HEIGHT ?? 1080)
const width = Math.round((height * 16) / 9)
const results = { width, height }
await mkdir(folder, { recursive: true })

async function play(practice) {
  const game = await browserGame({ practice })
  const d = await driver(game, { disableGpu: true })
  try {
    const elf = await d.open(game.url, 0, width, height)
    const { page } = elf
    const warning = page.locator('#graphics-warning')
    await warning.locator('[data-graphics=low][aria-pressed=true]').waitFor()
    const view = await gpu(elf)
    assert(isSoftwareRenderer(view.renderer), view.renderer)
    results.renderer = view.renderer
    await warning.locator('.dismiss').click()

    async function sample(name) {
      const timing = await frames(page, 8500)
      const { width, height } = await gpu(elf)
      assert(timing.visible)
      assert.equal(
        await page.evaluate(() => document.querySelector('#yard').getContext('webgl2').getError()),
        0,
      )
      assert(width * height <= 864 * 486)
      const drawing = [width, height]
      const { meanFps, p95 } = timing
      console.log(name, { meanFps, p95, drawing })
      results[name] = { drawing, ...timing }
      await page.screenshot({ path: folder + '/' + name + '.png' })
    }

    if (practice) {
      await page.click('[data-foe=santa]')
      await page.locator('[data-foe=santa][aria-pressed=true]').waitFor()
      await page.click('[data-kit=mittens]')
      await page.locator('[data-kit=mittens][aria-pressed=true]').waitFor()
      await sample('ready')
      await page.keyboard.press('Enter')
      await until(() => elf.s.drill === 'live')
      // Use the existing skirmish controls to dodge and strike. A stationary
      // player can be defeated before the measurement ends.
      const actions = { jumps: 0, presses: 0, evasions: 0 }
      const end = performance.now() + 8500
      await Promise.all([
        sample('santa'),
        (async () => {
          while (elf.s.drill === 'live' && performance.now() < end) {
            await fight(elf, elf, actions)
            await sleep(45)
          }
        })(),
      ])
      await keys(elf)
      assert.equal(elf.s.drill, 'live')
      results.actions = actions
    } else {
      await sample('welcome')
      assert.equal(elf.s.phase, 'waiting')
      await page.click('#ready')
      await page.click('#solo-continue')
      await page.locator('#play').waitFor()
      await sample('yard')
      const { x, z } = elf.p
      await keys(elf, 'a')
      await sample('walk')
      await keys(elf)
      assert.equal(elf.s.phase, 'working')
      assert(Math.hypot(x - elf.p.x, z - elf.p.z) > 3, 'The elf did not move')
    }
    assert.deepEqual(d.errors, [])
  } finally {
    await d.browser.close()
    await game.close()
  }
}

await play(false)
await play(true)
await writeFile(folder + '/frames.json', JSON.stringify(results, null, 2) + '\n')
