// Navigation for the Playwright crew. The route planner finds walkable
// waypoints. All travel, aiming, harvesting and handoffs still use the
// browser's ordinary key events and mouse drags at the room's clock rate.
import {
  assert,
  dist,
  diff,
  bearing,
  keys,
  look,
  face,
  key,
  shot,
  shots,
  agree,
  tune,
  action,
  sleep,
  until,
  use,
  target,
  menu,
} from './driver.mjs'
import { logPatch, timberTarget } from '../src/game/timber.ts'
import { free, clear } from '../src/game/movement.ts'
import { pathTo } from '../src/game/navigation.ts'
import { forward } from '../src/game/geometry.ts'
import { onPond } from '../src/game/ice.ts'
import { wispAt, wispSites } from '../src/game/wisps.ts'
import { fen, patches, mill, chest, bench, tree, wrap } from '../src/game/yard.ts'
import { coneTrip } from '../src/game/planner.ts'
import { crossesIce, crossesCreek } from './crossing.ts'

const letters = ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw']
export async function walkTo(a, goal, tol = 0.37, turn = true, crossing = crossesCreek) {
  const begin = Date.now()
  let path = [],
    last = a.p,
    lastMove = begin,
    updated = 0,
    stuck = 0
  const timeout = begin + Math.max(14000, dist(a.p, goal) * 780 + 6000)
  const freeLine = (v, r) => !crossing(a.p, v, r) && clear(a.p, v, undefined, a.s, undefined, r)
  try {
    while (dist(a.p, goal) > tol) {
      if (!a.p.hp) throw Error(a.p.name + ' down on the trail')
      if (Date.now() > timeout)
        throw Error(
          'Long walk to ' +
            JSON.stringify(goal) +
            ' at ' +
            a.p.x +
            ',' +
            a.p.z +
            ' via ' +
            JSON.stringify(path.slice(0, 2)),
        )
      if (dist(a.p, last) > 0.2) {
        last = a.p
        lastMove = Date.now()
      }
      if (Date.now() - lastMove > 684) {
        await keys(a)
        // Step away from the post or player and take a different approach.
        const offset = diff(bearing(a.p, goal), a.p.yaw) + (stuck++ % 2 ? 1.83 : -1.83)
        await keys(a, letters[(Math.round((offset * 4) / Math.PI) + 16) % 8])
        await sleep(284)
        await keys(a)
        path = []
        lastMove = Date.now()
      }
      if (!path.length) {
        path = freeLine(goal, 0.429) ? [goal] : [...pathTo(a.p, goal, 0.582, crossing), goal]
        updated = 0
      }
      if (Date.now() > updated) {
        for (let i = path.length - 1; i > 0; i--)
          if (freeLine(path[i], 0.495)) {
            path.splice(0, i)
            break
          }
        updated = Date.now() + 157
      }
      while (path.length > 1 && dist(a.p, path[0]) < 0.384) path.shift()
      const step = path[0],
        yaw = bearing(a.p, step)
      if (turn && dist(a.p, step) > 3.9 && Math.abs(diff(yaw, a.p.yaw)) > 0.761) {
        await keys(a)
        await look(a, yaw)
        continue
      }
      const dir = Math.round((diff(yaw, a.p.yaw) * 4) / Math.PI)
      await keys(a, letters[(dir + 8) % 8])
      await sleep(25)
    }
  } finally {
    await keys(a)
  }
  await sleep(175)
}

