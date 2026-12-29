import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, key, look, ready, shot, sleep, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowRoosts, perched } from '../src/game/crows.ts'
import { crownFor } from '../src/game/world.ts'
import { bench } from '../src/game/yard.ts'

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
  await ready(d.crew)
  room.advance(15000)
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
    ['meat', 'bone', 'wolfHat'],
  )
  assert.deepEqual(red.s.dropped, loot)
  const [, bone, hat] = loot
  await sleep(680)
  await shot(red, 'drops')
  await near(blue, hat, 1.3)
  await prompt(blue, 'Pick up Wolfskin hat')
  await shot(blue, 'wolfskin')
  await key(blue, 'e')
  const worn = (q) => crownFor(q.s, q.s.players[blue.id])?.kind
  await both((q) => worn(q) === 'wolfHat' && q.s.dropped.length === 2, 'wear wolfskin')
  assert.equal(blue.p.hand.kind, 'axe')
  await sleep(1100)
  await shot(blue, 'wolf-hat')
  console.log('✓ Red shot the wolf. Blue chopped it, put on its wolfskin and kept the axe.')

  await near(blue, bone, 1.3)
  await prompt(blue, 'Pick up Bone')
  await key(blue, 'e')
  await both((q) => q.s.players[blue.id].hand?.id === bone.item.id, 'carry bone')
  await near(blue, bench)
  await prompt(blue, 'Workbench')
  await blue.page.locator('#lesson').filter({ hasText: 'bone knife' }).waitFor({ timeout: 3000 })
  await shot(blue, 'bone')
  await key(blue, 'e')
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
  await prompt(blue, 'Pick up dead crow')
  await sleep(490)
  await shot(blue, 'crow')
  await key(blue, 'e')
  await both((q) => !fallen(q) && worn(q) === 'crowHat', 'replace wolfskin')
  assert.equal(blue.p.hand.kind, 'boneKnife')
  await sleep(1100)
  await shot(blue, 'crow-hat')
  await portrait('crow-portrait')
  console.log('✓ Both elves saw the dead crow turn into a fancy hat in place of the wolfskin.')
  assert.deepEqual(d.errors, [])
} catch (error) {
  console.error(error)
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
