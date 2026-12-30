import { carriedWisp } from './marshfire.ts'
import { bedside, cabinElfScale, indoors } from './game/interior.ts'
import { presentView } from './present-view.ts'
import { recorderGeometry } from './recorder.ts'
import { trophy } from './trophy-art.ts'
import { skiPart } from './ski-art.ts'
import { fountainArt } from './fountain.ts'
import * as T from 'three'
import { clamp, dist, diff, type Vec } from './game/geometry.ts'
import {
  hasBow,
  isHandheldGear,
  isBenchMaterial,
  isDefense,
  isToy,
  isGear,
  products,
  type Ingredient,
  type Gear,
  type Item,
} from './game/items.ts'
import { emergenceMs } from './game/machine.ts'
import { doorSwingMs } from './mill-tank.ts'
import { addBow, folding } from './folding.ts'
import { live, type Drop, type World, type Sled } from './game/world.ts'
import type { Elf } from './game/player.ts'
import { flightTime, placement } from './game/inventory.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import { weakIce } from './game/ice.ts'
import { snowHeight } from './snow.ts'
import type { PackedSnow } from './packed-snow.ts'
import { snowDepth, support } from './game/snowpack.ts'
import { snowball, snowballPile } from './snowballs.ts'
import { chest, mill, tree, wrap } from './game/yard.ts'
import { tune } from './game/rules.ts'
import { contact, glow, Models, mix, radial } from './models.ts'

const toys = {
  car: 'Roadster',
  robot: 'Robot',
  console: 'Console',
  walkieTalkie: 'WalkieTalkie',
  bird: 'Bird',
  train: 'Train',
}
const gifts = { basic: 'Package', fancy: 'Gala', ribbon: 'BowGift', bag: 'Bag' }
// Height of the mesh pivot when the loose item rests on the snow.
const dropHeight: Partial<Record<Item['kind'], number>> = {
  shoes: 0.145,
  skis: 0.119,
  wolfHead: 0.227,
  crowBody: 0.22,
  wolfHat: 0.25,
  crowHat: 0.04,
  bearCrown: 0.075,
  bone: 0.163,
  bearMeat: 0.29,
  bearrito: 0.226,
  meat: 0.245,
  iceCream: 0.178,
  hotdog: 0.178,
}
const kits: Record<Exclude<Gear, 'fountain' | 'boneKnife'>, string> = {
  axe: 'KitAxe',
  pickaxe: 'KitPick',
  saw: 'KitSaw',
  iron: 'KitIron',
  screwdriver: 'KitDriver',
  scissors: 'KitSnips',
  sword: 'KitSword',
  cane: 'KitCane',
  grenade: 'KitGrenade',
  bow: 'KitBow',
  shotgun: 'KitGun',
  sled: 'Runner',
  trap: 'Spring',
  turret: 'TurretBase',
  barricade: 'Palisade',
}
const materials: Record<Exclude<Ingredient, 'wisp' | 'ice'>, string> = {
  wood: 'Log',
  stone: 'Stone',
  berry: 'Holly',
  stick: 'Stick',
  cone: 'Pinecone',
  ore: 'Copper',
}

// XYZ scales and pivot height for each Blender mesh in a loose load.
const packing: Record<Ingredient, [number, number, number, number]> = {
  wood: [0.759, 0.594, 0.269, 0.122],
  stone: [1.124, 1.085, 1.39, 0.112],
  berry: [1.18, 1, 1.22, 0.061],
  stick: [0.536, 1.18, 1.73, 0.031],
  cone: [1.42, 1.07, 1.47, 0.054],
  ore: [1, 0.82, 1.19, 0.1],
  ice: [0.7, 0.276, 0.7, 0.083],
  wisp: [0.894, 1, 1.24, 0.063],
}

function iceBundle(item: Item) {
  return item.kind === 'bundle' && item.items.every((k) => k === 'ice')
}

