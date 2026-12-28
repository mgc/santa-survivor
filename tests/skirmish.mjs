// A short Christmas Eve fixture gets us to the bell. No clock edits during
// either fight. Both controls and aiming are ordinary Playwright user input.
import {
  agree,
  assert,
  bearing,
  diff,
  dist,
  key,
  keys,
  phase,
  save,
  shot,
  shots,
  sleep,
  replay,
  until,
} from './driver.mjs'
import { attackSpec, lungeReach } from '../src/game/combat.ts'
import { target } from '../src/game/interaction.ts'
import { dodgeDelay, dodgeTime, mittenDamage, mittenDelay } from '../src/game/duel.ts'
import { slapTarget } from '../src/game/slap.ts'
import { clear, free } from '../src/game/movement.ts'
import { iceEdge } from '../src/game/ice.ts'
import { clamp, forward } from '../src/game/geometry.ts'
import { evade, rallyOnSnow } from './scripted-fight.ts'

const letters = ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw']
const boss = (s) => s.enemies.find((e) => e.kind === 'santa')
const position = (p, f, r) => ({ x: p.x + r * f.x, z: p.z + r * f.z })
const sec = (s) => +(Math.max(0, s.now - s.started) / 1000).toFixed(2)
async function readyForBattle(d, t) {
  // No weapon purchases, no movement upgrades, no defenses or secret HP.
  t.change((s) => {
    s.day = 5
    s.orders = [
      { day: 1, kind: 'car', qty: 3, done: 3 },
      { day: 2, kind: 'bird', qty: 4, done: 4 },
      { day: 3, kind: 'car', qty: 7, done: 7 },
      { day: 4, kind: 'train', qty: 9, done: 8 },
      { day: 5, kind: 'bird', qty: 11, done: 11 },
    ]
    s.score = 23
    s.bank = 23
    s.made = 11
    s.delivered = 22
    s.weather = 'snow'
  })
  t.advance(t.s.deadline - t.s.now + 34)
  const [a, b] = d.crew
  await phase(d.crew, 'tally')
  assert.equal(a.s.tally.missing.length, 1)
  assert.equal(a.s.tally.missing[0].day, 4)
  assert.equal(a.s.tally.earned, 11)
  await sleep(4690)
  await shot(b, 'shortfall')
  await phase(d.crew, 'siege', 6000)
  const s = a.s
  assert.equal(s.score, 34)
  assert.equal(s.sleds.length + s.defenses.length, 0)
  assert.equal(s.enemies.length, 3)
  assert.deepEqual(s.owned, ['basic', 'wooden', 'axe'])
  return {
    initial: boss(s).hp,
    retreat: s.retreat,
    crew: d.crew.length,
    score: s.score,
    presses: 0,
    revives: 0,
    evasions: 0,
    damage: 0,
    hits: 0,
    details: [],
  }
}

export async function pan(a, angle, tolerance = 0.174) {
  const before = a.input?.round === a.s.round ? a.input.yaw : a.p.yaw
  if (Date.now() < a.nextPan) return a.panYaw ?? before
  const delta = diff(angle, before)
  if (Math.abs(delta) < tolerance) return before
  const mouse = a.page.mouse,
    dx = Math.round(delta / 0.004)
  await mouse.move(620 - dx * 0.5, 310)
  await mouse.down()
  await mouse.move(620 + dx * 0.5, 310)
  await mouse.up()
  a.nextPan = Date.now() + 93
  // The keys rotate with the camera before its new angle can echo back.
  a.panYaw = diff(before + dx * 0.004, 0)
  return a.panYaw
}
export async function leap(a, santa, record) {
  const { s, p } = a
  const left = santa.attackAt - s.now
  if (
    santa.attack !== 'stomp' ||
    left <= 0 ||
    left > 630 ||
    dist(p, santa.attackPos) >= attackSpec(santa).radius + 1.5
  )
    return false
  // A rescue can put both players in the same stomp. Give the press
  // time to reach the room, and retry if a preceding dodge blocked it.
  if (
    p.hp &&
    !p.y &&
    !p.vy &&
    !p.impactAt &&
    left < 525 &&
    s.now - p.dodgeAt > dodgeTime &&
    s.now - (a.jumpedAt ?? 0) > 140
  ) {
    await key(a, 'Space')
    a.jumpedAt = s.now
    record.jumps++
  }
  return !p.y && !p.vy
}

