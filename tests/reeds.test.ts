import test from 'node:test'
import assert from 'node:assert/strict'
import { ReedField } from '../src/reeds.ts'
import { pond } from '../src/game/terrain.ts'
import { newElf } from '../src/game/player.ts'

// Through the southern cattails. Read signed offsets either side of the
// centre line and at the same coordinates on the far bank.
const elf = () => Object.assign(newElf(0), { x: pond.x + 0.125, z: pond.z + 6.125, vz: -5 })
function sample(field: ReedField, x: number, z = 56) {
  const { data, width } = field.map.image
  assert(data)
  const k = (x + z * width) * 2
  return { x: data[k] - 128, z: data[k + 1] - 128 }
}

test('reeds part on both sides, trail the stride and spring back on release', () => {
  const reeds = new ReedField()
  const p = elf()
  const version = reeds.map.version
  for (let i = 0; i < 9; i++) reeds.update([p], 1 / 60)
  assert(reeds.map.version > version)
  assert(sample(reeds, 31).x < -20 && sample(reeds, 33).x > 20)
  assert(sample(reeds, 32).z < -20)
  assert.deepEqual(sample(reeds, 32, 7), { x: 0, z: 0 })
  reeds.update([], 0.08)
  assert(sample(reeds, 32).z < -10)
  reeds.update([], 0.16)
  assert(sample(reeds, 32).z > 1)
  reeds.update([], 0.9)
  assert(reeds.map.image.data?.every((b) => b === 128))
  const idle = reeds.map.version
  reeds.update([], 0.1)
  assert.equal(reeds.map.version, idle)
})

test('nearby crew share a bounded response across frame rates and a jump clears the reeds', () => {
  const reeds = new ReedField()
  const p = elf()
  const other = { ...p, z: pond.z - 6.125, vz: 5 }
  const version = reeds.map.version
  reeds.update(
    [
      { ...p, connected: false },
      { ...p, y: 1.12 },
      { ...p, on: 'b' },
      { ...p, x: -35 },
    ],
    0.1,
  )
  assert.equal(reeds.map.version, version)
  for (let i = 0; i < 12; i++) reeds.update([p, other], 1 / 60)
  assert(sample(reeds, 32, 7).z > 30)
  const slow = new ReedField()
  slow.update([other, p], 0.2)
  assert.deepEqual(slow.map.image.data, reeds.map.image.data)
  reeds.update(Array(10).fill(p), 0.13)
  assert(sample(reeds, 32).z < 0 && sample(reeds, 33).x > 0)
  reeds.clear()
  assert(reeds.map.image.data?.every((b) => b === 128))
})
