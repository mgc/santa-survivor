import { canRequireExtraWood, consoleDay, duskDuration } from '../game/campaign.ts'
import { presentRing } from '../game/big-present.ts'
import { capacity, hasHighJump } from '../game/player.ts'
import { carried, presentCapacity } from '../game/cannon-body.ts'
import { indoors, porchDoor } from '../game/interior.ts'
import { timberTarget } from '../game/timber.ts'
import { wispAt } from '../game/wisps.ts'
import { keyName } from './keys.ts'
import { dist, type Vec } from '../game/geometry.ts'
import { isToolWeapon } from '../game/damage.ts'
import { squareThreats } from '../game/combat.ts'
import { facingBows } from '../game/interaction.ts'
import { above } from '../game/hauling.ts'
import {
  canStow,
  gearNames,
  hasBow,
  ingredientName,
  ingredients,
  ingredientIds,
  isBenchMaterial,
  isToy,
  products,
  type Item,
  quantity,
  type Ingredient,
  type Product,
  weapons,
} from '../game/items.ts'
import { contributing, emerging, millStock, missing, stationSupplies } from '../game/machine.ts'
import { match, starLit, unmade, wispMissing } from '../game/orders.ts'
import { approach } from '../game/trail-network.ts'
import { departureFor, trailMetres } from '../game/planner.ts'
import type { Elf } from '../game/player.ts'
import { freezing } from '../game/ice.ts'
import { snowCover } from '../game/snowpack.ts'
import { mapCenter, valley } from '../game/terrain.ts'
import { recipeFor } from '../game/tuning.ts'
import { crafts, recipes } from '../game/recipes.ts'
import { tune } from '../game/rules.ts'
import {
  bench,
  bowMat,
  chest,
  snackbar,
  fen,
  holly,
  inSquare,
  mill,
  onYard,
  patches,
  redwoods,
  smallTrees,
  spawn,
  split,
  timber,
  tree,
  wrap,
} from '../game/yard.ts'
import { online, type World } from '../game/world.ts'
import type { Icon } from './icons.ts'
import { duskTime, hostile, huntingTip } from './signs.ts'

export type Guide = Vec & {
  icon: Icon
  label: string
  tip: string
  playerId?: string
  onward?: string
  tool?: 'axe' | 'pickaxe'
  high?: number
  radius?: number
}
const mark = (pos: Vec, icon: Icon, label: string, tip = ''): Guide => ({
  x: pos.x,
  z: pos.z,
  icon,
  label,
  tip,
})
const landmarks = () => ({
  holly: mark(holly, 'berry', 'Holly Hollow'),
  split: mark(split, 'ore', 'Split Crown'),
  timber: mark(timber, 'wood', 'Timber Run'),
  fen: mark(fen, 'wisp', 'Wisp Fen'),
  redwoods: mark(valley.nodes.grove, 'saw', 'Redwoods'),
  ...(valley.nodes.meadow ? { meadow: mark(valley.nodes.meadow, 'flake', 'South Meadow') } : {}),
  cabin: mark(porchDoor, 'bed', 'Cabin', 'Rest in the bed that matches your color.'),
  kitchen: mark(snackbar, 'iceCream', 'Snack bar', 'Make treats at the right end of the workshop.'),
  chest: mark(chest, 'chest', 'Shared chest'),
  bench: mark(bench, 'hammer', 'Workbench'),
  mill: mark(mill, 'mill', 'Magic Mill'),
  wrap: mark(wrap, 'basic', 'Wrapping table'),
  tree: mark(tree, 'tree', 'Courtyard fir'),
})
export let places: ReturnType<typeof landmarks>
export type Destination = keyof typeof places | Ingredient

// Show the general search area on the stock button.
// Refine it to the real branch only inside the sight range of the fruit.
function coneGuide(p: Vec, tree: Guide): Guide {
  if (dist(p, tree) <= 15) return tree
  const x = mapCenter.x + 20 * Math.round((tree.x - mapCenter.x) / 20)
  const z = mapCenter.z + 20 * Math.round((tree.z - mapCenter.z) / 20)
  return mark(
    { x, z },
    'cone',
    'Pinecone search area',
    'Look under the tips of small pine branches. Pick low cones or chop the tree.',
  )
}

