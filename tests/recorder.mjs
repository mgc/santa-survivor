import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, ready, shot, sleep, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { bedside, indoors } from '../src/game/interior.ts'

// Let the guest play so the lure has to reach the coordinator. Listen to
// the decoded source on both peers, including the first unlocked press.
const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
try {
  const [host, guest] = await d.pair()
  await ready(d.crew)
  const page = guest.page
  await page.bringToFront()
  game.room.pose(0, bedside.x + 4, bedside.z + 2)
  game.room.pose(1, bedside.x + 1.48, bedside.z + 1.25)
  await page.locator('#prompt').filter({ hasText: 'Pick up Recorder' }).waitFor()
  await sleep(1600)
  await shot(guest, 'bedside')
  const id = guest.s.bedsideRecorder
  const both = (fn) => agree(d.crew, (a) => fn(a.s.players[guest.id]), 3500, 'recorder pose')
  const audio = (active) =>
    Promise.all(
      d.crew.map((a) =>
        a.page.waitForFunction((active) => {
          const source = window.playing('recorder')
          return (
            source?.loop && (active ? source.rms > 0.001 : source.rms === 0 && source.level < 0.002)
          )
        }, active),
      ),
    )
  await page.keyboard.press('e')
  await both((p) => p.hand?.id === id)
  await page.keyboard.press('2')
  await both((p) => p.pack[1]?.id === id)
  await page.keyboard.press('2')
  await both((p) => p.hand?.id === id)
  await page.mouse.move(640, 360)
  await page.mouse.down()
  await both((p) => p.playingRecorder)
  await audio(true)
  await shot(guest, 'playing')
  await page.mouse.up()
  await both((p) => !p.playingRecorder)
  await audio(false)
  game.room.change((s) => spawnEnemy(s, 'wolf', { x: -46, z: -16 }, 0))
  await until(() => host.s.enemies.length === 1)
  await page.mouse.down()
  await until(() => host.s.enemies.some(indoors), 14000, 'wolf entered cabin')
  await audio(true)
  await page.keyboard.press('1')
  await both((p) => !p.playingRecorder && p.pack[0]?.id === id)
  await page.mouse.up()
  await audio(false)
  await until(() => !host.s.enemies.some(indoors), 3000, 'wolf returned outside')
  for (const a of d.crew) {
    const cues = await a.page.evaluate(() => window.readCues().filter((c) => c.name === 'recorder'))
    assert.equal(cues.length, 2)
    assert(cues.every((c) => c.offset === 0 && c.loop))
  }
  assert.deepEqual(d.errors, [])
  console.log(
    'Both peers heard the recorder, saw the wolf pursue the guest and stopped on release or stow.',
  )
} finally {
  await d.browser.close()
  await game.close()
}
