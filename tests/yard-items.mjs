import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  key,
  keys,
  look,
  ready,
  shot,
  sleep,
  until,
} from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { chest, snowPile } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
const t = game.room
const both = (check, message) => agree(d.crew, check, 4400, message)
const cues = (a) => a.page.evaluate(() => window.readCues().map((e) => e.name))

try {
  const [red, blue] = await d.pair()
  await ready(d.crew)
  await Promise.all(
    d.crew.map((a) => a.page.waitForFunction(() => window.mixer('forest')?.[0] > 0.04)),
  )
  await shot(red, 'yard')

  // A guest deploys and walks into their own trap. Keep walking through
  // the catch so both the remote correction and the release are exercised.
  t.pose(0, 7, 6, 0)
  t.pose(1, 10, 6, 0)
  t.change((s, [, b]) => {
    b.hand = { id: ++s.serial, kind: 'trap' }
  })
  await both((a) => a.s.players[blue.p.id].hand?.kind === 'trap', 'guest has a trap')
  await look(blue, 0)
  await key(blue, 'e')
  await both((a) => a.s.defenses.length === 1, 'trap placed')
  const serial = blue.s.defenses[0].id
  await blue.page.locator('#prompt').filter({ hasText: 'Pick up trap' }).waitFor()
  await sleep(160)
  await key(blue, 'e')
  await both(
    (a) => !a.s.defenses.length && a.s.players[blue.id].hand?.id === serial,
    'trap recovered',
  )
  await sleep(160)
  await key(blue, 'e')
  await both((a) => a.s.defenses[0]?.id === serial, 'same trap placed again')
  await keys(blue, 'w')
  await both((a) => a.s.players[blue.p.id].hp === 60 && a.s.blood.length === 1, 'guest caught')
  await blue.page.locator('#warning').filter({ hasText: 'Trapped' }).waitFor({ timeout: 2000 })
  await red.page
    .locator('#labels > div:visible')
    .filter({ hasText: 'Blue · Trapped' })
    .waitFor({ timeout: 1500 })
  for (const a of d.crew)
    assert.doesNotMatch(await a.page.locator('#labels').innerText(), /Trap resets/)
  await key(blue, 'Space')
  await sleep(130)
  await shot(blue, 'trapped')
  await sleep(280)
  await shot(red, 'caught')
  for (const a of d.crew) {
    const p = a.s.players[blue.p.id]
    assert.equal(p.y, 0)
    assert(dist(p, p.trap) < 0.01)
    assert.deepEqual(
      (await cues(a)).filter((name) => ['strike', 'elf-cry'].includes(name)),
      ['strike', 'elf-cry'],
    )
  }
  const jaws = blue.p.trap
  assert.equal(jaws.until - blue.s.defenses[0].fireAt, 10000)
  t.pose(0, jaws.x - 1.45, jaws.z, Math.PI / 2)
  await red.page.locator('#prompt').filter({ hasText: 'Free Blue from trap' }).waitFor()
  await red.page.keyboard.down('e')
  await blue.page
    .locator('#warning')
    .filter({ hasText: 'Red is freeing you' })
    .waitFor({ timeout: 1600 })
  await both((q) => !q.s.players[blue.p.id].trap, 'rescued on both clients')
  await red.page.keyboard.up('e')
  assert.equal(blue.p.hp, 60)
  assert(blue.s.now < jaws.until)
  await until(() => dist(blue.p, jaws) > 0.5, 3300, 'trap opens')
  await keys(blue)
  t.change((s) => {
    const v = { ...s.defenses[0], x: 4, id: ++s.serial, fireAt: 0 }
    s.defenses.push(v)
    spawnEnemy(s, 'wolf', v, 30000)
  })
  await both((a) => a.s.blood.length === 2 && a.s.defenses[1]?.fireAt, 'wolf caught')
  await sleep(450)
  for (const a of d.crew)
    assert.equal((await cues(a)).filter((name) => name === 'wolf-whine').length, 1)
  console.log('Guest immobilized, released and moving again. Both clients heard each victim once.')
  t.change((s, [a]) => {
    s.enemies = []
    a.hp = 0
    a.hitAt = s.now
  })
  t.pose(0, 3.6, 10.8, 0)
  t.pose(1, 2.35, 11.8, 0)
  const prompt = blue.page.locator('#prompt')
  await prompt.filter({ hasText: 'Revive Red' }).waitFor()
  assert.match(await prompt.innerText(), /Hold/)
  await blue.page.keyboard.press('e', { delay: 280 })
  await sleep(540)
  assert.equal(red.p.hp, 0)
  await blue.page.keyboard.down('e')
  await until(() => blue.p.revive?.id === red.p.id, 1500)
  const start = blue.p.revive.at
  await Promise.all([
    sleep(220),
    red.page
      .locator('#warning')
      .filter({ hasText: 'Blue is reviving you' })
      .waitFor({ timeout: 1000 }),
  ])
  const progress = await prompt.locator('.meter i').evaluate((e) => parseFloat(e.style.width))
  assert(progress > 0 && progress < 100)
  await Promise.all([shot(blue, 'reviving'), shot(red, 'being-revived')])
  await both((a) => a.s.players[red.p.id].hp === 50, 'hold restores half health')
  await blue.page.keyboard.up('e')
  assert(red.p.healAt - start >= 700)
  console.log('Short tap cancelled. Held E revived Red after', red.p.healAt - start, 'ms')

  // Store a second bow beside the first, then retrieve the exact one selected.
  t.pose(1, chest.x, chest.z + 1.8, 0)
  t.change((s, [, b]) => {
    s.shelf.push(
      { kind: 'grenade', id: ++s.serial },
      { kind: 'bow', id: ++s.serial },
      { kind: 'car', id: ++s.serial },
    )
    b.hand = { kind: 'bow', id: ++s.serial }
  })
  await both((a) => a.s.players[blue.p.id].hand?.kind === 'bow', 'bow in hand')
  const id = blue.p.hand.id
  await look(blue, 0)
  await key(blue, 'Tab')
  const menu = blue.page.locator('#modal')
  await menu.locator('[data-store]').click({ timeout: 3000 })
  await both((a) => a.s.shelf.length === 4, 'bow stored')
  await key(blue, 'Tab')
  const take = menu.locator('[data-take="' + id + '"]')
  await take.waitFor({ timeout: 2000 })
  const text = await menu.innerText()
  assert.match(text, /Grenade/)
  assert.match(text, /Loose toy/)
  assert.doesNotMatch(text, /\bTag\b/i)
  for (const item of blue.s.shelf) assert(!text.includes(String(item.id)))
  await shot(blue, 'shelf')
  await take.click()
  await both((a) => a.s.players[blue.p.id].hand?.id === id, 'selected bow retrieved')
  console.log('Chest hides internal IDs, keeps gift hints and distinguishes identical bows.')

  const { x, z } = snowPile
  // Throw down the side of the yard, just off the line of the crosshair
  // and well beyond the reach of a grenade.
  t.pose(0, x - 0.85, z + 17.8, 0)
  t.pose(1, x + 1.42, z + 5.5, 0)
  t.change((s, [a]) => {
    a.hp = 100
    a.healAt = 0
    s.defenses = []
  })
  await both((a) => Math.abs(a.s.players[blue.p.id].x - x - 1.42) < 0.05, 'beside the house')
  await look(blue, 0)
  await sleep(360)
  assert.doesNotMatch(await blue.page.locator('#labels').innerText(), /\bSnowballs\b/i)
  await shot(blue, 'pile')
  t.pose(1, x, z + 1.8, 0)
  await prompt.filter({ hasText: 'Pick up snowball' }).waitFor({ timeout: 4000 })
  await sleep(360)
  assert.doesNotMatch(await blue.page.locator('#labels').innerText(), /\bSnowballs\b/i)
  await shot(blue, 'snowballs')
  await key(blue, 'e')
  await both((a) => a.s.players[blue.p.id].hand?.kind === 'snowball', 'ball in hand')
  assert.equal(blue.p.pack[0].id, id)
  await look(blue, Math.PI)
  await blue.page.locator('#dot.aim.risk').waitFor({ state: 'attached', timeout: 3000 })
  await sleep(460)
  await shot(blue, 'aim')
  await key(blue, 'c')
  await both((a) => a.s.snowballs.length === 1, 'ball in flight')
  const fired = blue.p.fireAt
  const { releaseAt } = blue.s.snowballs[0]
  assert(releaseAt - fired <= 100)
  await until(() => blue.s.now >= releaseAt + 92)
  const flight = shot(blue, 'throw')
  await both(
    (a) => a.s.players[red.p.id].hp === 99 && a.s.flashes.some((f) => f.kind === 'snow'),
    'direct hit',
  )
  // The flash lives for only 700 ms. Read both snapshots before waiting
  // for Chromium to encode the screenshots.
  for (const a of d.crew) {
    const puff = a.s.flashes.find((f) => f.kind === 'snow')
    assert(puff.at - fired < 520, 'quick throw over 16 metres')
    assert(puff.height > 0.65, 'hit above the boots')
  }
  await flight
  await sleep(72)
  await shot(blue, 'puff')
  await sleep(220)
  for (const a of d.crew) {
    assert.equal(a.s.snowballs.length, 0)
    assert.equal(a.s.players[blue.p.id].hand, null)
    assert.equal((await cues(a)).filter((name) => name === 'timber-snow').length, 1)
    assert(!(await cues(a)).includes('powder'))
  }
  console.log('Both peers saw one damage and one puff from a 16-metre throw using bow aim.')
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await game.close()
}