const departures = new Map<Destination, Vec & { label: string }>()
export function departure(where: Destination, p: Vec) {
  return inSquare(p) ? departures.get(where) : undefined
}
// Lead to the actual opening first. On a winding route the final
// destination can be directly behind a locked section of fence.
function outbound(where: Destination, p: Vec, target: Guide): Guide {
  const via = departure(where, p)
  return via ? { ...mark(via, target.icon, via.label, target.tip), onward: target.label } : target
}

let fenMetres = 0
onYard(() => {
  places = landmarks()
  fenMetres = trailMetres(fen)
  departures.clear()
  for (const id of ['holly', 'split', 'fen', 'redwoods', 'timber', 'meadow'] as const) {
    const gate = departureFor(id === 'redwoods' ? 'grove' : id)
    if (!gate) continue
    const direction = gate === 'lane' ? 'North' : gate[0].toUpperCase() + gate.slice(1)
    departures.set(id, { ...approach(gate, 1.5), label: direction + ' gate' })
  }
})

// A day-one arrival gets the same help as a founding member of the crew.
export const learning = (s: World) => s.phase === 'working' && s.day === 1

// Allow time to run to the fen before dusk. Wisps from
// earlier days still count even when they haven't reached the chest.
export function fenLead(s: World) {
  const dusk = s.deadline - duskDuration(s.days, s)
  const seconds = Math.ceil((dusk - s.now) / 1000)
  if (s.phase !== 'working' || s.dusk || seconds < 1) return 0
  if (seconds > 28) {
    // Time the signed route from the chest without personal gear. The
    // slowest full-drift runs take 60% longer. Leave five seconds to set out.
    const cover = snowCover(s, dusk)
    const pace = tune.speed * (s.owned.includes('walk') ? 1 + tune.walkGain : 1)
    const travel = (fenMetres / pace) * (1 + 0.6 * cover * cover)
    if (seconds > Math.ceil(travel + 5)) return 0
  }
  // Include tomorrow's guaranteed console in the reminder only. A spare
  // console already in the chute covers it just as a banked wisp would.
  const save = s.days === 12 && s.day >= consoleDay - 1 && s.day < s.days
  const tomorrow = { day: s.day + 1, kind: 'console' as const, qty: 1, done: 0 }
  let need = wispMissing(save ? { ...s, orders: [...s.orders, tomorrow] } : s)
  if (need <= 0) return 0
  function count(item: Item | null) {
    if (item?.kind === 'bundle') for (const k of item.items) if (k === 'wisp') need--
  }
  for (const elf of Object.values(s.players)) count(elf.hand)
  for (const d of s.dropped) count(d.item)
  for (const sled of s.sleds) for (const item of sled.cargo) count(item)
  return need > 0 ? seconds : 0
}

// Every member of a stack should see the same branch, even though only
// the top elf can harvest.
function stackSize(s: World, p: Elf) {
  let count = 1
  for (let q = p; q?.on && count < spawn.length; q = s.players[q.on]) ++count
  for (let q = above(s, p); q && count < spawn.length; q = above(s, q)) ++count
  return count
}
export function soloConeTip(need: number) {
  return need === 2
    ? 'Chop the pine or jump with a crow hat or hotdog.'
    : 'Chop the pine or stack three elves to reach the cone.'
}

