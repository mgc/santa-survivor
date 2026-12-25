import { dist, type Vec } from '../game/geometry.ts'
import {
  canStow,
  ingredients,
  ingredientIds,
  isToy,
  type Item,
  quantity,
  type Ingredient,
  type Product,
} from '../game/items.ts'
import { missing } from '../game/machine.ts'
import { match, unmade } from '../game/orders.ts'
import type { Elf } from '../game/player.ts'
import { crafts, recipes } from '../game/recipes.ts'
import { tune } from '../game/rules.ts'
import { bench, chest, fen, holly, mill, patches, split, timber, tree, wrap } from '../game/yard.ts'
import type { World } from '../game/world.ts'
import type { Icon } from './icons.ts'
import { duskTime } from './signs.ts'

export type Guide = Vec & { icon: Icon; label: string; tip: string; tool?: 'axe' | 'pickaxe' }
const mark = (pos: Vec, icon: Icon, label: string, tip = ''): Guide => ({
  x: pos.x,
  z: pos.z,
  icon,
  label,
  tip,
})
export const places = {
  holly: mark(holly, 'berry', 'Holly Hollow'),
  split: mark(split, 'ore', 'Split Crown'),
  timber: mark(timber, 'wood', 'Timber Run'),
  fen: mark(fen, 'wisp', 'Wisp Fen'),
  chest: mark(chest, 'chest', 'Shared chest'),
  bench: mark(bench, 'hammer', 'Workbench'),
  mill: mark(mill, 'mill', 'Magic Mill'),
  wrap: mark(wrap, 'basic', 'Wrapping table'),
  tree: mark(tree, 'tree', 'Courtyard fir'),
}
export type Destination = keyof typeof places | Ingredient
export function destination(
  where: Destination,
  s: World,
  p: Elf,
  preferTool = false,
): Guide | undefined {
  if (Object.hasOwn(places, where)) return places[where as keyof typeof places]
  const k = where as Ingredient
  const title = ingredients[k].singular
  const label = title[0].toUpperCase() + title.slice(1)
  let best = Infinity,
    result: Guide | undefined
  for (const site of patches) {
    if (site.item !== k || !s.patches[site.id] || site.high) continue
    const inconvenient = preferTool ? !site.tool : site.tool && site.tool !== p.hand?.kind
    const score = dist(p, site) + (inconvenient ? 60 : 0)
    if (score < best) {
      const need =
        site.tool && site.tool !== p.hand?.kind
          ? 'Bring a' + (site.tool === 'axe' ? 'n ' : ' ') + site.tool
          : ''
      result = { ...mark(site, k, label, need), tool: site.tool }
      best = score
    }
  }
  if (!p.hand || !result) {
    for (const drop of s.dropped) {
      if (drop.item.kind !== 'bundle' || !drop.item.items.includes(k)) continue
      const distance = dist(drop, p)
      if (distance >= best) continue
      best = distance
      result = mark(
        drop,
        k,
        label + ' bundle',
        p.hand ? 'Free your hands to take the bundle.' : 'Pick up the dropped supplies.',
      )
    }
  }
  if (k === 'wisp' && !result)
    return {
      ...places.fen,
      tip: s.dusk ? 'No wisps left at the fen.' : 'Wisps appear at dusk · ' + duskTime + ' left.',
    }
  return result
}

// A waiting console may be the first entry in both the order and the
// queue. Once its ore is ready, use daylight for work the mill can start.
function nextJob(s: World, p: Elf) {
  const needed = unmade(s)
  const pending = s.orders.filter((o) => needed[o.kind] && o.done < o.qty)
  const first =
    s.mill.queue[0]?.kind ?? pending.find((o) => o.day === s.day)?.kind ?? pending[0]?.kind
  if (first !== 'console' || s.dusk) return first
  const need = missing(s.stock, recipes.console.inputs)
  if (!need.wisp || need.ore) return first
  if (p.hand?.kind === 'bundle' && p.hand.items.includes('wisp')) return first
  if (s.dropped.some(({ item }) => item.kind === 'bundle' && item.items.includes('wisp')))
    return first
  const other = pending.filter((o) => o.kind !== 'console')
  return (
    s.mill.queue.find((j) => j.kind !== 'console' && needed[j.kind])?.kind ??
    other.find((o) => o.day === s.day)?.kind ??
    other[0]?.kind ??
    first
  )
}

