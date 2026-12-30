// Use a real medium game, deliver a gift and walk onto the patrol route.
// Let the wolf land every bite. No accelerated time or injected damage.
import { agree, assert, face, phase, replay, shot, shots, sleep, tune } from './driver.mjs'
import { walkTo } from './journey.mjs'
import { start } from './parcel.mjs'

export async function wipeout(d, report) {
  const [red, blue] = d.crew
  assert.equal(red.s.orders[0].qty, 5)
  const { started, deadline } = red.s
  await start(d, report)
  await walkTo(red, { x: -8, z: -37 })
  await walkTo(blue, { x: -7, z: -34 })
  await Promise.all(d.crew.map((a) => face(a, { x: -12, z: -38 })))
  await shot(blue, 'patrol')
  console.log('The pair has reached the trail, waiting for dusk.')
  await agree(d.crew, (a) => a.s.dusk, tune.duration, 'dusk')
  assert.equal(red.s.enemies.length, 4)
  const bites = (report.bites = [])
  const last = [100, 100]
  let rescuable = false
  const limit = Date.now() + 30000
  while (Date.now() < limit) {
    const s = red.s
    for (const p of Object.values(s.players)) {
      if (p.hp === last[p.i]) continue
      const elapsed = (s.now - started) / 1000
      bites.push({ name: p.name, hp: p.hp, elapsed })
      last[p.i] = p.hp
      console.log(p.name, p.hp, elapsed)
    }
    if (s.phase === 'defeat') break
    assert.equal(s.phase, 'working')
    if (!rescuable && last.includes(0)) {
      rescuable = true
      await shot(blue, 'one-left')
    }
    await sleep(28)
  }
  await phase(d.crew, 'defeat', 2000)
  assert(rescuable)
  for (const a of d.crew) {
    assert.deepEqual(
      bites.filter((q) => q.name === a.p.name).map((q) => q.hp),
      [53, 6, 0],
    )
    assert.equal(a.s.day, 1)
    assert.equal(a.s.tally, null)
    assert.equal(a.s.score + a.s.bank, 0)
    assert.equal(a.s.delivered, 1)
    assert.equal(a.s.stats[red.id].resources, 4)
    assert.equal(a.s.stats[blue.id].resources, 3)
    assert.equal(a.s.stats[blue.id].presents, 1)
    assert.equal(a.s.stats[red.id].presents, 0)
    assert.equal(a.s.stats[a.id].nearDeaths, 1)
    assert(a.s.started < deadline)
    assert.equal(a.s.defeated.length, 2)
    assert(a.s.defeated.every((p) => p.hp === 0))
  }
  report.secondsLeft = (deadline - red.s.started) / 1000
  await sleep(1150)
  await shot(red, 'fallen')
  await Promise.all(d.crew.map((a) => a.page.waitForSelector('#again:visible')))
  await sleep(550)
  for (const { page } of d.crew) {
    assert.equal(await page.innerText('[data-stat="resources"] .leader'), '4')
    assert.equal(await page.innerText('[data-stat="presents"] .leader'), '1')
    assert.equal(await page.locator('[data-stat="nearDeaths"] .leader').count(), 2)
  }
  await shots(d.crew, 'defeat')
  await replay(d, report)
  console.log('Both clients started a fresh Medium game.')
}
