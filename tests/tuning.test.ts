import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as A from '@automerge/automerge'
import { createDoc, Projection, type GameDoc } from '../src/coop/state.ts'
import { readSnapshot, Snapshots } from '../src/coop/snapshot.ts'
import { editTuning, hasTuningMaps, readTuning, type TuningEdit } from '../src/coop/tuning.ts'
import { duskDuration } from '../src/game/campaign.ts'
import { Battle, northRaid, spawnEnemy, wildlife } from '../src/game/combat.ts'
import {
  buyBlock,
  designIds,
  designs,
  edit,
  priceFor,
  refundInvalidChoices,
  treeCost,
  upgradePrice,
} from '../src/game/designs.ts'
import { forecast, summarize, type Scenario } from '../src/game/forecast.ts'
import { forecastFight } from '../src/game/forecast-fight.ts'
import { controls, sections, type Section } from '../src/client/tuning-controls.ts'
import { queue } from '../src/game/machine.ts'
import { budget, orderGoal } from '../src/game/planner.ts'
import { Shift } from '../src/game/shift.ts'
import {
  builtIn,
  draftFor,
  presets,
  rulesFor,
  validSetting,
  type Setting,
} from '../src/game/tuning.ts'
import { Trial } from './simulation.ts'

function change(doc: A.Doc<GameDoc>, ...edits: TuningEdit[]) {
  return A.change(doc, (d) => {
    for (const edit of edits) editTuning(d, edit)
  })
}
const publish = { op: 'publish' } as const
const set = (key: Setting, value: number, preset: keyof typeof builtIn = 'easy-5'): TuningEdit => ({
  op: 'set',
  preset,
  key,
  value,
})

test('all six presets default independently and reject malformed or out-of-calendar fields', () => {
  for (const id of presets) {
    for (const [key, value] of Object.entries(builtIn[id]))
      assert(validSetting(id, key as Setting, value), key)
  }
  const t = new Trial()
  const legacy = createDoc(t.game, 'a')
  delete legacy.difficultyTuning
  delete legacy.proposedDifficultyTuning
  const replica = new Shift(undefined, 1)
  const projection = new Projection()
  projection.read(replica, legacy, t.s.now, true)
  assert.equal(rulesFor(replica.s), builtIn['easy-5'])
  assert.deepEqual(projection.changes(replica), [])
  const saved = A.from(legacy)
  const doc = change(
    saved,
    set('limit12', 1),
    set('target2', NaN),
    set('speedPercent', -90),
    set('duskSeconds', 0),
    set('shiftSeconds', 90.5),
    set('car_wood', 0),
    set('target1', 4),
    publish,
  )
  assert.deepEqual(doc.difficultyTuning!['easy-5'], { target1: 4 })
  projection.read(replica, doc, t.s.now)
  assert.equal(rulesFor(replica.s).target1, 4)
  assert.equal(rulesFor(replica.s, 12), builtIn['easy-12'])
  assert(!('tuning' in doc.world))
  assert.deepEqual(projection.changes(replica), [])
})

test('a partially configured document keeps valid overrides when an editor repairs missing maps', () => {
  const legacy = createDoc(new Trial().game, 'a')
  legacy.difficultyTuning = { 'medium-12': { upgradeCostPercent: 175 }, 'easy-5': { car_wood: -1 } }
  // This room was edited externally and contains an invalid proposal.
  Object.assign(legacy, { proposedDifficultyTuning: { 'medium-12': 2 } })
  assert(!hasTuningMaps(legacy))
  assert.equal(readTuning(legacy).active['easy-5'], undefined)
  const updated = change(A.from(legacy), set('duskSeconds', 44, 'medium-12'), publish)
  assert(hasTuningMaps(updated))
  assert.deepEqual(updated.difficultyTuning!['medium-12'], {
    upgradeCostPercent: 175,
    duskSeconds: 44,
  })
})

