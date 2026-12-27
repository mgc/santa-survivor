// The prepared crew fights in the courtyard. Hold the ends of a loose arc
// with three bows and a shotgun, break formation to escape or help friends,
// and use the unarmed tactics again if a weapon is lost.
import { drawTime } from '../src/game/bow.ts'
import { assert, bearing, diff, dist, key, keys, shot, target } from './driver.mjs'
import { exposed } from '../src/client/aim.ts'
import { equip } from './journey.mjs'
import { clearShot, weaponStats } from '../src/game/damage.ts'
import { clear, free } from '../src/game/movement.ts'
import { clamp, forward } from '../src/game/geometry.ts'
import { pan, fight, play, leap, steer, danger, dodge } from './skirmish.mjs'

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
  // Send the nearest standing elf for the rescue. Having the whole
  // firing line rush the same fallen friend invites a single-hit wipe.
  const standing = d.crew.filter((b) => b.p.hp)
  const closest = (q) => standing.slice().sort((x, y) => dist(x.p, q) - dist(y.p, q))[0]
  if (!p.hp) {
    const helper = closest(p)
    if (helper) await fight(a, helper, r)
    return
  }
  const friend = d.crew
    .filter((b) => !b.p.hp && closest(b.p) === a)
    .sort((x, y) => dist(x.p, p) - dist(y.p, p))[0]
  if (friend) return fight(a, friend, r)
  const weapon = weapons[a.i]
  if (p.hand?.kind !== weapon) {
    if (p.pack.some((o) => o?.kind === weapon)) {
      await equip(a, weapon)
      return
    }
    // A revived elf has two safe seconds to reclaim their dropped bow.
    const dropped = s.dropped.find((q) => q.item.id === a.weaponId)
    if (!p.hand && dropped && clear(p, dropped, undefined, s)) {
      const santa = boss(s)
      await leap(a, santa, r)
      const threat = danger(s, p)
      const goal = threat ? dodge(a, threat, santa, r, 6) : dropped
      await steer(a, goal, bearing(p, dropped))
      if (target(a.p, a.s)?.drop?.item.id === dropped.item.id) await key(a, 'e')
      return
    }
    const partner = standing.find((b) => b !== a) ?? a
    return fight(a, partner, r)
  }
  a.weaponId = p.hand.id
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
  if (weapon === 'bow' && !p.drawing) {
    await a.page.keyboard.up('c')
    await a.page.keyboard.down('c')
  }
  const stat = weaponStats[weapon]
  const santa = boss(s)
  await leap(a, santa, r)
  const threat = danger(s, p)
  const minion = s.enemies
    .filter((e) => e !== santa && dist(p, e) < Math.min(10.4, stat.range) && clearShot(p, e, s))
    .sort((x, y) => dist(x, p) - dist(y, p))[0]
  const foe = minion ?? santa
  const distance = dist(p, foe)
  const angle = bearing(p, foe)
  let goal = posts[a.i]
  // Let the shotgun draw the first swing. The three archers fan out
  // toward the western, southern and eastern sides of the courtyard.
  const radius = weapon === 'bow' ? 8 : r.jumps ? 5.4 : 2.94
  if (santa.z > 0 && (!minion || distance > 5)) {
    const around = bearing(santa, p)
    const side = [1.43, 1, 0.69, 0.48][a.i] * Math.PI
    const diverge = forward(around + clamp(diff(side, around), -0.54, 0.54))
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
  let aimed
  if (threat) {
    goal = dodge(a, threat, foe, r, radius)
    aimed = await steer(a, goal, angle)
  } else {
    aimed = await pan(a, angle, weapon === 'bow' ? 0.043 : 0.184)
    const dash = Math.round((diff(bearing(p, goal), aimed) * 4) / Math.PI)
    await keys(a, dist(p, goal) > 0.62 ? letters[(dash + 8) % 8] : '')
  }
  const aim = Math.abs(diff(angle, aimed))
  if (
    distance <= stat.range &&
    s.now - p.fireAt >= stat.cooldown &&
    aim < stat.arc + 0.045 + 0.15 / Math.max(0.1, distance) &&
    clearShot(p, foe, s)
  ) {
    if (!exposed(s, { ...p, yaw: aimed }, weapon).size) {
      if (weapon === 'bow') {
        if (!p.drawing || s.now - p.drawing.at < drawTime) return
        await a.page.keyboard.up('c')
      } else await key(a, 'c')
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
