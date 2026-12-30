import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays, requiredToys } from '../src/game/campaign.ts'
import { breech, offset, reloadMs } from '../src/game/cannon-body.ts'
import { cannonDamage } from '../src/game/cannon-fire.ts'
import { creature } from '../src/game/combat.ts'
import { blast, weaponStats } from '../src/game/damage.ts'
import { buyBlock, designs, priceFor, type Design } from '../src/game/designs.ts'
import { difficulties } from '../src/game/difficulty.ts'
import { forecast, type Scenario } from '../src/game/forecast.ts'
import { emptyStock, productIds, products } from '../src/game/items.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { builtIn, preset, reinforcements, santaStats, type Rules } from '../src/game/tuning.ts'
import { newWorld, type World } from '../src/game/world.ts'
import { patches, smallTrees } from '../src/game/yard.ts'
import { armed } from './armed.ts'
import { Trial } from './simulation.ts'

// A shared example roll stream, not a peek at any room's future orders.
const seed = 73
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const crews = process.argv.includes('--all')
  ? Array.from({ length: 10 }, (_, i) => i + 1)
  : [1, 2, 5]
const routes = ['Workshop', 'Explore', 'Siege'] as const
const explore: Design[] = [
  'walk',
  'shoes',
  'pickaxe',
  'mechanical',
  'electronic',
  'swiftMill',
  'bag',
]

// Save for the next design in order. On shorter runs a solo fighter can
// keep orders wooden. A pair on Hard can get a turret by delaying healing.
function gear({ crew, days, difficulty }: Scenario) {
  const list: Design[] = ['walk', 'pickaxe']
  if (crew > 1 || days === 12) list.push('mechanical', 'electronic')
  list.push('cane', 'bow', 'grenade', 'barricade')
  if (days === 5 && crew === 2 && difficulty === 'hard')
    return list.concat('turret', 'bag', 'fountain')
  list.push('fountain')
  if (crew === 1) {
    if (days === 12 && difficulty === 'hard') list.push('shotgun')
    return list.concat('shoes', 'bag')
  }
  if (days === 5 && crew === 2 && difficulty === 'easy') return list.concat('bag', 'turret')
  // After eleven days of electronics these crews have ore for grenades
  // and a shared turret. Use full draws instead of a shotgun per player.
  if (days === 12 && crew >= 6 && difficulty !== 'easy')
    return list.concat('turret', 'bag', 'shoes', 'swiftMill')
  return list.concat('turret', 'shotgun', 'bag', 'shoes', 'swiftMill')
}

const trials: ReturnType<typeof armed>[] = []
type Purchase = { name: string; price: number }
const prices = (items: Purchase[]) => items.map((p) => p.name + ' (' + p.price + ')').join(' + ')

// Quote two possible uses of the same pre-vote bank, separately from
// the route actually simulated. The last shift's score can't fund either.
function lastVote(ledger: World) {
  function quote(priority: Design[]) {
    const s = { ...ledger, owned: [...ledger.owned] }
    const items: Purchase[] = []
    for (const k of priority) {
      if (buyBlock(s, k)) continue
      // A lone player only needs this prerequisite for a soldering iron.
      if (
        k === 'saw' &&
        s.dayCrew === 1 &&
        (!s.owned.includes('electronic') || s.bank < priceFor(s, 'saw') + priceFor(s, 'iron'))
      )
        continue
      const price = priceFor(s, k)
      s.bank -= price
      s.owned.push(k)
      items.push({ name: designs[k].name, price })
    }
    assert(s.bank >= 0)
    return { items, cost: ledger.bank - s.bank }
  }
  const workshop = quote([
    'swiftMill',
    'bag',
    'mechanical',
    'electronic',
    'screwdriver',
    'saw',
    'iron',
    'bigChute',
  ])
  const siege = quote([
    'cane',
    'bow',
    'barricade',
    'fountain',
    'grenade',
    'turret',
    'shotgun',
    'trap',
    'barrel',
  ])
  return { bank: ledger.bank, workshop, siege }
}

