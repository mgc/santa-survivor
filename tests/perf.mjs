// Measure actual, unscaled frames in the built game. Four additional Automerge
// seats walk between alternating points. They do not render a second, third,
// fourth and fifth copy of the same scene on the GPU under measurement.
import {
  assert,
  agree,
  go,
  key,
  gpu,
  keys,
  look,
  save,
  shot,
  shots,
  sleep,
  dist,
  bearing,
  tune,
} from './driver.mjs'
import { attackSpec, spawnEnemy } from '../src/game/combat.ts'
import { strike } from '../src/game/damage.ts'
import { dodgeDelay } from '../src/game/duel.ts'
import { target } from '../src/game/interaction.ts'
import { eve } from './scenes.mjs'
import { designIds } from '../src/game/designs.ts'

import { frames } from './sampling.mjs'
import { isSoftwareRenderer } from '../src/graphics.ts'

// Keep the original 51-body stress test comparable across builds.
// Scatter the fallen enemies along the two approaches before sampling.
const battlefield = 51
function busyRoom(t) {
  t.change((s, crew) => {
    s.weather = 'snow'
    for (const p of crew)
      p.hand = { id: ++s.serial, kind: ['shotgun', 'bow', 'sword', 'axe', 'cane', 'saw'][p.i] }
    const santa = s.enemies.find((q) => q.kind === 'santa')
    Object.assign(santa, { x: -3, z: 1, readyAt: s.now + 680 })
    for (const [x, z] of [
      [-14, 2],
      [-12, 4],
      [7, -1],
      [10, 3],
      [12, 6],
      [-12, 9],
      [4, 1],
      [-6, -3],
    ])
      spawnEnemy(s, 'minion', { x, z }, 300)
    for (let i = 0; i < battlefield; i++) {
      const spot = {
        x: Math.cos(i * 2.4) * (2.3 + 1.72 * Math.sqrt(i)),
        z: 3.5 + Math.sin(i * 2.4) * Math.sqrt(i),
      }
      const q = spawnEnemy(s, i === 0 ? 'bear' : i <= 3 ? 'wolf' : 'minion', spot)
      q.yaw = bearing(q, { x: 0, z: 7 })
      strike(s, q, q.hp, { x: 0, z: 7 })
      s.enemies.pop()
    }
    for (const [kind, x, z, yaw] of [
      ['barricade', -7.5, 5.1, 0],
      ['barricade', 5.1, 3.8, -0.58],
      ['turret', -5.81, 11, 0.28],
      ['turret', 9, 10, -0.84],
      ['trap', -10.45, 6, 0],
      ['trap', 6.24, 4.9, 0],
    ]) {
      s.defenses.push({
        id: ++s.serial,
        kind,
        hp: tune.defenseHP[kind],
        hitAt: 0,
        fireAt: 0,
        x,
        z,
        yaw,
      })
    }
  })
}
// The other four players follow the attack tells during a siege. They
// can still take damage, go down or lose a hold if knocked out of reach.
function siegeMove(q, helped) {
  const s = q.peer.game.s
  const p = s.players[q.id]
  const action = target(p, s)
  if (action?.kind === 'revive' && !helped.has(action.elf.id)) {
    helped.add(action.elf.id)
    return { key: p.revive ? undefined : 'e', friend: action.elf }
  }
  if (p.on || p.y || p.vy) return
  const incoming = s.enemies.find(
    (e) =>
      e.attackAt > s.now &&
      e.attackAt - s.now < 170 &&
      e.attack !== 'coal' &&
      dist(p, e.attackPos) < attackSpec(e).radius + 0.6,
  )
  if (incoming?.attack === 'stomp') return { key: 'jump' }
  if (incoming && s.now - p.dodgeAt >= dodgeDelay) return { key: 'dodge' }
}
export async function measure(d, report, room) {
  const [a, b] = d.crew
  const siege = !!room
  const peers = []
  let driving = true
  let timer
  try {
    for (let i = 0; i < 4; i++) {
      const q = await d.room.join(undefined, new URL(a.page.url()).hash.slice(1))
      peers.push({ q, seq: 0, dir: i % 2 ? 1 : -1, x: [1, -3, 3, -1][i], z: [5, 7, 9, 11][i] })
    }
    await agree(d.crew, (v) => Object.keys(v.s.players).length === 6)
    if (siege) {
      await eve(d, room)
      busyRoom(room)
      await agree(d.crew, (v) => v.s.enemies.length >= 10)
    }
    const revives = new Set()
    const dodges = new Set()
    const march = () => {
      const s = a.s
      const helped = siege ? new Set() : undefined
      if (siege)
        for (const f of s.flashes) {
          if (f.kind === 'revive') revives.add(f.id)
          if (f.kind === 'evade') dodges.add(f.id)
        }
      for (const peer of peers) {
        const { q } = peer
        const p = s.players[q.id]
        if (!p?.connected || !p.hp) continue
        if (dist(p, peer) < 0.61 || Math.abs(p.x) > 12) {
          peer.dir *= -1
          peer.x = peer.dir * 6.04
        }
        // Keep one rescuer in reach and hold E for the full 700 ms.
        // The first normal movement input would otherwise cancel the hold.
        const action = siege ? siegeMove(q, helped) : undefined
        const friend = action?.friend
        const yaw = bearing(p, friend ?? peer)
        if (action?.key)
          q.peer.command({
            type: 'press',
            data: { key: action.key, round: s.round, seq: ++peer.seq, yaw },
          })
        q.peer.command({
          type: 'input',
          data: {
            round: s.round,
            seq: ++peer.seq,
            yaw,
            ...(friend ? { x: 0, z: 0, useHeld: true } : { x: Math.sin(yaw), z: -Math.cos(yaw) }),
          },
        })
      }
    }
    march()
    timer = setInterval(march, 68)
    // Looking in Red's window can take pointer lock from Blue, clearing
    // held movement keys after the driver has pressed them.
    await key(b, 'Escape')
    await Promise.all([look(a, -0.09), go(b, -0.4, 10)])
    await look(b, 0)
    await a.page.bringToFront()
    // Do not take screenshots or read back the canvas during sampling.
    const sides = async (q, span) => {
      const now = Date.now()
      while (driving) {
        const which = (Date.now() - now) / span
        await keys(q, Math.floor(which + 0.5) % 2 ? 'd' : 'a')
        await sleep(105)
      }
      await keys(q)
    }
    const walking = Promise.all([sides(a, 1170), sides(b, 2070)])
    await sleep(3900)
    await shot(a, siege ? 'siege' : 'yard')
    const begin = { bytes: d.room.bytes, frames: a.frames, now: a.s.now }
    const sample = async () => {
      const moving = [],
        monsters = [],
        fallen = [],
        hp = [],
        defenses = []
      while (driving) {
        const { s } = a
        moving.push(
          Object.values(s.players).filter((p) => p.id !== a.p.id && Math.hypot(p.vx, p.vz) > 1)
            .length,
        )
        monsters.push(s.enemies.length)
        fallen.push(s.corpses.length)
        defenses.push(s.defenses.filter((b) => b.hp > 0).length)
        hp.push(a.p.hp)
        await sleep(132)
      }
      const range = (v) => ({
        min: Math.min(...v),
        mean: +(v.reduce((a, b) => a + b) / v.length).toFixed(2),
        max: Math.max(...v),
      })
      return {
        teammatesMoving: range(moving),
        enemies: range(monsters),
        corpses: range(fallen),
        defenses: range(defenses),
        health: range(hp),
      }
    }
    const sampling = sample()
    report.warmupMs = 3900
    report.players = 6
    report.driver = { browsers: 2, additionalPeers: 4, secondView: await gpu(b) }
    const interval = await frames(a.page, 10000)
    driving = false
    report.frame = interval
    report.scene = await sampling
    if (siege) {
      report.revives = revives.size
      report.dodges = dodges.size
      console.log('Crew', report.dodges, 'dodges and', report.revives, 'revives')
    }
    report.inbound = {
      relayBytesPerSecond: +(((d.room.bytes - begin.bytes) * 1000) / (a.s.now - begin.now)).toFixed(
        2,
      ),
      updatesPerSecond: +(((a.frames - begin.frames) * 1000) / (a.s.now - begin.now)).toFixed(2),
    }
    await walking
    await shot(a, siege ? 'siege-late' : 'yard-late')
    const { intervals, ...summary } = interval
    console.log('Warmed RAF intervals (ms)', summary, report.scene, report.inbound)
    assert(interval.visible)
    assert.equal(a.s.phase, siege ? 'siege' : 'working')
    if (siege) {
      assert(report.scene.enemies.mean >= 4)
      assert(report.scene.corpses.min >= battlefield)
    }
    // Some sweeps take most of the team out of action. Keep the intervals
    // for that attempt separate, even when the test is run again.
    const moving = report.scene.teammatesMoving.mean
    if (moving < 3.3) {
      await save(report.mode + '-low-motion-' + Date.now(), {
        view: report.view,
        frame: interval,
        scene: report.scene,
        revives: report.revives,
        dodges: report.dodges,
      })
    }
    assert(moving >= 3.3, 'Too few moving teammates in the live sample')
  } finally {
    driving = false
    clearInterval(timer)
    await Promise.all(peers.map(({ q }) => d.room.disconnect(q.id)))
  }
}

