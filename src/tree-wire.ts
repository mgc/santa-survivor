import * as T from 'three'

// Fit the end of the porch while keeping the star below the opening clock.
export const treeScale = 0.82

// Share the exact bulb order and positions with the Blender light bake.
export function garland() {
  const bulbs: T.Vector3[] = []
  const wire: T.Vector3[][] = []
  for (let k = 0; k < 5; k++) {
    const pts: T.Vector3[] = []
    for (let j = 0; j <= 90; j++) {
      const a = (j * Math.PI * 2) / 90
      const swoop = 0.324 * Math.sin(a + k * 0.47)
      const radius = 3.784 - 0.546 * k + 0.064 * Math.cos(7 * a) - 0.446 * swoop
      const h = 2.616 + k * 1.03 + swoop + 0.146 * Math.cos(4 * a + k * 1.8)
      const v = new T.Vector3(radius * Math.sin(a), h, radius * Math.cos(a))
      pts.push(v)
      if (j % (k < 3 ? 2 : 3) === 0 && j < 90) bulbs.push(v)
    }
    wire.push(pts)
  }
  return { bulbs, wire }
}
