import { browserGame } from './browser-game.mjs'
// Six real 1440 × 900 rendering and audio contexts on a shared GPU.
// Each trio is at one of the actual courtyard barrels. Both light and
// detonate under normal clock speed, without readback during measurement.
import {
  driver,
  ready,
  replay,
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
  assert,
} from './driver.mjs'
import { frames } from './sampling.mjs'
import { tune } from '../src/game/rules.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const red = await d.open(game.url, 0, 1440, 900)
  const link = await d.invite(red)
  const size = process.env.BARREL_PAIR === '1' ? 2 : 6
  for (let i = 1; i < size; i++) await d.open(link, i, 1440, 900)
  const t = game.room,
    crew = d.crew
  const report = {
    mode: 'powder',
    clock: 'isolated fixture',
    views: await Promise.all(crew.map(gpu)),
    errors: d.errors,
  }
  await ready(crew)
  const positions = [
    [18.61, 7.5],
    [-17.65, 4],
    [16.8, 5.8],
    [-16.15, 2],
    [16.3, 10.05],
    [-15.6, 6.2],
  ]
  const yard = (a) => a.s.barrels.filter((b) => b.z > -50)
  const trial = async () => {
    const powder = yard(red)
    assert.equal(red.s.barrels.length, 4)
    assert.equal(powder.length, 2)
    await Promise.all(
      crew.map(async (a, i) => {
        await key(a, 'j')
        const [x, z] = positions[i],
          target = powder.find((b) => Math.sign(b.x) === Math.sign(x))
        t.pose(a.i, x, z, target)
        await until(() => dist(a.p, { x, z }) < 0.24)
        await sleep(245)
        await look(a, bearing(a.p, target))
      }),
    )
    await sleep(2100)
    if (!report.first) await shots(crew.slice(0, 2), 'powder-ready')
    const measure = Promise.all(crew.map((a) => frames(a.page, 6400)))
    await sleep(740)
    await Promise.all(crew.slice(0, 2).map((a) => key(a, 'f')))
    await agree(
      crew,
      (a) => a.s.barrels.length === 4 && yard(a).every((v) => v.explodeAt),
      1900,
      'one fuse failed',
    )
    const times = yard(red).map((v) => v.explodeAt)
    for (const a of crew)
      assert.deepEqual(
        yard(a).map((v) => v.explodeAt),
        times,
      )
    await agree(
      crew,
      (a) => a.s.phase === 'defeat' && !yard(a).length && a.s.barrels.length === 2,
      3500,
      'fuses did not expire',
    )
    const blast = red.s.flashes.filter((f) => f.kind === 'blast')
    assert.equal(blast.length, 2)
    for (const a of crew) {
      assert.equal(a.p.hp, 0)
      assert(a.s.defeated.every((p) => p.knock && !p.hp))
      assert.deepEqual(a.s.blood, red.s.blood)
      assert.deepEqual(
        a.s.flashes.filter((f) => f.kind === 'blast'),
        blast,
      )
    }
    const elapsed = powder.map(
      (b, i) => blast.find((f) => f.barrelId === b.id).at - times[i] + tune.barrelFuse,
    )
    assert(elapsed.every((n) => n >= tune.barrelFuse && n < tune.barrelFuse + 200))
    return { frames: await measure, elapsed, spills: red.s.blood.length }
  }
  report.first = await trial()
  await shots(crew.slice(0, 2), 'blast-site')
  await replay(d, report)
  report.warm = await trial()
  assert.equal(report.first.spills, size)
  assert.equal(report.warm.spills, size)
  for (const k of ['first', 'warm'])
    console.log(
      k,
      report[k].elapsed,
      report[k].frames.map((f) => [f.meanFps, f.median, f.p95, f.worst]),
    )
  report.network = d.network()
  assert.deepEqual(d.errors, [])
  await save(size === 2 ? 'pair' : 'powder', report)
  console.log('passed powder')
} catch (err) {
  console.error(err)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
