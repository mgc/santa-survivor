import { crowSlots } from './crow-flight.ts'
import { clearLanding, landing } from './drops.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import type { Corpse, World } from './world.ts'

// A bird's roost ID is reused each morning. A pickup keeps the day it fell
// even if it spends the night on the ground before someone collects it.
export function crowBody(day: number, id: number) {
  return { kind: 'crowBody' as const, id: -(day * crowSlots + id + 1) }
}

export function keepCarcasses(s: World) {
  s.corpses = s.corpses.filter((body) => {
    if (body.kind === 'crow') {
      const { x, z, at, id } = body
      s.dropped.push({ x, z, at, from: { x, z }, item: crowBody(s.day, id) })
      return false
    }
    // A guest's unconfirmed swing from the old round cannot reserve a body.
    delete body.chop
    return body.kind !== 'minion'
  })
}

export function canButcher(kind: unknown): kind is 'axe' | 'sword' {
  return kind === 'axe' || kind === 'sword'
}

function inReach(s: World, p: Vec & { yaw: number }, body: Corpse) {
  const d = dist(p, body)
  return (
    d <= tune.reach.patch + (body.kind === 'bear' ? 0.45 : 0) &&
    (d < tune.radius || Math.cos(bearing(p, body) - p.yaw) >= Math.cos(tune.toolArc)) &&
    clear(p, body, undefined, s)
  )
}

// The prompt, swing and contact all use the same patch of ground.
export function carcassTarget(s: World, p: Elf) {
  if (s.drill || p.on || p.horse || p.sled || p.y > 0) return
  let best: Corpse | undefined
  let score = Infinity
  for (const body of s.corpses) {
    if (body.kind === 'crow' || body.kind === 'minion' || body.chop || !inReach(s, p, body))
      continue
    const n = dist(p, body) - Math.cos(bearing(p, body) - p.yaw)
    if (n >= score) continue
    best = body
    score = n
  }
  return best
}

type Chop = NonNullable<Corpse['chop']>

// Only the coordinator creates loose pieces. Two guests cutting the same
// body edit the same request, which disappears with the body when spent.
export function chopCarcass(s: World, p: Elf, body: Corpse, coordinator: boolean) {
  const weapon = p.hand?.kind
  if (!canButcher(weapon)) return
  const chop = { by: p.id, x: p.x, z: p.z, yaw: p.aim, weapon, round: s.round }
  const i = s.corpses.indexOf(body)
  if (i < 0) return
  if (coordinator) harvest(s, i, body, chop)
  else s.corpses[i] = { ...body, chop }
}

export function settleChops(s: World) {
  for (let i = s.corpses.length - 1; i >= 0; i--) {
    const body = s.corpses[i]
    if (body.kind === 'crow' || !body.chop) continue
    const { chop, ...rest } = body
    const p = s.players[chop.by]
    if (
      !s.drill &&
      body.kind !== 'minion' &&
      chop.round === s.round &&
      p?.connected &&
      p.hp &&
      p.hand?.kind === chop.weapon &&
      canButcher(chop.weapon) &&
      inReach(s, chop, body)
    )
      harvest(s, i, body, chop)
    else s.corpses[i] = rest
  }
}

function harvest(s: World, index: number, body: Corpse, chop: Chop) {
  s.corpses.splice(index, 1)
  const from = { x: body.x, z: body.z }
  const wolf = body.kind === 'wolf'
  const aim = bearing(chop, body)
  const open = (q: Vec) => clearLanding(s, q, 0.35) && clear(chop, q, undefined, s)
  // Keep the cut under the blade and fan the other pickups to either side.
  // The original creature serial follows the cut all the way to the Snack bar.
  const at = s.now
  s.dropped.push({
    ...landing({ aim }, body, s, open, [0.14, 0.53, 0.85, 1.14]),
    at,
    from,
    item: { kind: wolf ? 'meat' : 'bearMeat', id: body.id },
  })
  s.dropped.push({
    ...landing({ aim: aim + Math.PI }, body, s, open),
    at,
    from,
    item: { kind: 'bone', id: ++s.serial },
  })
  if (wolf)
    s.dropped.push({
      ...landing({ aim }, body, s, open),
      at,
      from,
      item: { kind: 'wolfHead', id: ++s.serial },
    })
  s.flashes.push({
    ...from,
    kind: 'chop',
    weapon: chop.weapon,
    id: ++s.serial,
    at,
    from: { x: chop.x, z: chop.z },
  })
}
