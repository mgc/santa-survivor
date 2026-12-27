// A silent acting test. Sample the same expressions as the portrait reel,
// but time each performer's reaction to the other and aim the gaze in world space.
// Row columns are shot time, clip time, eye direction, neck yaw, pitch and roll.
import { acting } from './acting.js'
import { MathUtils } from 'three'
const { smoothstep, lerp } = MathUtils
const red = [
  [0, 0.05, 0.05, -0.11, -0.23, 0.05],
  [0.83, 0.72, 0.16, -0.14, -0.27, 0.047],
  [0.982, 0.95, 0.18, -0.142, -0.243, 0.056],
  [1.08, 1.07, 0.3, -0.1, -0.192, 0.052],
  [1.21, 1.27, 0.4, -0.08, -0.108, 0.042],
  [1.49, 1.59, 0.085, 0.142, 0.135, -0.034],
  [2.03, 2.04, 0.06, 0.128, 0.081, -0.038],
  [2.31, 2.39, 0.022, 0.14, -0.029, -0.032],
  [2.694, 2.67, 0.041, 0.143, -0.056, 0.026],
  [2.79, 2.77, 0.051, 0.146, -0.047, 0.036],
  [2.898, 2.995, -0.021, 0.132, -0.051, 0.053],
  [3.15, 3.12, -0.11, 0.112, -0.05, 0.078],
  [3.26, 3.26, -0.99, 0.082, -0.055, 0.085],
  [3.68, 3.85, -0.95, -0.54, -0.047, 0.112],
  [3.98, 4.56, -0.96, -0.59, -0.089, 0.104],
  [4.16, 5.28, -0.94, -0.568, -0.071, 0.086],
  [4.42, 5.93, -0.96, -0.49, -0.08, 0.063],
  [4.92, 6.48, -0.86, -0.425, 0.022, 0.086],
  [5.19, 6.94, -0.16, 0.082, 0.021, 0.035],
  [5.48, 7.24, 0.17, 0.108, -0.128, -0.022],
  [5.91, 7.89, 0.255, 0.085, 0.074, -0.047],
  [7, 0.28, 0.07, 0, 0.062, -0.02],
]
const blue = [
  [0, 3.12, 0.88, 0.414, -0.239, 0.135],
  [0.895, 3.8, 0.805, 0.51, -0.21, 0.112],
  [1.32, 4.56, 0.935, 0.49, -0.064, 0.092],
  [1.61, 5.1, 0.949, 0.473, -0.018, 0.115],
  [1.72, 5.19, -0.02, 0.398, -0.005, 0.123],
  [1.99, 1.62, -0.04, -0.072, 0.147, -0.1],
  [2.43, 2.104, -0.012, -0.131, 0.117, -0.085],
  [2.76, 2.42, -0.046, -0.118, -0.023, 0.043],
  [3.42, 2.626, -0.082, -0.123, -0.026, 0.064],
  [3.56, 2.994, 0.929, -0.104, -0.046, 0.086],
  [3.88, 3.51, 0.961, 0.53, -0.025, -0.121],
  [4.2, 3.9, 0.934, 0.566, 0.015, -0.106],
  [4.45, 7.3, 0.94, 0.473, 0.048, 0.018],
  [4.607, 7.53, 0.855, 0.361, -0.047, 0.13],
  [4.83, 7.83, 0.947, 0.461, 0.053, -0.031],
  [5.018, 0.106, 0.184, 0.13, 0.055, -0.051],
  [5.28, 0.294, -0.15, -0.163, -0.079, 0.084],
  [5.66, 0.606, -0.189, -0.156, 0.095, 0.037],
  [7, 0.68, -0.076, -0.05, 0.1, 0],
]

function act(time, keys, actor) {
  const i = Math.max(
    1,
    keys.findIndex(([t]) => t >= time),
  )
  const a = keys[i - 1],
    b = keys[i]
  const u = smoothstep(time, a[0], b[0])
  const [, , x, yaw, pitch, roll] = b.map((value, k) => lerp(a[k], value, u))
  const fst = acting(a[1], 'Sequence', x)
  const snd = acting(b[1], 'Sequence', x)
  const mix = (key) => fst[key].map((v, j) => lerp(v, snd[key][j], u))
  actor.apply({ pose: mix('pose'), eyes: mix('eyes'), yaw, pitch, roll })
}

export function alibi({ art, people, faces, camera, world, renderer, time }) {
  const pair = people.slice(0, 2)
  pair[0].hand = { kind: 'car', id: 15428 }
  camera.fov = 39
  camera.updateProjectionMatrix()
  return (seconds) => {
    const push = smoothstep(seconds, 0, 4.8)
    const pull = smoothstep(seconds, 4.961, 6.092)
    camera.position.set(
      2.05 - 0.145 * push,
      1.223 + 0.194 * push - 0.159 * pull,
      12.461 - 0.593 * push + 1.465 * pull,
    )
    camera.lookAt(2.095, 1.31 + 0.102 * push - 0.36 * pull, 10)
    camera.updateMatrixWorld()
    world.now = time + seconds * 1000
    world.deadline = world.now + 129000
    for (const [i, p] of pair.entries()) {
      const side = i ? -1 : 1
      const t = seconds - (i ? 5.257 : 5.416)
      const yaw = Math.PI + side * (0.275 - 0.791 * smoothstep(t, -0.167, 0.232))
      const start = Math.max(0, t)
      const speed = 4.85 * Math.min(1, start / 0.246)
      const dist = 4.85 * (start < 0.246 ? (start * start) / 0.492 : start - 0.123)
      Object.assign(p, {
        x: 2.072 + side * (0.613 + 0.484 * dist),
        z: 10 + 0.875 * dist - 0.078 * i,
        face: yaw,
        aim: yaw,
        yaw,
        vx: side * 0.484 * speed,
        vz: 0.875 * speed,
      })
    }
    if (seconds === 0) for (let i = 0; i < 7; i++) art.update(world, pair, world.now, 0.156, camera)
    const current = art.update(world, pair, world.now, 1 / 30, camera)
    act(seconds, red, faces[0])
    act(seconds, blue, faces[1])
    renderer.render(current, camera)
  }
}
