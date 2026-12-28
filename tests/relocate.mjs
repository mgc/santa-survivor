import { browserGame } from './browser-game.mjs'
// Walk a real Split Crown barrel to a new spot. Only the initial viewpoint
// is staged. Both clients must see a single object with the same serial.
import {
  agree,
  assert,
  bearing,
  dist,
  driver,
  face,
  go,
  key,
  look,
  ready,
  save,
  shots,
  sleep,
  target,
  tune,
  until,
} from './driver.mjs'
import { placement } from '../src/game/inventory.ts'
import { split } from '../src/game/terrain.ts'
import { oreVeins } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 900)
  const t = game.room,
    crew = d.crew
  await ready(crew)
  const initial = red.s.barrels
  const ridge = initial.filter((b) => dist(split, b) < 9)
  assert.equal(initial.length, 4)
  assert.equal(ridge.length, 2)
  const keg = ridge[0]
  const current = (a) => a.s.barrels.find((b) => b.id === keg.id)
  const start = { x: keg.x, z: keg.z + 1.5 }
  const watch = { x: -43.5, z: -72.9 }
  t.pose(0, start.x, start.z, keg)
  t.pose(1, watch.x, watch.z, start)
  await until(() => dist(red.p, start) < 0.1 && dist(blue.p, watch) < 0.1)
  await Promise.all([face(red, keg, -26), look(blue, bearing(watch, start), -27)])
  await sleep(650)
  assert.equal(target(red.p, red.s)?.kind, 'barrel')
  await red.page.getByText('Pick up barrel', { exact: false }).first().waitFor({ timeout: 2000 })
  await shots(crew, 'ridge')
  await key(red, 'e')
  await agree(
    crew,
    (a) => current(a)?.carrier === red.p.id && a.s.players[red.p.id].hand?.id === keg.id,
  )
  await go(red, -46.5, -77)
  await Promise.all([look(red, Math.PI, -18), face(blue, red.p)])
  await sleep(480)
  assert(dist(current(blue), red.p) < 0.8)
  await shots(crew, 'carry')
  const aim = placement(red.p, red.s)
  assert(aim && !aim.blocked, aim?.blocked)
  await key(red, 'e')
  await agree(crew, (a) => !a.s.players[red.p.id].hand && current(a) && !current(a).carrier)
  const placed = { ...current(blue) }
  assert(dist(keg, placed) > 4 && dist(aim, placed) < 0.11)
  await sleep(350)
  await shots(crew, 'moved')
  await go(blue, placed.x + 1.17, placed.z + 0.19)
  await face(blue, placed)
  await sleep(330)
  await key(blue, 'e')
  await agree(crew, (a) => current(a)?.carrier === blue.p.id)
  assert.equal(blue.p.hand.id, keg.id)
  await sleep(390)
  await shots(crew, 'transfer')
  await key(blue, 'x')
  await agree(crew, (a) => !a.s.players[blue.p.id].hand && current(a) && !current(a).carrier)
  const dropped = { ...current(red) }
  // Stay outside both rings so Blue can be rescued after the chain.
  await go(red, -52, -77.5)
  await Promise.all([face(red, dropped, 115), face(blue, dropped, 45)])
  await sleep(440)
  await key(blue, 'f')
  await agree(crew, (a) => current(a)?.explodeAt, 1700)
  const due = current(red).explodeAt
  await key(blue, 'e')
  assert(!blue.p.hand)
  await shots(crew, 'lit')
  await agree(crew, (a) => !current(a), 3100)
  const blast = red.s.flashes.find((f) => f.kind === 'blast' && f.barrelId === keg.id)
  assert(blast && dist(blast, dropped) < 0.01 && blast.at >= due)
  assert.equal(blue.p.hp, 0)
  assert.equal(red.p.hp, 100)
  await shots(crew, 'blast')
  // Moving the first barrel onto this side of the quarry brings the other
  // ridge barrel within the blast. Both clients get its own full fuse.
  const second = ridge[1]
  for (const a of crew) {
    assert.equal(a.s.barrels.length, 3)
    assert(!a.s.dropped.some((q) => q.item.id === keg.id))
    const next = a.s.barrels.find((b) => b.id === second.id)
    assert.equal(next.explodeAt, blast.at + tune.barrelFuse)
  }
  await agree(crew, (a) => a.s.barrels.length === 2, 3100)
  const chain = blue.s.flashes.find((f) => f.kind === 'blast' && f.barrelId === second.id)
  assert(chain && chain.at >= blast.at + tune.barrelFuse)
  await shots(crew, 'chain')
  // The second ring catches the edge of the vein on the way up the trail.
  const vein = oreVeins.find((site) => site.id === 'ore4')
  const pile = (a) => a.s.dropped.filter((d) => d.source === vein.id)
  assert.deepEqual(pile(red), pile(blue))
  for (const a of crew) {
    assert.equal(a.s.patches[vein.id], 0)
    assert.equal(pile(a).length, vein.capacity)
    assert.deepEqual(
      a.s.barrels,
      initial.filter((b) => b.z > -50),
    )
  }
  assert.deepEqual(d.errors, [])
  console.log('Two carries, placement, drop and fuse', keg, placed, dropped, blast.at - due)
  await save('relocate', {
    mode: 'relocate',
    clock: 'isolated fixture',
    initial,
    placed,
    dropped,
    blast,
    chain,
    due,
    network: d.network(),
    errors: d.errors,
  })
} catch (e) {
  await d.debug().catch(() => {})
  console.error(e)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
