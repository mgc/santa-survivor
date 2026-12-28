// Isolate a live 4K client. A second window on the same GPU can keep it at
// a different clock. Keep the ordinary worker, HUD, refresh and game clock.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { browserGame } from './browser-game.mjs'
import { driver, gpu, keys, look, phase, sleep } from './driver.mjs'
import { frames } from './sampling.mjs'

const [before, after] = process.argv.slice(2)
assert(before && after)
const out = process.env.EVIDENCE_DIR ?? '.work/solo'
await mkdir(out, { recursive: true })

async function sample(seat, walk) {
  const home = seat.p.x
  let running = true
  let distance = 0
  let last = home
  let left = true
  const motion = async () => {
    while (running) {
      const x = seat.p.x
      distance += Math.abs(x - last)
      last = x
      if (walk) {
        if (x < home - 2.5) left = false
        if (x > home + 2.5) left = true
        await keys(seat, left ? 'a' : 'd')
      }
      await sleep(70)
    }
    await keys(seat)
  }
  const drive = motion()
  try {
    await sleep(4000)
    distance = 0
    const weather = seat.s.weather
    const frame = await frames(seat.page, 30000)
    assert(frame.visible && frame.ms >= 30000)
    assert.equal(seat.s.phase, 'working')
    assert.equal(Object.keys(seat.s.players).length, 1)
    assert(walk ? distance > 60 : distance < 0.1)
    return { weather, metres: +distance.toFixed(1), frame }
  } finally {
    running = false
    await drive
  }
}

for (let run = 1; run <= 4; run++) {
  const order = run % 2 ? ['before', 'after'] : ['after', 'before']
  for (const side of order) {
    process.env.BROWSER_BUILD = side === 'before' ? before : after
    const game = await browserGame()
    let d
    try {
      d = await driver(game)
      const seat = await d.open(game.url, 0, 3840, 2160)
      const view = await gpu(seat)
      assert(!isSoftwareRenderer(view.renderer))
      assert.deepEqual([view.width, view.height], [3840, 2160])
      await seat.page.click('#ready')
      await seat.page.click('#solo-continue')
      await phase(d.crew, 'working')
      await seat.page.waitForSelector('#play:visible')
      await look(seat, 0)
      const still = await sample(seat, false)
      const walking = await sample(seat, true)
      assert.deepEqual(d.errors, [])
      const name = side + '-' + run
      const report = { view, still, walking }
      await writeFile(join(out, name + '.json'), JSON.stringify(report) + '\n')
      for (const { frame, metres, weather } of [still, walking]) {
        console.log(
          name,
          weather,
          metres,
          'm',
          frame.meanFps,
          'FPS',
          frame.over25,
          'over 25 ms',
        )
      }
    } finally {
      await d?.browser.close()
      await game.close()
    }
  }
}
