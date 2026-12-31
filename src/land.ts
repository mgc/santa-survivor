import { forestModels, forestStage, stemLayout, warmCuts } from './timber-view.ts'
import { dist, type Vec } from './game/geometry.ts'
import { cabinOffset } from './game/outpost.ts'
import { guideposts } from './guideposts.ts'
import { batchStock } from './stock.ts'
import { fixedInstances } from './scenery-view.ts'
import { windPadding } from './tree-wind.ts'
import { woodMaterial } from './tree-surface.ts'
import * as T from 'three'
import { Models, random, sunLayer } from './models.ts'
import { alpine, frameRadius } from './alpine.ts'
import type { spruceAtlas } from './spruce-atlas.ts'
import {
  sceneryTravel as travel,
  solidFirst,
  spruceRanges,
  spruceReach,
  spruceFar,
  cardReachSquared,
  spruceNear,
  branchDepth,
  treeMaterial,
} from './scenery-lod.ts'
import {
  flags,
  fences,
  forest,
  birchTrees,
  stands,
  smallTrees,
  distantTreeSeed,
  spruceHeight,
  patches,
  wood,
  berry,
  limits,
} from './game/yard.ts'
import { elevation, groundElevation, mapCenter, trailDistance, valley } from './game/terrain.ts'
import { iceEdge } from './game/ice.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'

