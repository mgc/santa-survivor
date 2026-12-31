import * as T from 'three'
import { bridge, creek, creekRocks, elevation, trailDistance, valley } from './game/terrain.ts'
import type { Models } from './models.ts'
import { snowHeight } from './snow.ts'

// One strip for the entire river, with an apron tucked into both banks.
// Store distance across the channel in UV.x so the shallows and frost
// follow bends and narrowing water without evaluating the field per pixel.
export function riverSheet() {
  if (!valley) return new T.PlaneGeometry(9.874, 32.138)
  const { river } = valley
  const length = river.south - river.north + 3
  const steps = Math.ceil(2 * length)
  const mesh = new T.PlaneGeometry(1, 1, 1, steps)
  const { position, uv } = mesh.attributes
  for (let i = 0; i <= steps; i++) {
    const z = river.north - 1.5 + (length * i) / steps
    const x = river.center(z) - creek.x
    const width = river.width(z)
    const apron = width + 1.5
    const across = (apron * creek.w) / Math.max(width, 0.75)
    position.setXY(2 * i, x - apron, creek.z - z)
    position.setXY(2 * i + 1, x + apron, creek.z - z)
    uv.setX(2 * i, -across)
    uv.setX(2 * i + 1, across)
  }
  return mesh
}

// Line up the gaps in the holly, reeds and bank stones on both shores.
export const creekAccess = (z: number) => Math.abs(Math.abs(z - creek.z) - 6.1) < 1.4

export function riverBanks(m: Models, slate: T.Material, r: () => number) {
  for (const [dx, dz, w, h] of creekRocks) {
    m.place(
      'DriftRock',
      bridge.x + dx,
      creek.h - 0.17,
      bridge.z + dz,
      [w, h, w * 0.81],
      dx,
      0xffffff,
      true,
      slate,
    )
    m.place(
      'PoolIce',
      bridge.x + dx,
      creek.h - 0.017,
      bridge.z + dz,
      [w * 1.261, 0.737, w * 1.269],
      dz,
    )
  }
  for (const sign of [-1, 1]) {
    const river = valley?.river
    const phase = river ? r() * Math.PI * 2 : 0
    const start = river ? river.north + 1.1 : bridge.z - 15
    const end = river ? river.south - (river.width(river.south) < 0.01 ? 1.2 : 0) : start + 31
    for (let i = 0; start + i < end; i++) {
      const z = start + i + r() * 0.231
      if (Math.abs(z - bridge.z) < 2.89) continue
      const outer = !!river && Math.abs(z - bridge.z) > creek.d
      // Broad outcrops alternating with snow ramps. Vary each bank
      // separately, with a clear central reach for skaters.
      const cluster = outer ? Math.sin(z * 0.54 + phase) + 0.54 * Math.sin(z * 1.18 - sign) : 0
      const breadth = (0.76 + 0.53 * r()) * (outer ? 0.78 + 0.19 * cluster : 1)
      const edge = 4.106 + 0.27 * Math.sin(z * 0.828 + sign) + 0.441 * r()
      const center = river?.center(z) ?? bridge.x
      const shift = river ? river.width(z) - creek.w : 0
      const x = center + sign * (edge + shift)
      const h = outer
        ? 0.45 + 0.42 * r() + 0.36 * cluster
        : Math.max(
            0.419,
            elevation(center + sign * (4.8 + shift), z) - creek.h + 0.182 + r() * 0.327,
          )
      // Let snow run down to the water in a few gaps on each bank.
      const path = creekAccess(z) || (outer && (cluster < -0.27 || trailDistance(x, z) < 2.65))
      const depth = 0.78 + r() * 0.441,
        tilt = r() * 0.87
      if (!path) m.place('FrostBank', x, creek.h - 0.132, z, [breadth, h, depth], tilt)
      if (outer) {
        if (!path && r() < 0.4) {
          const pz = z + 0.377
          const px = river.center(pz) + sign * (river.width(pz) - 0.24)
          m.place('Reeds', px, creek.h - 0.124, pz, 0.83 + 0.68 * r(), Math.PI * r())
        }
        if (cluster > 0.83 && !path) {
          const size = 0.63 + 0.62 * r()
          m.place(
            'DriftRock',
            x,
            creek.h - 0.04,
            z,
            [size, size * 1.29, size * 1.36],
            r() * 6,
            0xffffff,
            true,
            slate,
          )
        }
      } else if (!creekAccess(z + 0.377) && i % 3 === 1)
        m.place('Reeds', x - sign * 0.784, creek.h - 0.124, z + 0.377, 1.37, Math.PI * 0.468)
      if (i % 4 !== 1 && (!outer || cluster > 0.24))
        m.place(
          'PoolIce',
          x - sign * breadth * 0.841,
          creek.h - 0.011,
          z - 0.19,
          [0.816, 1, 0.758 + r() * 0.521],
          r() * 5,
        )
      if (outer && !path && i % 2 === 0) {
        const px = x + sign * (0.72 + r())
        const name = i % 6 === 0 ? 'SnowFern' : 'GrassFan'
        m.place(name, px, snowHeight(px, z) - 0.07, z, 0.83 + r() * 0.49, r() * 6, 0xffffff, false)
      }
      if (i % 3 === 0) {
        const sx = x - sign * (0.66 + r() * 0.814)
        const size: [number, number, number] = [0.44 + r() * 0.281, 0.199 + r() * 0.341, 0.453]
        const yaw = r() * 6
        if (!path) m.place('Shale', sx, creek.h - 0.132, z, size, yaw)
      }
    }
  }
  if (valley) {
    // A small, snow-capped rock spring marks the head of the river.
    const { river } = valley
    for (let i = -3; i <= 3; i++) {
      const z = river.north - 0.32 + i * i * 0.18
      const x = river.center(z) + i * 0.83
      const size = 0.83 + 0.54 * r()
      m.place(
        'DriftRock',
        x,
        creek.h - 0.05,
        z,
        [size, 1.32 + r() * 1.75, size],
        r() * 6,
        0xffffff,
        true,
        slate,
      )
    }
    // In the high country the channel disappears under a low snow
    // shelf. Keep a gap in the reeds where the ice meets a trail.
    if (river.width(river.south) < 0.01) {
      for (let i = -4; i <= 4; i++) {
        const z = river.south - 0.14 * i * i
        const x = river.center(z) + 0.71 * i
        if (trailDistance(x, z) < 2.8) continue
        const size = 0.72 + 0.48 * r()
        m.place('FrostBank', x, creek.h - 0.18, z, [size, 0.62 + 0.43 * r(), size], r() * 6)
        if (i % 2 === 0) {
          const rz = z - 1.07
          const rx = river.center(rz) + Math.sign(i) * Math.max(0, river.width(rz) - 0.18)
          m.place('Reeds', rx, creek.h - 0.135, rz, 0.69 + 0.61 * r(), r() * 6)
        }
      }
    }
    return
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const x = bridge.x - 4 + i
      const z = bridge.z + sign * (13.5 + r() * 0.973)
      const h = 0.66 + r() * 0.71,
        tilt = r() * 4
      if (Math.abs(x - creek.x) < 2) continue
      m.place('FrostBank', x, creek.h - 0.13, z, [0.86, h, 0.783], tilt)
      if (i % 3 === 1) m.place('Reeds', x, creek.h - 0.027, z - sign * 0.718, 1.191)
    }
}
