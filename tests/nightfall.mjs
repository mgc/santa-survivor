import { browserGame } from './browser-game.mjs'
// Two clients use Dream Upgrades and play the dusk roll. Stage a shared
// blast after the roll to inspect the fall, then join from the same link.
import {
  agree,
  assert,
  bearing,
  dist,
  driver,
  key,
  look,
  phase,
  ready,
  save,
  shot,
  shots,
  sleep,
  tune,
  until,
} from './driver.mjs'
import { buy } from './journey.mjs'
import { holly } from '../src/game/terrain.ts'
import { spawnEnemy } from '../src/game/combat.ts'

const seed = 642
const game = await browserGame({ staged: true, seed })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 900)
  const t = game.room,
    crew = d.crew
  const log = { mode: 'nightfall', clock: 'isolated fixture', seed, preview: [], falls: [] }
  await ready(crew)
  const vote = async () => {
    await Promise.all(crew.map((a) => a.page.click('[data-ready]')))
    await phase(crew, 'working')
    await Promise.all(crew.map((a) => a.page.waitForSelector('#play:visible')))
  }
  const skip = async (last = false) => {
    t.advance(t.s.deadline - t.s.now + 35)
    await phase(crew, 'tally')
    t.advance((last ? tune.lastTally : tune.tally) + 55)
    await phase(crew, last ? 'siege' : 'snowflake')
  }
  const meet = () =>
    t.change((s) => {
      s.bank = 50
      for (const o of s.orders) o.done = o.qty
    })
  meet()
  await skip()
  await buy(blue, 'walk')
  await buy(red, 'sled')
  await buy(red, 'barricade')
  await vote()
  meet()
  await skip()
  const quota = async (n, name) => {
    for (const a of crew) {
      await a.page
        .locator('#tomorrow strong')
        .filter({ hasText: String(n) })
        .waitFor()
      assert.deepEqual(await a.page.locator('#tomorrow s').allTextContents(), n < 10 ? ['10'] : [])
      assert.equal(await a.page.locator('#planning .applied').count(), (10 - n) / 2)
      assert.doesNotMatch(await a.page.innerText('#planning'), /With both recipes/i)
    }
    await sleep(215)
    log.preview.push(n)
    await shots(crew, name)
  }
  await red.page.click('#planning [data-select="pickaxe"]')
  await red.page.click('[data-buy="pickaxe"]')
  await agree(crew, (a) => a.s.chosen.pickaxe === 'Red')
  await quota(10, 'basic')
  await blue.page.click('#planning [data-select="mechanical"]')
  await blue.page.click('[data-buy="mechanical"]')
  await red.page.locator('[data-node="mechanical"].tonight .i-undo').waitFor()
  await quota(8, 'mechanical')
  await buy(red, 'electronic')
  await quota(6, 'both')
  await blue.page.click('[data-node="mechanical"]')
  assert(await blue.page.isDisabled('[data-undo="mechanical"]'))
  await buy(blue, 'electronic', true)
  await quota(8, 'undo')
  await buy(blue, 'electronic')
  await vote()
  log.orders = t.s.orders.filter((o) => o.day === 3)
  assert.equal(
    log.orders.reduce((n, q) => n + q.qty, 0),
    6,
  )
  assert(log.orders.some((o) => o.kind === 'bird' && o.qty >= 1))
  assert(log.orders.some((o) => o.kind === 'console') && log.orders.some((o) => o.kind === 'robot'))
  t.advance(t.s.deadline - t.s.now - tune.duskStart - 2100)
  // This dusk roll pairs two wolves at Holly. Follow the generated site.
  const trail = { x: holly.x + 4, z: holly.z + 8 }
  const flank = { x: holly.x + 10, z: holly.z + 6 }
  t.pose(0, trail.x, trail.z, holly)
  t.pose(1, flank.x, flank.z, holly)
  await Promise.all([look(red, bearing(trail, holly), 65), look(blue, bearing(flank, holly), 20)])
  assert(!t.s.enemies.length)
  await agree(crew, (a) => a.s.dusk)
  log.wildlife = t.s.enemies.map(({ id, kind, x, z, readyAt }) => ({
    id,
    kind,
    x,
    z,
    delay: readyAt - t.s.now,
  }))
  const pack = log.wildlife.filter((q) => q.kind === 'wolf' && dist(q, holly) < 7)
  assert.equal(pack.length, 2)
  await sleep(600)
  await shots(crew, 'dusk')
  await until(() => red.s.enemies.some((q) => pack.some((b) => q.id === b.id) && q.attackAt > 0))
  await shots(crew, 'chase')
  console.log('dusk', log.wildlife)

  async function blast(kinds, name) {
    const earlier = structuredClone(red.s.corpses)
    const santa = t.s.enemies.find((q) => q.kind === 'santa')
    t.pose(0, 0, 11, 0)
    t.pose(1, 5.1, 7, { x: 0, z: 2 })
    t.change((s, [a, b]) => {
      s.enemies = santa ? [santa] : []
      for (const p of [a, b]) Object.assign(p, { hp: 100, hitAt: 0, healAt: 0, fireAt: 0 })
      a.hand = { kind: 'grenade', id: ++s.serial }
      for (const [i, kind] of kinds.entries()) {
        const q = spawnEnemy(s, kind, { x: (i - (kinds.length - 1) / 2) * 2.45, z: 1.5 }, 15000)
        q.yaw = bearing(q, a)
      }
    })
    await agree(crew, (a) => a.s.players[red.p.id].hand?.kind === 'grenade')
    await Promise.all([look(red, 0, -25), look(blue, bearing(blue.p, { x: 0, z: 2 }), 17)])
    await sleep(510)
    await shots([red, blue], name + '-alive')
    await key(red, 'c')
    await agree(crew, (a) => a.s.corpses.length === earlier.length + kinds.length, 2000, name + ' blast')
    await sleep(221)
    await shots([red, blue], name + '-fall')
    await sleep(710)
    await shots([red, blue], name + '-rest')
    for (const a of crew) {
      assert.deepEqual(a.s.corpses, red.s.corpses)
      assert.deepEqual(a.s.corpses.slice(0, earlier.length), earlier)
      assert.deepEqual(
        a.s.corpses.slice(earlier.length).map((v) => v.kind),
        kinds,
      )
      assert(!a.s.enemies.some((q) => q.kind !== 'santa'))
      assert(!a.s.flashes.some((f) => f.kind === 'wolfDeath'))
    }
    log.falls.push(structuredClone(red.s.corpses))
  }

  await blast(['wolf', 'bear', 'wolf'], 'animals')
  const green = await d.open(red.page.url(), 2)
  await agree(crew, (a) => Object.keys(a.s.players).length === 3)
  t.pose(2, -5.1, 7, { x: 0, z: 1 })
  await until(() => green.p.x < -4.8)
  await look(green, bearing(green.p, { x: 0, z: 1 }), 30)
  await sleep(435)
  // Late joiners can still chop the animals the crew left on the ground.
  assert.deepEqual(green.s.corpses, red.s.corpses)
  assert.equal(green.s.enemies.length, 0)
  log.joinedAfterMs = green.s.now - log.falls[0][0].at
  await shots(crew, 'late')
  meet()
  await skip()
  assert.deepEqual(t.s.corpses, log.falls[0])
  await vote()
  for (const a of crew) assert.deepEqual(a.s.corpses, log.falls[0])
  await sleep(500)
  await shot(red, 'morning')
  meet()
  // Leave a recipe available and enough points for a trap alongside it.
  t.change((s) => {
    s.owned = s.owned.filter((id) => id !== 'electronic')
    s.bank = 8
  })
  await skip()
  await red.page.locator('#planning').filter({ hasText: 'prepare to fight Santa' }).waitFor()
  assert.deepEqual(await red.page.locator('#key > div').allTextContents(), [
    'Available',
    'Proposed',
    'Unlocked',
  ])
  const picks = red.page.locator('#planning .suggestion')
  const ids = () => picks.evaluateAll((items) => items.map((e) => e.dataset.select))
  assert.deepEqual(await ids(), ['trap', 'electronic'])
  await blue.page.click('#planning [data-select="electronic"]')
  await blue.page.click('[data-buy="electronic"]')
  await red.page.locator('#planning [data-select="electronic"]').waitFor({ state: 'detached' })
  // With four points left these are alternatives. Speeding up wrapping
  // must not advertise a smaller quota or charge the bank just for looking.
  assert.deepEqual(await ids(), ['trap', 'bag'])
  const bag = red.page.locator('#planning [data-select="bag"]')
  assert.doesNotMatch(await bag.innerText(), /−/)
  await bag.click()
  await red.page.locator('[data-buy="bag"]').waitFor()
  assert.equal(red.s.bank, 4)
  await red.page.click('#planning [data-select="trap"]')
  await red.page.click('[data-buy="trap"]')
  await agree(crew, (a) => a.s.bank === 0)
  await picks.first().waitFor({ state: 'detached' })
  await vote()
  t.change((s) => {
    s.orders = [{ day: 5, kind: 'car', qty: 1, done: 0 }]
  })
  await skip(true)
  await blast(['minion', 'minion'], 'guard')
  await sleep(1400)
  assert.deepEqual(red.s.corpses, log.falls[1])
  await shots(crew, 'guards')
  console.log(
    'Voting, actual dusk roll, three simultaneous falls, late arrival, overnight carcasses and siege',
    log.preview,
    log.joinedAfterMs,
  )
  assert.deepEqual(d.errors, [])
  await save('nightfall', { ...log, network: d.network(), errors: d.errors })
} catch (e) {
  await d.debug().catch(() => {})
  console.error(e)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