export async function panel(d, report) {
  const a = await d.open(d.url + 'check/', 0, 1440, 900)
  const low = process.env.GRAPHICS_LOW === '1' || isSoftwareRenderer((await gpu(a)).renderer)
  if (await a.page.isVisible('#graphics-warning .dismiss'))
    await a.page.click('#graphics-warning .dismiss')
  await a.page.waitForSelector('#check-actions:visible', { timeout: 35000 })

  await a.page.click('#check-copy')
  report.report = await a.page.evaluate(() => navigator.clipboard.readText())
  assert(report.report.includes(low ? ' · Low' : ' · High'))
  report.restored = await gpu(a)
  report.layout = []
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ]) {
    if (width !== 1440) await a.page.setViewportSize({ width, height })
    const scale = low ? Math.sqrt((480 * 270) / (width * height)) : 1
    const w = Math.floor(width * scale)
    const h = Math.floor(height * scale)
    // A resize discards the previous run. Wait for this size's full results
    // before testing the expanded card or taking a screenshot.
    await a.page.waitForFunction(
      ({ width, height }) =>
        document
          .querySelector('#check-report')
          .textContent.includes('100% · ' + width + ' × ' + height) &&
        !document.querySelector('#check-actions').hidden,
      { width: w, height: h },
      { timeout: 35000 },
    )
    assert.equal((await gpu(a)).width, w)
    const text = await a.page.textContent('#check-report')
    assert(text.includes('50% · ' + Math.floor(w / 2) + ' × ' + Math.floor(h / 2)))
    const fit = await a.page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
      const panel = rect('#frame-check')
      return {
        width: innerWidth,
        height: innerHeight,
        above: panel.top - rect('#lobby .wordmark').bottom,
        right: rect('#lobby .panel').left - panel.right,
        below: innerHeight - panel.bottom,
        actions: panel.bottom - rect('#check-actions').bottom,
      }
    })
    report.layout.push(fit)
    assert(
      fit.above >= 4 && fit.right >= 4 && fit.below >= 4 && fit.actions >= 4,
      JSON.stringify(fit),
    )
    await shot(a, width === 1440 ? 'frame-check' : 'frame-check-1280')
    await a.page.click('#check-scale')
    assert.equal((await gpu(a)).width, Math.floor(w / 2))
    await a.page.click('#check-scale')
    assert.equal((await gpu(a)).width, w)
  }
  console.log(report.report)
}

