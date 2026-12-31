import * as T from 'three'
import {
  boleLength,
  boleRadius,
  cutHeight,
  logLength,
  oakRadius,
  redwoodDepth,
  ringsPerStick,
  timberPose,
  trunkSize,
} from './game/timber.ts'
import type { Timber } from './game/timber.ts'
import type { World } from './game/world.ts'
import { dist, type Vec } from './game/geometry.ts'
import { elevation } from './game/terrain.ts'
import { snowDepth } from './game/snowpack.ts'
import { smallTrees, stands, type Patch, type Stand } from './game/yard.ts'
import { Models, sunLayer } from './models.ts'
import {
  branchDepth,
  furthest,
  timberDetail,
  groveDepth,
  groveMaterial,
  needleBounds,
  treeMaterial,
} from './scenery-lod.ts'
import { woodMaterial } from './tree-surface.ts'
import { axeCut, splitTimber } from './tree-cut.ts'
import { grovePadding } from './tree-wind.ts'

// Retain the packed, painted vertices. Only the index list changes. Upper
// boughs and the simplified shadow come directly from the standing pine.
function section(source: T.BufferGeometry, low: number, high: number, maxSpan = Infinity) {
  const mesh = new T.BufferGeometry()
  for (const [key, data] of Object.entries(source.attributes)) mesh.setAttribute(key, data)
  const y = source.getAttribute('position')
  const index = source.index!
  const faces: number[] = []
  const within = (i: number) => y.getY(i) >= low && y.getY(i) <= high
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (!within(a) || !within(b) || !within(c)) continue
    if (Number.isFinite(maxSpan)) {
      const x = y.getY(a),
        v = y.getY(b),
        z = y.getY(c)
      if (Math.max(x, v, z) - Math.min(x, v, z) > maxSpan) continue
    }
    faces.push(a, b, c)
  }
  mesh.setIndex(faces)
  if (mesh.hasAttribute('_wind')) needleBounds(mesh)
  return mesh
}

// Keep the hand-painted snow and needle sprays. The Fen trees have a
// straighter, narrower crown over a much wider, cinnamon-coloured bole.
function redwoodModel(source: T.BufferGeometry, crown = false) {
  const g = new T.BufferGeometry()
  for (const [key, data] of Object.entries(source.attributes)) g.setAttribute(key, data)
  g.setIndex(source.index)
  if (crown) {
    const pos = source.getAttribute('position').clone()
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      // Let the roots flare out below the blade, leaving the handles clear.
      const width =
        y < 4
          ? 0.9 + 0.1 * T.MathUtils.smoothstep(y, 0, 1.8)
          : 0.74 + 0.26 * T.MathUtils.smoothstep(y, 5, 12)
      const height = y > 0 ? y * (0.38 + 0.62 * T.MathUtils.smoothstep(y, 0.65, 1.52)) : y
      pos.setXYZ(i, pos.getX(i) * width, height, pos.getZ(i) * width)
    }
    g.setAttribute('position', pos)
  }
  const paint = source.getAttribute('color')?.clone()
  if (paint) {
    for (let i = 0; i < paint.count; i++) {
      const r = paint.getX(i),
        green = paint.getY(i),
        b = paint.getZ(i)
      if (r > 1.25 * green && r > 1.25 * b && r < 0.44)
        paint.setXYZ(i, r * 1.44, green * 0.76, b * 0.75)
    }
    g.setAttribute('color', paint)
  }
  needleBounds(g)
  return g
}