test('two editors merge by field, publish every preset together, and retain concurrent drafts', () => {
  const start = A.from(createDoc(new Trial().game, 'a'))
  const left = change(
    A.clone(start),
    set('goalPercent', 17),
    set('target2', 5),
    set('target9', 7, 'hard-12'),
  )
  const right = change(
    A.clone(start),
    set('damagePercent', 48),
    set('target3', 9),
    set('car_wood', 3, 'medium-5'),
  )
  const merged = A.merge(left, right)
  const reader = new Shift(undefined, 1)
  const projection = new Projection()
  projection.read(reader, merged, 1000000, true)
  assert.equal(rulesFor(reader.s).damagePercent, 0)
  assert.equal(draftFor(reader.s).damagePercent, 48)
  assert.equal(draftFor(reader.s).goalPercent, 17)
  assert.equal(draftFor(reader.s).target2, 5)
  assert.equal(draftFor(reader.s).target3, 9)
  const published = change(A.clone(merged), publish)
  const late = change(A.clone(merged), set('target4', 12), set('target3', 11))
  const saved = A.merge(published, late)
  assert.deepEqual(saved.difficultyTuning!['easy-5'], {
    goalPercent: 17,
    target2: 5,
    damagePercent: 48,
    target3: 9,
  })
  assert.deepEqual(saved.difficultyTuning!['hard-12'], { target9: 7 })
  assert.deepEqual(saved.difficultyTuning!['medium-5'], { car_wood: 3 })
  assert.deepEqual(saved.proposedDifficultyTuning!['easy-5'], { target4: 12, target3: 11 })
  projection.read(reader, saved, 1000000)
  assert.equal(rulesFor(reader.s).damagePercent, 48)
  assert.equal(draftFor(reader.s).target3, 11)
  assert.deepEqual(projection.changes(reader), [])
  const reverted = change(saved, { op: 'revert', preset: 'easy-5' })
  assert.equal(readTuning(reverted).proposed['easy-5'], undefined)
  const reset = change(reverted, { op: 'defaults', preset: 'easy-5' })
  assert.equal(readTuning(reset).proposed['easy-5']?.goalPercent, 0)
  assert.equal(readTuning(reset).active['easy-5']?.goalPercent, 17)
  const original = change(reset, publish)
  assert.deepEqual(original.difficultyTuning!['easy-5'], {})
  assert.deepEqual(original.difficultyTuning!['hard-12'], { target9: 7 })
})

test('live changes reach host and guest but keep the current orders, clock and paid job intact', () => {
  const t = new Trial()
  for (const o of t.s.orders) o.done = o.qty
  t.s.stock.wood = 9
  queue(t.s, 'car')
  const orders = structuredClone(t.s.orders),
    job = structuredClone(t.s.mill.running)
  const deadline = t.s.deadline
  const original = A.from(createDoc(t.game, 'a'))
  const doc = change(
    original,
    set('shiftSeconds', 360),
    set('duskSeconds', 15),
    set('target2', 2),
    set('car_wood', 3),
    set('car_seconds', 5),
    set('gateWaves', 2),
    set('crewPerWolf', 1),
    publish,
  )
  for (const game of [t.game, new Shift(undefined, 1)]) {
    const projection = new Projection()
    projection.read(game, doc, t.s.now)
    const s = game.s
    assert.equal(duskDuration(s.days, s), 60000)
    assert.deepEqual(s.orders, orders)
    assert.equal(s.deadline, deadline)
    assert.deepEqual(s.mill.running, job)
    assert.equal(s.stock.wood, 7)
    assert.equal(orderGoal(2, 2, false, false, s.difficulty, s.days, rulesFor(s)), 4)
    assert.deepEqual(projection.changes(game), [])
    if (game !== t.game) {
      wildlife(s, () => 0.9)
      northRaid(s)
      assert.equal(s.enemies.filter((e) => e.raider).length, 4)
      s.orders = []
      s.mill.running = null
      const estimate = budget(s, [{ day: 1, qty: 1, done: 0, kind: 'car' }])
      assert.equal(estimate.materials.wood, 3)
      assert.equal(estimate.millMs, 5000)
      queue(s, 'car')
      assert.equal(s.stock.wood, 4)
      assert.equal(game.s.mill.running?.duration, 5000)
    }
  }
  t.next()
  assert.equal(t.s.day, 2)
  assert.equal(t.s.deadline - t.s.now, 360000)
  assert.equal(duskDuration(t.s.days, t.s), 15000)
  assert.equal(
    t.s.orders.filter((o) => o.day === 2).reduce((n, o) => n + o.qty, 0),
    4,
  )
})