// Keep steering while gathering. The lights drift, and the bank is outside
// pickup range. Hop between lights and keep moving until back on snow.
export async function gatherWisps(a, count, photo) {
  const end = Date.now() + 18000
  const closest = () =>
    wispSites
      .filter((v) => a.s.patches[v.id])
      .map((v) => wispAt(a.s, v))
      .sort((p, q) => dist(a.p, p) - dist(a.p, q))[0]
  await face(a, closest())
  if (photo) await shot(a, photo)
  let lastJump = 0, lastPick = 0
  try {
    while (true) {
      const p = a.p
      const done = p.hand?.items?.length === count
      const icy = onPond(p.x, p.z)
      if (done && !icy) return
      assert(p.hp && Date.now() < end, p.name + ' stranded at the fen')
      const q = done ? fen : closest()
      assert(q, 'Missing wild wisp')
      const dir = Math.round((diff(bearing(p, q), p.yaw) * 4) / Math.PI)
      await keys(a, letters[(dir + 8) % 8])
      if (icy && !p.y && !p.vy && a.s.now - lastJump > 150) {
        await key(a, 'Space')
        lastJump = a.s.now
      }
      const pick = !done && target(p, a.s)
      if (pick?.patch?.item === 'wisp' && !pick.blocked && a.s.now - lastPick > tune.pickDelay) {
        await key(a, 'e')
        lastPick = a.s.now
      }
      await sleep(24)
    }
  } finally {
    await keys(a)
  }
}

export async function arrive(a, kind) {
  const pos = { mill, wrap, bench, chest, tree }[kind]
  // Wolf drops can cover the usual position in front of the chute.
  for (const dx of [0, 0.65, -0.65, 1.95, -1.95]) {
    const dz = kind === 'tree' ? 2.31 : Math.abs(dx) > 1 ? 0.86 : 1.89
    await walkTo(a, { x: pos.x + dx, z: pos.z + dz }, 0.344, false)
    await face(a, pos)
    if (target(a.p, a.s)?.kind === kind) return
  }
  throw Error(a.p.name + ' cannot reach ' + kind + ' · ' + JSON.stringify(target(a.p, a.s)))
}

// Swing with C so each landed piece remains available to E. Leave the
// tool in hand until the whole load is on the ground, then gather it.
export async function cutLoad(a, site, n, onGround) {
  const held = a.p.hand.id
  const before = a.s.patches[site.id] ?? site.capacity
  const loose = a.s.dropped.filter((d) => d.source === site.id).length
  const aim = () => timberTarget(a.s, site, a.p)
  await face(a, aim())
  for (let i = 1; i <= n - loose; i++) {
    await until(() => a.s.now - a.p.chopAt >= tune.chopDelay)
    const timber = a.s.timber[site.id]
    if (timber && !timber.fall) {
      // The first cut fixes the bearing. Step out of its path before
      // breaking the hinge, on the side the first piece landed on.
      const dir = forward(timber.notch + Math.PI / 2)
      const piece = a.s.dropped.find((d) => d.source === site.id)
      const choices = [1, -1]
        .map((k) => ({ x: site.x + 1.46 * k * dir.x, z: site.z + 1.46 * k * dir.z }))
        .filter((q) => free(q, 0.48, a.s))
        .sort((l, r) => dist(l, piece ?? a.p) - dist(r, piece ?? a.p))
      await walkTo(a, choices[0], 0.29, false)
      await face(a, site)
      await key(a, 'c')
      await until(() => a.s.timber[site.id].fall?.settled, 5400, 'tree still falling')
      assert.equal(a.s.patches[site.id], before - i + 1)
      const { rest, yaw } = a.s.timber[site.id].fall
      assert.equal(yaw, timber.notch)
      assert(a.p.hp > 0)
      if (dist(a.p, aim()) > 2.34) await walkTo(a, rest, 1.74, false)
      await face(a, aim())
    }
    if (a.s.timber[site.id]?.fall) {
      if (dist(a.p, aim()) > 2.32) await walkTo(a, aim(), 1.48, false)
      await face(a, aim())
    }
    await key(a, 'c')
    await until(() => a.s.patches[site.id] === before - i, 1800, 'missed cut at ' + site.id)
    assert.equal(a.p.hand.id, held)
  }
  await until(() => a.s.dropped.every((d) => d.source !== site.id || a.s.now - d.at >= tune.flight))
  const pieces = a.s.dropped.filter((d) => d.source === site.id)
  assert.equal(pieces.length, n)
  assert(pieces.every((d) => d.item.items.length === 1 && d.item.items[0] === site.item))
  await onGround?.()
  for (let i = 1; i <= n; i++) {
    if (target(a.p, a.s)?.drop?.source !== site.id) {
      const next = a.s.dropped
        .filter((d) => d.source === site.id)
        .sort((l, r) => dist(l, a.p) - dist(r, a.p))[0]
      if (dist(a.p, next) > tune.reach.drop) await walkTo(a, next, 1.47, false)
      await face(a, next)
    }
    assert.equal(target(a.p, a.s)?.drop?.source, site.id)
    await use(a)
    await until(() => a.p.hand?.items?.length === i, 1500, 'pickup ' + i + ' at ' + site.id)
  }
  assert(a.p.pack.some((g) => g?.id === held))
  if (aim()) await face(a, aim())
}

