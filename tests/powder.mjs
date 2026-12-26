// Six real 1440 × 900 rendering and audio contexts on a shared GPU.
// Each trio is at one of the actual courtyard barrels. Both light and
// detonate under normal clock speed, without readback during measurement.
import {
  driver,
  ready,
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

process.env.PORT = process.env.TEST_PORT || '4212'
const { url } = await import('../src/endpoint.ts')
const { fixtures, Laboratory } = await import('./fixture.ts')
const server = await fixtures()
const d = await driver(url)
try {
  const red = await d.open(url, 0, 1440, 900)
  const link = await d.invite(red)
  const size = process.env.BARREL_PAIR === '1' ? 2 : 6
  for (let i = 1; i < size; i++) await d.open(link, i, 1440, 900)
  const t = Laboratory.current,
    crew = d.crew
  const report = {
    mode: 'powder',
    clock: 'isolated fixture',
    views: await Promise.all(crew.map(gpu)),
    errors: d.errors,
  }
  await ready(crew)
  await Promise.all(crew.map((a) => key(a, 'j')))
  const positions = [
    [18.61, 7.5],
    [-17.65, 4],
    [16.8, 5.8],
    [-16.15, 2],
    [16.3, 10.05],
    [-15.6, 6.2],
  ]
  const originals = red.s.barrels
  const yard = (a) => a.s.barrels.filter((b) => b.z > -50)
  const powder = yard(red)
  assert.equal(originals.length, 4)
  assert.equal(powder.length, 2)
  await Promise.all(
    crew.map(async (a, i) => {
      const [x, z] = positions[i],
        target = powder.find((b) => Math.sign(b.x) === Math.sign(x))
      t.pose(a.i, x, z, target)
      await until(() => dist(a.p, { x, z }) < 0.24)
      await sleep(245)
      await look(a, bearing(a.p, target))
    }),
  )
  await sleep(2100)
  await shots(crew.slice(0, 2), 'powder-ready')
  const trial = async () => {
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
      (a) => !yard(a).length && a.s.barrels.length === 2,
      3500,
      'fuses did not expire',
    )
    const blast = red.s.flashes.filter((f) => f.kind === 'blast')
    assert.equal(blast.length, 2)
    for (const a of crew) {
      assert.equal(a.p.hp, 56)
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
  t.change((s, players) => {
    s.barrels = originals.map((b) => ({ ...b }))
    for (const p of players) p.hp = 100
  })
  await agree(crew, (a) => a.s.barrels.length === 4 && a.p.hp === 100)
  report.warm = await trial()
  assert.equal(report.first.spills, size)
  assert.equal(report.warm.spills, 2 * size)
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
  await server.gracefullyShutdown(false)
}
