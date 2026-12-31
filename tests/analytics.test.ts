import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test, type TestContext } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPlatformProxy } from 'wrangler'
import type { Milestone, Packet, Play } from '../src/analytics.ts'
import { Milestones } from '../src/client/analytics.ts'
import { Shift } from '../src/game/shift.ts'
import { newElf } from '../src/game/player.ts'
import { newWorld } from '../src/game/world.ts'
import { collect, isPacket } from '../worker/collect.ts'
import worker, { type Env } from '../worker/index.ts'
import { date, day, filters, report } from '../worker/report.ts'

const uuid = () => crypto.randomUUID()
const now = Date.parse('2026-12-30T12:00:00Z') / 1000
const range = (query = '') => filters(new URLSearchParams(query), now)
const packet = (...events: Milestone[]): Packet => ({
  v: 1,
  visit: uuid(),
  build: '20261230',
  events,
})
const play = (player: string, patch: Partial<Play> = {}): Play => ({
  type: 'play',
  game: uuid(),
  player,
  days: 5,
  level: 'easy',
  startCrew: 1,
  crew: 1,
  day: 1,
  night: 0,
  gift: false,
  siege: false,
  result: 'open',
  again: false,
  trouble: false,
  ...patch,
})

async function database(t: TestContext) {
  const local = await getPlatformProxy<Env>({ persist: false, remoteBindings: false, envFiles: [] })
  t.after(() => local.dispose())
  const db = local.env.ANALYTICS
  const sql = await readFile('migrations/0001_milestones.sql', 'utf8')
  await db.batch(
    sql
      .split(';')
      .filter((s) => s.trim())
      .map((s) => db.prepare(s)),
  )
  return local.env
}

test('only milestones advance a seated browser, and one replay vote survives cancellation', () => {
  const records: Milestone[] = []
  const tracker = new Milestones(uuid(), (e) => records.push(e))
  const game = new Shift(42, 1)
  game.join('red', 10)
  tracker.observe(game.s)
  game.press('red', { round: 0, seq: 1, key: 'solo', yaw: 0 }, 11)
  const s = game.s
  s.runId = uuid()
  for (let i = 0; i < 200; i++) tracker.observe(s)
  assert.deepEqual(
    records.map((e) => (e.type === 'visit' ? e.stage : e.type)),
    [0, 1, 2, 'play'],
  )
  for (let i = 0; i < 20; i++) {
    s.delivered++
    tracker.observe(s)
  }
  tracker.error('disconnect')
  tracker.error('disconnect')
  game.step(s.deadline)
  assert.equal(s.phase, 'tally')
  tracker.observe(s)
  s.phase = 'snowflake'
  tracker.observe(s)
  s.day++
  s.phase = 'defeat'
  s.tally = null
  tracker.observe(s)
  tracker.replay()
  tracker.replay()
  tracker.observe(newWorld())
  const plays = records.filter((e) => e.type === 'play')
  assert.deepEqual(
    plays.map((e) => [e.night, e.result, e.again]),
    [
      [0, 'open', false],
      [0, 'open', false],
      [0, 'open', false],
      [1, 'open', false],
      [1, 'defeat', false],
      [1, 'defeat', true],
    ],
  )
  assert.equal(records.filter((e) => e.type === 'error').length, 1)
  assert(plays.at(-1)?.gift && plays.at(-1)?.trouble)
  assert(records.every((e) => isPacket(packet(e))))
  const late = new Milestones(uuid(), (e) => assert.notEqual(e.type, 'play'))
  late.observe(s)
})

test('team size counts simultaneous players and excludes reserved seats and results visitors', () => {
  const plays: Play[] = []
  const tracker = new Milestones(uuid(), (e) => {
    if (e.type === 'play') plays.push(e)
  })
  const s = newWorld()
  s.phase = 'working'
  s.runId = uuid()
  s.startCrew = s.dayCrew = 2
  for (const [i, id] of ['a', 'b'].entries()) s.players[id] = newElf(i, id)
  tracker.observe(s)
  s.players.b.connected = false
  s.players.c = newElf(2, 'c')
  tracker.observe(s)
  s.players.b.connected = true
  tracker.observe(s)
  s.players.b.connected = false
  tracker.observe(s)
  s.players.b.connected = true
  s.players.d = newElf(3, 'd')
  tracker.observe(s)
  s.phase = 'defeat'
  s.players.e = newElf(4, 'e')
  tracker.observe(s)
  assert.deepEqual(
    plays.map((p) => [p.startCrew, p.crew]),
    [
      [2, 2],
      [2, 3],
      [2, 4],
      [2, 4],
    ],
  )
  assert(isPacket(packet(...plays)))
})

