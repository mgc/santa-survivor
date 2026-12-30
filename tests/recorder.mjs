import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, ready, shot, sleep, tune, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { bedside, indoors } from '../src/game/interior.ts'
import { east, spawn } from '../src/game/yard.ts'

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
    assert.equal(a.s.recorderHunt, null)
    const heardHowl = await a.page.evaluate(() => window.readCues().some((c) => c.name === 'howl'))
    assert.equal(heardHowl, false)
  }

  // A single tap by the guest must reach the coordinator even if the two
  // mouse events fall within one frame. Put the host directly in the way.
  game.room.change((s) => {
    s.enemies = []
  })
  game.room.pose(0, east.x, east.z)
  game.room.pose(1, spawn[1].x, spawn[1].z)
  await agree(d.crew, (a) => !a.s.enemies.length && !indoors(a.p))
  await sleep(tune.bedtimeMs + 300) // Allow belt controls after the door fade.
  await page.keyboard.press('1')
  await both((p) => p.hand?.id === id)
  await page.mouse.click(640, 360)
  await agree(
    d.crew,
    (a) =>
      a.s.recorderHunt?.player === guest.id &&
      a.s.enemies.length === 1 &&
      a.s.recorderHunt.wolf === a.s.enemies[0].id,
    4000,
    'one shared wolf for the guest',
  )
  await both((p) => !p.playingRecorder)
  await Promise.all(
    d.crew.map((a) =>
      a.page.waitForFunction(
        () => {
          const howl = window.playing('howl')
          return howl?.model === 'HRTF' && howl.rms > 0.003 && Math.abs(howl.pan) > 0.12
        },
        null,
        { timeout: 3000 },
      ),
    ),
  )
  await page.mouse.click(640, 360)
  await page.keyboard.press('1')
  await both((p) => p.pack[0]?.id === id)
  await agree(d.crew, (a) => a.s.players[guest.id].hp < 100, 14000, 'wolf caught guest')
  for (const a of d.crew) {
    assert.equal(a.s.enemies.length, 1)
    assert.equal(a.s.players[host.id].hp, 100)
    const howls = await a.page.evaluate(() => window.readCues().filter((c) => c.name === 'howl'))
    assert.equal(howls.length, 1)
    assert(!howls[0].loop && howls[0].offset > 0)
  }
  assert.deepEqual(d.errors, [])
  console.log(
    'Both peers heard the tune and saw one trail wolf chase the guest after the music stopped.',
  )
} finally {
  await d.browser.close()
  await game.close()
}