// Isolated starting positions on the four routes. All measured motion
// comes from the keys of the two independent, fully rendered clients.
export async function regions(d, report, t) {
  report.regions = {}
  report.secondary = await gpu(d.crew[1])
  t.change((s, crew) => {
    s.owned = [...designIds]
    s.day = 5
    s.orders = [
      { day: 5, kind: 'robot', done: 2, qty: 4 },
      { day: 5, kind: 'console', done: 0, qty: 1 },
    ]
    s.delivered = 21
    s.made = 2
    s.score = 37
    s.patches.wood = s.patches.berry = 0
    for (const p of crew) p.hand = { kind: p.i ? 'pickaxe' : 'axe', id: ++s.serial }
  })
  for (const [name, poses] of [
    [
      'hollow',
      [
        [-31.5, -10, -1.57],
        [-49, -19, 2.56],
      ],
    ],
    [
      'crags',
      [
        [-44, -77, 0.99],
        [-48, -44, -1.42],
      ],
    ],
    [
      'timber',
      [
        [12, -79, Math.PI],
        [12, -67, 0],
      ],
    ],
    [
      'wisps',
      [
        [55, -40, 0],
        [61, -43, -0.52],
      ],
    ],
  ]) {
    if (name === 'wisps') {
      t.advance(t.s.deadline - t.s.now - tune.duskStart + 26400)
      await agree(d.crew, (a) => a.s.dusk)
    }
    poses.forEach(([x, z, yaw], i) => t.pose(i, x, z, yaw))
    await sleep(328)
    await Promise.all(d.crew.map((a, i) => look(a, poses[i][2], name === 'wisps' ? -34 : 0)))
    await sleep(1859)
    await shots(d.crew, name)
    await sleep(451)
    const active = (async () => {
      const begin = Date.now()
      while (Date.now() - begin < 5390) {
        await Promise.all(
          d.crew.map((a, i) =>
            keys(a, Math.round((Date.now() - begin) / (i ? 340 : 462)) % 2 ? 'a' : 'd'),
          ),
        )
        await sleep(39)
      }
      await Promise.all(d.crew.map((a) => keys(a)))
    })()
    const result = await Promise.all(d.crew.map((q) => frames(q.page, 5200)))
    await active
    assert(d.crew.every((a) => a.s.phase === 'working' && a.s.dusk === (name === 'wisps')))
    report.regions[name] = result
    for (const { intervals, ...summary } of result) {
      assert(summary.visible)
      console.log(name, summary)
    }
  }
}
