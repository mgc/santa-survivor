import { splitMix } from '../random.ts'
import { clamp, dist, type Vec } from './geometry.ts'
import type { MapFrame } from './map-frame.ts'
import type { Meadow, Nodes, River, Trail } from './valley.ts'

function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k

// Approach each end of the bridge at a shallow angle. On a short,
// steep climb spread the rise over more of the available trail.
function ramp(from: number, to: number, d: number, rise: number) {
  const t = clamp((d - from) / (to - from), 0, 1)
  const ease = mix(1, 0.19, smooth(0.22, 0.43, Math.abs(rise / (to - from))))
  return rise * mix(t, t * t * (3 - 2 * t), ease)
}

// A one-metre control grid is sufficient for the long slopes. Preserve
// sub-metre details (deck, bridge, shoreline and snow grain) analytically.
// The extra border continues each slope under the distant mountain ring.
const size = 177
// Seed each wavelength independently. A broad fold in one band should
// be just as likely to carry a saddle as a summit in the next.
function noise(seed: number, scale: number) {
  const roll = splitMix(seed)
  const values = Float32Array.from({ length: 32 * 32 }, () => 2 * roll() - 1)
  return (x: number, z: number) => {
    const u = x / scale,
      v = z / scale,
      i = Math.floor(u),
      j = Math.floor(v)
    const a = i & 31,
      b = (i + 1) & 31,
      c = (j & 31) * 32,
      d = ((j + 1) & 31) * 32
    const t = smooth(0, 1, u - i)
    return mix(
      mix(values[c + a], values[c + b], t),
      mix(values[d + a], values[d + b], t),
      smooth(0, 1, v - j),
    )
  }
}