function pickupSpots(a, site, fall) {
  const spots = Array.from({ length: 20 }, (_, i) => {
    const v = forward((i * Math.PI) / 10)
    return { x: site.x + 1.723 * v.x, z: site.z + 1.723 * v.z }
  })
    .filter((q) => free(q, 0.562, a.s) && clear(q, site, site.id, a.s))
    .sort((a1, a2) => dist(a1, a.p) - dist(a2, a.p))
  if (fall?.settled) {
    const side = forward(fall.yaw + Math.PI / 2)
    const beside = [-1, 1]
      .map((k) => ({ x: site.x + 1.55 * side.x * k, z: site.z + 1.55 * side.z * k }))
      .filter((q) => free(q, 0.49, a.s) && clear(q, site, site.id, a.s))
      .sort((l, r) => dist(a.p, l) - dist(a.p, r))
    spots.unshift(...beside)
  }
  return spots.slice(0, 6)
}

export async function collect(a, site, n = site.tool ? tune.capacity : 1) {
  // Aim for a section that survives the next cuts. If the end fell
  // through a neighbouring tree, try the base or middle of the log.
  const fall = a.s.timber[site.id]?.fall
  let sections = [site]
  if (fall?.settled) {
    const end = logPatch(site, fall, Math.max(1, a.s.patches[site.id] - n), a.p)
    const base = { ...site, x: fall.rest.x, z: fall.rest.z }
    sections = [end, base, { ...site, x: (base.x + end.x) / 2, z: (base.z + end.z) / 2 }]
  }
  const previous = a.p.hand?.items?.length ?? 0
  let ok = false
  for (const section of sections) {
    for (const spot of pickupSpots(a, section, fall)) {
      await walkTo(a, spot, 0.36)
      await face(a, timberTarget(a.s, site, a.p) ?? site)
      const pick = target(a.p, a.s)
      if (pick?.patch?.id === site.id && !pick.blocked) {
        ok = true
        break
      }
    }
    if (ok) break
  }
  assert(ok, 'no pickup at ' + site.id + ' · ' + JSON.stringify(target(a.p, a.s)))
  if (site.tool) return cutLoad(a, site, n)
  for (let j = 0; j < n; j++) {
    const count = a.p.hand?.items?.length ?? 0
    await use(a)
    if ((a.p.hand?.items?.length ?? 0) === count && target(a.p, a.s)?.patch?.id === site.id)
      await use(a)
  }
  await until(
    () => a.p.hand?.kind === 'bundle' && a.p.hand.items.length > previous,
    1500,
    'no bundle at ' + site.id,
  )
}
export async function store(a) {
  await arrive(a, 'chest')
  await action(a, 'chest')
  await until(() => !a.p.hand, 2400, 'unload at chest')
}
export async function equip(a, tool) {
  if (a.p.hand?.kind !== tool) {
    const slot = a.p.pack.findIndex((t) => t?.kind === tool)
    assert(slot >= 0, 'missing ' + tool)
    await key(a, String(slot + 1))
    await until(() => a.p.hand?.kind === tool, 1500, 'equip ' + tool)
  }
}
export async function stow(a) {
  const slot = a.p.pack.indexOf(null)
  assert(slot >= 0)
  await key(a, String(slot + 1))
  await until(() => !a.p.hand, 1500, 'stowing gear')
}
export async function gather(a, item, amount, log, preferTool = false) {
  while (amount > 0) {
    const list = patches.filter(
      (q) =>
        q.item === item &&
        !q.high &&
        a.s.patches[q.id] > 0 &&
        (!q.tool || a.s.owned.includes(q.tool)),
    )
    const cost = (q) =>
      dist(a.p, q) +
      (preferTool && !q.tool ? 136 : 0) +
      (a.s.patches[q.id] < Math.min(amount, 4) ? 9 : 0)
    list.sort((p, q) => cost(p) - cost(q))
    const site = list[0]
    assert(site, 'nothing left for ' + item)
    if (site.tool) await equip(a, site.tool)
    await collect(a, site, Math.min(amount, 4, a.s.patches[site.id]))
    assert(a.p.hand.items.every((k) => k === item))
    const load = a.p.hand.items.length
    if (log && !log.some((e) => e.item === item)) await shot(a, 'gather-' + a.s.day + '-' + item)
    await store(a)
    amount -= load
    log?.push({ item, site: site.id, load, seconds: seconds(a.s) })
  }
}
// Find a clear approach from the south for staged lifts on this map.
export function pineSpot(high) {
  const site = patches.find((q) => {
    if (q.item !== 'cone' || q.high !== high || q.trunk.z > q.z) return false
    const back = { x: q.x, z: q.z + 2 }
    const front = { x: q.x, z: q.z - 0.6 }
    return free(back, 0.46) && free(front, 0.46) &&
      clear(back, front, undefined, undefined, undefined, 0.46)
  })
  assert(site, 'No open approach to a height ' + high + ' cone')
  return site
}

