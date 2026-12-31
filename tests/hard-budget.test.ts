import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignDays } from '../src/game/campaign.ts'
import { reloadMs } from '../src/game/cannon-body.ts'
import { cannonDamage } from '../src/game/cannon-fire.ts'
import { creature } from '../src/game/combat.ts'
import { weaponStats } from '../src/game/damage.ts'
import { buyBlock, priceFor, type Design } from '../src/game/designs.ts'
import { forecast } from '../src/game/forecast.ts'
import { emptyStock, ingredientIds, productIds, type Stock } from '../src/game/items.ts'
import { workTime } from '../src/game/machine.ts'
import { settle, stage } from '../src/game/orders.ts'
import { stockYard } from '../src/game/planner.ts'
import { crafts, meals, recipes, type Cost } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { builtIn, preset, reinforcements } from '../src/game/tuning.ts'
import { newWorld } from '../src/game/world.ts'
import { patches, smallTrees } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

function add(total: Stock, cost: Cost, copies = 1) {
  for (const k of ingredientIds) total[k] += (cost[k] ?? 0) * copies
}

function valley(crew: number) {
  const s = newWorld()
  stockYard(s, crew)
  const supply = emptyStock()
  for (const p of patches) {
    if (p.starter || p.tool === 'saw' || (p.high && (p.high > 1 || crew === 1))) continue
    supply[p.item] += s.patches[p.id]
  }
  return supply
}

// A resource and machine-time bound. No assumed route through the wolves.
// Charge *all* final orders including the jobs this pilot failed to deliver.
for (const days of campaignDays)
  test('Hard Vacation has a funded ledger at every size over ' + days + ' days', () => {
    const rules = builtIn[preset('hard', days)]
    for (let crew = 1; crew <= 10; crew++) {
      const f = forecast(
        { crew, days, difficulty: 'hard', pace: 'fast', timber: 'sticks', strategy: 'advanced' },
        rules,
        73,
      )
      const last = f.shifts.at(-1)!,
        eve = f.shifts.at(-2)!
      assert.equal(eve.outstanding, 0)
      assert.deepEqual(f.windfall, emptyStock())
      assert(f.shifts.every((s) => !s.craftWood && !s.redwoodWood))
      const upgrades = f.shifts.flatMap((s) => s.upgrades)
      for (const k of ['swiftMill', 'bag', 'walk', 'mechanical', 'electronic'] as const)
        assert(upgrades.includes(k))

      const available = valley(crew)
      const paid = { ...f.used }
      add(paid, last.materials, -1)
      // Only the wood and berries actually spent on day one survive expiry.
      for (const k of ['wood', 'berry'] as const)
        available[k] = Math.min(f.supply[k], available[k] + f.shifts[0].materials[k])
      const final = emptyStock()
      for (const k of productIds) add(final, recipes[k].inputs, last.toys[k])
      const cycles = productIds.reduce((sum, k) => sum + recipes[k].duration * last.toys[k], 0)
      assert.equal(last.millMs, cycles * 0.75)
      add(paid, final)
      // A long Hard crew can use the same axe on saplings. Charge four
      // sticks per missing log and count only the trees needed. The
      // starting axe must be affordable before any tree can be touched.
      assert(f.shifts[0].materials.stone >= crafts.axe.stone!)
      if (days === 12) {
        const logs = Math.max(0, paid.wood - available.wood)
        add(paid, crafts.wood, logs)
        paid.wood -= logs
        let trees = 0
        for (const p of smallTrees.values()) {
          if (paid.stick <= available.stick) break
          available.stick += p.capacity
          trees++
        }
        assert(logs <= 8 && trees <= 10)
      }
      assert(final.wisp <= eve.bankedWisps + Number(days === 5))
      available.wisp = f.supply.wisp

      // The queue owner can eat consecutive ice creams (one free snowball
      // each). Reserve 15 seconds outside the mill for pickup and delivery.
      const window = rules.shiftSeconds * 1000 - 15_000
      const cones = Math.max(0, Math.ceil((last.millMs - window) / tune.iceCreamMs))
      assert(cones <= 4 && (!cones || crew >= 2))
      add(paid, meals.iceCream.cost, cones)
      assert(workTime(last.millMs, 0, cones * tune.iceCreamMs) <= window)
      for (const k of ingredientIds) assert(paid[k] <= available[k], crew + ' elves short of ' + k)
    }
  })