// Keep eyes on the attacker while making one of the eight WASD directions
// point along the escape path. Never chase a revive through a lethal tell.
export async function steer(a, goal, face, stop = 0.29, holdE = false) {
  const direction = bearing(a.p, goal)
  const moving = dist(a.p, goal) > stop
  const octant = Math.PI / 4
  const yaw = moving ? direction - Math.round(diff(direction, face) / octant) * octant : face
  const aimed = await pan(a, yaw, moving ? 0.081 : 0.17)
  const dash = Math.round(diff(direction, aimed) / octant)
  await keys(a, (moving ? letters[(dash + 8) % 8] : '') + (holdE ? 'e' : ''))
  return aimed
}

export function danger(s, p) {
  return s.enemies
    .filter(
      (e) =>
        e.attack !== 'stomp' &&
        e.attackAt > s.now &&
        dist(p, e.attackPos) < attackSpec(e).radius + 0.47,
    )
    .sort(
      (x, y) => Number(y.kind === 'santa') - Number(x.kind === 'santa') || x.attackAt - y.attackAt,
    )[0]
}

export function dodge(a, threat, target, record, radius) {
  const { p, s } = a
  if (a.evading !== threat.attackAt) {
    record.evasions++
    a.evading = threat.attackAt
  }
  if (threat.attack === 'swing') {
    const reach = attackSpec(threat).reach + lungeReach
    if (dist(p, threat) > reach + 0.24) return p
    const retreat = position(threat, forward(bearing(threat, p)), reach + 0.75)
    if (iceEdge(retreat.x, retreat.z) > 0.8 && clear(p, retreat, undefined, s, undefined, 0.32))
      return retreat
  }
  return evade(p, s, threat, target, radius)
}

