import * as T from 'three'
import { omitShadows } from './air.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  bowAim,
  nockDistance,
  shaftLength,
  bowHeight,
  bowOffset,
  draw,
  embedTime,
  flight,
  followThrough,
  gripReach,
} from './game/bow.ts'
import { diff } from './game/geometry.ts'
import type { Models } from './models.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { snowHeight } from './snow.ts'
import { snowCover, snowDepth } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'

const up = new T.Vector3(0, 1, 0)
const back = new T.Vector3(0, 0, 1)
const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 })
paint.onBeforeCompile = omitShadows
function painted(g: T.BufferGeometry, color: number) {
  const c = new T.Color(color)
  const rgb = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
  g.setAttribute('color', new T.BufferAttribute(rgb, 3))
  return g
}
function rod(r: number, length: number, y: number, color: number, tip = r) {
  return painted(new T.CylinderGeometry(tip, r, length, 8).translate(0, y, 0), color)
}
function feather(i: number) {
  // The shaft runs along Y until the assembled arrow is tipped forward.
  const fin = new T.BoxGeometry(0.013, 0.17, 0.059).translate(0, -0.86, 0.045)
  const v = fin.attributes.position
  for (let j = 0; j < v.count; j++) {
    if (v.getZ(j) > 0.04) v.setY(j, v.getY(j) > -0.86 ? -0.843 : -0.933)
  }
  fin.computeVertexNormals()
  return painted(fin.rotateY((i * 2 * Math.PI) / 3), i === 0 ? 0xff3827 : 0xffedd2)
}
// Tip at the origin, fletching along local +Z. Use the same shaft at
// the string, in flight and sticking out of the snow.
const shaft = mergeGeometries([
  rod(0.021, 0.87, -0.515, 0xd18b42),
  rod(0.022, 0.19, -0.86, 0xc72e20),
  rod(0.024, 0.035, -0.755, 0xffcd53),
  rod(0.026, 0.04, -0.955, 0xffdb94),
  rod(0.058, 0.135, -0.0675, 0x435669, 0),
  ...[0, 1, 2].map(feather),
]).rotateX(-Math.PI / 2)
const limb = mergeGeometries([
  rod(0.044, 0.31, 0.155, 0xa3441b, 0.034),
  rod(0.046, 0.068, 0.136, 0xffba39),
  rod(0.043, 0.021, 0.206, 0xffdf86),
  rod(0.036, 0.28, 0.446, 0x882c1b, 0.026)
    .translate(0, -0.31, 0)
    .rotateX(0.47)
    .translate(0, 0.31, 0),
  rod(0.032, 0.124, 0.614, 0xfbad2b, 0.022).translate(0, 0, 0.127),
  rod(0.033, 0.025, 0.592, 0xca211b).translate(0, 0, 0.127),
])
const cord = new T.CylinderGeometry(0.006, 0.006, 1, 5)
const linen = new T.MeshBasicMaterial({ color: 0xffe6b0 })
const grip = mergeGeometries([
  rod(0.034, 0.15, 0.144, 0xb77b32),
  rod(0.046, 0.255, 0, 0x401b19),
  rod(0.05, 0.033, -0.114, 0xe8a13b),
  rod(0.05, 0.033, 0.114, 0xe8a13b),
])
export function longbow(load: T.Group) {
  const bow = new T.Group()
  load.add(bow)
  const arrow = new T.Mesh(shaft, paint)
  arrow.name = 'Nocked arrow'
  const handle = new T.Mesh(grip, paint)
  handle.position.y = -0.095
  bow.add(arrow, handle)
  const limbs = [-1, 1].map((side) => {
    const wood = new T.Mesh(limb, paint)
    const string = new T.Mesh(cord, linen)
    wood.position.y = side * 0.087
    wood.scale.y = side
    bow.add(wood, string)
    return { wood, string, side }
  })
  const nock = new T.Vector3(),
    tip = new T.Vector3()
  bow.visible = false
  return (
    p: Elf,
    now: number,
    yaw: number,
    active: boolean,
    shot?: ReturnType<typeof bowAim>,
    rolling = false,
  ) => {
    bow.visible = active
    if (!active) return
    const aim = shot ?? bowAim(p, now)
    const power = draw(p, now)
    const age = p.fireAt ? Math.max(0, now - p.fireAt) : Infinity
    const kick = age < 320 ? p.shotPower * Math.exp(-age * 0.014) : 0
    const drawing = p.drawing && now >= p.drawing.at ? p.drawing : undefined
    const lift = drawing
      ? T.MathUtils.smoothstep(now - drawing.at, 0, 225)
      : 1 - T.MathUtils.smoothstep(age, 85, 360)
    const recover = age < followThrough ? T.MathUtils.smoothstep(age, 90, followThrough) : 0
    const turn = diff(yaw, aim.yaw) * (1 - recover)
    const angle =
      T.MathUtils.lerp(aim.angle, p.angle, recover) -
      (drawing ? 0 : 0.32 * (1 - lift)) +
      kick * 0.14
    load.rotation.set(angle, turn, -0.38 - 0.35 * (1 - lift), 'YXZ')
    load.position.set(bowOffset, bowHeight, 0).applyAxisAngle(up, turn)
    load.position.addScaledVector(
      tip.copy(back).applyQuaternion(load.quaternion),
      -gripReach + 0.08 * kick,
    )
    const bend = 0.31 * power + 0.06 * kick * Math.sin(age < 320 ? age * 0.095 : 0)
    nock.set(0, 0, nockDistance(power) + 0.085 * kick * Math.cos(age < 320 ? age * 0.083 : 0))
    arrow.visible = age >= followThrough && !rolling
    arrow.position.copy(nock)
    arrow.position.z -= shaftLength
    for (const { wood, string, side } of limbs) {
      wood.rotation.x = bend * side
      tip
        .set(0, side * 0.649, 0.127)
        .applyQuaternion(wood.quaternion)
        .add(wood.position)
      string.position.lerpVectors(tip, nock, 0.5)
      string.scale.y = tip.distanceTo(nock)
      string.quaternion.setFromUnitVectors(up, tip.sub(nock).normalize())
    }
    // Follow through past the cheek after the string snaps forward.
    if (age < 310) nock.z += p.shotPower * 0.57 * (1 - T.MathUtils.smoothstep(age, 100, 310))
    return nock.applyQuaternion(load.quaternion).add(load.position)
  }
}

