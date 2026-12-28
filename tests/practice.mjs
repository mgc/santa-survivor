import {
  arrowSpeed,
  bowHeight,
  bowOffset,
  drawTime,
  gravity,
  gripReach,
  neutralAngle,
  nockDistance,
  shaftLength,
} from '../src/game/bow.ts'
import { crowPosition } from '../src/game/crow-flight.ts'
import { elevation } from '../src/game/terrain.ts'
import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, fit, key, keys, look, shot, until } from './driver.mjs'
import { practiceKits, melee } from '../src/game/duel.ts'
import { weaponStats } from '../src/game/damage.ts'

const game = await browserGame({ practice: true })
const d = await driver(game, { audio: true })
try {
  const red = await d.open(game.url, 0)
  const page = red.page
  const menu = page.locator('.duel-menu')
  const selected = (kit) => menu.locator('[data-kit="' + kit + '"][aria-pressed=true]').waitFor()
  const stage = (name) => agree(d.crew, (a) => a.s.drill === name)
  const start = async () => {
    await key(red, 'Enter')
    await stage('live')
  }
  const reset = async () => {
    await key(red, 'r')
    await stage('ready')
  }
  async function soundsThrough(start, last) {
    const events = await page.waitForFunction(
      ([start, last]) => {
        const names = window
          .readCues()
          .slice(start)
          .map((s) => s.name)
        return names.includes(last) && names
      },
      [start, last],
      { timeout: 3000 },
    )
    return events.jsonValue()
  }
  async function checkArrow(start) {
    const sounds = await soundsThrough(start, 'arrow-hit')
    assert.deepEqual(
      sounds.filter((name) => ['bow', 'arrow-hit', 'wallop', 'step'].includes(name)),
      ['bow', 'arrow-hit'],
    )
  }

  await selected('axe')
  await key(red, 'l')
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement)
  await key(red, 'l')
  await page.waitForFunction(() => !document.fullscreenElement)
  await key(red, 'h')
  const pad = page.getByRole('switch', { name: 'Left-handed numpad' })
  await pad.click()
  await key(red, 'NumpadDecimal')
  await key(red, 'Numpad7')
  await selected('grenade')
  await key(red, 'Numpad4')
  await selected('mittens')
  await page.locator('.duel-actions').filter({ hasText: 'Num +' }).waitFor()
  await key(red, 'ArrowLeft')
  await page.locator('[data-foe=santa][aria-pressed=true]').waitFor()
  await key(red, 'NumpadEnter')
  await stage('live')
  await key(red, 'Numpad0')
  await until(() => red.p.y > 0)
  await reset()
  await selected('mittens')
  await key(red, 'h')
  await pad.click()
  await key(red, 'x')
  await page.locator('.duel-actions').filter({ hasText: 'WASD' }).waitFor()
  console.log('✓ Practice keeps its encounter and kit selection keys in numpad mode.')
  await page.click('[data-foe=bear]')
  await page.locator('[data-foe=bear][aria-pressed=true]').waitFor()
  assert.deepEqual([...practiceKits].sort(), [...Object.keys(weaponStats), 'mittens'].sort())
  const damage = {
    axe: 16,
    sword: 18,
    cane: 8,
    mittens: 2,
    bow: 48,
    shotgun: 54,
    grenade: 144,
    pickaxe: 14,
  }
  for (const [i, kit] of practiceKits.entries()) {
    await key(red, String(i + 1))
    await selected(kit)
    assert.equal(red.p.hand?.kind ?? 'mittens', kit)
    const controls = await page.innerText('.duel-actions')
    assert.equal(controls.includes('Guard'), melee(kit))
    if (kit === 'bow') await shot(red, 'practice-menu')
    await start()
    if (melee(kit) || kit === 'mittens') {
      await keys(red, 'w')
      await until(() => dist(red.p, red.s.enemies[0]) < 2)
      await keys(red)
    }
    const before = await page.evaluate(() => window.readCues().length)
    if (kit === 'shotgun') await page.mouse.click(640, 360)
    else if (kit === 'bow') {
      await page.keyboard.down('c')
      await until(() => red.p.drawing && red.s.now - red.p.drawing.at >= drawTime)
      await page.keyboard.up('c')
    } else await key(red, 'c')
    if (kit === 'grenade') {
      await until(() => red.s.grenades.some((g) => red.s.now >= g.releaseAt))
      assert.equal(red.p.hand, null)
      assert.equal(red.s.trial.score, 0)
      await shot(red, 'grenade-flight')
    }
    await until(() => red.s.trial.score > 0, 2000, kit + ' missed')
    assert.equal(red.s.trial.score, damage[kit])
    if (melee(kit)) {
      const sounds = await soundsThrough(before, 'wrap')
      assert(sounds.includes('cinder'))
      assert(!sounds.some((k) => ['chop', 'slap', 'wallop'].includes(k)))
    } else if (kit === 'bow' || kit === 'shotgun') {
      await page
        .locator('.duel-vitals small')
        .filter({ hasText: kit === 'bow' ? 'Nocking' : 'Reloading' })
        .waitFor()
      await shot(red, kit)
      if (kit === 'bow') {
        await checkArrow(before)
        await reset()
        await start()
        await look(red, 1.1, 190)
        const ground = await page.evaluate(() => window.readCues().length)
        await key(red, 'c')
        await checkArrow(ground)
        assert.equal(red.s.trial.score, 0)
        assert(Object.values(red.s.arrows).some((a) => a.impact && !a.impact.enemy))
        console.log('✓ One arrow impact after each release on the bear and on snow')
      }
    } else if (kit === 'grenade') {
      assert.equal(red.p.hand, null)
      await stage('won')
      await selected('grenade')
      await start()
      assert.equal(red.p.hand.kind, 'grenade')
      // Throw wide. The spare pair of mittens should be usable until reset.
      await look(red, 1.1)
      await key(red, 'c')
      await until(() => !red.p.hand && !red.s.grenades.length)
      assert(red.s.flashes.some((f) => f.kind === 'blast'))
      assert.equal(red.s.trial.score, 0)
      await page.locator('.duel-actions').filter({ hasText: 'Slap' }).waitFor()
    } else {
      await page.locator('.duel-cue').filter({ hasText: '−2' }).waitFor()
    }
    await reset()
    await selected(kit)
    assert.equal(red.p.hand?.kind ?? 'mittens', kit)
    console.log('✓', kit, damage[kit], 'damage, restored on reset')
  }

  const blue = await d.open(await d.invite(red), 1)
  await page.click('[data-kit=bow]')
  await blue.page.click('[data-kit=shotgun]')
  const geared = (a) =>
    a.s.players[red.p.id].hand?.kind === 'bow' && a.s.players[blue.p.id].hand?.kind === 'shotgun'
  await agree(d.crew, geared)
  await key(blue, 'ArrowRight')
  await agree(d.crew, (a) => a.s.trial.kind === 'minion' && geared(a))
  await start()
  await key(red, '8')
  await page.keyboard.down('c')
  await until(() => red.p.drawing && red.s.now - red.p.drawing.at >= 650)
  await page.keyboard.up('c')
  await agree(d.crew, (a) => geared(a) && a.s.enemies[0]?.hp < 48 && a.s.enemies[0]?.hp > 0)
  await key(blue, 'c')
  await stage('won')
  await reset()
  await agree(d.crew, geared)
  console.log(
    '✓ Two different loadouts survived changing encounter, winning and resetting together',
  )

  await page.click('[data-foe=crows]')
  await agree(d.crew, (a) => a.s.trial.kind === 'crows' && geared(a))
  await page.locator('.duel-actions').filter({ hasText: 'Hold to draw' }).waitFor()
  for (const shooter of [red, blue]) {
    await start()
    // The bow needs a lead on the rising bird. The shotgun can fire immediately.
    if (shooter === red) {
      await page.keyboard.down('c')
      await until(() => red.p.drawing && red.s.now - red.p.drawing.at >= drawTime + 40)
      const bird = red.s.crows[1]
      let t = 0.2,
        yaw,
        angle
      for (let i = 0; i < 4; i++) {
        const target = crowPosition(bird, red.s.now + 55 + t * 1000)
        const d = dist(red.p, target)
        yaw = Math.atan2(target.x - red.p.x, red.p.z - target.z) - Math.asin(bowOffset / d)
        angle = Math.atan2(
          target.y +
            elevation(target.x, target.z) -
            bowHeight -
            elevation(red.p.x, red.p.z) +
            (gravity * t * t) / 2,
          d,
        )
        t =
          (d / Math.cos(angle) - gripReach - shaftLength + nockDistance(1)) /
          arrowSpeed({ power: 1 })
      }
      await page.mouse.move(640, 410)
      await page.mouse.down()
      await page.mouse.move(640 + yaw / 0.004, 410 - (angle - neutralAngle) / 0.003)
      await page.keyboard.up('c')
      await page.mouse.up()
    } else await key(shooter, 'c')
    await agree(
      d.crew,
      (a) => a.s.crows.length === 2 && a.s.trial.score === 1 && a.s.corpses.length === 1,
    )
    assert.deepEqual(red.s.corpses, blue.s.corpses)
    const [fall] = red.s.corpses
    assert.equal(fall.kind, 'crow')
    await agree(d.crew, (a) => a.s.now >= fall.at + fall.duration + 200)
    await shot(shooter, 'fallen-crow-' + shooter.p.hand.kind)
    for (const a of d.crew)
      assert.deepEqual(
        a.s.crows.map((c) => c.id),
        [0, 2],
      )
    await reset()
    await agree(
      d.crew,
      (a) => a.s.crows.length === 3 && a.s.trial.score === 0 && !a.s.corpses.length,
    )
  }
  console.log('✓ Both peers saw the bow and shotgun clear a crow and the next round restore it')

  await selected('bow')
  for (const [width, height] of [
    [1280, 720],
    [900, 540],
    [640, 360],
  ]) {
    await page.setViewportSize({ width, height })
    await fit(red, ['.duel-menu', '.duel-menu .gold', '.duel-actions'])
    assert(
      await menu.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      'menu scrolls at ' + width,
    )
    if (width === 640) await shot(red, 'small-menu')
  }
  assert.deepEqual(d.errors, [])
} catch (e) {
  console.error(e)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