test('lobbies, explicit restarts and practice bouts are separate from campaign results', () => {
  const plays: Play[] = []
  const tracker = new Milestones(uuid(), (e) => {
    if (e.type === 'play') plays.push(e)
  })
  const s = newWorld()
  s.phase = 'working'
  s.runId = uuid()
  tracker.observe(s)
  tracker.observe(newWorld())
  s.drill = 'ready'
  tracker.observe(s)
  s.runId = uuid()
  s.drill = 'live'
  tracker.observe(s)
  s.drill = 'won'
  tracker.observe(s)
  assert.deepEqual(
    plays.map((e) => [e.days, e.result]),
    [
      [5, 'open'],
      [5, 'restart'],
      [0, 'open'],
      [0, 'won'],
    ],
  )
  assert(isPacket(packet(...plays)))
})

test('D1 collapses repeated observations, co-op seats and replay votes without merging players', async (t) => {
  const { ANALYTICS: db } = await database(t)
  const first = play(uuid(), { crew: 2 })
  const other = play(uuid(), { game: first.game, crew: 2 })
  const begin = packet({ type: 'visit', stage: 0 }, first)
  const end = {
    ...first,
    day: 5,
    night: 5,
    result: 'freedom',
    gift: true,
    siege: true,
    again: true,
  } as const
  const error = { type: 'error', code: 'context', stage: 'game' } as const
  await collect(db, begin, 'US', now - 4000)
  await collect(db, packet(other), 'GB', now - 3900)
  await collect(
    db,
    { ...begin, events: [{ type: 'visit', stage: 2 }, end, error, error] },
    'US',
    now - 1000,
  )
  await collect(
    db,
    packet({ ...other, day: 5, night: 5, result: 'freedom', again: true }),
    'GB',
    now - 999,
  )
  await collect(db, begin, 'FR', now)
  const data = await report(db, range())
  assert.deepEqual(data.games, [
    {
      days: 5,
      level: 'easy',
      games: 1,
      start_crew: 1,
      peak: 2,
      night: 5,
      outcome: 'freedom',
      gift: 1,
      siege: 1,
      coop: 1,
      again: 1,
    },
  ])
  assert.deepEqual(data.visits, { loads: 1, joined: 1, played: 1, errors: 1 })
  assert.equal(data.issues[0].visits, 1)
  assert.deepEqual(data.players.map((p) => p.country).sort(), ['GB', 'US'])
  assert(data.players.every((p) => p.cohort === 'pending' && !p.repeaters && !p.frequent))
})

test('return cohorts use first-ever play, a full week of follow-up and rolling three-game windows', async (t) => {
  const { ANALYTICS: db } = await database(t)
  const [a, b, c, d] = [uuid(), uuid(), uuid(), uuid()]
  const start = now - 12 * day
  const insert = async (player: string, offset: number, patch: Partial<Play> = {}) =>
    collect(db, packet(play(player, patch)), 'CA', start + offset)
  await insert(a, 0, { crew: 2, day: 2, night: 1, gift: true })
  await insert(a, 1 * day)
  await insert(a, 7 * day - 1, { days: 12, level: 'medium' })
  await insert(b, 0, { trouble: true })
  await insert(b, 60)
  await insert(b, 7 * day)
  await insert(c, 0)
  await insert(c, 1)
  await insert(c, 2)
  await insert(d, 12 * day)
  const { players, games } = await report(db, range())
  const returned = players.find((r) => r.cohort === 'returned')!
  const absent = players.find((r) => r.cohort === 'absent')!
  assert.deepEqual(
    [returned.players, returned.night, returned.coop, returned.frequent],
    [1, 1, 1, 1],
  )
  // B came back outside their first week. C played three games on day one.
  assert.deepEqual(
    [absent.players, absent.repeaters, absent.frequent, absent.trouble],
    [2, 1, 1, 1],
  )
  assert.equal(players.find((r) => r.cohort === 'pending')?.players, 1)
  assert.equal(
    games.filter((r) => r.outcome === 'inactive').reduce((n, r) => n + r.games, 0),
    9,
  )
  assert.equal(games.find((r) => r.outcome === 'open')?.games, 1)
  const singleDay = await report(db, range('from=' + date(start) + '&to=' + date(start)))
  assert.equal(singleDay.players.find((r) => r.cohort === 'returned')?.players, 1)
  assert(singleDay.players.every((r) => r.repeaters === 0))
  const later = await report(db, range('from=' + date(start + 7 * day)))
  assert.equal(later.players.find((r) => r.cohort === 'prior')?.repeaters, 2)
  const quick = await report(db, range('mode=quick'))
  assert.equal(quick.players.find((r) => r.cohort === 'returned')?.frequent, 0)
  assert.equal((await report(db, range('mode=practice'))).players.length, 0)
})

