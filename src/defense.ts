import { Group, MathUtils, Quaternion, Vector3 } from 'three'
import { dodgeTime, guarding, guardTime, melee } from './game/duel.ts'
import { tune } from './game/rules.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'

const { smoothstep: smooth } = MathUtils
const V = Vector3
const up = new V(0, 1, 0)

// An interruptible landing gives the knees time to straighten after the
// roll. The full turn fits in the actual movement lock, even at low FPS.
// Evaluate from room time so a remote rig can join halfway through.
export function dodgePose(p: Elf, now: number) {
  const t = (now - p.dodgeAt) / dodgeTime
  if (!p.dodgeAt || t < 0 || t >= 1.54) return
  if (Math.max(p.guardAt, p.fireAt, p.swingAt, p.useAt) > p.dodgeAt || p.drawing) return
  const u = Math.min(1, t)
  const turn = 0.52 * u + 0.48 * smooth(u, 0, 1) + 0.054 * Math.sin(Math.PI * u)
  const tuck = smooth(t, 0, 0.19) * (1 - smooth(t, 0.8, 1))
  const crouch = smooth(t, 0, 0.15) * (1 - smooth(t, 0.88, 1.54))
  const plant = smooth(t, 0.77, 0.99) * (1 - smooth(t, 0.99, 1.36))
  return { turn, tuck, crouch, plant }
}

type Roll = NonNullable<ReturnType<typeof dodgePose>>

// A carrier lets go for the turn and catches the stack as the feet plant.
// Keep every rider on the same short arc, including halfway into a replay.
export function riderHop(p: Elf, people: Elf[], now: number) {
  let base = p
  for (let n = 0; base.on && n < people.length; n++) {
    const support = people.find((q) => q.id === base.on)
    if (!support) return 0
    base = support
  }
  const age = (now - base.dodgeAt) * 0.001
  const duration = 1.32 * dodgeTime * 0.001
  if (age <= 0 || age >= duration || !dodgePose(base, now)) return 0
  return 0.5 * tune.gravity * age * (duration - age)
}

// Rotate around the axis across the path of travel. The camera, contact
// shadow and gameplay root stay upright. The tightly folded body turns
// about a point between the knees and shoulders.
export function rollFrame(
  frame: Group,
  pose: Roll,
  angle: number,
  torso: Group,
  collar: Group,
  shoes: boolean,
  cargo: boolean,
) {
  const axis = new V(Math.cos(angle), 0, Math.sin(angle))
  const pitch = -2 * Math.PI * pose.turn
  frame.quaternion.setFromAxisAngle(axis, pitch)
  // Project the folded pose onto vertical. A handful of contact spheres
  // keeps both shoulders and head clear, including with a bulky parcel.
  const vertical = up.clone().applyQuaternion(frame.quaternion.clone().invert())
  // The snowshoe tails need extra clearance on a side roll.
  const clearance = (cargo ? 0.679 : shoes ? 0.571 : 0.492) - 0.53 * vertical.y
  const base = vertical.dot(torso.position)
  vertical.applyQuaternion(torso.quaternion.clone().invert())
  const hip = base + 0.671 * vertical.y
  const shoulder = base + 1.116 * vertical.y
  const neck = base + vertical.dot(collar.position)
  vertical.applyQuaternion(collar.quaternion.clone().invert())
  const skull = neck + 1.423 * vertical.y - 0.03 * vertical.z
  const cap = neck + 1.633 * vertical.y + 0.018 * vertical.z
  const lift = Math.max(
    0.238 - hip,
    0.277 - shoulder,
    0.349 + 0.174 * Math.abs(vertical.x) - skull,
    0.329 - cap,
    clearance,
  )
  frame.position.set(0, -0.53, 0).applyQuaternion(frame.quaternion)
  frame.position.y = MathUtils.lerp(frame.position.y + 0.53, lift, pose.tuck)
  return axis
}

