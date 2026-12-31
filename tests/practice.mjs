import { drawTime } from '../src/game/bow.ts'
import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, fit, key, keys, look, shot, until } from './driver.mjs'
import { practiceKits, melee } from '../src/game/duel.ts'
import { craftedWeapons } from '../src/game/items.ts'
import { shotgun } from '../src/game/shotgun.ts'

const game = await browserGame({ practice: true, mapSeed: 45 })
const requests = new Set()
const d = await driver(game, {
  audio: true,
  prepareContext(context) {
    context.on('request', (request) => requests.add(new URL(request.url()).pathname))
  },
})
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
  const selector = page.getByRole('combobox', { name: 'Input' })
  await selector.selectOption('Numpad')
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
  await selector.selectOption('WASD')
  await key(red, 'x')
  await page.locator('.duel-actions').filter({ hasText: 'WASD' }).waitFor()
  console.log('✓ Practice keeps its encounter and kit selection keys in numpad mode.')
  await page.click('[data-kit=shotgun]')
  await selected('shotgun')
  await start()
  await key(red, 'c')
  const hit = page.locator('#santa-hits b')
  await hit.filter({ hasText: '−54' }).waitFor()
  assert.equal(red.s.trial.score, 54)
  await hit.waitFor({ state: 'detached', timeout: 1800 })
  await reset()
  console.log('✓ One floating hit matches Santa’s HP loss, then clears')
  await page.click('[data-foe=bear]')
  await page.locator('[data-foe=bear][aria-pressed=true]').waitFor()
  assert.deepEqual([...practiceKits].sort(), [...craftedWeapons, 'axe', 'pickaxe', 'mittens'].sort())
  const damage = {
    axe: 16,
    sword: 18,
    cane: 8,
    boneKnife: 8,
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
    if (kit === 'shotgun') {
      // With the mouse captured, moving to the centre would turn away
      // from the target. Fire from the starting heading.
      await page.waitForFunction(() => document.pointerLockElement)
      await page.mouse.down()
      await page.mouse.up()
    } else if (kit === 'bow') {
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
    assert.equal(await hit.count(), 0)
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
      } else {
        await soundsThrough(before, 'rack')
        const cues = await page.evaluate((start) => window.readCues().slice(start), before)
        const gun = cues.filter((c) => ['shot', 'shotgun', 'rack'].includes(c.name))
        assert.deepEqual(
          gun.map((c) => c.name),
          ['shotgun', 'rack'],
        )
        assert(gun[0].delay < 0.01 && gun[1].delay > 0.4)
        assert(gun[1].delay + gun[1].seconds / gun[1].rate < shotgun.cooldown / 1000)
        console.log('✓ One shotgun blast and one delayed pump cycle before the next shot')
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
    await shooter.page.bringToFront()
    await shooter.page.locator('.duel-menu').waitFor({ state: 'hidden' })
    // Aim up and to the left. Use only the visible ring to time the
    // release, with no access to flight coordinates or future positions.
    if (shooter === red) {
      const before = await page.evaluate(() => window.readCues().length)
      // The browser clears pointerLockElement before the game receives
      // pointerlockchange. Wait for that event before starting a drag.
      await page.waitForFunction(() => document.pointerLockElement)
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            document.addEventListener('pointerlockchange', () => resolve(), { once: true })
            document.exitPointerLock()
          }),
      )
      await page.mouse.move(640, 410)
      await page.mouse.down()
      await page.waitForSelector('#dot.archery:not(.full)')
      await page.mouse.move(520, 181, { steps: 18 })
      await page.waitForSelector('#dot.archery.full.tracking')
      await page.mouse.up()
      await checkArrow(before)
    } else {
      // The shoulder birds are close enough for a centred blast to
      // clear the arch. Clip just the right-hand one with the spread.
      await look(shooter, 0.47)
      await key(shooter, 'c')
    }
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
        shooter === red ? [1, 2] : [0, 1],
      )
    if (shooter === red) {
      // Keep the same aim. The two remaining birds will cross it in turn.
      for (const remaining of [1, 0]) {
        const before = await page.evaluate(() => window.readCues().length)
        await page.keyboard.down('c')
        // A bird already in the ring at full draw can be leaving it.
        // Watch each frame for a fresh crossing so we catch the leading edge.
        await page.waitForFunction(() =>
          document.querySelector('#dot.archery.full:not(.tracking)')?.checkVisibility(),
        )
        await page.waitForFunction(
          () => document.querySelector('#dot.archery.full.tracking')?.checkVisibility(),
          undefined,
          { timeout: 11000 },
        )
        await page.keyboard.up('c')
        await checkArrow(before)
        await agree(d.crew, (a) => a.s.crows.length === remaining)
      }
      await stage('won')
      console.log('✓ Three shots on the green ring cleared all three crows on both clients')
    }
    await reset()
    await agree(
      d.crew,
      (a) => a.s.crows.length === 3 && a.s.trial.score === 0 && !a.s.corpses.length,
    )
  }
  console.log('✓ Both peers saw the bow and shotgun clear a crow and the next round restore it')

  await page.click('[data-foe=yardCrows]')
  await agree(d.crew, (a) => a.s.trial.kind === 'yardCrows' && geared(a))
  await start()
  await keys(red, 'w')
  await until(() => red.p.z < -4)
  await keys(red)
  await page.locator('.foe small').filter({ hasText: 'Under cover' }).waitFor()
  await agree(d.crew, (a) => a.s.players[blue.id].hp < 100 && a.s.players[red.id].hp === 100)
  await keys(red, 's')
  await until(() => red.p.z > 4)
  await keys(red)
  await agree(d.crew, (a) => a.s.players[red.id].hp < 100, 8000, 'raid resumes after cover')
  await reset()
  await agree(d.crew, (a) => a.s.crows.length === 3 && a.s.trial.score === 0 && geared(a))
  console.log('✓ Yard crows attacked only exposed elves, resumed and reset for both peers')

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
  assert(requests.has('/sound/shotgun.wav'))
  for (const name of [
    '/sound/clockwork.wav',
    '/sound/mill.wav',
    '/sound/recorder.mp3',
    '/sound/dreams.mp3',
    '/sound/victory.mp3',
    '/models/cabin.glb.gz',
    '/models/shore.glb.gz',
  ])
    assert(!requests.has(name), name)
  assert.deepEqual(d.errors, [])
} catch (e) {
  console.error(e)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
