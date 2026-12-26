// Both views of a complete, naturally scheduled combination. A dedicated
// room lets the coal hit. In feedback Blue runs out of the red circle.
import {
  driver,
  ready,
  shot,
  shots,
  sleep,
  key,
  keys,
  agree,
  save,
  gpu,
  assert,
  go,
  look,
  phase,
  dist,
  until,
  tune,
  bearing,
} from './driver.mjs'
import { attackSpec, coalFlight } from '../src/game/combat.ts'

const enemy = (a) => a.s.enemies.find((e) => e.kind === 'santa')
export async function combo(crew, escape) {
  const [red, blue] = crew
  const boss = () => enemy(red)
  const log = { moves: [] }
  const starts = await Promise.all(crew.map((a) => a.page.evaluate(() => window.readCues().length)))
  const at = (time) => until(() => red.s.now >= time, 2200, 'missed impact')
  const warning = (a, text) =>
    a.page.locator('#warning').filter({ hasText: text }).waitFor({ timeout: 650 })
  const expect = async (kind) => {
    await agree(
      crew,
      (a) => enemy(a)?.attack === kind && enemy(a).attackAt > a.s.now,
      kind === 'swing' ? 17500 : 5900,
      'waiting for ' + kind,
    )
    const q = boss()
    assert.deepEqual(enemy(blue).attackPos, q.attackPos)
    assert.equal(q.attackAt, enemy(blue).attackAt)
    const { radius, windup, damage } = attackSpec(q)
    assert.equal(damage, 100)
    log.moves.push({
      kind,
      at: q.attackAt - red.s.started,
      center: q.attackPos,
      radius,
      windup,
      damage,
    })
    console.log(kind, 'at', q.attackPos, 'impact', q.attackAt - red.s.started)
    return q.attackAt
  }

  // Back away from the hand. The target point stays put even as Red
  // leaves Santa's reach, and the next attack requires another approach.
  const swingAt = await expect('swing')
  const start = { ...boss().attackPos }
  assert(dist(start, red.p) < 0.18 && red.p.hp === 100)
  await keys(red, 's')
  await at(swingAt - 372)
  const threat = escape ? shot(red, 'strike') : shots(crew, 'threat')
  await until(() => dist(start, red.p) > 1.65, 960, 'backpedal')
  await keys(red)
  await threat
  await agree(
    crew,
    (a) => a.s.flashes.some((f) => f.kind === 'miss' && f.at >= swingAt && dist(f, start) < 0.001),
    1300,
    'no missed sweep at the original mark',
  )
  log.backstep = +dist(start, red.p).toFixed(2)
  await sleep(104)
  await shots(crew, 'sweep')
  log.afterSwing = red.p.hp
  assert(crew.every((a) => a.s.players[red.p.id].hp === 100))
  const stompAt = await expect('stomp')
  assert(dist(red.p, boss().attackPos) < attackSpec(boss()).radius)
  await warning(red, /Stomp.*Jump/i)
  await at(stompAt - 482)
  const boot = shots(crew, 'boot')
  await at(stompAt - 375)
  log.jumpMs = stompAt - red.s.now
  assert(log.jumpMs > 0 && log.jumpMs <= 375)
  await key(red, 'Space')
  await boot
  await until(() => red.p.y > 0.27, 780, 'jump did not start')
  await shots(crew, 'jump')
  await agree(crew, (a) => a.s.flashes.some((f) => f.kind === 'stomp'), 1100, 'ground impact')
  log.afterStomp = red.p.hp
  assert(crew.every((a) => a.s.players[red.p.id].hp === 100))
  await sleep(132)
  await shots(crew, 'wave')
  const impact = await expect('coal')
  const mark = { ...boss().attackPos }
  const gap = dist(mark, boss())
  assert(dist(mark, blue.p) < 0.18 && gap > 6, 'throw should lock on Blue')
  assert.equal(blue.p.hp, 100)
  // React immediately. Taking a screenshot before moving would eat
  // into the 785 ms now available to clear the fixed mark.
  const run = escape ? go(blue, blue.p.x + 5.23, blue.p.z, 0.39) : Promise.resolve()
  await warning(blue, /coal.*ring/i)
  // The whole flight lasts only 350 ms. Schedule the two cameras on
  // the room clock so encoding a PNG can't postpone the next action.
  async function frame(time, seat, name) {
    await at(time)
    await shot(seat, name)
  }
  const airborne = Promise.all([
    frame(impact - coalFlight - 226, red, 'charge-red'),
    escape
      ? frame(impact - coalFlight - 58, blue, 'release-blue')
      : frame(impact - coalFlight - 15, red, 'release-red'),
    frame(impact - 162, blue, 'falling-blue'),
  ])
  await agree(crew, (a) => a.s.flashes.some((f) => f.kind === 'coal'), 3100, 'no coal')
  const hit = red.s.flashes.find((f) => f.kind === 'coal')
  assert(dist(mark, hit) < 0.001)
  assert(hit.at >= impact && hit.at - impact < 128)
  log.impactMetres = +dist(blue.p, mark).toFixed(2)
  assert.equal(log.impactMetres > log.moves[2].radius, escape)
  assert.equal(blue.p.hp, escape ? 100 : 0)
  assert.equal(red.s.players[blue.p.id].hp, blue.p.hp)
  for (const a of crew) {
    const down = a.s.flashes.find((f) => f.kind === 'down' && f.victimId === blue.p.id)
    assert.equal(down?.at, escape ? undefined : hit.at)
    if (!escape) assert.equal(a.s.blood.at(-1)[6], 100)
  }
  await Promise.all([
    run,
    airborne,
    frame(hit.at + 114, blue, 'burst-blue'),
    frame(hit.at + 345, red, 'embers-red'),
  ])
  log.afterCoal = blue.p.hp
  log.throwMetres = +gap.toFixed(2)
  log.moved = +dist(blue.p, mark).toFixed(2)
  log.late = hit.at - impact
  log.sounds = await Promise.all(
    crew.map((a, i) =>
      a.page.evaluate(
        (start) =>
          window
            .readCues()
            .slice(start)
            .filter((e) =>
              ['pitch', 'cinder', 'stomp', 'cowbells', 'wallop', 'elf-yell', 'elf-cry'].includes(
                e.name,
              ),
            )
            .map((e) => e.name),
        starts[i],
      ),
    ),
  )
  for (const sounds of log.sounds)
    assert.deepEqual(sounds, [
      'cowbells',
      'stomp',
      'pitch',
      ...(escape ? [] : ['elf-cry']),
      'cinder',
    ])
  console.log('stomp jump and coal', log.jumpMs, 'ms', log.afterStomp, log.afterCoal, log.sounds)
  return log
}