function plan(scenario: Scenario, rules: Rules, name: (typeof routes)[number]) {
  const { difficulty, crew, days } = scenario
  const priority = name === 'Siege' ? gear(scenario) : name === 'Explore' ? explore : undefined
  const run = forecast(scenario, rules, seed, false, priority)
  assert.deepEqual(run.windfall, emptyStock())
  const ledger = newWorld(0, difficulty, days)
  ledger.dayCrew = crew
  let debt = 0
  let vote: ReturnType<typeof lastVote> | undefined
  const shifts = run.shifts.map((d) => {
    const fresh = productIds.map((k) => d.toys[k])
    const carry = productIds.map((k) => d.carry[k])
    const due = fresh.map((n, i) => n + carry[i])
    assert.equal(sum(carry), debt)
    assert.equal(sum(fresh), d.requested)
    assert.equal(sum(due), d.delivered + d.outstanding)
    debt = d.outstanding
    for (const k of productIds) if (d.toys[k]) assert(ledger.owned.includes(recipes[k].requires))
    for (const k of requiredToys(d.day, days)) assert(d.toys[k] + d.carry[k] > 0)
    ledger.bank += d.earned
    if (d.day === days - 1) vote = lastVote(ledger)
    const purchases = d.upgrades.map((k) => {
      assert(d.day < days)
      assert.equal(buyBlock(ledger, k), undefined)
      const price = priceFor(ledger, k)
      ledger.bank -= price
      ledger.owned.push(k)
      return { name: designs[k].name, price }
    })
    assert.equal(ledger.bank, d.bank)
    assert(d.bank >= 0)
    return {
      day: d.day,
      fresh,
      carry,
      due,
      delivered: d.delivered,
      owed: debt,
      earned: d.earned,
      shod: d.footwear,
      purchases,
      bank: d.bank,
    }
  })
  const last = run.shifts.at(-1)!
  if (name === 'Siege') {
    // At the last dawn a fighting crew can divert the remaining materials
    // to gear. A solo bow can knock down pinecones. Charge an extra
    // pickaxe if the crew has only made wooden toys so far.
    const mine = run.shifts.slice(0, -1).some((d) => d.materials.ore > 0)
    const grenades = difficulty === 'medium' && crew === 1 ? 6 : 2 * crew
    const kit = [
      ['bow', crew],
      ['grenade', grenades],
      ['barricade', crew],
      ['pickaxe', Number(!mine)],
      ['shotgun', ledger.owned.includes('shotgun') ? crew : 0],
      ['turret', Number(ledger.owned.includes('turret'))],
      ['fountain', Number(ledger.owned.includes('fountain'))],
    ] as const
    for (const [id, qty] of kit) if (qty) assert(ledger.owned.includes(id))
    for (const k of ['wood', 'stick', 'ice', 'ore', 'stone', 'cone'] as const) {
      const before = run.used[k] - last.materials[k]
      let available = run.supply[k]
      if (k === 'wood') available -= crew === 1 ? 2 : 4 // exclude starter logs
      if (k === 'stick') available += sum([...smallTrees.values()].map((p) => p.capacity))
      if (k === 'cone' && crew === 1)
        available = sum(patches.filter((p) => p.item === 'cone').map((p) => p.capacity))
      const cost = sum(kit.map(([id, qty]) => (crafts[id][k] ?? 0) * qty))
      assert(before + cost <= available, preset(difficulty, days) + ' ' + crew + ' lacks ' + k)
    }
    trials.push(
      armed(crew, days, {
        difficulty,
        upgrades: run.shifts.flatMap((d) => d.upgrades),
        footwear: last.footwear,
      }),
    )
  } else {
    for (const k of ['electronic', 'swiftMill', 'walk'] as const)
      assert(ledger.owned.includes(k), k)
    if (name === 'Explore') {
      const night = run.shifts.findIndex((d) => d.upgrades.includes('shoes'))
      assert(night >= 0)
      assert.equal(shifts[night].shod, 0)
      assert.equal(shifts[night + 1].shod, crew)
    }
  }
  assert(vote)
  return { name, shifts, vote }
}