export function makeRelief(
  seed: number,
  nodes: Nodes,
  links: Trail[],
  meadows: Meadow[],
  pond: Vec & { h: number },
  river: River,
  frame: MapFrame,
) {
  const half = (size - 1) / 2 - frame.x
  const row = (size - 1) / 2 - frame.z
  function sample(grid: Float32Array, x: number, z: number) {
    const u = clamp(x + half, 0, size - 1.001),
      v = clamp(z + row, 0, size - 1.001)
    const i = Math.floor(u),
      j = Math.floor(v)
    const k = j * size + i
    return mix(
      mix(grid[k], grid[k + 1], u - i),
      mix(grid[k + size], grid[k + size + 1], u - i),
      v - j,
    )
  }

  const roll = splitMix(seed ^ 0x155ad216)
  const folds = noise(seed ^ 0xfead5232, 27 + roll() * 16)
  const rolls = noise(seed ^ 0x75a3471a, 12 + roll() * 6)
  const grain = noise(seed ^ 0x171ac2ae, 6.5)
  let raw = new Float32Array(size * size)
  const tilt = (roll() - 0.5) * 0.4
  const phase = roll() * 6.28
  const crest = 12 + 5 * roll(),
    rise = 12 + 8 * roll()
  const landing = 0.93 + 1.25 * roll()
  const { timber, split, grove, fork, holly } = nodes
  const bends = new Float64Array(size)
  const warp = new Float64Array(size)
  for (let i = 0; i < size; i++) {
    const x = i - half
    bends[i] = 9 * Math.sin(0.068 * x + phase) + tilt * x
    warp[i] = 6 * Math.cos(x * 0.061)
  }
  const peak = -frame.north - 12
  const back = frame.south - 9
  for (let j = 0; j < size; j++) {
    const z = j - row
    const sweep = 6 * Math.sin(z * 0.087)
    for (let i = 0; i < size; i++) {
      const x = i - half
      const ridge = smooth(12, peak, bends[i] - z)
      const rim = Math.min(
        21,
        Math.max(0, Math.abs(x - frame.x) - 61, frame.north + 9 - z, z - back),
      )
      const wave = folds(x + sweep, z + warp[i])
      const y =
        crest * ridge +
        4.2 * smooth(25, 62, z + wave * 8) +
        1.7 +
        4.3 * wave +
        rolls(x, z) * 1.38 +
        grain(x, z) * 0.34 +
        ((rim * rim) / (rim + 9)) * (0.51 + wave * 0.19)
      raw[j * size + i] = Math.max(0.16 + y * 0.16, y)
    }
  }
  // Put the river below the lowest neighbouring ground, including
  // the downstream end where the foothills give way to the square.
  // A high pass can carry a higher basin if the land supports it.
  const { creek, bridge } = river
  let floor = Math.max(0, -river.south - 27) * 0.1
  const lower = Math.min(river.south + 16, frame.south + 8)
  for (let z = river.north; z <= lower; z += 2) {
    const center = river.center(z)
    for (let offset = -16; offset <= 16; offset += 4) {
      const x = center + offset
      const yard = Math.max(Math.abs(x) - 22, -z - 14, z - 26)
      floor = Math.min(floor, sample(raw, x, z) * smooth(0, 16, yard))
    }
  }
  creek.h = floor - 1.18
  bridge.h = creek.h + 0.939
  // Ice-covered clearings need enough room between their level edge
  // and the river. Lower the whole shelf if a bend comes close to it.
  function shelfHeight(p: Vec, h: number, radius: number) {
    return Math.min(h, bridge.h + 0.45 * Math.max(0, river.clearance(p) - radius))
  }
  pond.h = shelfHeight(pond, pond.h, 10)

  const sites: [Vec, number, number, number][] = [
    [grove, 1.5 + 4 * roll() + 11 * smooth(12, 85, -grove.z), 6, 24],
    [split, 3.4 + 3.6 * roll() + 12 * smooth(14, 74, -split.z), 7, 24],
    [timber, rise, 6, 20],
    [fork, landing, 3, 13],
    [holly, 0.85 + 2.1 * roll() + 10 * smooth(12, 85, -holly.z), 6, 23],
    [pond, pond.h + 0.27, 12, 26],
  ]
  // A short last climb from the bridge cannot carry a full mountain.
  // Lower the adjacent bluff when there is little room for the ascent.
  const crossingRoad = links.find((l) => l.path.includes(river.bridge))!
  const northRoad = links.find((l) => l.to === 'lane')!
  for (const site of sites) {
    const p = site[0]
    if (p === fork || p === pond) continue
    // A named clearing can sit directly above the workshop when the
    // sled run ends at a side gate. Leave room for its descent.
    if (p === nodes[northRoad.from]) site[1] = Math.min(site[1], 0.31 * (-p.z - 15))
    if (p !== nodes[crossingRoad.from] && p !== nodes[crossingRoad.to]) continue
    const span = Math.max(0, dist(p, river.bridge) - 6)
    // Keep enough drop for the sled even on a short bridge approach.
    site[1] =
      p === timber
        ? Math.max(10.5, Math.min(river.bridge.h + 0.5 * span, site[1]))
        : clamp(site[1], river.bridge.h - 0.37 * span, river.bridge.h + 0.37 * span)
  }
  // Local controls only touch their own footprint on the grid.
  for (const [p, h, flat, r] of sites) {
    for (let z = Math.ceil(p.z - r); z <= p.z + r; z++)
      for (let x = Math.ceil(p.x - r); x <= p.x + r; x++) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2
        const k = (z + row) * size + x + half
        if (d2 < r * r) raw[k] = mix(raw[k], h, smooth(r, flat, Math.sqrt(d2)))
      }
  }
  for (let z = -30; z < 42; z++)
    for (let x = -38; x <= 38; x++)
      raw[(z + row) * size + x + half] *= smooth(0, 16, Math.max(Math.abs(x) - 22, -z - 14, z - 26))

  // Carve a valley before grading roads or flattening meadows. The
  // broader landform follows the average course of the stream, leaving
  // room for individual bends and a gently sloping apron on either bank.
  for (let j = 0; j < size; j++) {
    const z = j - row
    const end = Math.max(0, river.north - z, z - river.south)
    if (end > 44) continue
    const center = 0.5 * river.center(z) + 0.25 * (river.center(z - 6) + river.center(z + 6))
    for (let i = 0; i < size; i++) {
      const x = i - half
      if (Math.abs(x - center) > 48) continue
      const d = Math.max(0, Math.sqrt((x - center) ** 2 + end * end) - 4.5)
      const gradient = 0.68 + 0.11 * folds(x, z)
      const slope = (gradient * d * d) / (d + 5)
      const k = j * size + i
      let ceiling = river.bridge.h + slope
      // At the foot of Timber Run the river may bend in towards the
      // summit. Leave a rounded spur under the start of the sled run.
      if (ceiling < 11.8 && Math.abs(x - timber.x) < 18 && Math.abs(z - timber.z) < 18)
        ceiling = Math.max(
          ceiling,
          11.8 - 0.8 * Math.sqrt((x - timber.x) ** 2 + (z - timber.z) ** 2),
        )
      raw[k] = Math.min(raw[k], ceiling)
    }
  }

  // Blend into local basins, with a level shelf for the blue ice.
  for (const m of meadows) {
    const center = sample(raw, m.x, m.z)
    const h = m.frozen ? shelfHeight(m, center, 9) : center
    const c = Math.cos(m.yaw),
      s = Math.sin(m.yaw)
    for (let j = Math.ceil(m.z - 23); j <= m.z + 23; j++)
      for (let i = Math.ceil(m.x - 23); i <= m.x + 23; i++) {
        const x = i - m.x,
          z = j - m.z
        const u = (x * c + z * s) / m.rx,
          v = (z * c - x * s) / m.rz
        const k = (j + row) * size + i + half
        raw[k] = mix(raw[k], h, (m.frozen ? 1 : 0.59) * smooth(1.3, 0.52, Math.sqrt(u * u + v * v)))
      }
  }

  // Cut and fill a rounded roadbed. Splat into nearby cells only. The
  // weighted mean joins both sides of a bend without a step at vertices.
  // Follow the hillside over the full width of the cut. Sampling only
  // the centre can turn the shoulder of a clearing into a steep ramp.
  function hillside(x: number, z: number) {
    const sides = sample(raw, x - 6, z) + sample(raw, x + 6, z)
    const ends = sample(raw, x, z - 6) + sample(raw, x, z + 6)
    return 0.36 * sample(raw, x, z) + 0.16 * (sides + ends)
  }
  let level = new Float32Array(raw.length)
  const weight = new Float32Array(raw.length)
  const influence = new Float32Array(raw.length)
  for (const { from, to, path, length } of links) {
    const run = from === 'timber' && to === 'fork'
    const runout = from === 'fork' && (to === 'lane' || to === 'east' || to === 'west')
    const start = sample(raw, path[0].x, path[0].z)
    const finish = nodes[to]!
    const end = sample(raw, finish.x, finish.z)
    const crossing = path.indexOf(river.bridge)
    let bank = 0
    for (let i = 1; i < crossing; i++) bank += dist(path[i - 1], path[i])
    const far = crossing < 0 ? 0 : bank + dist(path[crossing - 1], path[crossing + 1])
    const slope = Math.abs(end - start) / length
    const easing = run ? 0.37 : mix(0.61, 0.18, smooth(0.15, 0.45, slope))
    const follow = mix(0.61, 0.31, smooth(0.11, 0.38, slope))
    const firmness = run || runout ? 1 : 0.19
    let travel = 0
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1],
        b = path[k],
        d = dist(a, b)
      const n = Math.ceil(d)
      for (let l = 0; l < n; l++) {
        const metre = travel + (d * l) / n
        const t = metre / length
        const x = mix(a.x, b.x, l / n),
          z = mix(a.z, b.z, l / n)
        // On the ski run, soften the launch and runout but keep the
        // middle continuously downhill. Other trails follow local relief.
        const grade = mix(start, end, mix(t, smooth(0, 1, t), easing))
        // Grade each approach into its own abutment. The masonry
        // rises above a level shelf between them.
        // Avoid a hump where a rising trail leaves the low landing.
        // A nearby mountain should influence it only after the paths part.
        const forkDistance = from === 'fork' ? metre : to === 'fork' ? length - metre : Infinity
        const h =
          crossing > 0
            ? river.bridge.h +
              ramp(bank, 0, metre, start - river.bridge.h) +
              ramp(far, length, metre, end - river.bridge.h)
            : run
              ? grade
              : to === 'lane'
                ? start * smooth(-15, path[0].z, z)
                : runout
                  ? landing * smooth(1, 0, t)
                  : mix(grade, hillside(x, z), follow * smooth(4, 26, forkDistance))
        const r = run ? 6 : 5.8
        for (let j = Math.ceil(z - r); j <= z + r; j++)
          for (let i = Math.ceil(x - r); i <= x + r; i++) {
            const ds = (x - i) ** 2 + (z - j) ** 2
            if (ds >= r * r) continue
            const idx = i + half + (j + row) * size
            const f = 1 - ds / (r * r)
            const w = f * f * f * (run ? 4 : 1)
            weight[idx] += w
            level[idx] += w * h
            influence[idx] = Math.max(
              influence[idx],
              firmness * smooth(run ? 2.45 : 3, run ? 1.28 : 1.15, Math.sqrt(ds)),
            )
          }
      }
      travel += d
    }
  }
  for (let k = 0; k < raw.length; k++) if (weight[k]) raw[k] = level[k] / weight[k]

  // Pin narrow surfaces, then carry the height corrections far into
  // the hillside. Where roads meet, the same solve joins all their banks.
  function pin(k: number, h: number, f: number) {
    raw[k] = mix(raw[k], h, f)
    influence[k] = Math.max(f ** 3, influence[k])
  }
  for (let j = 0; j < size; j++) {
    const z = j - row
    const water = river.level(z)
    const shelf = water + 0.94 + 0.17 * Math.sin(z * 0.55 + phase)
    const dz = Math.abs(z - river.bridge.z)
    for (let i = 0; i < size; i++) {
      const x = i - half,
        k = j * size + i
      const r2 = (x - pond.x) ** 2 + (z - pond.z) ** 2
      if (r2 < 13 ** 2) pin(k, pond.h + 0.14, smooth(11.4, 7.6, Math.sqrt(r2)))
      const dx = Math.abs(x - river.bridge.x)
      if (dx < 18 && z > river.north - 6 && z < river.south + 6) {
        const d = river.bank(x, z)
        // The stream sheet extends beneath both shores, including at the
        // closed ends. A narrow fixed lip keeps it under the snow.
        pin(
          k,
          shelf,
          smooth(5.6 - 2 * smooth(9, 3, dz), 2.5, d) * (1 - influence[k] * smooth(2.75, 4.2, d)),
        )
        pin(k, river.bridge.h, smooth(6.9, 5.95, dx) * smooth(6, 3.2, dz))
      }
      pin(k, 0, smooth(5.5, 0.6, Math.max(Math.abs(x) - 23, -z - 14, z - 26)))
    }
  }
  // Both feet of the spruce arch bear on the same cross-section. The
  // grade along the runners is untouched.
  for (let j = Math.floor(timber.z + 3); j <= timber.z + 15; j++) {
    const h = sample(raw, timber.x, j)
    for (let i = Math.floor(timber.x - 8); i <= timber.x + 8; i++) {
      const k = i + half + (j + row) * size
      const bed =
        smooth(7.5, 4.4, Math.abs(i - timber.x)) * smooth(5.4, 1.7, Math.abs(j - timber.z - 9))
      pin(k, h, bed)
    }
  }
  for (const { frozen: m } of meadows) {
    if (!m) continue
    const h = sample(raw, m.x, m.z)
    const c = Math.cos(m.yaw),
      s = Math.sin(m.yaw)
    for (let j = Math.ceil(m.z - 11); j <= m.z + 11; j++)
      for (let i = Math.ceil(m.x - 11); i <= m.x + 11; i++) {
        const x = i - m.x,
          z = j - m.z
        const u = (x * c + z * s) / (m.rx + 2.85),
          v = (z * c - x * s) / (m.rz + 2.25)
        const k = i + half + (j + row) * size
        // A frozen basin can soften the upland bank, but it must
        // never lower the snowy lip that conceals the edge of the river.
        const basin = smooth(1.38, 1, Math.sqrt(u * u + v * v))
        if (basin) pin(k, h, basin * smooth(2.8, 5.6, river.bank(i, j)))
      }
  }
  // Broad passes move the foot of a cut out into the landscape, fine
  // passes round the shoulders. Reuse the two road accumulators.
  const target = weight
  target.set(raw)
  level.set(raw)
  for (const step of [6, 5, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1]) {
    const stride = step * size
    for (let j = step; j < size - step; j++) {
      const end = (j + 1) * size - step
      for (let k = j * size + step; k < end; k++) {
        const avg = (raw[k - step] + raw[k + step] + raw[k - stride] + raw[k + stride]) * 0.25
        const smoothed = mix(raw[k], avg, 0.78)
        level[k] = mix(smoothed, target[k], influence[k])
      }
    }
    const swap = raw
    raw = level
    level = swap
  }
  return (x: number, z: number) => sample(raw, x, z)
}
