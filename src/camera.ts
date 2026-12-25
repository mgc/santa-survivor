import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { diff, clamp, gap, type Vec } from './game/geometry.ts'
import { obstacles } from './game/yard.ts'

export class Follow {
  camera = new PerspectiveCamera(54, 1, 0.055, 245)
  yaw = 0
  pitch = 0.255
  anchor = new Vector3()
  boom = 1
  reset(p: Vec) {
    this.anchor.set(p.x, 0, p.z)
    this.yaw = 0
    this.pitch = 0.255
    this.boom = 1
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.fov = MathUtils.radToDeg(
      2 * Math.atan(0.506 * Math.max(1, 1.68 / this.camera.aspect)),
    )
    this.camera.updateProjectionMatrix()
  }
  update(p: Vec, dt: number, ending = 0, won = false) {
    if (ending > 0) {
      const k = 1 - Math.exp(-dt * 4.1)
      this.yaw += diff(won ? 0.26 : -0.13, this.yaw) * k
      this.pitch += ((won ? 0.134 : 0.14) - this.pitch) * k
      p = { x: won ? 4.38 : -2.5, z: won ? 11.24 : 10.25 }
      this.anchor.lerp(new Vector3(p.x, 0, p.z), k)
      p = this.anchor
    }
    const { anchor: a, camera: c, yaw, pitch } = this
    const k = 1 - Math.exp(-dt * 19)
    a.x += (p.x - a.x) * k
    a.z += (p.z - a.z) * k
    const dx = -Math.sin(yaw),
      dz = Math.cos(yaw)
    const r = 7.14 * Math.cos(pitch),
      lift = 7.14 * Math.sin(pitch)
    let room = 1
    for (let i = 1; i <= 42; i++) {
      const f = i / 42,
        q = { x: a.x + r * dx * f, z: a.z + r * dz * f }
      if (
        obstacles.some((b) => {
          if (b.h < 1.14 + (1.13 + lift) * f) return false
          const padding = b.site === 'tree' ? -0.34 : b.site === 'mill' ? 0.5 : 0.43
          const distance = gap(q, b)
          return distance < padding && distance < gap(a, b)
        })
      ) {
        room = Math.max(0.167, (i - 1) / 42)
        break
      }
    }
    this.boom = Math.min(room, this.boom + dt * 1.85)
    const b = this.boom
    const y = 2.46 + lift * b - 0.17 * (1 - b) + 0.61 * MathUtils.smoothstep(ending, 0, 920)
    c.position.set(a.x + dx * r * b, y, a.z + dz * r * b)
    const tilt = clamp(Math.atan2(y - 0.75, r * b) - 0.208, -0.27, 1.29)
    const pull = MathUtils.smoothstep(ending, 0, 850)
    c.rotation.set(-tilt * (1 - pull) - (won ? 0.078 : 0.118) * pull, -yaw, 0, 'YXZ')
    c.updateMatrixWorld()
  }
}