// Collision is in the creature's neutral stance. Bind to that pose once
// so rearing, biting, falling and turning all carry the shaft with them.
export function arrowMount(body: T.Object3D, head?: T.Object3D) {
  function bind(part: T.Object3D) {
    part.updateWorldMatrix(true, false)
    return { part, inverse: part.matrixWorld.clone().invert(), transform: new T.Matrix4() }
  }
  return { body: bind(body), head: head && bind(head) }
}

export function arrows(scene: T.Scene, shadows?: Models['shadows']) {
  // Embedded shafts can accumulate for 30 seconds. Grow in batches without
  // limiting the number of arrows. Keep the bow's non-instanced paint separate.
  const capacity = 96
  const material = paint.clone()
  material.onBeforeCompile = omitShadows
  function batch() {
    const mesh = new T.InstancedMesh(shaft, material, capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count = 0
    mesh.visible = false
    scene.add(mesh)
    return mesh
  }
  const batches = [batch()]
  const updated = new Set<T.Matrix4>()
  const trails = new T.BufferGeometry()
  const ends = new T.BufferAttribute(new Float32Array(6 * 96), 3)
  trails.setAttribute('position', ends)
  const streaks = new T.LineSegments(
    trails,
    new T.LineBasicMaterial({
      color: 0xffe5a1,
      transparent: true,
      opacity: 0.73,
      depthWrite: false,
    }),
  )
  streaks.frustumCulled = false
  scene.add(streaks)
  const pose = new T.Object3D()
  const position = pose.position
  const direction = new T.Vector3()
  return (
    s: World,
    now: number,
    actors: Map<number, ReturnType<typeof arrowMount>>,
    birds: { root: T.Object3D; inverse: T.Quaternion }[],
  ) => {
    const cover = snowCover(s, now)
    updated.clear()
    for (const mesh of batches) mesh.count = 0
    let count = 0,
      vertices = 0
    for (const a of Object.values(s.arrows)) {
      const hit = a.impact
      if (hit && now - hit.at >= embedTime) continue
      const at = hit ?? flight(a, Math.max(0, now - a.at))
      const c = Math.cos(at.angle)
      direction.set(Math.sin(a.yaw) * c, Math.sin(at.angle), -Math.cos(a.yaw) * c)
      position.set(at.x, at.y, at.z)
      if (hit?.enemy !== undefined) {
        const mount = actors.get(hit.enemy)
        if (!mount) continue
        const { part, inverse, transform } = (hit.head && mount.head) || mount.body
        // All shafts in a given body or head follow the same pose this frame.
        if (!updated.has(transform)) {
          part.updateWorldMatrix(true, false)
          transform.multiplyMatrices(part.matrixWorld, inverse)
          updated.add(transform)
        }
        position.applyAxisAngle(up, hit.yaw!).applyMatrix4(transform)
        direction.applyAxisAngle(up, hit.yaw!).transformDirection(transform)
      } else if (hit?.crow !== undefined) {
        const bird = birds[hit.crow]
        if (!bird?.root.visible) continue
        position.copy(bird.root.position)
        direction.applyQuaternion(bird.inverse).applyQuaternion(bird.root.quaternion)
      } else if (hit && at.y - elevation(at.x, at.z) < snowDepth(at.x, at.z, cover) + 0.01) {
        position.y = snowHeight(at.x, at.z, cover)
        // Let the snow receive a soft contact under the buried point
        // and the lower part of the shaft, even on slopes.
        const shade = Math.min(1, (embedTime - now + hit.at) / 350)
        shadows?.cast(at.x, at.z, 0.135, 0.17, 0.86 * shade, a.yaw)
        shadows?.cast(
          at.x - direction.x * 0.28,
          at.z - direction.z * 0.28,
          0.085,
          0.61 * c,
          0.5 * shade,
          a.yaw,
        )
      }
      if (hit) {
        position.addScaledVector(direction, 0.095 + a.power * 0.095)
        const age = now - hit.at
        if (age >= 0 && age < 300) {
          direction.y += 0.093 * Math.sin(age * 0.084) * Math.exp(-age * 0.012) * a.power
          direction.normalize()
        }
      } else if (vertices < ends.count && now - a.at > 30) {
        const tail = flight(a, Math.max(0, now - a.at - 86))
        ends.setXYZ(vertices++, at.x, at.y, at.z)
        ends.setXYZ(vertices++, tail.x, tail.y, tail.z)
      }
      pose.quaternion.setFromUnitVectors(back, direction.negate())
      pose.scale.setScalar(hit ? Math.min(1, (embedTime - now + hit.at) / 350) : 1)
      pose.updateMatrix()
      const i = Math.floor(count++ / capacity)
      const mesh = (batches[i] ??= batch())
      mesh.setMatrixAt(mesh.count++, pose.matrix)
    }
    streaks.visible = vertices > 0
    trails.setDrawRange(0, vertices)
    if (vertices) ends.needsUpdate = true
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}
