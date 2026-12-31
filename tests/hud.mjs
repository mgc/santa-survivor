import { browserGame } from './browser-game.mjs'
// Controlled room only. The production client has no way to change any of
// these clocks, positions or supplies. Exercise its actual pointer targets,
// not just the simulation calls behind them.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { attackSpec, spawnEnemy } from '../src/game/combat.ts'
import { designIds, designs } from '../src/game/designs.ts'
import { emergenceMs, newMachine } from '../src/game/machine.ts'
import { openingSize } from '../src/game/planner.ts'
import { mill, chest, bench, tree, wrap, bowMat, patches } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import { recipes } from '../src/game/recipes.ts'
const folder = process.env.EVIDENCE_DIR ?? '.work/evidence/hud'
await mkdir(folder, { recursive: true })
const checks = [],
  errors = []
const mark = (label) => {
  checks.push(label)
  console.log('✓', label)
}
const hardware = process.env.GALLIUM_DRIVER === 'd3d12'
const browser = await chromium.launch({
  headless: !hardware,
  args: hardware
    ? [
        '--use-gl=angle',
        '--use-angle=gl',
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--disable-software-rasterizer',
      ]
    : ['--enable-unsafe-swiftshader'],
})
const game = await browserGame({ staged: true })
const crew = []
const viewport = { width: 1280, height: 720 }
const viewports = [viewport, { width: 1366, height: 768 }, { width: 1440, height: 900 }]
const page = await browser.newPage({ viewport })
const button = (k, key) => '[' + k + '="' + key + '"]'
const click = (sel) => page.locator(sel).click()
const visible = (sel) => page.locator(sel).waitFor({ state: 'visible' })
const hidden = (sel) => page.locator(sel).waitFor({ state: 'hidden' })
const text = (sel, term) =>
  page.locator(sel).filter({ hasText: term }).waitFor({ state: 'visible' })
const key = (code) => page.keyboard.press(code)
const fullscreen = (on) =>
  page.waitForFunction(
    (active) => document.fullscreenElement === (active ? document.documentElement : null),
    on,
  )
const shot = (name) => page.screenshot({ path: folder + '/hud-' + name + '.png' })
async function until(ok) {
  const end = Date.now() + 7000
  while (!ok()) {
    assert.ok(Date.now() < end, 'HUD fixture timeout · ' + ok)
    await wait(25)
  }
}
async function fit(selector) {
  const overflow = await page.locator(selector).evaluateAll((nodes) =>
    nodes
      .filter((el) => {
        const b = el.getBoundingClientRect()
        return (
          b.left < 0 ||
          b.top < 0 ||
          b.right > innerWidth ||
          b.bottom > innerHeight ||
          el.scrollWidth - el.clientWidth > 2 ||
          el.scrollHeight - el.clientHeight > 2
        )
      })
      .map((el) => el.id || el.className),
  )
  assert.deepEqual(overflow, [], 'Overflow in ' + selector)
}
async function sizes(check) {
  for (const size of viewports) {
    await page.setViewportSize(size)
    await wait(220)
    await check(size.width)
  }
  await page.setViewportSize(viewport)
}
async function unobstructed(selectors) {
  const collisions = await page.locator(selectors).evaluateAll((nodes) => {
    const boxes = nodes
      .map((el) => ({
        id: el.id || el.dataset.missing || el.innerText,
        b: el.getBoundingClientRect(),
      }))
      .filter((o) => o.b.width && o.b.height)
    const hits = []
    for (let i = 0; i < boxes.length; i++)
      for (const second of boxes.slice(i + 1)) {
        const first = boxes[i],
          a = first.b,
          b = second.b
        if (
          a.left < b.right - 1 &&
          a.right > b.left + 1 &&
          a.top < b.bottom - 1 &&
          a.bottom > b.top + 1
        )
          hits.push([first.id, second.id])
      }
    return hits
  })
  assert.deepEqual(collisions, [], 'Overlapping messages or labels at ' + page.viewportSize().width)
}
page.setDefaultTimeout(hardware ? 7000 : 30000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' || /WebGL:.*(ERROR|INVALID)/i.test(m.text())) errors.push(m.text())
})
page.on('response', (res) => {
  if (res.status() >= 400) errors.push(res.url() + ' ' + res.status())
})

