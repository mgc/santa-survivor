// The fixture isolates a dusk encounter. Both players see the built game.
// Source scripts/graphics.sh then xvfb-run -a node tests/wolves.mjs after a build.
process.env.PORT = process.env.TEST_PORT || '4206'
process.env.EVIDENCE_DIR ??= '.work/wolf-review'
const { driver, ready, save, gpu, key, look, shot, sleep, assert, agree, until, bearing, dist } =
  await import('./driver.mjs')
const { url } = await import('../src/endpoint.ts')
const { spawnEnemy } = await import('../src/game/combat.ts')
const { fixtures, Laboratory } = await import('./fixture.ts')
const server = await fixtures()
const d = await driver(url)
try {
  const [red, blue] = await d.pair(1280, 720)
  const room = Laboratory.current
  await ready(d.crew)
  const report = {
    mode: 'wolves',
    clock: 'isolated fixture',
    errors: d.errors,
    renderers: await Promise.all(d.crew.map(gpu)),
    views: [],
  }
  console.log(report.renderers)
  await Promise.all(d.crew.map((a) => key(a, 'j')))
  const beast = () => red.s.enemies[0]
  async function capture(name, both = true) {
    const e = beast()
    report.views.push({
      name,
      kind: e?.kind,
      hp: red.p.hp,
      count: red.s.enemies.length,
      attackIn: e?.attackAt ? e.attackAt - red.s.now : null,
      distance: e ? dist(e, red.p) : null,
      age: red.s.flashes.map((f) => [f.kind, red.s.now - f.at]),
    })
    console.log('capture', name, report.views.at(-1))
    if (both) await Promise.all([shot(red, name), shot(blue, name + '-blue')])
    else await shot(red, name)
  }
  room.advance(room.s.deadline - room.s.now - 52000)
  room.change((s, [p]) => {
    s.enemies = []
    s.weather = 'sun'
    p.hand = { id: ++s.serial, kind: 'shotgun' }
    const q = spawnEnemy(s, 'wolf', { x: 46.6, z: -45.55 }, 2350)
    q.yaw = 2.43
  })
  room.pose(0, 54.1, -39.8, red.p.yaw)
  room.pose(1, 56.7, -38.6, blue.p.yaw)
  await agree(d.crew, (a) => a.s.dusk && a.s.enemies.length === 1)
  await Promise.all([look(red, 0.235, -88), look(blue, -0.098, -73)])
  await sleep(655)
  await capture('scent')
  await until(() => dist(red.p, beast()) < 6.3)
  await capture('pursuit')
  await sleep(140)
  await capture('bound')
  await until(() => beast().attackAt > 0)
  await capture('brace')
  await until(() => beast().attackAt - red.s.now < 311)
  await capture('snarl')
  await until(() => red.p.hp < 100)
  await sleep(39)
  await capture('snap')
  await capture('wound')
  assert.equal(red.p.hp, 64)
  await agree(d.crew, (a) =>
    a.s.flashes.some((f) => f.kind === 'wolfBite' && f.victimId === red.p.id),
  )
  await look(red, bearing(red.p, beast()) + 0.32, 73)
  await sleep(235)
  await key(red, 'c')
  await agree(d.crew, (a) => a.s.enemies[0].hp === 38)
  await capture('wounded')
  await until(() => red.s.now - red.p.fireAt > 1670)
  await key(red, 'c')
  await until(() => red.s.flashes.some((f) => f.kind === 'wolfDeath'))
  await capture('recoil')
  await capture('tumble')
  await capture('fallen')
  await sleep(357)
  await agree(d.crew, (a) => !a.s.enemies.length)
  await capture('snow')
  room.pose(0, 1.1, 9, red.p.yaw)
  room.pose(1, 4.37, 9.6, blue.p.yaw)
  await Promise.all([look(red, 0, -133), look(blue, -0.75, -58)])
  room.change((s) => {
    const q = spawnEnemy(s, 'wolf', { x: -0.55, z: 11.14 }, 2400)
    q.yaw = 2.79
  })
  await sleep(693)
  await capture('gaze')
  await sleep(405)
  room.change((s) => {
    const e = s.enemies[0]
    e.attackPos = { x: e.x + 0.717, z: e.z + 1.213 }
    e.attackAt = s.now + 780
  })
  await sleep(495)
  await capture('canines')
  // Both ordinary cameras see the crown at dusk. Then let the bear
  // close on Blue so the paper also gets a pass during the charge.
  await Promise.all([look(red, 0, 54), look(blue, -0.83, 69)])
  room.change((s) => {
    s.enemies = []
    spawnEnemy(s, 'bear', { x: -0.754, z: 10.82 }, 4800).yaw = 2.716
  })
  await agree(d.crew, (a) => a.s.enemies[0]?.kind === 'bear')
  await sleep(1497)
  await capture('crown')
  await red.page.setViewportSize({ width: 1600, height: 900 })
  room.pose(0, 1.1, 8.42, red.p.yaw)
  await sleep(502)
  await capture('paper', false)
  await red.page.setViewportSize({ width: 1280, height: 720 })
  room.pose(0, 1.1, 9, red.p.yaw)
  room.pose(1, -2.7, 9, blue.p.yaw)
  await Promise.all([look(red, -0.31, -7), look(blue, -0.23, -47)])
  room.change((s) => {
    s.enemies = []
    spawnEnemy(s, 'bear', { x: -6.72, z: 7.3 }, 450)
  })
  await until(() => blue.s.enemies[0]?.attackAt > 0)
  await sleep(572)
  await capture('crown-charge')
  await until(() => blue.p.hp < 100)
  await sleep(55)
  await capture('maul')
  await capture('bear-bite')
  assert.equal(blue.p.hp, 71)
  // Two ordinary shotgun volleys take down a pack. The second volley
  // exercises reuse after the fall and the short flash have expired.
  await Promise.all([look(red, 0.146), look(blue, 0.412)])
  for (let wave = 1; wave <= 2; wave++) {
    room.change((s) => {
      s.enemies = []
      for (const x of [-0.314, 1.832, 3.488]) {
        const q = spawnEnemy(s, 'wolf', { x, z: 3.1 }, 8400)
        q.yaw = bearing(q, red.p)
      }
    })
    await agree(d.crew, (a) => a.s.enemies.length === 3)
    await sleep(582)
    if (wave === 1) {
      report.packFps = await Promise.all(
        d.crew.map((a) =>
          a.page.evaluate(async () => {
            const frame = () => new Promise(requestAnimationFrame)
            const start = await frame()
            for (let i = 0; i < 119; i++) await frame()
            return +(120000 / ((await frame()) - start)).toFixed(1)
          }),
        ),
      )
    } else await sleep(451)
    await capture('pack-' + wave)
    await until(() => red.s.now - red.p.fireAt > 1670)
    await key(red, 'c')
    await agree(d.crew, (a) => a.s.enemies.every((q) => q.hp === 38))
    await until(() => red.s.now - red.p.fireAt > 1670)
    await key(red, 'c')
    await agree(d.crew, (a) => a.s.flashes.filter((f) => f.kind === 'wolfDeath').length === 3)
    await sleep(254)
    await capture('pack-fall-' + wave)
    await sleep(508)
    await agree(d.crew, (a) => a.s.enemies.length === 0)
  }
  console.log('dual pack frame rate', report.packFps)
  // Same distance and an observer out of reach. Red stands their ground
  // in both takes, first with mittens and then with a physical axe.
  // Walk the duel away from the pack. Their bodies stay where they fell.
  const lane = 8.1
  room.pose(0, lane, 7.6, red.p.yaw)
  room.pose(1, lane + 4.15, 9, blue.p.yaw)
  await Promise.all([look(red, 0), look(blue, -1.1, 115)])
  report.duels = []
  for (const axe of [false, true]) {
    if (axe) {
      // Blue just took a screenshot. Give the fighting player a focused
      // canvas and a fresh pointer location for the first unlocked click.
      await red.page.bringToFront()
      await red.page.mouse.move(640, 360)
    }
    room.change((s, [elf]) => {
      s.enemies = []
      elf.hp = 100
      elf.hitAt = elf.healAt = elf.fireAt = elf.swingAt = 0
      elf.hand = axe ? { kind: 'axe', id: ++s.serial } : null
      spawnEnemy(s, 'wolf', { x: lane, z: 6.1 }, axe ? 2900 : 1300)
    })
    await agree(d.crew, (a) => a.s.players[red.p.id].hp === 100 && a.s.enemies.length === 1)
    await until(() => beast().attackAt > 0)
    const started = red.s.now
    const states = []
    for (const hp of axe ? [76, 60, 44] : [81, 70, 59]) {
      if (axe) {
        await until(() => red.s.now - red.p.fireAt > 880)
        await red.page.mouse.down()
        await red.page.mouse.up()
      } else {
        await until(() => red.s.now - red.p.swingAt > 1220)
        await key(red, 'f')
      }
      await agree(
        d.crew,
        (a) => (a.s.enemies[0]?.hp ?? 0) === hp,
        3400,
        () =>
          JSON.stringify({
            expected: hp,
            enemy: beast(),
            elf: red.p,
            phase: red.s.phase,
            left: red.s.deadline - red.s.now,
          }),
      )
      if (!axe) {
        const health = [64, 28, 0][states.length]
        await agree(d.crew, (a) => a.s.players[red.p.id].hp === health)
      }
      states.push({ elf: red.p.hp, wolf: hp, ms: red.s.now - started })
      await sleep(106)
      await capture((axe ? 'cleave' : 'bite') + '-' + states.length)
    }
    // Neither standing trade wins. An axe needs clean openings.
    await agree(d.crew, (a) => a.s.players[red.p.id].hp === 0)
    assert(beast().hp > 0)
    report.duels.push({ item: axe ? 'axe' : 'mitten', states })
  }
  console.log('Standing against one wolf', JSON.stringify(report.duels))
  assert(d.crew.every((a) => a.s.phase === 'working' && a.s.dusk))
  report.network = d.network()
  await save('wolves', report)
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await server.gracefullyShutdown(false)
}
