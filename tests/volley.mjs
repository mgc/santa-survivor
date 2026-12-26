// The prepared crew fights in the courtyard. Hold the ends of a loose arc
// with three bows and a shotgun, break formation to escape or help friends,
// and use the unarmed tactics again if a weapon is lost.
import { assert, bearing, diff, dist, key, keys, shot } from './driver.mjs'
import { exposed } from '../src/client/aim.ts'
import { equip } from './journey.mjs'
import { attackSpec } from '../src/game/combat.ts'
import { clearShot, weaponStats } from '../src/game/damage.ts'
import { clear, free } from '../src/game/movement.ts'
import { forward } from '../src/game/geometry.ts'
import { pan, fight, play, leap } from './skirmish.mjs'
import { evade } from './scripted-fight.ts'

const letters = ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw']
const boss = (s) => s.enemies.find((e) => e.kind === 'santa')
const posts = [
  { x: -11, z: 9 },
  { x: 3, z: 14 },
  { x: 9, z: 7 },
  { x: -1, z: 4.6 },
]
const weapons = ['bow', 'bow', 'bow', 'shotgun']
const time = (s) => +((s.now - s.started) / 1000).toFixed(3)

async function archer(a, d, r) {
  const { s, p } = a
  if (s.phase !== 'siege') return
  const friends = d.crew.filter((v) => v !== a).sort((x, y) => dist(x.p, p) - dist(y.p, p))
  const other = friends.find((b) => !b.p.hp) ?? friends[0]
  const weapon = weapons[a.i]
  if (p.hp && p.hand?.kind !== weapon && p.pack.some((o) => o?.kind === weapon)) {
    await equip(a, weapon)
    return
  }
  if (!p.hp || !other.p.hp || !p.hand) return fight(a, other, r)
  // Green covers the eastern approach first. Watch the minion spend
  // a swing on the barricade, then join the line facing the lane.
  if (a.i === 2 && s.now - s.started < 6600) {
    const wall = s.defenses.find((v) => v.kind === 'barricade')
    const spot = { x: 16.2, z: 6.9 }
    const dash = Math.round((diff(bearing(p, spot), p.yaw) * 4) / Math.PI)
    await keys(a, dist(p, spot) > 0.69 ? letters[(dash + 8) % 8] : '')
    const angle = bearing(p, wall)
    await pan(a, angle, 0.046)
    if (dist(p, spot) < 0.75 && Math.abs(diff(p.yaw, angle)) < 0.09 && wall.hitAt && !r.wallSeen) {
      r.wallSeen = { time: time(s), hp: wall.hp }
      await shot(a, 'east-guard')
    }
    return
  }
  const stat = weaponStats[weapon]
  const santa = boss(s)
  await leap(a, santa, r)
  const threat = s.enemies
    .filter(
      (e) =>
        e.attack !== 'stomp' &&
        e.attackAt > s.now &&
        e.attackAt - s.now < (e.attack === 'coal' ? 1410 : 1190) &&
        dist(p, e.attackPos) < attackSpec(e).radius + 1,
    )
    .sort((x, y) => x.attackAt - y.attackAt)[0]
  const minion = s.enemies
    .filter((e) => e !== santa && dist(p, e) < Math.min(10.4, stat.range) && clearShot(p, e, s))
    .sort((x, y) => dist(x, p) - dist(y, p))[0]
  const foe = minion ?? santa
  const distance = dist(p, foe)
  const angle = bearing(p, foe)
  let goal = posts[a.i]
  // Stay just outside Santa’s reach, and steer back into the yard instead
  // of getting cornered if the lane isn't open.
  if (santa.z > 0 && (!minion || distance > 5)) {
    const diverge = forward(a.i === 3 ? bearing(santa, p) : 0.5 * Math.PI * (a.i + 1))
    const radius = a.i === 3 ? 5.6 : 8
    const pos = { x: santa.x + diverge.x * radius, z: santa.z + diverge.z * radius }
    if (
      pos.z > 0 &&
      pos.z < 16.8 &&
      Math.abs(pos.x) < 15.1 &&
      free(pos, 0.6, s) &&
      clear(p, pos, undefined, s, undefined, 0.47)
    )
      goal = pos
  }
  if (threat) {
    goal = evade(p, s, threat, foe, weapon === 'bow' ? 8 : 5.6)
    const telegraph = threat.id + '@' + threat.attackAt
    if (a.evading !== telegraph) {
      a.evading = telegraph
      r.evasions++
    }
  }
  const aimed = await pan(a, angle, weapon === 'bow' ? 0.043 : 0.184)
  const dash = Math.round((diff(bearing(p, goal), aimed) * 4) / Math.PI)
  await keys(a, dist(p, goal) > 0.62 ? letters[(dash + 8) % 8] : '')
  const aim = Math.abs(diff(angle, aimed))
  if (
    distance <= stat.range &&
    s.now - p.fireAt >= stat.cooldown &&
    aim < stat.arc + 0.15 / Math.max(0.1, distance) &&
    clearShot(p, foe, s)
  ) {
    if (!exposed(s, { ...p, yaw: aimed }, weapon).size) {
      await key(a, 'c')
      r.presses++
    }
  }
}

async function volley(d, r) {
  const { s } = d.crew[0]
  const wall = s.defenses.find((v) => v.kind === 'barricade')
  assert(wall)
  if (wall.hitAt && !r.firstHit) {
    r.firstHit = +((wall.hitAt - s.started) / 1000).toFixed(3)
    await shot(d.crew[2], 'first-hit')
  }
  if (!wall.hp && !r.wallBroken) r.wallBroken = +((wall.hitAt - s.started) / 1000).toFixed(3)
  for (const a of d.crew) {
    const p = a.p
    const rec = r.weapons[a.i]
    if (p.fireAt >= s.started && p.fireAt !== rec.last) {
      rec.last = p.fireAt
      rec.shots++
    }
    if (p.healAt >= s.started && p.healAt !== rec.savedAt) {
      rec.savedAt = p.healAt
      r.rescues.push({ name: p.name, at: time(s) })
    }
  }
  for (const trap of s.defenses) {
    if (trap.kind === 'trap' && trap.fireAt >= s.started && !r.sprung.includes(trap.fireAt))
      r.sprung.push(trap.fireAt)
  }
  await Promise.all(d.crew.map((a) => archer(a, d, r)))
}

export async function armed(d, report) {
  const s = d.crew[0].s
  const record = (report.active = {
    initial: boss(s).hp,
    retreat: s.retreat,
    crew: d.crew.length,
    score: s.score,
    presses: 0,
    revives: 0,
    evasions: 0,
    damage: 0,
    details: [],
    rescues: [],
    sprung: [],
    weapons: d.crew.map(({ p, i }) => ({ name: p.name, kind: weapons[i], shots: 0 })),
  })
  report.result = { delivered: s.delivered, score: s.score }
  await play(d, report, record, volley)
  assert(record.firstHit > 0)
  assert(record.weapons.every((q) => q.shots > 0))
  report.result.phase = record.outcome
}
