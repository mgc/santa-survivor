// Two Chromium views and four additional independent Automerge peers.
// The fixture sets the weather and positions the party for each encounter.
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
  shots,
  sleep,
  until,
  phase,
  tune,
} from './driver.mjs'
import { bearing, diff, forward } from '../src/game/geometry.ts'
import { breech, cannonSite, newCannon, offset, station } from '../src/game/cannon-body.ts'
import { routes } from '../src/game/terrain.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const g = game.room,
  crew = d.crew
const report = { cues: {}, audio: [], errors: d.errors }
const mark = (name) => {
  report.cues[name] = Date.now()
}
const together = (fn) => Promise.all(crew.map(fn))
const hold = (red = '', blue = red) => together((a) => keys(a, a.i ? blue : red))
// Show the two keyboard inputs in the recording only. Both cameras
// face the same way throughout this section, so the arrows read directly.
async function pairPull(red = '', blue = red) {
  await hold(red, blue)
  if (process.env.CAPTURE_CREW !== '1') return
  await crew[0].page.evaluate(
    (inputs) => {
      document.getElementById('duo-inputs')?.remove()
      if (!inputs.some(Boolean)) return
      const card = document.createElement('div')
      card.id = 'duo-inputs'
      card.style.cssText =
        'position:fixed;bottom:4em;left:var(--inset);z-index:4;pointer-events:none;display:grid;grid-template-columns:auto 3em;gap:.36em 1em;align-items:center;clip-path:var(--corners);background:#071e2dea;border-left:3px solid var(--gold);padding:.6em .84em;font:700 .92rem/1.2 var(--sans);color:var(--ivory)'
      for (const [i, k] of inputs.entries()) {
        const player = document.createElement('span'),
          key = document.createElement('span')
        player.style.color = i ? '#89d5ff' : '#ff957d'
        player.textContent = i ? 'Blue' : 'Red'
        key.style.cssText =
          'text-align:center;background:#ffffff12;border-radius:.22em;padding:.1em 0'
        key.textContent = { w: 'W ↑', a: 'A ←', s: 'S ↓' }[k] || 'Idle'
        card.append(player, key)
      }
      document.body.append(card)
    },
    [red, blue],
  )
}
const waitFor = (fn, label) => agree(crew, (a) => fn(a.s.cannon), 5500, label)
const at = (a, m, slot) => place(a, station(m, slot), bearing(station(m, slot), m))
async function place(a, pos, yaw, pitch = 0) {
  g.pose(a.i, pos.x, pos.z, yaw)
  await until(() => dist(a.p, pos) < 0.14, 2500, 'place ' + a.i)
  await sleep(210)
  await look(a, yaw, pitch)
}
async function clearGuide(a) {
  if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
}
const helpers = []
let pull
try {
  const filming = process.env.CAPTURE_CREW === '1'
  const width = filming ? 1600 : 1280,
    height = filming ? 900 : 720
  const red = await d.open(d.url, 0, width, height)
  const blue = await d.open(await d.invite(red), 1, width, height)
  await agree(crew, (a) => Object.keys(a.s.players).length === 2)
  for (const a of crew) a.dragStep = 32
  await ready(crew)
  report.graphics = await gpu(red)
  g.change((s) => {
    s.weather = 'sun'
    s.enemies = []
  })
  await together((a) =>
    a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 }),
  )
  await together(clearGuide)
  await sleep(1000)
  // Repeat the same approach to the west puddle with and without the
  // shared boots. All motion and the recovery use the two keyboards.
  const approach = { x: -9.4, z: 18.15, yaw: -Math.PI / 2 }
  function stage(m, shoes = false) {
    g.change((s) => {
      s.cannon = { ...newCannon(m), revision: s.cannon.revision + 1 }
      s.owned = shoes ? ['walk', 'shoes'] : []
      for (const p of Object.values(s.players))
        p.footwear = shoes ? { kind: 'shoes', id: ++s.serial } : null
    })
  }
  for (const shoes of [false, true]) {
    stage(approach, shoes)
    await waitFor((c) => dist(c.motion, approach) < 0.01 && !c.landing, 'puddle')
    await Promise.all([at(red, approach, 1), at(blue, approach, 4)])
    await sleep(440)
    mark(shoes ? 'boots' : 'ice')
    await together((a) => key(a, 'e'))
    await waitFor((c) => c.liftedAt !== null, 'lift at the puddle')
    await sleep(820)
    await hold('w')
    if (!shoes) {
      await waitFor(
        (c) => Object.values(c.motion.pulls).some((p) => p.iceSteps > 1.1),
        'losing footing',
      )
      await shots(crew, 'slipping')
      await waitFor((c) => c.landing?.cause === 'ice', 'ice drop')
      await hold()
      await agree(crew, (a) =>
        crew.every((q) => a.s.players[q.id].slip?.at === a.s.cannon.landing.at),
      )
      await sleep(610)
      await shots(crew, 'fallen')
      assert.match(await red.page.textContent('#warning'), /Slipped on ice/)
      report.spill = dist(g.s.cannon.parked, approach)
      assert.ok(report.spill > 1.9 && report.spill < 2.6)
      await sleep(550)
      await hold('w')
      await agree(crew, (a) => !a.p.slip)
      await hold()
      await together((a) => key(a, 'e'))
      await waitFor((c) => c.liftedAt !== null && c.slipped, 'lift after fall')
      await sleep(710)
      await hold('w')
      await waitFor((c) => c.motion.x < -13.6, 'keep hauling after one drop')
      await shots(crew, 'recovered')
      mark('backUp')
    } else {
      await waitFor((c) => c.motion.x < -12, 'past first drop')
      await shots(crew, 'boots')
      await agree(crew, (a) => a.s.cannon.motion.x < -19.92, 16000, 'cleared the puddle')
      assert.ok(crew.every((a) => !a.p.slip && !a.p.iceSteps && a.s.cannon.liftedAt !== null))
      await shots(crew, 'crossed')
      mark('clear')
    }
    await hold()
    await waitFor((c) => !c.motion.vx && !c.motion.vz, 'stop on other side')
    await key(blue, 'x')
    await waitFor((c) => c.liftedAt === null, 'set down after ice')
  }
  console.log('✓ Two views agree on the fall, re-lift, and a safe crossing in Snow shoes')
  stage(cannonSite)
  await waitFor((c) => dist(c.motion, cannonSite) < 0.01, 'back at Wisp Fen')
  await sleep(600)
  await key(red, 'm')
  await red.page.waitForSelector('[data-pin="fen"]')
  assert.equal(await red.page.locator('[data-pin="cannon"]').count(), 0)
  await shot(red, 'map')
  await red.page.click('[data-pin="fen"]')
  await sleep(900)
  await shot(red, 'waypoint')
  await clearGuide(red)
  await sleep(250)
  await clearGuide(red)
  const start = offset(cannonSite, -4.15, 1.38)
  await Promise.all([
    place(red, start, diff(bearing(start, cannonSite) + 0.56, 0), -32),
    at(blue, cannonSite, 4),
  ])
  await sleep(2250)
  await shots(crew, 'found')
  const rope = station(cannonSite, 1)
  await sleep(430)
  await look(red, bearing(start, rope))
  await keys(red, 'w')
  await until(() => dist(red.p, rope) < 0.87, 3000, 'walk up to rope')
  await keys(red)
  await look(red, diff(cannonSite.yaw + 0.93, 0))
  await sleep(1150)
  mark('solo')
  await key(red, 'e')
  await waitFor((c) => !!c.grips[red.id], 'first grab')
  await sleep(460)
  await shot(red, 'heave')
  await waitFor((c) => c.landing?.cause === 'light', 'failed grab')
  await sleep(350)
  await shot(red, 'failed')
  assert.match(await red.page.textContent('#warning'), /2 or more/)
  console.log('✓ Found the cannon and tried the solo lift')
  await sleep(1500)
  mark('pair')
  await key(red, 'e')
  await sleep(400)
  await key(blue, 'e')
  await waitFor((c) => c.liftedAt !== null, 'double lift')
  await sleep(950)
  await shots(crew, 'lift')
  await agree(crew, (a) => Math.abs(diff(a.p.yaw, cannonSite.yaw)) < 0.02, 2500, 'common heading')
  mark('walk')
  await pairPull('w')
  await waitFor((c) => dist(c.motion, cannonSite) > 1.2, 'two in motion')
  await shots(crew, 'two')
  await sleep(780)
  mark('drag')
  await pairPull('w', '')
  await sleep(650)
  const dragging = { ...g.s.cannon.motion }
  await shot(red, 'tug')
  await sleep(760)
  assert.ok(dist(g.s.cannon.motion, dragging) > 0.18)
  mark('diagonal')
  await pairPull('w', 'a')
  await sleep(900)
  const diagonal = g.s.cannon.motion
  assert.equal(diagonal.tension, 0)
  assert.ok(
    Math.abs(diff(Math.atan2(diagonal.vx, -diagonal.vz), cannonSite.yaw - Math.PI / 4)) < 0.11,
  )
  await shot(red, 'angled')
  await sleep(400)
  mark('recover')
  await pairPull('w', 's')
  await waitFor((c) => c.motion.tension > 0.12, 'brief tug')
  await pairPull('w')
  await waitFor(
    (c) => c.liftedAt !== null && !c.motion.tension && Math.hypot(c.motion.vx, c.motion.vz) > 0.51,
    'recovered together',
  )
  await sleep(800)
  mark('disagree')
  await pairPull('w', 's')
  await waitFor((c) => c.motion.tension > 0.16, 'opposing pull')
  await shot(red, 'split')
  await waitFor((c) => c.landing?.cause === 'split', 'dropped')
  await pairPull()
  await sleep(600)
  await shots(crew, 'dropped')
  console.log('✓ Coordinated walk, dragging a partner, diagonal pull, opposition and thud')
  await sleep(880)
  for (let i = 0; i < 4; i++) helpers.push(await g.join())
  const m = { ...g.s.cannon.parked }
  await agree(crew, (a) => Object.keys(a.s.players).length === 6)
  for (const [i, p] of helpers.entries()) {
    const pos = station(m, [0, 3, 2, 5][i])
    g.pose(p.p.i, pos.x, pos.z, m.yaw)
  }
  await Promise.all([at(red, m, 1), at(blue, m, 4)])
  await sleep(750)
  mark('again')
  await together((a) => key(a, 'e'))
  await waitFor((c) => !!c.liftedAt, 'second lift')
  for (const p of helpers) {
    await sleep(330)
    p.send('e')
  }
  await waitFor((c) => Object.keys(c.grips).length === 6, 'full crew')
  await shots(crew, 'six')
  mark('push')
  // Give the wide front pair room to clear the lamp on the inside
  // of the bend. Stay uphill across the turn before rejoining the trail.
  const bend = { x: 50, z: -41.6 }
  let yaw = bearing(m, bend)
  await together((a) => look(a, yaw))
  pull = setInterval(() => {
    for (const p of helpers)
      p.peer.command({
        type: 'input',
        data: { ...forward(yaw), yaw, seq: ++p.seq, round: p.s.round },
      })
  }, 45)
  await hold('w')
  await waitFor((c) => dist(c.motion, m) > 1.4, 'six in motion')
  await shots(crew, 'running')
  // Travel under normal controls for the entire return. Everyone is
  // steering their own elf, including through all the changes in heading.
  const course = [
    bend,
    ...routes.east.slice(11),
    { x: 20.8, z: 2 },
    { x: 16.3, z: 1.5 },
    { x: 6, z: 0.8 },
    { x: -6.5, z: 5.7 },
  ]
  report.route = []
  for (const [index, goal] of course.entries()) {
    const end = Date.now() + 6100
    const last = index === course.length - 1
    while (true) {
      const here = g.s.cannon.motion
      if (dist(here, goal) < (last ? 0.99 : 1.43)) break
      assert.ok(Date.now() < end, JSON.stringify({ goal, here }))
      // Anticipate a few strides of momentum, then trim after the bend.
      const next = bearing({ x: here.x + here.vx * 0.21, z: here.z + here.vz * 0.21 }, goal)
      if (Math.abs(diff(yaw, next)) > 0.072 && dist(here, goal) > 1.65) {
        yaw = next
        await together((a) => look(a, yaw))
      } else await sleep(22)
    }
    const { x, z } = g.s.cannon.motion
    report.route.push({ x, z })
    assert.equal(Object.keys(g.s.cannon.grips).length, 6)
    if ([0, 4, 7, 10, 13].includes(index)) await shot(blue, 'bend' + index)
  }
  clearInterval(pull)
  await hold()
  await waitFor((c) => !c.motion.vx && !c.motion.vz, 'braking at camp')
  mark('home')
  await shots(crew, 'camp')
  await sleep(880)
  await key(blue, 'x')
  await waitFor((c) => !Object.keys(c.grips).length, 'set down')
  await sleep(720)
  await shot(blue, 'landed')
  console.log('✓ Six in motion and guest set-down')
  for (const p of helpers) await g.disconnect(p.id)
  await agree(crew, (a) => Object.values(a.s.players).filter((q) => q.connected).length === 2)
  const home = { ...g.s.cannon.parked }
  assert.ok(dist(home, course.at(-1)) < 1.3)
  console.log('✓ Returned to camp', home)
  if (filming) {
    await red.page.waitForSelector('#note', { state: 'hidden', timeout: 5000 })
    await sleep(600)
  }
  // Reposition using only the handles, then leave the muzzle facing
  // the entrance the night guard will use.
  mark('reposition')
  await together((a) => key(a, 'e'))
  await waitFor((c) => c.liftedAt !== null, 'lift in yard')
  await sleep(740)
  const lane = { x: -6.5, z: -17 }
  const toward = bearing(home, lane)
  await together((a) => look(a, toward))
  await hold('w')
  await sleep(520)
  await shots(crew, 'turning')
  await waitFor((c) => Math.abs(diff(c.motion.yaw, toward)) < 0.018, 'turning by hand')
  await sleep(350)
  await hold()
  await waitFor((c) => !c.motion.vx && !c.motion.vz, 'stopped after repositioning')
  await key(red, 'x')
  await waitFor((c) => !Object.keys(c.grips).length, 'parked facing gate')
  const yard = { ...g.s.cannon.parked }
  assert.ok(Math.abs(diff(yard.yaw, bearing(yard, lane))) < 0.03)
  mark('turned')
  await sleep(770)
  await shot(red, 'facing')
  console.log('✓ Turned through carrying', yard)
  g.change((s) => {
    s.day = 5
    s.orders = [{ day: 5, kind: 'car', done: 0, qty: 1 }]
  })
  g.advance(g.s.deadline - g.s.now)
  await phase(crew, 'tally')
  await phase(crew, 'siege', tune.lastTally + 1000)
  const boss = (a) => a.s.enemies.find((e) => e.kind === 'santa')
  g.change((s) => {
    // Have the two guards escort the boss through the lane for the
    // area-damage check. They walk under their ordinary pursuit AI.
    const guards = s.enemies.filter((e) => e.kind === 'minion')
    for (const [i, e] of guards.entries())
      Object.assign(e, { x: -6.5 + (i ? 1.67 : -1.67), z: -16.9, readyAt: s.now + 2700 })
  })
  assert.deepEqual(g.s.cannon.parked, yard)
  await Promise.all([
    place(red, breech(yard), yard.yaw),
    place(blue, { x: -13.4, z: yard.z - 1 }, 1.19, -36),
  ])
  await sleep(700)
  await together(clearGuide)
  await sleep(650)
  await shot(red, 'breech')
  await look(red, yard.yaw + 0.28)
  await sleep(280)
  assert.equal(g.s.cannon.motion.yaw, yard.yaw)
  await look(red, yard.yaw)
  await shots(crew, 'sight')
  await sleep(820)
  const hp = boss(red).maxHp
  report.santa = {
    before: boss(red).hp,
    guards: red.s.enemies.filter((e) => e.kind === 'minion').length,
    knockback: 0,
  }
  // Capturing a pair of large PNGs can take longer than the entire
  // ballistic flight. Measure displacement from the last pre-hit tick.
  let z = boss(red).z
  red.observe = () => {
    const santa = boss(red)
    if (santa.hp === hp) z = santa.z
    else {
      if (!report.cues.hit) mark('hit')
      report.santa.knockback = Math.max(report.santa.knockback, z - santa.z)
    }
  }
  mark('fire')
  await key(red, 'e')
  await waitFor((c) => !!c.shot, 'fired')
  await shots(crew, 'boom')
  await waitFor((c) => !!c.shot.impact, 'hit')
  await sleep(100)
  await shots(crew, 'impact')
  await agree(crew, (a) => boss(a).hp < hp, 2000, 'Santa damaged')
  report.santa.after = boss(red).hp
  assert.equal(report.santa.after, hp - Math.ceil(hp / 2))
  assert.equal(report.santa.guards, 2)
  assert.ok(crew.every((a) => a.s.enemies.every((e) => e.kind !== 'minion' || !e.hp)))
  const round = red.s.cannon.shot
  assert.equal(red.s.cannon.readyAt - round.at, 60_000)
  await sleep(580)
  await shots(crew, 'smoke')
  red.observe = undefined
  assert.ok(report.santa.knockback > 2, JSON.stringify(report.santa))
  await key(red, 'e')
  await sleep(200)
  assert.equal(red.s.cannon.shot.id, round.id)
  await sleep(1740)
  await shots(crew, 'cooldown')
  await sleep(1900)
  for (const a of crew) {
    const events = await a.page.evaluate(async () =>
      (await window.readAudio()).events.map(({ name, at }) => ({ name, at })),
    )
    report.audio.push(events)
    assert.ok(events.some((e) => e.name === 'elf-haul'))
    assert.ok(events.some((e) => e.name === 'wallop'))
    assert.equal(events.filter((e) => e.name === 'shotgun').length, 1)
    assert.equal(events.filter((e) => e.name === 'powder').length, 2)
  }
  report.network = d.network()
  assert.deepEqual(d.errors, [])
  await save('cannon', report)
  await d.finishVideo()
  console.log('✓ Muzzle, hit, smoke, half-health Santa, 60s reload and crew sounds', report.santa)
} catch (error) {
  console.error(error)
  await d.debug().catch(() => {})
  process.exitCode = 1
} finally {
  clearInterval(pull)
  await d.browser.close()
  await game.close()
}