// Keep one unbroken trunk all the way to the falling frame. After the first
// paired pull, colour only bark the blade has crossed. Project the saw plane
// onto the painted model's local coordinates, including its fluted roots.
function sawCut(uncut: T.Material, plane: T.Vector4) {
  const scored = uncut.clone()
  scored.customProgramCacheKey = () => uncut.customProgramCacheKey() + '-redwood'
  scored.onBeforeCompile = (shader, renderer) => {
    uncut.onBeforeCompile(shader, renderer)
    shader.uniforms.sawPlane = { value: plane }
    shader.fragmentShader =
      'uniform vec4 sawPlane;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `
      #include <alphatest_fragment>
      float lip = abs(brush.y * sawPlane.w - ${cutHeight.toFixed(3)});
      if (lip < .069 && dot(brush.xz, sawPlane.xy) >= sawPlane.z) {
        vec3 wood = mix(vec3(.036, .008, .004), vec3(.95, .46, .12), smoothstep(.028, .05, lip));
        diffuseColor.rgb = mix(wood, diffuseColor.rgb, smoothstep(.052, .069, lip));
      }
      `,
      )
  }
  return scored
}

export function timberModels(scene: T.Scene, m: Models) {
  const pine = treeMaterial(m.canopy(m.painted), undefined, undefined, m)
  const depth = branchDepth(m)
  const end = m.geometry('TimberCap')
  const butt = section(m.geometry('TimberBole'), -Infinity, 0.3)
  const cuts = new Map<number, ReturnType<typeof splitTimber>>()
  function models(redwood: boolean) {
    const model = (name: string, crown = false) =>
      redwood ? redwoodModel(m.geometry(name), crown) : m.geometry(name)
    const tree = model('MarkedPine', true)
    const caster = model('MarkedPineShadow', true)
    return {
      tree,
      caster,
      bole: model('TimberBole'),
      boughs: section(tree, 4.3, Infinity),
      shadow: section(caster, 4.3, Infinity),
      lengths: new Map<number, T.BufferGeometry>(),
    }
  }
  const oak = models(false),
    redwood = models(true)
  return (p: Patch, mesh: T.Mesh, far: T.Mesh, shade: T.Mesh, spent: T.Mesh) => {
    const angle = mesh.rotation.y
    const giant = p.tool === 'saw'
    const {
      tree: standing,
      caster: silhouette,
      bole,
      boughs,
      shadow,
      lengths,
    } = giant ? redwood : oak
    const size = trunkSize(p.id)
    const wide = size.radius / oakRadius,
      tall = size.length / boleLength
    if (giant) {
      mesh.geometry = far.geometry = standing
      mesh.name = 'FenRedwood'
      far.name = 'FenRedwoodMid'
      shade.geometry = silhouette
      mesh.scale.set(1.13 * wide, 1.13 * tall, 1.13 * wide)
      far.scale.copy(mesh.scale)
    }
    let cut = cuts.get(tall)
    if (!cut) {
      cut = splitTimber(standing, end, butt, mesh.scale.y)
      cuts.set(tall, cut)
    }
    spent.geometry = cut.stump
    spent.rotation.copy(mesh.rotation)
    spent.scale.copy(mesh.scale)
    const shaft = cut.shaft
    const plane = new T.Vector4()
    const uncut = mesh.material as T.Material
    const groove = giant ? sawCut(uncut, plane) : undefined
    // Keep the alternate material reachable for both warmup and disposal.
    if (groove) m.warmup.add(new T.Mesh(standing, groove))
    const ground = elevation(p.x, p.z)
    const blade = new T.Vector2()
    const notch = giant
      ? undefined
      : new T.Mesh(standing, axeCut(uncut, mesh.position, size.radius, blade))
    if (notch) {
      notch.name = 'TimberNotch'
      notch.position.copy(mesh.position)
      notch.rotation.copy(mesh.rotation)
      notch.scale.copy(mesh.scale)
      notch.receiveShadow = true
      notch.castShadow = !m.sunlight
      scene.add(notch)
    }
    const fibres = m.make('TimberBreak', scene, p.x, ground + cutHeight, p.z)
    fibres.scale.set(wide, 1, wide)
    const pivot = new T.Group()
    pivot.scale.set(wide, tall, wide)
    scene.add(pivot)
    const trunk = m.make('TimberBole', pivot)
    const bark = woodMaterial(m, m.painted, false, p)
    trunk.material = spent.material = giant
      ? sawCut(bark, plane)
      : axeCut(bark, mesh.position, size.radius, blade)
    const cap = m.make('TimberCap', pivot)
    const branches = new T.Group()
    branches.position.y = 5.9
    pivot.add(branches)
    const crown = new T.Mesh(boughs, pine)
    crown.name = 'FallingCrown'
    crown.position.y = -branches.position.y - cutHeight / tall
    crown.scale.setScalar(1.13)
    crown.receiveShadow = true
    branches.add(crown)
    const caster = new T.Mesh(shadow, pine)
    caster.customDepthMaterial = depth
    caster.layers.set(sunLayer)
    caster.castShadow = true
    crown.add(caster)
    return (tree: Timber | undefined, remaining: number, range: number, now: number) => {
      const fall = tree?.fall
      const split = !!fall && (fall.settled || now >= fall.at)
      // Cutting swaps the detailed mesh near the eye. The standing
      // silhouette stays cached until the hinge actually starts moving.
      caster.castShadow = !m.sunlight || split
      const cutting = !split && !!tree && now >= tree.at && range < furthest(timberDetail)
      if (groove) {
        mesh.material = cutting && tree.strokes ? groove : uncut
        plane.set(0, 0, 0, 0)
        if (cutting && tree.strokes) {
          const a = tree.notch + angle
          const depth = redwoodDepth(size.radius, tree.strokes)
          plane.set(Math.sin(a) * mesh.scale.x, -Math.cos(a) * mesh.scale.z, depth, mesh.scale.y)
        }
      }
      blade.set(0, 0)
      if (notch) {
        notch.visible = cutting && !!remaining
        if (cutting) blade.set(Math.sin(tree.notch), -Math.cos(tree.notch))
      }
      fibres.visible = split && range < 45
      pivot.visible = !!(split && remaining && range < (fall.settled ? 76 : 152))
      if (!pivot.visible || !fall) return split
      const pose = timberPose(p, fall, now)
      // The axe faces close as the shaft leans onto the cut. Keep the saw
      // kerf through the break, until daylight is visible between the ends.
      if (giant) {
        if (pose.tilt < 0.38) plane.w = mesh.scale.y
      } else if (pose.tilt < 0.57) {
        blade
          .set(Math.sin(tree.notch), -Math.cos(tree.notch))
          .multiplyScalar(1 - T.MathUtils.smoothstep(pose.tilt, 0.08, 0.57))
      }
      pivot.position.set(pose.x, pose.y, pose.z)
      pivot.rotation.set(-pose.tilt, -fall.yaw, 0, 'YXZ')
      const since = fall.settled ? Infinity : now - fall.impact
      const wood = logLength(remaining * size.unitsPerCut)
      const length = since < 150 ? boleLength : wood
      if (length !== boleLength && !lengths.has(length))
        lengths.set(length, section(bole, -Infinity, length + 0.002))
      trunk.visible = true
      // Keep the original grain and rooted orientation while the trunk
      // pivots. At impact the cut-to-length log takes over as before.
      const whole = length === boleLength
      trunk.geometry = whole ? shaft : lengths.get(length)!
      trunk.rotation.y = angle + fall.yaw
      trunk.position.y = whole ? -cutHeight / tall : 0
      trunk.scale.setScalar(whole ? 1.13 : 1)
      cap.visible = length < boleLength
      if (cap.visible) {
        cap.position.y = length
        cap.scale.setScalar(boleRadius(length))
      }
      // Lower branches sink through the snow. Leave a broken fan above
      // the surface until the woodcutter works past the first living whorl.
      const smooth = T.MathUtils.smoothstep
      const foliage = smooth(wood, 5.8, 10.2)
      branches.visible = foliage > 0 && range < 57
      if (branches.visible) {
        const brush = smooth(since, -190, 38)
        const breakUp = smooth(since, 30, 680)
        const bounce =
          since > 0 && !fall.settled ? Math.sin(since * 0.025) * Math.exp(-since * 0.006) : 0
        const strain = smooth(pose.tilt, 0, 1.5) * (1 - brush)
        branches.rotation.x = 0.065 * strain + 0.077 * bounce
        crown.rotation.y = angle + fall.yaw
        const shorten = (wood - 5.9) / 8.46
        branches.scale.set(
          (1 + 0.09 * brush - 0.39 * breakUp) * foliage,
          1 - breakUp * (1 - shorten),
          (1 - 0.39 * brush - 0.25 * breakUp + 0.132 * bounce) * foliage,
        )
      }
      return true
    }
  }
}

// The distant standing tree can stay in its original batch until it falls.
export function forestStage(s: World, id: string, eye: Vec, now: number) {
  if (s.patches[id] === 0) return 'split'
  const tree = s.timber[id]
  if (!tree) return
  const f = tree.fall
  if (f && (f.settled || now >= f.at)) return 'split'
  // Stay inside every staggered near band so the ordinary LOD handoff
  // remains identical after the first strike.
  if (now >= tree.at && dist(eye, smallTrees.get(id)!) < 19) return 'notched'
}

// Keep the stump, torn fibres and log aligned on both sides of the fork.
const fork = [0.326, -0.239]
const single = [0]
export function stemLayout(id: string) {
  const { model, width } = stands.get(id)!
  const birch = model === 'BirchPair'
  return {
    axes: birch ? fork : single,
    spread: width * 1.28,
    radius: birch ? 0.19 * width : trunkSize(id).radius,
  }
}

type ForestStock = {
  near: T.InstancedMesh
  signs: T.InstancedMesh
  pines: T.InstancedMesh
  far: T.InstancedMesh
  card: T.Material
}

// Keep one instance of each cut shader in the existing one-pixel
// warmup. Otherwise a driver may link a new program during the swing
// and drop it as soon as the player walks away from the last cut.
export function warmCuts(m: Models, { near, signs, far, card }: ForestStock) {
  const birch = groveMaterial(m.canopy(m.painted), m)
  function sample(geometry: T.BufferGeometry, base: T.Material, tint = false, paired = false) {
    const mat = axeCut(
      base,
      new T.Vector3(),
      0.35,
      new T.Vector2(0, 1),
      paired ? new T.Vector4() : undefined,
      base === card,
    )
    const mesh = new T.InstancedMesh(geometry, mat, 1)
    mesh.receiveShadow = base !== card
    if (tint) mesh.setColorAt(0, new T.Color())
    m.warmup.add(mesh)
  }
  sample(near.geometry, near.material as T.Material, true)
  sample(signs.geometry, signs.material as T.Material)
  sample(far.geometry, card, true)
  sample(m.geometry('BirchPair'), birch, false, true)
}

// The small trees normally cost one instance each. Only an actual cut
// needs a moving assembly. Share crown, trunk and end-grain buffers across
// all sizes of the same tree. Keep the notch at axe height on short firs.
export function forestModels(m: Models, stock?: ForestStock) {
  const canopy = m.canopy(m.painted)
  const depth = branchDepth(m)
  const wood = woodMaterial(m)
  const silverWood = woodMaterial(m, m.painted, true)
  const silverDepth = groveDepth(m, [295, 300])
  const smooth = T.MathUtils.smoothstep
  const root = new T.Vector3()
  const direction = new T.Vector3()
  const adjust = new T.Vector3()
  const local = new T.Quaternion()
  const surface = new Float32Array(5)
  // A fork lands as one heavy bole. Once it splits, fit each narrow
  // shaft to the snow along its own length. Keep the middle partly
  // buried and let the tips bridge small hollows. The shared trajectory
  // and the axe's target continue to use the simulation pose.
  function settleBirch(
    moving: T.Group,
    stem: T.Group,
    length: number,
    rings: number,
    radial: number,
    amount: number,
  ) {
    root.copy(stem.position).applyQuaternion(moving.quaternion).add(moving.position)
    direction.set(0, 1, 0).applyQuaternion(stem.quaternion).applyQuaternion(moving.quaternion)
    let centre = 0,
      rise = 0,
      deepest = 0
    for (let i = 0; i <= 4; i++) {
      const t = i / 4
      const x = root.x + direction.x * length * t
      const z = root.z + direction.z * length * t
      const depth = snowDepth(x, z, m.powder.remaining(x, z))
      const radius = boleRadius(t * rings) * radial
      const y = elevation(x, z) + depth + radius * (1 - 0.88 * smooth(depth, 0.04, 0.32))
      surface[i] = y
      deepest = Math.max(deepest, depth)
      centre += y / 5
      // Straight-line fit. The five squared offsets add to 5/8.
      rise += (t - 0.5) * y * 1.6
    }
    const weight = amount * smooth(deepest, 0.04, 0.38)
    if (!weight) return
    // The shaft bridges a crest. Part of the high spot compacts under
    // its weight, leaving an unbroken strip of bark above the surface.
    let crest = 0
    for (let i = 0; i < surface.length; i++)
      crest = Math.max(crest, surface[i] - centre - (i / 4 - 0.5) * rise)
    local.copy(moving.quaternion).invert()
    const pitch = Math.asin(T.MathUtils.clamp(rise / length, -0.62, 0.62))
    adjust.set(-direction.z, 0, direction.x).normalize().applyQuaternion(local)
    stem.rotateOnWorldAxis(adjust, (pitch - Math.asin(direction.y)) * weight)
    // Tilting a long log on a steep bank shifts its midpoint sideways.
    // Check contact there after the tilt so the fitted line cannot bury
    // the entire stem in a crest or leave it hanging above a hollow.
    direction
      .set(0, length / 2, 0)
      .applyQuaternion(stem.quaternion)
      .applyQuaternion(moving.quaternion)
    const x = root.x + direction.x,
      z = root.z + direction.z
    const bed = elevation(x, z) + snowDepth(x, z, m.powder.remaining(x, z)) - direction.y
    const radius = boleRadius(rings / 2) * radial
    const fit = centre - 0.5 * rise + 0.62 * Math.min(crest, deepest)
    const lift = T.MathUtils.clamp(fit, bed - 0.65 * radius, bed + 0.75 * radius) - root.y
    stem.position.add(adjust.set(0, lift * weight, 0).applyQuaternion(local))
  }
  const bole = m.geometry('TimberBole')
  const lower = section(bole, -Infinity, 0.952)
  const pieces = [1, 2, 3].map((left) =>
    section(bole, -Infinity, logLength(left * ringsPerStick) + 0.002),
  )
  const crowns = new Map<string, { full: T.BufferGeometry; shadow?: T.BufferGeometry }>()
  function foliage(model: Stand['model']) {
    let pair = crowns.get(model)
    if (!pair) {
      // Exclude the two multi-metre trunk spans. Keep the original
      // branches, snow, painted needles and their low-poly shadow.
      const birch = model === 'BirchPair'
      const low = model === 'WhitePine' ? 1.55 : model === 'BlueSpruce' ? 1.17 : birch ? 0.95 : 0.89
      pair = { full: section(m.geometry(model), low, Infinity, 3) }
      if (birch) needleBounds(pair.full, grovePadding)
      else pair.shadow = section(m.geometry(model + 'Shadow'), low, Infinity, 3)
      crowns.set(model, pair)
    }
    return pair
  }
  // Exposed sapwood and cut rings stay golden on a silver birch.
  const silver = new Map<T.BufferGeometry, T.BufferGeometry>()
  function bark(src: T.BufferGeometry) {
    let g = silver.get(src)
    if (g) return g
    g = src.clone()
    const colors = g.getAttribute('color')
    for (let i = 0; i < colors.count; i++) {
      const red = colors.getX(i),
        green = colors.getY(i)
      if (red > 0.43 || green > 0.26) continue
      const light = Math.min(0.91, 0.33 + red * 2.2)
      colors.setXYZ(i, light * 0.99, light * 0.92, light * 0.87)
    }
    silver.set(src, g)
    return g
  }
  return (p: Patch) => {
    const group = new T.Group(),
      moving = new T.Group(),
      brush = new T.Group()
    group.name = 'Felling-' + p.id
    group.add(moving)
    moving.add(brush)
    const { model, width, height, angle, tint } = stands.get(p.id)!
    const birch = model === 'BirchPair'
    const size = trunkSize(p.id)
    const { axes, spread, radius } = stemLayout(p.id)
    const radial = radius / boleRadius(0)
    const lengthScale = size.length / boleLength
    const ground = elevation(p.x, p.z)
    const { full, shadow } = foliage(model)
    const material = birch
      ? groveMaterial(canopy, m, false)
      : treeMaterial(canopy, undefined, undefined, m)
    material.color.setScalar(tint)
    const crown = new T.Mesh(full, material)
    crown.name = 'FallingCrown'
    brush.position.y = size.length * 0.24
    const fir = model === 'FlagFir'
    const inset = birch ? 0 : fir ? 0.082 : 0.142
    const restY = -brush.position.y - cutHeight - inset
    crown.position.y = restY
    crown.scale.set(width, height, width)
    crown.receiveShadow = true
    crown.castShadow = birch
    if (birch) crown.customDepthMaterial = silverDepth
    brush.add(crown)
    let silhouette = crown
    if (shadow) {
      const caster = new T.Mesh(shadow, material)
      caster.customDepthMaterial = depth
      caster.layers.set(sunLayer)
      caster.castShadow = true
      crown.add(caster)
      silhouette = caster
    }
    const mesh = (geometry: T.BufferGeometry, parent: T.Object3D, name: string) => {
      const part = new T.Mesh(geometry, birch ? silverWood : wood)
      part.name = name
      part.castShadow = part.receiveShadow = true
      parent.add(part)
      return part
    }
    // A near cut takes one instance out of the original batch. Keep
    // its mesh, paint, wind and exact planting transform until it falls.
    const planted = new T.Vector3(p.x, ground, p.z)
    const blade = new T.Vector2()
    const paired = birch
      ? new T.Vector4(
          fork[0] * spread * Math.cos(angle),
          -fork[0] * spread * Math.sin(angle),
          fork[1] * spread * Math.cos(angle),
          -fork[1] * spread * Math.sin(angle),
        )
      : undefined
    const source = (card: boolean) => {
      const batch = birch
        ? undefined
        : card
          ? stock?.far
          : fir
            ? stock?.signs
            : model === 'WhitePine'
              ? stock?.pines
              : stock?.near
      const geometry = batch?.geometry ?? m.geometry(model)
      const original =
        (card ? stock?.card : batch?.material) ?? (birch ? groveMaterial(canopy, m) : material)
      return {
        geometry,
        surface: axeCut(original as T.Material, planted, radius, blade, paired, card),
      }
    }
    let card = m.low && model === 'BlueSpruce'
    const { geometry, surface } = source(card)
    const notch = new T.InstancedMesh(geometry, surface, 1)
    notch.name = 'TimberNotch'
    notch.castShadow = !m.sunlight
    notch.receiveShadow = !card
    notch.setMatrixAt(
      0,
      new T.Matrix4()
        .makeRotationY(angle)
        .scale(new T.Vector3(width, height, width))
        .setPosition(p.x, ground - inset, p.z),
    )
    if (model === 'BlueSpruce') notch.setColorAt(0, new T.Color().setScalar(tint))
    group.add(notch)
    const tone = (g: T.BufferGeometry) => (birch ? bark(g) : g)
    // The silver birches have two stems splayed from a common base.
    // Rotate the cuts independently of the natural fork orientation.
    const stems = axes.map((x) => {
      const stem = new T.Group()
      moving.add(stem)
      const offset = x * spread
      const lean = -x * 0.48
      const trunk = mesh(tone(bole), stem, 'TimberBole')
      trunk.visible = false
      trunk.scale.set(radial, lengthScale, radial)
      const cap = mesh(m.geometry('TimberCap'), stem, 'TimberCap')
      const fibres = mesh(m.geometry('TimberBreak'), group, 'TimberBreak')
      fibres.scale.setScalar(radial)
      fibres.position.set(
        p.x + offset * Math.cos(angle),
        ground + cutHeight,
        p.z - offset * Math.sin(angle),
      )
      return { offset, lean, stem, trunk, cap, fibres }
    })
    function update(tree: Timber, remaining: number, now: number, range: number) {
      const f = tree.fall
      const split = !!f && (f.settled || now >= f.at)
      silhouette.castShadow = !m.sunlight || split
      notch.visible = !split
      moving.visible = !!split
      if (!f || !split) {
        const low = m.low && model === 'BlueSpruce'
        if (card !== low) {
          card = low
          const { geometry, surface } = source(card)
          notch.material.dispose()
          notch.geometry = geometry
          notch.material = surface
          notch.receiveShadow = !card
          notch.boundingSphere = null
        }
        blade.set(Math.sin(tree.notch), -Math.cos(tree.notch))
        for (const { fibres } of stems) fibres.visible = false
        return
      }
      const turn = f.yaw
      const since = f.settled ? Infinity : now - f.impact
      const pose = timberPose(p, f, now)
      moving.position.set(pose.x, pose.y, pose.z)
      moving.rotation.set(-pose.tilt, -turn, 0, 'YXZ')
      const shortened = since >= 150
      const ring = logLength(remaining * ringsPerStick)
      for (const { offset, lean, stem, trunk, cap, fibres } of stems) {
        // The pivot maps local -Z to the fall direction. Restore the
        // original rotation about the trunk when the hinge breaks.
        stem.rotation.set(0, angle + turn, lean, 'YXZ')
        stem.position.set(offset * Math.cos(angle + turn), 0, -offset * Math.sin(angle + turn))
        trunk.visible = true
        trunk.geometry = tone(shortened ? pieces[remaining - 1] : birch ? lower : bole)
        trunk.scale.y = birch && !shortened ? 1 : lengthScale
        cap.visible = shortened
        if (shortened) {
          cap.position.y = ring * lengthScale
          cap.scale.setScalar(radial * boleRadius(ring))
          if (birch && m.powder.value > 0)
            settleBirch(moving, stem, cap.position.y, ring, radial, smooth(since, 145, 390))
        }
        fibres.visible = range < 40
      }
      const press = smooth(since, -95, 120)
      const release = smooth(since, 45, 570)
      const present = smooth(remaining, 1, 3)
      brush.visible = present > 0 && !(birch && shortened)
      if (brush.visible) {
        const bend = smooth(pose.tilt, 0, 1.5) * (1 - press)
        const flick =
          since > 0 && since < 650 ? Math.sin(since * 0.029) * Math.exp(-since * 0.007) : 0
        brush.rotation.x = 0.069 * bend + 0.075 * flick
        crown.rotation.y = angle + turn
        brush.scale.set(
          (1 - 0.34 * release) * present,
          1 - release * (1 - Math.max(0.1, (ring / boleLength - 0.24) / 0.87)),
          (1 - 0.5 * press - 0.21 * release + 0.107 * flick) * present,
        )
      }
    }
    function remove() {
      group.removeFromParent()
      material.dispose()
      notch.material.dispose()
      notch.dispose()
    }
    return { group, update, remove }
  }
}
