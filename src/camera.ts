import { beds, entry, indoors, loftScale, loftX, porchDoor } from './game/interior.ts'
import { isSaw, carried } from './game/cannon-body.ts'
import { saddleDrop } from './game/horse.ts'
import { horseSlots, riderSlot } from './game/mounts.ts'
import { hitchedSled } from './game/tow.ts'
import { draw, bowHeight, maxAngle } from './game/bow.ts'
import { MathUtils, PerspectiveCamera, Plane, Vector3 } from 'three'
import { clamp, diff, gap, type Vec } from './game/geometry.ts'
import {
  bowMat,
  cabin,
  deck,
  mill,
  nearby,
  paperMat,
  spawn,
  tableHeight,
  wrap,
} from './game/yard.ts'
import { timberById, timberTarget, logRise } from './game/timber.ts'
import { elevation, onDeck } from './game/terrain.ts'
import { elfSupport, snowCover, snowDepth } from './game/snowpack.ts'
import { snowHeight } from './snow.ts'
import { center as faceCenter } from './faces/geometry.ts'
import { isPriorityDrop, isPlaceable, isToy } from './game/items.ts'
import { facingOut, spawnYaw, type Elf } from './game/player.ts'
import { angelLinger, snowAngel } from './game/snow-angel.ts'
import { LobbyFrame } from './lobby.ts'
import { live, type World } from './game/world.ts'
import { clear } from './game/movement.ts'
import { slipPose } from './stride.ts'
import { freezing, nearbyHole } from './game/ice.ts'

// Cut through foreground timber during a close fight in the narrow
// sled lane. Leave ordinary camera collision and the aiming ray alone.
export class ChaseCamera extends PerspectiveCamera {
  readonly wall = new Plane(new Vector3(0, 1, 0), this.far)
  hideCabin = false
  // Only the rendered view and its bearings use this offset. Steering,
  // placement and the poses sent to teammates keep their original yaw.
  readonly freeLook = { active: false, yaw: 0, pitch: 0 }

  cutaway(a: Vec, dx: number, dz: number, away: number, clearance: number, active: boolean) {
    this.hideCabin = false
    if (!active) {
      this.wall.normal.set(0, 1, 0)
      this.wall.constant = this.far
      return
    }
    this.wall.normal.set(-dx, 0, -dz)
    this.wall.constant = dx * a.x + dz * a.z + clamp(clearance - 0.47, 0.041, 1.17)
    // The closed cabin has an opaque roof. Remove it as a unit when
    // the camera arm crosses the eaves, keeping the deck floor intact.
    for (let k = 1; k <= 16; k++) {
      const x = a.x + (dx * away * k) / 16,
        z = a.z + (dz * away * k) / 16
      if (Math.abs(x - cabin.x) < 4.41 && Math.abs(z - cabin.z) < 4.72) {
        this.hideCabin = true
        break
      }
    }
  }
}