test('the collector validates bounded batches and gets country from the edge', async (t) => {
  const env = await database(t)
  const url = 'https://santa.horse/api/events'
  function post(data: unknown, origin = 'https://santa.horse', target = env) {
    const body = JSON.stringify(data)
    const request = new Request(url, {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'Content-Length': String(body.length),
        'CF-Connecting-IP': '192.0.2.1',
      },
    })
    return worker.fetch(Object.assign(request, { cf: { country: 'NZ' } }), target)
  }
  const p = play(uuid())
  assert.equal((await worker.fetch(new Request(url), env)).status, 405)
  assert.equal((await post(packet(p), 'https://other.invalid')).status, 403)
  assert.equal(
    (
      await post(packet(p), undefined, {
        ...env,
        EVENTS_LIMIT: { limit: async () => ({ success: false }) },
      })
    ).status,
    429,
  )
  assert.equal((await post('x'.repeat(4100))).status, 413)
  for (const bad of [
    null,
    {},
    packet(),
    packet(...Array(9).fill(p)),
    packet({ ...p, crew: 11 }),
    packet({ ...p, startCrew: 3, crew: 2 }),
    packet({ ...p, game: 'sensitive' }),
    packet({ ...p, night: 2 }),
    packet({ ...p, again: true }),
    { ...packet(p), build: '<script>' },
    { ...packet(p), events: [p, { type: 'error', code: 'constructor', stage: 'game' }] },
  ])
    assert.equal((await post(bad)).status, 400)
  assert.deepEqual((await report(env.ANALYTICS, range())).players, [])
  assert.equal((await post({ ...packet(p), country: 'FR' })).status, 204)
  const result = await env.ANALYTICS.prepare('SELECT * FROM plays').all()
  assert.equal(result.results[0].country, 'NZ')
  assert(!JSON.stringify(result.results).includes('192.0.2.1'))
})

test('dashboard fails closed and only serves aggregates to the configured Access application', async (t) => {
  const env = await database(t)
  const p = play(uuid())
  await collect(env.ANALYTICS, packet(p), 'MX', now)
  const config = { ...env, ANALYTICS_TEAM: 'test-analytics', ANALYTICS_AUD: 'audience' }
  const issuer = 'https://test-analytics.cloudflareaccess.com'
  const url = 'https://santa.horse/admin/analytics'
  const request = (token = '', target = config, domain = url) =>
    worker.fetch(new Request(domain, { headers: { 'Cf-Access-Jwt-Assertion': token } }), target)
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  t.mock.method(globalThis, 'fetch', async (input: unknown) => {
    assert.equal(String(input), issuer + '/cdn-cgi/access/certs')
    return Response.json({ keys: [{ ...jwk, kid: 'local' }] })
  })
  const token = (audience = 'audience', type = 'app', expiry = '5m') =>
    new SignJWT({ type })
      .setProtectedHeader({ alg: 'RS256', kid: 'local' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiry)
      .sign(privateKey)
  const valid = await token()
  for (const denied of [
    request(),
    request('invalid'),
    request(await token('other')),
    request(await token(undefined, 'org')),
    request(await token(undefined, 'app', '-1m')),
    request(valid, { ...config, ANALYTICS_AUD: '' }),
    request(valid, config, 'https://example.workers.dev/admin/analytics'),
  ]) {
    assert.equal((await denied).status, 404)
  }
  const response = await request(valid)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control')!, /no-store/)
  const html = await response.text()
  assert.match(html, /Unique players/)
  assert(!html.includes(p.player) && !html.includes(p.game))
})