// Fade the whole foreground spruce as the boom passes underneath it.
// Clipping only the tips leaves a sharp ring in the low branches when
// the player looks uphill or cuts across the back of the fen.
export function trailSpruce(m: Models) {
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
      // Keep the courtyard at its fixed world bounds, including its southern exit.
      float trail=smoothstep(0.,3.6,max(abs(target.x)-22.,abs(target.y-7.)-20.));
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
  const r = random(distantTreeSeed)
  type Stand = {
    id?: string
    x: number
    z: number
    matrix: T.Matrix4
    tint: T.Color
    bounds: T.Sphere
    halfWidth: number
    distance2: number
    nearEnd: number
    midStart: number
    midEnd: number
  }
  const trees: Stand[] = []
  const onscreen: Stand[] = []
  const closeFirst = (a: Stand, b: Stand) => a.distance2 - b.distance2
  const dummy = new T.Object3D()
  const full = solidFirst(m.geometry('BlueSpruce'))
  const bounds = full.boundingSphere!
  // The tallest spruces have a much wider bounding sphere than their
  // crown. Measure its horizontal extent once, including sway at the tips.
  const positions = full.attributes.position
  let radius = 0
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) - bounds.center.x
    const z = positions.getZ(i) - bounds.center.z
    radius = Math.max(radius, x * x + z * z)
  }
  radius = Math.sqrt(radius) + windPadding
  const add = (x: number, z: number, scale: number, yaw: number, id?: string) => {
    const y = alpine(x, z)
    const exterior = frameRadius(x, z) > 72
    dummy.position.set(x, y - (exterior ? 0.754 : 0.142), z)
    const plant = id ? stands.get(id) : undefined
    const height = plant?.height ?? spruceHeight(x, z, scale, r())
    dummy.scale.set(scale, height, scale)
    dummy.rotation.y = yaw
    dummy.updateMatrix()
    if (!id && exterior && y > 30.5) return
    const tint = plant?.tint ?? 0.819 + r() * 0.393
    if (!id) {
      // Keep the decorative treeline off scree faces. Sample a patch
      // the size of the roots so a sharp lip cannot expose the trunk.
      const dx = alpine(x + 0.46, z) - alpine(x - 0.46, z)
      const dz = alpine(x, z + 0.46) - alpine(x, z - 0.46)
      if (dx * dx + dz * dz > 1.08 ** 2) return
    }
    trees.push({
      id,
      x,
      z,
      matrix: dummy.matrix.clone(),
      distance2: 0,
      halfWidth: radius * scale,
      tint: new T.Color().setScalar(tint),
      bounds: bounds.clone().applyMatrix4(dummy.matrix),
      ...spruceRanges(x, z),
    })
  }
  const canopy = trailSpruce(m)
  const saplings = solidFirst(m.geometry('FlagFir'))
  const saplingBounds = saplings.boundingSphere!
  const signFirs: { id: string; matrix: T.Matrix4; bounds: T.Sphere }[] = []
  const felled = new Set<string>()
  const stumps = new T.InstancedMesh(
    m.geometry('CutStump'),
    woodMaterial(m),
    smallTrees.size + birchTrees.length,
  )
  stumps.name = 'ForestStumps'
  stumps.castShadow = stumps.receiveShadow = true
  stumps.frustumCulled = false
  stumps.count = 0
  scene.add(stumps)
  type MakeTree = ReturnType<typeof forestModels>
  let makeTree: MakeTree | undefined
  const moving = new Map<string, ReturnType<MakeTree>>()
  let counts: World['patches'] | undefined
  let changed = true
  function stump(id: string, cut: boolean) {
    if (felled.has(id) === cut) return
    if (cut) felled.add(id)
    else felled.delete(id)
    changed = true
  }
  function updateTrees(s: World, eye: Vec, now: number) {
    if (counts !== s.patches) {
      counts = s.patches
      for (const id of smallTrees.keys()) {
        if (!s.timber[id]) stump(id, counts[id] === 0)
      }
    }
    // Swap an instance only at axe contact, even if the camera and the
    // count are unchanged (the second stroke does not consume a stick).
    for (const [id, view] of moving) {
      if (s.timber[id] && s.patches[id] && forestStage(s, id, eye, now)) continue
      view.remove()
      moving.delete(id)
      changed = true
    }
    for (const id in s.timber) {
      const p = smallTrees.get(id)
      if (!p) continue
      const tree = s.timber[id]
      const stage = forestStage(s, id, eye, now)
      stump(id, stage === 'split')
      if (!stage || !s.patches[id]) continue
      const range = dist(eye, p)
      if (range > (tree.fall?.settled ? 68 : 152)) {
        const current = moving.get(id)
        if (current) current.group.visible = false
        continue
      }
      let view = moving.get(id)
      if (!view) {
        makeTree ??= forestModels(m, stock)
        view = makeTree(p)
        moving.set(id, view)
        scene.add(view.group)
        changed = true
      }
      view.group.visible = true
      view.update(tree, s.patches[id], now, range)
    }
  }
  for (const f of forest) {
    const plant = stands.get(f.id)!
    if (plant.model === 'BlueSpruce') {
      add(f.x, f.z, f.size, f.angle, f.id)
      continue
    }
    dummy.position.set(f.x, elevation(f.x, f.z) - 0.082, f.z)
    dummy.scale.set(plant.width, plant.height, plant.width)
    dummy.rotation.y = f.angle
    dummy.updateMatrix()
    signFirs.push({
      id: f.id,
      matrix: dummy.matrix.clone(),
      bounds: saplingBounds.clone().applyMatrix4(dummy.matrix),
    })
  }
  const sprigs = treeMaterial(canopy, undefined, undefined, m)
  const signs = new T.InstancedMesh(saplings, sprigs, signFirs.length)
  const signShade = new T.InstancedMesh(m.geometry('FlagFirShadow'), sprigs, signFirs.length)
  signs.name = 'FlagFir'
  signs.frustumCulled = signShade.frustumCulled = false
  signs.receiveShadow = signShade.castShadow = true
  signShade.layers.set(sunLayer)
  signShade.customDepthMaterial = branchDepth(m)
  scene.add(signs, signShade)
  // A camera-facing card can leave a pinecone bough hanging in midair
  // when viewed from one side. Keep real trunks near unpicked cones even
  // on Low, using the saplings' material and a reduced BlueSpruce crown.
  const supports = new Set(
    patches.flatMap((p) => (p.item === 'cone' && p.trunk ? [p.trunk.id] : [])),
  )
  const anchors = new T.InstancedMesh(full, sprigs, supports.size)
  anchors.name = 'ConeSpruce'
  anchors.visible = anchors.frustumCulled = false
  anchors.receiveShadow = true
  anchors.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(anchors)
  const trunks = fixedInstances(anchors)
  for (let i = 0; i < 4050; i++) {
    const x = mapCenter.x + 352 * r() - 176,
      z = mapCenter.z + 336 * r() - 165
    if (
      x > limits.left - 1.2 &&
      x < limits.right + 1.2 &&
      z > limits.north - 1.2 &&
      z < limits.south + 1.2
    )
      continue
    if (valley.river.bank(x, z) < 1.8) continue
    // Keep the overhanging crowns clear of trails that skirt a map edge.
    if (frameRadius(x, z) < 78 && trailDistance(x, z) < 4.7) continue
    add(x, z, 0.478 + r() * 1.04, r() * Math.PI * 2)
  }
  const near = new T.InstancedMesh(
    full,
    treeMaterial(canopy, undefined, spruceNear, m),
    trees.length,
  )
  const mid = new T.InstancedMesh(
    full,
    treeMaterial(m.painted, spruceNear, spruceFar, m),
    trees.length,
  )
  const far = new T.InstancedMesh(atlas.geometry, atlas.material, trees.length)
  near.receiveShadow = true
  // The sun sees a tapered wedge inside each tuft. This smaller shadow
  // mesh can follow the same boughs without tracing every needle.
  const shade = new T.InstancedMesh(m.geometry('BlueSpruceShadow'), m.painted, trees.length)
  shade.layers.set(sunLayer)
  shade.name = 'SpruceShadows'
  shade.castShadow = true
  shade.frustumCulled = false
  shade.customDepthMaterial = branchDepth(m, [14, spruceNear[1]])
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shade.count = 1
  shade.setMatrixAt(0, trees[0].matrix)
  // Nearby branches can cover a wall. More distant trees are often
  // behind it. Let the workshop, deck and cliffs occlude those needles.
  mid.renderOrder = 2.5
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
  const stock = { near, signs, far, card: atlas.close() }
  warmCuts(m, stock)
  if (m.sunlight) {
    // LOD and camera cutaways only affect the eye. Every standing tree
    // contributes at full strength, including the treeline over the fence.
    for (const t of trees) {
      if (!t.id && frameRadius(t.x, t.z) > 82) continue
      m.sunlight.add(shade.geometry, t.matrix, t.id)
    }
    for (const t of signFirs) m.sunlight.add(signShade.geometry, t.matrix, t.id)
    shade.castShadow = signShade.castShadow = false
  }
  const cards = fixedInstances(far)
  const closeTrees = fixedInstances(near)
  const midTrees = fixedInstances(mid)
  const shadeTrees = fixedInstances(shade)
  const closeFirs = fixedInstances(signs)
  const shadeFirs = fixedInstances(signShade)
  const last = new T.Vector3(Infinity, 0, 0),
    orientation = new T.Quaternion()
  const previousSun = new T.Vector3(Infinity, 0, 0)
  let reach = 0,
    width = 0,
    height = 0
  // Include both representations throughout the transition and allow for
  // camera travel between list rebuilds. Never demote a tree to fit a batch.
  const turn = 0.03
  const update = (camera: T.Camera, s: World, now = s.now) => {
    updateTrees(s, camera.position, now)
    const from = camera.position
    const lens = camera.projectionMatrix.elements
    const range = spruceReach(scene.fog instanceof T.FogExp2 ? scene.fog.density : 0)
    if (
      !changed &&
      range === reach &&
      from.distanceToSquared(last) < travel ** 2 &&
      m.sun.target.position.distanceToSquared(previousSun) < travel ** 2 &&
      camera.quaternion.angleTo(orientation) < turn &&
      width === lens[0] &&
      height === lens[5]
    )
      return
    previousSun.copy(m.sun.target.position)
    reach = range
    last.copy(from)
    orientation.copy(camera.quaternion)
    width = lens[0]
    height = lens[5]
    const { x, z } = from
    const view = m.thinScenery(camera, turn)
    if (changed || m.low) {
      // High keeps the complete distant ring resident. Low uses these
      // same cards up close and only submits trees in the shorter view.
      for (const f of trees) {
        if (f.id && (felled.has(f.id) || moving.has(f.id))) continue
        if (m.low) {
          const support = f.id && supports.has(f.id) && dist(from, f) < 44
          if (!support && (f.x - x) ** 2 + (f.z - z) ** 2 > cardReachSquared) continue
          if (!view.sees(f.bounds)) continue
          if (support) {
            trunks.add(f.matrix)
            continue
          }
        }
        cards.add(f.matrix, f.tint)
      }
      trunks.finish()
      cards.finish()
      changed = false
    }
    for (const f of signFirs) {
      if (felled.has(f.id) || moving.has(f.id)) continue
      if (view.sees(f.bounds)) closeFirs.add(f.matrix)
      if (!m.sunlight && !m.low && view.casts(f.bounds)) shadeFirs.add(f.matrix)
    }
    closeFirs.finish()
    shadeFirs.finish()
    stumps.count = 0
    if (felled.size) {
      for (const id of felled) {
        const f = smallTrees.get(id)!
        if ((f.x - x) ** 2 + (f.z - z) ** 2 > 54 ** 2) continue
        const { angle } = stands.get(id)!
        const { axes, spread, radius } = stemLayout(id)
        const r = radius / 0.568
        dummy.scale.set(r, 1.13, r)
        dummy.rotation.y = angle
        for (const stem of axes) {
          const offset = stem * spread
          dummy.position.set(
            f.x + offset * Math.cos(angle),
            elevation(f.x, f.z),
            f.z - offset * Math.sin(angle),
          )
          dummy.updateMatrix()
          stumps.setMatrixAt(stumps.count++, dummy.matrix)
        }
      }
      stumps.instanceMatrix.needsUpdate = true
    }
    stumps.visible = stumps.count > 0
    if (m.low) return
    onscreen.length = 0
    for (const f of trees) {
      if (f.id && (felled.has(f.id) || moving.has(f.id))) continue
      const dx = f.x - x,
        dz = f.z - z,
        d = dx * dx + dz * dz
      if (d > f.midEnd || d > reach * reach) continue
      // Trees behind us can still throw shadows into view.
      if (!m.sunlight && d < f.nearEnd && view.casts(f.bounds)) shadeTrees.add(f.matrix)
      if (!view.sees(f.bounds, f.halfWidth)) continue
      f.distance2 = d
      onscreen.push(f)
    }
    // Build front to back only when a list changes. Near branches can
    // depth-reject much of the snow and needles on the next row of trees.
    for (const f of onscreen.sort(closeFirst)) {
      if (f.distance2 < f.nearEnd) closeTrees.add(f.matrix, f.tint)
      if (f.distance2 > f.midStart) midTrees.add(f.matrix, f.tint)
    }
    closeTrees.finish()
    midTrees.finish()
    shadeTrees.finish()
  }
  update.setLow = (low: boolean) => {
    far.material = low ? atlas.close() : atlas.material
    near.visible = mid.visible = shade.visible = !low
    // Refill the correct lists on a stationary camera too.
    changed = true
  }
  return update
}