export const defaultPitch = 0.166
const rimSamples = [0.82, 1.27, 1.72, 2.47, 3.35, 4.3, 5.25, 6.2, 7.02]
const lobbyYaw = spawnYaw(spawn[0])
const millPadding = 0.41
const feather = 0.777
const maxClearance = millPadding + feather
export class Follow {
  camera = new ChaseCamera(54, 1, 0.055, 295)
  yaw = 0
  pitch = defaultPitch
  anchor = new Vector3()
  boom = 1
  reach = 7.02
  private archery = 0
  private tension = 0
  private lobby?: LobbyFrame
  private approach?: {
    offset: Vector3
    turn: number
    pull: number
    age: number
  }
  private counter = 0
  private table = 0
  private hauling = 0
  private driving = 0
  private riding = 0
  private towing = 0
  private crosswise = 0
  private passing = 0
  private harvesting = 0
  private placing = 0
  private angel = 0
  private bankPitch = -0.38
  private holdKit = 0
  orbit(yaw: number, pitch: number) {
    const view = this.camera.freeLook
    view.yaw = diff(view.yaw + yaw, 0)
    view.pitch = clamp(this.pitch + view.pitch + pitch, -0.38, 0.94) - this.pitch
  }
  reset(p: Vec & Partial<Elf>, startingShift = false) {
    Object.assign(this.camera.freeLook, { active: false, yaw: 0, pitch: 0 })
    const start = new Vector3(p.x, elevation(p.x, p.z) + (p.y ?? 0), p.z)
    this.approach = undefined
    this.yaw = p.yaw ?? 0
    this.pitch = defaultPitch
    if (startingShift && this.lobby) {
      // Take the exact last frame, even if the crew was still gathering.
      this.approach = {
        offset: this.anchor.clone().sub(start),
        turn: diff(lobbyYaw, this.yaw),
        pull: this.lobby.pull.value,
        age: 0,
      }
    } else this.boom = 1
    this.anchor.copy(start)
    this.lobby = undefined
    this.reach = 7.02
    this.bankPitch = -0.38
    this.archery = this.tension = 0
    this.counter = this.table = 0
    this.hauling = this.driving = this.crosswise = 0
    this.riding = this.towing = 0
    this.passing = this.placing = this.holdKit = this.harvesting = this.angel = 0
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.filmOffset = 0
    this.camera.fov = MathUtils.radToDeg(
      2 * Math.atan(0.506 * Math.max(1, 1.68 / this.camera.aspect)),
    )
    this.camera.updateProjectionMatrix()
  }
  update(
    p: Vec & Partial<Elf>,
    dt: number,
    people: Elf[] = [],
    santa?: Vec,
    state?: World,
    reducedMotion = false,
  ) {
    const c = this.camera
    let { anchor: a, yaw } = this
    const view = c.freeLook
    if (!view.active && (view.yaw || view.pitch)) {
      const decay = reducedMotion ? 0 : Math.exp(-dt * 14)
      view.yaw *= decay
      view.pitch *= decay
      if (Math.abs(view.yaw) + Math.abs(view.pitch) < 0.001) view.yaw = view.pitch = 0
    }
    yaw += view.yaw
    const k = 1 - Math.exp(-dt * 19)
    if (indoors(p)) {
      // Follow every step, stopping at the threshold so the elf can
      // walk out beneath the camera. In bed, follow the sleeper.
      const bed = p.sleepRound && p.i !== undefined ? beds[p.i] : undefined
      const x = bed ? loftX + bed.pillowX / loftScale : p.x
      const follow = reducedMotion || !indoors(a) ? 1 : k
      a.x += (x - a.x) * follow
      a.z += (Math.min(entry.z, p.z) - a.z) * follow

      // Keep the lens beneath the ridge. Shift the projection to follow
      // the last steps under the eaves without rotating the walking axes.
      const tilt = 0.287
      const half = Math.max(0.382, 0.414 / c.aspect)
      const across = (a.x - loftX) * loftScale
      const track = 1.42 * Math.tanh(across / 1.42)
      const back = 14.1 + 0.64 * (a.z - entry.z) * loftScale
      const depth = (back - a.z * loftScale) * Math.cos(tilt) + (5.36 - 1.2) * Math.sin(tilt)
      c.filmOffset = (c.getFilmWidth() * (across - track)) / depth
      c.position.set(loftX + track / loftScale, 5.36 / loftScale, back / loftScale)
      c.rotation.set(-tilt, 0, 0)
      c.fov = MathUtils.radToDeg(2 * Math.atan(half))
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
      return
    }
    if (c.filmOffset) {
      c.filmOffset = 0
      c.updateProjectionMatrix()
    }
    // Looking down the runners should line up with W. Anchor the boom
    // over the bed so the handle arc doesn't swing the camera out wide.
    // Keep a failed one-elf heave in the normal side view. The camera
    // only pulls back once the crew actually lifts the timbers.
    const load = p.id ? carried(state, p.id) : undefined
    const carrying = load && load.liftedAt !== null ? load : undefined
    // The blade passes through the trunk. Keep the boom centred on the
    // cut instead of pushing the camera into the tree with the saw.
    const cut =
      carrying && isSaw(carrying) && carrying.stroke?.release
        ? timberById.get(carrying.stroke.site)
        : undefined
    const slot = p.horse && p.id && state ? riderSlot(state, p.id) : 'horse'
    const mount = p.horse && state ? state[slot] : undefined
    const focus =
      cut ||
      carrying?.motion ||
      mount?.motion ||
      (p.sled && state?.sleds.find((v) => v.id === p.sled)) ||
      p
    // Frame the runner tips and rear seat above the driving controls.
    // Return to the rider's shoulder for the bow's aiming ray.
    const sled = mount && state && hitchedSled(state, slot)
    const towing = !!(sled && p.hand?.kind !== 'bow')
    this.towing += (Number(towing) - this.towing) * (1 - Math.exp(-dt * 6.5))
    const center = towing ? 0.44 * this.towing : 0
    a.x += (MathUtils.lerp(focus.x, sled?.x ?? focus.x, center) - a.x) * k
    a.z += (MathUtils.lerp(focus.z, sled?.z ?? focus.z, center) - a.z) * k
    const support = state && !p.sled && !p.horse ? logRise(state, p) : 0
    // Follow part of the drop so the heels and cape stay above the prompt.
    const seated =
      state && p.id && freezing(state, p.id) ? 1 : p.slip && state ? slipPose(p, state.now).down : 0
    const cover = state ? snowCover(state) : 0
    const depth = snowDepth(focus.x, focus.z, cover)
    const float = depth ? elfSupport(!!p.footwear, !!p.sled, !!p.horse) : 0
    // Look over the lip even when an elf is face deep. Leave the aiming
    // camera at shoulder height, and don't raise the world obstacles.
    const rise = depth * Math.max(float, 0.36 * (1 - this.archery))
    const bed = elevation(focus.x, focus.z) + (p.y ?? 0) - 0.39 * seated
    const height = bed + Math.max(support, rise)
    if (this.approach?.age === 0) {
      // The lineup is framed at ground level. Include the starting snow
      // in the dolly so it cannot lift the lens before the turn begins.
      this.approach.offset.y += a.y - height
      a.y = height
    }
    a.y += (height - 0.93 * this.towing - a.y) * (1 - Math.exp(-dt * 13))
    let pull = 0
    if (state?.phase === 'waiting' && people.length) {
      const line = (this.lobby ??= new LobbyFrame())
      line.update(people, dt, reducedMotion)
      const x = line.x.value,
        z = line.z.value
      a.set(x, elevation(x, z), z)
      pull = line.pull.value
      // Only the size of the lineup changes the view. Keep movement
      // aligned with the same fixed camera for every seat.
      yaw = this.yaw = lobbyYaw
      this.pitch = defaultPitch
    } else if (this.approach) {
      // Dolly towards the moving chase camera, so a player can run or
      // steer immediately without cutting the turn short.
      const from = this.approach
      from.age += dt
      const weight = 1 - MathUtils.smootherstep(from.age, 0, 0.92 + 0.05 * from.pull)
      a = a.clone().addScaledVector(from.offset, weight)
      yaw += from.turn * weight
      pull = from.pull * weight
      if (!weight) this.approach = undefined
    }
    // Give the much taller boss headroom. Blend into the wide view
    // before the first wind-up, leaving the torch rings and feet in view.
    const battle = santa
      ? 1 - MathUtils.smoothstep(Math.hypot(p.x - santa.x, p.z - santa.z), 4.6, 15.2)
      : 0
    // Only two elves flank a present. Keep the tree above the bow in
    // their forward view, while still lifting over it on a sideways turn.
    const haul = carrying
      ? isSaw(carrying)
        ? 0.72
        : 'toys' in carrying
          ? 0.23
          : 1.31
      : Number(!!p.sled)
    this.hauling += (haul - this.hauling) * (1 - Math.exp(-dt * 6.64))
    // Keep the wide framing of the sled, but allow a glance up to the horizon.
    this.driving += ((view.active ? 0 : haul) - this.driving) * (1 - Math.exp(-dt * 6.64))
    // The saddle already lifts the camera above the path. Keep the horizon
    // in sight at a gallop and let the passenger look around the driver.
    this.riding += (Number(!!p.horse) - this.riding) * (1 - Math.exp(-dt * 7.6))
    // When pulling across the barrel, ease above the iron so the
    // carrier on the far rope stays visible without rotating the view.
    let across = carrying
      ? MathUtils.smoothstep(Math.abs(Math.sin(yaw - carrying.motion.yaw)), 0.19, 0.79)
      : 0
    if (carrying && isSaw(carrying)) {
      // Look over the workshop eaves in the lane. Once clear, a saw is
      // low enough to see both elves while keeping the trunk in view.
      const fromDeck = Math.max(
        deck.left - a.x,
        a.x - deck.right,
        deck.north - a.z,
        a.z - deck.south,
      )
      across *= MathUtils.lerp(1, 0.29, MathUtils.smoothstep(fromDeck, 4, 8))
    }
    this.crosswise += (across - this.crosswise) * (1 - Math.exp(-dt * 5.4))
    const alongHorse = mount ? MathUtils.smoothstep(Math.cos(yaw - mount.motion.yaw), 0.32, 1) : 0
    let extra = this.hauling * 0.923 + this.riding * 0.88 + this.towing * 2.75 + battle * 2.73
    let layers = 0
    let under = p.id
    // The carrier needs enough headroom for every hat in a stack.
    for (let i = 0; under && i < people.length - 1; i++) {
      const upper = people.find((other) => other.on === under)
      if (!upper) break
      extra += layers < 5 ? 2.395 : 2.95
      layers++
      under = upper.id
    }
    this.reach += (7.02 + extra - this.reach) * (1 - Math.exp(-dt * 6.5))
    // An elf standing directly behind a trap can completely hide the
    // preview. Look down along the same yaw while carrying a kit. Linger
    // briefly after setting it down so the new object stays in view.
    const atDoor = facingOut(p)
    const kit = !atDoor && isPlaceable(p.hand)
    // Stay under the roof at the workbench. Kits deploy out on the snow.
    if (kit && !p.sled && !p.horse && !p.on && !onDeck(p.x, p.z)) this.holdKit = 0.39
    else this.holdKit = p.hand || p.sled || p.on || !p.hp ? 0 : Math.max(0, this.holdKit - dt)
    // At the short chute a front-on view hides the toy behind the cap.
    // Ease into a shoulder shot below the eaves, looking back towards
    // the interaction point. The input and the crosshair still aim there.
    const mx = p.x - mill.x,
      mz = p.z - mill.z
    const distance = Math.hypot(mx, mz)
    const alignment = (mz * Math.cos(yaw) - mx * Math.sin(yaw)) / Math.max(0.01, distance)
    const close =
      this.lobby || extra > 0.012 || this.holdKit || p.y || mz < 0
        ? 0
        : MathUtils.smoothstep(alignment, 0.55, 0.99) *
          (1 - MathUtils.smoothstep(distance, 2, 4.15))
    this.counter += (close - this.counter) * (1 - Math.exp(-dt * 6))
    // When you're working the wrapping table, look over the shoulder
    // past the brim and up the face of the parcel. Never take control of
    // a bystander's camera just because someone else starts a fold.
    let folding = 0
    if (
      state?.phase === 'working' &&
      p.hp &&
      !p.y &&
      extra < 0.012 &&
      (isToy(p.hand) || state.fold?.owner === p.id || state.tying?.owner === p.id)
    ) {
      const focus = (spot: Vec) => {
        const x = p.x - spot.x,
          z = p.z - spot.z
        const r = Math.hypot(x, z)
        const facing = (z * Math.cos(yaw) - x * Math.sin(yaw)) / Math.max(0.01, r)
        return MathUtils.smoothstep(facing, 0.59, 0.992) * (1 - MathUtils.smoothstep(r, 2.41, 3.52))
      }
      folding = focus(wrap)
      if (state.owned.includes('ribbon'))
        folding = Math.max(folding, focus(paperMat), focus(bowMat))
    }
    this.table += (folding - this.table) * (1 - Math.exp(-dt * 6))
    // When two elves stop for a handoff, ease aside so the other
    // carrier and the parcel stay visible past the point of the hat.
    let pass = 0
    const still =
      !this.lobby &&
      !santa &&
      !this.holdKit &&
      !p.hand &&
      !p.y &&
      p.hp &&
      extra < 0.011 &&
      Math.hypot(p.vx ?? 0, p.vz ?? 0) < 0.65
    const shoulder = (q: Vec, near: number, far: number) => {
      const dx = q.x - p.x,
        dz = q.z - p.z,
        d = Math.hypot(dx, dz)
      if (d > far) return
      const front = dx * Math.sin(yaw) - dz * Math.cos(yaw)
      const across = dx * Math.cos(yaw) + dz * Math.sin(yaw)
      const bearing = Math.atan2(across, front)
      const weight =
        (1 - MathUtils.smoothstep(d, near, far)) *
        (1 - MathUtils.smoothstep(Math.abs(bearing), 0.04, 0.745))
      // Keep this shoulder through small corrections or a second target.
      const sign =
        Math.abs(this.passing) > 0.04 ? Math.sign(this.passing) : bearing < -0.04 ? 1 : -1
      if (weight > Math.abs(pass)) pass = sign * weight
    }
    if (still) {
      if (state)
        for (const key of horseSlots) {
          const m = state[key]?.motion
          const trailer = m && hitchedSled(state, key)
          if (m && trailer)
            shoulder({ x: (m.x + trailer.x) / 2, z: (m.z + trailer.z) / 2 }, 1.7, 2.45)
        }
      // At pickup range a barrel can fit entirely behind the elf's coat.
      if (state && !p.sled)
        for (const b of state.barrels)
          if (!b.carrier && Math.hypot(b.x - p.x, b.z - p.z) < 3 && clear(p, b, undefined, state))
            shoulder(b, 1.84, 3)
      // Reveal the blade beyond the elf's coat at the near handle.
      if (state && !p.sled)
        for (const id in state.saws) {
          const saw = state.saws[id]
          if (saw.liftedAt === null) shoulder(saw.motion, 2.04, 3.25)
        }
      for (const q of people) {
        if (
          q.id === p.id ||
          !q.connected ||
          q.y ||
          q.on ||
          q.sled ||
          !q.hp ||
          !q.hand ||
          Math.hypot(q.vx, q.vz) > 1.4
        )
          continue
        shoulder(q, 1.7, 2.6)
      }
    }
    // At melee distance a pointed cap can hide a bite or raised arm.
    // Ease out to the same shoulder as a handoff before the first hit.
    // The mouse still controls yaw and the sweep keeps its original aim.
    let harvesting = 0
    if (
      state &&
      (state.phase === 'working' ||
        state.phase === 'clearing' ||
        (state.phase === 'siege' && battle < 0.15)) &&
      p.hp &&
      !p.y &&
      !this.holdKit &&
      extra < 0.011
    ) {
      // See into the open box past the brim of the packing elf's hat.
      if (!load && (!p.hand || isToy(p.hand)))
        for (const id in state.presents) shoulder(state.presents[id].motion, 2.15, 3.3)
      // Keep the exposed water visible past the hat, even after a rescue.
      const hole = nearbyHole(state, p)
      if (hole) shoulder(hole, 2.1, 4)
      for (const d of state.defenses)
        if (
          d.kind === 'fountain' &&
          d.hp &&
          Math.hypot(d.x - p.x, d.z - p.z) < 3.7 &&
          clear(p, d, undefined, state, d.id)
        )
          shoulder(d, 2.4, 3.7)
      for (const q of state.enemies) {
        if (
          q.kind !== 'santa' &&
          q.hp &&
          Math.hypot(q.x - p.x, q.z - p.z) < 4.5 &&
          clear(p, q, undefined, state)
        )
          shoulder(q, 2.4, 4.5)
      }
      // Follow a fallen animal down to the snow and keep the pickups
      // visible past the elf's hat and the weapon in the right hand.
      if (!state.drill && !pass) {
        for (const body of state.corpses)
          if (
            body.kind !== 'minion' &&
            (body.kind !== 'crow' || state.now >= body.at + body.duration) &&
            Math.hypot(body.x - p.x, body.z - p.z) < 4 &&
            clear(p, body, undefined, state)
          )
            shoulder(body, 2.45, 4)
        for (const d of state.dropped)
          if (
            Math.hypot(d.x - p.x, d.z - p.z) < 3.25 &&
            isPriorityDrop(d.item) &&
            clear(p, d, undefined, state)
          )
            shoulder(d, 1.95, 3.25)
        harvesting = Math.abs(pass)
      }
    }
    // A pickup on the snow needs a little of the downward view used for traps.
    const placing = view.active ? 0 : this.holdKit > 0 ? 1 : harvesting * 0.53
    this.placing += (placing - this.placing) * (1 - Math.exp(-dt * (placing ? 6.81 : 5.34)))
    if (this.placing < 0.0001) this.placing = 0
    // The pointed cap otherwise hides the wedge at normal axe range.
    // Ease over one shoulder while aiming, then follow the tipping crown.
    // When the redwood tips towards the lens, ease round the stump so
    // both cutters and the landing stay visible past the falling trunk.
    if (state && carrying && isSaw(carrying) && carrying.stroke) {
      const tree = state.timber[carrying.stroke.site]
      const fall = tree?.fall
      if (tree?.strokes && fall && state.now < fall.impact + 160) {
        const turn = diff(fall.yaw + Math.PI, yaw)
        const side = Math.abs(this.passing) > 0.05 ? Math.sign(this.passing) : turn > 0 ? -1 : 1
        pass = side * (1 - MathUtils.smoothstep(Math.abs(turn), 0.12, 0.87))
      }
    }
    if (state && p.hp && p.hand?.kind === 'axe' && !p.sled && !p.on && !p.y && !pass) {
      // Query standing trees from the local obstacle bin. After the split
      // the player can be many metres from the stump, beside the log.
      for (const { site: id } of nearby(p.x, p.z)) {
        if (!id || state.patches[id] === 0 || state.timber[id]?.fall) continue
        const site = timberById.get(id)
        if (site) shoulder(site, 2.28, 3.54)
      }
      for (const id in state.timber) {
        const fall = state.timber[id].fall
        if (!fall || !state.patches[id]) continue
        const site = timberById.get(id)!
        const target = timberTarget(state, site, p, yaw, 3.54)
        if (target || state.now < fall.impact) shoulder(target ?? site, 2.28, 3.54)
      }
      harvesting = Math.abs(pass)
    }
    this.harvesting += (harvesting - this.harvesting) * (1 - Math.exp(-dt * 5.12))
    const closeFight = !!state?.enemies.some(
      (q) => q.kind !== 'santa' && q.hp && Math.hypot(q.x - p.x, q.z - p.z) < 5,
    )
    const rate = closeFight && pass ? 8 : pass ? 5.38 : still ? 3.5 : 8
    this.passing += (pass - this.passing) * (1 - Math.exp(-dt * rate))
    if (Math.abs(this.passing) < 0.0001) this.passing = 0
    const side = this.passing * (1 - this.counter) * (1 - this.table)
    const zoom = Math.abs(side)
    const bow = !atDoor && p.hand?.kind === 'bow' && p.hp && state && !p.pushing
    this.archery += ((bow ? 1 : 0) - this.archery) * (1 - Math.exp(-dt * 9))
    if (this.archery < 0.0001) this.archery = 0
    const tension = bow && p.drawing ? draw({ drawing: p.drawing }, state.now) : 0
    this.tension += (tension - this.tension) * (1 - Math.exp(-dt * (tension ? 16 : 6)))
    const raised = this.archery * MathUtils.smoothstep(p.angle ?? 0, 0.3, maxAngle)
    const arc = MathUtils.lerp(
      -0.867 * this.table -
        0.607 * this.counter +
        side * (closeFight ? 0.76 : 0.636 + 0.28 * this.harvesting),
      -0.56,
      this.archery,
    )
    // Look down over the wings and linger long enough to crawl clear.
    // Keep the player's own aim and the shared lobby framing intact.
    const angel = !reducedMotion && state && live(state) && snowAngel(p, state.now, angelLinger)
    this.angel = MathUtils.damp(this.angel, angel ? 1 : 0, 4.2, dt)
    const overhead = MathUtils.smoothstep(this.angel, 0, 1)
    const elevationAngle = MathUtils.lerp(this.pitch + view.pitch, 1.055, overhead)
    const dx = -Math.sin(yaw + arc),
      dz = Math.cos(yaw + arc)
    // A drift beside a trunk can sit on another 40 cm of windblown snow.
    // Sight over the rim of the boot trench before the normal boom sweep.
    // Ease back down once past the mound, without changing bow aim.
    let rim = -0.38
    // The elf can already be on bare ground with the crest still between
    // their face and the lens. Sample the whole arm, including on the way out.
    const wading =
      cover && p.hp && !p.on && !p.footwear && !p.sled && !p.horse && !bow && !this.lobby
    if (wading) {
      const face = bed + Math.max(support, depth * float) + faceCenter
      let slope = -1
      for (const d of rimSamples) {
        const top = snowHeight(focus.x + d * dx, focus.z + d * dz, cover)
        slope = Math.max(slope, (top + 0.22 - face) / d)
      }
      // The camera arm already starts higher than the face.
      const offset = (a.y + 2.46 - face) / this.reach
      rim = clamp(Math.atan(slope) - offset, -0.38, 0.74)
    }
    this.bankPitch = MathUtils.damp(this.bankPitch, rim, rim > this.bankPitch ? 15 : 6, dt)
    const ordinary =
      Math.max(
        elevationAngle,
        this.bankPitch,
        0.11 * Math.min(1, layers * 0.4) - 0.38 * Math.max(0, 1 - layers * 0.4),
        -0.38 + 0.562 * battle,
      ) +
      zoom * (closeFight ? 0.185 : 0.108) +
      this.driving * (0.324 + Math.max(0, 0.131 - elevationAngle)) +
      this.riding * alongHorse * 0.151 +
      this.towing * 0.115
    const overBarrel = MathUtils.lerp(ordinary, Math.max(ordinary, 1.16), this.crosswise)
    const pitch = MathUtils.lerp(
      MathUtils.lerp(overBarrel, Math.max(ordinary, 0.94), this.placing),
      Math.max(-0.42, this.pitch),
      this.archery,
    )
    // Lift with the pullback so the low sun and roofline stay in frame.
    const reach = MathUtils.lerp(
      this.reach + pull - this.harvesting * 1.29 - 2.6 * overhead,
      4.85 - 1.15 * this.tension,
      this.archery,
    )
    // At the wrapping table shorten the vertical arm as well. A steep
    // mouse pitch should take us above the cap but still under the roof.
    const r = (reach - 2.46 * this.counter - 3.68 * this.table - zoom) * Math.cos(pitch),
      lift = MathUtils.lerp(
        reach * Math.sin(pitch) + 0.22 * pull,
        0.789 + 1.016 * Math.tanh((pitch - 0.09) * 5),
        this.table,
      )
    let room = 1,
      outside = 1
    // Keep a second clearance for surfaces that cannot be cut away.
    // Headroom blends in with the boss view before reaching the wall.
    const span = Math.min(1, (8.24 * MathUtils.smoothstep(battle, 0.09, 0.83)) / r)
    // Feather the clearance as the camera swings past a corner. The
    // outer part of the margin starts drawing the arm in before its
    // inner part is reached. A wall parallel to travel stays put.
    for (let i = 1; i <= 42; i++) {
      const f = i / 42
      const limit = Math.max(0.008, (i - 1) / 42)
      if (limit >= Math.max(room, span)) break
      const q = { x: a.x + r * dx * f, z: a.z + r * dz * f }
      const h = a.y + 1.06 + (1.27 + lift) * f
      const surface = elevation(q.x, q.z)
      // The rim pitch clears soft snow on foot. Testing it again along
      // the lower chest ray would collapse the boom to the trench edge.
      const bank =
        cover && !wading ? snowDepth(q.x, q.z, cover) * MathUtils.smoothstep(r * f, 0.42, 1.42) : 0
      if (h < surface + bank + 0.21) {
        outside = Math.min(outside, limit)
        room = Math.min(room, limit)
        break
      }
      // Query the padded bin at each sample. A single query around a long
      // boom (Santa or stacked elves) exceeds the six-metre bin margin
      // and would scan every obstacle in the valley up to 42 times.
      for (const b of nearby(q.x, q.z)) {
        if (Math.abs(b.x - q.x) > b.w + maxClearance || Math.abs(b.z - q.z) > b.d + maxClearance)
          continue
        if (b.site && (b.site === cut?.id || state?.timber[b.site]?.fall)) continue
        const station = b.site === 'wrap' || b.site === 'chest' || b.site === 'kitchen'
        const ore = b.site?.startsWith('ore')
        if ((b.h < 1.8 && !station && !ore) || b.site === 'post' || b.site?.startsWith('forest'))
          continue
        const height = surface + b.h + (station ? 0.63 : ore ? 0.34 : 0)
        if (height < h - 0.25) continue
        const padding = b.site === 'tree' ? -0.28 : b.site === 'mill' ? millPadding : 0.31
        const d = gap(q, b)
        if (d > padding + feather) continue
        const weight =
          (1 - MathUtils.smoothstep(d, padding, padding + feather)) *
          MathUtils.smoothstep(gap(a, b) - d, 0, 0.213) *
          MathUtils.smoothstep(height - h, -0.25, 0)
        const allowed = 1 - weight * (1 - limit)
        room = Math.min(room, allowed)
        if (
          b.site !== 'cabin' &&
          (b.x < deck.left || b.x > deck.right || b.z < deck.north || b.z > deck.south)
        )
          outside = Math.min(outside, allowed)
      }
    }
    this.boom = Math.min(room, this.boom + dt * 1.95)
    // At the wall, rise over the shoulders. The small forward bias
    // clears deep window frames even with the camera pitched up.
    const b = Math.max(this.boom, Math.min(outside, span))
    const away = r * b - 0.093 * (1 - MathUtils.smoothstep(r * b, 0, 1.4))
    const tight = 1 - MathUtils.smoothstep(r * b, 1.33, 3.32)
    let y =
      2.46 +
      lift * b -
      0.42 * raised * b -
      0.2 * (1 - b) +
      battle * 0.531 +
      this.hauling * 0.475 +
      tight * (1.02 - 0.824 * this.table)
    const x = a.x + dx * away,
      z = a.z + dz * away
    // On a fast turn the damped pitch can lag a newly revealed bank.
    if (wading) y = Math.max(y, snowHeight(x, z, cover) + 0.25 - a.y)
    c.position.set(x, a.y + y, z)
    c.cutaway(a, dx, dz, away, r * this.boom, (b - this.boom) * r > 0.001 || battle > 0.32)
    // Match the near-wall clip at the projecting lanterns and eaves.
    // This lets the lens pass their brackets without swinging the elf
    // into a steep overhead view while looking up from the porch.
    const porch = Math.max(
      Math.abs(c.position.x - porchDoor.x) - 1.49,
      Math.abs(c.position.z + 3.55),
    )
    const near = 0.055 + 1.112 * Math.max(tight, 1 - MathUtils.smoothstep(porch, 0.77, 1.7))
    if (c.near !== near) {
      c.near = near
      c.updateProjectionMatrix()
    }
    const tilt = clamp(
      Math.atan2(y - 0.75, away) -
        0.208 +
        overhead * 0.128 +
        tight * 0.045 +
        Math.min(0.068, extra * 0.012) -
        battle * 0.111 * (1 - tight) +
        this.hauling * 0.148 +
        this.riding * 0.195 +
        this.towing * 0.079,
      -0.27,
      1.464,
    )
    // At either end or behind the table the wall can drive the arm
    // almost to zero. Keep the wrapping surface in frame in this case.
    const angle = Math.atan2(
      c.position.y - (deck.h + tableHeight + 0.37),
      Math.hypot(c.position.x - wrap.x, c.position.z - wrap.z),
    )
    c.rotation.set(
      MathUtils.lerp(
        -MathUtils.lerp(tilt, angle, this.table * tight),
        Math.atan2(
          Math.sin(p.angle ?? 0) * 6 + bowHeight - (p.horse ? saddleDrop : 0) - y,
          away * 0.86 + 6 * Math.cos(p.angle ?? 0),
        ) -
          0.025 -
          0.34 * raised,
        this.archery,
      ),
      // The open snow is slightly right of center between letter and roster.
      -yaw +
        Math.min(0.031, 0.012 * pull) -
        arc *
          MathUtils.lerp(
            0.75 + 0.065 * zoom - (0.091 + 0.27 * tight * tight) * this.table,
            0.32,
            this.archery,
          ),
      0,
      'YXZ',
    )
    c.updateMatrixWorld()
  }
}
