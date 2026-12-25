import { bearing, dist, type Vec } from './geometry.ts'
import { ingredientIds, ingredients, products, type Ingredient } from './items.ts'
import { takeOutput, unload } from './machine.ts'
import { near } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import type { Drop, World } from './world.ts'
import { patches, stationIds, stations, tree, type Station } from './yard.ts'

type Target = { label: string; blocked?: string } & (
  | { kind: 'drop'; pos: Drop }
  | { kind: 'tree'; pos: Vec }
  | { kind: 'machine'; pos: Vec; station: Station }
  | { kind: 'gather'; pos: Vec; item: Ingredient }
)

// The HUD previews this decision. The server resolves it again on each press,
// so a stale client cannot claim an item already taken by another elf.
export function target(p: Elf, s: World): Target | undefined {
  if (s.phase !== 'working' || s.now >= s.deadline) return
  const empty = !p.toy && !p.bag.length
  const drop = s.dropped
    .filter((c) => s.now >= c.at + tune.flight && near(p, c, tune.reach.drop))
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
  if (drop && empty)
    return { kind: 'drop', pos: drop, label: 'Pick up ' + products[drop.toy.kind].name }
  if (near(p, tree, tune.reach.tree, 'tree'))
    return {
      kind: 'tree',
      pos: tree,
      label: 'Deliver car',
      blocked: p.toy ? undefined : 'Bring a red car',
    }
  for (const station of stationIds) {
    const { position, recipe } = stations[station]
    if (!near(p, position, tune.reach[station], station)) continue
    const { output, finish } = s.machines[station]
    const blocked = p.toy
      ? 'Take the car to the fir'
      : p.bag.length || output
        ? undefined
        : finish
          ? 'Still working'
          : 'Bring wood or berries'
    return {
      kind: 'machine',
      station,
      pos: position,
      label: p.bag.length ? 'Unload all' : 'Take ' + products[recipe.output].name,
      blocked,
    }
  }
  if (drop)
    return {
      kind: 'drop',
      pos: drop,
      label: 'Pick up ' + products[drop.toy.kind].name,
      blocked: 'Empty your hands first',
    }
  for (const item of ingredientIds) {
    const pos = patches[item]
    if (!near(p, pos, tune.reach[item], item)) continue
    const blocked = p.toy
      ? 'Deliver the car first'
      : p.bag.length >= tune.capacity
        ? 'Hands full · unload at mill'
        : s.patches[item].length >= tune.patchSize
          ? 'Replenishing…'
          : undefined
    return { kind: 'gather', item, pos, label: 'Take ' + ingredients[item].singular, blocked }
  }
}

export function use(p: Elf, s: World) {
  if (s.now - p.useAt < tune.pickDelay) return
  const q = target(p, s)
  if (!q || q.blocked) return q?.blocked
  p.useAt = s.now
  p.aim = bearing(p, q.pos)
  p.face = p.aim
  switch (q.kind) {
    case 'gather':
      p.bag.push(q.item)
      s.patches[q.item].push(s.now + tune.replenish)
      break
    case 'machine': {
      const machine = s.machines[q.station]
      const { recipe } = stations[q.station]
      if (p.bag.length) unload(machine, recipe, p.bag, s.now)
      else p.toy = takeOutput(machine, recipe, s.now)
      break
    }
    case 'tree':
      if (p.toy) {
        s.parked.push(p.toy)
        p.toy = null
      }
      break
    case 'drop':
      p.toy = q.pos.toy
      s.dropped.splice(s.dropped.indexOf(q.pos), 1)
      break
  }
}