function clusterTip(s: World, p: Elf, size: number, need: number, crew: number, item: Ingredient) {
  const cones = item === 'cone'
  const what = ingredients[item].plural
  if (p.hand?.kind === 'bow')
    return 'Aim at the ' + what + ' and release. Pick up each fallen piece with E.'
  if (p.hand?.kind === 'shotgun')
    return 'Shoot the ' + what + ' at close range. Pick them up with E.'
  const jumping = cones && size === 1 && need === 2 && hasHighJump(p, s)
  if (!cones && crew < need) return 'Shoot down icicles or press I to invite a friend for a lift.'
  if (!jumping && crew < need) return soloConeTip(need)
  if (size > need)
    return 'Q to climb down · This ' + (cones ? 'cone' : 'cluster') + ' takes ' + need + ' elves.'
  if (p.hand && p.hand.kind !== 'bundle' && !canStow(p.hand))
    return 'Free your hands before gathering ' + what + '.'
  if (p.hand?.kind === 'bundle' && p.hand.items.length >= capacity(p, s))
    return 'Unload at the chest or a sled before picking more.'
  if (jumping) return 'Jump with Space and press E at the top to pick pinecones.'
  if (size < need) {
    if (need > 2) return 'Stack ' + need + ' elves with Q. The top elf picks with E.'
    if (p.hand) return 'Ask an empty-handed friend to lift you with Q.'
    return 'Lift a friend with Q. The rider picks ' + what + ' with E.'
  }
  return above(s, p)
    ? 'Move alongside the ' + (cones ? 'branch' : 'cluster') + '. The top elf picks with E.'
    : 'Press E to pick ' + what + '.'
}
export function destination(
  where: Destination,
  s: World,
  p: Elf,
  preferTool = false,
): Guide | undefined {
  if (indoors(p)) p = { ...p, ...porchDoor }
  if (where === 'cabin' && s.phase === 'siege')
    return { ...places.cabin, tip: 'The cabin is closed during the siege.' }
  if (where === 'cabin' && s.phase === 'clearing')
    return { ...places.cabin, tip: 'The shift has ended.' }
  if (where === 'cabin' && s.day === s.days)
    return { ...places.cabin, tip: 'The bed is off limits on Christmas Eve.' }
  if (where === 'redwoods') {
    // Follow the wood to its landing, then point to the next stocked tree.
    let nearest: Guide | undefined
    for (const tree of redwoods) {
      if (!s.patches[tree.id]) continue
      const fall = s.timber[tree.id]?.fall
      const at = timberTarget(s, tree, p) ?? fall?.rest
      if (!at || (nearest && dist(p, nearest) <= dist(p, at))) continue
      const tip = !fall
        ? 'Bring a two-handled saw and a friend.'
        : fall.settled
          ? 'Use an axe or the two-handled saw.'
          : 'Stand clear until the log settles.'
      nearest = mark(
        at,
        fall?.settled ? 'axe' : 'saw',
        fall ? 'Redwood log' : 'Redwood',
        tip + ' ' + s.patches[tree.id] + ' wood left.',
      )
    }
    return nearest
  }
  if (
    where === 'bench' &&
    s.day === 2 &&
    p.hand?.kind !== 'axe' &&
    !p.pack.some((t) => t?.kind === 'axe')
  )
    return { ...places.bench, tip: 'Craft an axe at the Workbench with 2 sticks and 1 stone.' }
  if (where === 'meadow') return places.meadow
  if (Object.hasOwn(places, where)) return places[where as keyof typeof places]
  const k = where as Ingredient
  const title = ingredients[k].singular
  const label = ingredientName(k)
  const hanging = k === 'cone' || k === 'ice'
  const size = hanging ? stackSize(s, p) : 1
  const crew = hanging ? online(s).length : 0
  const chop = k === 'cone' && p.hand?.kind === 'axe'
  const shoot = p.hand?.kind === 'bow' || p.hand?.kind === 'shotgun'
  let best = Infinity,
    result: Guide | undefined
  for (const source of patches) {
    if (source.item !== k || !s.patches[source.id]) continue
    const site = k === 'wisp' ? wispAt(s, source) : timberTarget(s, source, p)
    if (!site || site.tool === 'saw') continue
    if (chop && site.high && site.trunk) {
      const distance = dist(p, site.trunk)
      if (distance < best) {
        best = distance
        result = mark(
          site.trunk,
          'cone',
          'Pinecone',
          'Chop the trunk to drop the pinecone. Pick it up with E.',
        )
      }
      continue
    }
    const inconvenient = preferTool ? !site.tool : site.tool && site.tool !== p.hand?.kind
    const n = (site.high ?? 0) + 1
    // A pair can meet at a nearby cone, even if there is a low cone
    // farther away. An existing stack should keep its current height.
    const liftCost = k === 'cone' && size === 1 ? 8 : 200
    const heightPenalty =
      hanging && !shoot ? (n > crew ? 2000 : 0) + liftCost * Math.abs(size - n) : 0
    const score = dist(p, site) + (inconvenient ? 60 : 0) + heightPenalty
    if (score < best) {
      const need = site.high
        ? clusterTip(s, p, size, n, crew, k)
        : k === 'cone'
          ? 'Press E to pick the low pinecone.'
          : site.tool && site.tool !== p.hand?.kind
            ? 'Bring a' + (site.tool === 'axe' ? 'n ' : ' ') + site.tool
            : ''
      result = {
        ...mark(
          site,
          k,
          site.high && shoot
            ? (k === 'ice' ? 'Icicles' : 'Pinecone') + ' · Shoot down'
            : k === 'cone' && site.high === 1 && size === 1 && hasHighJump(p, s)
              ? 'Pinecone · High jump'
              : site.high
                ? label + ' · ' + n + ' elves'
                : label,
          need,
        ),
        tool: site.tool,
        high: site.high,
      }
      best = score
    }
  }
  if (result && k === 'cone') result = coneGuide(p, result)
  for (const drop of s.dropped) {
    if (drop.item.kind !== 'bundle' || !drop.item.items.includes(k)) continue
    const fits =
      !p.hand ||
      canStow(p.hand) ||
      (p.hand.kind === 'bundle' && p.hand.items.length + drop.item.items.length <= capacity(p, s))
    if (!fits && result) continue
    const distance = dist(drop, p)
    if (distance >= best) continue
    best = distance
    result = mark(
      drop,
      k,
      drop.source ? (k === 'wood' ? 'Log' : label) : label + ' bundle',
      !fits
        ? 'Free your hands to take the bundle.'
        : drop.source
          ? 'Pick up the loose ' + (k === 'wood' ? 'log' : title) + ' with E.'
          : 'Pick up the dropped supplies.',
    )
  }
  // Long Hard orders can outlast the hand piles and ordinary timber.
  // Follow a physical saw or the four-stick recipe when that happens.
  if (!result && canRequireExtraWood(s)) {
    if (k === 'wood') {
      const sticks =
        p.hand?.kind === 'bundle' ? p.hand.items.filter((i) => i === 'stick').length : 0
      if (s.stock.stick + sticks >= crafts.wood.stick!)
        return { ...places.bench, tip: 'Craft 1 wood from 4 sticks at the Workbench.' }
      const saw = Object.values(s.saws)[0]
      if (saw && online(s).length >= 2 && redwoods.some((q) => s.patches[q.id])) {
        if (saw.liftedAt !== null) return destination('redwoods', s, p)
        return mark(
          saw.motion,
          'saw',
          gearNames.saw,
          'Lift together and follow the signs to the Redwoods.',
        )
      }
      const source = destination('stick', s, p)
      if (source)
        return {
          ...source,
          tip: source.tool ? source.tip : 'Gather 4 sticks to make wood at the Workbench.',
        }
    }
    if (k === 'stick') {
      let closest: Vec | undefined
      for (const source of smallTrees.values()) {
        if (s.patches[source.id] === 0) continue
        const tree = timberTarget(s, source, p)
        if (tree && (!closest || dist(p, tree) < dist(p, closest))) closest = tree
      }
      if (closest)
        return {
          ...mark(
            closest,
            'stick',
            'Small tree',
            'Chop a small tree for sticks. Four make 1 wood.',
          ),
          tool: 'axe',
        }
    }
  }
  if (k === 'wisp' && !result)
    return {
      ...places.fen,
      tip: s.dusk
        ? 'No wisps left at the fen.'
        : 'Wisps appear at dusk · ' + duskTime(s) + ' left.',
    }
  return result
}

