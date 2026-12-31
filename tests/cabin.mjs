import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  key,
  keys,
  phase,
  shot,
  sleep,
  target,
  until,
} from './driver.mjs'
import {
  bedStep,
  doorstep,
  entry,
  indoors,
  loftScale,
  loftX,
  readingNookZ,
} from '../src/game/interior.ts'

// Nine independent peers fill the bunks from the window out. Play the
// tenth seat in Chromium to exercise the opposite end of the room and
// check the last arrival can still find their bed on a portrait display.
const game = await browserGame({ staged: true })
const t = game.room
let d
try {
  const mates = []
  for (let i = 0; i < 9; i++) mates.push(await t.join())
  d = await driver(game)
  const desktop = { width: 1440, height: 810 }
  const a = await d.open(d.url + '#' + t.roomId, 9, desktop.width, desktop.height)
  const { page } = a
  const all = [...mates, a]
  const together = (check, label) => agree(all, check, 10500, label)
  const prompt = (hasText) => page.locator('#prompt').filter({ hasText }).waitFor()
  const count = (n) =>
    together(
      (q) =>
        q.s.phase === 'working' &&
        Object.values(q.s.players).filter((p) => p.sleepRound === q.s.round).length === n,
      n + ' in bed',
    )
  const enter = async () => {
    await prompt('Enter cabin')
    await key(a, 'e')
    await together((q) => indoors(q.s.players[a.id]), 'entered cabin')
    await page.locator('#labels .bunk').filter({ hasText: 'Your bed' }).waitFor()
    await sleep(1600)
    assert(Math.abs(a.p.z - entry.z) < 0.01)
  }
  const approach = async () => {
    await keys(a, 'd')
    await until(() => target(a.p, a.s)?.kind === 'bed', 3000, 'reach the last bed')
    await keys(a)
    await prompt('9 of 10 in bed')
  }
  await together(
    (q) => Object.values(q.s.players).filter((p) => p.connected).length === 10,
    'all ten seats connected',
  )
  assert.equal(a.p.i, 9)
  for (const p of mates) {
    p.send('ready')
    await sleep(80)
  }
  await until(() => t.crew.filter((p) => p.ready).length === 9, 9000, 'nine ready')
  await page.click('#ready')
  await phase(all, 'working', 10500)
  await page.waitForSelector('#play:visible')
  t.pose(9, doorstep.x, doorstep.z)
  for (const p of mates) {
    const pt = bedStep(p.p.i)
    t.pose(p.p.i, pt.x, pt.z)
  }
  await enter()
  await shot(a, 'all-seats')
  for (const p of mates) {
    p.send('e')
    await sleep(85)
  }
  await count(9)
  await shot(a, 'ten')
  await page.setViewportSize({ width: 390, height: 844 })
  await sleep(600)
  await shot(a, 'ten-narrow')
  assert(await page.locator('.bunk').isVisible())
  await approach()
  await shot(a, 'ten-prompt')
  mates[3].send('e')
  await count(8)
  await key(a, 'e')
  await count(9)
  await prompt('Get out of bed')
  await sleep(650)
  await shot(a, 'ten-asleep')
  await key(a, 'e')
  await count(8)
  await prompt('Go to bed')

  await page.setViewportSize(desktop)
  t.pose(9, loftX + 5.2 / loftScale, readingNookZ / loftScale)
  await sleep(700)
  await shot(a, 'ten-nook')
  t.pose(9, entry.x, entry.z)
  await sleep(500)
  await keys(a, 's')
  await together((q) => !indoors(q.s.players[a.id]), 'automatic exit')
  await keys(a)
  await sleep(650)
  assert(Math.cos(a.p.face) < -0.99 && Math.cos(a.p.yaw) > 0.99)
  await shot(a, 'yard')
  await enter()
  mates[3].send('e')
  await count(9)
  await approach()
  t.advance(t.s.deadline - t.s.now - 22500)
  await sleep(700)
  await shot(a, 'ten-night')
  const tip = await page.locator('#prompt').boundingBox()
  assert(tip.x + tip.width < desktop.width / 2 - 70, 'the prompt stays clear of the elf')
  await key(a, 'e')
  await together((q) => q.s.phase === 'tally' && q.s.bedtime, 'all ten settled early')
  t.advance(t.s.deadline - t.s.now)
  await phase(all, 'snowflake', 10500)
  await sleep(1700)
  await shot(a, 'ten-vote')
  assert.deepEqual(d.errors, [])
  console.log('Ten peers agreed on bedtime, wake-up, automatic exit and Slumber.')
} finally {
  await d?.browser.close()
  await game.close()
}
