import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, key, look, ready, shot, sleep, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowRoosts, perched } from '../src/game/crows.ts'
import { tune } from '../src/game/rules.ts'
import { wornHat } from '../src/game/world.ts'
import { bench, patches } from '../src/game/yard.ts'

// Stage positions and loadouts. Both peers use the usual controls for each
// kill, chop, pickup, craft and follow-up attack.
const game = await browserGame({ staged: true })
const d = await driver(game)
const room = game.room
const both = (check, why) => agree(d.crew, check, 5000, why)
const prompt = (p, text) =>
  p.page.locator('#prompt').filter({ hasText: text }).waitFor({ timeout: 4500 })
const near = async (p, spot, dz = 1.65) => {
  room.pose(p.i, spot.x, spot.z + dz)
  await sleep(480)
  await look(p, 0)
}
try {
  const [red, blue] = await d.pair(1440, 900)
  if (process.env.CAMPAIGN_DAYS === '12') {
    await red.page.click('[data-days="12"]')
    await both((q) => q.s.days === 12, '12 Days selected')
  }
  await ready(d.crew)
  room.advance(15000)
  await near(blue, bench)
  await prompt(blue, 'Workbench')
  await key(blue, 'e')
  await blue.page.waitForSelector('[data-craft=axe]')
  assert.equal(
    await blue.page
      .locator('[data-craft=boneKnife],[data-craft=wolfHat],[data-craft=crowHat]')
      .count(),
    0,
  )
  await key(blue, 'x')
  room.change((s) => {
    s.bank = 16
  })
  room.advance(room.s.deadline - room.s.now)
  await both((q) => q.s.phase === 'tally', 'first bell')
  room.advance(room.s.deadline - room.s.now)
  await both((q) => q.s.phase === 'snowflake', 'Dream Upgrades')
  for (const id of ['cane', 'boneKnife', 'walk', 'skis', 'millinery']) {
    await red.page.click('[data-node=' + id + ']')
    if (id === 'millinery' || id === 'boneKnife') await shot(red, 'dream-' + id)
    await red.page.click('[data-buy=' + id + ']')
    await both((q) => q.s.chosen[id], 'bought ' + id)
  }
  await red.page.click('[data-ready]')
  await blue.page.click('[data-ready]')
  await both(
    (q) =>
      q.s.phase === 'working' && q.s.owned.includes('millinery') && q.s.owned.includes('boneKnife'),
    'shared upgrades',
  )
  console.log('✓ The bench starts locked. Red bought both recipes for the team in Dream Upgrades.')
  const here = { x: 0, z: 6 }
  await near(red, here, 4.8)
  let id
  room.change((s, [a, b]) => {
    a.hand = { kind: 'shotgun', id: ++s.serial }
    b.hand = { kind: 'axe', id: ++s.serial }
    const wolf = spawnEnemy(s, 'wolf', here, 9000)
    wolf.hp = 20
    id = wolf.id
  })
  await both((q) => q.s.enemies.some((e) => e.id === id), 'wounded wolf')
  await key(red, 'c')
  const body = (q) => q.s.corpses.find((b) => b.id === id)
  await both((q) => body(q) && !q.s.dropped.length, 'intact wolf')
  room.pose(0, -2.35, 9.2)
  await look(red, 0.57)
  await near(blue, body(blue), 2.05)
  await prompt(blue, 'Chop wolf carcass')
  assert(await blue.page.locator('#lesson').isHidden())
  await shot(blue, 'chop')
  await key(blue, 'c')
  await both((q) => !body(q) && q.s.dropped.length === 3, 'guest chop')
  const loot = blue.s.dropped
  assert.deepEqual(
    loot.map((d) => d.item.kind),
    ['meat', 'bone', 'wolfHead'],
  )
  assert.deepEqual(red.s.dropped, loot)
  const [, bone, head] = loot
  await sleep(680)
  await shot(red, 'drops')
  await near(blue, head, 1.3)
  await prompt(blue, 'Pick up Wolf head')
  await shot(blue, 'wolf-head')
  await key(blue, 'e')
  const worn = (q, who = blue) => wornHat(q.s, q.s.players[who.id])
  const loose = (q, kind) => q.s.dropped.find((d) => d.item.kind === kind)
  await both((q) => !worn(q) && q.s.players[blue.id].hand?.kind === 'wolfHead', 'carry wolf head')
  const hatRecipe = async (kind, label) => {
    await near(blue, bench)
    await prompt(blue, 'Workbench')
    await key(blue, 'e')
    await blue.page.click('[data-family=Millinery]')
    const recipe = blue.page.locator('[data-craft=' + kind + ']:enabled')
    await recipe.waitFor({ timeout: 4000 })
    await shot(blue, 'recipe-' + kind)
    await recipe.click()
    await both((q) => loose(q, kind) && !q.s.players[blue.id].hand, 'craft ' + kind)
    await blue.page.locator('#modal').waitFor({ state: 'hidden' })
    await prompt(blue, 'Wear ' + label)
    await blue.page
      .locator('#note')
      .filter({ hasText: label + ' ready' })
      .waitFor({ timeout: 2500 })
    await shot(blue, 'wear-' + kind)
    await key(blue, 'e')
    await both((q) => worn(q) === kind && !loose(q, kind), 'wear ' + kind)
  }
  await hatRecipe('wolfHat', 'Wolfskin hat')
  assert.equal(blue.p.pack[0].kind, 'axe')
  await both((q) => q.s.players[blue.id].hp === 200, 'double health on both clients')
  await blue.page.locator('#belt').filter({ hasText: '2× max health' }).waitFor()
  await sleep(1100)
  await shot(blue, 'wolf-hat')
  console.log(
    '✓ Red shot the wolf. Blue chopped it, made a wolfskin hat and equipped it for 200 HP.',
  )

  await near(blue, bone, 1.3)
  await prompt(blue, 'Pick up Bone')
  await key(blue, 'e')
  await both((q) => q.s.players[blue.id].hand?.id === bone.item.id, 'carry bone')
  await near(blue, bench)
  await prompt(blue, 'Workbench')
  await shot(blue, 'bone')
  await key(blue, 'e')
  await blue.page.click('[data-family=Weapons]')
  const craft = blue.page.locator('[data-craft=boneKnife]:enabled')
  await craft.waitFor({ timeout: 4000 })
  await shot(blue, 'recipe')
  await craft.click()
  await both((q) => q.s.players[blue.id].hand?.kind === 'boneKnife', 'craft knife')
  assert.equal(blue.p.hand.id, bone.item.id)
  await blue.page.locator('#modal').waitFor({ state: 'hidden' })
  await near(blue, { x: 5, z: 6 })
  room.change((s) => {
    id = spawnEnemy(s, 'wolf', { x: 5, z: 6 }, 9000).id
  })
  const enemy = (q) => q.s.enemies.find((e) => e.id === id)
  await both((q) => enemy(q)?.hp === 92, 'second wolf')
  await shot(blue, 'bone-knife')
  await key(blue, 'c')
  await both((q) => enemy(q)?.hp === 84, 'eight damage')
  await until(() => enemy(red).z < 5, 2500, 'knife knockback')
  room.change((s) => {
    s.enemies = s.enemies.filter((e) => e.id !== id)
  })
  console.log('✓ Blue crafted the bone into a knife, hit for eight and pushed the next wolf back.')

  const portrait = async (name) => {
    room.pose(0, 0, 17.25)
    room.pose(1, 1.24, 16.45, -2.64)
    await sleep(240)
    await Promise.all([look(red, 0), look(blue, -2.64)])
    await sleep(680)
    const style = await red.page.addStyleTag({
      content: 'body > :not(#yard) { visibility: hidden !important }',
    })
    await shot(red, name)
    await style.evaluate((el) => el.remove())
  }
  await portrait('wolf-portrait')
  const bird = crowRoosts[2]
  await near(red, bird, 6)
  room.nextStep((s) => {
    s.crows = [perched(2)]
  })
  await until(() => red.s.crows.length === 1, 2500, 'perched crow')
  await key(red, 'c')
  const fallen = (q) => q.s.corpses.find((b) => b.kind === 'crow')
  await both((q) => !q.s.crows.length && fallen(q), 'falling crow')
  await near(blue, fallen(blue), 1.45)
  await prompt(blue, 'Pick up crow body')
  await sleep(490)
  await shot(blue, 'crow')
  await key(blue, 'e')
  await both(
    (q) => !fallen(q) && worn(q) === 'wolfHat' && q.s.players[blue.id].hand?.kind === 'crowBody',
    'carry crow',
  )
  assert(blue.p.pack.some((k) => k?.kind === 'boneKnife'))
  await shot(blue, 'carrying-crow')
  await hatRecipe('crowHat', 'Fancy crow hat')
  await both((q) => loose(q, 'wolfHat')?.item.id === head.item.id, 'wolfskin landed on the ground')
  await blue.page.locator('#belt').filter({ hasText: 'Jump for pinecones' }).waitFor()
  await sleep(1100)
  await shot(blue, 'crow-hat')
  await portrait('crow-portrait')
  await near(red, loose(red, 'wolfHat'), 1.2)
  await prompt(red, 'Wear Wolfskin hat')
  await key(red, 'e')
  await both(
    (q) => worn(q, red) === 'wolfHat' && worn(q) === 'crowHat' && !loose(q, 'wolfHat'),
    'two hats',
  )
  assert.equal(red.p.hand.kind, 'shotgun')
  console.log(
    '✓ Blue crafted the crow hat. Red picked up the dropped wolfskin without putting down the shotgun.',
  )
  await portrait('both-hats')

  const branch = patches.find((p) => p.item === 'cone' && p.high === 1)
  await near(blue, branch)
  await prompt(blue, 'Jump for pinecones')
  await key(blue, 'Space')
  await until(() => blue.p.y >= tune.liftHeight, 1500, 'crow hat high jump')
  await key(blue, 'e')
  await both(
    (q) =>
      q.s.players[blue.id].hand?.items?.[0] === 'cone' &&
      q.s.patches[branch.id] === branch.capacity - 1,
    'guest picked a pinecone with the crow hat',
  )
  await key(blue, 'x')
  await both((q) => !q.s.players[blue.id].hand, 'drop the pinecone')
  console.log('✓ Blue jumped for a pinecone with the crow hat and both peers saw the pickup.')

  // A normal shotgun hit earns the crown and replaces the guest's hat.
  await near(blue, { x: 6, z: 6 }, 4.5)
  room.change((s, [, b]) => {
    b.hand = { kind: 'shotgun', id: ++s.serial }
    const bear = spawnEnemy(s, 'bear', { x: 6, z: 6 }, 9000)
    bear.hp = 54
    id = bear.id
  })
  await both((q) => enemy(q)?.hp === 54 && q.s.players[blue.id].hand?.kind === 'shotgun', 'bear')
  await key(blue, 'c')
  await both(
    (q) => body(q)?.kind === 'bear' && worn(q) === 'bearCrown' && loose(q, 'crowHat'),
    'guest earned a crown and dropped the crow hat',
  )
  await blue.page.locator('#belt').filter({ hasText: '+1 carry capacity' }).waitFor()
  await sleep(1100)
  await shot(blue, 'bear-crown')
  await near(red, loose(red, 'crowHat'), 1.2)
  await prompt(red, 'Wear Fancy crow hat')
  await key(red, 'e')
  await both(
    (q) => worn(q, red) === 'crowHat' && worn(q) === 'bearCrown' && loose(q, 'wolfHat'),
    'crow hat handed to Red',
  )
  assert.equal(loose(red, 'wolfHat').item.id, head.item.id)
  console.log('✓ Blue earned the crown and handed the crow hat on to Red.')
  assert.deepEqual(d.errors, [])
} catch (error) {
  console.error(error)
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