// If an electronic toy only lacks wisps, use daylight for work the mill
// can start before dusk. Keep looking for any missing ore or sticks first.
function nextJob(s: World, p: Elf) {
  const needed = unmade(s)
  const pending = s.orders.filter(
    (o) => needed[o.kind] && o.done < o.qty && s.owned.includes(recipes[o.kind].requires),
  )
  // With no queue to follow, introduce trains before asking for a run
  // of identical cars. Count the output and the job already in the mill.
  if (s.day === 1 && !s.mill.queue.length && needed.car && needed.train) {
    const cars = pending.find((o) => o.kind === 'car')
    const trains = pending.find((o) => o.kind === 'train')
    if (cars && trains && cars.qty - needed.car > trains.qty - needed.train) return 'train'
  }
  const first =
    s.mill.queue[0]?.kind ?? pending.find((o) => o.day === s.day)?.kind ?? pending[0]?.kind
  if (!first || s.dusk || !recipeFor(s, first).inputs.wisp) return first
  const stock = millStock(s)
  const need = missing(stock, recipeFor(s, first).inputs)
  if (!need.wisp || ingredientIds.some((k) => k !== 'wisp' && need[k])) return first
  if (p.hand?.kind === 'bundle' && p.hand.items.includes('wisp')) return first
  if (s.dropped.some(({ item }) => item.kind === 'bundle' && item.items.includes('wisp')))
    return first
  const daylight = (k: Product) => (recipeFor(s, k).inputs.wisp ?? 0) <= stock.wisp
  const other = pending.filter((o) => daylight(o.kind))
  return (
    s.mill.queue.find((j) => needed[j.kind] && daylight(j.kind))?.kind ??
    other.find((o) => o.day === s.day)?.kind ??
    other[0]?.kind ??
    first
  )
}