const kit: Design[] = [
  'pickaxe',
  'cane',
  'bow',
  'shotgun',
  'grenade',
  'barricade',
  'armor',
  'turret',
  'recorder',
  'fountain',
]
for (const days of campaignDays)
  test('Hard siege equipment can be funded before the last dawn over ' + days + ' days', () => {
    // A separate manufacturing plan. Count only production, bows and the
    // opening award. No credit for extras, advanced gifts or big presents.
    const s = newWorld(0, 'hard', days)
    const materials = emptyStock()
    s.phase = 'working'
    s.deadline = builtIn[preset('hard', days)].shiftSeconds * 1000
    function buy(design: Design) {
      assert.equal(buyBlock(s, design), undefined)
      s.bank -= priceFor(s, design)
      s.owned.push(design)
    }
    for (s.day = 1; s.day < days; s.day++) {
      // One more car with a ribbon on days 2–4 funds the Recorder and
      // Wooden armor unlocks on the way to the fountain and turret.
      const base = days === 12 ? 6 : s.day === 2 ? 14 : 13
      const qty = s.day === 1 ? 8 : base + Number(s.day <= 4)
      const trains = s.day === 1 ? 4 : 0
      s.orders = [{ kind: 'car', day: s.day, qty: qty - trains, done: 0 }]
      if (trains) s.orders.push({ kind: 'train', day: s.day, qty: trains, done: 0 })
      s.parked = []
      s.made = qty
      for (let i = 0; i < qty; i++)
        assert(
          stage(s, {
            id: ++s.serial,
            kind: i < trains ? 'train' : 'car',
            wrap: s.day <= 2 ? 'basic' : 'bag',
            ...(s.day > 1 && { bow: true }),
          }),
        )
      settle(s)
      if (s.day === 1) buy('ribbon')
      if (s.day === 2) {
        buy('bag')
        buy('walk')
      }
      add(materials, recipes.car.inputs, qty - trains)
      add(materials, recipes.train.inputs, trains)
    }
    for (const d of kit) buy(d)
    for (const k of ['axe', 'pickaxe', 'bow', 'fountain'] as const) add(materials, crafts[k])
    for (const k of ['shotgun', 'barricade', 'turret', 'grenade', 'grenade'] as const)
      add(materials, crafts[k], 10)
    add(materials, meals.handJam.cost, 10)
    // Even the smallest starting piles can fund ten kits in total.
    // The shared bow lets a solo elf shoot down the four fountain cones.
    const supply = valley(1)
    supply.cone = valley(2).cone
    supply.wisp = days * 3
    for (const k of ingredientIds) assert(materials[k] <= supply[k], k)
  })

test('ten minutes of Hard combat leave time for movement and support actions', () => {
  const ms = 600_000
  const gun = weaponStats.shotgun
  const cooldown = (Math.ceil((gun.cooldown * tune.hz) / 1000) * 1000) / tune.hz
  for (const days of campaignDays)
    for (let crew = 1; crew <= 10; crew++) {
      const t = new Trial(crew, 301, 'hard', days)
      if (crew === 1) t.ok('a', 'solo')
      t.siege()
      const { s } = t
      const boss = s.enemies.find((e) => e.kind === 'santa')!
      const cannonHits = crew === 1 ? 0 : 4
      const turretHits = Math.ceil(creature.minion.hp / tune.turretDamage)
      assert(cannonHits * reloadMs < ms && turretHits * tune.turretDelay < ms)
      const support =
        cannonHits * cannonDamage(s.difficulty, boss.maxHp) + crew * 2 * weaponStats.grenade.damage
      const toBoss = Math.ceil((boss.hp - s.retreat - support) / gun.damage)
      assert(toBoss > 0)
      const { interval } = reinforcements(builtIn[preset('hard', days)], crew)
      const initial = s.enemies.filter((e) => e.kind === 'minion').length
      const guards = initial + Math.ceil((ms - (t.game.calendar().waveAt - s.now)) / interval)
      // Each turret need only take out one guard. Reserve the last hit
      // on Santa for a player, as automatic damage stops above retreat.
      const shots = toBoss + (guards - crew) * Math.ceil(creature.minion.hp / gun.damage)
      // Include every possible reinforcement, even if the
      // population cap or a grenade would have removed that requirement.
      const utilization = (Math.ceil(shots / crew) * cooldown) / ms
      assert(utilization > 0.5 && utilization < 0.7)
    }
})
