import * as T from 'three'
import { features } from '../src/faces/head.ts'

// An elf has a plan, hears someone coming, checks both ways and gets
// away with it. Each row holds time, pose, strength and neck angles.
export const beats = [
  [0, 'Smirk', 0.96, -0.041, -0.146, 0.044],
  [0.71, 'Smirk', 0.94, -0.052, -0.163, 0.038],
  [1.28, 'Rest', 0, -0.01, -0.11, -0.031],
  [1.56, 'Alarm', 1, 0.157, 0.276, -0.084],
  [2.073, 'Alarm', 0.93, 0.119, 0.27, -0.071],
  [2.37, 'Worry', 0.96, -0.059, 0.22, 0.024],
  [2.657, 'Worry', 0.94, -0.063, 0.168, 0.034],
  [3.072, 'Doubt', 1, -0.052, 0.149, 0.138],
  [3.94, 'Doubt', 0.89, -0.081, 0.095, 0.134],
  [4.32, 'Focus', 1, -0.123, -0.225, -0.061],
  [5.3, 'Focus', 0.93, -0.097, -0.235, -0.059],
  [5.89, 'Smirk', 0.86, -0.042, 0.042, 0.076],
  [6.32, 'Grin', 1, 0.08, 0.062, 0.092],
  [6.68, 'Grin', 0.77, -0.016, 0.036, 0.055],
  [6.97, 'Grin', 1, 0.07, -0.035, 0.067],
  [7.32, 'Smirk', 0.99, -0.053, -0.108, 0.044],
  [7.49, 'Smirk', 1, -0.083, -0.117, 0.123],
  [7.66, 'Smirk', 1, -0.066, -0.132, 0.098],
  [8, 'Smirk', 0.96, -0.041, -0.146, 0.044],
]
export const duration = beats.at(-1)[0]
export const expressions = [
  'Sequence',
  'Rest',
  'Smirk',
  'Alarm',
  'Worry',
  'Doubt',
  'Focus',
  'Grin',
  'Wink',
  'Blink',
]
const smooth = T.MathUtils.smoothstep

export function acting(seconds, expression = 'Sequence', gaze) {
  const t = ((seconds % duration) + duration) % duration
  const pose = Array(features.length).fill(0)
  const add = (key, value) => {
    const i = features.indexOf(key)
    if (i >= 0) pose[i] += value
  }
  const fixed = expression !== 'Sequence'
  const right = fixed
    ? (beats.find((row) => row[1] === expression && row[2] >= 0.9) ?? beats[2])
    : beats.find((row) => row[0] > t)
  const left = fixed ? right : beats[beats.indexOf(right) - 1]
  const mix = fixed ? 1 : smooth(t, left[0], right[0])
  const at = (i) => left[i] * (1 - mix) + right[i] * mix
  // Blink replaces the lid silhouette. Retain a separate set of control
  // weights below for ears and lips so a blink cannot erase a smile.
  const blink = fixed
    ? Number(expression === 'Blink')
    : Math.max(
        ...[1.06, 2.77, 4.13, 5.64].map(
          (c) => smooth(t, c - 0.067, c) * (1 - smooth(t, c + 0.018, c + 0.122)),
        ),
      )
  const wink = fixed
    ? Number(expression === 'Wink')
    : smooth(t, 7.34, 7.46) * (1 - smooth(t, 7.62, 7.77))
  if (fixed) add(wink ? 'Smirk' : expression, 1)
  else {
    add(left[1], left[2] * (1 - mix))
    add(right[1], right[2] * mix)
  }
  const look =
    gaze ??
    (fixed
      ? 0
      : 0.375 +
        0.57 * (smooth(t, 1.205, 1.289) - smooth(t, 2.61, 2.75)) -
        1.324 * (smooth(t, 3.948, 4.045) - smooth(t, 5.42, 5.52)) -
        1.203 * (smooth(t, 0.41, 0.49) - smooth(t, 0.91, 0.99)))
  const open = 1 - blink - wink
  const eyes = [
    ...pose.map((v) => v * open),
    blink,
    wink,
    open * Math.max(0, -look),
    open * Math.max(0, look),
  ]
  return { pose, eyes, pitch: at(3) + 0.015 * Math.sin(t * 2.35619), yaw: at(4), roll: at(5) }
}