test('publishing mid-bite changes damage on the pending hit without restarting it', () => {
  const t = new Trial()
  const s = t.s
  const battle = new Battle()
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 6 }, 0)
  t.by('a', wolf, 0, 1.1)
  battle.update(s)
  const hitAt = wolf.attackAt
  assert(hitAt > s.now)
  const projection = new Projection()
  const pending = change(A.from(createDoc(t.game, 'a')), set('damagePercent', 50))
  projection.read(t.game, pending, s.now)
  assert.equal(rulesFor(s).damagePercent, 0)
  projection.read(t.game, change(pending, publish), s.now)
  assert.equal(s.enemies[0].attackAt, hitAt)
  s.now = hitAt
  battle.update(s)
  assert.equal(t.a.hp, 46)
})

test('Santa retains merged damage across HP edits, handoff and replay', () => {
  const t = new Trial(3, 22, 'hard', 5)
  t.siege()
  const boss = t.s.enemies.find((e) => e.kind === 'santa')!
  boss.hp -= 200
  const saved = A.from(createDoc(t.game, 'a'))
  const doc = change(
    saved,
    set('santaPair', 5000, 'hard-5'),
    set('santaPerElf', 555, 'hard-5'),
    set('retreatPercent', 20, 'hard-5'),
    publish,
  )
  for (const game of [new Shift(undefined, 1), t.game]) {
    const projection = new Projection()
    projection.read(game, doc, t.s.now, true)
    const santa = game.s.enemies.find((e) => e.kind === 'santa')!
    assert.equal(santa.maxHp, 5555)
    assert.equal(santa.hp, 5355)
    assert.equal(game.s.retreat, 1111)
    assert.deepEqual(projection.changes(game), [])
  }
  for (const p of Object.values(t.s.players)) p.hp = 0
  t.step()
  t.unanimous()
  assert.equal(t.s.phase, 'waiting')
  assert.equal(t.s.tuning?.active['hard-5']?.santaPair, 5000)
  t.ok('a', 'difficulty', { choice: 'hard' })
  t.ok('a', 'campaign', { qty: 5 })
  t.unanimous()
  assert.equal(rulesFor(t.s).santaPerElf, 555)
})

test('snapshots reuse immutable presets and remove the final override', () => {
  const t = new Trial()
  const saved = createDoc(t.game, 'a')
  const snapshots = new Snapshots()
  const projection = new Projection()
  editTuning(saved, set('speedPercent', 20))
  projection.read(t.game, saved, t.s.now)
  const first = readSnapshot(structuredClone(snapshots.encode(t.s)))
  projection.read(t.game, saved, t.s.now + 1)
  const second = readSnapshot(structuredClone(snapshots.encode(t.s)), first)
  assert.equal(first.tuning, second.tuning)
  editTuning(saved, { op: 'undo', preset: 'easy-5', key: 'speedPercent' })
  projection.read(t.game, saved, t.s.now + 2)
  const third = readSnapshot(structuredClone(snapshots.encode(t.s)), second)
  assert.equal(third.tuning, undefined)
  assert.equal(draftFor(first).speedPercent, 20)
})

test('each per-calendar document field has an editor and a reversible live override', () => {
  for (const id of presets) {
    const days = Number(id.split('-')[1])
    const fields = new Set<string>()
    for (const section of Object.keys(sections) as Section[]) {
      for (let day = 1; day <= days; day++) {
        const markup = controls(section, day, days)
        for (const m of markup.matchAll(/data-setting="([^"]+)"/g)) fields.add(m[1])
      }
    }
    assert.deepEqual([...fields].sort(), Object.keys(builtIn[id]).sort())
    const save = createDoc(new Shift(undefined, 1), 'a')
    for (const key of fields as Set<Setting>) {
      const n = builtIn[id][key]
      editTuning(save, set(key, validSetting(id, key, n + 1) ? n + 1 : n - 1, id))
    }
    assert.equal(Object.keys(save.proposedDifficultyTuning![id]!).length, fields.size)
    editTuning(save, publish)
    assert.equal(Object.keys(save.difficultyTuning![id]!).length, fields.size)
    editTuning(save, { op: 'defaults', preset: id })
    editTuning(save, publish)
    assert.deepEqual(readTuning(save), { active: {}, proposed: {} })
  }
})

