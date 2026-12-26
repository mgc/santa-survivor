// Both views of a complete, naturally scheduled combination. A dedicated
// room lets the coal hit. In the film Blue runs out of the red circle.
import {
  driver,
  ready,
  shot,
  shots,
  sleep,
  key,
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
  const left = (n) =>
    until(() => boss().attackAt && boss().attackAt - red.s.now < n, 3500, 'missed impact')
  const expect = async (kind) => {
    await agree(
      crew,
      (a) => enemy(a)?.attack === kind && enemy(a).attackAt > a.s.now,
      5900,
      'waiting for ' + kind,
    )
    const q = boss()
    assert.deepEqual(enemy(blue).attackPos, q.attackPos)
    assert.equal(q.attackAt, enemy(blue).attackAt)
    const { radius, windup, damage } = attackSpec(q)
    log.moves.push({
      kind,
      at: q.attackAt - red.s.started,
      center: q.attackPos,
      radius,
      windup,
      damage,
    })
    console.log(kind, 'at', q.attackPos, 'impact', q.attackAt - red.s.started)
  }

  await expect('swing')
  await agree(crew, (a) => a.s.players[red.p.id].hp === 56, 2600, 'the first blow')
  await sleep(167)
  await shots(crew, 'sweep')
  log.afterSwing = red.p.hp
  await expect('stomp')
  await left(835)
  assert.match(await red.page.locator('#warning').innerText(), /Stomp.*Jump/i)
  await shots(crew, 'boot')
  await left(399)
  log.jumpMs = boss().attackAt - red.s.now
  await key(red, 'Space')
  await until(() => red.p.y > 0.27, 780, 'jump did not start')
  await shots(crew, 'jump')
  await agree(crew, (a) => a.s.flashes.some((f) => f.kind === 'stomp'), 1100, 'ground impact')
  const h = red.p.hp
  await sleep(132)
  await shots(crew, 'wave')
  log.afterStomp = h
  assert.equal(h, 56)
  assert(crew.every((a) => a.s.players[red.p.id].hp === 56))
  await expect('coal')
  const mark = { ...boss().attackPos }
  const impact = boss().attackAt
  const gap = dist(mark, boss())
  assert(dist(mark, blue.p) < 0.18 && gap > 6, 'throw should lock on Blue')
  await left(1410)
  assert.match(await blue.page.locator('#warning').innerText(), /coal.*ring/i)
  const run = escape ? go(blue, blue.p.x + 5.23, blue.p.z, 0.39) : Promise.resolve()
  await left(coalFlight + 320)
  await shots(crew, 'charge')
  await left(coalFlight - 125)
  await shots(crew, 'release')
  await left(313)
  await shots(crew, 'falling')
  await run
  await agree(crew, (a) => a.s.flashes.some((f) => f.kind === 'coal'), 3100, 'no coal')
  const hit = red.s.flashes.find((f) => f.kind === 'coal')
  assert(dist(mark, hit) < 0.001)
  assert(hit.at >= impact && hit.at - impact < 128)
  assert(blue.p.hp === (escape ? 100 : 60))
  assert.equal(red.s.players[blue.p.id].hp, blue.p.hp)
  await sleep(120)
  await shots(crew, 'burst')
  await sleep(371)
  await shots(crew, 'embers')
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
              ['pitch', 'cinder', 'stomp', 'cowbells', 'wallop', 'elf-yell'].includes(e.name),
            )
            .map((e) => e.name),
        starts[i],
      ),
    ),
  )
  for (const sounds of log.sounds)
    assert.deepEqual(sounds, ['wallop', 'elf-yell', 'cowbells', 'stomp', 'pitch', 'cinder'])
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
    t.pose(0, -1, 8, 0)
    t.pose(1, 7.05, 13.69, { x: -1, z: 4.88 })
    const q = t.s.enemies.find((e) => e.kind === 'santa')
    Object.assign(q, { x: -1, z: 0.48, yaw: Math.PI, readyAt: t.s.now + 1240 })
    t.s.enemies = [q]
    await sleep(380)
    await look(blue, bearing(blue.p, { x: -1, z: 4.88 }))
    await sleep(539)
    await shots(crew, 'krampus')
    await agree(crew, (a) => enemy(a)?.attack === 'swing', 6100)
    await sleep(355)
    await shots(crew, 'threat')
    report.attacks = await combo(crew, false)
    // A closer view of the mask at player height.
    t.pose(0, -1, 6.34, 0)
    await sleep(431)
    await shot(red, 'mask')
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