try {
  await game.attach(page)
  await page.goto(game.url)
  await visible('#ready')
  if (await page.isVisible('#graphics-warning .dismiss')) await click('#graphics-warning .dismiss')
  await visible('[data-difficulty="easy"][aria-pressed="true"]')
  await text('#santa-letter', 'prepare to get stomped.')
  await text('#join-hint', 'Invite 1–9 friends')
  await fit('#lobby .panel,#difficulty,#ready')
  await shot('lobby')
  const title = page.locator('#lobby .wordmark')
  const info = title.getByRole('button', { name: 'About Santa Survivor' })
  const icon = await info.boundingBox()
  const name = await title.locator('div').boundingBox()
  assert(icon.x >= name.x + name.width)
  assert(Math.abs(icon.y + icon.height / 2 - (name.y + name.height / 2)) < 2)
  await info.click()
  await text(
    '#about',
    'Built on Dec 25 2026 with Codex Astra 6.3, Blender, Three.js, and Automerge.',
  )
  const source = 'https://github.com/mgc/santa-survivor'
  const link = page.getByRole('link', { name: source })
  assert.equal(await link.getAttribute('href'), source)
  assert.equal(await link.getAttribute('target'), '_blank')
  await text('#about h3', 'Recent changes:')
  assert((await page.locator('#about li').count()) >= 2)
  await fit('#about,#about .panel')
  await shot('about')
  await key('Tab')
  assert(await link.evaluate((a) => a === document.activeElement))
  await key('h')
  await hidden('#modal')
  await key('Escape')
  await hidden('#about')
  await page.setViewportSize({ width: 360, height: 640 })
  await unobstructed('#lobby .wordmark,#room,#low-graphics')
  await info.click()
  await fit('#about,#about .panel')
  await shot('about-narrow')
  await click('#about button[aria-label="Close"]')
  await hidden('#about')
  await page.setViewportSize(viewport)
  mark('About shows the build, keyboard-accessible source and recent changes.')
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = async () => {
      throw new TypeError('Denied')
    }
  })
  await key('l')
  await text('#note', 'Fullscreen unavailable')
  await fullscreen(false)
  await page.evaluate(() => delete document.documentElement.requestFullscreen)
  await key('l')
  await fullscreen(true)
  await click('#controls')
  await text('[data-fullscreen]', 'Exit fullscreen')
  await text('[data-fullscreen] kbd', 'L')
  await click('[data-fullscreen]')
  await fullscreen(false)
  await hidden('#fps')
  await text('[data-fps] kbd', 'P')
  await key('p')
  await text('#fps', /^\d+ FPS$/)
  await text('[data-fps]', 'Hide FPS')
  await click('[data-fps]')
  await hidden('#fps')
  await text('[data-fps]', 'Show FPS')
  await key('x')
  await visible('#ready')
  mark('P shows a live frame rate and the Controls button hides it.')
  mark('L enters fullscreen with the whole lobby, and Controls can exit it.')
  const t = game.room
  for (let i = 1; i < 6; i++) crew.push(await t.join())
  function send(player, action = 'ready', choice) {
    player.send(action, { choice, yaw: 0 })
  }
  await text('#status', '0 of 6')
  await fit('#lobby .panel, #status, #roster')
  send(crew[0])
  await text('#status', '1 of 6')
  await click('[data-difficulty="hard"]')
  await text('#difficulty-detail', openingSize(6, 'hard', 12) + ' toys')
  await text('#difficulty-detail', '2 wolves per gate')
  await text('#difficulty-detail', '28% faster and hit 60% harder')
  await text('#note', /^Team difficulty · Hard$/)
  await text('#status', '1 of 6')
  assert.equal(t.s.difficulty, 'hard')
  assert.equal(t.crew.filter((p) => p.ready).length, 1)
  await sizes(async () => {
    await fit('#santa-letter,#lobby .panel,#difficulty,#roster,#ready')
    await unobstructed('#santa-letter,#lobby .panel,#room,#lobby .wordmark,#low-graphics')
  })
  await shot('difficulty')
  send(crew[0], 'difficulty', 'medium')
  await visible('[data-difficulty="medium"][aria-pressed="true"]')
  await text('#difficulty-detail', openingSize(6, 'medium', 12) + ' toys')
  await text('#difficulty-detail', 'Wolf at east gate')
  await text('#difficulty-detail', '14% faster and hit 30% harder')
  await click('[data-difficulty="easy"]')
  await text('#difficulty-detail', 'Standard enemies')
  await text('#status', '1 of 6')
  mark('Difficulty defaults to Easy. Changes preserve ready marks.')
  for (const room of crew.slice(1)) send(room)
  await text('#status', '5 of 6')
  await click('#ready')
  await text('#shift-ribbon', '5 days until Christmas!')
  const openedAt = await page.evaluate(() => performance.now())
  await hidden('#lesson')
  await text('#start-keys', 'Double-click to capture the mouse')
  await text('#start-keys kbd', 'L')
  const clock = page.locator('#clock .plaque')
  await text('#clock .plaque small', 'Dec 20')
  const initialTime = await clock.locator('#time').innerText()
  const clockFrame = await clock.boundingBox()
  async function checkStartKeys(width) {
    const hint = await page.locator('#start-keys').boundingBox()
    assert(
      hint && Math.abs(hint.x + hint.width / 2 - width / 2) <= 1,
      `Hint off center at ${width}px`,
    )
    await fit('#start-keys,#belt,#context')
    await unobstructed('#start-keys,#belt,#context')
  }
  for (const [width, height] of [
    [1024, 600],
    [800, 600],
    [640, 360],
    [612, 440],
    [591, 440],
    [590, 440],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await checkStartKeys(width)
  }
  await sizes(async (width) => {
    await checkStartKeys(width)
    await unobstructed('#shift-ribbon,#clock,#order')
    await unobstructed('#clock,#room')
  })
  await text('#lesson', 'wood')
  await visible('#shift-ribbon')
  await shot('opening-with-guide')
  await hidden('#start-keys')
  const hintMs = (await page.evaluate(() => performance.now())) - openedAt
  assert(hintMs >= 5300 && hintMs <= 6900, `Fullscreen hint lasted ${hintMs} ms`)
  await page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 12_000 })
  const ribbonMs = (await page.evaluate(() => performance.now())) - openedAt
  assert(ribbonMs >= 9000 && ribbonMs <= 11_000, `Morning ribbon lasted ${ribbonMs} ms`)
  assert.notEqual(await clock.locator('#time').innerText(), initialTime)
  assert.deepEqual(await clock.boundingBox(), clockFrame, 'Clock frame moved as time ticked down')
  await hidden('#santa-letter')
  await fit('#clock,#lesson,#order,#belt,#context')
  await shot('opening')
  await key('j')
  await hidden('#lesson')
  const home = t.crew.map(({ x, z, yaw }) => [x, z, yaw])
  t.pose(0, -6.5, -28)
  t.pose(1, 12, -79)
  t.pose(2, 55, -40)
  t.pose(3, -49, -19)
  t.pose(4, 2, 16)
  t.pose(5, 48, -35)
  await text('#labels > div:not(.bearing)', /Blue · \d+ m/)
  await text('#labels .bearing:not(.left)', 'Green')
  await text('#labels .bearing', 'Teal')
  await sizes(async () => {
    assert.equal(
      await page
        .locator('#labels .bearing:visible')
        .filter({ hasText: /Gold|Violet/ })
        .count(),
      0,
    )
    assert.equal(await page.locator('#labels .swatch:visible').count(), 3)
    assert.equal(await page.locator('#labels .i-arrow:visible').count(), 2)
    await fit('#labels > div')
    await unobstructed('#labels > div,#clock,#order,#belt,#context,#low-graphics')
  })
  await shot('across-valley')
  t.pose(3, -49, -35)
  await text('#labels .bearing.left', 'Gold')
  t.change((_, elves) => {
    elves[1].hp = elves[2].hp = 0
  })
  await text('#guide', 'Revive Blue')
  await text('#labels .bearing.down', 'Green')
  assert.equal(await page.locator('#labels > div:visible').filter({ hasText: 'Blue' }).count(), 0)
  t.change((_, elves) => {
    elves[1].hp = elves[2].hp = 100
  })
  home.forEach(([x, z, yaw], i) => t.pose(i, x, z, yaw))
  await text('#labels > div:not(.bearing)', /^Violet$/)
  mark('Two teammates behind have no arrows. Gold gets a left arrow on moving ahead.')
  await key('j')
  await text('#lesson', 'wood')
  mark('Six ready seats and the opening guide fit on screen')
  await hidden('#note')
  await key('h')
  await text('#modal', 'press C')
  await text('#modal', 'Shifts last 5 minutes')
  await text('#modal', '01:00 left')
  await text('#modal', 'Lift a friend, lower them or climb down')
  await text('#modal', 'Push or ride a sled')
  await text('#modal', 'Make an axe at the Workbench')
  await text('#modal', 'Hold to chop or mine')
  await text('#modal', 'Y opens voice. Hold T to talk or tap to mute.')
  await text('#modal', 'RMB or Z for free look')
  await text('#modal', 'Roll to dodge')
  await text('#modal', 'Sleds gain speed in fresh snow')
  await text('#modal', 'Interact. Hold to revive or free a friend.')
  await text('#modal', 'When downed, tap for one snow angel or hold to keep sweeping.')
  await text('#modal', 'Clear the square at the bell')
  await text('#modal', 'If everyone falls, the game ends')
  await text('[data-close] kbd', 'X')
  assert.doesNotMatch(await page.innerText('#modal'), /wolf bites|explosive|ramming|instant blast/i)
  await sizes(() => fit('#modal .panel, #modal .menu-body.help'))
  await shot('controls')
  await click('[data-fullscreen]')
  await fullscreen(true)
  await text('[data-fullscreen]', 'Exit fullscreen')
  await key('x')
  await key('l')
  await fullscreen(false)
  await visible('#play')
  await key('p')
  await text('#fps', /^\d+ FPS$/)
  await unobstructed('#fps,#belt,#context')
  await key('p')
  await hidden('#fps')
  mark('Fullscreen can start in Help and end during play without leaving the shift.')
  // A blocked queue and cancellation while the shared chest is empty.
  t.pose(0, mill.x, mill.z + 1.75)
  await text('#prompt', 'Magic Mill')
  await key('e')
  await click('[data-quantity="1"]')
  await text('#quantity', '2')
  await text('#modal', '4 wood')
  await click('[data-queue="car"]')
  await until(() => t.s.mill.queue[0]?.qty === 2)
  await key('Tab')
  await click('[data-cancel]')
  await until(() => t.s.mill.queue.length === 0)
  await key('x')
  await hidden('#modal')
  mark('Mill menu reports the whole batch shortage and cancels unpaid jobs')

  t.change((s) => (s.stock.wood = 2))
  await key('Tab')
  await click('[data-queue="car"]')
  await text('#mill', 'Runs on its own')
  assert(!t.s.owned.includes('saw'))
  assert(!t.s.mill.queue.length && t.s.mill.running)
  await key('m')
  await click('[data-pin="wood"]')
  await text('#guide', 'Wood')
  t.advance(t.s.mill.running.finish - t.s.now + 1)
  await text('#lesson', 'Pick it up')
  mark('A first car can finish unattended and reclaim the guide from a pinned resource')
  // Leave a second job in the meter while the first loose gift changes
  // hands. Neither the pin nor that active job can hide the new waypoint.
  t.change((s) => {
    s.mill.running = {
      kind: 'car',
      id: ++s.serial,
      finish: s.now + recipes.car.duration,
      duration: recipes.car.duration,
      lastBoost: 0,
    }
  })
  await key('e')
  await text('#lesson', 'wrapping table')
  await text('#guide', 'Wrapping table')
  await text('#mill', 'Runs on its own')
  await shot('second-car')
  // Publish the temporary job's removal before a guest sends a handoff.
  // A concurrent document read could otherwise restore the old job.
  t.nextStep((s) => {
    s.mill.running = null
  })
  await until(() => [t, ...crew].every(({ s }) => !s.mill.running))
  await key('j') // clear the wood waypoint once the handoff has been exercised
  mark('The active mill meter and the new wrapping marker remain visible together')
  t.pose(0, 0, 6)
  t.pose(1, 0, 7.2)
  send(crew[0], 'snatch')
  await until(() => t.crew[1].hand?.kind === 'car')
  await text('#lesson', 'Gather 2 wood')
  t.pose(1, 0, 4.6)
  await text('#context', 'Snatch from Blue')
  await visible('#labels .i-car')
  await shot('handoff')
  await key('r')
  await text('#lesson', 'wrapping table')
  assert.equal(t.crew[1].hand, null)
  mark('Two snatches transfer the lesson, show the carrier and update the handoff target')
  t.pose(0, tree.x, tree.z + 2.38)
  await text('#prompt', 'wrapping table')
  await key('e')
  assert.equal(t.s.delivered, 0)
  await key('x')
  await text('#lesson', 'Pick up the toy')
  await text('#prompt', 'Pick up')
  await key('e')
  await text('#lesson', 'wrapping table')
  t.pose(0, wrap.x, wrap.z + 2.08)
  await text('#prompt', 'Wrap')
  await wait(180)
  await key('e')
  await until(() => !!t.s.fold)
  await text('#prompt', 'Stay nearby')
  t.advance(tune.fold + 100)
  await text('#lesson', 'present under the tree')
  t.pose(0, tree.x, tree.z + 2.38)
  await text('#prompt', 'Today')
  await key('n')
  await visible('#note')
  const [hint, note, prompt] = await Promise.all(
    ['#lesson', '#note', '#prompt'].map((sel) => page.locator(sel).boundingBox()),
  )
  assert.ok(
    hint && note && prompt && hint.y + hint.height < note.y && note.y + note.height < prompt.y,
    'Notice collides with guidance or the delivery prompt',
  )
  await shot('at-tree')
  await key('n')
  mark('A notification leaves the active lesson and delivery key unobstructed')
  await key('e')
  await until(() => t.s.delivered === 1)
  await text('#note', 'delivered')
  await text('#lesson', 'Gather 2 wood')
  mark('Guide follows a loose drop and recovery and redirects loose toys at the roots')
  // After a car, guide both carriers through the first train. Each
  // brings one log to the mill and the second elf adds the starter berry.
  t.change((s, [a, b]) => {
    a.hand = { id: ++s.serial, kind: 'bundle', items: ['wood'] }
    b.hand = { id: ++s.serial, kind: 'bundle', items: ['wood', 'berry'] }
  })
  await text('#lesson', 'Gather 1 wood')
  t.pose(0, mill.x, mill.z + 1.7)
  t.pose(1, mill.x + 1, mill.z + 1.7)
  await text('#lesson', 'Queue a train here')
  await text('#prompt', 'use your bundle')
  await key('e')
  await text('.stock-label', 'Chest + hands')
  await text('[data-pin="wood"] b', '2')
  await text('[data-pin="berry"] b', '1')
  assert.equal(t.s.stock.wood, 0)
  assert.doesNotMatch(await page.innerText('.entry:has([data-queue="train"])'), /Batch needs/)
  await shot('mill-hands')
  await click('[data-queue="train"]')
  await until(() => t.s.mill.running?.kind === 'train')
  const secondJob = t.s.mill.running
  const carriers = t.crew.slice(0, 2).map((p) => p.id)
  await until(() =>
    [t, ...crew].every(
      ({ s }) => s.mill.running?.id === secondJob.id && carriers.every((id) => !s.players[id].hand),
    ),
  )
  assert.equal(t.s.stock.wood, 0)
  t.pose(1, 0, 6)
  t.change((s, [a]) => {
    a.hand = { id: ++s.serial, kind: 'axe' }
  })
  await text('#held', 'Axe')
  t.advance(secondJob.finish - t.s.now - emergenceMs + 25)
  await text('#guide', 'Wood')
  await text('#prompt', 'Take Train')
  await key('e')
  await until(() => t.crew[0].hand?.id === secondJob.id)
  assert.equal(t.crew[0].pack[0]?.kind, 'axe')
  assert.equal(t.s.made, 2)
  assert.equal(t.s.mill.output.length, 0)
  await text('#lesson', 'wrapping table')
  t.pose(0, wrap.x, wrap.z + 2.08)
  await text('#prompt', 'Wrap')
  await until(() => t.s.now - t.crew[0].useAt >= tune.pickDelay)
  await key('e')
  await until(() => !!t.s.fold)
  t.advance(tune.fold + 100)
  await text('#lesson', 'present under the tree')
  t.pose(0, tree.x, tree.z + 2.38)
  await text('#prompt', 'Today')
  await key('e')
  await until(() => t.s.delivered === 2)
  await text('#lesson', 'Gather 2 wood')
  await text('#guide', 'Wood')
  await text('#context', 'Hide guide')
  // Let the follow camera settle after moving the fixture from table to tree.
  await wait(560)
  await shot('second-delivery')
  mark('Two bundles supply the train, an emerging toy stows the axe and the guide stays on')
  // No upgrade required to use the day-one workbench. With a tool in
  // hand, even the first product lands on the ground, away from the shelf.
  t.pose(0, bench.x, bench.z + 2)
  t.change((s) => {
    s.stock.stick = 4
    s.stock.stone = 2
  })
  await text('#prompt', 'Workbench')
  await key('1')
  await text('#held', 'Axe')
  await key('e')
  await text('#modal .stock-label', 'Chest + hands')
  await text('#modal', 'Pick up extras with E')
  await click('[data-quantity="1"]')
  await text('[data-craft="axe"]', '×2')
  await click('[data-craft="axe"]')
  await until(() => t.s.dropped.filter((d) => d.item.kind === 'axe').length === 2)
  assert.equal(t.s.shelf.length, 0)
  await text('#prompt', 'Pick up Axe')
  await text('#prompt', 'moves to slot 1')
  await shot('bench-drops')
  await key('e')
  await until(() => t.crew[0].pack[0]?.kind === 'axe')
  assert.equal(t.crew[0].hand.kind, 'axe')
  mark('Day one has an active Workbench. Both crafts land nearby and E stows the held tool.')
  t.change((s, [a]) => {
    s.dropped = []
    a.hand = a.pack[0] = null
  })
  t.advance(t.s.deadline - t.s.now)
  t.advance(3000)
  await text('#tally', '4 days until Christmas Eve')
  await text('#next-night', 'Dream Upgrades')
  await wait(850)
  await fit('#tally .panel')
  await shot('first-tally')
  t.advance(tune.tally)
  await visible('[data-buy="walk"]')
  await text('.night-head h1', 'Dream Upgrades')
  await text('#planning', 'Recommended upgrade')
  await visible('#planning [data-select="walk"] .i-walk')
  await visible('[data-node="walk"][aria-pressed="true"]')
  await visible('[data-node="sled"].locked')
  await visible('[data-node="axe"].owned')
  await wait(1100)
  await shot('first-night')
  mark('Dream Upgrades points to Nimbleness before the sled')

  const all = await page.locator('[data-node]').evaluateAll((nodes) =>
    nodes.map((btn) => {
      const r = btn.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') ===
        btn
        ? btn.dataset.node
        : null
    }),
  )
  assert.deepEqual(all, designIds)
  // Banked stock is raised only in the isolated fixture to visit every
  // design with the production mouse handler in a single test run.
  t.change((s) => {
    s.bank = 112
  })
  await text('#team-points', '112')
  for (const d of designIds) {
    await click(button('data-node', d))
    await text('#plan h2', designs[d].name)
    if (d === 'recorder' || d === 'armor') {
      await text('#plan', d === 'armor' ? '8 sticks per unit' : '4 sticks per unit')
      assert.doesNotMatch(await page.innerText('#plan'), /to place/)
    }
    if (d === 'recorder')
      await text('#plan p:first-of-type', 'Hold left mouse or C to lure nearby enemies.')
    if (d === 'sled')
      assert.doesNotMatch(await page.innerText('#plan'), /barrel|explosive|ramming|instant blast/i)
    await fit('#plan,#branches,#night-go')
  }
  mark(designIds.length + ' separate designs are clickable, read correctly and fit at 1280 × 720')
  const buy = async (d) => {
    await click(button('data-node', d))
    await click(button('data-buy', d))
    await text('#plan', 'Chosen tonight')
  }
  await buy('pickaxe')
  send(crew[0], 'buy', 'mechanical')
  await until(() => !!t.s.chosen.mechanical)
  await text('#plan', 'Undo first')
  assert.equal(await page.isDisabled('[data-undo="pickaxe"]'), true)
  await click('[data-select="mechanical"]')
  await text('#plan', 'Blue')
  await click('[data-undo="mechanical"]')
  await until(() => !t.s.chosen.mechanical)
  await click('[data-node="pickaxe"]')
  await click('[data-undo="pickaxe"]')
  await text('#team-points', '112')
  mark('Cross-player refund shows buyer, lists dependents and restores points')
  await click('[data-node="sled"]')
  assert(await page.isDisabled('[data-buy="sled"]'))
  await click('#plan [data-select="walk"]')
  await click('[data-buy="walk"]')
  await visible('[data-node="sled"].available')
  await click('#planning [data-select="sled"]')
  await click('[data-buy="sled"]')
  await text('#plan', 'Chosen tonight')
  await click('[data-node="walk"]')
  assert(await page.isDisabled('[data-undo="walk"]'))
  await text('#plan', 'Undo first Sled')
  mark('Buying Nimbleness opens the sled and the sled prevents an early refund')
  for (const d of [
    'pickaxe',
    'mechanical',
    'electronic',
    'saw',
    'ribbon',
    'barricade',
    'cane',
    'boneKnife',
    'sword',
    'bow',
    'shotgun',
  ])
    await buy(d)
  await text('#team-points', '39 team points')
  await visible('[data-node="fountain"].locked')
  await visible('[data-node="turret"].locked')
  for (const [parent, child] of [
    ['recorder', 'fountain'],
    ['armor', 'turret'],
  ]) {
    await click(button('data-node', child))
    await visible('#plan [data-select="' + parent + '"]')
    await buy(parent)
    await visible(button('data-node', child) + '.available')
    await buy(child)
    await click(button('data-node', parent))
    assert(await page.isDisabled(button('data-undo', parent)))
    await click('#plan [data-select="' + child + '"]')
    await click(button('data-undo', child))
    await click(button('data-node', parent))
    await click(button('data-undo', parent))
    await visible(button('data-node', child) + '.locked')
    await text('#team-points', '39 team points')
  }
  mark('Recorder opens Chocolate fountain and Wooden armor opens Turret with Pickaxe')
  assert.equal(await page.locator('#rates').count(), 0)
  await click('[data-node="trap"]')
  await text('#plan', 'Unlock · 4 points')
  await click('[data-buy="trap"]')
  await text('#plan', 'Undo · +4 points')
  await text('#team-points', '35 team points')
  await shot('price')
  await buy('barrel')
  await text('#plan', '8 sticks + 2 ore per unit')
  await text('#team-points', '11 team points')
  await shot('barrel')
  await click('[data-undo="barrel"]')
  await text('#team-points', '35 team points')
  await click('[data-node="trap"]')
  await click('[data-undo="trap"]')
  await text('#team-points', '39 team points')
  mark('A late design keeps its listed cost and refunds the exact points')
  await click('[data-node="pickaxe"]')
  await text('#plan', 'Undo first')
  await page.mouse.move(4, 4)
  await sizes(async (width) => {
    await fit('#planning,#plan,#key,#night-go,#branches')
    await unobstructed('#planning,#plan,#key,#night-go,[data-node],#central-points,#note')
    await shot('night-' + width)
  })
  mark('All snowflake controls and multi-design refund requirements fit at three resolutions')
  await click('[data-ready]')
  await text('#sleepers', '1 / 6')
  for (const room of crew) send(room)
  await text('#clock', 'Dec 21')
  await hidden('#snowflake')
  await text('#shift-ribbon', 'Missed gifts stay on Santa’s list.')
  await text('#guide', 'Workbench')
  await text('#context', 'J Hide guide')
  await text('#lesson', '2 sticks and 1 stone')
  await shot('day-two')
  await key('j')
  await text('#context', 'J Guide')
  await hidden('#guide')
  await key('j')
  await text('#context', 'J Hide guide')
  await text('#lesson', 'for an axe')
  t.change((s) => {
    s.stock.stick = 2
    s.stock.stone = 1
  })
  await text('#lesson', 'at the Workbench')
  t.change((s, crew) => {
    crew[0].pack[1] = { kind: 'axe', id: ++s.serial }
  })
  await text('#lesson', '2 to equip the axe')
  t.change((s, [a]) => {
    a.pack[2] = { kind: 'pickaxe', id: ++s.serial }
  })
  await key('j')
  await hidden('#guide')
  await key('3')
  await text('#guide', 'Ore')
  await shot('pick-guide')
  await key('j')
  await hidden('#guide')
  await key('3')
  await hidden('#held')
  await key('3')
  await text('#guide', 'Ore')
  await key('2')
  await text('#guide', 'Wood')
  await shot('axe-guide')
  await key('2')
  await text('#guide', 'Ore')
  await key('3')
  await hidden('#held')
  await hidden('#guide')
  await key('j')
  mark(
    'Equipping, re-equipping and switching tools point to ore or timber even with the guide off.',
  )
  const timber = patches.find((patch) => patch.tool === 'axe')
  t.pose(0, timber.x, timber.z + 2.03)
  await text('#prompt', 'Equip the axe')
  await key('2')
  await text('#lesson', 'Chop wood')
  await text('#prompt', 'Chop wood')
  await text('#prompt kbd', 'Click')
  await text('#prompt small', timber.capacity + ' left · Hold to repeat · E to pick up')
  await key('c')
  await text('#prompt', 'Pick up log')
  await text('#held', 'Axe')
  await text('#context', 'Fell tree')
  await shot('loose-log')
  await until(() => t.s.now - t.crew[0].chopAt >= tune.chopDelay)
  await key('c')
  await until(() => t.s.timber[timber.id]?.fall)
  t.pose(0, timber.x + 1.52, timber.z)
  await until(() => t.s.timber[timber.id]?.fall?.settled)
  assert.equal(t.s.patches[timber.id], timber.capacity - 1)
  const { rest } = t.s.timber[timber.id].fall
  t.pose(0, rest.x + 0.68, rest.z + 1.01)
  await text('#context', 'Chop fallen log')
  for (let i = 2; i <= 4; i++) {
    await until(() => t.s.now - t.crew[0].chopAt >= tune.chopDelay)
    await key('c')
    await until(() => t.s.dropped.filter((d) => d.source === timber.id).length === i)
  }
  await until(() => t.s.now - t.crew[0].chopAt >= tune.flight)
  for (let i = 1; i <= 4; i++) {
    await key('e')
    await until(() => t.crew[0].hand?.items?.length === i)
    await wait(120)
  }
  await text('#prompt', 'Unload')
  await text('#held', '4 wood')
  await shot('chopped')
  t.pose(0, chest.x, chest.z + 1.9)
  await text('#prompt', 'Unload all')
  await key('e')
  await until(() => !t.crew[0].hand)
  await key('j')
  mark('The guide toggles and follows day-two axe supplies, workbench, belt slot and forest')
  // Put a loaded sled just outside the chest, looking north at the
  // runners. All local controls must live in the same floating prompt.
  t.pose(0, chest.x, -0.27)
  t.change((s) => {
    s.sleds.push({
      id: ++s.serial,
      x: chest.x,
      z: -2,
      yaw: 0,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [{ id: ++s.serial, kind: 'bundle', items: ['wood', 'wood'] }],
    })
  })
  await text('#prompt', 'Unload sled at chest')
  await text('#prompt', 'Push')
  await text('#prompt', 'Ride')
  assert.deepEqual(await page.locator('#prompt kbd').allTextContents(), ['E', 'G', 'V'])
  await fit('#prompt,.sled-controls')
  await hidden('#note')
  await shot('sled-keys')
  await key('v')
  await text('#prompt', 'Dismount')
  await text('#prompt', 'Steer')
  assert.deepEqual(await page.locator('#prompt kbd').allTextContents(), ['E', 'V', 'WASD'])
  await key('e')
  await until(() => !t.s.sleds[0].cargo.length)
  await key('v')
  await text('#prompt', 'Push')
  await key('g')
  await text('#prompt', 'Release')
  await text('#prompt', 'Steer')
  const positions = new Set()
  async function steer(keys) {
    const start = { x: t.crew[0].x, z: t.crew[0].z }
    for (const code of keys) {
      await page.keyboard.down(code)
      for (let i = 0; i < 10; i++) {
        await wait(43)
        positions.add(await page.locator('#prompt').evaluate((e) => e.style.transform))
      }
      await page.keyboard.up(code)
    }
    assert(Math.hypot(start.x - t.crew[0].x, start.z - t.crew[0].z) > 1)
    assert.equal(positions.size, 1, 'the sled keys stay in the same place for pushers and riders')
  }
  await steer(['d', 's'])
  await shot('sled-turn')
  await key('g')
  await until(() => !t.crew[0].sled)
  await key('v')
  await text('#prompt', 'Dismount')
  await steer(['a', 'w'])
  await key('v')
  await until(() => !t.crew[0].sled)
  t.change((s) => {
    s.sleds = []
  })
  mark('A loaded sled shows E, G and V together. Steering and exit keys follow the occupied seat.')
  t.change((s) => {
    for (const k of Object.keys(s.stock)) s.stock[k] = 25
  })
  t.pose(0, bench.x, bench.z + 2)
  await text('#prompt', 'Workbench')
  await key('Tab')
  await click('[data-family="Mobility"]')
  const sled = page.locator('.entry:has([data-craft="sled"])')
  await sled.waitFor({ state: 'visible' })
  assert.doesNotMatch(await sled.innerText(), /barrel|explosive|ramming|instant blast/i)
  await click('[data-family="Weapons"]')
  await visible('[data-craft="shotgun"]')
  await hidden('#note')
  await shot('bench')
  await click('[data-craft="shotgun"]')
  await until(() => t.crew[0].hand?.kind === 'shotgun')
  await hidden('#modal')
  await key('m')
  await visible('[data-pin="fen"]')
  await fit('#modal .panel,.map-page,.map')
  for (const code of ['w', 'f', 'c', 'Space']) await key(code)
  await key('x')
  await hidden('#modal')
  await text('#held', 'Shotgun')
  await key('m')
  await visible('[data-pin="fen"]')
  await page.locator('[data-pin="fen"]').hover()
  await text('.map-note', 'Wisp Fen')
  await visible('.map-target')
  await shot('map')
  await click('[data-pin="fen"]')
  await text('#guide', 'Wisp Fen')
  assert.equal(t.crew[0].hand?.kind, 'shotgun')
  assert.equal(t.crew[0].fireAt, 0)
  assert.equal(t.crew[0].swingAt, 0)
  assert.equal(t.crew[0].y, 0)
  await key('j')
  await text('#context', 'Attack')
  await key('c')
  await until(() => t.crew[0].fireAt > 0)
  await visible('#dot.cooling')
  await key('2')
  await until(() => !t.crew[0].hand)
  mark('Map pins a waypoint without firing, jumping, dropping or slapping')
  t.change((s, crew) => {
    crew[0].pack[2] = { kind: 'saw', id: ++s.serial }
  })
  t.pose(0, mill.x, mill.z + 1.8)
  await text('#prompt', 'Magic Mill')
  await key('3')
  await text('#held', 'Saw')
  await key('e')
  await click('[data-queue="car"]')
  await text('#mill', 'Click or C')
  const finish = t.s.mill.running.finish
  await key('Tab')
  await visible('#modal')
  await key('c')
  await key('x')
  await hidden('#modal')
  assert.equal(t.crew[0].boostAt, 0)
  await key('c')
  await until(() => t.crew[0].boostAt > 0)
  assert.equal(t.s.mill.running.finish, finish - tune.clickGain)
  await shot('boost')
  await key('3')
  await until(() => !t.crew[0].hand)
  mark('C fires a weapon and boosts the mill once per stroke while menus block both')
  t.pose(0, chest.x, chest.z + 1.8)
  t.change((s) => s.shelf.push({ id: ++s.serial, kind: 'console' }))
  await text('#prompt', 'Shared chest')
  await key('3')
  await text('#held', 'Saw')
  await key('Tab')
  await text('#modal', 'Taking an item stows your gear')
  await click('[data-take]')
  await until(() => t.crew[0].hand?.kind === 'console')
  assert(t.crew[0].pack.some((q) => q?.kind === 'saw'))
  t.pose(0, wrap.x, wrap.z + 2.02)
  await text('#prompt', 'Wrap')
  await text('#prompt [data-paper="basic"]', 'Basic paper')
  await key('Tab')
  await visible('[data-wrap="basic"][aria-pressed="true"]')
  await text('#modal', 'Bow station')
  assert.equal(await page.locator('[data-wrap="ribbon"]').count(), 0)
  await fit('#modal .panel,#modal .menu-body')
  await key('Tab')
  await hidden('#modal')
  await until(() => t.s.now - t.crew[0].useAt >= tune.pickDelay)
  await key('e')
  await until(() => !!t.s.fold)
  assert.equal(t.s.fold.wrap, 'basic')
  t.advance(tune.fold + 100)
  await text('#prompt', 'Take parcel')
  assert(!t.crew[0].hand)
  await key('e')
  await text('#prompt', 'turn right')
  t.pose(0, bowMat.x, bowMat.z + 1.7)
  await text('#prompt', 'Tie a bow')
  await until(() => t.s.now - t.crew[0].useAt >= tune.pickDelay)
  await key('e')
  await until(() => !!t.s.tying)
  t.advance(tune.tieBow + 100)
  await text('#prompt', 'Take parcel with bow')
  assert(!t.crew[0].hand)
  await key('e')
  await until(() => t.crew[0].hand?.bow)
  mark('Ribbon bows unlocks the right mat. E takes, places and collects the same gift.')
  t.change((s, crew) => {
    s.shelf.push(crew[0].hand)
    crew[0].hand = null
  })
  await key('m')
  await page.locator('[data-pin="cone"]').hover()
  await text('.map-note', 'Pinecone')
  assert.equal(await page.locator('.map .bough').count(), 0)
  await sizes(async () => unobstructed('.map-pin'))
  await page.locator('#note').waitFor({ state: 'hidden' })
  await shot('pinecone-map')
  await click('[data-pin="cone"]')
  await text('#guide', 'Pinecone')
  const branch = patches.find((k) => k.item === 'cone' && k.high === 1)
  t.pose(0, branch.x, branch.z + 0.8)
  t.pose(1, branch.x, branch.z + 1.8)
  await text('#prompt', 'Rider picks with E')
  send(crew[0], 'lift')
  await text('#prompt', 'Take pinecone')
  await wait(850)
  await shot('shoulders')
  await key('e')
  await until(() => t.crew[0].hand?.items?.includes('cone'))
  await key('q')
  await until(() => !t.crew[0].on)
  mark('The map leaves the branches unmarked. Blue lifts Red and Red picks a pinecone.')
  // A dropped mixed bundle may be the last source of a needed ingredient.
  t.change((s, crew) => {
    crew[0].hand = null
    for (const patch of patches) if (patch.item === 'cone') s.patches[patch.id] = 0
    s.dropped.push({
      at: s.now - 1000,
      x: -6.5,
      z: -28,
      from: { x: -6.5, z: -28 },
      item: { id: ++s.serial, kind: 'bundle', items: ['stick', 'cone', 'stick'] },
    })
  })
  await key('m')
  await click('[data-pin="cone"]')
  await text('#guide', 'Pinecone bundle')
  await key('j')
  mark('A material pin finds a dropped mixed bundle after the last patch is spent')

  // Console first in the ledger and then first in the unpaid queue. A
  // crew following J still has four minutes of useful daylight for cars.
  t.change((s) => {
    s.day = 3
    s.shelf = []
    s.mill = newMachine()
    s.orders = [
      { kind: 'console', day: 3, qty: 1, done: 0 },
      { kind: 'car', day: 3, qty: 3, done: 0 },
    ]
    s.stock.wood = 6
    s.stock.ore = 2
    s.stock.wisp = 0
  })
  t.pose(0, mill.x, mill.z + 1.8)
  await text('#prompt', 'Magic Mill')
  await key('j')
  await text('#order', '01:00 left')
  await text('#lesson', 'Queue a car')
  await key('e')
  await click('[data-queue="console"]')
  await until(() => t.s.mill.queue[0]?.kind === 'console')
  await text('#mill', 'Wisp Fen at dusk')
  await text('#lesson', 'Queue a car')
  await hidden('#note')
  await shot('before-dusk')
  t.advance(t.s.deadline - t.s.now - tune.duskStart - 27000)
  // At the mill the signposted gate leads the route to Wisp Fen.
  await text('#order', 'Wisp Fen · Dusk in')
  await text('#guide', 'Wisp Fen')
  // The rotating arrow can extend past its flex box. Measure the
  // visible label and arrow separately against the viewport.
  await fit('#order,#guide .plaque,#guide .shaft .icon')
  await shot('head-to-fen')
  t.advance(t.s.deadline - t.s.now - tune.duskStart)
  await text('#lesson', 'Gather 1 wisp')
  await text('#guide', 'Wisp')
  await text('#warning', 'Dusk · Wisps are out!')
  assert.doesNotMatch(await page.innerText('#warning'), /wolf bites/i)
  await shot('wisp-time')
  await key('j')
  mark('J guides players past a waiting console to a car, then locates a live wisp at dusk')

  // A deliberately busy yard. Hold attackers in place during the viewport
  // changes so the test stresses layout rather than player survivability.
  function crowd(siege) {
    const spots = [
      [0, 14],
      [-0.35, 12.6],
      [0.55, 11.4],
      [0.05, 10.6],
      [-0.5, 11.5],
      [0.88, 12.4],
    ]
    spots.forEach(([x, z], i) => t.pose(i, x, z))
    t.change((s, crew) => {
      crew.forEach((q, i) => {
        q.hp = i === 1 ? 0 : 22 + i * 8
        q.hitAt = s.now
      })
      const local = crew[0]
      local.hand = siege
        ? { kind: 'shotgun', id: ++s.serial }
        : { kind: 'bundle', id: ++s.serial, items: ['stick', 'cone', 'stone', 'wisp'] }
      local.pack = ['bow', 'saw', 'scissors'].map((kind) => ({ kind, id: ++s.serial }))
      // Reposition the live boss. Removing him records fatal damage on
      // the shared document and would end the siege before the layout check.
      s.enemies = s.enemies.filter((e) => e.kind === 'santa')
      if (siege) {
        assert.equal(s.enemies.length, 1)
        Object.assign(s.enemies[0], { x: -2, z: 6, attackAt: 0, stunUntil: s.now + 30_000 })
      }
      for (const [x, z] of [
        [-1, 10],
        [0, 8.5],
        [2, 9],
        [-2, 12],
        [1, 7],
      ]) {
        const kind = siege ? 'minion' : x === 0 ? 'bear' : 'wolf'
        spawnEnemy(s, kind, { x, z }, 30_000).stunUntil = s.now + 30_000
      }
    })
  }
  const overlay =
    '#boss,#lesson,#warning,#note,#clock,#order,#context,#belt,#guide,#prompt,#labels > div'
  async function checkCrowd(name) {
    await text('#prompt', 'Revive Blue')
    await visible('#warning')
    await wait(500)
    await sizes(async (width) => {
      await key('n')
      await visible('#note')
      await wait(100)
      await shot(name + '-' + width)
      await fit(overlay)
      await unobstructed(overlay)
      assert.ok((await page.locator('#labels .swatch:visible').count()) >= 4)
      assert.ok((await page.locator('#labels .enemy:visible').count()) >= 3)
    })
  }
  t.change((s) => {
    s.day = 4
    s.dusk = true
    s.deadline = s.now + tune.duskStart / 2
    s.started = s.deadline - tune.duration
    s.score = 59
    s.bank = 17
    s.made = 24
    s.orders = ['car', 'train', 'bird', 'robot', 'console', 'robot', 'train', 'console'].map(
      (kind, i) => ({ kind, day: [1, 2, 2, 3, 3, 4, 4, 4][i], qty: i + 4, done: 1 }),
    )
    s.orders.push({ kind: 'walkieTalkie', day: 4, qty: 2, done: 0 })
    s.parked = ['robot', 'train', 'console'].map((kind) => ({
      kind,
      wrap: 'ribbon',
      id: ++s.serial,
      forDay: 4,
    }))
  })
  crowd(false)
  await checkCrowd('dusk')
  mark(
    'Dusk, long inventory, four current orders, five debts, ally HP, revive and wildlife fit together',
  )
  await page.keyboard.press('e', { delay: tune.reviveHold + 110 })
  await until(() => t.crew[1].hp === 50)
  t.pose(0, -6, 17)
  t.change((s, crew) => {
    crew[0].hp = 0
    crew[0].hand = null
  })
  await text('#guide', 'Crawl to')
  await text('#warning', 'WASD')
  await key('m')
  await visible('.map-elf.down.self')
  await text('#menu-health', 'Downed')
  await text('#modal footer', 'Down')
  await text('#menu-health', 'X to crawl')
  await key('x')
  mark(
    'Holding E revives a teammate at half health. Downed elves see a helper and a distinct map symbol.',
  )
  t.advance(t.s.deadline - t.s.now)
  await text('#boss .clearing', '5 enemies left')
  await hidden('#clock')
  await hidden('#tally')
  await sizes(async () => {
    await fit(overlay)
    await unobstructed(overlay)
  })
  t.change((s) => {
    s.enemies = []
  })
  t.advance(1)
  mark('The bell keeps the square live and counts the five enemies until they are gone.')
  t.advance(3000)
  await text('#tally', 'Day 4 complete')
  await wait(900)
  assert.equal(await page.locator('[data-missing]').count(), 6)
  await text('[data-missing="train"]', '13 trains')
  await text('[data-missing="walkieTalkie"]', '2 walkie talkies')
  await sizes(async (width) => {
    await fit('#tally .panel,.review,.missing')
    await unobstructed('[data-missing],#next-night,.groups,.postal,.scoreline')
    await shot('tally-' + width)
  })
  mark(
    'Nine incomplete order lines roll up to six illustrated, counted designs at all three sizes',
  )
  // Capturing all three sizes can outlast the tally. The upgrade screen
  // clears its deadline, so advancing again would rewind the fixture clock.
  if (t.s.phase === 'tally') t.advance(t.s.deadline - t.s.now)
  await visible('[data-ready]')
  // The host can see the upgrade screen while guests are still on the tally.
  await until(() => crew.every((room) => room.s.phase === 'snowflake'))
  for (const room of crew) send(room)
  await click('[data-ready]')
  await text('#clock', 'Dec 24')
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.lastTally)
  t.change((s, crew) => {
    crew[0].hand = { kind: 'shotgun', id: ++s.serial }
  })
  await text('#context', 'Revive a fallen elf')
  await text('#context', 'F Strike')
  await text('#context', 'Attack')
  await text('#context', 'Find Santa')
  crowd(true)
  await visible('#boss')
  await checkCrowd('siege')
  await key('m')
  await text('#modal', 'Fight together')
  t.change((s, crew) => {
    crew[1].hp = 50
  })
  await click('[data-guide]')
  await text('#guide', 'Santa')
  mark(
    'Boss threshold, damage warning and team labels remain clear. The siege map can pinpoint Santa.',
  )
  // A revive or station can own E while the player can still strike a
  // minion. Verify the displayed target and that the real stroke lands.
  const minion = t.s.enemies.find((e) => e.kind === 'minion')
  const initialHP = minion.hp
  t.change((s, crew) => {
    crew[1].hp = 0
    minion.x = crew[0].x
    minion.z = crew[0].z - 1
  })
  await text('#prompt', 'Revive Blue')
  await text('#context', 'F Strike Minion')
  await hidden('#note')
  await shot('revive-and-strike')
  await key('f')
  await until(() => minion.hp < initialHP)
  assert.equal(t.crew[1].hp, 0)
  mark('An equipped fighter sees the siege controls and can strike while E offers a revive')
  await key('m')
  await text('#menu-health', 'Minion nearby')
  t.change((s, crew) => {
    crew[0].hp = 12 + attackSpec(minion).damage
    crew[0].hitAt = s.now
    minion.z = crew[0].z - 1
    minion.attackPos = { x: crew[0].x, z: crew[0].z }
    minion.attackAt = s.now + 30_000
    minion.stunUntil = minion.readyAt = 0
  })
  await text('#menu-health', 'Dodge!')
  await fit('#modal .panel,#modal header')
  await unobstructed('#modal header > *')
  await shot('map-danger')
  minion.attackAt = t.s.now
  await until(() => t.crew[0].hp === 12)
  minion.stunUntil = t.s.now + 30_000
  await text('#menu-health', '12')
  await key('h')
  await text('#menu-health', '12')
  await key('x')
  await text('#belt .hp', '12')
  mark(
    'The map and help show live health and warn of incoming attacks while the world keeps moving',
  )
  // An eastern guard can read remaining cover and the trap timer without
  // losing the oncoming threat. Damage labels clear as the dust settles.
  t.pose(0, 16, 11)
  t.change((s) => {
    for (const e of s.enemies) e.stunUntil = s.now + 90000
    s.defenses = ['barricade', 'trap', 'turret'].map((kind, i) => ({
      id: ++s.serial,
      kind,
      x: 11.8 + i * 3.15,
      z: 5,
      yaw: 0,
      hp: [170, 85, 45][i],
      hitAt: i === 1 ? 0 : s.now,
      fireAt: i === 1 ? s.now : 0,
    }))
  })
  await text('#labels .defense:visible', 'Barricade · 170 HP')
  await text('#labels .defense:visible', 'Turret · 45 HP')
  await text('#labels .defense:visible', 'Trap resets in')
  await wait(460)
  await fit(overlay)
  await unobstructed(overlay)
  await shot('cover')
  t.change((s) => {
    s.defenses[0].hp = 0
    s.defenses[0].hitAt = s.now
    s.defenses[1].fireAt = s.now - tune.trapReset
  })
  await text('#labels .defense:visible', 'Barricade broken')
  await hidden('#labels .defense:visible:has-text("Trap resets")')
  await shot('broken')
  t.change((s) => {
    s.defenses[0].hitAt = s.now - 3000
    s.defenses[2].hitAt = s.now - 6000
  })
  await page.waitForFunction(() => !document.querySelector('#labels .defense:not([hidden])'))
  mark('Damaged cover, broken barricades and trap reset times are visible at the point of use')
  // A dropped connection from the last possible rescuer must not end
  // the siege. On return that player can help as usual.
  const blue = crew[0]
  const id = blue.id
  t.change((s, seats) => {
    for (const e of s.enemies) e.stunUntil = s.now + 90000
    for (const p of seats) p.hp = p.id === id ? 100 : 0
  })
  await text('#warning', 'crawl')
  await t.disconnect(id)
  await text('#warning', 'reconnect')
  await shot('rescuer-away')
  const back = await t.join(id)
  crew[0] = back
  await text('#warning', 'crawl')
  assert.equal(t.s.phase, 'siege')
  assert.equal(back.id, id)
  mark('Downed players can see that their last rescuer is reconnecting')
  t.change((_, seats) => {
    for (const p of seats) p.hp = 0
  })
  await until(() => t.s.phase === 'defeat')
  t.advance(7500)
  await visible('#again')
  await text('#closing-score', 'Santa’s reign of terror continues.')
  await Promise.all(crew.splice(0).map((player) => t.disconnect(player.id)))
  await until(() => t.crew.filter((p) => p.connected).length === 1)
  const replayLink = page.url()
  await click('#again')
  await text('#ready', 'Start')
  await click('[data-difficulty=hard]')
  await click('#ready')
  await click('#solo-continue')
  await visible('#clock')
  assert.equal(t.s.dayCrew, 1)
  assert.equal(t.s.difficulty, 'hard')
  t.change((_, seats) => {
    for (const p of seats) p.hp = 0
  })
  await until(() => t.s.phase === 'defeat')
  t.advance(3000)
  await click('#again')
  await visible('#lobby [data-difficulty=easy][aria-pressed=true]')
  assert.equal(page.url(), replayLink)
  assert.equal(t.s.phase, 'waiting')
  await shot('invite-again')
  await click('#invite')
  await page.waitForFunction(
    () =>
      (!document.querySelector('#note').hidden &&
        document.querySelector('#note').textContent.includes('Invite copied')) ||
      document.querySelector('#invite-dialog').open,
  )
  if (await page.isVisible('#invite-dialog')) await key('x')
  const fresh = await t.join(id)
  crew.push(fresh)
  await text('#status', '0 of 2 ready')
  await click('[data-difficulty=medium]')
  await until(() => fresh.s.difficulty === 'medium')
  send(fresh)
  await text('#status', '1 of 2 ready')
  await click('#ready')
  await text('#clock', 'Dec 13')
  assert.equal(t.s.difficulty, 'medium')
  assert.equal(t.s.days, 12)
  assert.equal(t.s.score, 0)
  mark('An elf alone after defeat can click Invite and replay with a returning friend')
  assert.deepEqual(errors, [])
  await writeFile(
    folder + '/hud.json',
    JSON.stringify(
      {
        viewports,
        fixture: 'Built client, five Automerge peers, controlled state, positions and clock',
        checks,
        errors,
      },
      null,
      2,
    ) + '\n',
  )
} catch (error) {
  await shot('failure').catch(() => {})
  console.error(errors, error)
  process.exitCode = 1
} finally {
  await browser.close()
  await game.close()
}
