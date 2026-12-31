import { duskDuration } from '../src/game/campaign.ts'
import { browserGame } from './browser-game.mjs'
// Two clients, one ordinary room protocol. The private fixture supplies
// positions and a handful of ingredients. The mill, wrap and input clocks run live.
import {
  agree,
  assert,
  dist,
  driver,
  face,
  key,
  look,
  phase,
  save,
  shot,
  sleep,
  target,
  until,
  untilAsync,
  tune,
} from './driver.mjs'
import { timberTarget } from '../src/game/timber.ts'
import { bench, smallTrees, mill, patches, wrap } from '../src/game/yard.ts'
import { free } from '../src/game/movement.ts'
import { emergenceMs } from '../src/game/machine.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
try {
  const [red, blue] = await d.pair()
  const t = game.room
  const log = { clock: 'isolated fixture, live job clocks', checks: [], sound: {} }
  const note = (text) => {
    log.checks.push(text)
    console.log('✓', text)
  }
  const both = (check, why, timeout = 3200) => agree(d.crew, check, timeout, why)
  // Keep the mill's own completion sound separate from interaction feedback.
  const actionSounds = () =>
    Promise.all(
      d.crew.map((a) =>
        a.page.evaluate(() =>
          window
            .readCues()
            .filter((e) =>
              ['wrap', 'clack', 'chop', 'strike', 'wings', 'blade', 'axe-swing'].includes(e.name),
            )
            .map((e) => e.name),
        ),
      ),
    )
  async function checkSounds(before, expected) {
    let after
    await untilAsync(async () => {
      after = await actionSounds()
      return after.every((heard, i) => heard.length >= before[i].length + expected.length)
    }, 2000)
    for (const [i, heard] of after.entries())
      assert.deepEqual(heard.slice(before[i].length), expected, d.crew[i].p.name)
  }
  const near = async (a, pos, dx = 0, dz = 1.78) => {
    const spot = { x: pos.x + dx, z: pos.z + dz }
    t.pose(a.i, spot.x, spot.z, a.p.yaw)
    await until(() => dist(a.p, spot) < 0.17, 2000, 'position ' + a.i)
    await look(a, 0)
  }
  await red.page.click('#ready')
  await until(() => red.p.ready)
  await blue.page.click('[data-difficulty="medium"]')
  await both((a) => a.s.difficulty === 'medium' && a.s.players[red.p.id].ready, 'Red stays ready')
  await red.page.click('[data-difficulty="hard"]')
  await both(
    (a) => a.s.difficulty === 'hard' && a.s.days === 12 && a.s.players[red.p.id].ready,
    'Hard',
  )
  await shot(red, 'hard')
  await blue.page.getByRole('button', { name: 'Ready & start' }).click()
  await phase(d.crew, 'working')
  await both((a) => a.s.orders[0].qty === 10 && a.s.owned.includes('axe'), 'hard opening')
  note('Both screens keep Red ready through difficulty changes, and Hard opens with ten cars.')
  await Promise.all(
    d.crew.map((a) => a.page.waitForFunction(() => window.mixer('forest')?.[0] > 0.04)),
  )
  await Promise.all([near(red, mill, -0.67), near(blue, mill, 0.67)])
  t.change((s, [a, b]) => {
    a.hand = { kind: 'bundle', id: ++s.serial, items: ['wood'] }
    b.hand = { kind: 'bundle', id: ++s.serial, items: ['wood'] }
    a.pack = ['saw', 'scissors', 'pickaxe'].map((kind) => ({ kind, id: ++s.serial }))
  })
  await both((a) => a.p.hand?.kind === 'bundle', 'cooperation')
  await key(red, 'e')
  await red.page.locator('#modal .stock-label').filter({ hasText: 'Chest + hands' }).waitFor()
  assert.equal(await red.page.locator('[data-pin="wood"] b').innerText(), '2')
  await shot(red, 'ingredients')
  await red.page.click('[data-queue="car"]')
  await both((a) => a.s.mill.running && !a.p.hand && !a.s.stock.wood, 'single shared debit')
  const job = red.s.mill.running
  t.change((s, [a, b]) => {
    a.hand = { kind: 'axe', id: ++s.serial }
    b.hand = { kind: 'bow', id: ++s.serial }
  })
  await both((a) => !!a.p.hand, 'equip')
  const tools = t.crew.map((a) => a.hand.id)
  await red.page
    .locator('#prompt')
    .filter({ hasText: 'Take Wooden car' })
    .waitFor({ timeout: 14000 })
  assert(red.s.now >= job.finish - emergenceMs)
  await Promise.all([key(red, 'e'), key(blue, 'e')])
  await both((a) => a.s.made === 1 && !a.s.mill.running && !a.s.mill.output.length, 'early toy')
  const owner = (a) => Object.values(a.s.players).find((p) => p.hand?.id === job.id)?.id
  await both((a) => owner(a) && owner(a) === owner(red), 'same chute winner')
  const winner = d.crew.find((a) => a.p.hand?.id === job.id)
  const other = d.crew.find((a) => a !== winner)
  assert(winner && other)
  assert(winner.p.useAt < job.finish)
  log.earlyByMs = job.finish - winner.p.useAt
  for (const a of d.crew) {
    assert.equal(await a.page.locator('#modal').isVisible(), false)
    assert.equal(Object.values(a.s.players).filter((p) => p.hand?.id === job.id).length, 1)
    // Both workers can stow their tools before the pickup resolves. Each
    // tool must still exist exactly once, including the losing player's.
    const items = [
      ...Object.values(a.s.players).flatMap((p) => [p.hand, ...p.pack]),
      ...a.s.dropped.map((q) => q.item),
    ]
    for (const id of tools) assert.equal(items.filter((item) => item?.id === id).length, 1)
    if (winner === red) assert(a.s.dropped.some((q) => q.item.id === tools[0]))
    else assert.equal(a.s.players[blue.p.id].pack[0].id, tools[1])
  }
  note('One toy reached one player during emergence. Neither E press opened the mill.')
  await sleep(900)
  assert(!red.s.mill.output.length && red.s.made === 1)
  await Promise.all([near(winner, wrap, 0, 2.02), near(other, wrap, -3.78, 2.12)])
  const sounds = log.sound
  const probe = (a) =>
    a.page.evaluate(() => {
      const v = window.playing('paper')
      return v && { ...v, master: window.mixer('paper').at(-1), mix: window.mixRms() }
    })
  const measure = async (a, label, test, ms = 1700) => {
    let voice
    await untilAsync(async () => {
      voice = await probe(a)
      return voice?.loop && test(voice)
    }, ms).catch((e) => {
      throw Error(label + ' ' + e + ' ' + JSON.stringify(voice))
    })
    sounds[label] = voice
  }
  const hear = (v) => v.level > 0.1 && v.rms > 0.0001 && v.master > 0.8
  const silent = (v) => v.level < 0.0001 && v.rms < 0.00003
  assert.equal(await probe(winner), null)
  const beforeWrap = await actionSounds()
  for (const heard of beforeWrap)
    assert(!heard.includes('clack'), 'early handoff bypasses the chute')
  await key(winner, 'e')
  await both((a) => a.s.fold?.toy.id === job.id, 'fold started')
  // Let both 61 ms gain envelopes settle before comparing the two listeners.
  await sleep(310)
  await Promise.all([
    measure(winner, 'near', hear),
    measure(other, 'west', (v) => hear(v) && v.pan > 0.35),
  ])
  assert(sounds.near.level > sounds.west.level)
  await key(other, 'n')
  await measure(other, 'muted', (v) => v.master < 0.0001 && v.mix < 0.00001)
  await measure(winner, 'stillFolding', hear)
  await key(other, 'n')
  await measure(other, 'restored', hear)
  await shot(winner, 'flurry')
  await both((a) => a.s.players[winner.p.id]?.hand?.wrap === 'basic', 'finished wrap', 4000)
  await Promise.all([measure(winner, 'finished', silent), measure(other, 'finishedWest', silent)])
  assert.equal(winner.p.hand.id, job.id)
  await checkSounds(beforeWrap, ['wrap'])
  note(
    'Paper rustle reaches both speakers, follows listener position and independent mute, then fades when wrapping ends.',
  )
  // A guest can craft directly from both hands. Moving the helper into
  // reach must update the open menu without a chest deposit.
  await Promise.all([near(blue, bench, 0.67), near(red, mill)])
  t.change((s, [a, b]) => {
    a.hand = { kind: 'bundle', id: ++s.serial, items: ['stick', 'berry'] }
    b.hand = { kind: 'bundle', id: ++s.serial, items: ['stick', 'stone'] }
  })
  await both((a) => a.p.hand?.kind === 'bundle', 'bench bundles')
  await key(blue, 'Tab')
  const axe = blue.page.locator('[data-craft="axe"]')
  await blue.page.locator('#modal .stock-label').filter({ hasText: 'Chest + hands' }).waitFor()
  await blue.page.getByText('Need 1 stick', { exact: true }).waitFor()
  assert(await axe.isDisabled())
  await near(red, bench, -0.67)
  await blue.page.locator('[data-craft="axe"]:enabled').waitFor()
  assert.equal(await blue.page.locator('[data-pin="stick"] b').innerText(), '2')
  await shot(blue, 'bench-bundles')
  await axe.click()
  await both(
    (a) =>
      a.s.players[blue.id].hand?.kind === 'axe' &&
      a.s.players[red.id].hand?.items?.join() === 'berry',
    'Workbench payment',
  )
  assert.equal(blue.s.stock.stick + blue.s.stock.stone, 0)
  note('Blue crafts from both bundles. Red keeps the berry and both see Blue holding the axe.')
  // A full belt already filled with tools makes the held one fall beside
  // the player. This also exercises the branch if Blue won the chute race.
  await Promise.all([near(red, bench), near(blue, { x: 0, z: 11 })])
  t.change((s, [a]) => {
    s.stock.stone = 1
    s.stock.stick = 2
    a.hand = { kind: 'sword', id: ++s.serial }
  })
  await until(() => red.p.hand?.kind === 'sword')
  const held = red.p.hand
  await key(red, 'Tab')
  await red.page.locator('[data-craft="axe"]').click()
  await both(
    (a) => a.s.dropped.some((q) => q.from.x === bench.x && q.from.z === bench.z),
    'new axe drop',
  )
  const drop = red.s.dropped.find((q) => q.from.x === bench.x && q.from.z === bench.z)
  assert.equal(red.p.hand.id, held.id)
  assert(!red.s.shelf.length)
  await until(() => red.s.now > drop.at + tune.flight)
  await look(red, Math.atan2(drop.x - red.p.x, red.p.z - drop.z))
  await red.page.locator('#prompt').filter({ hasText: 'Pick up Axe' }).waitFor()
  await shot(red, 'swap')
  await key(red, 'e')
  await both(
    (a) =>
      a.s.players[red.p.id].hand?.id === drop.item.id &&
      a.s.dropped.some((q) => q.item.id === held.id),
    'sword lands',
  )
  note(
    'An axe pops from the day-one bench with hands full. Picking it up drops the sword when every slot is taken.',
  )
  const cone = patches.find((site) => {
    if (site.item !== 'cone') return false
    const q = site.trunk
    const pos = { ...red.p, x: q.x, z: q.z + 1.7, yaw: 0, face: 0 }
    return (
      smallTrees.has(q.id) &&
      free({ ...q, x: q.x + 1.51 }, 0.5, red.s) &&
      free({ x: q.x - 3, z: q.z + 2 }, 0.55, red.s) &&
      free(pos, 0.55, red.s) &&
      target(pos, red.s)?.patch?.id === q.id
    )
  })
  assert(cone)
  const pine = cone.trunk
  await Promise.all([near(red, pine, 0, 1.7), near(blue, pine, -3, 2)])
  await look(red, Math.PI)
  const beforeMiss = await actionSounds()
  await key(red, 'c')
  await checkSounds(beforeMiss, ['axe-swing'])
  assert(!red.s.timber[pine.id])
  await look(red, 0)
  note('Both players hear one soft axe swing when Red turns away from the spruce.')
  await red.page.locator('#prompt').filter({ hasText: 'Chop sticks' }).waitFor()
  await red.page.locator('#guide:visible').filter({ hasText: 'Wood' }).waitFor()
  await shot(red, 'small-tree')
  const beforeChop = await actionSounds()
  for (let i = 1; i <= 4; i++) {
    await until(() => red.s.now - red.p.chopAt >= tune.chopDelay)
    if (i === 2) {
      await both((a) => !!a.s.timber[pine.id], 'notch')
      await red.page.locator('#guide:visible').filter({ hasText: 'Sticks' }).waitFor()
      await shot(red, 'small-notch')
      // Let the drag-based look helper turn to the trunk after the first click.
      await key(red, 'Escape')
      await red.page.waitForFunction(() => !document.pointerLockElement)
      await near(red, pine, 1.51, 0)
      await face(red, pine)
      await key(red, 'c')
      await both((a) => a.s.timber[pine.id].fall?.settled, 'small landing', 4500)
      assert.equal(red.p.hp, 100)
      assert.equal(red.s.patches[pine.id], 3)
      await shot(red, 'small-fallen')
    }
    if (i === 1) await red.page.mouse.click(640, 360)
    else {
      // The butt can slide beyond axe reach on a downhill landing.
      const log = timberTarget(red.s, pine, red.p)
      if (dist(red.p, log) > tune.reach.patch) await near(red, log, 1.51, 0)
      await face(red, timberTarget(red.s, pine, red.p))
      await key(red, 'c')
    }
    await both((a) => a.s.patches[pine.id] === 4 - i, 'small tree cut ' + i)
    assert.equal(red.p.hand.id, drop.item.id)
  }
  await both((a) => {
    const cones = a.s.dropped.filter((q) => q.source === cone.id)
    return (
      a.s.patches[cone.id] === 0 &&
      cones.length === 1 &&
      cones[0].item.items.length === 1 &&
      cones[0].item.items[0] === 'cone' &&
      a.s.dropped.filter((q) => q.source === pine.id).length === 4
    )
  }, 'one pinecone and four sticks on both screens')
  await red.page.locator('#prompt').filter({ hasText: 'Pick up stick' }).waitFor()
  await sleep(400)
  await shot(red, 'small-stump')
  await checkSounds(beforeChop, Array(5).fill('chop'))
  const beforePickup = await actionSounds()
  await key(red, 'e')
  await both((a) => a.s.players[red.p.id].hand?.items?.[0] === 'stick', 'picked up a stick')
  await checkSounds(beforePickup, ['wings'])
  note(
    'Both players see a notch, a falling spruce, one pinecone, four sticks and a loose stick pickup.',
  )
  await key(red, 'x')
  await key(red, '3')
  await until(() => red.p.hand?.kind === 'pickaxe')
  const vein = patches.find((q) => q.id === 'ore0')
  await Promise.all([near(red, vein), near(blue, vein, 3, 2)])
  await red.page.locator('#prompt').filter({ hasText: 'Mine ore' }).waitFor()
  const beforeMine = await actionSounds()
  await key(red, 'c')
  await both((a) => a.s.patches[vein.id] === vein.capacity - 1, 'mined ore')
  await checkSounds(beforeMine, ['strike'])
  note('Both players hear the fold, axe and pickaxe alone, with a soft rustle for pickup.')
  await Promise.all([near(red, mill), near(blue, wrap)])
  for (const [gate, left, hunters] of [
    ['east', duskDuration(t.s.days), 5],
    ['north', duskDuration(t.s.days) / 2, 6],
  ]) {
    t.advance(t.s.deadline - t.s.now - left + 10)
    // Keep the hunters outside while both clients inspect the cue.
    t.change((s) => {
      for (const e of s.enemies) e.stunUntil = s.deadline
    })
    await both((a) => a.s.enemies.length === hunters, gate + ' attack')
    for (const a of d.crew)
      await a.page
        .locator('#warning')
        .filter({ hasText: 'Wolf at the ' + gate + ' gate!' })
        .waitFor()
    await shot(blue, gate + '-gate')
  }
  note('Both elves see two distinct gate warnings on Hard.')
  // Interrupt a long fold mid-note. A completed wrap also silences the
  // lane above, but a phase transition must not leave it playing either.
  t.change((s, [, b]) => {
    b.hand = { kind: 'bird', id: ++s.serial }
  })
  await until(() => blue.p.hand?.kind === 'bird')
  await key(blue, 'e')
  await measure(blue, 'resumed', hear)
  t.advance(t.s.deadline - t.s.now + 1)
  await phase(d.crew, 'tally')
  await measure(blue, 'bell', silent)
  note('The sound also stops when the bell interrupts a second fold.')
  assert.deepEqual(d.errors, [])
  await save('workshop', { ...log, errors: d.errors })
  console.log('passed workshop')
} catch (error) {
  console.error(error)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
