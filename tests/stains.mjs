import { browserGame } from './browser-game.mjs'
// Check the mark on actual snow. The count uses a fixed patch of the
// Blue camera after both elves have stepped out of the landing zone.
import sharp from 'sharp'
import {
  driver,
  ready,
  shot,
  shots,
  save,
  sleep,
  until,
  agree,
  gpu,
  look,
  key,
  bearing,
  dist,
  phase,
  assert,
} from './driver.mjs'
import { hurt } from '../src/game/damage.ts'
import { angelDuration } from '../src/game/snow-angel.ts'
import { tune } from '../src/game/rules.ts'
const game = await browserGame({ staged: true })
const low = process.env.GRAPHICS_LOW === '1'
const d = await driver(game)
try {
  const [red, blue] = await d.pair()
  const t = game.room
  const report = {
    mode: 'stains',
    clock: 'isolated fixture',
    view: await gpu(blue),
    errors: d.errors,
    snow: {},
  }
  await ready(d.crew)
  await Promise.all(d.crew.map((a) => key(a, 'j')))
  const pose = async (a, x, z, target = 0) => {
    t.pose(a.i, x, z, target)
    await until(() => dist(a.p, { x, z }) < 0.25)
    await sleep(230)
    await look(a, typeof target === 'number' ? target : bearing(a.p, target))
  }
  const snow = async (name) => {
    await Promise.all([pose(red, 13.56, 6), pose(blue, 0, 11.77)])
    await sleep(891)
    const pixel = await shot(blue, name)
    const rgb = await sharp(pixel)
      .extract({ left: 345, top: 385, width: 590, height: 195 })
      .removeAlpha()
      .raw()
      .toBuffer()
    let count = 0
    for (let i = 0; i < rgb.length; i += 3) {
      const r = rgb[i],
        g = rgb[i + 1],
        b = rgb[i + 2]
      // Low graphics blends the smaller stain texture with pale snow.
      // Measure red contrast there, excluding the elf's gold trim.
      if (
        low
          ? r > b + 40 && b >= g
          : r > 57 && g < 73 && b < 93 && r > 1.74 * g && r > 1.39 * b && b > 1.18 * g
      )
        count++
    }
    report.snow[name] = count
    console.log(name, count)
    return count
  }
  const clean = await snow('before')
  assert(clean < 100)
  t.change((s, [a]) => {
    a.hand = { kind: 'shotgun', id: ++s.serial }
  })
  await Promise.all([pose(red, 0, 4.05, Math.PI), pose(blue, 0, 7.76)])
  await sleep(430)
  await key(red, 'c')
  await agree(d.crew, (a) => a.s.players[blue.p.id].hp === 75 && a.s.blood.length === 1)
  await sleep(232)
  await shots(d.crew, 'spray')
  assert.deepEqual(red.s.blood, blue.s.blood)
  const mark = await snow('stained')
  assert(mark - clean > 800)
  const difference = mark - clean
  const visible = (n) =>
    assert(
      n - clean > difference * 0.8 && n - clean < difference * 1.21,
      'missing or duplicated stain',
    )
  // WebGL restore has to re-populate the initially empty track target.
  blue.forcingLoss = true
  await blue.page.evaluate(() => {
    window.loss = document
      .querySelector('#yard')
      .getContext('webgl2')
      .getExtension('WEBGL_lose_context')
    window.loss.loseContext()
  })
  await blue.page.waitForSelector('#interrupted:visible')
  await sleep(570)
  await blue.page.evaluate(() => window.loss.restoreContext())
  await blue.page.waitForSelector('#interrupted', { state: 'hidden', timeout: 10000 })
  blue.forcingLoss = false
  visible(await snow('restored'))
  // Sweep the same patch. Blue should see fresh snow inside Red's print
  // after Red moves away, with the splatter outside its wings still there.
  await pose(red, 0, 8.22)
  t.change((s, [p]) => hurt(s, p, p.hp, p, false))
  await agree(d.crew, (a) => !a.s.players[red.id].hp)
  await key(red, 'e')
  await agree(d.crew, (a) => a.s.players[red.id].activity?.kind === 'angel')
  const at = red.p.activity.at
  await until(() => blue.s.now >= at + angelDuration)
  t.change((s, [p]) => {
    p.hp = tune.maxHealth
  })
  const swept = await snow('snow-angel')
  assert(swept > clean + 120 && swept < mark - 300, 'the sweep should uncover fresh snow')
  const blueId = blue.p.id,
    deadline = red.s.deadline
  await key(blue, 'k')
  await blue.page.reload()
  await blue.page.waitForSelector('#play:visible', { timeout: 16000 })
  await agree(d.crew, (a) => a.s.players[blueId].connected && a.s.deadline === deadline)
  assert.equal(blue.p.id, blueId)
  await key(blue, 'j')
  await key(blue, 'h')
  await blue.page.getByRole('button', { name: 'Enable music' }).click()
  await blue.page.getByRole('button', { name: 'Mute music' }).waitFor()
  await key(blue, 'x')
  // The live motion stream does not replay old hits on a fresh connection.
  assert((await snow('rejoined')) < clean + 120)
  assert.equal(red.s.blood.length, 1)
  assert.deepEqual(blue.s.blood, [])
  // A saturated log can be crossed even when more than 128 attacks arrive
  // between two frames. Restore it to rule out an oversized stamp buffer.
  t.nextStep((s, [a, b]) => {
    for (let i = 0; i < tune.maxSpills + 22; i++) {
      b.hp = 100
      b.x = -6 + (i % 15) * 0.81
      b.z = 4 + Math.floor(i / 15) * 0.65
      hurt(s, b, 44, a)
    }
    b.hp = 100
  })
  await agree(d.crew, (a) => a.s.blood.length === tune.maxSpills)
  assert.deepEqual(red.s.blood, blue.s.blood)
  report.capacity = blue.s.blood.length
  await sleep(1320)
  const covered = await snow('saturated')
  assert(covered > mark * 2)
  // Reload at capacity. The active peer keeps its bounded log.
  await blue.page.reload()
  await blue.page.waitForSelector('#play:visible', { timeout: 16000 })
  await agree(d.crew, (a) => a.s.players[blueId].connected && a.s.deadline === deadline)
  assert.equal(blue.p.id, blueId)
  await key(blue, 'j')
  assert.equal(red.s.blood.length, tune.maxSpills)
  assert.deepEqual(blue.s.blood, [])
  assert((await snow('saturated-rejoined')) < clean + 120)
  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'tally')
  t.advance(tune.tally + 50)
  await phase(d.crew, 'snowflake')
  await red.page.click('[data-node=cane]')
  await red.page.click('[data-buy=cane]')
  await agree(d.crew, (a) => a.s.bank === 0)
  await Promise.all(d.crew.map((a) => a.page.click('[data-ready]')))
  await phase(d.crew, 'working')
  t.change((s) => {
    s.weather = 'sun'
  })
  assert(d.crew.every((a) => a.s.blood.length === 0))
  await sleep(961)
  assert((await snow('dawn')) < clean + 120)
  report.network = d.network()
  assert.deepEqual(d.errors, [])
  await save('stains', report)
  console.log('passed stains')
} catch (err) {
  console.error(err)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