async function check() {
  process.env.PORT = process.env.TEST_PORT || '4211'
  const { url } = await import('../src/endpoint.ts')
  const { fixtures, Laboratory } = await import('./fixture.ts')
  const server = await fixtures()
  const d = await driver(url, { audio: true })
  const crew = d.crew
  try {
    const [red, blue] = await d.pair(1440, 900)
    const t = Laboratory.current
    const report = {
      mode: 'krampus',
      clock: 'isolated fixture',
      errors: d.errors,
      views: await Promise.all(crew.map(gpu)),
    }
    await ready(crew)
    await Promise.all(crew.map((a) => key(a, 'j')))
    t.change((s) => {
      s.day = 5
      s.orders = [{ day: 5, kind: 'car', done: 0, qty: 1 }]
    })
    t.advance(t.s.deadline - t.s.now)
    await phase(crew, 'tally')
    t.advance(tune.lastTally + 124)
    await phase(crew, 'siege')
    t.pose(0, -1, 2.22, 0)
    t.pose(1, 7.05, 13.69, { x: -1, z: 4.88 })
    const q = t.s.enemies.find((e) => e.kind === 'santa')
    Object.assign(q, { x: -1, z: 0.48, yaw: Math.PI, readyAt: t.s.now + 2310 })
    t.s.enemies = [q]
    await sleep(380)
    await look(blue, bearing(blue.p, { x: -1, z: 4.88 }))
    // Player-height close-up before Red moves to the start of the fight.
    await sleep(362)
    await shot(red, 'mask')
    t.pose(0, -1, 8, 0)
    await sleep(539)
    await shots(crew, 'krampus')
    report.attacks = await combo(crew, false)
    assert.deepEqual(d.errors, [])
    report.network = d.network()
    await save('krampus', report)
    await d.finishVideo()
    console.log('passed krampus')
  } catch (err) {
    console.error(err)
    await d.debug()
    process.exitCode = 1
  } finally {
    await d.browser.close()
    await server.gracefullyShutdown(false)
  }
}

if (import.meta.main) await check()
