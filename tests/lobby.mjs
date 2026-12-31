import { browserGame } from './browser-game.mjs'
import sharp from 'sharp'
// Hold real requests during boot, then listen to the actual
// Web Audio outputs under both Chromium autoplay policies.
import {
  agree,
  assert,
  dist,
  driver,
  fit,
  key,
  look,
  phase,
  shot,
  sleep,
  tune,
  until,
} from './driver.mjs'
import { icePatches } from '../src/game/ice.ts'
import { bearing } from '../src/game/geometry.ts'

const game = await browserGame()
const paper = Promise.withResolvers()
const models = Promise.withResolvers()
const match = Promise.withResolvers()

// Sample the hat and coat under the local marker, then at the center
// of the chase camera. An unassigned lobby should contain neither costume.
async function costume(png, x = 0.5) {
  const rgb = await sharp(png)
    .resize(1280, 720)
    .extract({ left: Math.round(1280 * x) - 29, top: 380, width: 58, height: 194 })
    .removeAlpha()
    .raw()
    .toBuffer()
  let red = 0,
    blue = 0
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i],
      g = rgb[i + 1],
      b = rgb[i + 2]
    if (r - g > 50 && r - b > 50) red++
    if (b - r > 36 && b - g > 20 && r < 85) blue++
  }
  if (Math.max(red, blue) < 700) return null
  return red > blue ? 'Red' : 'Blue'
}

async function hold(context, i) {
  if (i) return
  // Some drivers never report warm-up completion when several games
  // share the GPU. The ordinary first draw must remain available.
  await context.addInitScript(() => {
    WebGL2RenderingContext.prototype.clientWaitSync = function () {
      window.fencePolled = true
      return this.TIMEOUT_EXPIRED
    }
  })
  await context.route('**/santa-letter.webp', async (r) => {
    await paper.promise
    await r.continue()
  })
  await context.route('**/models/{landmarks,grove,cast}.glb*', async (r) => {
    await models.promise
    await r.continue()
  })
  await context.route('**/assets/worker-*.js', async (r) => {
    await match.promise
    await r.continue()
  })
}
async function listen(a) {
  await a.page.waitForFunction(() =>
    ['forest', 'gust', 'dreams'].every((clip) => {
      const sound = window.playing(clip)
      return sound?.loop && sound.level > 0.01 && sound.rms > 0.00002
    }),
  )
  await a.page.waitForFunction(() => window.mixRms() > 0.0003)
  assert.equal(await a.page.isVisible('#enable-sound'), false)
}
const bell = (a, count) =>
  a.page.waitForFunction(
    (n) => window.readCues().filter((e) => e.name === 'chime').length === n,
    count,
  )
