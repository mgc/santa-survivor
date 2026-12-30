import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { dodgePose, guardPose } from '../src/defense.ts'
import { flash } from '../src/game/damage.ts'
import { dodgeTime, guardTime } from '../src/game/duel.ts'
import { newElf } from '../src/game/player.ts'
import { newWorld } from '../src/game/world.ts'

const at = 10000
test('the dodge turns a full circle inside the lock and the landing yields to the next action', () => {
  const p = newElf(0)
  p.dodgeAt = at
  assert.equal(dodgePose(p, at - 1), undefined)
  let turn = 0
  for (let t = 1; t <= dodgeTime; t++) {
    const sample = dodgePose(p, at + t)!
    assert(sample.turn > turn)
    turn = sample.turn
  }
  assert.equal(turn, 1)
  const landed = dodgePose(p, at + dodgeTime)!
  assert.equal(landed.tuck, 0)
  assert(landed.crouch > 0.8)
  assert.equal(dodgePose(p, at + dodgeTime + 150), undefined)
  p.fireAt = at + dodgeTime
  assert.equal(dodgePose(p, p.fireAt), undefined)
})

test('guard reacts to its own confirmed impact and a counter interrupts the parry follow-through', () => {
  const p = newElf(0)
  p.guardAt = at
  p.hand = { id: 15, kind: 'sword' }
  p.guardItem = p.hand.id
  const s = newWorld()
  s.now = at + 120
  flash(s, 'block', p, p, { victimId: 'other' })
  assert.equal(guardPose(p, s.now + 40, s)?.impact, 0)
  assert.equal(guardPose(p, at + guardTime, s), undefined)
  flash(s, 'parry', p, p, { victimId: p.id, crowId: 10 })
  p.guardItem = 0
  assert.equal(guardPose(p, s.now - 1, s), undefined)
  const contact = guardPose(p, s.now + 40, s)!
  assert.equal(contact.impact, 1)
  assert.equal(contact.high, 1)
  assert(guardPose(p, s.now + 130, s)!.sweep > 0.95)
  assert.equal(guardPose(p, s.now + 300, s), undefined)
  p.fireAt = s.now + 80
  assert.equal(guardPose(p, s.now + 130, s), undefined)
})

test('the whole elf rolls along the committed path and lands upright with the weapon in hand', async () => {
  const canvas = {
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }
  Reflect.set(globalThis, 'document', { createElement: () => canvas })
  const { Models } = await import('../src/models.ts').finally(() =>
    Reflect.deleteProperty(globalThis, 'document'),
  )
  const { elf } = await import('../src/elf.ts')
  const m = new Models()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  for (const name of ['cast', 'kit', 'cabin']) {
    const bytes = await readFile(new URL('../public/models/' + name + '.glb', import.meta.url))
    const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
    m.register(scene)
  }
  const rig = elf(new T.Scene(), m, 0)
  const p = newElf(0)
  Object.assign(p, { x: 0, z: 9.5, yaw: 0.67, face: 0.67, aim: 0.67, dodgeAt: at })
  p.hand = { kind: 'axe', id: 41 }
  const mitts = rig.root.getObjectsByProperty('name', 'Mitten')
  const body = rig.load.parent!
  const up = new T.Vector3(0, 1, 0)
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    p.dodgeYaw = yaw
    rig.reset()
    const along = new T.Vector3(Math.sin(yaw), 0, -Math.cos(yaw))
    for (const t of [0, 55, 109, 158, 204, dodgeTime, 420]) {
      rig.update(p, at + t, 1 / 60, [p], p.hand, null, undefined, yaw > 0)
      rig.root.updateMatrixWorld()
      const axis = up.clone().transformDirection(body.matrixWorld)
      if (t === 55) assert(axis.dot(along) > 0.9)
      if (t === 109) assert(axis.y < -0.95)
      if (t >= dodgeTime) assert(axis.y > 0.999)
      const floor = rig.root.position.y
      const skull = new T.Box3().setFromObject(rig.face!.head, true)
      assert(skull.min.y > floor - 0.1)
      assert(mitts.some((mitt) => mitt.position.distanceTo(rig.load.position) < 0.001))
    }
  }
})
