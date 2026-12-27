import * as T from 'three'
import { Models, random, glow, radial, sunLayer } from './models.ts'
import { alpine } from './alpine.ts'
import type { spruceAtlas } from './spruce-atlas.ts'
import {
  sceneryTravel as travel,
  furthest,
  nearest,
  spruceFar,
  spruceNear,
  treeDepth,
  treeMaterial,
} from './scenery-lod.ts'
import {
  flags,
  fences,
  forest,
  birchTrees,
  gateSpruce,
  tree,
  patches,
  wood,
  berry,
  limits,
} from './game/yard.ts'
import { elevation, trailDistance } from './game/terrain.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'

// Hide a foreground sign as a unit, including the lamp and its glow.
// The arrow, letters and cloth all share the same post coordinates.
function marked<TMat extends T.Material>(base: TMat, hidden: { value: T.Vector2 }) {
  const mat = base.clone()
  mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-sign'
  mat.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r)
    s.uniforms.hidden = hidden
    s.vertexShader =
      'uniform vec2 hidden;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 localSign=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        localSign=instanceMatrix*localSign;
      #endif
      if(distance(localSign.xz,hidden)<2.54)gl_Position=vec4(1.,1.,2.,1.);
    `,
      )
  }
  return mat
}

// Raised wooden pointers carry hand-painted labels on both faces. The arrow
// itself points along the route, so the name stays correct on the way back.
function trailBoards(s: T.Scene, m: Models, post: T.Material, hidden: { value: T.Vector2 }) {
  const names = ['Holly Hollow', 'Wisp Fen', 'Timber Run', 'Split Crown', 'Outpost']
  const map = document.createElement('canvas')
  map.width = 512
  map.height = 128 * names.length
  const g = map.getContext('2d')!
  g.font = 'bold 76px Georgia,serif'
  g.textAlign = 'center'
  g.lineWidth = 7
  for (let i = 0; i < names.length; i++) {
    g.strokeStyle = '#311b20'
    g.strokeText(names[i], 256, 128 * i + 90, 492)
    g.fillStyle = '#ffe8a9'
    g.fillText(names[i], 256, 128 * i + 89, 492)
  }
  const ink = new T.CanvasTexture(map)
  ink.colorSpace = T.SRGBColorSpace
  ink.anisotropy = 4
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const directions = [
    [1, 0, Math.PI],
    [2, 1, 0],
    [3, 3, Math.PI - 0.23],
    [3, 2, 0.242, 1],
    [4, 0, Math.PI + 0.639],
    [5, 3, Math.PI * 0.68],
    [6, 4, -0.529],
    [7, 3, Math.PI],
    [7, 2, 0.136, 1],
    [8, 1, 0.072],
    [10, 4, -0.573],
  ]
  for (const [i, name, yaw, lower] of directions) {
    const [x, z] = flags[i],
      a = Math.sin(yaw),
      b = Math.cos(yaw)
    const y = elevation(x, z) + (lower ? 3.896 : 3.939)
    const u = x + 0.091 * a + 0.424 * b,
      v = z + 0.091 * b - 0.424 * a
    m.place('ArrowBoard', u, y, v, 1, yaw, 0xffffff, true, post)
    for (const side of [-1, 1]) {
      const start = vertices.length / 3
      for (const [h, k] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const px = 0.677 + side * (h - 0.5) * 1.489,
          pz = 0.099 * side
        vertices.push(u + b * px + a * pz, y + 0.353 * (k - 0.5), v - a * px + b * pz)
        uv.push(h, 1 - (name + 1 - k) / names.length)
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const board = new T.Mesh(
    geometry,
    marked(new T.MeshBasicMaterial({ map: ink, alphaTest: 0.28 }), hidden),
  )
  s.add(board)
}

function guideposts(s: T.Scene, m: Models) {
  const fabric = document.createElement('canvas')
  fabric.width = 128
  fabric.height = 256
  const g = fabric.getContext('2d')!
  g.fillStyle = '#ce2c16'
  g.fillRect(0, 0, 128, 256)
  g.lineWidth = 5
  g.strokeStyle = '#ffe5b1'
  g.beginPath()
  g.moveTo(64, 21)
  g.lineTo(64, 190)
  for (let i = 0; i < 3; i++) {
    const y = 39 + 36 * i
    g.moveTo(23, y + 45)
    g.lineTo(64, y)
    g.lineTo(105, y + 45)
  }
  g.stroke()
  const tex = new T.CanvasTexture(fabric)
  tex.colorSpace = T.SRGBColorSpace
  const cloth = new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide, emissive: 0x490b08 })
  const wind = { value: 0 }
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind
    shader.vertexShader =
      'uniform float wind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float sway=wind+instanceMatrix[3].x*1.16+uv.y*3.;
      transformed.z+=(1.-uv.y)*(.108*sin(sway)+.061*sin(sway*2.+uv.x*3.));
      transformed.x+=(1.-uv.y)*(.092+.096*sin(sway*.7));`,
      )
  }
  const shape = new T.PlaneGeometry(0.538, 1.483, 8, 7)
  const v = shape.getAttribute('position')
  for (let i = 0; i < v.count; i++) {
    const f = v.getX(i),
      t = v.getY(i)
    v.setZ(i, 0.031 * Math.cos(f * 17) + 0.026 * Math.sin(t * 3))
    if (t < -0.7) v.setY(i, t + 0.252 - 0.69 * Math.abs(f))
  }
  shape.computeVertexNormals()
  const hidden = { value: new T.Vector2(-100, -100) }
  const banners = new T.InstancedMesh(shape, marked(cloth, hidden), flags.length)
  const pose = new T.Object3D()
  const pools: T.Vector3[] = []
  const post = marked(m.painted, hidden)
  const lamp = marked(m.lit, hidden)
  trailBoards(s, m, post, hidden)
  flags.forEach(([x, z, yaw], i) => {
    const y = elevation(x, z),
      sign = Math.cos(yaw)
    m.place('Hook', x, y, z, 1.952, yaw, 0xffffff, true, post)
    m.place('Flame', x, y, z, 1.952, yaw, 0xffffff, false, lamp)
    pools.push(new T.Vector3(x + 1.2 * sign, y + 2.3, z))
    pose.position.set(x + 0.589 * sign, y + 2.194, z + 0.197 * sign)
    pose.rotation.y = yaw
    pose.updateMatrix()
    banners.setMatrixAt(i, pose.matrix)
  })
  banners.castShadow = true
  const flares = new T.Points(
    new T.BufferGeometry().setFromPoints(pools),
    new T.PointsMaterial({
      map: radial(['#fff', '#ffffff59', '#ffffff22', '#ffffff00']),
      size: 4,
      color: 0xff8620,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  flares.material = marked(flares.material, hidden)
  s.add(banners, flares)
  return (camera: T.Camera, me: Elf, now: number) => {
    wind.value = (now * 0.0031) % 10000
    const from = camera.position
    const dx = me.x - from.x,
      dz = me.z - from.z
    const d = Math.max(0.01, dx * dx + dz * dz)
    hidden.value.set(-100, -100)
    for (const [x, z] of flags) {
      const u = x - from.x,
        v = z - from.z
      const f = (u * dx + v * dz) / d
      if (f < -0.27 || f > 0.978) continue
      if ((u - dx * f) ** 2 + (v - dz * f) ** 2 < (3.8 - 2.129 * f) ** 2) {
        hidden.value.set(x, z)
        break
      }
    }
  }
}

// Fade the whole foreground spruce as the boom passes underneath it.
// Clipping only the tips leaves a sharp ring in the low branches when
// the player looks uphill or cuts across the back of the fen.
function trailSpruce(m: Models) {
  const mat = m.canopy(m.painted)
  const apply = mat.onBeforeCompile.bind(mat)
  mat.customProgramCacheKey = () => 'trail-spruce'
  mat.onBeforeCompile = (s, renderer) => {
    apply(s, renderer)
    s.vertexShader =
      'varying float standCoverage; uniform vec3 eyeTarget;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec2 origin=instanceMatrix[3].xz;
      vec2 sight=(transpose(mat3(viewMatrix))*eyeTarget).xz;
      vec2 delta=origin-cameraPosition.xz;
      float t=clamp(dot(delta,sight)/max(.001,dot(sight,sight)),0.,1.);
      float lateral=length(delta-t*sight);
      float radius=mix(4.08,1.337,t)+1.116*length(instanceMatrix[0].xz);
      vec2 target=cameraPosition.xz+sight;
      float trail=smoothstep(0.,3.6,max(abs(target.x)-22.,-target.y-13.));
      float foreground=trail*(1.-smoothstep(.632,.929,t));
      standCoverage=mix(1.,smoothstep(radius-.662,radius+.447,lateral),foreground);
      `,
      )
    s.fragmentShader =
      'varying float standCoverage;\n' +
      s.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `
      #include <clipping_planes_fragment>
      if(standCoverage<.019)discard;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      diffuseColor.a*=standCoverage;
      #include <opaque_fragment>
      `,
        )
  }
  return mat
}

// Keep shadow-casting boughs near the camera and lighter silhouettes on the slopes.
export function woodland(scene: T.Scene, m: Models, atlas: ReturnType<typeof spruceAtlas>) {
  const r = random(321)
  type Stand = {
    id?: string
    x: number
    z: number
    matrix: T.Matrix4
    tint: T.Color
    bounds: T.Sphere
  }
  const trees: Stand[] = []
  const dummy = new T.Object3D()
  const full = m.geometry('BlueSpruce')
  const middle = m.geometry('BlueSpruceMid')
  full.computeBoundingSphere()
  middle.computeBoundingSphere()
  const bounds = full.boundingSphere!.clone().union(middle.boundingSphere!)
  const add = (x: number, z: number, scale: number, yaw: number, id?: string) => {
    const y = alpine(x, z)
    const exterior = Math.max(Math.abs(x), Math.abs(z + 36)) > 72
    dummy.position.set(x, y - (exterior ? 0.754 : 0.142), z)
    // A notch between the trees leaves the hillside above the sled road open.
    const opening =
      z < -12 ? T.MathUtils.smoothstep(Math.abs(x - 0.9 - (z - 23.2) * 0.315), 1.6, 8.3) : 1
    const height = Math.min(scale * (0.919 + r() * 0.32), 1.01 + opening)
    dummy.scale.set(scale, height, scale)
    dummy.rotation.y = yaw
    dummy.updateMatrix()
    if (!id && exterior && y > 30.5) return
    trees.push({
      id,
      x,
      z,
      matrix: dummy.matrix.clone(),
      tint: new T.Color().setScalar(0.819 + r() * 0.393),
      bounds: bounds.clone().applyMatrix4(dummy.matrix),
    })
  }
  const canopy = trailSpruce(m)
  // A cone-bearing tree can be stripped of sticks without losing the
  // branches the team needs for shoulder-stack pickups.
  const trunks = new Set(patches.map((p) => p.trunk))
  const cuttable = [...forest.filter((f) => !trunks.has(f)), ...birchTrees]
  const signFirs = new Map<string, T.Matrix4>()
  const felled = new Set<string>()
  const stumps = new T.InstancedMesh(m.geometry('CutStump'), m.painted, cuttable.length)
  stumps.name = 'ForestStumps'
  stumps.castShadow = stumps.receiveShadow = true
  stumps.frustumCulled = false
  stumps.count = 0
  scene.add(stumps)
  let counts: World['patches'] | undefined
  let changed = true
  function updateTrees(s: World) {
    if (counts === s.patches) return
    counts = s.patches
    for (const f of cuttable) {
      const cut = counts[f.id] === 0
      if (felled.has(f.id) === cut) continue
      if (cut) felled.add(f.id)
      else felled.delete(f.id)
      changed = true // Refresh the instance lists even for a stationary camera.
    }
  }
  for (const f of forest) {
    const gate = f.x === gateSpruce.x && f.z === gateSpruce.z
    const post =
      (gate || f.z < -20) && flags.find(([x, z]) => (x - f.x) ** 2 + (z - f.z) ** 2 < 5.2 ** 2)
    if (!post) {
      add(f.x, f.z, f.size, f.angle, f.id)
      continue
    }
    // A low sapling under the fork sign keeps both arrows in view.
    const sapling = Math.hypot(post[0] - f.x, post[1] - f.z) < 3
    const size = gate ? 1.17 : f.size
    dummy.position.set(f.x, elevation(f.x, f.z) - 0.082, f.z)
    if (sapling) dummy.scale.set(0.919, 0.437, 0.919)
    else dummy.scale.setScalar(size)
    dummy.rotation.y = f.angle
    dummy.updateMatrix()
    signFirs.set(f.id, dummy.matrix.clone())
  }
  const signs = new T.InstancedMesh(m.geometry('FlagFir'), treeMaterial(canopy), signFirs.size)
  signs.name = 'FlagFir'
  signs.frustumCulled = false
  signs.castShadow = signs.receiveShadow = true
  scene.add(signs)
  for (let i = 0; i < 4050; i++) {
    const x = 352 * r() - 176,
      z = 336 * r() - 201
    if (
      x > limits.left - 1.2 &&
      x < limits.right + 1.2 &&
      z > limits.north - 1.2 &&
      z < limits.south + 1.2
    )
      continue
    add(x, z, 0.478 + r() * 1.04, r() * Math.PI * 2)
  }
  const near = new T.InstancedMesh(full, treeMaterial(canopy, undefined, spruceNear), trees.length)
  const mid = new T.InstancedMesh(
    middle,
    treeMaterial(m.painted, spruceNear, spruceFar),
    trees.length,
  )
  const far = new T.InstancedMesh(atlas.geometry, atlas.material, trees.length)
  near.receiveShadow = true
  // The same crown as the middle model gives a stable silhouette for
  // the sun without submitting close-up needles behind the camera.
  const shade = new T.InstancedMesh(mid.geometry, m.painted, trees.length)
  shade.layers.set(sunLayer)
  shade.name = 'SpruceShadows'
  shade.castShadow = true
  shade.frustumCulled = false
  shade.customDepthMaterial = treeDepth(m.sceneryEye, [14, spruceNear[1]])
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shade.count = 1
  shade.setMatrixAt(0, trees[0].matrix)
  far.renderOrder = 5 // Test the cards against opaque terrain before drawing the sky.
  // Prepare the actual tinted programs, with one tree per distance band.
  // A fresh InstancedMesh otherwise draws its full capacity at the origin.
  for (const [i, batch] of [near, mid, far].entries()) {
    batch.frustumCulled = false
    batch.count = 1
    batch.setMatrixAt(0, trees[i].matrix)
    batch.setColorAt(0, trees[i].tint)
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.instanceColor!.setUsage(T.DynamicDrawUsage)
  }
  near.name = 'SpruceNear'
  mid.name = 'SpruceMid'
  far.name = 'SpruceImpostors'
  scene.add(near, mid, far, shade)
  const last = new T.Vector3(Infinity, 0, 0),
    orientation = new T.Quaternion()
  const direction = new T.Vector3()
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    sphere = new T.Sphere()
  let width = 0,
    height = 0
  // Include both representations throughout the transition and allow for
  // camera travel between list rebuilds. Never demote a tree to fit a batch.
  const turn = 0.06
  const nearEnd = (furthest(spruceNear) + travel) ** 2
  const midStart = (nearest(spruceNear) - travel) ** 2
  const midEnd = (furthest(spruceFar) + travel) ** 2
  return (camera: T.Camera, s: World) => {
    updateTrees(s)
    const from = camera.position
    const lens = camera.projectionMatrix.elements
    if (
      !changed &&
      from.distanceToSquared(last) < travel ** 2 &&
      camera.quaternion.angleTo(orientation) < turn &&
      width === lens[0] &&
      height === lens[5]
    )
      return
    camera.getWorldDirection(direction)
    last.copy(from)
    orientation.copy(camera.quaternion)
    width = lens[0]
    height = lens[5]
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    direction.y = 0
    direction.normalize()
    const { x, z } = from
    m.thinScenery(x, z, direction.x, direction.z)
    if (changed) {
      // Keep every uncut card resident. A turn or a weather change never
      // depends on the CPU refilling a distant ring in time.
      far.count = signs.count = 0
      for (const f of trees) {
        if (f.id && felled.has(f.id)) continue
        far.setMatrixAt(far.count, f.matrix)
        far.setColorAt(far.count++, f.tint)
      }
      far.instanceMatrix.needsUpdate = far.instanceColor!.needsUpdate = true
      for (const [id, matrix] of signFirs) {
        if (!felled.has(id)) signs.setMatrixAt(signs.count++, matrix)
      }
      signs.instanceMatrix.needsUpdate = true
      changed = false
    }
    near.count = mid.count = shade.count = 0
    stumps.count = 0
    if (felled.size) {
      for (const f of cuttable) {
        if (!felled.has(f.id) || (f.x - x) ** 2 + (f.z - z) ** 2 > 54 ** 2) continue
        dummy.position.set(f.x, elevation(f.x, f.z), f.z)
        dummy.rotation.y = 0
        dummy.scale.setScalar((f.radius ?? 0.5) * 1.6)
        dummy.updateMatrix()
        stumps.setMatrixAt(stumps.count++, dummy.matrix)
      }
      stumps.instanceMatrix.needsUpdate = true
    }
    for (const f of trees) {
      if (f.id && felled.has(f.id)) continue
      const dx = f.x - x,
        dz = f.z - z,
        d = dx * dx + dz * dz
      if (d > midEnd) continue
      // Trees behind us can still throw shadows into view.
      if (d < nearEnd) shade.setMatrixAt(shade.count++, f.matrix)
      // Allow for both motion and rotation up to the next list update.
      sphere.copy(f.bounds)
      sphere.radius += travel + turn * from.distanceTo(sphere.center)
      if (!frustum.intersectsSphere(sphere)) continue
      if (d < nearEnd) {
        near.setMatrixAt(near.count, f.matrix)
        near.setColorAt(near.count++, f.tint)
      }
      if (d > midStart) {
        mid.setMatrixAt(mid.count, f.matrix)
        mid.setColorAt(mid.count++, f.tint)
      }
    }
    for (const b of [near, mid, shade]) {
      if (!b.count) continue
      b.instanceMatrix.addUpdateRange(0, b.count * 16)
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) {
        b.instanceColor.addUpdateRange(0, b.count * 3)
        b.instanceColor.needsUpdate = true
      }
    }
  }
}

export function landscape(scene: T.Scene, m: Models, atlas: ReturnType<typeof spruceAtlas>) {
  const r = random(442)
  const put = m.place.bind(m)
  // Boulders mark the end of the traversable snow below the outer pines.
  // Seed these separately to keep the trees and route dressing stable.
  const rim = random(1941)
  const outerBank = trailSpruce(m)
  for (let i = 0; i < 184; i++) {
    const north = i >= 118
    const edge = 1.76 + rim() * 2.26
    const x = north ? limits.left + 2.136 * (i - 118) : (i % 2 ? 1 : -1) * (limits.right + edge)
    const z = north ? limits.north - edge : limits.north + Math.floor(i / 2) * 2.18 + rim() * 1.46
    const scale = 0.598 + rim() * 1.194
    put(
      'Snowstone',
      x,
      alpine(x, z) - 0.407,
      z,
      [1.032 * scale, 0.38 + 0.674 * scale, scale],
      6 * rim(),
      0xffffff,
      true,
      outerBank,
    )
    if (i % 3 === 0) {
      const u = x + (north ? 1.48 : -Math.sign(x) * 0.52),
        v = z + (north ? 0.51 : 1.35)
      put(
        'FrostBank',
        u,
        alpine(u, v) - 0.19,
        v,
        1.12 + rim() * 0.48,
        6 * rim(),
        0xffffff,
        true,
        outerBank,
      )
    }
  }
  for (const b of fences) {
    const n = Math.ceil(Math.max(b.w, b.d) / 1.031),
      h = b.w > b.d
    const a = h ? 0 : Math.PI / 2
    let ox = 0,
      oz = 0,
      oy = 0
    for (let i = 0; i <= n; i++) {
      const t = (2 * i) / n - 1
      const x = b.x + (h ? t * b.w : 0),
        z = b.z + (h ? 0 : t * b.d),
        y = elevation(x, z)
      put('Post', x, y - 0.035, z, 1, a + 0.13 * r())
      if (i)
        put(
          'Rail',
          (ox + x) / 2,
          (oy + y) / 2,
          (oz + z) / 2,
          [Math.hypot(x - ox, z - oz) / 2.049, 1, 1],
          a,
        )
      ox = x
      oz = z
      oy = y
    }
  }
  for (let j = 0; j < 272; j++) {
    const limit = j < 105
    const x = limit ? r() * 46 - 23 : (j % 2 === 0 ? -1 : 1) * (22.4 + 1.464 * r())
    const z = limit ? 26.5 + r() * 1.62 : r() * 19.6 + 6.1
    const d = 0.397 + r() * 1.283
    put(
      'Snowstone',
      x,
      elevation(x, z) - 0.296,
      z,
      [d, 0.48 + r() * 0.79, d * 0.89],
      r() * 6,
      0xf3f7ff,
      false,
    )
  }
  // The last drift on the south approach. Low grass and frozen sprigs
  // frame the yard without closing the passage between starter piles.
  for (const [x, z, side] of [
    [-3.076, 16.67, -1],
    [8.184, 16.54, 1],
  ]) {
    put('HollySprig', x + 0.223 * side, -0.025, z + 0.116, side < 0 ? 1.13 : 0.72, side * 0.43)
    put(
      'Snowstone',
      x + 0.36 * side,
      side > 0 ? -0.23 : -0.166,
      z + 0.403,
      [0.962, 0.837, 0.906],
      0.21 * side,
    )
    if (side < 0) put('Snowstone', x - 0.15 * side, -0.122, z + 0.54, [0.55, 0.528, 0.466], 0.51)
    put('Straw', x - 0.392 * side, -0.024, z + 0.035, 1.15, side * 2.1)
    put('Straw', x - 0.73 * side, -0.02, z + 0.558, 0.83, side * 0.31)
    put('Pebble', x - 0.796 * side, -0.035, z + 0.336, 0.465, 0)
  }
  // Sparse foliage tidies up the feet of rocks and posts, leaving the
  // workshop apron and lane open for passing sleds.
  for (const [x, z] of [
    [-17.621, -3.84],
    [-16.682, -3.14],
    [-19.789, 7.69],
    [-21.49, 3.7],
    [21.2, 7.761],
    [-10.427, 9.733],
    [11.354, 10.344],
    [-7.57, 17.232],
    [8.633, 17.482],
    [-14.92, 16.45],
    [15.68, 18.643],
    [-21.749, 17.239],
    [22.514, 16.488],
    ...flags,
    ...forest.filter((_, i) => i % 6 === 0).map((v) => [v.x, v.z]),
  ]) {
    for (let j = 0; j < 4; j++) {
      const dx = x + (r() - 0.5) * 1.661,
        dz = z + (r() - 0.5) * 1.72,
        d = 0.139 + r() * 0.512
      put(
        z > -12 ? 'Snowstone' : 'Pebble',
        dx,
        elevation(dx, dz) - 0.117,
        dz,
        [d, d * 0.95, d * 0.89],
        r() * 6,
      )
      const tx = x + (r() - 0.5) * 2.4,
        tz = z + (r() - 0.5) * 2.2
      put('Straw', tx, elevation(tx, tz), tz, 0.67 + 0.545 * r(), r() * 4.9)
    }
    if (z > -15) {
      put('HollySprig', x, elevation(x, z) - 0.03, z, 1.06, 1)
    }
  }
  for (let i = 0; i < 720; i++) {
    const x = r() * 137 - 68.5,
      z = r() * 102 - 98
    if ((Math.abs(x) < 25 && z > -16) || trailDistance(x, z) < 3.7) continue
    const size = 0.17 + 0.479 * r()
    put(
      'Pebble',
      x,
      elevation(x, z) - 0.117,
      z,
      [size, size * 0.97, size],
      r() * 6,
      0xffffff,
      false,
    )
  }
  const flagsUpdate = guideposts(scene, m)
  const woods = woodland(scene, m, atlas)
  return (camera: T.Camera, me: Elf, now: number, world: World) => {
    flagsUpdate(camera, me, now)
    woods(camera, world)
  }
}

export function pickups(s: T.Scene, m: Models) {
  const pile = new T.Group()
  pile.position.set(wood.x, 0, wood.z)
  pile.rotation.y = 0.546
  s.add(pile)
  m.make('WoodCradle', pile)
  // In every crew size each upper billet rests on two lower neighbours.
  // Pull them off from the top without repositioning the surviving pile.
  const logs = [
    [-1, 0],
    [0, 0],
    [1, 0],
    [-0.5, 1],
    [0.5, 1],
    [0, 2],
    [-2, 0],
    [-1.5, 1],
    [-1, 2],
    [-0.5, 3],
    [2, 0],
    [1.5, 1],
    [1, 2],
    [0.5, 3],
    [0, 4],
  ].map(([col, row], i) =>
    m.make('SnowLog', pile, 0.401 * col, 0.275 + row * 0.352, 0.043 * Math.sin(i * 4.32), 1.023),
  )
  const fields = patches
    .filter((p) => p.item === 'berry' && !p.starter)
    .map((p) => {
      const h = elevation(p.x, p.z)
      m.place('Twigs', p.x, h, p.z, 1.014)
      return { id: p.id, berries: m.make('Fruit', s, p.x, h, p.z, 1.014) }
    })
  m.place('Twigs', berry.x, 0, berry.z, 1.087)
  const clusters = [0, 2, 4, 1, 3, 5].map((i) =>
    m.make('Berries' + i, s, berry.x, 0, berry.z, 1.087),
  )
  return (world: World) => {
    const count = world.phase === 'waiting' ? 10 : world.patches.wood
    const n = world.phase === 'waiting' ? 5 : world.patches.berry
    logs.forEach((o, i) => {
      o.visible = i < count
    })
    clusters.forEach((o, i) => {
      o.visible = i < n
    })
    for (const f of fields) f.berries.visible = world.phase === 'waiting' || world.patches[f.id] > 0
  }
}
export function yule(scene: T.Scene, m: Models) {
  const root = new T.Group()
  root.position.set(tree.x, 0, tree.z)
  root.scale.setScalar(0.865)
  scene.add(root)
  m.make('Yule', root, 0, 0, 0, 1, m.canopy(m.painted, 'bough'))
  const cord = m.canopy(new T.MeshLambertMaterial({ color: 0x573e25 }), 'fir')
  const gold = m.canopy(new T.MeshBasicMaterial({ color: 0xffe490 }), 'fir')
  const bulbs: T.Vector3[] = []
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
    root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 94, 0.021, 4, false), cord))
  }
  const brass = m.canopy(new T.MeshLambertMaterial({ color: 0xe79933, emissive: 0x904017 }), 'fir')
  const dormant = new T.InstancedMesh(new T.SphereGeometry(0.069, 6, 5), brass, bulbs.length)
  const beads = new T.InstancedMesh(new T.SphereGeometry(0.084, 7, 6), gold, bulbs.length)
  const lights = new T.BufferGeometry().setFromPoints(bulbs)
  const glints = new T.Points(
    lights,
    m.canopy(
      new T.PointsMaterial({
        map: radial(['#fff', '#ffffff87', '#ffffff1b', '#ffffff00']),
        color: 0xff8518,
        size: 0.83,
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
      'fir',
    ),
  )
  bulbs.forEach((v, i) => {
    const tr = new T.Matrix4().makeTranslation(v)
    beads.setMatrixAt(i, tr)
    dormant.setMatrixAt(i, tr)
  })
  root.add(dormant, beads, glints)
  const star = new T.Group()
  star.position.y = 8.84
  const outline: T.Vector3[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.352 : 0.855,
      t = (i * Math.PI) / 5
    outline.push(new T.Vector3(r * Math.sin(t), r * Math.cos(t), 0))
  }
  const edge = new T.MeshBasicMaterial({ color: 0xffc354 })
  const geom = new T.BufferGeometry(),
    v: number[] = [],
    colors: number[] = []
  for (let i = 0; i < 10; i++) {
    const a = outline[i],
      b = outline[(i + 1) % 10]
    const rod = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, a.distanceTo(b) + 0.044, 8), edge)
    rod.position.copy(a).lerp(b, 0.5)
    rod.rotation.z = -Math.atan2(a.x - b.x, a.y - b.y)
    star.add(rod)
    v.push(0, 0, 0.26, a.x, a.y, 0, b.x, b.y, 0)
    const tint = new T.Color(i % 2 === 0 ? 0xffae24 : 0xffe661)
    colors.push(1, 0.932, 0.476, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const core = new T.Mesh(
    geom,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }),
  )
  const light = glow(star, 0, 0, -0.26, 6.23, 0xff9b18, 0.71)
  star.add(core)
  root.add(star)
  const look = new T.Vector3()
  return (camera: T.Camera, win: boolean, ratio: number, now: number, assault: boolean) => {
    camera.getWorldDirection(look)
    star.rotation.y = Math.atan2(-look.x, -look.z)
    star.rotation.z = win ? 0.054 * Math.sin(now * 0.0026) : 0
    star.scale.setScalar(1 + Number(win) * 0.241)
    core.visible = light.visible = win || assault
    core.material.color.setHex(assault ? 0xff4732 : 0xffffff)
    edge.color.setHex(assault ? 0xff371f : win ? 0xffbd37 : 0xffcc6b)
    light.material.color.setHex(assault ? 0xfb321e : 0xffa717)
    light.material.opacity = 0.78 + 0.23 * Math.sin(now * 0.0041)
    gold.color.setHex(assault ? 0xfa3817 : win ? 0xfff3bd : 0xffe78a)
    glints.material.opacity = win ? 1.41 : 1.05
    glints.material.color.setHex(assault ? 0xff3818 : 0xff8518)
    beads.count = Math.round(bulbs.length * (assault || win ? 1 : 0.158 + 0.842 * ratio))
    lights.setDrawRange(0, beads.count)
  }
}
