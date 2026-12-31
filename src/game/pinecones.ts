import { splitMix } from '../random.ts'
import { dist, gap, type Vec, type Obstacle } from './geometry.ts'
import { elevation, limits } from './terrain.ts'
import { tune } from './rules.ts'
import type { Patch, Stand } from './yard.ts'

// Generated with BlueSpruce in art/landmarks.py, one anchor just
// inside each lower branch tip. The room never loads the mesh.
import tips from './spruce-tips.json' with { type: 'json' }

export function pinecones(
  seed: number,
  forest: Patch[],
  stands: Map<string, Stand>,
  orchard: Vec,
  nearby: (x: number, z: number) => Obstacle[],
) {
  const random = splitMix(seed ^ 0x7213cb97)
  const trees = forest.filter((f) => stands.get(f.id)!.model === 'BlueSpruce')
  // Sample without replacement. Keep the supply close to 10% even on a
  // small map and let the majority be within reach of a pair.
  const quota = Math.round(trees.length * 0.1)
  const levels = [1, 0, 1, 2, 1]
  const cones: Patch[] = []
  while (trees.length && cones.length < quota) {
    const i = Math.floor(random() * trees.length)
    const trunk = trees[i]
    trees[i] = trees[trees.length - 1]
    trees.pop()
    const { angle, width, height } = stands.get(trunk.id)!
    const c = Math.cos(angle) * width
    const s = Math.sin(angle) * width
    // Match woodland's snow inset and put the stalk into the branch.
    const base = elevation(trunk.x, trunk.z) - 0.142 - 0.435
    const high = levels[cones.length % levels.length]
    const first = Math.floor(random() * tips.length)
    for (let j = 0; j < tips.length; j++) {
      const [u, y, v] = tips[(first + j) % tips.length]
      const x = trunk.x + u * c + v * s
      const z = trunk.z + v * c - u * s
      if (
        x < limits.left + 1 ||
        x > limits.right - 1 ||
        z < limits.north + 1 ||
        z > limits.south - 1
      )
        continue
      const coneHeight = base + y * height - elevation(x, z)
      const reach = coneHeight - high * tune.liftHeight
      if (reach < 1.05 || reach > 2.05) continue
      // Leave room to stand under this tip, away from the mistletoe.
      const point = { x, z }
      if (dist(orchard, point) < 5 || nearby(x, z).some((b) => gap(point, b) < 0.72)) continue
      if (cones.some((q) => dist(q, point) < 2.4)) continue
      cones.push({
        x,
        z,
        id: 'cone-' + trunk.id,
        item: 'cone',
        capacity: 1,
        high,
        coneHeight,
        trunk,
      })
      break
    }
  }
  return cones
}