export async function fight(a, b, record) {
  const { s, p } = a,
    santa = boss(s)
  if (!santa || s.phase !== 'siege') return
  const friend = s.players[b.p.id]
  const assist = !friend.hp && p.hp
  if (!p.hp) return steer(a, friend, bearing(p, friend))
  const jumping = await leap(a, santa, record)
  const threat = danger(s, p)
  const small = s.enemies
    .filter((e) => e.kind !== 'santa' && dist(p, e) < 4)
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
  // Slap nearby guards without following them under the claw. After a
  // dodge, circle back to opposite flanks at the long end of slap range.
  const around = bearing(santa, p)
  const side = Math.PI * (0.74 + a.i)
  const angle = around + clamp(diff(side, around), -0.5, 0.5)
  const spacing = 2.48
  let goal = position(santa, forward(angle), spacing)
  if (!free(goal, 0.4, s) || !clear(p, goal, undefined, s, undefined, 0.32)) {
    goal = position(santa, forward(around), spacing)
  }
  // Draw the charge through the lane before circling for the first strike.
  if (santa.z < 0.5) goal = { x: a.i % 2 ? -8.22 : -4.78, z: 5.6 }
  else goal = rallyOnSnow(goal)
  const afterCoal = s.flashes.some((f) => f.kind === 'coal')
  if (assist) {
    goal = friend
    // Coal is often followed by a swipe. Hold the edge of its reach
    // instead of crossing under the claw to rescue a distant teammate.
    if (dist(p, friend) > 3 && afterCoal) {
      goal = position(santa, forward(around), 3.07)
    }
  }
  // When both elves land on the same side, a single swing could end the
  // run. Brake or backpedal before he winds up instead of rushing in.
  if (
    !santa.attackAt &&
    afterCoal &&
    dist(p, santa) < 4.25 &&
    (!friend.hp || dist(friend, p) < 3.6)
  ) {
    goal = dist(p, santa) < 2.84 ? position(santa, forward(around), 4.25) : p
  }
  if (threat) goal = dodge(a, threat, santa, record, spacing)
  const face = assist && !threat ? friend : (small ?? santa)
  const help = assist && !p.impactAt && target(p, s)?.kind === 'revive'
  if (a.keys.has('e') && friend.hp && friend.healAt) record.revives++
  // Stop inside reach for the hold. A jump or dodge can interrupt it,
  // but give a new press time to reach the next snapshot before retrying.
  if (help && !p.revive && a.keys.has('e') && s.now - a.helpAt > 200) await keys(a)
  if (help && !a.keys.has('e')) a.helpAt = s.now
  const stop = help && !threat ? 1.62 : 0.29
  const aimed = await steer(a, goal, bearing(p, face), stop, help)
  // Run out of the coal mark before stopping for another 700 ms hold.
  if (threat?.attack === 'coal' && dist(p, threat.attackPos) < attackSpec(threat).radius) {
    if (s.now - p.dodgeAt >= dodgeDelay && !p.impactAt && !p.y && !p.vy) await key(a, 'Shift')
    return
  }
  // Save the end of the sweep for a dodge if we cannot walk clear.
  if (threat?.attack === 'swing' && threat.attackAt - s.now <= 325) {
    if (threat.attackAt - s.now <= 170 && dist(p, threat) <= attackSpec(threat).reach + lungeReach)
      await key(a, 'Shift')
    return
  }
  if (
    !assist &&
    !jumping &&
    s.now - p.swingAt >= mittenDelay &&
    slapTarget({ ...p, yaw: aimed }, s)?.kind
  ) {
    await key(a, 'f')
    record.presses++
  }
}
export async function play(d, report, record, active) {
  const [a, b] = d.crew
  let next = 0,
    arrival = false,
    marked = false,
    contact = false,
    mid = false
  const start = Date.now(),
    begin = a.s.started
  const health = d.crew.map(() => 100)
  let last = boss(a.s).hp,
    lastWarning = 0
  record.jumps = 0
  record.attacks = { swing: 0, stomp: 0, coal: 0 }
  const crews = d.crew
  await shots(crews, 'siege-start')
  while (crews.every((v) => v.s.phase === 'siege')) {
    const s = a.s,
      q = boss(s)
    if (q.attackAt && q.attackAt !== lastWarning) {
      record.attacks[q.attack ?? 'swing']++
      lastWarning = q.attackAt
    }
    if (sec(s) > 890 || Date.now() - start > 930000) throw Error('Assault timeout')
    for (const actor of crews) {
      const i = actor.i
      record.damage += Math.max(0, health[i] - actor.p.hp)
      health[i] = actor.p.hp
    }
    if (!active && q.hp < last) {
      record.hits += (last - q.hp) / mittenDamage('santa')
      last = q.hp
    }
    if (sec(s) >= next) {
      const entry = {
        time: sec(s),
        hp: q.hp,
        crew: health.map(Math.ceil),
        guards: s.enemies.length - 1,
      }
      record.details.push(entry)
      next += 30
      console.log(entry)
      await save(report.mode, report)
    }
    if (active) await active(d, record)
    else await Promise.all([fight(a, b, record), fight(b, a, record)])
    if (!arrival) {
      const view = crews.find(
        ({ p }) =>
          p.x > -8.7 &&
          p.x < -4.4 &&
          dist(q, p) < 8.1 &&
          Math.abs(diff(p.yaw, bearing(p, q))) < 0.43 &&
          clear(p, q, undefined, s),
      )
      if (view) {
        arrival = true
        record.arrival = view.p.name
        await shot(view, 'coming')
      }
    }
    if (!marked && q.attackAt > s.now && q.attackAt - s.now < 1090) {
      marked = true
      await shots(crews, 'windup')
    }
    if (!contact && q.hp < q.maxHp - 140) {
      contact = true
      await shot(a, 'striking')
    }
    if (!mid && q.hp < q.maxHp * 0.59) {
      mid = true
      await shots(crews, 'halfway')
    }
    await sleep(42)
  }
  await Promise.all(crews.map((a) => keys(a)))
  await agree(crews, (a) => ['freedom', 'defeat'].includes(a.s.phase), 4000)
  record.seconds = (a.s.started - begin) / 1000
  record.elapsed = (Date.now() - start) / 1000
  record.remaining = boss(a.s).hp
  record.damage = Math.round(record.damage)
  record.outcome = a.s.phase
  if (!active) record.hits = Math.ceil((record.initial - record.remaining) / mittenDamage('santa'))
  await shots(crews, 'battle-end')
  await save(report.mode, report)
  console.log('end of live fight', record.outcome, record.seconds)
  assert.equal(a.s.phase, 'freedom')
  assert(record.remaining === record.retreat && record.remaining > 0)
  assert.equal(record.score, a.s.score)
  for (const q of crews) {
    assert.equal(a.s.score, q.s.score)
    assert.equal(boss(q.s).hp, boss(a.s).hp)
    assert.equal(q.s.phase, a.s.phase)
  }
  await a.page.waitForSelector('#outcome:visible', { timeout: 8700 })
  await sleep(750)
  await shot(a, 'battle-results')
  await replay(d, report)
}
async function wipe(d, report, t) {
  const [a, b] = d.crew
  const record = (report.waiting = await readyForBattle(d, t))
  const begin = a.s.started
  await until(() => d.crew.some((a) => a.p.hp < 100), 50000, 'no damage')
  await shot(a, 'first-strike')
  await until(() => d.crew.some((a) => !a.p.hp), 48000, 'no one down')
  await shots(d.crew, 'without-help')
  await phase(d.crew, 'defeat', 58000)
  assert(d.crew.every((q) => !q.p.hp))
  assert.equal(boss(a.s).hp, record.initial)
  assert.equal(a.s.score, record.score)
  record.seconds = (a.s.started - begin) / 1000
  record.outcome = a.s.phase
  record.damage = d.crew.length * 100
  record.remaining = boss(a.s).hp
  await shots(d.crew, 'defeat')
  await a.page.waitForSelector('#outcome:visible', { timeout: 9200 })
  await sleep(738)
  await shot(b, 'defeat-results')
  await replay(d, report)
}
// Compare sound starts with the impacts that reached this player. The
// phase change cancels the last wind-up if the boss retreats in time.
function observeAssaults(a) {
  const rounds = []
  let round,
    lastWarning = 0,
    seen = 0
  a.observe = (s) => {
    if (s.phase === 'siege' && !round) {
      round = { warnings: { swing: 0, stomp: 0, coal: 0 }, impacts: { stomp: 0, coal: 0 } }
      rounds.push(round)
      lastWarning = seen = 0
    }
    if (!round) return
    const q = boss(s)
    if (q?.attackAt && q.attackAt !== lastWarning) {
      round.warnings[q.attack ?? 'swing']++
      lastWarning = q.attackAt
      round.last = { kind: q.attack ?? 'swing', due: lastWarning }
    }
    for (const f of s.flashes) {
      if (f.id <= seen) continue
      seen = f.id
      if (f.kind === 'coal' || f.kind === 'stomp') round.impacts[f.kind]++
    }
    if (s.phase !== 'siege') {
      round.outcome = s.phase
      round.end = s.started
      round = null
    }
  }
  return rounds
}

export async function skirmish(d, report, t) {
  report.assaults = observeAssaults(d.crew[0])
  report.setup =
    'One unpaid berry train on day four. Shortfall at the fifth bell. Two real-time assaults from spawn without gear or defenses.'
  const record = (report.active = await readyForBattle(d, t))
  await play(d, report, record)
  await wipe(d, report, t)
}
