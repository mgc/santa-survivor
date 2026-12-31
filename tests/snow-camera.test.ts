import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { newElf } from '../src/game/player.ts'
import { newWorld } from '../src/game/world.ts'
import { selectValley } from '../src/game/yard.ts'
import { snowHeight } from '../src/snow.ts'

test('looking up while crossing the far lip of a drift keeps the camera back and above the snow', () => {
  selectValley(78)
  const s = newWorld()
  Object.assign(s, { phase: 'working', day: 3, lastStormDay: 2 })
  const p = Object.assign(newElf(0), { x: 13.5, z: -46, yaw: 0 })
  const rig = new Follow()
  rig.resize(1280, 720)
  for (const pitch of [-0.38, -0.22, 0.166]) {
    p.z = -46
    rig.reset(p)
    rig.pitch = pitch
    for (let i = 0; i < 240; i++) {
      p.z -= 1 / 30
      rig.update(p, 1 / 60, [p], undefined, s)
      const eye = rig.camera.position
      assert(eye.z - p.z > 5, 'zoomed in at ' + [p.z, pitch])
      assert(eye.y > snowHeight(eye.x, eye.z, 1) + 0.15)
      assert.equal(rig.pitch, pitch)
    }
  }
})

test('a turn across the drift clears the bank but still respects the cliff beside it', () => {
  selectValley(78)
  const s = newWorld()
  Object.assign(s, { phase: 'working', day: 3, lastStormDay: 2 })
  const p = Object.assign(newElf(0), { x: 13.5, z: -51.3, yaw: 0 })
  const rig = new Follow()
  rig.reset(p)
  rig.pitch = -0.24
  for (let frame = 0; frame <= 120; frame++) {
    rig.yaw = -0.84 * Math.sin((Math.PI * frame) / 120)
    rig.update(p, 1 / 60, [p], undefined, s)
    const eye = rig.camera.position
    assert(Math.hypot(eye.x - p.x, eye.z - p.z) > 5)
    assert(eye.y > snowHeight(eye.x, eye.z, 1) + 0.15)
  }
  rig.yaw = 1.28
  rig.update(p, 1 / 60, [p], undefined, s)
  assert(rig.boom < 0.6)
})