function tag(text: string) {
  const c = document.createElement('canvas')
  c.width = 240
  c.height = 120
  const g = c.getContext('2d')!
  g.fillStyle = '#311820'
  g.font = 'bold 46px Georgia'
  g.textAlign = 'center'
  const words = text.split(' ')
  if (words.length > 1) {
    g.fillText(words[0], 120, 50, 224)
    g.fillText(words[1], 120, 100, 224)
  } else g.fillText(text, 120, 73, 223)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

export function goods(scene: T.Scene, m: Models, eye?: Vec) {
  const presents = presentView(scene, m)
  const recorder = recorderGeometry()
  const wisps = carriedWisp()
  // Picking up a wisp just before a slip switches from the pond's
  // lights to a separate program shared by hands and dropped items.
  m.warmup.add(wisps.make(0))
  let cocoa: ReturnType<typeof fountainArt> | undefined
  const fountain = () => (cocoa ??= fountainArt(m))
  const pile = snowballPile(scene)
  const tags = new Map<string, T.MeshBasicMaterial>()
  const labelGeo = new T.PlaneGeometry(0.138, 0.088)
  // Only live item serials have a pose. Shared geometry stays in Models.
  const views = new Map<number, T.Group>()
  const shadows = new Map<number, ReturnType<typeof contact>>()
  function shadow(
    id: number,
    x: number,
    y: number,
    z: number,
    w = 1.6,
    d = 1.1,
    yaw = 0,
    strength = 0.78,
  ) {
    m.shadows.cast(x, z, w * 0.54, d * 0.56, strength, yaw)
    if (!onDeck(x, z) && !onBridge(x, z)) return
    if (!shadows.has(id)) shadows.set(id, contact(scene, 1, 1, 0.79))
    const a = shadows.get(id)!
    a.visible = true
    a.position.set(x, y + 0.048, z)
    a.scale.set(w, d, 1)
  }
  function get(id: number, key: string, parent: T.Object3D, init: (g: T.Group) => void) {
    let o = views.get(id)
    if (!o) {
      o = new T.Group()
      views.set(id, o)
    }
    if (o.name !== key) {
      o.clear()
      // The same serial can leave the hand as a miniature, become a full
      // vehicle or defense, and carry other serials with their own poses.
      o.scale.setScalar(1)
      o.position.set(0, 0, 0)
      o.rotation.set(0, 0, 0)
      o.userData = {}
      init(o)
      o.name = key
    }
    if (parent !== o.parent) parent.add(o)
    o.visible = true
    return o
  }
  function part(item: Item, g: T.Group) {
    if (item.kind === 'recorder') {
      const mesh = new T.Mesh(recorder, m.painted)
      mesh.castShadow = mesh.receiveShadow = true
      g.add(mesh)
    } else if (item.kind === 'shoes' || item.kind === 'skis') {
      for (const side of [-1, 1]) {
        if (item.kind === 'shoes') m.make('Snowshoe', g, side * 0.178)
        else {
          const ski = skiPart(m, g, 'Ski')
          ski.scale.setScalar(0.76)
          ski.position.x = side * 0.116
          const pole = skiPart(m, g, 'SkiPole')
          pole.position.set(side * 0.236, -0.043, 0.48)
          pole.rotation.x = Math.PI / 2
        }
      }
    } else if (item.kind === 'bearCrown') m.make('BearCrown', g, 0, 0, 0, 1.155, m.lit)
    else if (
      isBenchMaterial(item.kind) ||
      item.kind === 'boneKnife' ||
      item.kind === 'wolfHat' ||
      item.kind === 'crowHat'
    )
      trophy(m, g, item.kind)
    else if (item.kind === 'fountain') fountain().kit(g)
    else if (item.kind === 'barrel') m.make('Powder', g)
    else if (item.kind === 'popsicle') m.make('BerryPop', g)
    else if (item.kind === 'iceCream') m.make('IceCream', g)
    else if (item.kind === 'hotdog') m.make('Hotdog', g)
    else if (item.kind === 'bearrito') m.make('Bearrito', g)
    else if (item.kind === 'handJam') m.make('HandJam', g, 0, 0, 0, 1, m.jam)
    else if (item.kind === 'meat') m.make('WolfMeat', g)
    else if (item.kind === 'bearMeat') m.make('BearMeat', g)
    else if (item.kind === 'snowball') snowball(g).position.y = 0.17
    else if (isToy(item)) {
      m.make(item.wrap ? gifts[item.wrap] : toys[item.kind], g)
      if (item.wrap) {
        if (hasBow(item)) addBow(m, g, item.wrap === 'bag')
        if (!tags.has(item.kind)) tags.set(item.kind, tag(products[item.kind].name))
        const label = new T.Mesh(labelGeo, tags.get(item.kind))
        label.position.set(0.178, item.wrap === 'bag' ? 0.564 : 0.384, 0.305)
        label.rotation.z = 0.15
        g.add(label)
      }
    } else if (isGear(item)) {
      m.make(kits[item.kind], g)
      if (item.kind === 'turret') m.make('TurretGun', g, 0, 0.69)
    } else {
      const n = item.items.length
      // Nest the narrow ice roots together. Mixed loads still need the
      // full spacing for logs, berries and other materials.
      const ice = iceBundle(item)
      const spacing = ice ? 0.078 : 0.132
      item.items.forEach((k, i) => {
        const t = n % 2 && i === n - 1 ? 0 : i % 2 === 1 ? spacing : -spacing
        const y = Math.floor(i / 2) * (ice ? 0.16 : 0.22)
        if (k === 'wisp') {
          const spark = wisps.make(item.id + i)
          spark.position.set(t, y, 0)
          g.add(spark)
          return
        }
        if (k === 'ice') {
          // The pivot is the break at the thick end. Cradle that end
          // between the mittens with the point clear of the elf.
          const length = 0.86 - (i % 3) * 0.08
          const base = y - 0.046 - (ice && i && !t ? 0.024 : 0)
          const shard = m.make('Icicle', g, t, base, 0.22, length, m.icicle)
          shard.rotation.set(Math.PI / 2 + 0.32, -Math.sign(t) * 0.16, 0, 'YXZ')
          shard.rotateY(i * 2.4)
          return
        }
        const obj = m.make(
          materials[k],
          g,
          t,
          y,
          0,
          k === 'wood' ? 0.632 : 1,
          k === 'ore' ? m.copper : m.painted,
        )
        obj.rotation.y = k === 'stick' ? 1.3 : 0.063 * i
      })
    }
  }
  function show(
    item: Item,
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    size = 1,
    yaw = 0,
  ) {
    const key = isToy(item)
      ? item.kind + (item.wrap ?? '') + (item.bow ? '-bow' : '')
      : isGear(item) || item.kind === 'barrel'
        ? item.kind
        : item.items.join('/')
    const o = get(item.id, parent.name === 'runner' ? 'cargo-' + key : key, parent, (g) =>
      part(item, g),
    )
    o.position.set(x, y, z)
    o.scale.setScalar(size)
    o.rotation.set(0, yaw, 0)
    return o
  }
  function inHand(item: Item, parent: T.Group) {
    if (item.kind === 'barrel') {
      show(item, parent, 0, -0.448, 0, 0.88)
      return
    }
    const miniature =
      item.kind === 'sled' || item.kind === 'barricade' || item.kind === 'fountain'
        ? 0.34
        : item.kind === 'turret'
          ? 0.49
          : item.kind === 'trap'
            ? 0.58
            : 0
    const size = miniature || (isToy(item) ? (item.wrap ? 0.96 : 0.857) : 1)
    const o = show(
      item,
      parent,
      0,
      miniature ? -0.14 : isHandheldGear(item) || item.kind === 'bundle' ? 0 : 0.019,
      0,
      size,
    )
    if (item.kind === 'hotdog' || item.kind === 'bearMeat' || item.kind === 'bearrito')
      o.rotation.y = Math.PI
    if (isToy(item) && item.wrap) paper.receive(item, o, parent)
  }
  const paper = folding(scene, show, m)
  function outputs(s: World, now: number) {
    const job = s.phase === 'working' ? s.mill.running : null
    if (job && now >= job.finish - emergenceMs - doorSwingMs) {
      // Stage the toy behind the swinging panels before it can be picked up.
      // If the chute is occupied, stop behind the first toy until shelving.
      const elapsed = now - (job.finish - emergenceMs)
      const f = clamp(elapsed / emergenceMs, 0, 1)
      const end = s.mill.output.length ? -0.15 : 0.373
      const z = elapsed < 0 ? mix(-0.98, -0.72, 1 + elapsed / doorSwingMs) : mix(-0.72, end, f)
      const y = mix(0.735, 0.484, clamp((z + 0.5) / 0.873, 0, 1))
      // The radio antenna needs a little more headroom inside the cabinet.
      const size = job.kind === 'walkieTalkie' ? 0.78 : 0.93
      const scale = mix(size, 0.986, T.MathUtils.smoothstep(z, -0.27, 0.373))
      show(job, scene, mill.x, y, mill.z + z, scale)
    }
    for (const [i, t] of s.mill.output.entries()) {
      if (!i) show(t, scene, mill.x, 0.484, mill.z + 0.373, 0.986)
      else show(t, scene, mill.x - 1.71, 0.575 + 0.571 * (i - 1), mill.z - 0.445, 0.65)
    }
    paper.update(s, now, s.tying ? views.get(s.tying.toy.id) : undefined)
  }
  function fallenIcicle(drop: Drop, parent: T.Object3D, f: number) {
    // Start at the exact instance that disappeared from the batch.
    const id = drop.item.id
    const { index, hitAt } = drop.shard!
    const piece = get(id, 'fallen-ice', parent, (g) => {
      const root = m.icicleClusters.get(drop.source!)!
      const ice = root.children[index]
      const { x: width, y: size } = ice.scale
      const yaw = root.rotation.y + ice.rotation.y
      const dx = 0.5 * size * Math.cos(yaw)
      const dz = -0.5 * size * Math.sin(yaw)
      const rise =
        snowHeight(drop.x + dx, drop.z + dz, m.powder.value) -
        snowHeight(drop.x - dx, drop.z - dz, m.powder.value)
      const tilt = Math.PI / 2 + Math.atan2(rise - width * 0.095, size)
      const from = new T.Vector3(0, -0.5, 0).applyMatrix4(ice.matrixWorld)
      const ground = snowHeight(drop.x, drop.z)
      g.userData = { from, yaw, tilt, ground, size, width }
      m.make('Icicle', g, 0, size * 0.5, 0, 1, m.icicle).scale.copy(ice.scale)
    })
    const { from, yaw, tilt, ground, size, width } = piece.userData
    const turn = T.MathUtils.smoothstep(f, 0.54, 1)
    const end = ground + snowDepth(drop.x, drop.z, m.powder.remaining(drop.x, drop.z)) + 0.055 * width
    let y = mix(from.y, end, f * f)
    if (hitAt) {
      // The central shard hits first. It tips outwards after contact.
      const head = elevation(drop.from.x, drop.from.z) + 1.66 + size * 0.5
      const impact = (hitAt - drop.at) / flightTime(drop)
      y =
        f < impact
          ? mix(from.y, head, (f / impact) ** 2)
          : mix(head, end, ((f - impact) / (1 - impact)) ** 2)
    }
    const x = mix(from.x, drop.x, f * f),
      z = mix(from.z, drop.z, f * f)
    piece.position.set(x, y, z)
    piece.rotation.set(0, yaw, tilt * turn, 'YXZ')
    shadow(id, x, ground, z, size * 1.35, width * 0.61, yaw, 0.76 * f)
  }
  function snow(s: World, now: number, me: Elf, parent: T.Object3D = scene) {
    wisps.time.value = (now - s.started) / 1000
    if (s.bedsideRecorder && indoors(me)) {
      const id = s.bedsideRecorder
      const { x, z } = bedside
      const instrument = show({ kind: 'recorder', id }, parent, x, 0.74, z, cabinElfScale)
      instrument.rotation.set(-0.32, 0, 0.26)
      if (!shadows.has(id)) shadows.set(id, contact(parent, 0.9, 0.55, 0.76))
      const shade = shadows.get(id)!
      shade.visible = true
      shade.position.set(x + 0.19, 0.036, z + 0.21)
    }
    const ore: { pos: Vec; y: number }[] = []
    for (const drop of s.dropped) {
      if (dist(drop, me) > 52) continue
      // Let the tool reach the bark or rock before the piece pops out.
      // It settles at exactly the instant the room allows a pickup.
      const hanging = drop.source && drop.height
      const delay = drop.source && !hanging ? 110 : 0
      if (now < drop.at + delay) continue
      const f = clamp((now - drop.at - delay) / (flightTime(drop) - delay), 0, 1)
      if (drop.shard) {
        fallenIcicle(drop, parent, f)
        continue
      }
      // Fall clear of the stack, then settle at the carrier's footprint.
      const drift = drop.thrown ? 1 - (1 - f) ** 2 : drop.height && !hanging ? f ** 5 : f
      const x = mix(drop.from.x, drop.x, drift),
        z = mix(drop.from.z, drop.z, drift)
      const h = snowHeight(x, z, m.powder.remaining(x, z)),
        gear =
          isHandheldGear(drop.item) &&
          drop.item.kind !== 'wolfHead' &&
          drop.item.kind !== 'crowBody'
      const copper = drop.source?.startsWith('ore')
      const ice = iceBundle(drop.item)
      const base =
        drop.item.kind === 'bundle'
          ? ice
            ? 0.052
            : copper
              ? 0.1
              : 0.16
          : (dropHeight[drop.item.kind] ?? (gear ? 0.132 : 0.017))
      // Keep a dropped item the same size as it was in the elf's hand.
      const inside = indoors(drop)
      const scale = inside ? cabinElfScale : 1
      const y = hanging
        ? mix(elevation(drop.from.x, drop.from.z) + hanging, h + base, f * f)
        : h +
          scale * (base + (1 - f) * (drop.thrown ? 0.19 : 1.17)) +
          Math.sin(f * Math.PI) * 0.724 +
          (drop.height ?? 0) * (1 - f * f)
      const size = drop.source
        ? 1.35
        : isDefense(drop.item) || drop.item.kind === 'sled'
          ? 0.423
          : 1
      const yaw = drop.source
        ? ((drop.item.id * 2.4) % Math.PI) + (1 - f) * 2.1
        : drop.item.kind === 'wolfHat' || drop.item.kind === 'wolfHead'
          ? 2.67 * f
          : 0.787 * f
      const obj = show(drop.item, parent, x, y, z, size * scale, yaw)
      // Lower the tips onto the snow as a carried bundle lands.
      if (ice) obj.rotation.set(-0.42 * f, yaw, 0, 'YXZ')
      // Settle overlapping nuggets onto the pieces still beneath them.
      // Only the landing positions are shared. Taking a lower piece lets
      // the ones it supported drop back down without a second room edit.
      if (copper) {
        let lift = 0
        for (const lower of ore) {
          const gap2 = (drop.x - lower.pos.x) ** 2 + (drop.z - lower.pos.z) ** 2
          if (gap2 < 0.32 ** 2)
            lift = Math.max(lift, (lower.y - h + 0.21) * Math.sqrt(1 - gap2 / 0.32 ** 2))
        }
        lift = Math.min(lift, 0.45)
        ore.push({ pos: drop, y: h + lift })
        obj.position.y += f * f * lift
        obj.rotation.x = 0.46 * Math.sin(yaw * 6)
      }
      const jam = drop.item.kind === 'handJam'
      obj.rotation.z = 0.63 * Math.sin(f * Math.PI * 2) + (gear && !jam ? Math.PI * 0.48 * f : 0)
      if (jam) {
        // Spread over the floor on impact. The drips disappear into the pool.
        const settle = f ** 8
        obj.scale.multiplyScalar(1 + 0.23 * settle)
        obj.scale.y = scale * (1 - 0.38 * settle)
        obj.position.y -= 0.19 * scale * settle
      }
      if (inside) {
        if (!shadows.has(drop.item.id)) shadows.set(drop.item.id, contact(parent, 1.25, 0.91, 0.64))
        const shade = shadows.get(drop.item.id)!
        shade.visible = true
        shade.scale.setScalar(scale)
        shade.position.set(x, 0.04, z)
      } else if (copper) shadow(drop.item.id, x, h, z, 0.85, 0.72, yaw, 0.73 * f)
      else shadow(drop.item.id, x, h, z, 1.52, 1.23, yaw, 0.27 + 0.54 * f * f)
    }
  }
  // Orient tools flat and fit the actual model (including a turret's
  // head) inside a cell. This pose is discarded when the serial leaves
  // the bed, so the next pickup still uses the full-sized grip origin.
  function fitCargo(o: T.Group, item: Item) {
    const angle = isHandheldGear(item) && item.kind !== 'handJam' ? Math.PI * 0.5 : 0
    if (!o.userData.fit) {
      const box = new T.Box3(),
        turn = new T.Matrix4().makeRotationZ(angle)
      for (const mesh of o.children) {
        if (!(mesh instanceof T.Mesh)) continue
        mesh.updateMatrix()
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix).applyMatrix4(turn))
      }
      const extent = box.getSize(new T.Vector3())
      const scale = Math.min(0.336 / extent.x, 0.33 / extent.z, 0.25 / extent.y)
      const offset = box.getCenter(new T.Vector3())
      offset.y = box.min.y
      o.userData.fit = { scale, offset: offset.multiplyScalar(-scale) }
    }
    o.rotation.z = angle
    o.scale.setScalar(o.userData.fit.scale)
    o.position.add(o.userData.fit.offset)
  }
  function sled(v: Sled, dt: number, now: number) {
    const root = get(v.id, 'runner', scene, (g) => {
      m.make('Runner', g)
      m.make('Cinches', g, 0, 0.382, 0)
    })
    const k = root.userData.new ? 1 - Math.exp(-dt * 26) : 1
    const x = mix(root.position.x, v.x, k),
      z = mix(root.position.z, v.z, k)
    const yaw = -root.rotation.y + diff(v.yaw, -root.rotation.y) * k
    const dx = Math.sin(yaw),
      dz = -Math.cos(yaw)
    // Long runners bridge the short ripples. Fit a plane through the bow,
    // stern and both skids to keep the handles steady on a cross-slope.
    const cover = m.powder.value * support.runners
    const bow = snowDepth(x + dx, z + dz, cover)
    const stern = snowDepth(x - dx, z - dz, cover)
    const right = snowDepth(x - dz, z + dx, cover)
    const left = snowDepth(x + dz, z - dx, cover)
    const center = snowDepth(x, z, cover)
    const h = elevation(x, z) + 0.56 * center + 0.11 * (bow + stern + right + left)
    const pitch = Math.atan(
      (elevation(x + dx, z + dz) - elevation(x - dx, z - dz) + bow - stern) * 0.5,
    )
    const bank = Math.atan(
      (elevation(x - dz, z + dx) - elevation(x + dz, z - dx) + right - left) * 0.5,
    )
    const speed = Math.hypot(v.vx, v.vz)
    root.userData.new = true
    root.position.set(x, h + 0.022, z)
    root.rotation.set(
      pitch,
      -yaw,
      bank + Math.min(1, speed * 0.2) * 0.018 * Math.sin(now * 0.011),
      'YXZ',
    )
    shadow(v.id, x, h, z, 2.84, 3.55, yaw)
    root.userData.riders = v.riders
    root.userData.gliding = v.gliding
    const timber = v.cargo.every((o) => o.kind === 'bundle' && o.items.every((k) => k === 'wood'))
    // Logs lie lengthways and can be cinched into four-high stacks. Loose
    // goods fill the bed in staggered layers of nine, six, then a capstone.
    // Keep bundle parents intact for unloading and transfers to the hand.
    let n = 0
    for (const item of v.cargo) {
      const o = show(item, root, 0, 0.365, -0.444)
      if (item.kind === 'bundle' && timber) {
        for (const mesh of o.children) {
          mesh.position.set(((n % 4) - 1.5) * 0.263, 0.133 + Math.floor(n / 4) * 0.247, 0)
          mesh.scale.set(0.612, 0.612, 0.856)
          mesh.rotation.y = 0
          n++
        }
        continue
      }
      const count = item.kind === 'bundle' ? item.items.length : 1
      for (let i = 0; i < count; i++, n++) {
        const bottom = n < 9,
          middle = n < 15
        const x = bottom ? (((n + 1) % 3) - 1) * 0.332 : middle ? (n % 2 ? -0.166 : 0.166) : 0
        const z = middle ? (((Math.floor(bottom ? n / 3 : (n - 9) / 2) + 1) % 3) - 1) * 0.32 : 0
        const y = bottom ? 0 : middle ? 0.206 : 0.412
        if (item.kind === 'bundle') {
          const mesh = o.children[i]
          const kind = item.items[i]
          const [sx, sy, sz, height] = packing[kind]
          mesh.scale.set(sx, sy, sz)
          mesh.position.set(x, y + height, z)
          if (kind === 'ice') {
            // Lay the point flat inside a single cell on the bed.
            mesh.position.z += 0.13
            mesh.rotation.set(Math.PI / 2 - 0.21, 0, 0)
            continue
          }
          mesh.rotation.y =
            kind === 'stick'
              ? Math.PI * 0.5
              : kind === 'ore' || kind === 'stone'
                ? n * 2.4
                : (((n * 7) % 5) - 2) * 0.065
        } else {
          o.position.add(new T.Vector3(x, y, z))
          fitCargo(o, item)
        }
      }
    }
    const straps = root.children[1]
    straps.visible = timber && n > 0 && n % 4 === 0
    straps.scale.y = 0.247 * (n / 4)
    // Follow the actual load to the chest once the worker has accepted
    // it. Leave blocked items on the bed. No extra item copies are made.
    if (v.unloadedAt && root.userData.receipt !== v.unloadedAt) {
      const load = root.children.filter((o) => !o.visible && o.name.startsWith('cargo-')).reverse()
      load.forEach((o, i) => {
        scene.attach(o)
        o.userData.unload = {
          at: v.unloadedAt! + (i * 308) / load.length,
          from: o.position.clone(),
          size: o.scale.x,
        }
      })
      root.userData.receipt = v.unloadedAt
    }
  }
  function unloading(now: number) {
    for (const o of views.values()) {
      const flight = o.userData.unload
      if (!flight || o.visible) continue
      const f = clamp((now - flight.at) / 571, 0, 1)
      if (f >= 1) continue
      const rise = Math.sin(Math.PI * f)
      o.position.set(
        mix(flight.from.x, chest.x, f),
        mix(flight.from.y, 0.85, f) + 2.071 * rise,
        mix(flight.from.z, chest.z, f),
      )
      o.scale.setScalar(flight.size * (1 - 0.77 * f ** 4))
      o.rotation.x = 0.32 * rise
      o.visible = true
    }
  }
  const preview = new T.Group()
  const ghost = new T.MeshBasicMaterial({
    color: 0x7affdf,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  })
  const arrow = new T.ArrowHelper(
    new T.Vector3(0, 0, -1),
    new T.Vector3(0, 0.47, 0),
    3.37,
    0x6cffe0,
    0.49,
    0.54,
  )
  const fan = new T.Mesh(
    new T.RingGeometry(1.1, 4.2, 40, 1, Math.PI / 6, (Math.PI * 2) / 3),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      color: 0x5bffdc,
      side: T.DoubleSide,
    }),
  )
  fan.position.y = 0.094
  fan.rotation.x = -Math.PI / 2
  scene.add(preview)
  function previewPlacement(s: World, p: Elf) {
    const q = placement(p, s)
    const item = p.hand
    preview.visible = !!q && !!item && !!p.hp && live(s)
    if (!preview.visible || !q || !item) return
    if (preview.name !== item.kind) {
      preview.name = item.kind
      preview.clear()
      if (item.kind === 'fountain') fountain().kit(preview, ghost)
      else {
        const model =
          item.kind === 'barrel'
            ? 'Powder'
            : item.kind === 'sled'
              ? kits.sled
              : isDefense(item)
                ? kits[item.kind]
                : undefined
        if (!model) return
        const base = m.make(model, preview, 0, 0, 0, 1, ghost)
        base.castShadow = base.receiveShadow = false
      }
      if (item.kind === 'turret') {
        const gun = m.make('TurretGun', preview, 0, 0.69, 0, 1, ghost)
        gun.castShadow = gun.receiveShadow = false
        preview.add(arrow, fan)
      }
    }
    ghost.color.set(q.blocked ? 0xff4a39 : 0x55ffc3)
    arrow.setColor(ghost.color)
    fan.material.color.copy(ghost.color)
    preview.position.set(q.x, elevation(q.x, q.z) + snowDepth(q.x, q.z, m.powder.value) + 0.04, q.z)
    preview.rotation.y = -q.yaw
  }
  function defenses(s: World, now: number, viewer: Vec) {
    for (const b of s.barrels) {
      if (b.carrier) continue
      const o = get(b.id, 'ground-barrel', scene, (g) => m.make('Powder', g))
      o.position.set(b.x, elevation(b.x, b.z) + snowDepth(b.x, b.z, m.powder.value), b.z)
      shadow(b.id, b.x, o.position.y, b.z)
    }
    for (const d of s.defenses) {
      const o = get(d.id, d.hp ? 'placed-' + d.kind : 'broken', scene, (g) => {
        if (!d.hp) m.make('Broken', g, 0, 0, 0, d.kind === 'barricade' ? 1 : 0.52)
        else if (d.kind === 'fountain') g.userData.flow = fountain().place(g)
        else part(d, g)
      })
      o.position.set(d.x, elevation(d.x, d.z) + snowDepth(d.x, d.z, m.powder.value), d.z)
      o.rotation.set(0, -d.yaw, 0.073 * Math.sin(Math.PI * clamp((now - d.hitAt) / 220, 0, 1)))
      if (d.hp && d.kind === 'turret') {
        o.children[1].position.z = 0.227 * Math.sin(Math.PI * clamp((now - d.fireAt) / 220, 0, 1))
      }
      if (d.kind === 'trap') o.scale.y = d.fireAt && now - d.fireAt < tune.trapReset ? 0.36 : 1
      if (d.hp && d.kind === 'fountain') {
        const facing = Math.atan2(viewer.x - d.x, viewer.z - d.z) + d.yaw
        o.userData.flow(now, d.fireAt, facing)
      }
      shadow(d.id, d.x, o.position.y, d.z, d.kind === 'barricade' ? 3.52 : 1.62, 1.76, d.yaw)
    }
  }
  return {
    inHand,
    floorItems: snow,
    runner(id: number) {
      const g = views.get(id)
      return g?.visible && g.name === 'runner' ? g : undefined
    },
    grip: presents.grip,
    begin() {
      views.forEach((o) => (o.visible = false))
      shadows.forEach((o) => (o.visible = false))
      preview.visible = false
      paper.hide()
    },
    update(
      s: World,
      me: Elf,
      now: number,
      dt: number,
      delivered: (id: number, p: T.Vector3) => void,
    ) {
      // The camera moves to a composed final view, potentially through
      // player-built cover or a dropped kit. Keep the foreground clear.
      pile.visible = !s.drill && s.phase !== 'freedom'
      if (s.phase === 'freedom') return
      outputs(s, now)
      snow(s, now, me)
      for (const v of s.sleds) sled(v, dt, now)
      unloading(now)
      defenses(s, now, eye ?? me)
      previewPlacement(s, me)
      presents.update(s, me, now, dt, delivered, show)
      s.parked
        .filter((t) => !t.present)
        .slice(-45)
        .forEach((parcel, i) => {
          const a = ((i % 15) * Math.PI * 2) / 15 + 0.26 * Math.floor(i / 15)
          const radius = 2.008 + 0.171 * Math.cos(i * 19)
          const x = tree.x + radius * Math.sin(a),
            z = tree.z + radius * Math.cos(a)
          const o = show(
            parcel,
            scene,
            x,
            snowHeight(x, z) + 0.006 + 0.573 * Math.floor(i / 15),
            z,
            1.092,
            a,
          )
          delivered(parcel.id, o.position)
          shadow(parcel.id, x, 0, z)
        })
    },
    finish() {
      for (const [id, o] of views)
        if (!o.visible) {
          o.removeFromParent()
          views.delete(id)
        }
      for (const [id, o] of shadows)
        if (!o.visible) {
          o.removeFromParent()
          o.material.dispose()
          o.geometry.dispose()
          shadows.delete(id)
        }
    },
  }
}

