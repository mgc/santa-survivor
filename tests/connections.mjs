import {
  agree,
  assert,
  diff,
  fit,
  go,
  gpu,
  key,
  keys,
  look,
  ready,
  shot,
  shots,
  sleep,
  until,
  use,
} from './driver.mjs'
import { starter } from './parcel.mjs'
import { berry } from '../src/game/yard.ts'

export async function controls(d, report) {
  const red = await d.open(d.url, 0),
    r = red.page
  await r.mouse.click(622, 325)
  await sleep(214)
  assert.equal(await r.evaluate(() => !!document.pointerLockElement), false)
  await r.click('#invite')
  await red.ctx.clearPermissions()
  await red.ctx.grantPermissions([])
  await r.click('#invite')
  await r.waitForSelector('dialog[open]')
  assert.equal(await r.inputValue('#link'), r.url())
  assert(
    await r
      .locator('#link')
      .evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length),
  )
  await shot(red, 'fallback')
  await key(red, 'Escape')
  await red.ctx.grantPermissions(['clipboard-write', 'clipboard-read'])
  report.fallback = true
  const link = await d.invite(red)
  const blue = await d.open(link, 1)
  await ready(d.crew)
  await r.bringToFront()
  // The Ready button may already have captured the pointer. Let its
  // first move reach the worker before measuring the next relative turn.
  await r.waitForFunction(() => document.hasFocus())
  await r.mouse.move(622, 325)
  await r.mouse.down()
  await r.mouse.up()
  await r.waitForFunction(() => document.pointerLockElement === document.querySelector('#yard'))
  await sleep(150)
  const yaw = red.input?.yaw ?? red.p.yaw
  await r.mouse.move(740, 316)
  await until(() => red.input && Math.abs(diff(red.input.yaw, yaw)) > 0.12, 2500, 'no captured yaw')
  const presses = red.presses
  await r.mouse.click(741, 315)
  await until(() => red.presses > presses && red.press.key === 'click')
  await key(red, 'Escape')
  await r.waitForFunction(() => !document.pointerLockElement)
  report.pointerLock = true
  await look(red, 0)
  const z = red.p.z
  await keys(red, 'w')
  await until(() => red.p.z < z - 1)
  // Xvfb keeps each individual Playwright context focused. Dispatch
  // the same window event a real OS switch sends to the first window.
  await blue.page.bringToFront()
  await r.evaluate(() => window.dispatchEvent(new Event('blur')))
  await sleep(595)
  assert.equal(red.p.vz, 0)
  await keys(red)
  await look(blue, 1.15)
  assert(Math.abs(diff(red.p.yaw, blue.p.yaw)) > 0.9)
  report.independentLook = report.blurStop = true
  await key(red, 'Space')
  await until(() => red.p.y > 0.57, 1000, 'jump')
  await shot(red, 'jump')
  await until(() => red.p.y === 0)
  report.jump = true
  await key(red, 'n')
  assert.equal(await r.evaluate(() => localStorage.quiet), 'yes')
  await key(red, 'n')
  assert.equal(await r.evaluate(() => localStorage.quiet), 'no')
  report.sound = true

  const start = red.s.started
  await starter(blue, berry, 1)
  const id = blue.p.id,
    held = blue.p.hand.id
  blue.offline = true
  await blue.ctx.setOffline(true)
  d.room.sockets.at(-1)?.terminate()
  await blue.page.waitForSelector('#error:visible', { timeout: 5000 })
  assert.match(await blue.page.textContent('#error'), /Disconnected/)
  await shot(blue, 'reconnecting')
  await until(() => red.s.players[id]?.connected === false, 9000, 'interrupt')
  assert(red.s.dropped.some((d) => d.item.id === held))
  assert.equal(red.s.phase, 'working')
  await blue.ctx.setOffline(false)
  await blue.page.waitForSelector('#error', { state: 'hidden', timeout: 16000 })
  report.expectedOfflineAttempts = blue.interruptions ?? 0
  blue.offline = false
  await agree(
    d.crew,
    (a) => a.s.players[id]?.connected && a.s.started === start,
    8000,
    'automatic reconnection',
  )
  assert(!blue.p.hand)
  await until(() => blue.s.now >= blue.s.dropped[0]?.at + 440)
  await use(blue)
  assert.equal(blue.p.hand?.id, held)
  report.socketResume = true
  const previous = blue.s.now
  await blue.page.reload()
  await blue.page.waitForSelector('#play:visible', { timeout: 16000 })
  await agree(
    d.crew,
    (a) => a.s.players[id]?.connected && a.s.started === start && a.s.now > previous,
  )
  assert.equal(blue.p.id, id)
  assert.equal(blue.page.url(), link)
  await shot(blue, 'rejoined')
  report.reloadResume = true
  await blue.ctx.close()
  await until(() => !red.s.players[id]?.connected)
  await sleep(650)
  assert.equal(red.s.started, start)
  assert.equal(red.s.phase, 'working')
  assert.equal(red.page.url(), link)
  report.departure = true
  console.log('copied, captured, dragged, blurred, jumped, muted, reconnected, reloaded and left')
}
export async function crew(d, report) {
  const [red, blue] = await d.pair()
  report.view = await gpu(red)
  const link = red.page.url()
  const count = (n) =>
    agree(
      d.crew,
      (a) => Object.values(a.s.players).filter((p) => p.connected).length === n,
      5000,
      'expected ' + n + ' players',
    )
  for (let i = 2; i < 4; i++) await d.open(link, i)
  await count(4)
  await shot(red, 'lobby-four')
  await ready(d.crew)
  const start = red.s.started,
    deadline = red.s.deadline
  assert(red.s.orders[0].qty > 3)
  report.four = { names: Object.values(red.s.players).map((p) => p.name), opening: red.s.orders }
  await sleep(640)
  await shots(d.crew, 'opening')
  await Promise.all(d.crew.map((a, i) => go(a, [2, -2, 6, -6][i], [8, 7, 4, 3][i], 0.63)))
  await shot(red, 'four')
  console.log('four ready · opening', report.four.opening)
  for (let i = 4; i < 6; i++) await d.open(link, i)
  await count(6)
  await agree(
    d.crew,
    (a) => a.s.phase === 'working' && a.s.started === start && a.s.deadline === deadline,
  )
  report.six = { names: Object.values(red.s.players).map((p) => p.name), opening: red.s.orders }
  assert.deepEqual(report.six.opening, report.four.opening)
  assert.equal(new Set(report.six.names).size, 6)
  await shots(d.crew.slice(4), 'opening')
  await shot(d.crew[5], 'six')
  // Fill the remaining seats with independent peers without needing eleven GPUs.
  const guests = []
  for (let i = 6; i < 10; i++) guests.push(await d.room.join('guest-' + i, link.split('#')[1]))
  await count(10)
  const names = Object.values(red.s.players).map((p) => p.name)
  assert.equal(new Set(names).size, 10)
  assert.deepEqual(red.s.orders, report.four.opening)
  report.ten = { names }
  const eleventh = await d.open(link, 10, 1280, 720, true)
  assert.match(await eleventh.page.textContent('#error'), /Room full/)
  await shot(eleventh, 'full-room')
  await eleventh.ctx.close()
  await Promise.all(guests.map((p) => d.room.disconnect(p.id)))
  await count(6)
  const stale = await d.open(d.url + '#staleRoom', 7, 1280, 720, true)
  assert.match(await stale.page.textContent('#error'), /invalid/)
  await shot(stale, 'stale')
  await stale.ctx.close()
  report.refusals = d.refusals
  console.log('ten players, eleventh refused and stale refused')
  const teal = d.crew[5]
  await Promise.all(
    d.crew.map((a, i) => go(a, [2, -2, 6, -6, 9, -9][i], [0.5, 0.5, 3, 3, 6, 6][i], 0.85)),
  )
  await go(teal, 0.1, 13, 0.75)
  await shot(teal, 'crew')
  await key(teal, 'm')
  await teal.page.waitForSelector('#modal:visible')
  report.map = await fit(teal, ['#modal', '#modal .menu-body'])
  await shot(teal, 'crew-map')
  await key(teal, 'x')
  await blue.ctx.close()
  await agree(
    d.crew.filter((a) => a !== blue),
    (a) => a.s.phase === 'working' && a.s.started === start && !a.s.players[blue.p.id]?.connected,
  )
  report.departure = true
  await shot(red, 'five')
}

