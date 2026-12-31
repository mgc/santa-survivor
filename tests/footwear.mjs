import { browserGame } from './browser-game.mjs'
import {
  action,
  agree,
  assert,
  driver,
  freeMouse,
  key,
  keys,
  look,
  ready,
  shot,
  sleep,
  until,
} from './driver.mjs'
import { bench } from '../src/game/yard.ts'
import { timber } from '../src/game/terrain.ts'
import { bearing } from '../src/game/geometry.ts'

// Stage the order payout, stock and starting positions. Use the regular
// upgrade tree, Workbench, pickup and movement controls on two peers.
// The same straight descent as the collision suite, with 30 m before the first tree.
const game = await browserGame({ staged: true, mapSeed: 0 })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const room = game.room
const both = (check, why) => agree(d.crew, check, 5000, why)
const prompt = (p, text) =>
  p.page.locator('#prompt').filter({ hasText: text }).waitFor({ timeout: 4500 })
const loose = (q, kind) => q.s.dropped.find((drop) => drop.item.kind === kind)
const wearing = (q, p) => q.s.players[p.id].footwear?.kind
async function place(p, x, z, yaw, dy = 0) {
  room.pose(p.i, x, z, p.p.yaw)
  await until(() => Math.hypot(p.p.x - x, p.p.z - z) < 0.25, 4500, 'position ' + p.p.name)
  await sleep(250)
  await look(p, yaw, dy)
  await sleep(350)
}
try {
  const [red, blue] = await d.pair(1440, 900)
  await ready(d.crew)
  room.advance(15000)
  room.change((s) => {
    s.bank = 13 // One opening point brings the pair to 4 + 6 + 4.
  })
  for (const phase of ['tally', 'snowflake']) {
    room.advance(room.s.deadline - room.s.now)
    await both((q) => q.s.phase === phase, phase)
  }
  for (const id of ['walk', 'skis', 'shoes']) {
    await red.page.click('[data-node=' + id + ']')
    if (id !== 'walk') await shot(red, 'design-' + id)
    await red.page.click('[data-buy=' + id + ']')
    await both((q) => q.s.chosen[id], 'unlock ' + id)
  }
  await both((q) => q.s.bank === 0 && q.s.chosenPrices.shoes === 4, 'shared Snowshoes price')
  for (const p of d.crew) await p.page.click('[data-ready]')
  await both(
    (q) => q.s.phase === 'working' && q.s.owned.includes('shoes') && q.s.owned.includes('skis'),
    'new day',
  )
  assert(d.crew.every((p) => !p.p.footwear))
  console.log('✓ Both recipes unlock for the team. Both players still wear boots.')
  room.change((s) => {
    s.stock.wood = 2
    s.stock.stick = 5
    s.weather = 'sun'
    s.lastStormDay = 1
    s.crows = []
  })
  await place(red, bench.x - 2.6, bench.z + 3.6, 0.85)
  await place(blue, bench.x, bench.z + 1.65, 0)
  for (const [kind, name] of [
    ['shoes', 'Snowshoes'],
    ['skis', 'Cross-Country Skis'],
  ]) {
    await prompt(blue, 'Workbench')
    await key(blue, 'e')
    const tab = blue.page.locator('[data-family=Mobility]')
    await blue.page.waitForSelector('[data-craft=shoes]')
    if (await tab.count()) await tab.click()
    const recipe = blue.page.locator('[data-craft=' + kind + ']:enabled')
    await recipe.waitFor({ timeout: 4000 })
    if (kind === 'shoes') await shot(blue, 'workbench')
    await recipe.click()
    await both((q) => loose(q, kind), 'craft ' + kind)
    await prompt(blue, 'Wear ' + name)
    if (kind === 'skis') await prompt(blue, 'Drops Snowshoes')
    await shot(blue, 'pickup-' + kind)
    await key(blue, 'e')
    await both((q) => wearing(q, blue) === kind && !loose(q, kind), 'wear ' + kind)
    assert(!red.p.footwear)
  }
  await both((q) => !q.s.stock.wood && !q.s.stock.stick && loose(q, 'shoes'), 'paid and swapped')
  const pair = loose(red, 'shoes')
  await place(blue, timber.x, timber.z, Math.PI)
  await place(red, pair.x, pair.z + 1.2, 0)
  await prompt(red, 'Wear Snowshoes')
  await key(red, 'e')
  await both((q) => wearing(q, red) === 'shoes' && wearing(q, blue) === 'skis', 'separate pairs')
  console.log(
    '✓ Blue crafted both pairs for 5 sticks and 2 wood. Red picked up the swapped snowshoes.',
  )

  for (const [wearer, kind, name] of [
    [red, 'shoes', 'Snowshoes'],
    [blue, 'skis', 'Cross-Country Skis'],
  ]) {
    await place(wearer, wearer === blue ? 2 : -2, 12, 0)
    const id = wearer.p.footwear.id
    const button = wearer.page.locator('[data-unstrap]:enabled')
    await button.waitFor()
    if (wearer === blue) await key(wearer, 'b')
    else {
      await freeMouse(wearer)
      await button.click()
    }
    await both((q) => q.s.players[wearer.id].slip?.riseAt, 'both see the brief fall')
    await shot(wearer, 'unstrap-' + kind)
    await both((q) => {
      const elf = q.s.players[wearer.id]
      return !elf.slip && !elf.footwear && elf.hp === 100 &&
        q.s.dropped.filter((d) => d.item.id === id).length === 1
    }, 'stand back up without damage')
    await prompt(wearer, 'Wear ' + name)
    await key(wearer, 'e')
    await both((q) => q.s.players[wearer.id].footwear?.id === id && !loose(q, kind), 'same pair')
  }
  console.log('✓ Click and B each release one pair. Both elves saw the fall and automatic recovery.')
  await place(blue, timber.x, timber.z, Math.PI)
  const witness = { x: timber.x - 3.5, z: timber.z + 6 }
  await place(red, witness.x, witness.z, bearing(witness, { x: timber.x, z: timber.z + 5 }), 35)
  await look(blue, Math.PI)
  await shot(blue, 'timber-run')
  await keys(blue, 'w')
  await until(() => blue.p.vz > 7, 3500, 'ski push')
  await keys(blue)
  const start = blue.p.z
  await both((q) => q.s.players[blue.id].skiGlide && q.s.players[blue.id].vz > 10, 'glide')
  await Promise.all([shot(red, 'watch-skier'), shot(blue, 'glide')])
  await until(() => blue.p.z > start + 9, 3000, 'run downhill')
  await keys(blue, 's')
  await until(() => blue.p.vz < 1, 3000, 'brake')
  await keys(blue)
  await both(
    (q) => !q.s.players[blue.id].skiGlide && Math.abs(q.s.players[blue.id].vz) < 0.1,
    'stop',
  )
  console.log('✓ Both players saw the skier accelerate downhill after release and brake to a stop.')
  const cues = await blue.page.evaluate(() => window.readCues())
  assert(cues.some((e) => e.name === 'ski-pole' && !e.loop))
  assert(cues.some((e) => e.name === 'ski-glide' && e.loop))
  const impacts = (p) => p.page.evaluate(() =>
    window.readCues().filter((e) => e.name === 'wallop').length,
  )
  for (const q of d.crew) assert.equal(await impacts(q), 2, 'one soft landing per pair')
  const tree = { x: timber.x, z: timber.z + 34 }
  const side = { x: tree.x - 3.5, z: tree.z - 3.1 }
  await place(red, side.x, side.z, bearing(side, tree))
  await place(blue, timber.x, timber.z, Math.PI)
  room.change((s, [, b]) => {
    b.hand = { id: ++s.serial, kind: 'axe' }
  })
  await both((q) => q.s.players[blue.id].hand?.kind === 'axe', 'cargo')
  const axe = blue.p.hand.id
  const skis = blue.p.footwear.id
  await keys(blue, 'w')
  await until(() => blue.p.vz > 7, 2500, 'second push')
  await keys(blue)
  await both((q) => q.s.players[blue.id].vz > 21, 'fast descent')
  await both((q) => q.s.players[blue.id].knock?.ride === 'skis', 'both saw the ski fall')
  await shot(blue, 'crash')
  await both(
    (q) =>
      q.s.players[blue.id].hp === 65 &&
      !q.s.players[blue.id].hand &&
      !wearing(q, blue) &&
      q.s.dropped.filter((drop) => drop.item.id === skis).length === 1 &&
      q.s.dropped.filter((drop) => drop.item.id === axe).length === 1,
    'one impact, one loose axe and one loose pair of skis',
  )
  for (const q of d.crew) assert.equal(await impacts(q), 3, 'one additional impact on crashing')
  await sleep(650)
  await look(blue, bearing(blue.p, loose(blue, 'skis')))
  await prompt(blue, 'Wear Cross-Country Skis')
  await key(blue, 'e')
  await both(
    (q) => q.s.players[blue.id].footwear?.id === skis && !loose(q, 'skis'),
    'recovered skis',
  )
  console.log(
    '✓ Both peers saw the guest lose the axe and skis in a crash and pick the skis up again.',
  )

  await place(red, timber.x, timber.z + 30, 0)
  await place(blue, timber.x, timber.z, Math.PI)
  room.change((s) => {
    s.sleds.push({
      ...timber,
      yaw: Math.PI,
      id: ++s.serial,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [],
    })
  })
  await both((q) => q.s.sleds.length, 'sled')
  await key(blue, 'v')
  await both((q) => q.s.players[blue.id].sled, 'boarded')
  await keys(blue, 'w')
  await until(() => blue.p.vz > 7, 2500, 'sled push')
  await keys(blue)
  await both(
    (q) => !q.s.players[red.id].hp && q.s.players[red.id].knock?.cause === 'ram',
    'sled hit Red',
  )
  await both((q) => {
    const b = q.s.players[blue.id]
    return b.knock?.ride === 'sled' && b.hp === 30 && !b.sled && q.s.sleds[0].crashAt
  }, 'sled crash')
  const parked = blue.s.sleds[0].z
  await sleep(800)
  for (const q of d.crew) {
    assert(Math.abs(q.s.sleds[0].z - parked) < 0.05)
    assert.equal(wearing(q, blue), 'skis')
    assert.equal(q.s.players[red.id].hp, 0)
  }
  await place(blue, red.p.x, red.p.z - 1.3, Math.PI)
  await action(blue, 'revive')
  await both((q) => q.s.players[red.id].hp === 50, 'Red revived')
  console.log(
    '✓ The guest sled knocked down the host, crashed, stayed parked and let the guest revive the host.',
  )
  await place(blue, timber.x, timber.z, Math.PI)
  const powder = { x: timber.x, z: timber.z + 24 }
  await place(
    red,
    powder.x - 7,
    powder.z + 1,
    bearing({ x: powder.x - 7, z: powder.z + 1 }, powder),
  )
  room.change((s) => Object.assign(s.barrels[0], powder))
  await both((q) => q.s.barrels[0].z === powder.z, 'barrel in the ski run')
  const barrel = blue.s.barrels[0].id
  await keys(blue, 'w')
  await until(() => blue.p.vz > 7, 2500, 'third push')
  await keys(blue)
  await both(
    (q) =>
      q.s.players[blue.id].knock?.id === barrel &&
      !q.s.players[blue.id].hp &&
      !wearing(q, blue) &&
      loose(q, 'skis')?.item.id === skis &&
      !q.s.barrels.some((b) => b.id === barrel),
    'guest ski collision detonated powder on both peers',
  )
  await shot(red, 'barrel')
  assert.equal(red.p.hp, 50)
  console.log('✓ The guest skied into a barrel. Both peers saw the blast knock the skier down.')
  assert.deepEqual(d.errors, [])
} catch (error) {
  console.error(error)
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
