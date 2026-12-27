import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { tongueChain } from '../src/tongue.ts'

const start = 1_734_999_236_000

test('The jaw carries the first arch. A head turn leaves momentum in the free end.', () => {
  const chain = tongueChain(),
    head = new T.Matrix4()
  const tip = chain.local.at(-1)!
  for (let i = 0; i <= 120; i++) chain.update(head, start + (i * 1000) / 120, 0.45)
  const anchor = chain.local[0].clone()
  const settled = tip.clone()
  const move = (i: number, x: number) => {
    head.makeTranslation(x, 0, 0)
    chain.update(head, start + 1000 + (i * 1000) / 120, 0.45)
    assert(chain.local[0].distanceTo(anchor) < 1e-6)
  }
  for (let i = 1; i <= 11; i++) move(i, 0.05 * i)
  assert(tip.x < settled.x - 0.19, 'the tip should trail the head')
  let swing = 0
  for (let i = 12; i < 240; i++) {
    move(i, 0.55)
    swing = Math.max(swing, tip.x - settled.x)
  }
  assert(swing > 0.05, 'the tip must rebound after a stop')
  assert(tip.distanceTo(settled) < 0.017, 'the tip should settle again')
})

function track(hz: number) {
  const chain = tongueChain()
  const head = new T.Matrix4(),
    rotation = new T.Euler()
  const track: T.Vector3[] = []
  const links = chain.local
  for (let i = 0; i <= 4 * hz; i++) {
    const t = i / hz
    rotation.set(
      0.16 * Math.sin(t * 6) - 0.226,
      0.193 * Math.sin(3 * t),
      0.082 * Math.cos(t * 5),
    )
    head.makeRotationFromEuler(rotation)
    head.setPosition(
      2.5 + 0.41 * Math.sin(t * 7) - 0.35 * Math.sin(t * 2),
      5.2 + 0.23 * Math.cos(t * 6),
      5.21 - 2.72 * t,
    )
    chain.update(head, start + t * 1000, 0.5 + 0.5 * Math.cos(5.51 * t))
    for (let j = 1; j < links.length; j++) {
      const p = links[j]
      assert(Math.abs(p.distanceTo(links[j - 1]) - 0.108) < 1e-6, 'no stretch')
      if (j <= 3) continue
      assert(p.y <= -0.437 && p.z <= -1.812, 'clear the upper jaw and the beard')
      for (const side of [-1, 1])
        assert(
          Math.hypot(p.x - 0.318 * side, p.y + 0.675, p.z + 1.657) > 0.16,
          'clear the fangs',
        )
    }
    if (i % (hz / 6) === 0) track.push(links.at(-1)!.clone())
  }
  return track
}

test('The tongue keeps its shape, clearance and motion at different display rates', () => {
  const reference = track(120)
  for (const hz of [24, 30, 60, 90, 144, 240]) {
    const path = track(hz)
    assert.equal(path.length, reference.length)
    for (const [i, p] of path.entries())
      assert(p.distanceTo(reference[i]) < 0.035, `drift at ${hz} Hz`)
  }
})

test('A pause keeps the pose. Seeks, teleports and recycled visitors discard the old swing.', () => {
  const chain = tongueChain(),
    fresh = tongueChain(),
    head = new T.Matrix4()
  chain.update(head, start, 0.15)
  for (let i = 1; i <= 8; i++) {
    head.makeRotationY(i * 0.101)
    chain.update(head, start + i * 12, 0.69)
  }
  const still = chain.local.map((p) => p.clone())
  chain.update(head, start + 96, 0.69)
  assert.deepEqual(chain.local, still)
  for (const [time, z, recycle] of [
    [100, 7, false],
    [900, 7, false],
    [434, 7, false],
    [443, 7, true],
  ] as const) {
    head.makeTranslation(1, 2, z)
    chain.update(head, start + time, 0.83, recycle)
    fresh.update(head, start + time, 0.83, true)
    for (const [i, p] of chain.local.entries()) assert(p.distanceTo(fresh.local[i]) < 1e-6)
  }
})