test('Snowshoe prices follow the dawn crew and each preset before a per-pair crafting cost', () => {
  for (const difficulty of ['easy', 'medium', 'hard'] as const)
    for (const days of [5, 12] as const)
      for (let crew = 1; crew <= 10; crew++) {
        const t = new Trial(crew, 301, difficulty, days)
        if (crew === 1) t.ok('a', 'solo')
        const s = t.s
        const percent = rulesFor(s).upgradeCostPercent
        const base = crew === 1 ? 3 : crew <= 4 ? 4 : 5
        const cost = Math.round((base * percent) / 100)
        assert.equal(priceFor(s, 'shoes'), cost)
        assert(priceFor(s, 'sled') < cost && cost < priceFor(s, 'skis'))
        assert.equal(
          treeCost(percent, crew),
          designIds.reduce((n, k) => n + priceFor(s, k), 0),
        )
        s.bank = priceFor(s, 'walk') + cost - 1
        t.bell()
        t.reveal()
        if (crew === 1 || crew === 4) t.game.join('late', s.now)
        t.ok('a', 'buy', { choice: 'walk' })
        assert.match(t.send('a', 'buy', { choice: 'shoes', price: 18 })!, /Price changed/)
        t.ok('a', 'buy', { choice: 'shoes' })
        assert.equal(s.chosenPrices.shoes, cost)
        assert.equal(s.bank, 0)
        t.ok('a', 'undo', { choice: 'shoes' })
        assert.equal(s.bank, cost)
      }
})

test('Snowflake scales each paid price and preserves the original refund through a live edit and reload', () => {
  const t = new Trial()
  t.s.bank = 12
  t.bell()
  t.reveal()
  const s = t.s
  assert.equal(s.phase, 'snowflake')
  assert.equal(treeCost(), 211)
  assert.equal(treeCost(140), 298)
  assert.equal(treeCost(150), 320)
  assert.equal(upgradePrice('axe', 300), 0)
  assert.equal(upgradePrice('cane', 10), 1)
  const saved = createDoc(t.game, 'a')
  editTuning(saved, set('upgradeCostPercent', 150))
  editTuning(saved, publish)
  s.tuning = readTuning(saved)
  const before = s.bank
  assert.equal(priceFor(s, 'walk'), 6)
  assert.match(edit(s, t.a, 'walk', false, 4)!, /Price changed/)
  assert.equal(s.bank, before)
  assert.equal(edit(s, t.a, 'walk', false, 6), undefined)
  assert.equal(buyBlock(s, 'swiftMill'), 'Need 17 more points')
  const doc = change(A.from(createDoc(t.game, 'a')), set('upgradeCostPercent', 50), publish)
  const guest = new Shift(undefined, 1)
  new Projection().read(guest, doc, s.now, true)
  const restored = guest.s
  assert.equal(priceFor(restored, 'walk'), 6)
  assert.equal(priceFor(restored, 'sled'), 1)
  restored.chosen['mechanical'] = 'b'
  restored.chosenPrices['mechanical'] = 5
  restored.bank = 0
  refundInvalidChoices(restored)
  assert.equal(restored.chosenPrices.mechanical, undefined)
  assert.equal(restored.bank, before - 6)
  assert.equal(edit(restored, restored.players.b, 'walk', true), undefined)
  assert.equal(restored.bank, before)
  assert.equal(priceFor(restored, 'walk'), 2)
})

