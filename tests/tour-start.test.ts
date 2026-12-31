import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { visitor as id } from '../src/client/tour-frame.ts'
import { arrive } from '../src/client/tour-start.ts'
import { dist } from '../src/game/geometry.ts'
import { onIce } from '../src/game/ice.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { trailDistance, valley } from '../src/game/terrain.ts'
import { selectValley, smallTrees } from '../src/game/yard.ts'

afterEach(() => selectValley())

test('bridge and fork visits start on a dry trail on either side of the valley', () => {
  for (const seed of [0, 9, 42, 3871873900]) {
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

test('an atlas axe is in striking range and stays in its own visit', () => {
  // Seed 180 needs a spruce approach beyond a half-turn. Send the
  // heading through the normal input checks before taking a swing.
  for (const seed of [180, 3871873900]) {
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
