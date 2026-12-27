import * as T from 'three'
import {
  boleLength,
  boleRadius,
  cutHeight,
  logLength,
  ringsPerStick,
  timberPose,
  trunkSize,
} from './game/timber.ts'
import type { Timber } from './game/timber.ts'
import type { World } from './game/world.ts'
import { dist, type Vec } from './game/geometry.ts'
import { elevation } from './game/terrain.ts'
import { smallTrees, stands, type Patch, type Stand } from './game/yard.ts'
import { Models, sunLayer } from './models.ts'
import { treeMaterial } from './scenery-lod.ts'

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
  return mesh
}

export function timberModels(scene: T.Scene, m: Models) {
  const pine = treeMaterial(m.canopy(m.painted), undefined, undefined, m)
  const boughs = section(m.geometry('MarkedPine'), 4.3, Infinity)
  const shadow = section(m.geometry('MarkedPineShadow'), 4.3, Infinity)
  const bole = m.geometry('TimberBole')
  const lengths = new Map<number, T.BufferGeometry>()
  return (p: Patch, angle: number) => {
    const ground = elevation(p.x, p.z)
    const notch = m.make('TimberNotch', scene, p.x, ground, p.z)
    const fibres = m.make('TimberBreak', scene, p.x, ground + cutHeight, p.z)
    const pivot = new T.Group()
    scene.add(pivot)
    const trunk = m.make('TimberBole', pivot)
    const cap = m.make('TimberCap', pivot)
    const branches = new T.Group()
    branches.position.y = 5.9
    pivot.add(branches)
    const crown = new T.Mesh(boughs, pine)
    crown.name = 'FallingCrown'
    crown.position.y = -branches.position.y - cutHeight
    crown.scale.setScalar(1.13)
    crown.receiveShadow = true
    branches.add(crown)
    const caster = new T.Mesh(shadow, pine)
    caster.layers.set(sunLayer)
    caster.castShadow = true
    crown.add(caster)
    return (tree: Timber | undefined, remaining: number, range: number, now: number) => {
      const fall = tree?.fall
      const split = !!fall && (fall.settled || now >= fall.at)
      const bitten = !split && !!tree && now >= tree.at && range < 38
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
      const length = since < 150 ? boleLength : logLength(remaining)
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
      const foliage = smooth(logLength(remaining), 5.8, 10.2)
      branches.visible = foliage > 0 && range < 57
      if (branches.visible) {
        const brush = smooth(since, -190, 38)
        const breakUp = smooth(since, 30, 680)
        const bounce =
          since > 0 && !fall.settled ? Math.sin(since * 0.025) * Math.exp(-since * 0.006) : 0
        const strain = smooth(pose.tilt, 0, 1.5) * (1 - brush)
        branches.rotation.x = 0.065 * strain + 0.077 * bounce
        crown.rotation.y = angle + fall.yaw
        const shorten = (logLength(remaining) - 5.9) / 8.46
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
  const smooth = T.MathUtils.smoothstep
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
      if (!birch) pair.shadow = section(m.geometry(model + 'Shadow'), low, Infinity, 3)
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
    const material = birch ? canopy : treeMaterial(canopy, undefined, undefined, m)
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
    brush.add(crown)
    if (shadow) {
      const caster = new T.Mesh(shadow, material)
      caster.layers.set(sunLayer)
      caster.castShadow = true
      crown.add(caster)
    }
    const mesh = (geometry: T.BufferGeometry, parent: T.Object3D, name: string) => {
      const part = new T.Mesh(geometry, m.painted)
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
      stem.rotation.order = 'YXZ'
      stem.rotation.z = -x * 0.48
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
      return { offset, stem, notch, shaft, trunk, cap, fibres }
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
      for (const { offset, stem, notch, shaft, trunk, cap, fibres } of stems) {
        // The pivot maps local -Z to the fall direction. Restore the
        // original rotation about the trunk when the hinge breaks.
        stem.rotation.y = angle + turn
        stem.position.x = offset * Math.cos(angle + turn)
        stem.position.z = -offset * Math.sin(angle + turn)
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
      if (!birch) material.dispose()
    }
    return { group, update, remove }
  }
}