async function checkLobby() {
  const d = await driver(game, {
    audio: true,
    autoplayPolicy: 'document-user-activation-required',
  })
  try {
    const red = await d.open(game.url, 0)
    const { page } = red
    await page.waitForSelector('#enable-sound')
    await shot(red, 'waiting')
    const original = page.viewportSize()
    assert(await page.locator('#start-keys').isHidden())
    assert.doesNotMatch(await page.innerText('#lobby'), /Double-click to capture/)
    for (const [width, height] of [
      [1280, 720],
      [1024, 600],
      [800, 600],
      [612, 440],
    ]) {
      await page.setViewportSize({ width, height })
      const [panel, letter] = await fit(red, ['#lobby .panel', '#santa-letter'])
      assert(letter.left + letter.width <= panel.left)
    }
    await page.setViewportSize({ width: 320, height: 640 })
    const [title, buttons] = await fit(red, ['#lobby .wordmark', '#room', '#info', '#controls'])
    assert(title.left + title.width <= buttons.left)
    await page.setViewportSize(original)
    assert.equal(await page.evaluate(() => window.readCues().length), 0)
    await page.click('#enable-sound')
    await listen(red)
    await key(red, 'k')
    await page.waitForFunction(() => window.mixer('dreams')[1] < 0.001)
    assert(await page.evaluate(() => window.mixer('forest').at(-1) > 0.8))
    await key(red, 'k')
    await key(red, 'n')
    await page.waitForFunction(() => window.mixRms() < 0.00001)
    await key(red, 'n')
    await listen(red)
    console.log('✓ Sound unlocks in the waiting room. K mutes music and N mutes the whole mix.')
    const start = page.getByRole('button', { name: 'Start', exact: true })
    await start.click()
    await page.click('#solo-invite')
    await page.waitForSelector('#solo', { state: 'hidden' })
    const link = await page.evaluate(() => navigator.clipboard.readText())
    assert.equal(link, page.url())
    await start.click()
    const blue = await d.open(link, 1, 1024, 576)
    await page.waitForSelector('#solo', { state: 'hidden' })
    await page.getByRole('button', { name: 'Ready up' }).waitFor()
    assert(!red.p.ready)
    await bell(red, 1)
    await key(blue, 'i')
    await listen(blue)
    await page.click('#ready')
    await agree(d.crew, (a) => a.s.phase === 'waiting' && a.s.players[red.p.id].ready)
    await Promise.all([bell(red, 2), bell(blue, 1)])
    // Wait for the clouds to clear before comparing both views.
    await blue.page.waitForTimeout(1750)
    const places = []
    for (const elf of [red, blue]) {
      const x = await elf.page.locator('#lobby-you:visible').evaluate((tag) => {
        const box = tag.getBoundingClientRect()
        return (box.left + box.width / 2) / innerWidth
      })
      places.push(x)
      const png = await shot(elf, elf === red ? 'host-ready' : 'ready')
      assert.equal(await costume(png, x), elf.p.name)
    }
    assert(places[0] < 0.5 && places[1] > 0.5)
    const boots = d.crew.map(({ p }) => [p.x, p.z])
    await page.click('#info')
    await page.waitForSelector('#about[open]')
    await blue.page.click('#ready')
    await phase(d.crew, 'working')
    await page.locator('#about').waitFor({ state: 'hidden' })
    await page.locator('#info').waitFor({ state: 'hidden' })
    await blue.page.waitForTimeout(1200)
    assert.deepEqual(
      d.crew.map(({ p }) => [p.x, p.z]),
      boots,
    )
    for (const elf of [red, blue]) {
      assert(await elf.page.locator('#lobby-you').isHidden())
      assert.match(await elf.page.innerText('#context'), /WASD/)
      assert(await elf.page.locator('#prompt').isHidden())
      const png = await shot(elf, elf === red ? 'host-working' : 'working')
      assert.equal(await costume(png), elf.p.name)
    }
    for (const a of d.crew) {
      await a.page.waitForFunction(
        () => window.playing('daybreak')?.level > 0.15 && window.playing('dreams').level < 0.001,
      )
      for (const name of ['forest', 'gust', 'dreams', 'daybreak']) {
        const count = await a.page.evaluate(
          (n) => window.readCues().filter((c) => c.name === n).length,
          name,
        )
        assert.equal(count, 1, name)
      }
    }
    assert.deepEqual(d.errors, [])
    console.log(
      '✓ Both elves hear the ready mark and transition to morning without restarting the forest.',
    )
    const { round, deadline } = red.s
    const seats = d.crew.map((elf) => [elf.id, elf.p.i])
    await key(blue, 'h')
    const restart = blue.page.getByRole('button', { name: 'Restart Game' })
    const prompt = blue.page.getByRole('dialog', { name: 'Restart Game' })
    await restart.waitFor()
    await fit(blue, ['[data-restart]', '[data-new-room]'])
    await shot(blue, 'restart-controls')
    await restart.click()
    await prompt.getByText('Are you sure you want to end this game and start a new one?').waitFor()
    const no = prompt.getByRole('button', { name: 'No', exact: true })
    assert(await no.evaluate((button) => button === document.activeElement))
    await shot(blue, 'restart-prompt')
    await no.click()
    await prompt.waitFor({ state: 'hidden' })
    await restart.click()
    await key(blue, 'Escape')
    await prompt.waitFor({ state: 'hidden' })
    for (const elf of d.crew) {
      assert.equal(elf.s.round, round)
      assert.equal(elf.s.deadline, deadline)
    }
    await restart.click()
    await prompt.getByRole('button', { name: 'Yes' }).click()
    await phase(d.crew, 'waiting')
    await page.getByText('Game restarted', { exact: true }).waitFor()
    for (const elf of d.crew) {
      await elf.page.getByRole('button', { name: 'Ready up' }).waitFor()
      assert.equal(elf.page.url(), link)
      assert.equal(elf.s.round, round + 1)
      assert(!elf.p.ready)
    }
    assert.deepEqual(d.crew.map((elf) => [elf.id, elf.p.i]), seats)
    await key(blue, 'l')
    await blue.page.waitForFunction(() => !!document.fullscreenElement)
    await page.click('#ready')
    await blue.page.click('#ready')
    await phase(d.crew, 'working')
    await page.waitForSelector('#start-keys')
    await blue.page.waitForSelector('#play:visible')
    assert(await blue.page.locator('#start-keys').isHidden())
    await key(blue, 'l')
    await blue.page.waitForFunction(() => !document.fullscreenElement)
    await sleep(200)
    assert(await blue.page.locator('#start-keys').isHidden())
    assert.equal(blue.s.day, 1)
    assert.equal(red.s.dayCrew, 2)
    assert.deepEqual(d.errors, [])
    console.log('✓ A guest can cancel or restart for both elves, keeping their seats and invite.')
  } finally {
    await d.browser.close()
  }
}
async function checkSolo() {
  const d = await driver(game)
  try {
    const red = await d.open(game.url, 0)
    const { page } = red
    const start = page.getByRole('button', { name: 'Start', exact: true })
    await start.click()
    const dialog = page.getByRole('dialog', { name: 'Elves need to work together!' })
    await dialog.getByText('Are you sure you want to start on your own?', { exact: true }).waitFor()
    assert.equal(red.s.phase, 'waiting')
    assert(!red.p.ready)
    await shot(red, 'solo')
    await key(red, 'Escape')
    await dialog.waitFor({ state: 'hidden' })
    await start.click()
    await page.setViewportSize({ width: 320, height: 640 })
    await fit(red, ['#solo', '#solo-invite', '#solo-continue'])
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await phase(d.crew, 'working')
    await page.waitForSelector('#play:visible')
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector('#yard'))
    assert.equal(red.s.dayCrew, 1)
    await fit(red, ['#start-keys', '#belt', '#context'])
    await key(red, 'l')
    await page.waitForFunction(() => !!document.fullscreenElement)
    await page.locator('#start-keys').waitFor({ state: 'hidden', timeout: 1000 })
    await key(red, 'l')
    await page.waitForFunction(() => !document.fullscreenElement)
    await sleep(200)
    assert(await page.locator('#start-keys').isHidden())
    await key(red, 'h')
    await page.getByRole('button', { name: 'Restart Game' }).click()
    await fit(red, ['#restart-game', '#restart-yes'])
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await phase(d.crew, 'waiting')
    await start.waitFor()
    assert.deepEqual(d.errors, [])
    console.log('✓ A lone elf can start day one, then return to the lobby with Restart Game.')
  } finally {
    await d.browser.close()
  }
}
async function checkSnow() {
  const d = await driver(game, { audio: true })
  try {
    const [host, guest] = await d.pair()
    const { page } = guest
    const start = { ...guest.p }
    const other = { ...host.p }
    await page.waitForSelector('#lobby-you:visible')
    // Bring the window into focus, click again, then drag on both axes.
    // Neither an idle elf nor a roaming one should receive an action.
    async function focusYard() {
      const presses = guest.presses
      await page.mouse.click(610, 345)
      await page.mouse.click(610, 345)
      await page.mouse.move(490, 391)
      await page.mouse.down()
      await page.mouse.move(715, 269, { steps: 5 })
      await page.mouse.up()
      const frames = guest.frames
      await until(() => guest.frames > frames + 3)
      assert.equal(guest.presses, presses)
      assert(!(await page.evaluate(() => !!document.pointerLockElement)))
    }
    await focusYard()
    assert(!guest.p.roaming && !guest.p.swingAt)
    assert.equal(host.p.hp, other.hp)
    await Promise.all(d.crew.map(listen))
    await page.keyboard.press('f')
    await agree(d.crew, (p) => p.s.players[host.id].hp === other.hp - 5)
    assert(!guest.p.ready && !host.p.ready)
    assert(!host.p.roaming)
    assert(host.p.hitAt > 0)
    await host.page.locator('#lobby-you').filter({ hasText: '95 HP' }).waitFor()
    assert(await page.isVisible('#lobby-you'))
    assert.equal(guest.input.yaw, other.yaw)
    // A quick pair of follow-ups should register once each on both screens.
    for (const hp of [90, 85]) {
      await until(() => guest.s.now - guest.p.swingAt >= 235)
      await page.keyboard.press('f')
      await agree(d.crew, (p) => p.s.players[host.id].hp === hp)
    }
    for (const p of d.crew)
      await p.page.waitForFunction(
        () => window.readCues().filter((e) => e.name === 'slap').length >= 3,
      )
    await page.keyboard.down('w')
    await until(() => dist(start, guest.p) > 2)
    await page.keyboard.press('Space')
    await until(() => guest.p.y > 0.2)
    await page.keyboard.up('w')
    await until(() => !guest.p.y && !guest.p.vx && !guest.p.vz)
    await until(() => dist(host.s.players[guest.id], guest.p) < 0.02)
    assert.equal(dist(other, host.p), 0)
    assert.equal(host.s.phase, 'waiting')
    assert.equal(host.s.deadline, 0)
    await page.waitForFunction(() => window.readCues().some((e) => e.name === 'step'))
    assert(await page.isVisible('#santa-letter'))
    await shot(guest, 'playing-in-snow')
    const swing = guest.p.swingAt
    await until(() => guest.s.now - swing >= tune.lobbySlapCooldown)
    await page.click('#ready')
    await agree(d.crew, (p) => p.s.players[guest.id].ready)
    const ready = { ...guest.p }
    await focusYard()
    assert.equal(guest.input.yaw, ready.yaw)
    assert.equal(guest.p.swingAt, swing)
    for (const p of d.crew)
      assert.equal(
        await p.page.evaluate(() => window.readCues().filter((e) => e.name === 'slap').length),
        3,
      )
    assert(guest.p.ready)
    await page.keyboard.down('d')
    await until(() => dist(guest.p, ready) > 1)
    await page.keyboard.up('d')
    await until(() => !guest.p.vx && !guest.p.vz)
    await host.page.click('[data-difficulty=hard]')
    await agree(d.crew, (p) => p.s.difficulty === 'hard' && p.s.days === 12 && p.s.players[guest.id].ready)
    const before = { ...guest.p }
    // Release a lobby click after Start while the host keeps moving.
    await page.mouse.move(610, 345)
    await page.mouse.down()
    await host.page.keyboard.down('s')
    await until(() => dist(other, host.p) > 1)
    await host.page.click('#ready')
    await phase(d.crew, 'working')
    await page.mouse.up()
    for (const p of d.crew) {
      assert(Object.values(p.s.players).every((q) => q.hp === tune.maxHealth && !q.hitAt))
    }
    const crossing = { ...host.p }
    await until(() => dist(crossing, host.p) > 1.5)
    await host.page.keyboard.up('s')
    await agree(d.crew, (p) => dist(p.s.players[guest.id], before) < 0.03)
    assert.equal(guest.p.yaw, before.yaw)
    assert(!guest.p.roaming && !guest.p.activity && !guest.p.swingAt)
    assert(!(await page.evaluate(() => !!document.pointerLockElement)))
    await look(guest, before.yaw + 0.35, 60)
    assert.deepEqual(d.errors, [])
    console.log(
      '✓ Lobby clicks and drags are inert. Walking carries through Start and mouse look unlocks.',
    )
  } finally {
    await d.browser.close()
  }
}
async function checkLobbyFalls() {
  // Stage one last hit and a short run-up to the pond. All input, damage,
  // movement and sound playback go through the normal two-player paths.
  const staged = await browserGame({ staged: true })
  const d = await driver(staged, { audio: true })
  const { room, crew } = d
  try {
    const [red, blue] = await d.pair()
    await d.invite(blue)
    await Promise.all(crew.map(listen))
    room.change((s, [, victim]) => {
      victim.hp = tune.lobbySlapDamage
      victim.hitAt = s.now - 1000
    })
    await agree(crew, (p) => p.s.players[blue.id].hp === tune.lobbySlapDamage)
    await red.page.keyboard.press('f')
    await agree(crew, (p) => p.s.players[blue.id].hp === 0)
    await blue.page.locator('#lobby-you').filter({ hasText: 'Down' }).waitFor()
    await red.page.keyboard.down('e')
    await sleep(tune.reviveHold + 250)
    await red.page.keyboard.up('e')
    assert(!red.p.revive && !blue.p.hp)
    await shot(blue, 'down-in-snow')
    await blue.page.keyboard.press('e')
    await agree(crew, (p) => p.s.players[blue.id].activity?.kind === 'angel')
    const [west] = icePatches
    room.pose(0, west.x + 8, west.z)
    await until(() => red.p.x < west.x + 8.1)
    await red.page.keyboard.down('a')
    await until(() => red.p.iceSteps > 1, 3500, 'walk onto the ice')
    await red.page.keyboard.up('a')
    await red.page.waitForFunction(() => window.playing('sled')?.level > 0.01, null, {
      timeout: 2000,
    })
    await agree(crew, (p) => p.s.players[red.id].slip && !p.s.players[red.id].vx)
    for (const { page, s } of crew) {
      const cues = await page.evaluate(() =>
        window
          .readCues()
          .filter((e) => e.state === 'running')
          .map((e) => e.name),
      )
      assert(cues.includes('step'))
      assert.equal(cues.filter((n) => n === 'wallop').length, 1)
      assert.equal(cues.filter((n) => n.startsWith('elf-')).length, 1)
      assert.equal(s.phase, 'waiting')
      assert(await page.isVisible('#santa-letter'))
    }
    await blue.page.click('#ready')
    await agree(crew, (p) => p.s.players[blue.id].ready)
    await red.page.click('#ready')
    await phase(crew, 'working')
    for (const p of crew) {
      assert(Object.values(p.s.players).every((q) => q.hp === tune.maxHealth && !q.slip))
    }
    assert.deepEqual(d.errors, [])
    console.log(
      '✓ Both hear the knockout, steps and ice landing. No lobby revive. Both start healthy.',
    )
  } finally {
    await d.browser.close()
    await staged.close()
  }
}
async function checkFullLobby() {
  const d = await driver(game)
  const friends = []
  try {
    const host = await d.open(game.url, 0)
    const link = host.page.url()
    for (let i = 1; i < 9; i++) friends.push(await d.room.join('friend-' + i, link.split('#')[1]))
    const guest = await d.open(link, 9)
    const { page } = guest
    await page.waitForSelector('#roster > :nth-child(10)')
    assert.equal(guest.p.name, 'Onyx')
    for (const friend of friends) friend.send('ready')
    await host.page.click('#ready')
    await page.getByRole('button', { name: 'Ready & start' }).waitFor()
    await fit(guest, ['#roster', '#ready'])
    await shot(guest, 'ten-ready')
    // Even the outermost elf's damaged marker must clear the roster at 4:3.
    await page.setViewportSize({ width: 800, height: 600 })
    const neighbor = friends.find((q) => q.p.i === 7)
    neighbor.send('f', { yaw: bearing(neighbor.p, guest.p) })
    await page.locator('#lobby-you').filter({ hasText: '95 HP' }).waitFor()
    await page.waitForFunction(() => {
      const tag = document.querySelector('#lobby-you').getBoundingClientRect()
      const panel = document.querySelector('#lobby .panel').getBoundingClientRect()
      return tag.left > innerWidth / 2 && tag.right < panel.left
    })
    await fit(guest, ['#roster', '#ready', '#lobby-you'])
    const yaw = guest.p.yaw
    await page.click('#ready')
    await phase(d.crew, 'working')
    assert.equal(guest.s.dayCrew, 10)
    await page.waitForSelector('#play:visible')
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector('#yard'))
    const z = guest.p.z
    await page.keyboard.down('w')
    await until(() => host.s.players[guest.id].z < z - 0.4)
    await page.keyboard.up('w')
    assert(Math.abs(guest.p.yaw - yaw) < 0.01, 'capture changed the initial camera heading')
    assert.deepEqual(d.errors, [])
    console.log('✓ All ten elves can ready up. The host sees the tenth elf move.')
  } finally {
    await d.browser.close()
    await Promise.all(friends.map((p) => d.room.disconnect(p.id)))
  }
}
try {
  await checkSolo()
  await checkLobby()
  await checkSnow()
  await checkLobbyFalls()
  await checkFullLobby()
  const d = await driver(game, {
    audio: true,
    autoplayPolicy: 'no-user-gesture-required',
    prepareContext: hold,
  })
  try {
    const opening = d.open(game.url, 0)
    await until(() => d.crew.length === 1)
    const [red] = d.crew
    const page = red.page
    const meter = page.getByRole('progressbar', { name: /Opening the workshop/ })
    const panel = () =>
      page.locator('#lobby .panel').evaluate((lobby) =>
        [lobby, ...lobby.children].map((part) => {
          const { x, y, width, height } = part.getBoundingClientRect()
          return [part.id, x, y, width, height]
        }),
      )
    await page.waitForFunction(() => document.querySelector('progress')?.value >= 40)
    const half = await meter.evaluate((bar) => bar.position)
    assert(half >= 0.4 && half < 0.6)
    await fit(red, ['#loading', '#load-progress'])
    await page.locator('#lobby[aria-busy=true]').waitFor()
    const before = await panel()
    assert.equal(await page.locator('#status').textContent(), 'Waiting for an elf')
    assert.equal(await page.locator('#ready').textContent(), 'Connecting…')
    assert(await page.locator('#ready').isDisabled())
    assert(await page.locator('#decision').isHidden())
    assert(await page.locator('#edit-elf').isVisible())
    const letter = page.locator('#santa-letter')
    assert(await letter.isHidden())
    paper.resolve()
    await letter.waitFor()
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('#santa-letter')).opacity === '1',
    )
    assert(await page.locator('#yard').isHidden())
    assert(await page.locator('#roster').isVisible())
    await page.click('#edit-elf')
    await page.fill('#elf-name', 'Holly')
    await page.click('#elf-save')
    await page.locator('#roster strong').filter({ hasText: 'Holly' }).waitFor()
    assert.deepEqual(await panel(), before)
    await page.keyboard.press('h')
    await page.waitForSelector('#modal:visible')
    await meter.waitFor({ state: 'hidden' })
    await page.keyboard.press('h')
    await meter.waitFor()
    const size = page.viewportSize()
    await page.setViewportSize({ width: 320, height: 640 })
    await fit(red, ['#loading', '#load-progress', '#lobby .wordmark', '#controls', '#roster', '#ready'])
    await shot(red, 'loading-narrow')
    await page.setViewportSize(size)
    await page.click('[data-difficulty=hard]')
    await page.waitForSelector('[data-difficulty=hard][aria-pressed=true]')
    await page.waitForSelector('[data-days="12"][aria-pressed=true]')
    await page.click('[data-days="5"]')
    await page.waitForSelector('[data-days="5"][aria-pressed=true]')
    const chosen = await panel()
    await shot(red, 'loading-models')
    models.resolve()
    await page.locator('#yard').waitFor({ timeout: 20000 })
    if (await page.locator('#low-graphics').isHidden())
      assert(await page.evaluate(() => window.fencePolled))
    assert(await meter.isHidden())
    assert(await page.locator('#lobby[aria-busy=true]').isVisible())
    assert(await page.locator('#invite').isHidden())
    assert.equal(red.frames, 0)
    assert.deepEqual(await panel(), chosen)
    assert(await page.locator('#ready').isDisabled())
    assert(await page.locator('#decision').isHidden())
    // Hold the worker until the initial canvas fade has finished.
    await page.waitForTimeout(650)
    assert.equal(await costume(await shot(red, 'connecting')), null)
    await page.keyboard.press('h')
    await page.waitForSelector('#modal:visible')
    match.resolve()
    await until(() => red.frames > 0)
    assert(await page.locator('#modal').isVisible())
    await page.keyboard.press('h')
    await page.locator('#modal').waitFor({ state: 'hidden' })
    await opening
    await until(() => red.s?.difficulty === 'hard' && red.s.days === 5)
    assert.equal(red.s.phase, 'waiting')
    assert.equal(red.p.name, 'Holly')
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor()
    await page.waitForSelector('#decision:visible')
    assert.deepEqual(await panel(), chosen)
    assert.equal(await page.locator('progress').evaluate((bar) => bar.position), 1)
    assert(await meter.isHidden())
    console.log(
      '✓ The lobby holds its position until Start. Early settings and elf edits carry over.',
    )
    await listen(red)
    // The guest arrives without the host's programmatic progress queries.
    const guest = await d.open(await d.invite(red), 1)
    await listen(guest)
    assert.deepEqual(d.errors, [])
    console.log('✓ When autoplay is allowed, a new guest hears the lobby before any input.')
  } finally {
    paper.resolve()
    models.resolve()
    match.resolve()
    await d.browser.close()
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await game.close()
}