// Simulate a lost driver through the standard WebGL extension on a real
// production canvas. The other browser stays live throughout both cases.
export async function context(d, report) {
  const [red, blue] = await d.pair()
  const { default: sharp } = await import('sharp')
  const { wood } = await import('../src/game/yard.ts')
  const { store } = await import('./journey.mjs')
  const rendered = async (name) => {
    const pixels = await shot(red, name)
    // Exclude notices and plaques. A painted 2D HUD can cover a blank canvas.
    const { channels } = await sharp(
      await sharp(pixels)
        .extract({
          left: 260,
          top: 170,
          width: 760,
          height: 354,
        })
        .png()
        .toBuffer(),
    ).stats()
    const spread = channels.slice(0, 3).map((c) => Math.round(c.stdev))
    assert(
      spread.every((s) => s > 14),
      'blank 3D view after restore: ' + spread,
    )
    return spread
  }
  const interrupt = async () => {
    red.forcingLoss = true
    await red.page.evaluate(() => {
      const gl = document.querySelector('#yard').getContext('webgl2')
      window.loss = gl.getExtension('WEBGL_lose_context')
      window.loss.loseContext()
    })
    await red.page.waitForSelector('#interrupted:visible')
    await red.page.waitForFunction(() => !document.pointerLockElement)
    await sleep(551)
  }
  report.view = await gpu(red)
  await ready(d.crew)
  const id = red.p.id,
    deadline = red.s.deadline
  await starter(red, wood, 2)
  const bundle = red.p.hand
  assert(bundle)
  await red.page.bringToFront()
  await red.page.mouse.click(616, 316)
  await red.page.waitForFunction(() => document.pointerLockElement)
  const x = red.p.x
  await keys(red, 'd')
  await until(() => red.p.x > x + 0.6)
  await interrupt()
  const stopped = red.p.x
  await key(red, 'x')
  await key(red, 'e')
  await shot(red, 'interrupted')
  await starter(blue, berry, 1)
  assert.equal(red.p.x, stopped)
  await keys(red)
  await agree(
    d.crew,
    (a) =>
      a.s.players[id].hand?.id === bundle.id && a.s.players[blue.p.id].hand?.items.length === 1,
  )
  await red.page.evaluate(() => window.loss.restoreContext())
  await red.page.waitForSelector('#interrupted', { state: 'hidden', timeout: 10000 })
  red.forcingLoss = false
  await sleep(1130)
  report.restored = await rendered('restored')
  assert.deepEqual(red.p.hand, bundle)
  assert.equal(red.s.deadline, deadline)
  await store(red)
  await agree(d.crew, (a) => a.s.stock.wood === 2)
  // The reload button uses the same invite and tab session. A fast
  // reload can retain the load. After presence expiry it drops once.
  await starter(red, wood, 2)
  const tag = red.p.hand
  await interrupt()
  await red.page.click('#interrupted button')
  await red.page.waitForSelector('#play:visible', { timeout: 21000 })
  red.forcingLoss = false
  await agree(
    d.crew,
    (a) =>
      a.s.players[id]?.connected &&
      Number(a.s.players[id].hand?.id === tag.id) +
        a.s.dropped.filter((q) => q.item.id === tag.id).length ===
        1,
  )
  assert.equal(red.p.id, id)
  await sleep(830)
  report.rejoined = await rendered('rejoined')
  const item = red.s.dropped.find((q) => q.item.id === tag.id)
  if (item) {
    await go(red, item.x, item.z + 1)
    await look(red, Math.atan2(item.x - red.p.x, red.p.z - item.z))
    await use(red)
  }
  await agree(d.crew, (a) => a.s.players[id].hand?.id === tag.id && a.s.dropped.length === 0)
  assert.deepEqual(red.p.hand, tag)
  await store(red)
  await agree(d.crew, (a) => a.s.stock.wood === 4 && a.s.deadline === deadline)
  report.sameSeat =
    report.sameDeadline =
    report.noDuplicate =
    report.stopped =
    report.noBlindDrop =
      true
  report.expectedWarnings = red.lossWarnings || 0
  console.log('Forced WebGL losses · auto restore and manual rejoin passed', report)
}
