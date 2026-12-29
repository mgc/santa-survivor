import { browserGame } from './browser-game.mjs'
// Stage the toy and the seats. The table, menu choices, scissors, handoff
// and pickup all run against the ordinary room clock and public controls.
import {
  agree,
  assert,
  bearing,
  dist,
  driver,
  gpu,
  key,
  look,
  ready,
  save,
  shot,
  sleep,
  tune,
  until,
} from './driver.mjs'
import { bowMat, paperMat, tree, wrap } from '../src/game/yard.ts'
import { foldTime } from '../src/game/machine.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 810)
  const room = game.room
  await ready(d.crew)
  const view = await gpu(red)
  const jobs = []
  const frames = []
  room.change((s) => {
    s.weather = 'sun'
    s.owned.push('scissors')
  })
  async function pose(a, dx, dz) {
    const at = { x: wrap.x + dx, z: wrap.z + dz }
    room.pose(a.i, at.x, at.z, a.p.yaw)
    await until(() => dist(a.p, at) < 0.15, 2500, 'table position')
    await look(a, bearing(at, wrap))
  }
  async function frame(a, name) {
    const f = a.s.tying ?? a.s.fold
    frames.push({
      name,
      seat: a.i,
      x: a.p.x,
      z: a.p.z,
      yaw: a.p.yaw,
      progress: f ? Math.min(1, 1 - (f.finish - a.s.now) / f.duration) : null,
    })
    await shot(a, name)
  }
  await pose(blue, -3.205, 2.58)
  for (const [kind, finish, x, z] of [
    ['car', 'basic', 0, 1.78],
    ['robot', 'fancy', -0.95, 1.83],
    ['bird', 'basic', 0.95, 1.78],
    ['train', 'bag', -0.44, 1.54],
    ['console', 'basic', 0.57, 1.53],
  ]) {
    const id = ++room.s.serial
    const snip = kind === 'console'
    room.change((s, [p]) => {
      if (kind === 'robot') s.owned.push('ribbon', 'bag', 'fancy')
      if (p.hand) s.shelf.push(p.hand)
      p.hand = { kind, id }
      if (snip) p.pack[0] = { kind: 'scissors', id: ++s.serial }
    })
    await pose(red, x, z)
    await until(() => red.p.hand?.id === id)
    await sleep(620)
    if (kind === 'car') await frame(red, 'ready')
    if (kind === 'car' || kind === 'robot') {
      await red.page.waitForSelector('#prompt:visible [data-paper="' + finish + '"]')
      await key(red, 'e')
    } else {
      await key(red, 'Tab')
      await red.page.click('[data-wrap="' + finish + '"]')
    }
    if (red.s.owned.includes('ribbon')) await look(red, bearing(red.p, paperMat))
    await agree(
      d.crew,
      (a) => a.s.fold?.toy.id === id && a.s.fold.wrap === finish,
      2200,
      'missing fold ' + kind,
    )
    const f = red.s.fold
    assert.equal(f.duration, foldTime(finish))
    const record = { kind, finish, id, duration: f.duration, yaw: red.p.yaw }
    const progress = async (t) =>
      until(() => red.s.now >= f.finish - (1 - t) * f.duration, 5000, 'animation clock')
    if (snip) {
      await until(() => red.p.hand?.kind === 'scissors')
      await key(red, 'c')
      await until(() => red.s.fold?.finish < f.finish, 1600, 'scissors')
      record.saved = f.finish - red.s.fold.finish
      await frame(red, 'snip')
    } else {
      const stages =
        kind === 'car'
          ? [0.146, 0.346, 0.481, 0.64, 0.816, 0.934]
          : kind === 'train'
            ? [0.42]
            : [0.39, 0.582, 0.83]
      for (const t of stages) {
        await progress(t)
        await frame(red, finish + '-' + Math.round(t * 100))
        if (kind === 'robot' && t === 0.39) await frame(blue, 'bystander')
      }
    }
    if (red.s.owned.includes('ribbon')) {
      await agree(d.crew, (a) => a.s.fold?.toy.wrap === finish, 3800, 'waiting on paper mat')
      assert(!red.p.hand || red.p.hand.kind === 'scissors')
      assert(!red.s.fold.toy.bow)
      await frame(red, kind + '-plain')
      await key(red, 'e')
    }
    await agree(
      d.crew,
      (a) => a.s.players[red.p.id]?.hand?.id === id && a.s.players[red.p.id].hand.wrap === finish,
      3800,
      'handoff ' + kind,
    )
    if (!jobs.length) {
      await sleep(90)
      await frame(red, 'catch')
    }
    await sleep(314)
    await frame(red, kind + '-done')
    if (kind === 'robot' || kind === 'bird' || kind === 'train') {
      await look(red, bearing(red.p, bowMat))
      await red.page.locator('#prompt').filter({ hasText: 'Tie a bow' }).waitFor()
      await frame(red, kind + '-place')
      await key(red, 'e')
      await agree(d.crew, (a) => a.s.tying?.toy.id === id && !a.s.players[red.p.id].hand)
      const job = red.s.tying
      for (const fraction of [0.32, 0.56, 0.81]) {
        await until(() => red.s.now >= job.finish - (1 - fraction) * job.duration)
        await frame(red, kind + '-bow-' + Math.round(fraction * 100))
      }
      await agree(d.crew, (a) => a.s.tying?.toy.bow)
      await sleep(430)
      assert.equal(red.p.hand, null)
      await frame(red, kind + '-bow-ready')
      await key(red, 'e')
      await agree(d.crew, (a) => !a.s.tying && a.s.players[red.p.id].hand?.bow)
      assert.equal(red.p.hand.id, id)
      assert.equal(red.p.hand.wrap, finish)
      await sleep(400)
      await frame(red, kind + '-bow-taken')
    }
    jobs.push(record)
    console.log('wrapped', record)
  }
  // Leave a completed gift on the table. A different elf should see
  // the same finish and take the original serial with E.
  const left = ++room.s.serial
  room.change((s, [p]) => {
    s.shelf.push(p.hand)
    p.hand = { kind: 'car', id: left }
  })
  await pose(red, -0.37, 1.85)
  await look(red, red.p.yaw, 238)
  await key(red, 'e')
  await agree(d.crew, (a) => a.s.fold?.toy.id === left)
  await sleep(1110)
  await frame(red, 'overhead')
  await red.page.keyboard.down('s')
  try {
    await until(() => dist(red.p, wrap) > 3.3, 1800, 'step away')
  } finally {
    await red.page.keyboard.up('s')
  }
  await pose(blue, -1.29, 1.77)
  await agree(d.crew, (a) => a.s.fold?.toy.wrap === 'basic', 3800, 'finished on table')
  await sleep(520)
  await frame(blue, 'waiting')
  await key(blue, 'e')
  await agree(
    d.crew,
    (a) => !a.s.fold && a.s.players[blue.p.id]?.hand?.id === left,
    1900,
    'shared pickup',
  )
  assert.equal(blue.p.hand.wrap, 'basic')
  await sleep(406)
  await frame(blue, 'pickup')
  // A guest starts the bow job and hands off the same serial to the host.
  await look(blue, bearing(blue.p, bowMat))
  await key(blue, 'e')
  await agree(d.crew, (a) => a.s.tying?.toy.id === left && !a.s.players[blue.p.id].hand)
  // Keep folding on the left while the other mat ties the first parcel.
  const next = ++room.s.serial
  room.change((s, [p]) => {
    p.hand = { kind: 'train', id: next }
  })
  await pose(red, 0.11, 1.86)
  await look(red, bearing(red.p, paperMat))
  await until(() => red.p.hand?.id === next)
  await key(red, 'e')
  await agree(d.crew, (a) => a.s.tying?.toy.id === left && a.s.fold?.toy.id === next)
  await frame(red, 'both-working')
  await agree(d.crew, (a) => a.s.tying?.toy.bow && a.s.fold?.toy.wrap)
  await sleep(500)
  await frame(red, 'both-ready')
  await look(red, bearing(red.p, bowMat))
  await red.page.locator('#prompt').filter({ hasText: 'Take parcel with bow' }).waitFor()
  await key(red, 'e')
  await agree(d.crew, (a) => !a.s.tying && a.s.players[red.p.id].hand?.id === left)
  await look(blue, bearing(blue.p, paperMat))
  await key(blue, 'e')
  await agree(d.crew, (a) => !a.s.fold && a.s.players[blue.p.id].hand?.id === next)
  assert(!blue.p.hand.bow)
  room.pose(red.i, tree.x, tree.z + 2.65, 0)
  await until(() => dist(red.p, tree) < 3)
  await look(red, bearing(red.p, tree))
  await until(() => red.s.now - red.p.useAt >= tune.pickDelay)
  await red.page.locator('#prompt').filter({ hasText: 'Fancy +1' }).waitFor()
  await key(red, 'e')
  await agree(d.crew, (a) => a.s.parked.some((gift) => gift.id === left && gift.bow))
  await sleep(450)
  await frame(red, 'bow-delivered')
  assert.deepEqual(d.errors, [])
  await save('folding', {
    mode: 'folding',
    clock: 'isolated fixture',
    view,
    jobs,
    shared: { id: left, finish: 'basic', receiver: blue.i, deliveredBy: red.i },
    frames,
    errors: d.errors,
    network: d.network(),
  })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
