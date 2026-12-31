import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  driver,
  key,
  keys,
  look,
  phase,
  ready,
  shot,
  sleep,
  target,
  until,
} from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { tune } from '../src/game/rules.ts'
import { indoors, doorstep, porchBell, beds, entry, loftX } from '../src/game/interior.ts'
import { chest, berry, patches, mill, wrap, wood, snowPile, snackbar } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
const t = game.room
try {
  const [a, b] = await d.pair(1440, 900)
  await b.page.emulateMedia({ reducedMotion: 'reduce' })
  await ready(d.crew)
  const ice = patches.find((site) => site.item === 'ice' && a.s.patches[site.id])
  for (const [player, site] of [
    [a, { ...berry, item: 'berry' }],
    [b, ice],
  ]) {
    t.pose(player.i, site.x, site.z + 1.65)
    await sleep(600)
    await look(player, 0)
    await key(player, 'e')
    await agree(
      d.crew,
      (q) => q.s.players[player.id].hand?.items?.[0] === site.item,
      3000,
      'gather ' + site.item,
    )
  }
  await key(a, 'm')
  await a.page.locator('[data-pin="kitchen"]').waitFor()
  assert.match(await a.page.locator('[data-pin="kitchen"]').innerText(), /Snack bar/)
  assert.match(await a.page.locator('[data-pin="cabin"]').innerText(), /Cabin/)
  await shot(a, 'map')
  await a.page.locator('[data-pin="kitchen"]').click()
  t.pose(0, snackbar.x - 0.53, snackbar.z + 1.74)
  await sleep(800)
  await look(a, 0)
  await a.page.locator('#prompt').filter({ hasText: 'Snack bar' }).waitFor()
  await shot(a, 'worktop')
  await key(a, 'e')
  const craft = a.page.locator('[data-craft=popsicle]')
  await craft.waitFor()
  await a.page.getByRole('heading', { name: 'Ice cream cone', exact: true }).waitFor()
  assert.match(await a.page.locator('.kitchen').innerText(), /\+60% speed · 30 seconds/)
  assert(await craft.isDisabled())
  assert(await a.page.locator('[data-craft=handJam]').isDisabled())
  assert(await a.page.locator('[data-craft=cocktail]').isDisabled())
  assert.match(await a.page.locator('.kitchen').innerText(), /Need 1 icicle/)
  await shot(a, 'missing')
  // The guest rings with an icicle in hand. The cook hears it from the Snack bar.
  t.pose(1, porchBell.x, porchBell.z + 1.9)
  await until(() => target(b.p, b.s)?.kind === 'bell', 3000, 'bell by the porch')
  await key(b, 'e')
  await agree(d.crew, (q) => q.s.cabinBellAt > 0, 3000, 'shared porch bell')
  await Promise.all(
    d.crew.map(({ page }) =>
      page.waitForFunction(() => window.playing('cabin-bell')?.rms > 0.01, null, { timeout: 3500 }),
    ),
  )
  t.pose(1, snackbar.x + 0.53, snackbar.z + 1.74)
  await sleep(600)
  await look(b, 0)
  await a.page.waitForFunction(() => !document.querySelector('[data-craft=popsicle]').disabled)
  await shot(a, 'menu')
  await craft.click()
  await agree(d.crew, (q) => q.s.players[a.id].hand?.kind === 'popsicle', 4000, 'craft')
  const id = a.p.hand.id
  await a.page.locator('#modal').waitFor({ state: 'hidden' })
  await sleep(400)
  const landed = () =>
    agree(d.crew, (q) => target(q.p, q.s)?.drop?.item.id === id, 3000, 'both can retrieve it')
  await key(a, 'x')
  await landed()
  await shot(a, 'dropped')
  // Both elves can retrieve a serving dropped in front of the counter.
  await key(b, 'e')
  await agree(d.crew, (q) => q.s.players[b.id].hand?.id === id, 3000, 'guest pick up')
  await key(b, 'x')
  await landed()
  await a.page.locator('#prompt').filter({ hasText: 'Pick up Berry popsicle' }).waitFor()
  await key(a, 'e')
  await agree(d.crew, (q) => q.s.players[a.id].hand?.id === id, 3000, 'host pick up')
  await shot(b, 'shared-counter')
  t.pose(0, doorstep.x, doorstep.z)
  await sleep(800)
  await look(a, 0)
  await shot(a, 'porch')
  await key(a, 'e')
  await agree(d.crew, (q) => indoors(q.s.players[a.id]), 4000, 'enter cabin with snack')
  assert(!indoors(b.p))
  assert(Math.abs(a.p.z - entry.z) < 0.01)
  await a.page.locator('#labels .bunk').filter({ hasText: 'Your bed' }).waitFor()
  // Holding W through the door transition still resumes movement on reveal.
  await sleep(280)
  await keys(a, 'w')
  await until(() => a.p.z < 1.06, 3400, 'walk up the runner')
  await keys(a)
  await sleep(400)
  assert.equal(target(a.p, a.s)?.kind, 'eat')
  await key(a, 'Tab')
  // With no indoor station, Tab opens the map instead of the recipe menu.
  await a.page.locator('[data-pin="cabin"]').waitFor()
  assert.equal(await a.page.locator('[data-craft]').count(), 0)
  await key(a, 'x')
  await a.page.locator('#modal').waitFor({ state: 'hidden' })
  await sleep(300)
  await shot(a, 'cabin')
  // The chime crosses the cabin boundary even when the players cannot hear each other's voices.
  const lastBell = a.s.cabinBellAt
  t.pose(1, porchBell.x, porchBell.z + 1.9)
  await until(() => target(b.p, b.s)?.kind === 'bell', 3000, 'another bell pull')
  await key(b, 'e')
  await agree(d.crew, (q) => q.s.cabinBellAt > lastBell, 3000, 'indoor chime')
  await a.page.waitForFunction(() => window.playing('cabin-bell')?.rms > 0.01, null, { timeout: 3500 })
  assert(indoors(a.p) && !indoors(b.p))
  t.pose(1, doorstep.x, doorstep.z)
  await sleep(600)
  await look(b, 0)
  await key(b, 'e')
  await agree(d.crew, (q) => indoors(q.s.players[b.id]), 4000, 'second arrival')
  await sleep(1800)
  await keys(b, 'a')
  await until(() => b.p.x < loftX - 1.2, 2800, 'clear the aisle')
  await keys(b)
  await keys(a, 's')
  await until(() => a.p.z > 2.15, 3000, 'carry')
  await keys(a)
  await sleep(300)
  await shot(a, 'carry')
  await shot(b, 'shared')
  assert.equal(b.p.hand, null)
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [1920, 810],
    [1440, 900],
  ]) {
    await a.page.setViewportSize({ width, height })
    await sleep(300)
    await shot(a, 'carry-' + width)
  }
  await keys(a, 's')
  await until(() => a.p.z > 4.3, 3000, 'near the end of the runner')
  await keys(a)
  await sleep(260)
  await shot(a, 'mat')
  await keys(a, 's')
  await agree(d.crew, (q) => !indoors(q.s.players[a.id]), 4000, 'return')
  await keys(a)
  await sleep(1900)
  await shot(a, 'yard')
  t.pose(0, chest.x, chest.z + 1.8)
  await sleep(700)
  await look(a, 0)
  await key(a, 'e')
  await agree(d.crew, (q) => q.s.shelf.some((i) => i.id === id), 4000, 'stored')
  await key(a, 'e')
  await a.page.locator('[data-take="' + id + '"]').click()
  await until(() => a.p.hand?.id === id)
  await a.page.locator('#modal').waitFor({ state: 'hidden' })
  t.pose(0, 0, 0)
  await sleep(750)
  await key(a, 'e')
  await agree(
    d.crew,
    (q) => q.s.players[a.id].swiftUntil > q.s.now && !q.s.players[a.id].hand,
    4000,
    'eaten',
  )
  await keys(a, 's')
  await until(() => Math.hypot(a.p.vx, a.p.vz) > 8.9, 3000, '60% faster run')
  await shot(a, 'boost')
  await keys(a)
  assert.equal(b.p.swiftUntil, 0)
  await a.page.locator('#belt .swift').filter({ hasText: '+60%' }).waitFor()
  t.advance(27000)
  await until(() => a.s.now >= a.p.swiftUntil, 6000, 'boost ends')
  await a.page.locator('#belt .swift').waitFor({ state: 'hidden' })
  await keys(a, 'w')
  await until(() => Math.hypot(a.p.vx, a.p.vz) > 5.5, 3000, 'ordinary running')
  assert(Math.hypot(a.p.vx, a.p.vz) <= 5.61)
  await keys(a)
  console.log(
    'Two elves gathered, shared the Snack bar, crafted, dropped, stored and ate one popsicle. Boost expired at normal speed.',
  )
  const near = async (player, position, dz = 1.72) => {
    t.pose(player.i, position.x, position.z + dz, player.p.yaw)
    await sleep(590)
    await look(player, 0)
  }
  const prompt = (player, label) =>
    player.page
      .locator('#prompt')
      .filter({ hasText: label })
      .waitFor({ state: 'visible', timeout: 8000 })
  const together = (fn, why) => agree(d.crew, fn, 4000, why)

  // A killing blow leaves the wolf intact. Take a separate swing for the cut.
  await near(a, { x: 0, z: 6 }, 4.5)
  t.change((s, [red]) => {
    red.hand = { kind: 'shotgun', id: ++s.serial }
    red.pack[0] = { kind: 'axe', id: ++s.serial }
    const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 6 }, 9000)
    wolf.hp = 20
    s.stock.berry = 4
    s.stock.cone = 1
    s.stock.wood = 2
    s.patches.wood = 10
  })
  await together(
    (q) => q.s.players[a.id].hand?.kind === 'shotgun' && q.s.enemies.some((e) => e.kind === 'wolf'),
    'wolf',
  )
  await sleep(380)
  await key(a, 'c')
  const cuts = (q) => q.s.dropped.filter((d) => d.item.kind === 'meat')
  const wolf = (q) => q.s.corpses.find((c) => c.kind === 'wolf')
  await together((q) => wolf(q) && !cuts(q).length, 'intact wolf')
  await sleep(550)
  await shot(a, 'fallen-wolf')
  await near(a, wolf(a))
  await key(a, '1')
  await prompt(a, 'Chop wolf carcass')
  await key(a, 'c')
  await together((q) => cuts(q).length === 1, 'one cut per wolf')
  const meat = cuts(a)[0],
    serial = meat.item.id
  await near(a, meat, 1.28)
  await prompt(a, 'Pick up Wolf meat')
  await key(a, 'e')
  await together((q) => q.s.players[a.id].hand?.id === serial && !cuts(q).length, 'harvest')
  await shot(a, 'wolf-meat')
  await near(a, chest)
  await prompt(a, 'Store Wolf meat')
  await key(a, 'e')
  await together((q) => q.s.shelf.some((item) => item.id === serial), 'meat stored')

  await near(a, { x: 6, z: 6 }, 4.5)
  t.change((s, [red]) => {
    red.hand = { kind: 'shotgun', id: ++s.serial }
    red.pack[0] = { kind: 'sword', id: ++s.serial }
    const bear = spawnEnemy(s, 'bear', { x: 6, z: 6 }, 9000)
    bear.yaw = Math.PI
    bear.hp = 20
  })
  await together((q) => q.s.enemies.some((e) => e.kind === 'bear' && e.hp === 20), 'bear')
  await sleep(500)
  await shot(a, 'bear')
  await key(a, 'c')
  const steaks = (q) => q.s.dropped.filter((d) => d.item.kind === 'bearMeat')
  const fallen = (q) => q.s.corpses.find((c) => c.kind === 'bear')
  await together((q) => fallen(q) && !steaks(q).length, 'intact bear')
  const bear = fallen(a).id
  const crowned = (q) => q.s.crowns[bear]?.by === a.id
  await together(crowned, 'both peers credit Red with the crown')
  await sleep(1120)
  await a.page.locator('#note').filter({ hasText: 'The bear’s crown is yours!' }).waitFor()
  await shot(a, 'crowned')
  await near(a, fallen(a))
  await key(a, '1')
  await prompt(a, 'Chop bear carcass')
  await key(a, 'c')
  await together((q) => steaks(q).length === 1, 'one cut per bear')
  const steak = steaks(a)[0]
  await near(a, steak, 1.28)
  await prompt(a, 'Pick up Bear meat')
  await key(a, 'e')
  await together((q) => q.s.players[a.id].hand?.id === bear && !steaks(q).length, 'bear meat')
  await shot(a, 'bear-meat')
  await near(a, chest)
  await prompt(a, 'Store Bear meat')
  await key(a, 'e')
  await together((q) => q.s.shelf.some((item) => item.id === bear), 'bear meat stored')

  // Blue returns to the Snack bar. A single click spends the meat on
  // the shared shelf. Red keeps the normal four-piece limit.
  await keys(b, 's')
  await together((q) => !indoors(q.s.players[b.id]), 'guest exits')
  await keys(b)
  await sleep(1810)
  await near(b, snackbar)
  t.change((s, [, blue]) => {
    s.stock.wisp = 1
    s.stock.berry = 6
    blue.hp = 32
    blue.hitAt = s.now
  })
  await together((q) => q.s.players[b.id].hp === 32, 'injury')
  await prompt(b, 'Snack bar')
  await key(b, 'e')
  const jam = b.page.locator('[data-craft=handJam]:enabled')
  await jam.waitFor()
  assert.match(await b.page.locator('.kitchen').innerText(), /Restore 50% health/)
  assert.equal(await b.page.locator('.kitchen [data-craft]').count(), 6)
  await shot(b, 'six-recipes')
  await jam.click()
  await together(
    (q) => !q.s.stock.wisp && q.s.stock.berry === 5 && q.s.players[b.id].hand?.kind === 'handJam',
    'one berry and one wisp for Hand Jam',
  )
  await prompt(b, 'Eat hand jam')
  await sleep(260)
  await shot(b, 'hand-jam')
  await key(b, 'e')
  await together(
    (q) => q.s.players[b.id].hp === 82 && !q.s.players[b.id].hand,
    'guest heals for 50',
  )
  await sleep(450)
  await shot(b, 'healed')
  console.log('Both players saw the guest heal from 32 to 82 with Hand Jam.')
  t.change((s) => {
    s.stock.berry += 2
    s.stock.ice += 2
    s.stock.wisp = 4
  })
  await prompt(b, 'Snack bar')
  await key(b, 'e')
  await b.page.locator('[data-craft=cocktail]:enabled').click()
  await together(
    (q) => !q.s.stock.wisp && q.s.stock.berry === 5 && q.s.players[b.id].hand?.kind === 'cocktail',
    'craft a cocktail',
  )
  await prompt(b, 'Drink wisp cocktail')
  await shot(b, 'cocktail')
  await key(b, 'e')
  await together(
    (q) => q.s.players[b.id].cocktailUntil > q.s.now + 55_000 && !q.s.players[a.id].cocktailUntil,
    'only the guest gets the weapon bonus',
  )
  await b.page.locator('#belt').filter({ hasText: '+50% damage' }).waitFor()
  await shot(b, 'damage-boost')
  await prompt(b, 'Snack bar')
  await key(b, 'e')
  await b.page.locator('[data-craft=hotdog]:enabled').click()
  await together(
    (q) =>
      !q.s.shelf.some((item) => item.id === serial) && q.s.players[b.id].hand?.kind === 'hotdog',
    'cook hotdog',
  )
  await prompt(b, 'Eat hotdog')
  await sleep(300)
  await key(b, 'e')
  await together(
    (q) => q.s.players[b.id].jumpUntil > q.s.now + 56000 && !q.s.players[b.id].strongUntil,
    'hotdog high jump',
  )
  await prompt(b, 'Snack bar')
  await key(b, 'e')
  await b.page.locator('[data-craft=bearrito]:enabled').click()
  await together(
    (q) =>
      !q.s.shelf.some((item) => item.id === bear) &&
      q.s.stock.berry === 4 &&
      q.s.players[b.id].hand?.kind === 'bearrito',
    'cook one bear meat and one berry',
  )
  await prompt(b, 'Eat bearrito')
  await sleep(450)
  await shot(b, 'bearrito')
  await key(b, 'e')
  await together(
    (q) => q.s.players[b.id].strongUntil > q.s.now + 56000 && !q.s.players[a.id].strongUntil,
    'strength',
  )
  await near(b, wood)
  for (let n = 1; n <= 8; n++) {
    await key(b, 'e')
    await until(() => b.p.hand?.items?.length === n, 2500, 'pick up wood ' + n)
    await sleep(130)
  }
  await together((q) => q.s.players[b.id].hand?.items?.length === 8, 'carry eight')
  await shot(b, 'strength')
  await near(b, chest)
  await key(b, 'e')
  await together((q) => q.s.stock.wood === 10, 'unload eight')
  await near(
    b,
    patches.find((p) => p.item === 'cone' && p.high === 1),
  )
  await prompt(b, 'Jump for pinecones')
  await shot(b, 'jump-hint')
  await key(b, 'Space')
  await until(() => b.p.y >= tune.liftHeight, 1500, 'reach the cones alone')
  await key(b, 'e')
  await together((q) => q.s.players[b.id].hand?.items?.[0] === 'cone', 'solo pinecone')
  await shot(b, 'solo-cone')

  await near(a, snowPile, 1.49)
  await prompt(a, 'Pick up snowball')
  await key(a, 'e')
  await together((q) => q.s.players[a.id].hand?.kind === 'snowball', 'collect snowball')
  await near(a, snackbar)
  await prompt(a, 'Snack bar')
  await key(a, 'e')
  await a.page.locator('[data-craft=iceCream]:enabled').click()
  await together(
    (q) => q.s.players[a.id].hand?.kind === 'iceCream' && !q.s.stock.berry && !q.s.stock.cone,
    'make ice cream cone',
  )
  await prompt(a, 'Eat ice cream cone')
  await shot(a, 'ice-cream-cone')
  await key(a, 'e')
  await together(
    (q) => q.s.players[a.id].quickUntil > q.s.now + 26000 && !q.s.players[b.id].quickUntil,
    'double speed',
  )
  await near(a, mill)
  await key(a, 'e')
  await a.page.locator('[data-queue=car]').click()
  await together((q) => q.s.mill.running?.duration === 5500, '5.5 second car')
  await shot(a, 'fast-mill')
  await prompt(a, 'Take Wooden car')
  await key(a, 'e')
  await together((q) => q.s.players[a.id].hand?.kind === 'car', 'take fast car')
  await near(a, wrap)
  await key(a, 'e')
  await together((q) => q.s.fold?.duration === 1600, '1.6 second wrap')
  await shot(a, 'fast-wrap')
  await together((q) => q.s.players[a.id].hand?.wrap === 'basic', 'wrapped')
  console.log(
    'Bear crown, both meats, high jump, solo pinecone, eight-piece stack and double-speed crafting passed.',
  )

  // Both workers must see the guest get in, get back out and climb in
  // again. Only the last player in bed can trigger the early scorecard.
  async function toBed(player) {
    await near(player, doorstep, 0)
    await prompt(player, 'Enter cabin')
    await key(player, 'e')
    await together((q) => indoors(q.s.players[player.id]), 'bedtime')
    await sleep(1650)
    await keys(player, 'w')
    await until(() => player.p.z <= beds[player.i].z + 0.6, 5200, 'walk to the window')
    await keys(player, player.i ? 'd' : 'a')
    await until(() => target(player.p, player.s)?.kind === 'bed', 2500, 'approach own bed')
    await keys(player)
    await prompt(player, 'Go to bed')
  }
  await toBed(b)
  await shot(b, 'bed')
  assert(b.s.deadline - b.s.now > 10_000)
  await key(b, 'e')
  await together(
    (q) => q.s.phase === 'working' && q.s.players[b.id].sleepRound === q.s.round,
    'guest sleeps',
  )
  await prompt(b, 'Get out of bed')
  await prompt(b, '1 of 2 in bed')
  assert.doesNotMatch(await b.page.innerText('#held'), /Drop/)
  await shot(b, 'asleep')
  await key(b, 'e')
  await together((q) => q.s.phase === 'working' && !q.s.players[b.id].sleepRound, 'guest wakes')
  await prompt(b, 'Go to bed')
  await toBed(a)
  await key(a, 'e')
  await together((q) => q.s.players[a.id].sleepRound === q.s.round, 'host waits in bed')
  await prompt(b, '1 of 2 in bed')
  await shot(b, 'last-awake')
  await key(b, 'e')
  await phase(d.crew, 'tally')
  await together((q) => q.s.bedtime && q.s.tally?.made === 1, 'same early score')
  await sleep(710)
  await shot(a, 'blackout')
  await sleep(1950)
  await shot(b, 'early-tally')
  const heard = await a.page.evaluate(() => window.readCues())
  const doors = heard.filter((e) => e.name === 'door')
  assert(doors.length >= 4 && doors.every((e) => e.seconds >= 1.5))
  const steps = heard.filter((e) => e.name === 'floor')
  assert(steps.length > 2 && new Set(steps.map((e) => e.offset)).size >= 2)
  assert(heard.some((e) => e.name === 'bell'))
  console.log(
    'Guest bedtime and Web Audio cues verified.',
    doors.length,
    'door swings,',
    steps.length,
    'wooden footsteps.',
  )

  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'snowflake')
  await b.page.waitForSelector('[data-ready]')
  await sleep(500)
  await shot(b, 'dream')
  await Promise.all(d.crew.map((q) => q.page.click('[data-ready]')))
  await phase(d.crew, 'working')
  await agree(d.crew, (q) => !indoors(q.p) && q.s.day === 2, 3000, 'dawn')
  await together(crowned, 'Red keeps the crown through the night')
  await sleep(640)
  await shot(a, 'crowned-dawn')
  await shot(b, 'dawn')

  // Miss the final order and cook at the same counter with Santa in the yard.
  t.change((s) => {
    s.day = s.days
    s.orders = [{ day: s.days, kind: 'car', qty: 1, done: 0 }]
  })
  t.advance(t.s.deadline - t.s.now + 10)
  await phase(d.crew, 'tally')
  t.advance(t.s.deadline - t.s.now + 10)
  await phase(d.crew, 'siege')
  t.change((s, [red]) => {
    red.hand = null
    s.stock.berry = s.stock.ice = 1
  })
  await near(a, snackbar)
  await prompt(a, 'Snack bar')
  await shot(a, 'siege-worktop')
  await key(a, 'e')
  await a.page.getByRole('heading', { name: 'Snack bar', exact: true }).waitFor()
  await a.page.getByRole('heading', { name: 'Snack bar supplies', exact: true }).waitFor()
  await shot(a, 'siege-menu')
  await craft.click()
  await together(
    (q) =>
      q.s.phase === 'siege' &&
      q.s.players[a.id].hand?.kind === 'popsicle' &&
      !q.s.stock.ice &&
      !q.s.stock.berry,
    'cook during the siege',
  )
  await prompt(a, 'Eat berry popsicle')
  await until(() => a.s.now - a.p.useAt >= tune.pickDelay)
  await key(a, 'e')
  await together(
    (q) => q.s.players[a.id].swiftUntil > q.s.now && !q.s.players[a.id].hand,
    'eat during the siege',
  )
  await key(a, 'm')
  await a.page.locator('.order-book').filter({ hasText: 'cook at the Snack bar' }).waitFor()
  assert.match(await a.page.locator('[data-pin="kitchen"]').innerText(), /Snack bar/)
  await shot(a, 'siege-map')
  assert.deepEqual(d.errors, [])
} catch (e) {
  await d.debug()
  throw e
} finally {
  await d.browser.close()
  await game.close()
}