export async function pickCones(d, base, picker, log, amount = tune.capacity) {
  assert(amount > 0 && amount <= tune.capacity)
  const route = coneTrip(base.s, amount)
  assert.equal(route.length, amount)
  for (const [i, site] of route.entries()) {
    const feet = pickupSpots(base, site).find((q) => {
      const other = { x: q.x + 0.65 * (q.x - site.x), z: q.z + 0.65 * (q.z - site.z) }
      return i || (free(other, 0.48, base.s) && clear(q, other, undefined, base.s))
    })
    assert(feet, 'No room to lift at ' + site.id)
    if (!i) {
      const other = { x: feet.x + 0.65 * (feet.x - site.x), z: feet.z + 0.65 * (feet.z - site.z) }
      await Promise.all([
        walkTo(base, feet, 0.22, true, crossesIce),
        walkTo(picker, other, 0.22, true, crossesIce),
      ])
      await face(base, picker.p)
      await key(base, 'q')
      await agree(d.crew, (a) => a.s.players[picker.p.id].on === base.p.id)
    } else await walkTo(base, feet, 0.22, true, crossesIce)
    await face(picker, site)
    if (!i) await shots([base, picker], 'pine-' + log.day)
    await use(picker)
    await until(() => picker.p.hand?.items.length === i + 1)
  }
  assert(picker.p.hand.items.every((item) => item === 'cone'))
  await key(base, 'q')
  await agree(d.crew, (a) => !a.s.players[picker.p.id].on)
  await store(picker)
  log.loads.push({
    item: 'cone',
    site: route.map((q) => q.id).join(', '),
    by: picker.p.name,
    base: base.p.name,
    load: amount,
    seconds: seconds(picker.s),
  })
}

export async function make(a, item) {
  await arrive(a, 'bench')
  await menu(a, 'craft', item)
  await until(() => a.p.hand?.kind === item, 2000, 'bench failed · ' + item)
}
export async function buy(a, design, undo = false) {
  await a.page.click('[data-node="' + design + '"]')
  await a.page.click('[data-' + (undo ? 'undo' : 'buy') + '="' + design + '"]')
  await until(
    () => (undo ? !a.s.chosen[design] : a.s.chosen[design] === a.p.name),
    2000,
    'buy/undo ' + design,
  )
}
export const seconds = (s) => Math.round(s.now - s.started) * 0.001
