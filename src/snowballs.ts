import * as T from 'three'
import { snowballRadius } from './game/damage.ts'
import { snowPile } from './game/yard.ts'
import { contact } from './models.ts'
import { snowHeight } from './snow.ts'

// Use the same hand-packed, slightly uneven ball in the stack, the
// mitten and the flight. Shade the underside blue where the snow meets.
const shape = new T.IcosahedronGeometry(snowballRadius, 2)
const positions = shape.getAttribute('position')
const colors = new T.BufferAttribute(new Float32Array(3 * positions.count), 3)
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i),
    y = positions.getY(i),
    z = positions.getZ(i)
  const bump = Math.sin(x * 52 + z * 23) * Math.cos(y * 48 - z * 37)
  const scale = 1 + 0.048 * bump
  positions.setXYZ(i, x * scale, y * scale, z * scale)
  const light = 0.83 + 0.18 * (y / snowballRadius) + 0.04 * bump
  colors.setXYZ(i, light * 0.9, light, 1.06)
}
shape.setAttribute('color', colors)
const snow = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x172036 })

export function snowball(parent: T.Object3D) {
  const ball = new T.Mesh(shape, snow)
  ball.castShadow = ball.receiveShadow = true
  parent.add(ball)
  return ball
}

export function snowballPile(scene: T.Scene) {
  const pile = new T.Group()
  pile.position.set(snowPile.x, snowHeight(snowPile.x, snowPile.z), snowPile.z)
  pile.rotation.y = 0.34
  scene.add(pile)
  const shade = contact(pile, 3.5, 3.5, 0.95)
  shade.position.y = 0.048
  // Four square layers, nested in the hollows of the row below.
  const balls = new T.InstancedMesh(shape, snow, 30)
  const part = new T.Object3D()
  const tint = new T.Color()
  let n = 0
  for (let side = 4; side > 0; side--) {
    for (let i = 0; i < side; i++)
      for (let j = 0; j < side; j++) {
        part.position.set(
          (i - (side - 1) / 2) * 0.35,
          snowballRadius - 0.012 + (4 - side) * 0.25,
          (j - (side - 1) / 2) * 0.35,
        )
        part.rotation.y = n * 2.4
        part.scale.setScalar(1.04 + Math.sin(n * 8.76) * 0.035)
        part.updateMatrix()
        balls.setMatrixAt(n, part.matrix)
        balls.setColorAt(n++, tint.setScalar(1 - (side - 1) * 0.062))
      }
  }
  balls.castShadow = balls.receiveShadow = true
  pile.add(balls)
  return pile
}
