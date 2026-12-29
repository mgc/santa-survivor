import { bearing, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'
import { spawn } from './game/yard.ts'

// A seat has the same footprint in every view. Only the facing direction
// changes for the portrait. Dragging the camera doesn't spin the crew.
export function lobbyPortrait(people: Elf[], eye: Vec) {
  const [me, ...guests] = people
  guests.sort((a, b) => a.i - b.i)
  return [me, ...guests].map((p) => {
    const at = spawn[p.i]
    const face = bearing(at, eye)
    return { ...p, ...at, face, aim: face }
  })
}

// Ease the center and distance together, even when a second guest joins
// halfway through the move. Integrate both stages for a consistent path at
// different frame rates.
class Glide {
  value = 0
  private guide?: number

  update(goal: number, step: number, decay: number) {
    if (this.guide === undefined || !decay) this.guide = this.value = goal
    const offset = this.guide - goal
    this.value = goal + (this.value - goal + step * offset) * decay
    this.guide = goal + offset * decay
    if (Math.abs(goal - this.value) + Math.abs(goal - this.guide) < 0.0001)
      this.guide = this.value = goal
  }
}

export class LobbyFrame {
  x = new Glide()
  z = new Glide()
  pull = new Glide()

  update(people: Elf[], dt: number, immediate: boolean) {
    // A held or vacated seat can leave a gap. Frame the occupied span
    // instead of counting bodies or closing up the line.
    let left = Infinity,
      right = -Infinity,
      front = -Infinity
    for (const p of people) {
      const { x, z } = spawn[p.i]
      left = Math.min(left, x)
      right = Math.max(right, x)
      front = Math.max(front, z)
    }
    const width = right - left
    const step = dt * 4.5
    const decay = immediate ? 0 : Math.exp(-step)
    this.x.update((left + right) / 2, step, decay)
    this.z.update(front, step, decay)
    this.pull.update(width * (0.25 + 0.046 * width), step, decay)
  }
}
