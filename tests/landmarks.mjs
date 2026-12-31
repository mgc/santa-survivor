// Start each interaction at the trail landmark in a separate room.
// Walkers, aiming, lifting and harvesting still use the regular built game.
import {
  agree,
  assert,
  bearing,
  dist,
  key,
  keys,
  look,
  shot,
  sleep,
  target,
  tune,
  until,
} from './driver.mjs'
import { cutLoad, pineSpot } from './journey.mjs'
import { patches } from '../src/game/yard.ts'
import { free } from '../src/game/movement.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { cargoSize } from '../src/game/hauling.ts'

export async function harvest(d, report, t) {
  const [red, blue, green] = d.crew
  const crew = d.crew
  report.setup =
    'Three browsers. Isolated starting poses, late unlocks, tools and sled. Stage a wisp over the ice and an approaching wolf at dusk. Normal controls for the interactions.'
  report.patches = []
  const place = async (a, x, z, dir, view = dir) => {
    const point = { x, z }
    const yaw = (q) => (typeof q === 'number' ? q : bearing(point, q))
    assert(free(point, tune.radius, t.s), 'blocked ' + x + ',' + z)
    t.pose(a.i, x, z, yaw(dir))
    await until(() => dist(a.p, point) < 0.1, 2000, 'view ' + a.i)
    await sleep(200)
    await look(a, yaw(view))
  }
  const patch = (id) => patches.find((p) => p.id === id)
  async function collect(actor, id, name, witness) {
    const pick = target(actor.p, actor.s)
    assert.equal(pick?.patch?.id, id, JSON.stringify(pick))
    assert(!pick.blocked, pick.blocked)
    const source = patch(id)
    const before = actor.s.patches[id]
    const count = source.tool ? 4 : 1
    if (source.tool) await cutLoad(actor, source, count, () => shot(actor, name + '-loose'))
    else await key(actor, 'e')
    await until(() => actor.p.hand?.items?.[0] === source.item, 1500, 'harvest ' + id)
    if (name) {
      await sleep(43)
      await Promise.all([shot(actor, name), witness && shot(witness, name + '-side')])
    }
    const held = actor.p.hand
    assert.deepEqual(held.items, Array(count).fill(source.item))
    await agree(
      crew,
      (q) => q.s.patches[id] === before - count && q.s.players[actor.p.id].hand?.id === held.id,
    )
    if (source.tool) assert(actor.p.pack.some((g) => g?.kind === source.tool))
    report.patches.push({
      id,
      by: actor.p.name,
      at: { x: actor.p.x, z: actor.p.z },
      yaw: actor.p.yaw,
      before,
      after: actor.s.patches[id],
      held,
    })
    console.log(name, id, actor.p.name, held)
  }
  const drop = async (a) => {
    await key(a, 'x')
    await until(() => !a.p.hand)
    await sleep(332)
  }
  t.change((s, [p]) => {
    p.hand = { kind: 'axe', id: ++s.serial }
  })
  // Anchor each camera to the actual resource in this valley, so
  // a change to the forest cannot leave the actors at the old trail.
  const trunk = patch('wood3')
  const sled = t.s.sleds[0]
  await Promise.all([
    place(red, trunk.x, trunk.z + 1.86, trunk, 0.05),
    place(blue, sled.x, sled.z - 1.45, Math.PI),
    // Green needs to stay clear of the falling trunk for the shoulder lift.
    place(green, trunk.x - 3.6, trunk.z + 0.3, trunk),
  ])
  await key(blue, 'g')
  await until(() => blue.p.pushing)
  assert.equal(cargoSize(blue.s.sleds[0]), 16)
  await sleep(1250)
  await look(red, 0.05, -15)
  await sleep(382)
  await shot(red, 'timber')
  await keys(blue, 'w')
  await sleep(213)
  await collect(red, 'wood3', 'chop', green)
  await keys(blue)
  await sleep(530)
  await shot(red, 'logs')
  await key(blue, 'g')
  await until(() => !blue.p.sled)
  await drop(red)
  t.change((s, [p]) => {
    p.hand = { kind: 'pickaxe', id: ++s.serial }
  })
  const ore = patch('ore5')
  await Promise.all([
    place(red, ore.x - 1.5, ore.z + 0.95, ore),
    place(blue, ore.x + 1.65, ore.z + 1.1, ore),
  ])
  await sleep(676)
  await shot(red, 'quarry')
  await collect(red, 'ore5', 'mine', blue)
  await sleep(1250)
  await shot(red, 'ore')
  await drop(red)
  const berry = patch('berry4')
  const cone = pineSpot(1)
  await Promise.all([
    place(red, berry.x, berry.z + 1.62, berry),
    place(blue, cone.x, cone.z + 1.7, 0),
    place(green, cone.x, cone.z + 0.65, 0),
  ])
  await key(blue, 'q')
  await agree(crew, (a) => a.s.players[green.p.id].on === blue.p.id)
  await sleep(619)
  await shot(red, 'orchard')
  await shot(green, 'reach')
  await collect(green, cone.id, 'cone', blue)
  await collect(red, 'berry4', 'berries', blue)
  await key(blue, 'q')
  await agree(crew, (a) => !a.s.players[green.p.id].on)
  await drop(red)
  const wisp = patch('wisp0')
  await Promise.all([
    place(red, wisp.x, wisp.z + 0.23, wisp),
    place(blue, wisp.x + 3.8, wisp.z + 5.2, wisp),
  ])
  t.advance(t.s.deadline - t.s.now - tune.duskStart + 16500)

  t.change((s) => {
    s.enemies = []
    s.patches.wisp0 = 1
    spawnEnemy(s, 'wolf', { x: wisp.x - 8.4, z: wisp.z + 0.46 }, 1250)
  })
  await agree(crew, (a) => a.s.dusk && a.s.patches.wisp0)
  await sleep(692)
  await shot(red, 'marsh')
  await until(() => dist(red.p, red.s.enemies[0]) < 5.9, 10000, 'pursuing wolf')
  report.wolf = dist(red.p, red.s.enemies[0])
  await collect(red, 'wisp0', 'wisp', blue)
  await sleep(373)
  await shot(red, 'wolf')
  assert.equal(red.p.hp, 100)
}
