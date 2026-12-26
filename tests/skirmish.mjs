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
  tune,
  replay,
  until,
} from './driver.mjs'
import { attackSpec } from '../src/game/combat.ts'
import { target } from '../src/game/interaction.ts'
import { slapTarget } from '../src/game/slap.ts'
import { clear, free } from '../src/game/movement.ts'
import { forward } from '../src/game/geometry.ts'
import { evade } from './scripted-fight.ts'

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
  assert.deepEqual(s.owned, ['basic', 'wooden'])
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
  const delta = diff(angle, a.p.yaw)
  if (Math.abs(delta) < tolerance || Date.now() < a.nextPan) return a.p.yaw
  const before = a.p.yaw
  const mouse = a.page.mouse,
    dx = Math.round(delta / 0.004)
  await mouse.move(620 - dx * 0.5, 310)
  await mouse.down()
  await mouse.move(620 + dx * 0.5, 310)
  await mouse.up()
  a.nextPan = Date.now() + 190
  // The keys rotate with the camera before its new angle can echo back.
  return diff(before + dx * 0.004, 0)
}
export async function leap(a, santa, record) {
  const { s, p } = a
  const left = santa.attackAt - s.now
  if (
    santa.attack !== 'stomp' ||
    left <= 0 ||
    left > 630 ||
    dist(p, santa.attackPos) >= attackSpec(santa).radius + 0.5
  )
    return false
  if (p.hp && !p.y && !p.vy && !p.impactAt && left < 438 && a.jumped !== santa.attackAt) {
    await key(a, 'Space')
    a.jumped = santa.attackAt
    record.jumps++
  }
  return !p.y && !p.vy
}

export async function fight(a, b, record) {
  const { s, p } = a,
    santa = boss(s)
  if (!santa || s.phase !== 'siege') return
  const jumping = await leap(a, santa, record)
  const friend = s.players[b.p.id]
  const assist = !friend.hp && p.hp
  const threat = s.enemies
    .filter(
      (e) =>
        e.attack !== 'stomp' &&
        e.attackAt > s.now &&
        e.attackAt - s.now < (e.attack === 'coal' ? 1410 : 1040) &&
        dist(p, e.attackPos) < attackSpec(e).radius + 1,
    )
    .sort((a, b) => a.attackAt - b.attackAt)[0]
  const small = s.enemies
    .filter((e) => e.kind !== 'santa' && dist(p, e) < 3.69)
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
  const foe = small ?? santa
  const angle = small ? bearing(foe, p) : Math.PI * (a.i === 0 ? 1.35 : 0.64)
  let goal = position(foe, forward(angle), small ? 1.3 : 1.77)
  if (!free(goal, 0.4, s) || !clear(p, goal, undefined, s, undefined, 0.32)) {
    goal = position(foe, forward(bearing(foe, p)), 1.41)
  }
  // Draw the charge through the lane before circling for the first strike.
  if (!small && santa.z < 0.5 && !santa.attackAt) goal = { x: a.i === 0 ? -4.95 : -8.05, z: 5.6 }
  if (assist) {
    goal = friend
    if (!p.impactAt && target(p, s)?.kind === 'revive') {
      await key(a, 'e')
      record.revives++
    }
  } else if (!p.hp) goal = friend
  else if (threat) {
    goal = evade(p, s, threat, foe)
    const telegraph = threat.id + '@' + threat.attackAt
    if (a.evading !== telegraph) {
      record.evasions++
      a.evading = telegraph
    }
  }
  const yaw = bearing(p, assist ? friend : foe)
  const aimed = await pan(a, yaw)
  const dash = Math.round((diff(bearing(p, goal), aimed) * 4) / Math.PI)
  await keys(a, dist(p, goal) > (small ? 0.43 : 0.33) ? letters[(dash + 8) % 8] : '')
  if (
    !assist &&
    !jumping &&
    p.hp &&
    s.now - p.swingAt >= tune.cooldown &&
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
      record.hits += (last - q.hp) / 18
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
    await sleep(76)
  }
  await Promise.all(crews.map((a) => keys(a)))
  await agree(crews, (a) => ['freedom', 'defeat'].includes(a.s.phase), 4000)
  record.seconds = (a.s.started - begin) / 1000
  record.elapsed = (Date.now() - start) / 1000
  record.remaining = boss(a.s).hp
  record.damage = Math.round(record.damage)
  record.outcome = a.s.phase
  if (!active) record.hits = Math.ceil((record.initial - record.remaining) / 18)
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