// Count direct hits on Santa alone. A fully drawn arrow uses the shotgun
// damage against Santa. A guard can also be killed with one such arrow.
function combat({ difficulty, crew, days }: Scenario, rules: Rules) {
  const t = new Trial(crew, 301, difficulty, days)
  if (crew === 1) t.ok('a', 'solo')
  t.siege()
  const boss = t.s.enemies.find((e) => e.kind === 'santa')!
  const { maxHp, retreat } = santaStats(rules, crew)
  assert.equal(boss.hp, maxHp)
  assert.equal(t.s.retreat, retreat)
  const damage = maxHp - retreat
  const cannon = cannonDamage(difficulty, maxHp)
  const shot = weaponStats.shotgun.damage
  const grenade = weaponStats.grenade.damage
  const hits = (amount: number) => Math.ceil(damage / amount)
  const best = Math.max(shot, cannon, grenade)
  const minimum = hits(best)
  const weapon = cannon >= grenade ? 'cannon' : 'grenade'
  const cannonHits = hits(cannon)
  const minutes = ((cannonHits - 1) * reloadMs) / 60_000
  const shots = hits(shot)
  // Illustrative split for a 10-minute attempt. A solo elf stays mobile.
  const cannonUsed = crew === 1 ? 0 : Math.min(4, cannonHits)
  const grenadesUsed = Math.min(2 * crew, Math.ceil((damage - cannonUsed * cannon) / grenade))
  const left = Math.max(0, damage - cannonUsed * cannon - grenadesUsed * grenade)
  const shotsUsed = Math.ceil(left / shot)
  const initial = t.s.enemies.filter((e) => e.kind === 'minion').length
  const { interval } = reinforcements(rules, crew)
  const first = t.game.calendar().waveAt - t.s.now
  const guards = initial + Math.ceil((600_000 - first) / interval)
  assert(creature.minion.hp <= Math.min(weaponStats.bow.damage, shot))
  // Isolate the damage bound. Re-stage each clean impact at the Fen,
  // skip the reload wait and check that only the last hit ends the siege.
  const gun = t.s.cannon!
  for (let i = 1; i <= minimum; i++) {
    assert.equal(t.s.phase, 'siege')
    Object.assign(t.a, breech(gun.parked))
    Object.assign(boss, offset(gun.motion, 0, 6))
    if (weapon === 'grenade') blast(t.s, { x: boss.x, z: boss.z }, grenade)
    else t.ok('a', 'e', {}, gun.parked.yaw, Math.max(0, gun.readyAt - t.s.now))
    t.step(7)
    assert.equal(boss.hp, Math.max(retreat, maxHp - i * best))
  }
  assert.equal(t.s.phase, 'freedom')
  return {
    maxHp,
    retreat,
    damage,
    minimum,
    weapon,
    cannon,
    cannonHits,
    minutes,
    grenade,
    shots,
    shot,
    cannonUsed,
    grenadesUsed,
    shotsUsed,
    initial,
    guards,
  }
}

const cases = []
const names = productIds.map((k) => products[k].short)
const rows = [
  [
    'Difficulty',
    'Players',
    'Days',
    'Route',
    'Day',
    ...names.map((k) => 'New ' + k),
    ...names.map((k) => 'Carried ' + k),
    ...names.map((k) => 'Due ' + k),
    'Total due',
    'Delivered',
    'Still owed',
    'Earned points',
    'Night unlocks (cost)',
    'Bank after vote (final day has no vote)',
    'Snowshoe pairs worn',
    'Santa HP',
    'Retreat at',
    'Damage needed',
    'Minimum direct hits',
    'Best weapon',
    'Cannon hits',
    'Minutes between first and last cannon shots',
    'Full arrows or close blasts',
    'Example cannon hits',
    'Example grenades',
    'Example arrows or blasts',
    'Starting guards',
    '10 min guard upper bound',
    'Last vote bank before purchases',
    'Workshop option (unlock prices only)',
    'Siege option (unlock prices only)',
  ],
]
for (const difficulty of difficulties)
  for (const crew of crews)
    for (const days of campaignDays) {
      const scenario: Scenario = {
        difficulty,
        crew,
        days,
        strategy: 'advanced',
        timber: 'sticks',
        pace: 'steady',
      }
      const rules = builtIn[preset(difficulty, days)]
      const fight = combat(scenario, rules)
      const plans = routes.map((name) => plan(scenario, rules, name))
      cases.push({ difficulty, crew, days, fight, plans })
      for (const { name, shifts, vote } of plans)
        for (const d of shifts)
          rows.push(
            [
              difficulty,
              crew,
              days,
              name,
              d.day,
              ...d.fresh,
              ...d.carry,
              ...d.due,
              sum(d.due),
              d.delivered,
              d.owed,
              d.earned,
              prices(d.purchases),
              d.bank,
              d.shod,
              fight.maxHp,
              fight.retreat,
              fight.damage,
              fight.minimum,
              fight.weapon,
              fight.cannonHits,
              fight.minutes,
              fight.shots,
              fight.cannonUsed,
              fight.grenadesUsed,
              fight.shotsUsed,
              fight.initial,
              fight.guards,
              d.day === days - 1 ? vote.bank : '',
              d.day === days - 1 ? prices(vote.workshop.items) : '',
              d.day === days - 1 ? prices(vote.siege.items) : '',
            ].map(String),
          )
    }
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"'
await writeFile(
  join(directory, 'crew-plans.csv'),
  rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n',
)
assert.equal(trials.length, cases.length)
await writeFile(join(directory, 'crew-combat.json'), JSON.stringify(trials, null, 2) + '\n')
await writeFile(join(directory, 'crew-plans.json'), JSON.stringify({ seed, names, cases }) + '\n')
console.log(cases.length + ' setups, ' + (rows.length - 1) + ' shift budgets in ' + directory)