// In-world twin of the HUD compass. The snow ring follows the current
// carrier's actual objective and also works on a dropped parcel.
export function marker(scene: T.Scene, beacon: T.Vector4, pack: PackedSnow) {
  const group = new T.Group()
  scene.add(group)
  // Both the ring and the glow face up. Use the contact shadow's
  // single-sided program so the first rescue doesn't compile a back pass.
  const mat = new T.MeshBasicMaterial({
    map: radial(['#fff1ae44', '#ffcc4866', '#ffc23bb5', '#ffcb3457', '#ffac2000']),
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const halo = new T.Mesh(new T.PlaneGeometry(3.8, 3.8), mat)
  halo.rotation.x = -Math.PI * 0.5
  group.add(halo)
  const gold = new T.MeshBasicMaterial({ color: 0xffc44c, transparent: true, depthWrite: false })
  const ring = new T.Mesh(new T.RingGeometry(0.99, 1.031, 56), gold)
  ring.rotation.x = -Math.PI * 0.5
  group.add(ring)
  const points = Array.from({ length: 7 }, () => glow(group, 0, 0, 0, 0.27, 0xffd439, 1))
  group.visible = false
  return (now: number, dest?: Vec & { radius?: number }) => {
    beacon.z = 0
    group.visible = !!dest
    if (!dest) return
    const { x, z } = dest
    const ground = elevation(x, z) + 0.074
    group.position.set(x, ground, z)
    const phase = now * 0.004
    const pulse = 0.5 + 0.5 * Math.sin(phase)
    mat.opacity = 0.69 + pulse * 0.3
    gold.opacity = 0.67 + pulse * 0.26
    const r = dist(tree, dest) < 0.005 ? 2.45 : dist(wrap, dest) < 0.005 ? 1.78 : 1.19
    const size = dest.radius ?? r * (1 + 0.074 * pulse)
    group.scale.set(size, 1, size)
    // A horizontal quad would float over a fallen elf or disappear
    // uphill. Let the snow shade the ring itself wherever drifts form.
    const drape =
      pack.value > 0 && !onDeck(x, z) && !onBridge(x, z) && !weakIce(x, z) && !indoors(dest)
    ring.visible = halo.visible = !drape
    if (drape) beacon.set(x, z, 1 / size, mat.opacity)
    points.forEach((p, i) => {
      const a = i * 2.228 + phase * 0.29
      const f = (phase * 0.21 + i * 0.147) % 1
      p.position.set(Math.cos(a) * 0.9, f * 1.53, Math.sin(a) * 0.9)
      if (drape) {
        const u = x + size * p.position.x,
          v = z + size * p.position.z
        p.position.y += snowHeight(u, v, pack.remaining(u, v)) + 0.074 - ground
      }
      p.material.opacity = Math.sin(f * Math.PI) * 1.47
    })
  }
}
