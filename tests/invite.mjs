// Keep the coordinator in the fixture to skip uneventful shifts. Invitees
// run the compiled browser worker and use the real relay and presence clock.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  fit,
  freeMouse,
  gpu,
  phase,
  save,
  shot,
  sleep,
  tune,
  until,
} from './driver.mjs'
const game = await browserGame()
const t = game.room
const d = await driver(game)
const report = { mode: 'invite', copies: [], arrivals: [], errors: d.errors }

async function copy(a, selector = '#invite') {
  await a.page.bringToFront()
  await a.page.evaluate(() => navigator.clipboard.writeText(''))
  if (selector === 'i') await a.page.keyboard.press('i')
  else {
    await freeMouse(a)
    await a.page.click(selector)
  }
  await a.page.waitForFunction(async () => !!(await navigator.clipboard.readText()))
  return a.page.evaluate(() => navigator.clipboard.readText())
}

const boss = (s) => s.enemies.find((e) => e.kind === 'santa')
function progress(s) {
  const {
    phase,
    round,
    day,
    dayCrew,
    started,
    deadline,
    orders,
    score,
    bank,
    owned,
    chosen,
    retreat,
  } = s
  const e = boss(s)
  return {
    phase,
    round,
    day,
    dayCrew,
    started,
    deadline,
    orders,
    score,
    bank,
    owned,
    chosen,
    retreat,
    boss: e && [e.id, e.hp, e.maxHp],
  }
}
try {
  const host = await t.join()
  const id = t.roomId
  const link = game.url + '#' + id
  const blue = await d.open(link, 1)
  const original = blue.p.id
  const pair = [blue]
  report.view = await gpu(blue)
  function arrived(elf, via) {
    report.arrivals.push({ phase: t.s.phase, day: t.s.day, name: elf.name, via })
  }
  arrived(blue.p, 'invite')
  async function check(a, label, expected) {
    await phase([a], expected)
    const view = {
      waiting: '#lobby',
      working: '#play',
      tally: '#tally',
      snowflake: '#snowflake',
      siege: '#boss',
      freedom: '#outcome',
    }
    await a.page.waitForSelector(view[expected] + ':visible')
    await a.page.waitForSelector('#invite:visible')
    await fit(a, ['#invite'])
    assert.equal(a.page.url(), link)
    assert.equal(await copy(a), link)
    await shot(a, label)
    report.copies.push(label)
  }
  async function join(expected, seat) {
    const before = structuredClone(progress(t.s))
    assert.equal(before.phase, expected)
    const guest = await t.join(seat)
    await until(() => guest.s && guest.p?.connected)
    assert.deepEqual(progress(guest.s), before)
    assert.equal(guest.peer.roomId, id)
    assert(!guest.p.ready)
    arrived(guest.p, 'Automerge')
    return guest
  }
  async function leave(guest) {
    await t.disconnect(guest.id)
    await until(() => !t.s.players[guest.id]?.connected)
  }
  await check(blue, 'waiting', 'waiting')
  host.send('ready')
  await blue.page.click('#ready')
  await phase(pair, 'working')
  await check(blue, 'working', 'working')
  assert.equal(await copy(blue, 'i'), link)
  await blue.ctx.clearPermissions()
  await blue.ctx.grantPermissions([])
  await blue.page.keyboard.press('i')
  await blue.page.waitForSelector('#invite-dialog[open]')
  assert.equal(await blue.page.inputValue('#link'), link)
  await blue.page.keyboard.press('x')
  await blue.page.waitForSelector('#invite-dialog', { state: 'hidden' })
  await blue.ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  await blue.page.keyboard.press('h')
  assert.equal(await copy(blue, '[data-invite]'), link)
  await blue.page.keyboard.press('x')
  await blue.page.waitForSelector('#modal', { state: 'hidden' })
  const first = await join('working')
  const second = await join('working')
  t.advance(t.s.deadline - t.s.now - tune.duskStart)
  assert.equal(t.s.dayCrew, 2)
  assert.equal(t.s.enemies.length, 2)
  await leave(first)
  await leave(second)
  console.log('Waiting, active work, dusk and the controls sheet share the original invite')

  t.advance(t.s.deadline - t.s.now)
  await phase(pair, 'tally')
  const visitor = await join('tally', first.id)
  assert.deepEqual(visitor.s.tally, blue.s.tally)
  await check(blue, 'tally', 'tally')
  t.advance(tune.tally)
  await phase(pair, 'snowflake')
  await blue.page.click('[data-node="barricade"]')
  await blue.page.click('[data-buy="barricade"]')
  await agree(pair, (a) => a.s.chosen.barricade === 'Blue')
  await blue.page.click('[data-ready]')
  await agree(pair, (a) => a.s.players[original]?.ready)
  t.advance(15 * 60 * 1000)
  await check(blue, 'dream', 'snowflake')

  // A popup inherits sessionStorage but must get an independent seat and vote.
  const opening = blue.page.waitForEvent('popup')
  await blue.page.evaluate((invite) => {
    window.open(invite)
  }, link)
  const popup = await opening
  popup.on('pageerror', (error) => d.errors.push(error.message))
  await popup.waitForSelector('[data-ready]', { timeout: 27000 })
  const siblingId = await popup.evaluate(() => history.state.session)
  assert.notEqual(siblingId, original)
  const sibling = t.s.players[siblingId]
  assert(sibling?.connected && !sibling.ready)
  arrived(sibling, 'new tab')
  assert(t.s.players[original].ready)
  assert.equal(t.s.chosen.barricade, 'Blue')
  assert.equal(t.s.bank, 0)
  host.send('ready')
  visitor.send('ready')
  await until(() => t.s.players[host.id].ready && t.s.players[visitor.id].ready)
  assert.equal(t.s.phase, 'snowflake')
  await popup.click('[data-ready]')
  await phase(pair, 'working')
  assert.equal(t.s.day, 2)
  assert.equal(t.s.dayCrew, 4)
  assert(t.s.owned.includes('axe') && t.s.owned.includes('barricade'))
  console.log('A duplicated tab joined during the vote without displacing the original')

  const gold = await join('working', second.id)
  const teal = await join('working')
  const lastFour = []
  for (let i = 6; i < 10; i++) lastFour.push(await join('working'))
  await until(() => Object.keys(blue.s.players).length === 10)
  assert.equal(await copy(blue), link)
  await blue.page.getByText('Room full', { exact: false }).waitFor()
  const before = structuredClone(progress(t.s))
  await blue.page.reload()
  await blue.page.waitForSelector('#play:visible', { timeout: 27000 })
  assert.equal(blue.p.id, original)
  assert.deepEqual(progress(blue.s), before)
  const extra = await d.open(link, 10, 1024, 576, true)
  assert.match(await extra.page.innerText('#error'), /Room full/)
  assert.match(await extra.page.innerText('#error'), /30 seconds/)
  await shot(extra, 'full')
  const claims = () =>
    extra.page.evaluate(async () =>
      (await navigator.locks.query()).held
        .map((l) => l.name)
        .filter((n) => n.startsWith('coop-seat:')),
    )
  const firstClaim = await claims()
  await popup.close()
  await until(() => t.s.players[siblingId]?.connected === false)
  const heldAt = Date.now()
  // Finish a 12s retry just before expiry, while its last heartbeat would
  // still be visible to the coordinator when the seat opens.
  await sleep(heldAt + 15000 - Date.now())
  await extra.page.click('#retry')
  await extra.page.waitForSelector('#retry:enabled', { timeout: 20000 })
  assert.match(await extra.page.innerText('#error'), /Room full/)
  assert.deepEqual(await claims(), firstClaim)
  await until(() => !t.s.players[siblingId], 10000, 'seat did not expire')
  assert.equal(Object.keys(t.s.players).length, 9, 'a failed attempt took the open seat')
  assert(Date.now() - heldAt >= 29000)
  await extra.page.click('#retry')
  await extra.page.waitForSelector('#play:visible', { timeout: 27000 })
  await until(() => extra.p?.connected)
  assert.deepEqual(firstClaim, ['coop-seat:' + extra.p.id])
  assert.notEqual(extra.p.id, siblingId)
  assert.equal(extra.p.i, sibling.i)
  assert.deepEqual(progress(t.s), before)
  arrived(extra.p, 'retry')
  report.capacity = { ten: true, heldSeat: true, sameTabRetry: true, reconnectAtTen: true }
  console.log('A held seat stayed reserved. Retry admitted a new player after expiry')

  // Hash navigation must not keep the previous room behind a stale link.
  async function follow(hash, selector) {
    const next = blue.page.waitForEvent('load', { timeout: 27000 })
    blue.followingInvite = true
    try {
      await blue.page.evaluate((value) => {
        location.hash = value
      }, hash)
      await next
    } finally {
      blue.followingInvite = false
    }
    await blue.page.waitForSelector(selector, { timeout: 27000 })
  }
  for (const size of [16, 32]) {
    const icon = await blue.page.request.get(new URL('smirk-' + size + '.png', game.url).href)
    assert(icon.ok() && icon.headers()['content-type'].includes('image/png'))
  }
  await follow('bad/room', '#error:visible')
  assert.match(await blue.page.innerText('#error'), /invalid/)
  await follow(id, '#play:visible')
  assert.equal(blue.p.id, original)
  assert.deepEqual(progress(blue.s), before)
  assert.equal(await copy(blue), link)
  await Promise.all([leave(visitor), leave(teal), leave(gold), ...lastFour.map(leave)])
  await extra.ctx.close()
  await until(() => !t.s.players[extra.id]?.connected)
  console.log('Following the same link restored the original seat and progress')

  const crew = [blue]
  for (let day = 3; day <= 5; ++day) {
    t.advance(t.s.deadline - t.s.now)
    await phase(crew, 'tally')
    t.advance(tune.tally)
    await phase(crew, 'working')
    assert.equal(t.s.day, day)
    assert.equal(t.s.dayCrew, 2)
  }
  const elf = await join('working', first.id)
  t.advance(t.s.deadline - t.s.now)
  await phase(crew, 'tally')
  t.advance(tune.lastTally)
  await phase(crew, 'siege')
  assert.equal(t.s.dayCrew, 2)
  boss(t.s).hp -= 37
  const fight = structuredClone(progress(t.s))
  const late = await join('siege', second.id)
  await check(blue, 'siege', 'siege')
  assert.deepEqual(progress(late.s), fight)
  assert.deepEqual(progress(t.s), fight)
  report.siege = { morningCrew: fight.dayCrew, hp: fight.boss[1], maxHp: fight.boss[2] }
  await leave(elf)
  boss(t.s).hp = t.s.retreat
  await phase(crew, 'freedom')
  t.advance(4300)
  await blue.page.click('#again')
  const final = await join('freedom', teal.id)
  await check(blue, 'ending', 'freedom')
  host.send('ready')
  late.send('ready')
  await until(() => [blue, host, late].every((a) => a.p.ready))
  assert.equal(t.s.phase, 'freedom')
  final.send('ready')
  await check(blue, 'replay-lobby', 'waiting')
  await agree([host, late, final], (q) => q.s.phase === 'waiting' && !q.p.ready)
  await blue.page.click('[data-difficulty=hard]')
  await agree([blue, host, late, final], (q) => q.s.difficulty === 'hard')
  for (const q of [host, late, final]) q.send('ready')
  await blue.page.click('#ready')
  await phase(crew, 'working')
  assert.equal(t.s.difficulty, 'hard')
  assert.equal(t.s.day, 1)
  assert.equal(t.s.dayCrew, 4)
  assert.equal(t.s.score, 0)
  await check(blue, 'replay', 'working')
  assert.deepEqual(d.errors, [])
  await save('invite', report)
  console.log('Tally, upgrade vote, siege, ending and replay kept the same link')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
