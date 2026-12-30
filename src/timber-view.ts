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
  groveDepth,
  groveMaterial,
  needleBounds,
  timberDetail,
  treeMaterial,
} from './scenery-lod.ts'
import { woodMaterial } from './tree-surface.ts'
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
function sawCut(m: Models, mesh: T.Mesh, radius: number) {
  const uncut = mesh.material
  const scored = treeMaterial(m.painted, undefined, timberDetail, m)
  const plane = new T.Vector4()
  const compile = scored.onBeforeCompile
  const key = scored.customProgramCacheKey()
  scored.customProgramCacheKey = () => key + '-redwood'
  scored.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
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
  return (tree?: Timber) => {
    mesh.material = tree?.strokes ? scored : uncut
    if (!tree?.strokes) return
    const a = tree.notch + mesh.rotation.y
    const depth = redwoodDepth(radius, tree.strokes)
    plane.set(Math.sin(a) * mesh.scale.x, -Math.cos(a) * mesh.scale.z, depth, mesh.scale.y)
  }
}

export function timberModels(scene: T.Scene, m: Models) {
  const pine = treeMaterial(m.canopy(m.painted), undefined, undefined, m)
  const depth = branchDepth(m)
  const bark = woodMaterial(m)
  function models(redwood: boolean) {
    const model = (name: string, crown = false) =>
      redwood ? redwoodModel(m.geometry(name), crown) : m.geometry(name)
    const tree = model('MarkedPine', true)
    const caster = model('MarkedPineShadow', true)
    return {
      tree,
      caster,
      stump: model('CutStump'),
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
      stump,
      bole,
      boughs,
      shadow,
      lengths,
    } = giant ? redwood : oak
    const size = trunkSize(p.id)
    const wide = size.radius / oakRadius,
      tall = size.length / boleLength
    const groove = giant ? sawCut(m, mesh, size.radius) : undefined
    if (giant) {
      mesh.geometry = far.geometry = standing
      mesh.name = 'FenRedwood'
      far.name = 'FenRedwoodMid'
      shade.geometry = silhouette
      spent.geometry = stump
      mesh.scale.set(1.13 * wide, 1.13 * tall, 1.13 * wide)
      far.scale.copy(mesh.scale)
      spent.scale.set(1.24 * wide, 1.14, 1.24 * wide)
    }
    const ground = elevation(p.x, p.z)
    const notch = m.make('TimberNotch', scene, p.x, ground, p.z, 1, bark)
    const fibres = m.make('TimberBreak', scene, p.x, ground + cutHeight, p.z)
    fibres.scale.set(wide, 1, wide)
    const pivot = new T.Group()
    pivot.scale.set(wide, tall, wide)
    scene.add(pivot)
    const trunk = m.make('TimberBole', pivot)
    trunk.material = bark
    spent.material = bark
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
      const cutting = !split && !!tree && now >= tree.at && range < 38
      groove?.(cutting ? tree : undefined)
      const bitten = cutting && !giant
      notch.visible = bitten
      fibres.visible = split && range < 45
      pivot.visible = bitten || (split && !!remaining && range < (fall.settled ? 76 : 152))
      if (!pivot.visible) return split
      if (bitten) {
        notch.rotation.y = Math.PI - tree.notch
        pivot.position.set(p.x, ground + cutHeight, p.z)
        pivot.rotation.set(0, 0, 0)
        trunk.visible = cap.visible = false
        branches.visible = true
        branches.rotation.set(0, 0, 0)
        crown.rotation.y = angle
        branches.scale.setScalar(1)
        return false
      }
      if (!fall) return false
      const pose = timberPose(p, fall, now)
      pivot.position.set(pose.x, pose.y, pose.z)
      pivot.rotation.set(-pose.tilt, -fall.yaw, 0, 'YXZ')
      const since = fall.settled ? Infinity : now - fall.impact
      const wood = logLength(remaining * size.unitsPerCut)
      const length = since < 150 ? boleLength : wood
      if (length !== boleLength && !lengths.has(length))
        lengths.set(length, section(bole, -Infinity, length + 0.002))
      trunk.visible = true
      trunk.geometry = lengths.get(length) ?? bole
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
  if (now >= tree.at && dist(eye, smallTrees.get(id)!) < 38) return 'notched'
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

// The small trees normally cost one instance each. Only an actual cut
// needs a moving assembly. Share crown, trunk and end-grain buffers across
// all sizes of the same tree. Keep the notch at axe height on short firs.
export function forestModels(m: Models) {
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
  const base = section(m.geometry('TimberNotch'), -Infinity, cutHeight + 0.952)
  const upper = section(bole, 0.948, Infinity)
  const lower = section(bole, -Infinity, 0.952)
  const roots = section(m.geometry('BlueSpruce'), -Infinity, 1.12)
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
      const low = model === 'BlueSpruce' ? 1.17 : birch ? 0.95 : 0.89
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
    // A low skirt can hide the cut entirely on a sapling. Let the hit
    // lift its lowest sprays while the tip stays in place.
    const top = (fir ? 7.23 : 8.54) * height
    const low = (fir ? 0.89 : 1.17) * height
    const lift = birch ? 0 : T.MathUtils.clamp((1.68 + inset - low) / (top - low), 0, 0.52)
    crown.position.y = restY
    crown.scale.set(width, height, width)
    crown.receiveShadow = true
    crown.castShadow = birch
    if (birch) crown.customDepthMaterial = silverDepth
    brush.add(crown)
    if (shadow) {
      const caster = new T.Mesh(shadow, material)
      caster.customDepthMaterial = depth
      caster.layers.set(sunLayer)
      caster.castShadow = true
      crown.add(caster)
    }
    const mesh = (geometry: T.BufferGeometry, parent: T.Object3D, name: string) => {
      const part = new T.Mesh(geometry, birch ? silverWood : wood)
      part.name = name
      part.castShadow = part.receiveShadow = true
      parent.add(part)
      return part
    }
    const foot = birch ? undefined : mesh(roots, moving, 'SpruceRoots')
    if (foot) {
      foot.rotation.y = angle
      foot.position.y = -cutHeight - inset
      // Keep the root flares under the open wedge, even on the
      // tallest spruces. The lower lip begins 56 cm above the snow.
      foot.scale.set(width, Math.min(0.55, height), width)
    }
    const tone = (g: T.BufferGeometry) => (birch ? bark(g) : g)
    // The silver birches have two stems splayed from a common base.
    // Rotate the cuts independently of the natural fork orientation.
    const stems = axes.map((x) => {
      const stem = new T.Group()
      moving.add(stem)
      const offset = x * spread
      const lean = -x * 0.48
      const notch = mesh(tone(base), stem, 'TimberNotch')
      notch.scale.set(radial, 1, radial)
      notch.position.y = -cutHeight
      const shaft = mesh(tone(upper), stem, 'StandingStem')
      const tall = (size.length - 0.95) / (boleLength - 0.95)
      shaft.position.y = 0.95 * (1 - tall)
      shaft.scale.set(radial, tall, radial)
      const trunk = mesh(tone(bole), stem, 'TimberBole')
      trunk.scale.set(radial, lengthScale, radial)
      const cap = mesh(m.geometry('TimberCap'), stem, 'TimberCap')
      const fibres = mesh(m.geometry('TimberBreak'), group, 'TimberBreak')
      fibres.scale.setScalar(radial)
      fibres.position.set(
        p.x + offset * Math.cos(angle),
        ground + cutHeight,
        p.z - offset * Math.sin(angle),
      )
      return { offset, lean, stem, notch, shaft, trunk, cap, fibres }
    })
    function update(tree: Timber, remaining: number, now: number, range: number) {
      const f = tree.fall
      const split = !!f && (f.settled || now >= f.at)
      const turn = split ? f.yaw : 0
      const since = split ? (f.settled ? Infinity : now - f.impact) : -Infinity
      const pose = split ? timberPose(p, f, now) : undefined
      if (pose) moving.position.set(pose.x, pose.y, pose.z)
      else moving.position.set(p.x, ground + cutHeight, p.z)
      moving.rotation.set(-(pose?.tilt ?? 0), -turn, 0, 'YXZ')
      if (foot) foot.visible = !split
      const shortened = since >= 150
      const ring = logLength(remaining * ringsPerStick)
      for (const { offset, lean, stem, notch, shaft, trunk, cap, fibres } of stems) {
        // The pivot maps local -Z to the fall direction. Restore the
        // original rotation about the trunk when the hinge breaks.
        stem.rotation.set(0, angle + turn, lean, 'YXZ')
        stem.position.set(offset * Math.cos(angle + turn), 0, -offset * Math.sin(angle + turn))
        notch.rotation.y = shaft.rotation.y = Math.PI - tree.notch - angle
        notch.visible = !split
        // The original birch crown already includes the silver fork.
        // Keep both natural stems until they break into short logs.
        shaft.visible = !birch && !split
        trunk.visible = split
        if (split) {
          trunk.geometry = tone(shortened ? pieces[remaining - 1] : birch ? lower : bole)
          trunk.scale.y = birch && !shortened ? 1 : lengthScale
        }
        cap.visible = shortened
        if (shortened) {
          cap.position.y = ring * lengthScale
          cap.scale.setScalar(radial * boleRadius(ring))
          if (birch && m.powder.value > 0)
            settleBirch(moving, stem, cap.position.y, ring, radial, smooth(since, 145, 390))
        }
        fibres.visible = split && range < 40
      }
      const press = smooth(since, -95, 120)
      const release = smooth(since, 45, 570)
      const present = split ? smooth(remaining, 1, 3) : 1
      brush.visible = present > 0 && !(birch && shortened)
      if (brush.visible) {
        const bend = pose ? smooth(pose.tilt, 0, 1.5) * (1 - press) : 0
        const flick =
          since > 0 && since < 650 ? Math.sin(since * 0.029) * Math.exp(-since * 0.007) : 0
        brush.rotation.x = 0.069 * bend + 0.075 * flick
        const lifted = lift * smooth(now - tree.at, 0, 210)
        crown.position.y = restY + top * lifted
        crown.scale.y = height * (1 - lifted)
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
    }
    return { group, update, remove }
  }
}
