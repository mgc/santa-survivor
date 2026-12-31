// Use two actual game clients. The fixture just skips the first two
// days, brings supplies and sets up a clear run toward a fixed obstacle.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  gpu,
  key,
  keys,
  look,
  ready,
  save,
  shot,
  sleep,
  until,
} from './driver.mjs'
import { atRest, gallop, newHorse } from '../src/game/horse.ts'
import { icePatches, onIce } from '../src/game/ice.ts'
import { holly } from '../src/game/terrain.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const g = game.room
const { crew } = d
const seen = (test, label) => agree(crew, test, 5000, label)
const wood = Array(4).fill('wood')
const supplies = ['wood', 'ice', 'berry', 'cone']
const report = { errors: d.errors }
async function place(a, x, z, yaw, pitch = 0) {
  g.pose(a.i, x, z, yaw)
  await until(() => dist(a.p, { x, z }) < 0.18, 4000, 'place ' + a.i)
  await sleep(250)
  await look(a, yaw, pitch)
}
function give(i, item) {
  g.change((s, people) => {
    people[i].hand = item ? { ...item, id: ++s.serial } : null
  })
}
try {
  const red = await d.open(d.url, 0, 1440, 810)
  const blue = await d.open(await d.invite(red), 1, 1440, 810)
  await seen((a) => Object.keys(a.s.players).length === 2, 'two elves')
  for (const a of crew) a.dragStep = 32
  await ready(crew)
  report.graphics = await gpu(red)
  await Promise.all(
    crew.map(async (a) => {
      await a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
      if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson')))
        await key(a, 'j')
    }),
  )
  g.change((s) => {
    s.day = 3
    s.weather = 'sun'
    s.enemies = []
    s.horse = newHorse(s.now)
    s.horse.motion.until = s.now + 15000
  })
  await seen((a) => a.s.horse?.motion.mode === 'graze', 'Holly Hollow')
  await Promise.all([
    place(red, holly.x, holly.z + 2.18, 0, -45),
    place(blue, holly.x + 0.63, holly.z - 2.12, -2.79, -48),
  ])
  await sleep(500)
  await shot(red, 'graze')
  assert.equal(await red.page.locator('.horse:visible').count(), 0)
  give(0, { kind: 'bundle', items: ['berry'] })
  await seen((a) => a.s.players[red.id].hand?.items?.[0] === 'berry', 'berry')
  await sleep(370)
  await red.page.locator('#prompt').filter({ hasText: 'Tame Horse' }).waitFor()
  await shot(red, 'berry')
  await key(red, 'e')
  await seen((a) => a.s.horse.tamedAt !== null && !a.s.players[red.id].hand, 'tamed')
  const input = red.page.locator('#horse-name')
  await input.waitFor()
  assert.equal(await blue.page.isVisible('#horse-naming'), false)
  const suggested = await input.inputValue()
  assert.match(
    suggested,
    /^(420BLAZEIT|Dr\. Neigh|Capt\. Clip Clop|Prof\. Hay|Mr\. Bit|Ivy's Mount|Paul Revere)$/,
  )
  await shot(red, 'naming')
  await red.page.locator('#horse-naming button').click()
  await seen((a) => a.s.horse.name === suggested, 'suggested name')
  await input.waitFor({ state: 'hidden' })

  // Replay the naming step to test editing instead of accepting the suggestion.
  g.change((s) => {
    s.horse.name = null
  })
  await input.waitFor()
  await input.click()
  assert.equal(await input.inputValue(), '')
  await input.pressSequentially('Max <3')
  await input.click()
  assert.equal(await input.inputValue(), 'Max <3')
  await red.page.locator('#horse-naming button').click()
  await seen((a) => a.s.horse.name === 'Max <3', 'named')
  await input.waitFor({ state: 'hidden' })
  await sleep(645)
  await shot(red, 'hearts')
  await key(red, 'e')
  await seen((a) => a.s.players[red.id].horse === 'front', 'first rider')
  await sleep(990)
  await shot(blue, 'one')
  give(1, { kind: 'bundle', items: wood })
  await seen((a) => a.s.players[blue.id].hand?.items?.length === 4, 'wood')
  await key(blue, 'e')
  await seen((a) => a.s.players[blue.id].horse === 'rear', 'rear seat with wood')
  await sleep(130)
  await shot(blue, 'boarding')
  await sleep(890)
  await shot(red, 'driver')
  await look(blue, -2.89, 0)
  await sleep(360)
  await shot(blue, 'wood')
  g.change((s, elves) => {
    elves[1].strongUntil = s.now + 21000
    s.owned = ['walk', 'shoes']
    for (const p of elves) p.footwear = { kind: 'shoes', id: ++s.serial }
  })
  give(1, { kind: 'bundle', items: Array(8).fill('wood') })
  await seen((a) => a.s.players[blue.id].hand?.items?.length === 8, 'eight logs')
  await sleep(320)
  await shot(blue, 'eight')
  for (const [name, item] of [
    ['mixed', { kind: 'bundle', items: supplies }],
    ['present', { kind: 'train', wrap: 'bag' }],
  ]) {
    give(1, item)
    await seen(
      (a) =>
        a.s.players[blue.id].hand?.kind === item.kind &&
        (!item.items || a.s.players[blue.id].hand.items[1] === 'ice'),
      'passenger ' + name,
    )
    await sleep(360)
    await shot(blue, name)
  }
  give(1, { kind: 'bundle', items: wood })
  await seen((a) => a.s.players[blue.id].hand?.items?.[2] === 'wood', 'loaded')
  const load = structuredClone(blue.p.hand)
  await keys(blue, 'wd')
  await sleep(410)
  assert.ok(dist(blue.s.horse.motion, holly) < 0.15)
  await keys(blue)
  await keys(red, 'wa')
  await until(() => Math.abs(blue.s.horse.motion.turnRate) > 0.33, 2100, 'loaded turn')
  await sleep(275)
  await shot(blue, 'turn')
  await keys(red)
  await sleep(550)
  assert.deepEqual(blue.p.hand, load)
  await key(red, 'e')
  await seen((a) => a.s.players[blue.id].horse === 'front' && !a.s.players[red.id].horse, 'handoff')
  await sleep(675)
  await shot(blue, 'handoff')
  await key(blue, 'e')
  await seen((a) => a.s.horse.riders.length === 0, 'both down')
  await sleep(748)
  assert.deepEqual(blue.p.hand, load)
  await shot(blue, 'dismount')
  await place(blue, holly.x + 9, holly.z + 11, -0.25)
  await sleep(550)
  await shot(blue, 'indicator')
  await look(blue, 0.709)
  await blue.page.waitForSelector('.horse.bearing:visible')
  assert.match(await blue.page.locator('.horse.bearing:visible').innerText(), /Max <3/)
  await shot(blue, 'direction')
  await seen((a) => a.s.horse.motion.mode === 'graze', 'back to grazing')
  for (const a of crew) {
    assert.equal(a.p.hp, 100, 'ordinary dismount keeps full health')
    const heard = await a.page.evaluate(() =>
      window.readCues().some((e) => e.name === 'horse-crash'),
    )
    assert.equal(heard, false, 'ordinary dismount stays quiet')
  }
  console.log('✓ Day 3, berry, two riders, loaded passenger, handoff, dismount, grazing')
  g.change((s) => {
    const h = s.horse
    h.parked = { x: 0, z: -1.5, yaw: Math.PI }
    h.motion = { ...atRest(h.parked, s.now), mode: 'stand', until: s.now + 18000 }
    h.revision++
  })
  await seen((a) => Math.abs(a.s.horse.motion.z + 1.5) < 0.1, 'start of gallop')
  give(0, { kind: 'train', wrap: 'bag' })
  await seen((a) => a.s.players[red.id].hand?.kind === 'train', 'gift')
  const gift = structuredClone(red.p.hand)
  await Promise.all([place(red, 1.51, -1.5, Math.PI, 38), place(blue, -1.61, -1.5, Math.PI, 33)])
  await key(red, 'e')
  await seen((a) => a.s.players[red.id].horse === 'front', 'first rider back')
  await key(blue, 'e')
  await seen((a) => a.s.players[blue.id].horse === 'rear', 'rear rider back')
  await sleep(585)
  await look(blue, 0.56, 68)
  await keys(red, 'w')
  await sleep(530)
  await key(red, 'Space')
  await until(() => red.s.horse.motion.vz > 10, 3000, 'canter')
  await shot(blue, 'tracks')
  await until(() => red.s.horse.motion.vz >= gallop - 0.01, 3000, 'gallop')
  report.speed = red.s.horse.motion.vz
  await shot(red, 'gallop')
  await seen((a) => a.p.knock?.cause === 'fall', 'ejected on impact')
  await keys(red)
  await shot(blue, 'impact')
  await sleep(710)
  report.crashes = []
  for (const a of crew) {
    const impacts = await a.page.evaluate(() =>
      window.readCues().filter((e) => e.name === 'horse-crash' || e.name === 'wallop'),
    )
    assert.deepEqual(
      impacts.map((e) => e.name),
      ['horse-crash'],
      'one collision and whinny per listener',
    )
    assert.equal(impacts[0].state, 'running')
    report.crashes.push(impacts[0])
    assert.equal((await a.page.locator('.plaque.hp:visible').innerText()).trim(), '65')
    assert.equal(a.p.horse, null)
    assert.equal(a.s.horse.riders.length, 0)
    for (const [rider, item] of [
      [red, gift],
      [blue, load],
    ]) {
      assert.equal(a.s.players[rider.id].hp, 65, 'each rider loses 35 HP once')
      assert.equal(a.s.players[rider.id].hand, null)
      const drops = a.s.dropped.filter((d) => d.item.id === item.id)
      assert.equal(drops.length, 1)
      assert.deepEqual(drops[0].item, item)
      assert.ok(dist(drops[0], a.s.players[rider.id]) < 1)
    }
  }
  await shot(red, 'landed')
  for (const [rider, item] of [
    [red, gift],
    [blue, load],
  ]) {
    const drop = rider.s.dropped.find((d) => d.item.id === item.id)
    await look(rider, Math.atan2(drop.x - rider.p.x, rider.p.z - drop.z))
    await key(rider, 'e')
    await seen((a) => a.s.players[rider.id].hand?.id === item.id, 'recovered ' + item.kind)
  }
  assert.deepEqual(blue.p.hand, load)
  assert.deepEqual(red.p.hand, gift)
  await sleep(650)
  await shot(blue, 'recovered')
  console.log(
    '✓ Full gallop, tracks, bounce, 35 HP lost per rider, one whinny per listener, both loads recovered',
  )

  // Turn across the east patch and let go. Both clients must see the
  // loaded horse slide sideways onto snow before coming to a stop.
  const { z } = icePatches[1]
  const yaw = Math.PI / 2
  g.change((s) => {
    const h = s.horse
    h.parked = { x: 3.85, z, yaw }
    h.motion = { ...atRest(h.parked, s.now), mode: 'stand', until: s.now + 18000 }
    h.revision++
  })
  await seen((a) => Math.abs(a.s.horse.motion.x - 3.85) < 0.1, 'ice approach')
  await Promise.all([place(red, 3.85, z - 1.6, yaw), place(blue, 3.85, z + 1.6, yaw)])
  await key(red, 'e')
  await seen((a) => a.s.players[red.id].horse === 'front', 'driver with parcel')
  await key(blue, 'e')
  await seen((a) => a.s.players[blue.id].horse === 'rear', 'passenger with logs')
  await look(blue, -0.25)
  await keys(red, 'w')
  await until(
    () => {
      const { x, z } = red.s.horse.motion
      return onIce(x, z)
    },
    4000,
    'reach ice',
  )
  await keys(red, 'a')
  await until(() => red.s.horse.motion.yaw < 0.68, 2000, 'turn on ice')
  await keys(red)
  const release = red.s.horse.motion.x
  await seen((a) => {
    const m = a.s.horse.motion
    return onIce(m.x, m.z) && m.yaw < 0.8 && m.vx > 4
  }, 'sideways slide')
  for (const a of crew) assert.match(await a.page.locator('#prompt').innerText(), /Sliding/)
  await shot(blue, 'slide')
  await seen(
    (a) => a.s.horse.motion.x > icePatches[1].x + 2 && a.s.horse.motion.vx > 3,
    'carry speed across ice',
  )
  await seen((a) => !a.s.horse.motion.vx && !a.s.horse.motion.vz, 'stop on snow')
  for (const a of crew) {
    const m = a.s.horse.motion
    assert.ok(!onIce(m.x, m.z) && m.x > release + 5)
    assert.deepEqual(a.s.horse.riders, [red.id, blue.id])
    assert.deepEqual(a.s.players[red.id].hand, gift)
    assert.deepEqual(a.s.players[blue.id].hand, load)
    assert.ok(!a.p.slip)
  }
  report.slide = { release, stop: red.s.horse.motion.x }
  await shot(blue, 'snow')
  console.log('✓ Both riders slide across ice, stop on snow and keep their cargo')
  assert.deepEqual(d.errors, [])
  report.network = d.network()
  await save('horse', report)
  await d.finishVideo()
} catch (error) {
  console.error(error, g.s.horse)
  await d.debug().catch(() => {})
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
