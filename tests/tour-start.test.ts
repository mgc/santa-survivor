import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Vector3 } from 'three'
import { Follow } from '../src/camera.ts'
import { visitor as id } from '../src/client/tour-frame.ts'
import { arrive } from '../src/client/tour-start.ts'
import { dist } from '../src/game/geometry.ts'
import { onIce } from '../src/game/ice.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { elevation, trailDistance, valley } from '../src/game/terrain.ts'
import { crane, selectValley, smallTrees } from '../src/game/yard.ts'

afterEach(() => selectValley())

test('bridge and fork visits start on a dry trail on either side of the valley', () => {
  for (const seed of [0, 9, 42, 81, 132, 3871873900]) {
    selectValley(seed)
    for (const place of ['bridge', 'fork']) {
      const { s } = arrive(place)
      const p = s.players[id]
      const v = valley!
      assert(free(p, tune.radius, s) && !onIce(p.x, p.z))
      assert(trailDistance(p.x, p.z) < 1e-5)
      const d = dist(p, place === 'fork' ? v.nodes.fork : v.river.bridge)
      assert(d > 5 && d < 11.1)
    }
  }
})

test('atlas openings leave room for the camera and the landmark on steep terrain', () => {
  const view = new Follow()
  view.resize(16, 9)
  for (const [seed, place] of [
    [81, 'bridge'],
    [132, 'bridge'],
    [9, 'split'],
    [162, 'split'],
    [25, 'meadow'],
    [277, 'dark'],
    [73, 'oak'],
    [5, 'spruce'],
  ] as const) {
    selectValley(seed)
    const { s } = arrive(place)
    const p = s.players[id]
    assert(free(p, tune.radius, s) && !onIce(p.x, p.z))
    view.reset(p)
    for (let frame = 0; frame <= 36; frame++) {
      view.update(p, frame ? 1 / 60 : 0, [p], undefined, s)
      assert(view.boom > 0.5, place + ' camera obstructed on ' + seed)
      if (place !== 'bridge' && place !== 'split') continue
      const { x, z } = place === 'bridge' ? valley!.river.bridge : crane
      const y = elevation(x, z) + (place === 'bridge' ? 0.7 : 4.6)
      const focus = new Vector3(x, y, z).project(view.camera)
      assert(
        Math.abs(focus.x) < 0.9 && Math.abs(focus.y) < 0.9 && focus.z < 1,
        place + ' out of frame on ' + seed,
      )
    }
  }
})

test('an atlas axe is in striking range and stays in its own visit', () => {
  // Seed 180 needs a spruce approach beyond a half-turn. Send the
  // heading through the normal input checks before taking a swing.
  for (const seed of [5, 73, 180, 3871873900]) {
    selectValley(seed)
    for (const place of ['spruce', 'oak']) {
      const game = arrive(place)
      const s = game.s
      const p = s.players[id]
      const { yaw } = p
      assert.equal(p.hand?.kind, 'axe')
      assert(Math.abs(yaw) <= Math.PI)
      game.input(id, { x: 0, z: 0, yaw, round: s.round, seq: 2 }, s.now)
      game.step(s.now + 1000 / tune.hz)
      const choice = toolSite(p, target(p, s))
      assert(choice && smallTrees.has(choice) === (place === 'spruce'))
      game.press(id, { key: 'click', choice, yaw, round: s.round, seq: 3 }, s.now)
      assert(s.timber[choice] && !s.timber[choice].fall)
      assert(!arrive(place).s.timber[choice])
    }
    assert(!arrive('square').s.players[id].hand)
  }
})