test('every preset scales the complete Dream tree and refunds each purchase at its paid price', () => {
  for (const difficulty of ['easy', 'medium', 'hard'] as const)
    for (const days of [5, 12] as const) {
      const id = `${difficulty}-${days}` as const
      const t = new Trial(2, 72566, difficulty, days)
      t.bell()
      t.reveal()
      const s = t.s
      const saved = createDoc(t.game, 'a')
      editTuning(saved, set('upgradeCostPercent', 150, id))
      s.tuning = readTuning(saved)
      for (const k of ['boneKnife', 'millinery', 'shoes'] as const)
        assert.equal(priceFor(s, k), upgradePrice(k, builtIn[id].upgradeCostPercent))
      editTuning(saved, publish)
      s.tuning = readTuning(saved)
      assert.equal(priceFor(s, 'boneKnife'), 3)
      assert.equal(priceFor(s, 'millinery'), 6)
      assert.equal(priceFor(s, 'shoes'), 6)
      assert.equal(priceFor(s, 'skis'), 9)
      assert.equal(priceFor(s, 'barrel'), 36)
      s.bank = treeCost(150)
      const paid = designIds.filter((k) => designs[k].price)
      const bought: typeof paid = []
      // Let the current prerequisite graph determine a valid purchase order.
      while (bought.length < paid.length) {
        const choice = paid.find((k) => !buyBlock(s, k))
        assert(choice, 'All designs should be affordable at the scaled total')
        const before = s.bank
        t.ok('a', 'buy', { choice })
        const price = Math.round(1.5 * designs[choice].price)
        assert.equal(s.chosenPrices[choice], price, choice)
        assert.equal(before - s.bank, price, choice)
        bought.push(choice)
      }
      assert.equal(s.bank, 0)
      editTuning(saved, set('upgradeCostPercent', 50, id))
      editTuning(saved, publish)
      s.tuning = readTuning(saved)
      let refunded = 0
      for (const choice of bought.reverse()) {
        t.ok('b', 'undo', { choice })
        refunded += Math.round(1.5 * designs[choice].price)
        assert.equal(s.bank, refunded, choice)
        assert.equal(priceFor(s, choice), Math.round(0.5 * designs[choice].price), choice)
      }
      assert.equal(s.bank, treeCost(150))
      assert.deepEqual(s.chosenPrices, {})
    }
})

const crew: Scenario = {
  days: 12,
  difficulty: 'hard',
  crew: 6,
  strategy: 'wooden',
  pace: 'steady',
  timber: 'saw',
}
test('forecasts respect disabled variation, the single Workbench encounter and gate odds', () => {
  const fixed = {
    ...builtIn['hard-12'],
    orderVariation: 0,
    crowChance: 0,
    benchCrowChance: 0,
    gateChance: 0,
  }
  const varied = { ...fixed, orderVariation: 1, benchCrowChance: 100, gateChance: 100 }
  const calm = forecast(crew, fixed, 628, false, [])
  const busy = forecast(crew, varied, 628, false, [])
  assert(calm.shifts.every((d) => !d.crows && !d.raiders))
  assert(busy.shifts.every((d) => d.raiders === 4 && d.crows === (d.day === 9 ? 3 : 0)))
  assert.deepEqual(
    busy.shifts.map((d, i) => d.target - calm.shifts[i].target),
    [0, 0, 0, 0, 1, 0, 1, 1, 1, -1, -1, -1],
  )
})

// Isolate resource exhaustion and locked lines from the opening and final rushes.
const relaxed = {
  ...builtIn['hard-12'],
  target1: 3,
  limit1: 8,
  target12: 7,
  limit12: 10,
  upgradeCostPercent: 100,
}
test('forecast charges the trip and three sticks after the morning order for newly unlocked Snowshoes', () => {
  const solo: Scenario = { ...crew, days: 5, difficulty: 'easy', crew: 1 }
  const rules = builtIn['easy-5']
  const walking = forecast(solo, rules, 73, false, ['walk'])
  const equipped = forecast(solo, rules, 73, false, ['walk', 'shoes'])
  const [first, second] = equipped.shifts
  assert.deepEqual(first.upgrades, ['walk', 'shoes'])
  assert.equal(first.footwear, 0)
  assert.equal(second.footwear, 1)
  assert.deepEqual(second.toys, walking.shifts[1].toys)
  assert.equal(equipped.used.stick, walking.used.stick + 3)
  assert(second.workMs > walking.shifts[1].workMs)
})

