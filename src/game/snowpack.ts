import { clamp, type Vec } from './geometry.ts'
import { iceEdge } from './ice.ts'
import { tune } from './rules.ts'
import { bridge, creek, deck, pond, tileTrails, trailDistance } from './terrain.ts'
import { cabin, nearby, patches, snowPile, tree } from './yard.ts'
import type { Elf } from './player.ts'
import type { Barrel, Enemy, EnemyKind, World } from './world.ts'

function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Pin the storm to the actual shift duration, including custom calendars.
// Clearing and the final siege keep the weather reached at the bell.
export function throughDay(s: World, now: number) {
  if (s.phase === 'defeat') return s.stormAtDefeat ?? 1
  if (s.phase !== 'working' || s.deadline <= s.started) return 1
  return clamp((now - s.started) / (s.deadline - s.started), 0, 1)
}

// The calendar holds the day's forecast even before the first flakes arrive.
export function weatherNow(s: World, now = s.now) {
  if (s.weather === 'storm' && s.stormTiming && throughDay(s, now) < s.stormTiming.onset)
    return 'sun'
  return s.weather
}

// Older rooms and fixed weather previews have no randomized schedule.
const legacyStorm = { onset: 0, peak: 0.62 }

export function squall(s: World, now = s.now) {
  if (s.weather !== 'storm') return 0
  // A storm that lasted through the night is already at full strength.
  if (s.lastStormDay === s.day - 1) return 1
  const { onset, peak } = s.stormTiming ?? legacyStorm
  return smooth(onset, peak, throughDay(s, now))
}

// The boots stand on the compressed bottom eighth of the bank. That puts
// the 1.62 m crest 1.418 m above the soles, level with the elf's face.
export const maxDepth = 1.62
export const maxTrailDepth = 0.75 * tune.liftHeight

// A fresh storm reaches the old crest at the bell. The rest falls overnight.
// Hold the new layer for two complete shifts, then settle it only at dawn.
const atBell = maxTrailDepth / maxDepth
const settled = [0, 1, 1, 0.54, 0.24]
export function settledSnow(s: World) {
  return s.lastStormDay ? (settled[s.day - s.lastStormDay] ?? 0) : 0
}

// Fraction of this shift's snowfall, independent of the overnight deposit.
export function stormProgress(s: World, now = s.now) {
  if (s.weather !== 'storm') return 0
  // Accumulate from the first flakes to the bell, even after the wind peaks.
  const onset = s.stormTiming?.onset ?? 0
  const day = Math.max(0, (throughDay(s, now) - onset) / (1 - onset))
  return 0.18 * day + 0.82 * smooth(0.07, 0.94, day)
}

export function snowCover(s: World, now = s.now) {
  const left = settledSnow(s)
  return left + (1 - left) * atBell * stormProgress(s, now)
}

// Store centimetres on every other terrain vertex. Both prediction and
// rendering interpolate the same four samples. A worker pays for just the
// cells it visits, and the renderer fills the whole map during terrain prep.
export const driftSize = 337
const scale = (driftSize - 1) / 144
const heights = new Uint8Array(driftSize * driftSize).fill(255)
// Hand-gathered sticks and stones are fixed parts of the terrain. Leave
// shallow, scoured pockets around them and the working side of each bole.
const clearings = new Uint8Array(heights.length).fill(255)
for (const p of patches) {
  if (p.item === 'wisp') continue
  const small = !p.high && (p.item === 'stick' || p.item === 'stone' || p.item === 'cone')
  const limit = small ? 0 : p.item === 'wood' && !p.tool ? 13 : 42
  const x = (p.x + 72) * scale,
    z = (p.z + 108) * scale
  for (let j = Math.floor(z) - 7; j <= z + 7; j++)
    for (let i = Math.floor(x) - 7; i <= x + 7; i++) {
      const d = Math.hypot(i - x, j - z) / scale
      if (d > 2.85) continue
      const k = i + j * driftSize
      clearings[k] = Math.min(
        clearings[k],
        Math.round(limit + (100 * maxDepth - limit) * smooth(0.92, 2.85, d)),
      )
    }
}

