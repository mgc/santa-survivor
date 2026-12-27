import { browserGame } from './browser-game.mjs'
// The six-player route runs on day three. Its random dawn can be quiet.
// Exercise the same trip with a guaranteed flock on the seeded second morning.
import { agree, assert, driver, key, phase, ready, save, shots, tune, until } from './driver.mjs'
import { watchRidge } from './campaign.mjs'
import { timber } from './party.mjs'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair()
  const room = game.room
  for (let i = 2; i < 6; i++) await d.open(red.page.url(), i)
  const crew = d.crew
  const gold = crew[3]
  await agree(crew, (a) => Object.keys(a.s.players).length === 6)
  await ready(crew)
  room.advance(room.s.deadline - room.s.now + 50)
  await phase(crew, 'tally')
  room.advance(tune.tally + 50)
  await phase(crew, 'snowflake')
  await agree(crew, (a) => a.s.owned.includes('axe'))
  await Promise.all(crew.map((a) => a.page.click('[data-ready]')))
  await phase(crew, 'working')
  // Stage supplies and designs, then play at normal speed. The team
  // must craft, carry and place its gear, load the sled and ride back.
  room.change((s) => {
    Object.assign(s.stock, { wood: 8, stick: 12, stone: 6 })
    s.owned.push('walk', 'ribbon', 'sled', 'pickaxe', 'saw', 'trap', 'barricade')
  })
  await agree(crew, (a) => a.s.crows.length === 3 && a.s.owned.includes('sled'))
  await Promise.all(crew.map((a) => a.page.waitForSelector('#play:visible')))
  const log = {
    day: red.s.day,
    mode: 'woodcutters',
    clock: 'isolated fixture',
    loads: [],
    lowest: { Blue: 100, Gold: 100 },
  }
  watchRidge(d, log)
  // The sled builder waits under the roost while the axe makes four
  // trips. Once hurt, use the same jump a player can time from a dive.
  const dodges = new Set()
  const hits = { Blue: [], Gold: [] }
  const previous = { ...log.lowest }
  const observeFlight = red.observe
  red.observe = (s) => {
    observeFlight(s)
    for (const cutter of [blue, gold]) {
      const { name, hp } = s.players[cutter.p.id]
      // Long trips allow passive healing between hits. Measure each
      // drop on the coordinator, which advances health every tick.
      if (hp < previous[name]) hits[name].push(previous[name] - hp)
      previous[name] = hp
      log.lowest[name] = Math.min(log.lowest[name], hp)
      if (hp > 55) continue
      const dive = s.crows.find(
        (c) => c.targetId === cutter.id && c.hitAt > s.now && c.hitAt - s.now <= 350,
      )
      if (dive && !dodges.has(dive.hitAt)) {
        dodges.add(dive.hitAt)
        key(cutter, 'Space').catch((error) => d.errors.push(error.message))
      }
    }
  }
  async function crossing() {
    await until(() => log.ridge.hits.length >= 3, 60000, 'expected three hits by loading time')
    await shots([blue, gold], 'loading')
  }
  await Promise.all([timber(d, log), crossing()])
  await agree(
    crew,
    (a) =>
      a.s.stock.wood === 21 && a.s.stock.ore === 4 && a.s.crows.every((c) => c.mode === 'perch'),
  )
  for (const a of crew) assert.deepEqual(a.s.blood, red.s.blood)
  assert.equal(red.s.blood.length, log.ridge.hits.length)
  assert(red.s.blood.every((mark) => mark[6] === 15))
  for (const [name, hp] of Object.entries(log.lowest)) {
    assert(hp > 0 && hp < 100)
    assert.equal(hits[name].length, log.ridge.hits.filter((h) => h.elf === name).length)
    assert(hits[name].every((damage) => Math.abs(damage - 15) < 0.001))
  }
  assert.deepEqual(d.errors, [])
  console.log('Health during logging', log.lowest, 'returned', log.haul.atChest)
  await save(log.mode, { ...log, stock: red.s.stock, network: d.network(), errors: d.errors })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