test('isolated forecasts spend finite timber and can compare redwoods with four-stick conversions', () => {
  const rules = relaxed
  const saw = forecast(crew, rules)
  assert.deepEqual(forecast(crew, rules), saw)
  const sticks = forecast({ ...crew, timber: 'sticks' }, rules)
  const cut = saw.shifts.reduce((n, d) => n + d.redwoodWood, 0)
  const crafted = sticks.shifts.reduce((n, d) => n + d.craftWood, 0)
  assert(cut > 0 && crafted > 0)
  assert.equal(saw.used.wood - cut, saw.supply.wood)
  assert.equal(sticks.used.wood - crafted, sticks.supply.wood)
  assert.equal(sticks.extraTimber, 0)
  assert(sticks.shifts.some((d) => d.upgrades.includes('shoes')))
  assert.equal(
    sticks.used.stick,
    crafted * 4 + 2 + crew.crew * 3 + sticks.shifts.reduce((n, d) => n + d.toys.bird * 2, 0),
  )
  for (const f of [saw, sticks]) {
    assert.equal(f.shifts.length, 12)
    // The wooden-only crew can deliver the basics, but every locked toy rolls over.
    assert.equal(f.used.ore + f.used.wisp, 0)
    for (const d of f.shifts) {
      assert.equal(d.toys.robot, Number(d.day >= 6))
      assert.equal(d.toys.console, Number(d.day >= 9))
      assert.equal(d.outstanding, Math.max(0, d.day - 5) + Math.max(0, d.day - 8))
    }
    assert(f.shifts.some((d) => d.raiders === 4))
    assert(f.shifts.some((d) => d.raiders === 0))
    assert(f.shifts.every((d) => d.raiders === 0 || d.raiders === 4))
  }
})

test('the 12-day forecast can clear the ledger with both designs or carry just the consoles', () => {
  const rules = relaxed
  const mechanical = forecast({ ...crew, strategy: 'mechanical' }, rules)
  assert.equal(mechanical.used.wisp, 0)
  assert(mechanical.used.ore > 0)
  for (const d of mechanical.shifts) {
    assert.equal(d.toys.console, Number(d.day >= 9))
    assert.equal(d.outstanding, Math.max(0, d.day - 8))
  }
  const advanced = forecast({ ...crew, strategy: 'advanced' }, rules)
  assert(advanced.used.wisp >= 4)
  assert.equal(advanced.shifts.at(-1)?.outstanding, 0)
})

test('the forecast accounts for emergency bundles after exhausting base wood and saplings', () => {
  const scenario = { ...crew, crew: 10, timber: 'sticks' as const }
  const rules = { ...relaxed, target1: 12, limit1: 12, car_wood: 8, train_wood: 8, bird_cone: 8 }
  const sticks = forecast(scenario, rules)
  assert(sticks.windfall.stick > 0)
  assert.equal(sticks.used.stick, sticks.supply.stick + sticks.extraSticks + sticks.windfall.stick)
  const wood = forecast(scenario, { ...rules, extraWood: 0 })
  assert(wood.windfall.wood > 0)
  assert.equal(wood.used.wood, wood.supply.wood + wood.windfall.wood)
  assert.equal(summarize([wood, sticks, forecast(crew, builtIn['hard-12'])]).windfalls, 2)
})

test('the forecast changes purchases, order mix and carryover with proposed prices and pace', () => {
  const s = { ...crew, strategy: 'advanced' as const }
  const rules = relaxed
  const base = forecast(s, rules)
  const expensive = forecast(s, { ...rules, upgradeCostPercent: 300 })
  assert(base.shifts[0].upgrades.includes('electronic'))
  assert(!expensive.shifts[0].upgrades.includes('electronic'))
  assert(base.shifts[2].toys.console > expensive.shifts[2].toys.console)
  const purchases = summarize([base, expensive]).purchases
  assert.deepEqual(purchases.electronic, { count: 2, night: 2 })
  assert.equal(purchases.shotgun, undefined)
  const runs = (pace: Scenario['pace']) =>
    Array.from({ length: 6 }, (_, i) =>
      forecast({ ...s, crew: 2, pace }, rules, 73 + i * 7919, true),
    )
  const slow = summarize(runs('learning'))
  assert.deepEqual(summarize(runs('learning')), slow)
  const fast = summarize(runs('fast'))
  assert(fast.delivered > slow.delivered)
  assert(fast.remaining < slow.remaining)
  assert.equal(slow.shifts.length, 12)
})

test('the scripted siege actually fights with the proposed health and retreat threshold', () => {
  const result = forecastFight(
    { ...crew, crew: 2 },
    {
      ...builtIn['hard-12'],
      santaPair: 350,
      retreatPercent: 40,
      waveSeconds: 25,
      waveExponent: 64,
    },
  )
  assert.equal(result.initial, 350)
  assert.equal(result.retreat, 140)
  assert.equal(result.outcome, 'freedom')
  assert.equal(result.remaining, result.retreat)
  assert(result.presses > 0 && result.seconds > 0)
})