function deposit(x: number, z: number, paths?: ReturnType<typeof tileTrails>) {
  // Leave a bare transition at the mesh boundary and along the waterline.
  let apron = smooth(0, 2, 72 - Math.max(Math.abs(x), Math.abs(z + 36)))
  apron *= smooth(0.22, 1.35, iceEdge(x, z))
  apron *= smooth(pond.r + 0.39, pond.r + 2.7, Math.hypot(x - pond.x, z - pond.z))
  const bank = Math.max(Math.abs(x - creek.x) - creek.w, Math.abs(z - creek.z) - creek.d)
  const arch = Math.max(Math.abs(x - bridge.x) - bridge.w, Math.abs(z - bridge.z) - bridge.d)
  apron *= smooth(0.31, 2.22, Math.min(bank, arch))
  const porch = Math.max(deck.left - x, x - deck.right, deck.north - z, z - deck.south)
  const door = Math.max(Math.abs(x - cabin.x) - 4.2, Math.abs(z - cabin.z) - 4.8)
  apron *= smooth(0.27, 2.7, Math.min(porch, door))
  if (!apron) return 0

  // Westerly wind lays down long broken crests, skewed across the slope.
  // Shorter, sharper banks form to leeward of trunks and fence posts.
  const along = x + 0.16 * z
  const across = z - 0.16 * x
  const swell = Math.sin(0.23 * across + 0.17 * along) + 0.7 * Math.sin(0.42 * along - 0.11 * z)
  const fold = Math.sin(0.94 * along + 0.37 * Math.sin(0.77 * across) + 1.4 * swell)
  const cap = smooth(-0.33, 1, fold) * (0.55 + 0.32 * Math.sin(0.64 * across + 0.23 * x))
  let lee = 0
  for (const o of nearby(x, z)) {
    const dx = x - o.x
    if (o.h < 1.2 || dx < o.w - 2.46 || dx > o.w + 4.36) continue
    const dz = Math.max(0, Math.abs(z - o.z - 0.16 * dx) - o.d)
    if (dz > 1.9) continue
    const shelter = 1 - smooth(0, 1.9, dz)
    const tail = 1 - smooth(0, 3.4, Math.abs(dx - o.w - 0.95))
    lee = Math.max(lee, shelter * tail)
  }
  // Run each wind crest across the trail. A lower ceiling over the tread
  // blends out beyond its shoulders, so there is no ploughed strip at dawn.
  const trail = trailDistance(x, z, paths) + 0.17 * swell
  const wild = smooth(1.72, 3.54, trail)
  const ceiling = maxTrailDepth + (maxDepth - maxTrailDepth) * wild
  const outside = smooth(-2, 3, Math.max(Math.abs(x) - 23, -z - 14, z - 20))
  // Traffic keeps the short stretch inside the workshop yard scoured.
  const yard = 0.33 * smooth(0.98, 3.14, trail)
  const open = yard + (1.12 + 0.22 * wild - yard) * outside
  const powder = 0.28 + 0.21 * swell + 0.68 * cap + 0.59 * lee
  // Keep the workshop approaches usable.
  const work = Math.min(
    Math.hypot(x - tree.x, z - tree.z) - 2.35,
    Math.hypot(x - snowPile.x, z - snowPile.z),
  )
  apron *= smooth(0.19, 2.47, work)
  const base = 0.115 + 0.14 * outside + 0.034 * Math.cos(0.38 * across + 0.48 * swell)
  return apron * Math.min(ceiling, base + open * Math.max(0.025, powder))
}

export function driftSample(u: number, v: number, paths?: ReturnType<typeof tileTrails>) {
  const i = u + driftSize * v
  if (heights[i] === 255)
    heights[i] = Math.min(
      clearings[i],
      Math.round(deposit(u / scale - 72, v / scale - 108, paths) * 100),
    )
  return heights[i]
}

export function snowDepth(x: number, z: number, cover: number) {
  if (!cover || Math.abs(x) >= 72 || Math.abs(z + 36) >= 72) return 0
  const u = (x + 72) * scale,
    v = (z + 108) * scale
  const i = Math.floor(u),
    j = Math.floor(v)
  const a = driftSample(i, j) * (1 - (u - i)) + driftSample(i + 1, j) * (u - i)
  const b = driftSample(i, j + 1) * (1 - (u - i)) + driftSample(i + 1, j + 1) * (u - i)
  return 0.01 * cover * (a + (b - a) * (v - j))
}

// Fraction of the new layer that supports each kind of traveller.
// The remainder packs down into the floor of the corresponding track.
export const support = {
  boots: 0.125,
  shoes: 0.84,
  runners: 0.87,
  horse: 0.35,
  paws: 0.61,
}

export function elfSupport(shoes: boolean, sled = false, horse = false) {
  return horse ? support.horse : sled ? support.runners : shoes ? support.shoes : support.boots
}

export function enemySupport(kind: EnemyKind) {
  return kind === 'bear' || kind === 'santa' ? support.horse : support.paws
}

// The room and late spectators can reconstruct these heights without the
// renderer’s local footprint texture. A loose barrel sits on the surface.
export function actorRise(s: World, p: Elf | Enemy | Barrel, cover = snowCover(s)) {
  if (!cover) return 0
  if ('explosive' in p) {
    const carrier = p.carrier && s.players[p.carrier]
    if (!carrier) return snowDepth(p.x, p.z, cover)
    p = carrier
  }
  const pad =
    'kind' in p
      ? enemySupport(p.kind)
      : elfSupport(!!p.footwear, !!p.sled, !!p.horse)
  return snowDepth(p.x, p.z, cover * pad)
}

export function wading(depth: number) {
  return smooth(0.24, 1.22, depth)
}
export function walkingDrag(s: World, p: Vec, now = s.now, packed = 0) {
  return 1 - 0.61 * wading(snowDepth(p.x, p.z, Math.max(0, snowCover(s, now) - packed)))
}

export function freshPowder(s: World, p: Vec) {
  const cover = snowCover(s)
  return cover * smooth(0, 0.165, snowDepth(p.x, p.z, cover))
}
