import { MathUtils, PerspectiveCamera, Plane, Vector3 } from 'three'
import { clamp, gap, type Vec } from './game/geometry.ts'
import { cabin, deck, mill, nearby, wrap } from './game/yard.ts'
import { elevation, onDeck } from './game/terrain.ts'
import { isDefense, isToy } from './game/items.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { clear } from './game/movement.ts'
import { lobbyOrigin } from './lobby.ts'

// Cut through foreground timber during a close fight in the narrow
// sled lane. Leave ordinary camera collision and the aiming ray alone.
export class ChaseCamera extends PerspectiveCamera {
  readonly wall = new Plane(new Vector3(0, 1, 0), this.far)
  hideCabin = false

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

export class Follow {
  camera = new ChaseCamera(54, 1, 0.055, 295)
  yaw = 0
  pitch = 0.166
  anchor = new Vector3()
  boom = 1
  reach = 7.02
  private lobbyDistance = 0
  private lobbySize = 0
  private width = 1280
  private height = 720
  private counter = 0
  private table = 0
  private hauling = 0
  private passing = 0
  private placing = 0
  private holdKit = 0
  reset(p: Vec & Partial<Elf>) {
    this.anchor.set(p.x, elevation(p.x, p.z) + (p.y ?? 0), p.z)
    this.yaw = p.yaw ?? 0
    this.pitch = 0.166
    this.boom = 1
    this.lobbyDistance = 0
    this.clearPortrait()
    this.reach = 7.02
    this.counter = this.table = 0
    this.hauling = 0
    this.passing = this.placing = this.holdKit = 0
  }
  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.clearPortrait()
    this.camera.aspect = w / h
    this.camera.fov = MathUtils.radToDeg(
      2 * Math.atan(0.506 * Math.max(1, 1.68 / this.camera.aspect)),
    )
    this.camera.updateProjectionMatrix()
  }
  private clearPortrait() {
    if (this.lobbySize) this.camera.clearViewOffset()
    this.lobbySize = 0
  }
  // Frame the crew in the open snow, out of the right-hand roster.
  // On phones the menu and letter stack below them (see client/day.css).
  private portrait(count: number, dt: number) {
    const { camera: c, width: w, height: h, yaw, pitch } = this
    const stacked = w <= 590
    const tall = w / h < 0.94
    const group = clamp((count - 2) / 4, 0, 1)
    const fit = stacked || tall ? 2.34 + group * 1.23 : 3.3 + group * 2.61
    if (this.lobbySize !== count) {
      this.lobbySize = count
      const rail = clamp(275 / w - 0.292, 0, 0.145)
      const x = stacked || tall ? 0 : group * 0.045 + rail * Math.min(1, count / 3)
      const y = stacked
        ? 0.5 - (60 + Math.min(0.325 * w, 0.2 * h)) / h
        : tall
          ? 0.195
          : Math.min(1, group * 1.32) * 0.079 + clamp((375 - h) * 0.00042, 0, 0.03)
      c.setViewOffset(w, h, w * x, h * y, w, h)
    }
    this.lobbyDistance = this.lobbyDistance
      ? MathUtils.lerp(this.lobbyDistance, fit, 1 - Math.exp(-dt * 12))
      : fit
    const radius = this.lobbyDistance * Math.cos(pitch)
    const dx = -Math.sin(yaw),
      dz = Math.cos(yaw)
    const { x, z } = lobbyOrigin
    const y = elevation(x, z)
    c.position.set(x + dx * radius, y + 1.3 + this.lobbyDistance * Math.sin(pitch), z + dz * radius)
    c.lookAt(x, y + 1.018 - group * 0.24, z)
    c.cutaway(lobbyOrigin, dx, dz, radius, radius, false)
    c.updateMatrixWorld()
  }
  update(p: Vec & Partial<Elf>, dt: number, people: Elf[] = [], santa?: Vec, state?: World) {
    if (state?.phase === 'waiting') return this.portrait(people.length, dt)
    this.clearPortrait()
    const { anchor: a, camera: c, yaw } = this
    const k = 1 - Math.exp(-dt * 19)
    a.x += (p.x - a.x) * k
    a.z += (p.z - a.z) * k
    a.y += (elevation(p.x, p.z) + (p.y ?? 0) - a.y) * (1 - Math.exp(-dt * 13))
    // Give the much taller boss headroom. Blend into the wide view
    // before the first wind-up, leaving the torch rings and feet in view.
    const battle = santa
      ? 1 - MathUtils.smoothstep(Math.hypot(p.x - santa.x, p.z - santa.z), 4.6, 15.2)
      : 0
    this.hauling += (Number(!!p.sled) - this.hauling) * (1 - Math.exp(-dt * 6.64))
    let extra = this.hauling * 0.923 + battle * 2.73
    let layers = 0
    let under = p.id
    // The carrier needs enough headroom for every hat in a stack.
    for (let i = 0; under && i < 5; i++) {
      const upper = people.find((other) => other.on === under)
      if (!upper) break
      extra += 2.395
      layers++
      under = upper.id
    }
    this.reach += (7.02 + extra - this.reach) * (1 - Math.exp(-dt * 6.5))
    // An elf standing directly behind a trap can completely hide the
    // preview. Look down along the same yaw while carrying a kit. Linger
    // briefly after setting it down so the new object stays in view.
    const kit = isDefense(p.hand) || p.hand?.kind === 'sled' || p.hand?.kind === 'barrel'
    // Stay under the roof at the workbench. Kits deploy out on the snow.
    if (kit && !p.sled && !p.on && !onDeck(p.x, p.z)) this.holdKit = 0.39
    else this.holdKit = p.hand || p.sled || p.on || !p.hp ? 0 : Math.max(0, this.holdKit - dt)
    const placing = this.holdKit > 0 ? 1 : 0
    this.placing += (placing - this.placing) * (1 - Math.exp(-dt * (placing ? 6.81 : 5.34)))
    if (this.placing < 0.0001) this.placing = 0
    // At the short chute a front-on view hides the toy behind the cap.
    // Ease into a shoulder shot below the eaves, looking back towards
    // the interaction point. The input and the crosshair still aim there.
    const mx = p.x - mill.x,
      mz = p.z - mill.z
    const distance = Math.hypot(mx, mz)
    const alignment = (mz * Math.cos(yaw) - mx * Math.sin(yaw)) / Math.max(0.01, distance)
    const close =
      extra > 0.012 || this.holdKit || p.y || mz < 0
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
      (isToy(p.hand) || (state.fold && state.fold.owner === p.id))
    ) {
      const x = p.x - wrap.x,
        z = p.z - wrap.z
      const r = Math.hypot(x, z)
      const facing = (z * Math.cos(yaw) - x * Math.sin(yaw)) / Math.max(0.01, r)
      folding =
        MathUtils.smoothstep(facing, 0.59, 0.992) * (1 - MathUtils.smoothstep(r, 2.41, 3.52))
    }
    this.table += (folding - this.table) * (1 - Math.exp(-dt * 6))
    // When two elves stop for a handoff, ease aside so the other
    // carrier and the parcel stay visible past the point of the hat.
    let pass = 0
    const still =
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
      // At pickup range a barrel can fit entirely behind the elf's coat.
      if (state && !p.sled)
        for (const b of state.barrels)
          if (!b.carrier && Math.hypot(b.x - p.x, b.z - p.z) < 3 && clear(p, b, undefined, state))
            shoulder(b, 1.84, 3)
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
    if (
      state &&
      (state.phase === 'working' || (state.phase === 'siege' && battle < 0.15)) &&
      p.hp &&
      !p.y &&
      !this.holdKit &&
      extra < 0.011
    ) {
      for (const q of state.enemies) {
        if (
          q.kind !== 'santa' &&
          q.hp &&
          Math.hypot(q.x - p.x, q.z - p.z) < 4.5 &&
          clear(p, q, undefined, state)
        )
          shoulder(q, 2.4, 4.5)
      }
    }
    const closeFight = !!state?.enemies.some(
      (q) => q.kind !== 'santa' && q.hp && Math.hypot(q.x - p.x, q.z - p.z) < 5,
    )
    const rate = closeFight && pass ? 8 : pass ? 5.38 : still ? 3.5 : 8
    this.passing += (pass - this.passing) * (1 - Math.exp(-dt * rate))
    if (Math.abs(this.passing) < 0.0001) this.passing = 0
    const side = this.passing * (1 - this.counter) * (1 - this.table)
    const zoom = Math.abs(side)
    // Raise the chase camera above the seat and favour the outside
    // runner. Line it back up on the narrow cabin approach.
    const open = Math.max(
      MathUtils.smoothstep(Math.abs(a.x + 6.4), 2.8, 6),
      MathUtils.smoothstep(Math.abs(a.z + 7), 11, 20),
    )
    const arc =
      -0.867 * this.table -
      0.607 * this.counter +
      0.56 * this.hauling * open +
      side * (closeFight ? 0.76 : 0.636)
    const ordinary =
      Math.max(
        this.pitch,
        0.11 * Math.min(1, layers * 0.4) - 0.18 * Math.max(0, 1 - layers * 0.4),
        -0.18 + 0.362 * battle,
      ) +
      zoom * (closeFight ? 0.185 : 0.108) +
      this.hauling * (0.324 + Math.max(0, 0.131 - this.pitch))
    const pitch = MathUtils.lerp(ordinary, Math.max(ordinary, 0.94), this.placing)
    const dx = -Math.sin(yaw + arc),
      dz = Math.cos(yaw + arc)
    // At the wrapping table shorten the vertical arm as well. A steep
    // mouse pitch should take us above the cap but still under the roof.
    const r = (this.reach - 2.46 * this.counter - 3.68 * this.table - zoom) * Math.cos(pitch),
      lift = MathUtils.lerp(
        this.reach * Math.sin(pitch),
        0.789 + 1.016 * Math.tanh((pitch - 0.09) * 5),
        this.table,
      )
    const obstacles = nearby(a.x + dx * r * 0.5, a.z + dz * r * 0.5, r * 0.5 + 1.36)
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
      if (h < surface + 0.21) {
        outside = Math.min(outside, limit)
        room = Math.min(room, limit)
        break
      }
      for (const b of obstacles) {
        const station = b.site === 'wrap' || b.site === 'chest'
        const ore = b.site?.startsWith('ore')
        if ((b.h < 1.8 && !station && !ore) || b.site === 'post' || b.site?.startsWith('forest'))
          continue
        const height = surface + b.h + (station ? 0.63 : ore ? 0.34 : 0)
        if (height < h - 0.25) continue
        const padding = b.site === 'tree' ? -0.28 : b.site === 'mill' ? 0.41 : 0.31
        const d = gap(q, b)
        if (d > padding + 0.777) continue
        const weight =
          (1 - MathUtils.smoothstep(d, padding, padding + 0.777)) *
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
    const y =
      2.46 +
      lift * b -
      0.2 * (1 - b) +
      battle * 0.531 +
      this.hauling * 0.475 +
      tight * (1.02 - 0.824 * this.table)
    c.position.set(a.x + dx * away, a.y + y, a.z + dz * away)
    c.cutaway(a, dx, dz, away, r * this.boom, (b - this.boom) * r > 0.001 || battle > 0.32)
    // Match the near-wall clip at the projecting lanterns and eaves.
    // This lets the lens pass their brackets without swinging the elf
    // into a steep overhead view while looking up from the porch.
    const porch = Math.max(Math.abs(c.position.x + 11.91) - 1.49, Math.abs(c.position.z + 3.55))
    const near = 0.055 + 1.112 * Math.max(tight, 1 - MathUtils.smoothstep(porch, 0.77, 1.7))
    if (c.near !== near) {
      c.near = near
      c.updateProjectionMatrix()
    }
    const tilt = clamp(
      Math.atan2(y - 0.75, away) -
        0.208 +
        tight * 0.045 +
        Math.min(0.068, extra * 0.012) -
        battle * 0.111 * (1 - tight) +
        this.hauling * 0.052,
      -0.27,
      1.464,
    )
    // At either end or behind the table the wall can drive the arm
    // almost to zero. Keep the wrapping surface in frame in this case.
    const angle = Math.atan2(
      c.position.y - (deck.h + 1.51),
      Math.hypot(c.position.x - wrap.x, c.position.z - wrap.z),
    )
    c.rotation.set(
      -MathUtils.lerp(tilt, angle, this.table * tight),
      -yaw -
        arc *
          (0.75 + 0.14 * this.hauling + 0.065 * zoom - (0.091 + 0.27 * tight * tight) * this.table),
      0,
      'YXZ',
    )
    c.updateMatrixWorld()
  }
}
