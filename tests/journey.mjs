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
  cutLoad,
  sleep,
  until,
  use,
  target,
  menu,
} from './driver.mjs'
import { free, clear } from '../src/game/movement.ts'
import { pathTo } from '../src/game/navigation.ts'
import { forward } from '../src/game/geometry.ts'
import { patches, mill, chest, bench, tree, wrap } from '../src/game/yard.ts'

const letters = ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw']
export async function walkTo(a, goal, tol = 0.37, turn = true) {
  const begin = Date.now()
  let path = [],
    last = a.p,
    lastMove = begin,
    updated = 0,
    stuck = 0
  const timeout = begin + Math.max(14000, dist(a.p, goal) * 780 + 6000)
  const freeLine = (v, r) => clear(a.p, v, undefined, a.s, undefined, r)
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
        path = freeLine(goal, 0.429) ? [goal] : [...pathTo(a.p, goal, 0.582), goal]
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

export async function arrive(a, kind) {
  const pos = { mill, wrap, bench, chest, tree }[kind]
  for (const dx of [0, 0.65, -0.65]) {
    await walkTo(a, { x: pos.x + dx, z: pos.z + (kind === 'tree' ? 2.31 : 1.89) }, 0.344, false)
    await face(a, pos)
    if (target(a.p, a.s)?.kind === kind) return
  }
  throw Error(a.p.name + ' cannot reach ' + kind + ' · ' + JSON.stringify(target(a.p, a.s)))
}

export async function collect(a, site, n = site.tool ? tune.capacity : 1) {
  const spots = Array.from({ length: 20 }, (_, i) => {
    const v = forward((i * Math.PI) / 10)
    return { x: site.x + 1.723 * v.x, z: site.z + 1.723 * v.z }
  })
    .filter((q) => free(q, 0.562, a.s) && clear(q, site, site.id, a.s))
    .sort((a1, a2) => dist(a1, a.p) - dist(a2, a.p))
  let ok = false
  const previous = a.p.hand?.items?.length ?? 0
  for (const spot of spots.slice(0, 6)) {
    await walkTo(a, spot, 0.36)
    await face(a, site)
    const pick = target(a.p, a.s)
    if (pick?.patch?.id === site.id && !pick.blocked) {
      ok = true
      break
    }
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
// Both couriers approach the actual bough at Holly Hollow. A solo hop
// isn't a valid harvest, even while the picker is at the right height.
export async function pickCones(d, base, picker, log, amount = tune.capacity) {
  const site = patches.find((q) => q.id === 'cone2')
  assert(amount > 0 && amount <= tune.capacity)
  await Promise.all([
    walkTo(base, { x: site.x, z: site.z + 1.65 }, 0.27),
    walkTo(picker, { x: site.x + 1.2, z: site.z + 1.65 }, 0.27),
  ])
  await face(base, picker.p)
  await key(base, 'q')
  await agree(d.crew, (a) => a.s.players[picker.p.id].on === base.p.id)
  await face(picker, site)
  await shots([base, picker], 'pine-' + log.day)
  for (let i = 0; i < amount; i++) {
    await use(picker)
    await until(() => picker.p.hand?.items.length === i + 1)
  }
  assert(picker.p.hand.items.every((item) => item === 'cone'))
  await key(base, 'q')
  await agree(d.crew, (a) => !a.s.players[picker.p.id].on)
  await store(picker)
  log.loads.push({
    item: 'cone',
    site: site.id,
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