// Align long equipment across the roll rather than driving a point into
// the snow. The bow hand and string hand share the same transform.
export function rollLoad(
  load: Group,
  pose: Roll,
  axis: Vector3,
  p: Elf,
  tool: boolean,
  nock?: Vector3,
) {
  const w = pose.crouch
  const gun = p.hand?.kind === 'shotgun'
  if (!tool) {
    // Like a saddle load, bulky gear stays cradled between both mittens.
    load.scale.setScalar(1 - 0.4 * w)
    load.position.lerp(new V(0, 0.435, -0.368), w)
    return
  }
  if (nock) nock.sub(load.position).applyQuaternion(load.quaternion.clone().invert())
  // Choose the outward end from the committed heading. The face may
  // still be catching up after a strafe when the roll starts.
  if (Math.cos(p.dodgeYaw - p.aim) < -0.01) axis.negate()
  const x = nock ? -0.026 : gun ? 0.166 : 0.371 - 0.087 * Math.abs(axis.z)
  const y = nock || gun ? 0.298 : 0.489
  load.position.lerp(new V(x, y, nock || gun ? -0.228 : -0.048), w)
  if (gun) axis.negate()
  const grip = new Quaternion().setFromUnitVectors(gun ? new V(0, 0, -1) : up, axis)
  load.quaternion.slerp(grip, nock || gun ? w : pose.tuck)
  if (nock) nock.applyQuaternion(load.quaternion).add(load.position)
}

// A parry releases the action lock instantly. Finish the deflection from
// the confirmed flash unless the player has already started a counter.
export function guardPose(p: Elf, now: number, s?: Pick<World, 'flashes' | 'crows'>) {
  const age = now - p.guardAt
  const kind = p.hand?.kind
  if (!p.guardAt || age < 0 || age >= guardTime + 260 || !melee(kind)) return
  if (Math.max(p.dodgeAt, p.fireAt, p.swingAt, p.useAt) > p.guardAt) return
  if (p.guardItem && p.guardItem !== p.hand?.id) return
  const contact = s?.flashes.findLast(
    (f) =>
      f.victimId === p.id &&
      (f.kind === 'block' || f.kind === 'parry') &&
      f.at >= p.guardAt &&
      f.at <= now &&
      now - f.at < 260,
  )
  const since = contact ? now - contact.at : Infinity
  const hold = guarding(p, now)
    ? smooth(age, 0, 75) * (1 - smooth(age, guardTime - 99, guardTime))
    : 0
  const strength = Math.max(hold, 1 - smooth(since, 99, 260))
  if (!strength) return
  const high = contact
    ? contact.crowId !== undefined
    : s?.crows.some((c) => c.mode === 'dive' && c.targetId === p.id)
  const snap = smooth(age, 0, 82) * (1 - smooth(age, 82, 214))
  const impact = smooth(since, 0, 36) * (1 - smooth(since, 52, 168))
  const parry = contact?.kind === 'parry'
  const sweep = smooth(since, 43, 132) * (1 - smooth(since, 135, 260)) * (parry ? 1 : 0.28)
  return {
    kind,
    strength,
    snap,
    impact,
    sweep,
    high: high ? strength * (contact ? 1 - smooth(since, 155, 260) : 1) : 0,
    streak: (parry ? since : age) - 84,
    parry,
    since,
  }
}

export function raiseGuard(load: Group, pose: NonNullable<ReturnType<typeof guardPose>>) {
  const { kind, strength, snap, impact, sweep, high } = pose
  const haft = kind === 'axe' || kind === 'pickaxe'
  const arc = 4 * strength * (1 - strength)
  load.position.lerp(
    new V(
      (haft ? 0.111 : -0.079) + 0.033 * snap + 0.162 * sweep,
      0.87 + 0.101 * snap - 0.086 * impact + 0.152 * sweep + 0.274 * high,
      -0.446 + 0.126 * impact - 0.04 * sweep + 0.024 * high - 0.042 * snap,
    ),
    strength,
  )
  // Sweep the rear spike around the cheek on the way up and down.
  load.position.z -= arc * (kind === 'pickaxe' ? 0.178 : 0.043)
  if (kind === 'cane') load.position.z -= strength * (0.044 + 0.048 * high)
  load.rotation.set(
    MathUtils.lerp(load.rotation.x, -0.25 + 0.28 * impact - 0.22 * sweep, strength) - 0.16 * arc,
    MathUtils.lerp(
      load.rotation.y,
      (kind === 'cane' ? -0.91 : -0.162) - 0.14 * impact + 0.21 * sweep,
      strength,
    ) - (kind === 'pickaxe' ? 1.04 * arc : 0),
    MathUtils.lerp(
      load.rotation.z,
      1.07 + 0.36 * snap + 0.21 * impact - 0.51 * sweep + 0.36 * high,
      strength,
    ),
    'YXZ',
  )
  return haft ? 0.217 : kind === 'cane' ? -0.142 : -0.151
}