function supply(s: World, p: Elf, kind: Product | 'axe' | 'pickaxe'): Guide {
  const tool = kind === 'axe' || kind === 'pickaxe'
  const goal = kind === 'axe' ? 'an axe' : 'a ' + (tool ? kind : products[kind].short.toLowerCase())
  const { stock, carriers } = stationSupplies(s, tool ? 'bench' : 'mill')
  const need = missing(stock, tool ? crafts[kind] : recipeFor(s, kind).inputs)
  const lacking = ingredientIds.find((k) => need[k])
  // A bundle within reach is already included in this station's stock.
  if (carriers.some((carrier) => carrier.id === p.id)) {
    if (lacking)
      return { ...places.chest, tip: 'Save your bundle in the chest before gathering more.' }
    if (tool) return { ...places.bench, tip: 'Craft ' + goal + ' here with your bundle.' }
    if (s.mill.running && s.mill.queue.some((j) => j.kind === kind))
      return { ...places.mill, tip: 'Stay here to supply the next toy, or unload at the chest.' }
    return { ...places.mill, tip: 'Queue ' + goal + ' here. The mill can use your bundle.' }
  }
  // Finishing the starter pile shouldn't send an elf carrying the
  // first car's wood straight past the chest to make an axe.
  const openingCut = s.day === 1 && !s.patches.wood
  if (
    openingCut &&
    lacking === 'wood' &&
    p.hand?.kind === 'bundle' &&
    p.hand.items.includes('wood')
  )
    return { ...places.chest, tip: 'Put your bundle in the shared chest.' }
  const timberRun =
    lacking === 'wood' &&
    s.owned.includes('axe') &&
    (openingCut || s.day === 2 || p.hand?.kind === 'axe')
  const first = lacking ? destination(lacking, s, p, timberRun) : undefined
  // The woodpile does not replenish. Teach the physical tool step too:
  // find an existing tool, or gather what it takes to craft one.
  if (!tool && first?.tool && p.hand?.kind !== first.tool && s.owned.includes(first.tool)) {
    const k = first.tool,
      slot = p.pack.findIndex((t) => t?.kind === k)
    const loose = s.dropped.find((d) => d.item.kind === k)
    if (!p.hand || canStow(p.hand)) {
      if (slot >= 0)
        return { ...first, tip: 'Press ' + keyName(String(slot + 1)) + ' to equip the ' + k + '.' }
      if (loose) return mark(loose, k, 'Dropped ' + k, 'Pick up the ' + k + '.')
      if (s.shelf.some((t) => t.kind === k))
        return { ...places.chest, tip: 'Open the chest with Tab to take the ' + k + '.' }
    }
    if (slot < 0 && !loose && !s.shelf.some((t) => t.kind === k)) return supply(s, p, k)
  }
  if (p.hand?.kind === 'bundle') {
    const bag = p.hand.items
    const left = ingredientIds.find((k) => (need[k] ?? 0) > bag.filter((t) => t === k).length)
    if (tool && !left) return { ...places.bench, tip: 'Bring your bundle to craft ' + goal + '.' }
    if (left && bag.length < capacity(p, s)) {
      const point = destination(left, s, p)
      if (point?.high || (point?.tip && !point.tool)) return point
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
        first.icon === 'stick'
          ? first.tip
          : first.tool === 'axe'
            ? first.z < -14 && p.z > -10 && Math.abs(p.x) < 22
              ? 'Chop wood · Follow the marker to a tall tree.'
              : 'Chop wood with a click. Pick up each log with E.'
            : 'Mine ore with a click. Pick up each piece with E.',
    }
  if (canStow(p.hand) && (!first || first.tool) && (tool || !p.pack.includes(null))) {
    const slot = p.pack.indexOf(null)
    if (slot < 0 && s.shelf.length < tune.shelf)
      return { ...places.chest, tip: 'Your belt is full · Store your gear at the chest.' }
    const tip =
      slot >= 0
        ? 'Press ' + keyName(String(slot + 1)) + ' to stow your gear.'
        : 'Press X to put down your gear.'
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

// When the last required toy is in someone's hands, give the rest of
// the crew work they can do now. Supplies in the chest survive the night.
function prepare(s: World, p: Elf): Guide {
  const timeForCar = s.deadline - s.now > recipeFor(s, 'car').duration + tune.fold + 4000
  const extras = timeForCar && starLit(s) && !s.mill.running
  if (
    extras &&
    (p.hand?.kind !== 'bundle' || contributing(s, p)) &&
    !missing(millStock(s), recipeFor(s, 'car').inputs).wood
  )
    return { ...places.mill, tip: 'Queue an extra car. Deliver it for +1.' }
  if (p.hand?.kind === 'bundle')
    return { ...places.chest, tip: 'Save your supplies in the chest for tomorrow.' }
  const wood = destination('wood', s, p, p.hand?.kind === 'axe')
  if (wood && (!wood.tool || p.hand?.kind === 'axe'))
    return {
      ...wood,
      tip: wood.tool
        ? 'Chop wood for tomorrow.'
        : timeForCar
          ? 'Gather wood for another present.'
          : 'Gather wood for tomorrow.',
    }
  if (wood && extras) return supply(s, p, 'car')
  const berries = destination('berry', s, p)
  if (berries) return { ...berries, tip: 'Gather berries for tomorrow’s trains.' }
  return { ...places.chest, tip: 'Check your supplies for tomorrow.' }
}

// The tool points to an intact, usable source, never a starter pile or
// a piece already lying in the snow. Re-evaluate as the crew harvests.
function toolDestination(s: World, p: Elf): Guide | undefined {
  const tool = p.hand?.kind
  if (tool !== 'axe' && tool !== 'pickaxe') return
  const item = tool === 'axe' ? 'wood' : 'ore'
  // The axe normally points to timber. Stay with a nearby stick tree
  // once the crew has opened a notch, right through the final log cut.
  if (tool === 'axe') {
    for (const id in s.timber) {
      const source = smallTrees.get(id)
      if (!source) continue
      const { fall } = s.timber[id]
      const at = timberTarget(s, source, p, undefined, 3) ?? fall?.rest
      if (!at || dist(p, at) > 3) continue
      const tip = !fall
        ? 'Click to fell the tree.'
        : fall.settled
          ? 'Chop the fallen log. Pick up sticks with E.'
          : ''
      return { ...mark(at, 'stick', 'Sticks', tip), tool }
    }
  }
  let best = Infinity
  let result: Guide | undefined
  for (const source of patches) {
    const fall = s.timber[source.id]?.fall
    if (source.tool === 'axe' && tool === 'axe' && fall && !fall.settled && dist(source, p) < 4)
      return { ...mark(fall.rest, 'wood', 'Wood'), tool }
    const site = timberTarget(s, source, p)
    if (!site || site.item !== item || site.tool !== tool || !s.patches[site.id]) continue
    const distance = dist(p, site)
    if (distance >= best) continue
    best = distance
    result = {
      ...mark(
        site,
        item,
        tool === 'axe' ? 'Wood' : 'Ore',
        tool === 'axe'
          ? s.timber[site.id]?.fall
            ? 'Chop the fallen log. Pick up the wood with E.'
            : s.timber[site.id]
              ? 'Click to fell the tree.'
              : 'Chop wood at a tall tree. Smaller trees give sticks.'
          : 'Hold ' + keyName('C') + ' to mine ore. Pick up each piece with E.',
      ),
      tool,
    }
  }
  if (!result && tool === 'axe' && canRequireExtraWood(s)) return destination('wood', s, p)
  return result
}

// The guide follows object ownership. Teammates see no stale marker
// on an empty chute, even during an exchange, a slap or a dropped parcel.
export function guidance(
  s: World,
  p: Elf,
  others: Elf[],
  pinned?: Destination,
  requested = false,
  dismissed = false,
  trackTool = false,
): Guide | undefined {
  if (!p.hp) {
    if (freezing(s, p.id)) return
    const helper = others
      .filter((q) => q.connected && q.hp)
      .sort((a, b) => dist(a, p) - dist(b, p))[0]
    if (helper && dist(helper, p) > tune.reach.elf)
      return { ...mark(helper, 'heart', 'Crawl to ' + helper.name), playerId: helper.id }
    return
  }
  const fallen = others
    .filter((q) => q.connected && !q.hp)
    .sort((a, b) => dist(a, p) - dist(b, p))[0]
  if (fallen) {
    const label = freezing(s, fallen.id)
      ? fallen.name +
        ' is freezing at ' +
        (s.iceHoles.fen?.victim === fallen.id ? 'Wisp Fen' : 'River crossing')
      : 'Revive ' + fallen.name
    return { ...mark(fallen, 'heart', label), playerId: fallen.id }
  }
  if (s.phase === 'clearing' && !pinned) {
    if (!requested) return
    const nearest = squareThreats(s).sort((a, b) => dist(p, a) - dist(p, b))[0]
    // At melee distance leave the crosshair and attack telegraphs clear.
    if (nearest && dist(p, nearest) > 5) return mark(nearest, 'threat', hostile[nearest.kind])
    return
  }
  // Leave room for the attack and block prompts when a harvesting tool
  // doubles as a weapon. The resource guide returns after the fight.
  const fighting =
    (isToolWeapon(p.hand?.kind) || weapons.some((k) => p.hand?.kind === k)) &&
    s.enemies.some((e) => e.hp && dist(p, e) < 5)
  if (trackTool && !fighting) {
    const site = toolDestination(s, p)
    if (site) return site
  }
  if (dismissed || p.hand?.kind === 'barrel') return
  const load = carried(s, p.id)
  if (load && 'toys' in load && load.toys.length === presentCapacity && load.liftedAt !== null)
    return {
      ...places.tree,
      radius: presentRing,
      tip: 'Carry the big present under the tree for 3× points.',
    }
  if (load && !pinned) return
  const available = !p.hand || canStow(p.hand)
  const ready = s.mill.output.at(0)
  const arriving = !ready && emerging(s)
  if (pinned) {
    // A first-day gift can interrupt a resource pin. Once the order is
    // filled, only carrying a toy takes precedence over a chosen route.
    const waiting =
      available &&
      !starLit(s) &&
      (ready ||
        arriving ||
        s.fold ||
        s.tying ||
        s.dropped.some((d) => isToy(d.item)) ||
        s.shelf.some(isToy) ||
        s.sleds.some((v) => v.cargo.some(isToy)))
    if (!learning(s) || (!isToy(p.hand) && !waiting)) {
      const found = destination(pinned, s, p)
      if (found) return outbound(pinned, p, found)
    }
  }
  if (s.phase === 'siege' && requested) {
    const boss = s.enemies.find((e) => e.kind === 'santa')
    return boss ? mark(boss, 'star', 'Santa') : undefined
  }
  if (s.phase !== 'working') return
  if (!learning(s) && !requested) return
  // Do not ask an armed elf to stow their axe while a wolf is biting.
  if (fighting) return
  if (p.hand && isBenchMaterial(p.hand.kind)) {
    const { ready, tip } = huntingTip(s, p.hand.kind)
    return { ...(ready ? places.bench : places.chest), tip }
  }
  if (isToy(p.hand) && p.hand.wrap)
    return {
      ...places.tree,
      tip:
        s.owned.includes('ribbon') && !hasBow(p.hand) && !s.tying
          ? 'Deliver now or add a bow on the right for +1.'
          : 'Put the present under the tree.',
    }
  if (!p.hand || isToy(p.hand)) {
    const box = Object.values(s.presents)
      .filter((b) => !b.unmarked)
      .filter((b) =>
        p.hand
          ? b.toys.length < presentCapacity && !Object.keys(b.grips).length
          : b.toys.length === presentCapacity && b.liftedAt === null,
      )
      .sort((a, b) => dist(a.motion, p) - dist(b.motion, p))[0]
    if (box)
      return mark(
        box.motion,
        'bigPresent',
        'Big Present · ' + box.toys.length + '/' + presentCapacity,
        p.hand
          ? 'Pack the toy in the big present with E.'
          : 'Lift together with E on opposite sides.',
      )
  }
  if (isToy(p.hand)) return { ...places.wrap, tip: 'Take the toy to the wrapping table.' }
  if (available && s.tying && hasBow(s.tying.toy) && (!s.fold?.toy.wrap || facingBows(p, s)))
    return mark(bowMat, 'ribbon', 'Bow station', 'Take the parcel with the bow.')
  if (s.fold?.toy.wrap && available) return { ...places.wrap, tip: 'Take the wrapped parcel.' }
  if (s.tying?.owner === p.id && !hasBow(s.tying.toy)) return
  if (s.fold?.owner === p.id && !s.fold.toy.wrap) return
  if (p.hand?.kind === 'bundle' && (ready || arriving))
    return { ...places.chest, tip: 'Unload your bundle to collect a toy at the chute.' }
  if (available) {
    const due = (item: Item) => isToy(item) && match(s, item.kind)
    const where = s.dropped.find((d) => due(d.item))
    if (!where && !ready && !arriving) {
      const slot = p.pack.findIndex((item) => item && due(item))
      if (slot >= 0)
        return {
          ...places.wrap,
          tip: `Press ${keyName(String(slot + 1))} to equip the ${products.walkieTalkie.name} for wrapping.`,
        }
      if (s.shelf.some(due))
        return { ...places.chest, tip: 'Open the chest with Tab to take the gift.' }
      for (const sled of s.sleds) {
        const toy = sled.cargo.find(due)
        if (isToy(toy))
          return mark(
            sled,
            'sled',
            'Loaded sled',
            p.hand
              ? 'Stow your gear to take cargo.'
              : 'Get the ' + products[toy.kind].short.toLowerCase() + ' from the sled.',
          )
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
    if (ready)
      return mark(
        mill,
        ready.kind,
        'Mill chute',
        s.delivered ? 'Pick up a toy at the chute.' : 'Your first toy is ready! Pick it up.',
      )
    if (arriving)
      return mark(mill, arriving.kind, 'Mill chute', 'A toy is coming out. Press E at the chute.')
    if (s.shelf.some(isToy))
      return { ...places.chest, tip: 'Open the chest with Tab to take the gift.' }
    if (fenLead(s)) return outbound('fen', p, places.fen)
  }
  if (s.mill.running && available && (!learning(s) || dist(p, mill) < 4)) return
  const kind = nextJob(s, p)
  if (kind) return supply(s, p, kind)
  if (learning(s)) return prepare(s, p)
  if (p.hand?.kind === 'bundle')
    return { ...places.chest, tip: 'Put your bundle in the shared chest.' }
}