function supply(s: World, p: Elf, kind: Product | 'axe' | 'pickaxe'): Guide {
  const tool = kind === 'axe' || kind === 'pickaxe'
  const need = missing(s.stock, tool ? crafts[kind] : recipes[kind].inputs)
  const lacking = ingredientIds.find((k) => need[k])
  // Fallen logs are still a useful fallback. On the first morning after
  // unlocking Axe, show the crew how to take four logs in one chop.
  const timberRun =
    lacking === 'wood' && s.owned.includes('axe') && (s.day === 2 || p.hand?.kind === 'axe')
  const first = lacking ? destination(lacking, s, p, timberRun) : undefined
  // The woodpile does not replenish. Teach the physical tool step too:
  // find an existing tool, or gather what it takes to craft one.
  if (!tool && first?.tool && p.hand?.kind !== first.tool && s.owned.includes(first.tool)) {
    const k = first.tool,
      slot = p.pack.findIndex((t) => t?.kind === k)
    const loose = s.dropped.find((d) => d.item.kind === k)
    if (!p.hand) {
      if (slot >= 0) return { ...first, tip: 'Press ' + (slot + 1) + ' to equip the ' + k + '.' }
      if (loose) return mark(loose, k, 'Dropped ' + k, 'Pick up the ' + k + '.')
      if (s.shelf.some((t) => t.kind === k))
        return { ...places.chest, tip: 'Take the ' + k + ' off the chest shelf.' }
    }
    if (slot < 0 && !loose && !s.shelf.some((t) => t.kind === k)) return supply(s, p, k)
  }
  const goal = kind === 'axe' ? 'an axe' : 'a ' + kind
  if (p.hand?.kind === 'bundle') {
    const bag = p.hand.items
    const left = ingredientIds.find((k) => (need[k] ?? 0) > bag.filter((t) => t === k).length)
    if (left && bag.length < tune.capacity) {
      const point = destination(left, s, p)
      const more = (need[left] ?? 0) - bag.filter((t) => t === left).length
      if (point && !point.tip)
        return { ...point, tip: 'Gather ' + quantity(left, more) + ' for ' + goal + '.' }
    }
    return { ...places.chest, tip: 'Put your bundle in the shared chest.' }
  }
  if (first?.tool && first.tool === p.hand?.kind)
    return {
      ...first,
      tip:
        first.tool === 'axe'
          ? first.z < -14 && p.z > -10 && Math.abs(p.x) < 22
            ? 'Chop timber · Take the lane between the buildings.'
            : 'Chop timber with your axe.'
          : 'Mine ore at Split Crown.',
    }
  if (canStow(p.hand)) {
    const slot = p.pack.indexOf(null)
    if (slot < 0 && s.shelf.length < tune.shelf)
      return { ...places.chest, tip: 'Your belt is full · Store your gear at the chest.' }
    const tip =
      slot >= 0 ? 'Press ' + (slot + 1) + ' to stow your gear.' : 'Press X to put down your gear.'
    return { ...(first ?? (tool ? places.bench : places.mill)), tip }
  }
  if (first && lacking) {
    const tip = 'Gather ' + quantity(lacking, need[lacking] ?? 1) + ' for ' + goal + '.'
    return { ...first, tip: first.tip || tip }
  }
  return tool
    ? { ...places.bench, tip: 'Make ' + goal + ' at the Workbench.' }
    : { ...places.mill, tip: 'Queue ' + goal + ' at the Magic Mill.' }
}

