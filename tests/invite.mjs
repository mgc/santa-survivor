// One real private room and its original public link, through replay.
// Only the fixture can advance the calendar. Colyseus owns every seat
// and its real 60-second reconnect window, including the creator's.
import { existsSync } from 'node:fs'
import { Client } from '@colyseus/sdk'
import { spawn } from '../src/game/yard.ts'
import {
  agree,
  assert,
  driver,
  fit,
  gpu,
  phase,
  ready,
  save,
  shot,
  tune,
  until,
} from './driver.mjs'
import { Driver } from './peer.ts'
process.env.PORT = process.env.TEST_PORT ?? '4213'
const { fixtures, Laboratory } = await import('./fixture.ts')
const { url } = await import('../src/endpoint.ts')
const game = await fixtures()
const d = await driver(url)
const sdk = new Client(url)
const guests = new Set()
const report = { mode: 'invite', copies: [], arrivals: [], errors: d.errors }

async function copy(a, selector = '#invite') {
  await a.page.bringToFront()
  await a.page.evaluate(() => navigator.clipboard.writeText(''))
  if (selector === 'i') await a.page.keyboard.press('i')
  else await a.page.click(selector)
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
  // The creator deliberately follows a stale link later in this test.
  const red = await d.open(url, 0, 1280, 720, true)
  const t = Laboratory.current
  const link = await copy(red)
  const id = new URL(link).hash.slice(1)
  assert.equal(id, t.roomId)
  assert.equal(link, url + '#' + t.roomId)
  assert.equal(link, red.page.url())
  const blue = await d.open(link, 1)
  const pair = [red, blue]
  const original = red.p.id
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
  async function join(expected) {
    const before = structuredClone(progress(t.s))
    assert.equal(before.phase, expected)
    const guest = new Driver(await sdk.joinById(id))
    guests.add(guest)
    await until(() => guest.s && guest.p?.connected)
    assert.deepEqual(progress(guest.s), before)
    assert.equal(guest.room.roomId, id)
    assert(!guest.p.ready)
    arrived(guest.p, 'SDK')
    return guest
  }
  async function leave(guest) {
    await guest.room.leave(true)
    await until(() => !t.s.players[guest.room.sessionId])
    guests.delete(guest)
  }
  await check(blue, 'waiting', 'waiting')
  await ready(pair)
  await check(blue, 'working', 'working')
  assert.equal(await copy(blue, 'i'), link)
  await blue.ctx.clearPermissions()
  await blue.ctx.grantPermissions([])
  await blue.page.keyboard.press('i')
  await blue.page.waitForSelector('dialog[open]')
  assert.equal(await blue.page.inputValue('#link'), link)
  await blue.page.keyboard.press('x')
  await blue.page.waitForSelector('dialog', { state: 'hidden' })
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
  const visitor = await join('tally')
  assert.deepEqual(visitor.s.tally, blue.s.tally)
  await check(blue, 'tally', 'tally')
  await leave(visitor)
  t.advance(tune.tally)
  await phase(pair, 'snowflake')
  await red.page.click('[data-node="barricade"]')
  await red.page.click('[data-buy="barricade"]')
  await red.page.click('[data-ready]')
  await agree(pair, (a) => a.s.chosen.barricade === 'Red' && a.s.players[original]?.ready)
  t.advance(15 * 60 * 1000)
  await check(blue, 'dream', 'snowflake')

  // Unlike a new Playwright context, window.open inherits Red's session
  // storage. It must still get a new seat and a vote of its own.
  const opening = red.page.waitForEvent('popup')
  await red.page.evaluate((invite) => {
    window.open(invite)
  }, link)
  const popup = await opening
  popup.on('pageerror', (error) => d.errors.push(error.message))
  await popup.waitForSelector('[data-ready]', { timeout: 27000 })
  const green = t.crew[2]
  assert(green?.connected && !green.ready)
  arrived(green, 'new tab')
  assert(t.s.players[original]?.connected && t.s.players[original].ready)
  assert.equal(t.s.chosen.barricade, 'Red')
  assert.equal(t.s.bank, 0)
  await blue.page.click('[data-ready]')
  await agree(pair, (a) => a.s.players[blue.p.id].ready && !a.s.players[green.id].ready)
  assert.equal(t.s.phase, 'snowflake')
  await popup.click('[data-ready]')
  await phase(pair, 'working')
  assert.equal(t.s.day, 2)
  assert.equal(t.s.dayCrew, 3)
  assert(t.s.owned.includes('axe'))
  assert(t.s.owned.includes('barricade'))
  report.nightVote = { waitedMinutes: 15, keptAxe: true, nextDayCrew: t.s.dayCrew }
  console.log('A new tab arrived during the vote without displacing the creator')

  const gold = await join('working')
  const violet = await join('working')
  const teal = await join('working')
  assert.equal(t.crew.length, 6)
  await until(() => Object.keys(red.s.players).length === 6)
  assert.equal(await copy(red), link)
  await red.page.getByText('Room full', { exact: false }).waitFor()
  const before = structuredClone(progress(t.s))
  // Fail a refresh request once. Retrying should reclaim Red even at
  // capacity. A transport error should never be reported as an expired link.
  await red.page.route('**/matchmake/reconnect/*', (route) => route.abort(), { times: 1 })
  await red.page.reload()
  await red.page.waitForSelector('#error:visible', { timeout: 27000 })
  assert.match(await red.page.innerText('#error'), /connection/)
  await red.page.click('#retry')
  await red.page.waitForSelector('#play:visible')
  assert(t.s.players[original]?.connected)
  assert.deepEqual(progress(t.s), before)
  await popup.close()
  await until(() => t.s.players[green.id]?.connected === false)
  const extra = await d.open(link, 5, 1280, 720, true)
  assert.match(await extra.page.innerText('#error'), /Room full/)
  assert.match(await extra.page.innerText('#error'), /60 seconds/)
  await shot(extra, 'full')
  await leave(teal)
  await extra.page.click('#retry')
  await extra.page.waitForSelector('#play:visible')
  await until(() => extra.p?.connected)
  arrived(extra.p, 'retry')
  assert.notEqual(extra.p.id, teal.room.sessionId)
  assert.deepEqual(progress(t.s), before)
  await leave(gold)
  await leave(violet)
  report.capacity = { six: true, heldSeat: true, sameTabRetry: true, reconnectAtSix: true }
  console.log('A held seat stayed reserved. The same tab retried after a different seat opened')

  async function follow(hash, selector) {
    const next = red.page.waitForEvent('domcontentloaded', { timeout: 27000 })
    await red.page.evaluate((value) => {
      location.hash = value
    }, hash)
    await next
    await red.page.waitForSelector(selector, { timeout: 27000 })
  }
  // A hash-only navigation must switch games instead of sharing the old
  // room from a stale address. Returning should recover the first seat.
  const other = new Driver(await sdk.create('workshop'))
  guests.add(other)
  await follow(other.room.roomId, '#lobby:visible')
  assert.equal(await copy(red), url + '#' + other.room.roomId)
  assert.equal(t.s.players[original]?.connected, false)
  await follow(id, '#play:visible')
  assert.equal(red.p.id, original)
  assert.deepEqual(progress(red.s), before)
  await other.room.leave(true)
  guests.delete(other)
  report.switchedRooms = true
  // Blue and the newcomer carry on without Red.
  const departure = Date.now()
  await follow('missingseat', '#error:visible')
  assert.match(await red.page.innerText('#error'), /expired/)
  await shot(red, 'expired')
  await follow('bad/room', '#error:visible')
  assert.match(await red.page.innerText('#error'), /invalid/)
  assert.equal(t.s.players[original]?.connected, false)
  assert.deepEqual(progress(t.s), before)
  const crew = [blue, extra]
  for (let day = 3; day <= 5; ++day) {
    t.advance(t.s.deadline - t.s.now)
    await phase(crew, 'tally')
    t.advance(tune.tally)
    await phase(crew, 'working')
    assert.equal(t.s.day, day)
    assert.equal(t.s.dayCrew, 2)
  }
  const elf = await join('working')
  t.advance(t.s.deadline - t.s.now)
  await phase(crew, 'tally')
  t.advance(tune.lastTally)
  await phase(crew, 'siege')
  assert.equal(t.s.dayCrew, 2)
  boss(t.s).hp -= 37
  const fight = structuredClone(progress(t.s))
  const late = await d.open(
    link,
    spawn.findIndex((_, i) => !t.crew.some((p) => p.i === i)),
  )
  await check(late, 'siege', 'siege')
  arrived(late.p, 'invite')
  assert.deepEqual(progress(late.s), fight)
  assert.deepEqual(progress(t.s), fight)
  report.siege = { morningCrew: fight.dayCrew, hp: fight.boss[1], maxHp: fight.boss[2] }
  await leave(elf)
  crew.push(late)
  boss(t.s).hp = t.s.retreat
  await phase(crew, 'freedom')
  t.advance(4300)
  await blue.page.click('#again')
  const final = await join('freedom')
  await check(extra, 'ending', 'freedom')
  await Promise.all([late, extra].map((a) => a.page.click('#again')))
  await until(() => crew.every((a) => a.p.ready))
  assert.equal(t.s.phase, 'freedom')
  final.send('ready')
  await phase(crew, 'working')
  assert.equal(t.s.day, 1)
  assert.equal(t.s.dayCrew, 4)
  assert.equal(t.s.score, 0)
  await check(late, 'replay', 'working')
  await leave(final)
  await leave(await join('working'))
  console.log('Host handoff, mid-fight arrival, ending vote and replay stayed in one room')

  if (existsSync('dist-game/check/index.html')) {
    const checkPage = await d.open(url + 'check/', 0)
    const publicLink = url + new URL(checkPage.page.url()).hash
    assert.equal(await copy(checkPage), publicLink)
    await checkPage.ctx.close()
    report.publicFromCheck = true
  }
  await until(() => !t.s.players[original], 65000, 'creator seat stayed reserved')
  const replay = structuredClone(progress(t.s))
  await follow(id, '#play:visible')
  assert.equal(red.page.url(), link)
  assert.notEqual(red.p.id, original)
  arrived(red.p, 'return after expiry')
  assert.deepEqual(progress(red.s), replay)
  assert.equal(await copy(red), link)
  report.creatorReturnedAfterMs = Date.now() - departure
  assert(report.creatorReturnedAfterMs >= 59000)
  assert.deepEqual(d.errors, [])
  await save('invite', report)
  console.log('The original link still admits a fresh arrival after a real seat expiry', report)
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await Promise.all(Array.from(guests, (g) => g.room.leave(true)))
  await d.browser.close()
  await game.gracefullyShutdown(false)
}
