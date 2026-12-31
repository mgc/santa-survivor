import assert from 'node:assert/strict'
import test from 'node:test'
import { stick } from '../src/client/gamepad.ts'
import { beltNumber, inputCode, keyHint, keyName, movement, setLayout } from '../src/client/keys.ts'

test('radial dead zones leave fine aim and a full circle of analog travel', () => {
  assert.deepEqual(stick([0.1, -0.1], 0), { x: 0, y: 0 })
  assert.deepEqual(stick([], 2), { x: 0, y: 0 })
  const full = stick([-1, 1], 0)
  assert(Math.abs(full.x + Math.SQRT1_2) < 1e-8)
  assert(Math.abs(full.y - Math.SQRT1_2) < 1e-8)
  const axes = [0.3, -0.4, 0.3, -0.4]
  const move = stick(axes, 0)
  const aim = stick(axes, 2)
  assert(aim.x > 0 && aim.x < move.x && aim.y < 0 && aim.y > move.y)
  assert(Math.abs(aim.x / aim.y - move.x / move.y) < 1e-8)
  for (const sled of [false, true]) {
    const input = movement(1.4, -move.y, move.x, sled)
    assert(Math.abs(Math.hypot(input.x, input.z) - Math.hypot(move.x, move.y)) < 1e-8)
  }
})

test('controller hints translate each action once and leave counts and keyboard fallback intact', () => {
  setLayout('Controller')
  assert.equal(keyHint('E to take 3 · X to drop'), 'X to take 3 · B to drop')
  assert.equal(keyHint('Click or press C to help.'), 'RT to help.')
  assert.equal(keyHint('Click or C to use wand'), 'RT to use wand')
  assert.equal(keyHint('Hold left mouse or C to play.'), 'Hold RT to play.')
  assert.equal(keyHint('Alternate A/D together'), 'Alternate D-pad ←/→ together')
  assert.equal(keyName('Tab'), 'Y')
  assert.equal(keyName('B'), '↓ + RB')
  assert.deepEqual([0, 1, 2].map(beltNumber), ['←', '↑', '→'])
  assert.equal(inputCode('KeyW'), 'KeyW')
  setLayout('Numpad')
  assert.equal(keyHint('Click or C to use wand'), 'Click or ← to use wand')
  assert.equal(inputCode('KeyW'), '')
  assert.equal(inputCode('Numpad5'), 'KeyW')
  assert.equal(keyName('E'), 'Num 6')
  assert.equal(keyHint('Alternate A/D together'), 'Alternate Num 1/3 together')
  assert.equal(inputCode('Numpad1'), 'KeyA')
  assert.equal(inputCode('Numpad3'), 'KeyD')
  setLayout('WASD')
  assert.equal(keyHint('Click or C to use wand'), 'Click or C to use wand')
  assert.equal(inputCode('KeyW'), 'KeyW')
  assert.equal(keyName('E'), 'E')
})