export function landscape(scene: T.Scene, m: Models, atlas: ReturnType<typeof spruceAtlas>) {
  const r = random(442)
  const put = m.place.bind(m)
  // Boulders mark the end of the traversable snow below the outer pines.
  // Seed these separately to keep the trees and route dressing stable.
  const rim = random(1941 ^ valley.seed)
  const outerBank = trailSpruce(m)
  const sides = 2 * Math.ceil((limits.south - limits.north) / 2.18)
  const count = sides + Math.ceil((limits.right - limits.left) / 2.136)
  for (let i = 0; i < count; i++) {
    const north = i >= sides
    const edge = 1.76 + rim() * 2.26
    const x = north
      ? limits.left + 2.136 * (i - sides)
      : i % 2
        ? limits.right + edge
        : limits.left - edge
    const z = north ? limits.north - edge : limits.north + Math.floor(i / 2) * 2.18 + rim() * 1.46
    const scale = 0.598 + rim() * 1.194
    if (valley.river.bank(x, z) < 1.5 || trailDistance(x, z) < 4.5) continue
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
      const u = x + (north ? 1.48 : -Math.sign(x - mapCenter.x) * 0.52),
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
  // Break up the southern boundary with outcrops where the track
  // curves away. The outflow stays open past the last stretch of ice.
  for (let x = limits.left; x < limits.right; x += 1.38 + rim() * 1.74) {
    const z = limits.south + 2.2 + 1.86 * rim() + 0.65 * Math.sin(0.52 * x)
    if (valley.river.bank(x, z) < 1.5 || trailDistance(x, z) < 4.5) continue
    const size = 0.85 + rim() * 1.42
    const dx = alpine(x + 0.5, z) - alpine(x - 0.5, z)
    const dz = alpine(x, z + 0.5) - alpine(x, z - 0.5)
    const tilt = Math.min(0.62, Math.atan(Math.hypot(dx, dz)))
    put(
      tilt > 0.46 ? 'FrostBank' : 'Snowstone',
      x,
      alpine(x, z) - size * 0.29,
      z,
      [size, size * 0.92, size],
      Math.atan2(-dz, dx) + 0.48 * (rim() - 0.5),
      0xffffff,
      true,
      outerBank,
      tilt,
    )
  }
  if (valley.south) {
    const gate = valley.south
    for (const sign of [-1, 1]) {
      const x = gate.x + sign * (gate.halfSpan + 0.95)
      const z = gate.z - 0.62
      if (flags.some(([u, v]) => Math.hypot(x - u, z - v) < 1.25)) continue
      put('Snowstone', x, -0.21, z, [1.09, 0.84, 0.82], sign * 0.81)
      put('Rowan', x + sign * 0.42, -0.026, z - 0.47, 1.19, sign * 0.5)
      put('SnowFern', x - sign * 0.32, -0.04, z - 0.53, 0.94, sign * 0.26)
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
    const height = 0.48 + r() * 0.79
    const yaw = r() * 6
    if (limit && valley.south && Math.abs(x - valley.south.x) < valley.south.halfSpan + d) continue
    put('Snowstone', x, elevation(x, z) - 0.296, z, [d, height, d * 0.89], yaw, 0xf3f7ff, false)
  }
  // Frame the yard from below the crew's boots, including the pan
  // through the two outer starting positions.
  for (const [x, z, side] of [
    [-6.24, 19.9, -1],
    [10.4, 19.82, 1],
  ]) {
    if (iceEdge(x, z) < 0.87) continue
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
    [-17.621 + cabinOffset, -3.84],
    [-16.682 + cabinOffset, -3.14],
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
    [-9.78 + cabinOffset, -3.62],
    ...flags,
    ...forest.filter((_, i) => i % 6 === 0).map((v) => [v.x, v.z]),
  ]) {
    if (iceEdge(x, z) < 1.34) continue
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
  // Keep scattered stones on the bed, below any opening in the ice.
  for (let i = 0; i < 920; i++) {
    const x = mapCenter.x + r() * 137 - 68.5,
      z = limits.north + 2 + r() * (limits.south - limits.north - 4)
    if ((Math.abs(x) < 25 && z > -16 && z < 28) || trailDistance(x, z) < 3.7) continue
    // A submerged pebble would leave only its black contact spot on
    // the surface. Keep these on the banks of generated watercourses.
    if (
      iceEdge(x, z) < 0.57 ||
      valley.river.bank(x, z) < 0.64 ||
      (x - valley.pond.x) ** 2 + (z - valley.pond.z) ** 2 < (valley.pond.r + 0.64) ** 2
    )
      continue
    const size = 0.17 + 0.479 * r()
    put(
      'Pebble',
      x,
      groundElevation(x, z) - size * 0.16,
      z,
      [size, size * 0.97, size],
      r() * 6,
      0xffffff,
      false,
    )
  }
  const flagsUpdate = guideposts(scene, m)
  const woods = woodland(scene, m, atlas)
  const update = (camera: T.Camera, me: Elf, now: number, world: World) => {
    flagsUpdate(camera, me, now)
    woods(camera, world, now)
  }
  update.setLow = woods.setLow
  return update
}

export function pickups(s: T.Scene, m: Models) {
  const stock = new T.Group()
  const pile = new T.Group()
  pile.position.set(wood.x, 0, wood.z)
  pile.rotation.y = 0.546
  stock.add(pile)
  m.make('WoodCradle', s, wood.x, 0, wood.z).rotation.copy(pile.rotation)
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
      return { id: p.id, berries: m.make('Fruit', stock, p.x, h, p.z, 1.014) }
    })
  batchStock(s, stock, m.view)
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
