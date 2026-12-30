import { isSaw, type Load, offset, ropeAlong, ropeSide } from './cannon-body.ts'
import { angle, clamp, diff, dist } from './geometry.ts'
import { onIce } from './ice.ts'
import { walkingMultiplier } from './movement.ts'
import type { Control } from './player.ts'
import { tune } from './rules.ts'
import type { World } from './world.ts'

// The east trail to camp is about 99 m. A pair needs three minutes
// on foot or two with both walking upgrades. Extra hands save daylight.
export const sawSpeed = 3.8
const pace = [0, 0.2, 0.55, 2.2, 2.9, 3.6, 4.3]
const thrust = 600 // newtons at full stick
const walkingDrag = 55 // newton seconds per metre
const stiffness = 2000 // newtons per metre
const damping = 210
const elfMass = 16
const loadMass = 138
const substeps = 3
const h = 1 / (tune.hz * substeps)
export type Steering = Pick<Control, 'x' | 'z'> & { at: number }

// Each carrier moves a little independently on a damped spring. The
// spring pulls their boots back and the bed forward with the same force.
// Integrate in the snow plane. When the base pivots, carry its stations
// with it so merely turning a corner never winds up the ropes.
export function pullRopes(c: Load, pads: Map<string, Steering>, s: World) {
  const m = c.motion
  let paceSum = 0,
    grip = 0
  const crew = Object.entries(c.grips).map(([id, { slot }]) => {
    const p = s.players[id]
    paceSum += walkingMultiplier(s, m, p)
    if (p.footwear?.kind === 'shoes') grip++
    const pull = (m.pulls[id] ??= { x: 0, z: 0, vx: m.vx, vz: m.vz })
    const u = pads.get(id)
    const size = u && s.now - u.at <= tune.inputTimeout ? Math.hypot(u.x, u.z) : 0
    const effort = Math.min(1, size)
    const force = effort ? (thrust * effort) / size : 0
    return {
      pull,
      arm: offset(m, ropeSide(slot) * 1.1, ropeAlong(slot)),
      fx: (u?.x ?? 0) * force,
      fz: (u?.z ?? 0) * force,
      drag: walkingDrag * (2 - effort),
    }
  })
  const n = crew.length
  // Calibrate only the steady, all-in pace. Speed in every other case
  // falls out of net force and drag, including a single elf tugging six.
  const speedLimit = (isSaw(c) ? sawSpeed : pace[n]) * (paceSum / n)
  const drag = n * (thrust / speedLimit - walkingDrag)
  const mass =
    (isSaw(c) ? 38 : loadMass) * (onIce(m.x, m.z) ? 1 + 0.8 * (1 - grip / n) : 1)
  const cx = crew.reduce((sum, q) => sum + q.arm.x, 0) / n
  const cz = crew.reduce((sum, q) => sum + q.arm.z, 0) / n
  for (let step = 0; step < substeps; step++) {
    let fx = 0,
      fz = 0,
      torque = 0
    for (const u of crew) {
      const p = u.pull
      const x = stiffness * p.x + damping * (p.vx - m.vx)
      const z = stiffness * p.z + damping * (p.vz - m.vz)
      p.vx += ((u.fx - u.drag * p.vx - x) * h) / elfMass
      p.vz += ((u.fz - u.drag * p.vz - z) * h) / elfMass
      fx += x
      fz += z
      // Asymmetric effort twists the load about the occupied handles.
      torque += (u.arm.x - cx) * z - (u.arm.z - cz) * x
    }
    m.vx += ((fx - drag * m.vx) * h) / mass
    m.vz += ((fz - drag * m.vz) * h) / mass
    let stretch = 0
    for (let i = 0; i < n; i++) {
      const p = crew[i].pull
      p.x += (p.vx - m.vx) * h
      p.z += (p.vz - m.vz) * h
      for (let j = 0; j < i; j++) stretch = Math.max(stretch, dist(p, crew[j].pull))
    }

    // Two full opposing pulls settle at 60 cm differential stretch.
    // Accumulate only excess stretch. A quick correction unloads the
    // ropes, and one trailing player can never break them by standing.
    m.tension = clamp(m.tension + h * Math.max(-2.4, (stretch - 0.5) / 0.064), 0, 1)
    if (m.tension >= 1) return

    // The crew naturally turns the muzzle into its travel. This
    // damped rotation needs movement, never a camera or an aim input.
    const speed = Math.hypot(m.vx, m.vz)
    const error = diff(angle(m.vx, m.vz), m.yaw)
    const turn = clamp(error * 5.6 + (1.35 * torque) / (n * thrust), -2.48, 2.48)
    m.spin += h * 12 * (turn * Math.min(1, speed / 0.65) - m.spin)
  }
  // Sleep only when forces balance. Almost opposite inputs can still
  // creep forward even below the idle threshold.
  if (Math.hypot(m.vx, m.vz) < 0.001) {
    const x = crew.reduce((sum, u) => sum + u.fx, 0)
    const z = crew.reduce((sum, u) => sum + u.fz, 0)
    if (Math.hypot(x, z) < 1e-8) m.vx = m.vz = 0
  }
  if (Math.abs(m.spin) < 0.0005) m.spin = 0
  for (const { pull: p, fx, fz } of crew)
    if (!fx && !fz && Math.hypot(p.vx, p.vz, p.x, p.z) < 0.001) p.x = p.z = p.vx = p.vz = 0
}
