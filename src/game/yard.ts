import type { Obstacle } from './geometry.ts'
import { roadster } from './recipes.ts'

// Static layout shared by physics, targeting, camera and scenery.
export const mill = { x: -9, z: -6 },
  tree = { x: 7.6, z: -1.2 },
  wood = { x: -6, z: 20.6 },
  berry = { x: 12.3, z: 10.6 }
export const patches = { wood, berry }
export const stations = { mill: { position: mill, recipe: roadster } } as const
export type Station = keyof typeof stations
export const stationIds = Object.keys(stations) as Station[]
export const limits = { left: -19, right: 17, north: -11.8, south: 26 }
export const spawn = [
  { x: 0, z: 23 },
  { x: 2.35, z: 22.6 },
] as const
export const lanterns = [
  [-12.3, 7.6],
  [12.35, 4.5],
  [-15.8, 14.5],
  [4.92, 11.37],
  [-5.08, 11.23],
  [15.2, 16.9],
  [-13.2, 23.8],
  [9.8, 23.4],
] as const
export const stones = [
  [-15.4, 3.7, 1.18],
  [13.9, -5.6, 1.05],
  [-14.7, 19, 1.38],
  [13.3, 21.5, 1.12],
  [-2.4, -9.7, 0.76],
  [4.1, -9.5, 0.93],
] as const

export const bays = [
  [-0.99, 1.69, -0.26],
  [0.69, 1.61, 0.13],
  [2.35, 1.49, -0.19],
  [-1.92, 3.01, 0.07],
  [-0.14, 3.23, -0.11],
  [1.65, 3.19, 0.31],
] as const

const circle = (x: number, z: number, r: number, h: number, site?: string): Obstacle => ({
  x,
  z,
  w: r,
  d: r,
  h,
  round: true,
  site,
})
// Boxes have half extents. A recessed wall leaves the mill bay open.
export const obstacles: Obstacle[] = [
  { x: -9, z: -11.8, w: 7.6, d: 2.65, h: 7.3 },
  { x: -14.55, z: -8.2, w: 2.05, d: 2.4, h: 5.2 },
  { x: -3.6, z: -8.2, w: 2.2, d: 2.4, h: 5.7 },
  { x: -9, z: -8, w: 2.42, d: 1.18, h: 3.5, site: 'mill' },
  { x: mill.x, z: -6.24, w: 0.72, d: 0.73, h: 0.85, site: 'mill' },
  circle(tree.x, tree.z, 1.63, 9, 'tree'),
  circle(wood.x, wood.z, 0.94, 1.36, 'wood'),
  circle(berry.x, berry.z, 0.82, 1.5, 'berry'),
  circle(-0.61, -5.25, 0.25, 3.56),
  circle(-17.39, -5.25, 0.25, 3.56),
  ...lanterns.map(([x, z]) => circle(x, z, 0.2, 1.65)),
  ...stones.map(([x, z, r]) => circle(x, z, r, 2.45 * r)),
]
