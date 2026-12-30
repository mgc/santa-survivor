// A single, slow pullback through the last playable scene. Choose the angle
// once, against the frozen scene. A reconnect sees the same shot at the
// current time, even if someone has since vacated their seat.
import { MathUtils } from 'three'
import type { ChaseCamera } from './camera.ts'
import { dist, gap, type Obstacle, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'
import { elfSupport, snowCover } from './game/snowpack.ts'
import { elevation, onDeck } from './game/terrain.ts'
import type { World } from './game/world.ts'
import { nearby, obstacles } from './game/yard.ts'
import { lens } from './holiday.ts'
import { bodyPrint } from './packed-snow.ts'
import { snowHeight } from './snow.ts'

// A hat sticks out farther than the walking collision radius. Let the
// elf slump along the wall if the face or brim would go through it.
function restingFace(p: Elf) {
  const walls = nearby(p.x, p.z).filter((b) => b.h > 0.49 && gap(p, b) < 1.4)
  if (walls.length)
    for (let i = 0; i < 16; i++) {
      const a = p.face + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8
      const x = Math.sin(a),
        z = -Math.cos(a)
      const head = { x: p.x + 0.76 * x, z: p.z + 0.76 * z }
      const tip = { x: p.x + 0.91 * x + 0.881 * z, z: p.z + 0.91 * z - 0.881 * x }
      const feet = { x: p.x - 0.624 * x, z: p.z - 0.624 * z }
      if (walls.every((b) => gap(head, b) > 0.335 && gap(tip, b) > 0.061 && gap(feet, b) > 0.114))
        return a
    }
  return p.face
}

function frame(s: World, fallen: Elf[]) {
  const lead = fallen[0]
  const cover = snowCover(s)
  const beds = new Map(
    fallen.map((p) => [
      p,
      {
        y: cover ? snowHeight(p.x, p.z, cover * elfSupport(!!p.footwear)) : elevation(p.x, p.z),
        cut: cover ? bodyPrint(p, p.face, cover) : undefined,
      },
    ]),
  )
  // A full crew can span just over eleven metres at the siege gate.
  // Include the far wing when the crew is still together.
  const close = fallen.every((p) => dist(p, lead) < 12)
    ? fallen
    : fallen.filter((p) => dist(p, lead) < 9.25)
  const middle = (a: number[]) => (Math.min(...a) + Math.max(...a)) * 0.5
  const props: Obstacle[] = obstacles.filter((b) => gap(lead, b) < 21)
  function block(p: Vec, w: number, h: number) {
    if (dist(lead, p) < 21) props.push({ x: p.x, z: p.z, w, d: w, h, round: true })
  }
  for (const e of s.enemies) {
    if (!e.hp) continue
    if (e.kind === 'santa') block(e, 1.42, 6.4)
    else block(e, e.kind === 'bear' ? 1.35 : 0.79, e.kind === 'bear' ? 2.4 : 1.53)
  }
  for (const d of s.defenses)
    if (d.kind !== 'trap') block(d, 0.95, d.kind === 'fountain' ? 2.4 : 1.42)
  for (const b of s.barrels) block(b, 0.69, 1.21)
  for (const v of s.sleds) block(v, 1.44, 1.43)
  // Test sightlines to shoulders, not just clearance at the eye. Prefer a
  // low three-quarter view. A steep one is useful in a thicket or a corner.
  function obscured(eye: Vec, height: number, p: Elf) {
    const { y: base, cut } = beds.get(p)!
    const floor = cover * elfSupport(!!p.footwear)
    for (let i = 1; i <= 16; i++) {
      const f = i / 16
      const q = { x: p.x + (eye.x - p.x) * f, z: p.z + (eye.z - p.z) * f }
      const h = MathUtils.lerp(base + 0.294, height, f)
      const y = h - elevation(q.x, q.z)
      if (y < 0.18 || (y > 4.33 && onDeck(q.x, q.z))) return true
      if (cut) {
        // Follow the guaranteed body impression up to the rim. Assume
        // untouched snow beyond it, even if this viewer has older tracks.
        const { dx, dz, width } = cut
        const u = cut.x - q.x,
          v = cut.z - q.z
        const t = MathUtils.clamp((u * dx + v * dz) / (dx * dx + dz * dz), 0, 1)
        const r = (2 * Math.hypot(u - t * dx, v - t * dz)) / width
        // Allow for the largest irregularity in the plough shader.
        const wall = MathUtils.smoothstep(r + 0.061, 0.213, 0.796)
        if (h < snowHeight(q.x, q.z, MathUtils.lerp(floor, cover, wall)) + 0.18) return true
      }
      for (const b of props) if (y < b.h + 0.18 && gap(q, b) < 0.252) return true
    }
    return false
  }

  function choose(crew: Elf[]) {
    const x = middle(crew.map((p) => p.x)),
      z = middle(crew.map((p) => p.z))
    const y = middle(crew.map((p) => beds.get(p)!.y))
    let best = { cost: Infinity, x, y, z, dx: 0, dz: 1, range: 4, pitch: 0.43 }
    for (const pitch of [0.447, 0.731, 1.12]) {
      for (let i = 0; i < 24; i++) {
        const a = Math.PI * (i / 12 + 0.079),
          dx = Math.sin(a),
          dz = Math.cos(a)
        let range = 3.72
        for (const p of crew) {
          const across = Math.abs((p.x - x) * dz - (p.z - z) * dx)
          const deep = (p.x - x) * dx + (p.z - z) * dz
          const high = beds.get(p)!.y - y
          const offset = Math.abs(high * Math.cos(pitch) - deep * Math.sin(pitch))
          range = Math.max(
            range,
            deep * Math.cos(pitch) +
              high * Math.sin(pitch) +
              Math.max((across + 1.32) * 1.64, (offset + 0.93) * 3.14),
          )
        }
        const blocked = crew.some((p) =>
          [0, 1].some((t) => {
            const away = range * Math.cos(pitch) + t
            const height = y + 0.52 + range * Math.sin(pitch) + t * 1.594
            return obscured({ x: x + dx * away, z: z + dz * away }, height, p)
          }),
        )
        // Prefer a line across the picture and keep the profiles of
        // the long caps visible against the snow.
        const rear = Math.cos(a + lead.face)
        const cost =
          (blocked ? 100 : 0) + range + pitch * 1.89 + Math.abs(rear + 0.37) * 0.64 - dz * 0.16
        if (cost < best.cost) best = { cost, x, y, z, dx, dz, range, pitch }
      }
      if (best.cost < 100) break
    }
    return best
  }
  // Teammates may be on opposite sides of a building or even across the
  // valley. Never pull all the way back to a map view, or move a body.
  const shot = choose(close)
  return shot.cost >= 100 && close.length > 1 ? choose([lead]) : shot
}

export function aftermath() {
  let last = -1
  let cast: Elf[]
  let shot: ReturnType<typeof frame>
  return (s: World, me: Elf, time: number, camera: ChaseCamera) => {
    if (last !== s.round) {
      last = s.round
      const fallen = s.defeated?.length ? s.defeated : Object.values(s.players)
      cast = fallen
        .map((p) => ({
          ...p,
          face: restingFace(p),
          hp: 0,
          y: 0,
          vx: 0,
          vz: 0,
          hand: null,
          on: '',
          pushing: false,
          sled: 0,
          fireAt: 0,
          swingAt: 0,
          useAt: 0,
          boostAt: 0,
          chopAt: 0,
        }))
        .sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id) || a.i - b.i)
      shot = frame(s, cast)
    }
    const { x, y, z, dx, dz, range, pitch, cost } = shot
    const t = MathUtils.smootherstep(time, 0, s.tally ? 6.6 : 3.5)
    const away = range * Math.cos(pitch) + t
    const h = 0.52 + range * Math.sin(pitch) + t * 1.594
    lens(camera, 46.7)
    camera.position.set(x + dx * away, y + h, z + dz * away)
    // Leave the lower third clear for the score and replay vote.
    camera.lookAt(x, y + 0.425 - t * (0.531 + range * 0.046), z)
    camera.cutaway({ x, z }, dx, dz, away, 1.45, cost >= 100)
    camera.updateMatrixWorld()
    return cast
  }
}