// The first route follows object ownership. Teammates see no stale marker
// on an empty chute, even during an exchange, a slap or a dropped parcel.
export function guidance(
  s: World,
  p: Elf,
  others: Elf[],
  pinned?: Destination,
  requested = false,
  dismissed = false,
): Guide | undefined {
  if (!p.hp) {
    const helper = others
      .filter((q) => q.connected && q.hp)
      .sort((a, b) => dist(a, p) - dist(b, p))[0]
    if (helper && dist(helper, p) > tune.reach.elf)
      return mark(helper, 'heart', 'Crawl to ' + helper.name)
    return
  }
  const fallen = others
    .filter((q) => q.connected && !q.hp)
    .sort((a, b) => dist(a, p) - dist(b, p))[0]
  if (fallen) return mark(fallen, 'heart', 'Revive ' + fallen.name, '')
  if (dismissed) return
  // Keep resource pins useful, but let the very first handoff take
  // priority. The carrier, chute and tagged drops can otherwise be lost.
  const firstGift =
    !s.delivered &&
    s.phase === 'working' &&
    (isToy(p.hand) ||
      s.fold ||
      (!p.hand &&
        (s.mill.output.length ||
          s.dropped.some((d) => isToy(d.item)) ||
          s.shelf.some(isToy) ||
          s.sleds.some((v) => v.cargo.some(isToy)))))
  if (pinned && !firstGift) {
    const found = destination(pinned, s, p)
    if (found) return found
  }
  if (s.phase === 'siege' && requested) {
    const boss = s.enemies.find((e) => e.kind === 'santa')
    return boss ? mark(boss, 'star', 'Santa') : undefined
  }
  if (s.phase !== 'working') return
  if (s.delivered && !requested) return
  if (isToy(p.hand))
    return p.hand.wrap
      ? { ...places.tree, tip: 'Put the present under the tree.' }
      : { ...places.wrap, tip: 'Take the toy to the wrapping table.' }
  if (s.fold?.owner === p.id && !s.fold.toy.wrap) return
  if (s.fold?.toy.wrap && (!p.hand || p.hand.kind === 'scissors'))
    return { ...places.wrap, tip: 'Take the wrapped parcel.' }
  if (!p.hand) {
    const due = (item: Item) => isToy(item) && match(s, item.kind)
    const where = s.dropped.find((d) => due(d.item))
    if (!where && !s.mill.output.length) {
      if (s.shelf.some(due)) return { ...places.chest, tip: 'Take the gift off the chest shelf.' }
      for (const sled of s.sleds) {
        const toy = sled.cargo.find(due)
        if (isToy(toy))
          return mark(sled, 'sled', 'Loaded sled', 'Get the ' + toy.kind + ' from the sled.')
      }
    }
    const loose = where ?? s.dropped.find((d) => isToy(d.item))
    if (loose && isToy(loose.item))
      return mark(
        loose,
        loose.item.wrap ? 'parcel' : loose.item.kind,
        loose.item.wrap ? 'Parcel' : 'Toy',
        loose.item.wrap ? 'Pick up the parcel.' : 'Pick up the toy.',
      )
    const ready = s.mill.output[0]
    if (ready)
      return mark(
        mill,
        ready.kind,
        'Mill chute',
        s.delivered ? 'Pick up a toy at the chute.' : 'Your first toy is ready! Pick it up.',
      )
    if (s.shelf.some(isToy)) return { ...places.chest, tip: 'Take the gift off the chest shelf.' }
  }
  if (s.mill.output.length && p.hand && canStow(p.hand)) {
    const slot = p.pack.indexOf(null)
    const tip =
      slot >= 0
        ? 'Press ' + (slot + 1) + ' to stow your gear, then take the toy.'
        : 'Free your hands to take the toy.'
    return mark(mill, s.mill.output[0].kind, 'Mill chute', tip)
  }
  if (!requested && (Object.values(s.players).some((q) => isToy(q.hand)) || s.fold)) return
  if (s.mill.running && !p.hand) return
  const kind = nextJob(s, p)
  if (p.hand?.kind === 'bundle' && !kind)
    return { ...places.chest, tip: 'Put your bundle in the shared chest.' }
  if (kind) return supply(s, p, kind)
}
