import { cabinElfScale, indoors } from './game/interior.ts'
import { longbow } from './archery.ts'
import type { Arrow } from './game/bow.ts'
import { buildFace, fittedCap, type FaceStyle } from './faces/rig.ts'
import { cloth, winterWool } from './cloth.ts'
import { trailShadow } from './groundlight.ts'
import { crownMount } from './crown.ts'
import { skiPart } from './ski-art.ts'
import { coldBreath } from './frost.ts'
import { cocoaMug } from './fountain.ts'
import type { Handhold } from './cannon-view.ts'
import { forInstances } from './scene-draw.ts'
import { bladeTrail } from './blade.ts'
import { swings, quickBlade } from './game/duel.ts'
import { dodgePose, guardPose, raiseGuard, riderHop, rollFrame, rollLoad } from './defense.ts'
import { chin } from './faces/geometry.ts'
import { snowballWindup, throwWindup } from './game/damage.ts'
import { rackDelay, type Spread } from './game/shotgun.ts'
import * as T from 'three'
import { Models, contact, type Model, mix } from './models.ts'
import { bearing, clamp, diff, dist } from './game/geometry.ts'
import { gallop, saddleDrop, saddleHeight, seatOffset } from './game/horse.ts'
import { saddleLoad } from './game/drops.ts'
import { tune } from './game/rules.ts'
import { bowMat, mill, paperMat, tableHeight, wrap } from './game/yard.ts'
import type { TableJob, World } from './game/world.ts'
import { bridge, elevation, onBridge, onDeck, pond } from './game/terrain.ts'
import { onIce, type IceHole } from './game/ice.ts'
import { snowHeight } from './snow.ts'
import { elfSupport, snowDepth, wading } from './game/snowpack.ts'
import type { SnowPaths } from './game/snow-paths.ts'
import { isHandheldGear, isPlaceable, isToy, type Item } from './game/items.ts'
import { facingOut, lastBite, playingRecorder, type Elf } from './game/player.ts'
import { snowAngel } from './game/snow-angel.ts'
import { defaults } from './game/profile.ts'
import { angelPose, bootPose, slipPose, stepLength, wandDance } from './stride.ts'
const V = T.Vector3
const leaps = [0, 0.457, 0.731, 0.27, 0.68, 1.09, 0.16, 0.85, 0.35, 0.58]
const down = new V(0, -1, 0)
const up = new V(0, 1, 0)
const clasp = new V(0, 1.136, 0.14)
const toe = new V(0, -0.1, -0.12)
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed)

function segment(mesh: Model, a: T.Vector3, b: T.Vector3, length: number) {
  const dir = b.clone().sub(a)
  mesh.position.copy(a)
  mesh.scale.y = dir.length() / length
  mesh.quaternion.setFromUnitVectors(down, dir.normalize())
}
// Two segment IK with a preferred bend plane. Feet end exactly at the snow
// and the hand goals are attached to the load rather than to the stride.
function joint(a: T.Vector3, b: T.Vector3, pole: T.Vector3, len: number) {
  const d = b.clone().sub(a),
    h = Math.sqrt(Math.max(0.0007, len * len - d.lengthSq() * 0.25))
  d.normalize()
  const u = pole.addScaledVector(d, -pole.dot(d)).normalize()
  return a.clone().lerp(b, 0.5).addScaledVector(u, h)
}
// Ice crystals kick out behind the boots. The pose is derived from the
// same expiry as the HUD, so a remote elf needs no particle messages.
const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
function frostSteps(root: T.Group) {
  const flecks = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({ color: 0xc8ffff }),
    12,
  )
  flecks.frustumCulled = false
  root.add(flecks)
  const pose = new T.Object3D()
  return (p: Elf, now: number, yaw: number, pace: number) => {
    flecks.visible =
      !reducedMotion?.matches &&
      p.hp > 0 &&
      p.swiftUntil > now &&
      pace > 1 &&
      !p.sled &&
      !p.on &&
      !p.slip
    if (!flecks.visible) return
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const dx = (c * p.vx + s * p.vz) / pace,
      dz = (c * p.vz - s * p.vx) / pace
    const fade = Math.min(1, (p.swiftUntil - now) / 720)
    for (let i = 0; i < flecks.count; i++) {
      const t = (now / 380 + i / 12) % 1
      const back = t * pace * 0.245
      const side = (i % 2 ? 1 : -1) * (0.12 + 0.27 * t + 0.052 * Math.sin(i * 3.7))
      pose.position.set(
        -back * dx - side * dz,
        0.083 + (0.33 + 0.18 * Math.cos(i * 5)) * Math.sin(t * 2.48),
        -back * dz + side * dx,
      )
      pose.rotation.z = t * 3 + i
      pose.scale.set(0.033, 0.068, 0.033).multiplyScalar(fade * Math.sin(t * Math.PI))
      pose.updateMatrix()
      flecks.setMatrixAt(i, pose.matrix)
    }
    flecks.instanceMatrix.needsUpdate = true
  }
}

export function elf(
  scene: T.Scene,
  m: Models,
  index: number,
  style: FaceStyle = 'light',
  plantPole?: (p: Elf, side: number) => void,
) {
  const root = new T.Group(),
    athlete = new T.Group(),
    torso = new T.Group(),
    collar = new T.Group()
  scene.add(root)
  root.add(athlete)
  athlete.add(torso)
  torso.add(collar)
  const { wool, frost: dusting } = winterWool(m)
  const coat = m.make('Coat' + index, torso, 0, 0, 0, 1, wool)
  const armor = m.make('WoodArmor', torso, 0, 0.656)
  armor.visible = false
  const capName = style === 'original' ? 'Cap' + index : fittedCap(m, index)
  const cap = cloth(m.make(capName, collar, 0, 0, 0, 1, wool), true)
  const face =
    style === 'original' ? null : buildFace(collar, cap.mesh, m.smooth, index, style === 'light')
  const skull = face?.head ?? m.make('Head' + index, collar)
  const head = face?.neck ?? skull
  const mount = crownMount(m, face?.face ?? head, cap.mesh)
  let hat = cap.mesh
  function wear(...args: Parameters<typeof mount>) {
    hat = mount(...args)
  }
  const cape = cloth(m.make('Cape' + index, torso, 0, 0, 0, 1, wool), false)
  let color = index
  let revision = 0
  function dress(p: Elf) {
    const look = p.profile ?? defaults[p.i]
    if (face?.dress(look)) revision++
    if (look.color === color) return
    color = look.color
    coat.geometry = m.geometry('Coat' + color)
    cap.mesh.geometry = m.geometry(face ? fittedCap(m, color) : 'Cap' + color)
    cape.mesh.geometry = m.geometry('Cape' + color)
    revision++
  }
  const shade = contact(root, 1.44, 1.02, 0.79)
  const sides = [-1, 1].map((side) => {
    const boot = m.make('Boot', athlete)
    const shoe = m.make('Snowshoe', boot)
    const ski = skiPart(m, boot, 'Ski')
    const skiPole = skiPart(m, athlete, 'SkiPole')
    shoe.visible = ski.visible = skiPole.visible = false
    return {
      side,
      thigh: m.make('Thigh', athlete),
      shin: m.make('Shin', athlete),
      boot,
      shoe,
      ski,
      skiPole,
      arm: m.make('Sleeve', athlete),
      fore: m.make('Forearm', athlete),
      mitt: m.make('Mitten', athlete),
    }
  })
  const load = new T.Group()
  athlete.add(load)
  const bite = m.make('BerryPop', load)
  bite.visible = bite.castShadow = false
  let cup: Model | undefined
  const frost = frostSteps(root)
  const bow = longbow(load)
  const { streak, ribbon } = bladeTrail(athlete, load)
  let breath: ReturnType<typeof coldBreath> | undefined
  let lastSeat: Elf['horse'] = null
  let board: { from: T.Vector3; at: number; duration: number; side: number } | undefined
  let portraitYaw: number | undefined
  let pivotAge = 0
  let lastPlant = -Infinity
  let run = 0,
    playing = 0,
    wandLift = 0,
    glide = 0,
    phase = 0,
    yaw = 0,
    turn = 0,
    lag = 0,
    raising = 0,
    lastRelease = 0
  root.visible = false
  function reset() {
    wear()
    dusting.set(0, 0)
    lastSeat = null
    board = undefined
    for (const { shoe, ski, skiPole } of sides) shoe.visible = ski.visible = skiPole.visible = false
    // A visible lobby elf starts the morning facing the player. Let
    // the rig turn in place instead of cutting straight to its cape.
    armor.visible = false
    cape.mesh.visible = true
    if (!root.visible) portraitYaw = undefined
    if (portraitYaw === undefined) yaw = 0
    pivotAge = 0
    lastPlant = -Infinity
    root.visible = false
    run = playing = wandLift = glide = phase = turn = lag = raising = lastRelease = 0
  }
  return {
    root,
    get revision() {
      return revision
    },
    garments: [cap, cape],
    ribbon,
    coat,
    get back() {
      return armor.visible ? armor : cape.mesh
    },
    get hat() {
      return hat
    },
    // Rigid pieces that move with the two deforming garments in the ice.
    reflection: [
      coat,
      skull,
      ...sides.flatMap(({ thigh, shin, boot, arm, fore, mitt }) => [
        thigh,
        shin,
        boot,
        arm,
        fore,
        mitt,
      ]),
    ],
    face,
    wear,
    load,
    reset,
    update(
      p: Elf,
      now: number,
      dt: number,
      people: Elf[],
      item: Item | null = p.hand,
      victoryAge: number | null = null,
      stamp?: (x: number, z: number, yaw: number, p: Elf, shoes: boolean, rest?: number) => void,
      runner?: T.Group,
      defeatAge?: number,
      work?: TableJob,
      releaseAt?: number,
      portrait = false,
      logLift = 0,
      bowShot?: Arrow,
      spray?: Spread,
      hole?: IceHole | null,
      grip?: Handhold,
      combat?: Pick<World, 'flashes' | 'crows'>,
      paths?: SnowPaths,
      casting = false,
    ) {
      dress(p)
      const inside = indoors(p)
      // The rigid back plate replaces the cape while the armor is worn.
      armor.visible = !!p.armor
      cape.mesh.visible = !armor.visible
      const shoes = !inside && !!p.footwear
      const skis = shoes && p.footwear?.kind === 'skis'
      const scale = inside ? cabinElfScale : 1
      root.scale.setScalar(scale)
      const cheering = victoryAge !== null
      // Stagger the first two leaps, with a bent knee and the other foot
      // reaching down before the landing. Leave the shadow on the rampart.
      const jumpTime = (victoryAge ?? 0) - 0.357 - leaps[index]
      const takeoff = jumpTime < 1.1 ? 5.07 : 3.83
      const flight = Math.max(0, jumpTime < 1.1 ? jumpTime : jumpTime - 1.368)
      const hop = Math.max(0, flight * (takeoff - 0.5 * tune.gravity * flight))
      const spring = cheering ? Math.min(1, hop * 2) : 0
      const riding = !!p.horse || (!!p.sled && !p.pushing)
      const rear = p.horse === 'rear'
      const canter = p.horse ? Math.min(1, Math.hypot(p.vx, p.vz) / gallop) : 0
      const trappedInIce = hole?.victim === p.id
      const downed = !p.hp && !trappedInIce
      const collapse = downed && defeatAge !== undefined
      const print = downed && !collapse && !cheering && snowAngel(p, now)
      const angel = print ? angelPose(now - print.at) : undefined
      const back = angel?.back ?? 0
      const rolling = angel ? Math.sin(angel.roll) : 0
      const fall = collapse ? T.MathUtils.smoothstep(defeatAge, 0, 0.673) : 0
      const { down: seated, kick, push, brace: balance, tilt } = slipPose(p, now)
      const jumping = !cheering && !p.on && !riding && p.y > 0.025
      const lifting = people.some((q) => q.on === p.id)
      const stackRise = p.on && !cheering ? riderHop(p, people, now) : 0
      raising = clamp(raising + (lifting ? dt / 0.36 : -dt / 0.225), 0, 1)
      const arms = T.MathUtils.smoothstep(raising, 0, 1)
      const partner = people
        .filter((q) => q !== p)
        .sort((a, b) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z))[0]
      // The local elf may be predicted ahead of the sled. Use the same
      // interpolated frame as its actual handles, even on a banked turn.
      const at = new V(p.x, 0, p.z)
      if (runner) {
        if (p.horse) at.set(0, saddleHeight, -seatOffset(rear))
        else if (riding) at.set(runner.userData.riders[0] === p.id ? -0.38 : 0.38, 0.572, 0.651)
        else at.set(0, 0, 1.775)
        runner.localToWorld(at)
      }
      const cover = inside || cheering || portrait ? 0 : m.powder.value
      const depth = snowDepth(at.x, at.z, cover)
      const float = elfSupport(shoes, !!p.sled, !!p.horse)
      const sinking =
        shoes && !p.sled && !p.horse && depth
          ? snowDepth(at.x, at.z, m.powder.remaining(at.x, at.z))
          : depth
      const ground = elevation(at.x, at.z) + Math.max(logLift, Math.min(sinking, depth * float))
      // Animate the climb from this client's last drawn position. Finish
      // on the moving saddle, including the short slide into a free front seat.
      if (p.horse !== lastSeat) {
        const dx = root.position.x - at.x,
          dz = root.position.z - at.z
        const side = dx * Math.cos(p.face) + dz * Math.sin(p.face)
        board =
          p.horse && Math.hypot(dx, dz) < 3.6
            ? {
                from: root.position.clone(),
                at: now,
                duration: lastSeat ? 283 : 417,
                side: lastSeat ? 0 : Math.sign(side),
              }
            : undefined
        lastSeat = p.horse
      }
      if (board && (now < board.at || now >= board.at + board.duration)) board = undefined
      const lift = board ? (now - board.at) / board.duration : 1
      const settle = board?.side ? T.MathUtils.smoothstep(lift, 0.12, 0.92) : 1
      if (board) {
        const top = at.y
        at.lerp(board.from, 1 - T.MathUtils.smoothstep(lift, 0.04, 0.91))
        at.y =
          mix(board.from.y, top, lift) + Math.sin(Math.PI * lift) * (board.side ? 0.812 : 0.143)
      }
      const travelled = Math.hypot(root.position.x - at.x, root.position.z - at.z)
      root.visible = true
      if (!runner || !riding) at.y = ground + p.y + hop + stackRise
      const time = (now * 0.001) % 1000
      // Feet go through the ice first. Sink past the resting waterline,
      // bob back and catch the rim. On rescue, rise onto the nearby ice.
      const smooth = T.MathUtils.smoothstep
      const wetAge = now - p.hitAt
      const pulling = p.iceExit ? smooth(now - p.iceExit.at, 0, 410) : 0
      const wet = hole && (trappedInIce || p.iceExit) ? 1 - pulling : 0
      const dip = wet * smooth(wetAge, 0, 275)
      const shiver = dip * Math.sin(time * 43) * (0.6 + 0.4 * Math.sin(time * 4))
      if (hole && wet) {
        at.x = mix(hole.x, at.x, pulling)
        at.z = mix(hole.z, at.z, pulling)
        at.y -=
          dip * (0.934 + 0.245 * (1 - smooth(wetAge, 275, 630)) + 0.031 * Math.sin(time * 4.2))
      }
      root.position.copy(at)
      if (wet && !breath) breath = coldBreath(root)
      breath?.(wet ? wetAge : 0)
      // Brace on both boots while the runners pull us downhill. Stop
      // advancing the stride immediately so no more footsteps are emitted.
      const sliding = (p.pushing && runner?.userData.gliding) || (skis && p.skiGlide)
      glide = mix(glide, sliding ? 1 : 0, ease(dt, 16))
      const pace = riding || sliding || p.on || cheering || p.slip ? 0 : Math.hypot(p.vx, p.vz)
      const speed = Math.min(1, pace / tune.speed)
      const pushOff = pace > 0.4 && run < 0.075
      run = mix(run, speed, ease(dt, 16))
      // Play the same mitten arc faster in the lobby. Its point of full
      // extension still coincides with the contact checked by the worker.
      const since = (now - p.swingAt) * (p.roaming ? tune.windup / tune.lobbySlapWindup : 1),
        hs = now - p.hitAt,
        used = now - p.useAt
      const swing = since < 480 ? Math.sin(Math.PI * clamp(since / 480, 0, 1)) : 0
      const mobile =
        !downed && !wet && !cheering && !p.slip && !riding && !p.sled && !grip && !p.on && !jumping
      const roll = mobile ? dodgePose(p, now) : undefined
      const falling = p.knock?.ride === 'skis' && now - p.knock.at < tune.knockTime + 280
      const skiing = skis && mobile && !roll && !falling
      // A deep stride lifts the trailing knee clear and rolls the weight
      // across the planted boot. Keep both free hands above the bank.
      const pressure = mobile && !shoes && depth ? (paths?.ahead(p, { x: p.vx, z: p.vz }) ?? 0) : 0
      const loose = pressure ? depth * Math.max(0, 1 - pressure / cover) : depth
      const wade = mobile && !roll && !shoes && !logLift ? wading(loose) * smooth(run, 0, 0.42) : 0
      const cargoRoll = !!roll && !!item && !isHandheldGear(item)
      const block =
        mobile && !roll && item?.id === p.hand?.id ? guardPose(p, now, combat) : undefined
      const guard = block?.strength ?? 0
      const impact = block?.impact ?? 0
      const snap = block?.snap ?? 0
      const deflect = block?.sweep ?? 0
      const tuck = roll?.tuck ?? 0
      const fold = roll?.crouch ?? 0
      const plant = roll?.plant ?? 0
      // A glancing blow already recoils through the braced pose. Don't
      // replay the ordinary flinch as the arms lower after a late block.
      const blockedHit =
        hs >= 0 &&
        hs < 390 &&
        combat?.flashes.some((f) => f.kind === 'block' && f.victimId === p.id && f.at === p.hitAt)
      const hit =
        blockedHit || wet || hs < 0 || hs >= 390
          ? 0
          : portrait || p.roaming
            ? (0.55 + 0.45 * smooth(hs, 0, 36)) * (1 - smooth(hs, 36, 245))
            : Math.sin((Math.PI * hs) / 390)
      const reach = used < 395 ? Math.sin((Math.PI * used) / 395) : 0
      const fired = now - p.fireAt
      const cycle = fired - rackDelay
      // The two stops in rack.wav land 0.19 and 0.78 s after it starts.
      const pump = smooth(cycle, 0, 190) * (1 - smooth(cycle, 610, 780))
      const attackPose = p.melee && p.melee.item === item?.id && !downed ? p.melee : null
      const cfg = swings[attackPose?.kind ?? 'axe']
      const elapsed = attackPose ? now - attackPose.at : 10000
      const contact = cfg.contact
      // Bend the knees and reach down for a rescue. After the initial
      // recoil, a trapped elf braces over the boot until the jaws open.
      const freeToBend = !downed && !p.sled && !riding && !jumping && !lifting && !cheering
      const helping =
        freeToBend && p.revive
          ? smooth(now - p.revive.at, 0, 160) * smooth(p.revive.at + tune.reviveHold - now, 0, 145)
          : 0
      const brace = balance * (1 - helping)
      // Both wrists meet above the water, even when the helper stopped
      // short of the edge. Follow the elf actually holding the rescue.
      const helper = wet ? people.find((q) => q.revive?.id === p.id) : undefined
      const grab = helper?.revive ? smooth(now - helper.revive.at, 0, 180) * wet : 0
      const tug = hole && p.revive?.id === hole.victim ? helping : 0
      const trapBrace =
        freeToBend && p.trap
          ? smooth(now - p.trap.until + tune.trapHold, 160, 485) *
            smooth(p.trap.until - now, 0, 220)
          : 0
      const crouch = (helping + trapBrace) * (item ? 0.52 : 1) * (1 - 0.64 * run)
      // Wind back beside the hat, release over the shoulder, then let
      // the empty mitten sweep down across the body.
      // At close range the ball can burst before the follow-through ends.
      // Only a new attack can replace this throw, even with two balls in flight.
      if (releaseAt && releaseAt > p.fireAt) lastRelease = releaseAt
      const throwing = p.fireAt > 0 && lastRelease > p.fireAt
      const toss = throwing && !downed && !cheering ? now - lastRelease : Infinity
      const windup = item?.kind === 'snowball' ? snowballWindup : throwWindup
      const pull = smooth(toss, -windup, -0.45 * windup)
      const release = smooth(toss, -0.45 * windup, 0)
      const cock = pull * (1 - release)
      const follow = release * (1 - smooth(toss, 90, 310))
      // Hold the contact pose only on a confirmed hit, then release the
      // shoulders through the swing. The feet and room keep moving.
      const age = elapsed - (attackPose?.hit ? clamp(elapsed - contact, 0, cfg.stop) : 0)
      const chopping = attackPose?.carcass !== undefined
      const side = attackPose?.combo === 2 ? -1 : 1
      const wide = !chopping && (attackPose?.kind === 'sword' || quickBlade(attackPose?.kind))
      const loadUp = smooth(age, -14, contact * 0.56) * (1 - smooth(age, contact * 0.56, contact))
      const drive =
        smooth(age, contact * 0.54, contact) * (1 - smooth(age, contact + 47, cfg.lock + 80))
      const across =
        smooth(age, contact - 36, contact + 78) * (1 - smooth(age, contact + 83, cfg.lock + 80))
      const weight = (chopping ? 1.65 : attackPose?.combo === 3 ? 1.18 : 1) * drive
      const attack = attackPose
        ? drive
        : throwing
          ? 0
          : Math.sin(Math.PI * clamp(fired / 410, 0, 1))
      const recoiling = item?.kind === 'shotgun' || item?.kind === 'bow'
      const recoil = recoiling
        ? Math.exp(-Math.max(0, fired) * 0.009) *
          Math.sin(Math.min(Math.PI, Math.max(0, fired) * 0.016))
        : 0
      const boost = now - Math.max(p.boostAt, p.chopAt)
      const stroke = item?.kind === 'wand' ? 0 : Math.sin(Math.PI * clamp(boost / 325, 0, 1))
      const throwable = item?.kind === 'grenade' || item?.kind === 'snowball'
      const sighted = item?.kind === 'bow' || item?.kind === 'shotgun' || throwable
      const placing = isPlaceable(item)
      const atDoor = facingOut(p)
      const carryYaw = atDoor ? p.face : p.yaw
      // Wind the ribbons in over the right mat, fold paper over the left.
      // Walking or turning away releases the pose.
      const mat = work?.toy.wrap ? bowMat : paperMat
      const weaving =
        work &&
        !item &&
        !downed &&
        !p.sled &&
        !p.y &&
        !raising &&
        dist(p, wrap) <= tune.reach.wrap &&
        Math.abs(diff(p.yaw, bearing(p, mat))) < 0.946
          ? clamp(1 - (work.finish - now) / work.duration, 0, 1)
          : 0
      const flourish =
        T.MathUtils.smoothstep(weaving, 0, 0.17) *
        (1 - T.MathUtils.smoothstep(weaving, 0.85, 1)) *
        (1 - run)
      const archery = item?.kind === 'bow' && !downed && !cheering
      const playingNow = playingRecorder(p) && !cheering && !downed
      playing = item?.kind === 'recorder' ? mix(playing, playingNow ? 1 : 0, ease(dt, 21)) : 0
      wandLift = item?.kind === 'wand' ? mix(wandLift, casting ? 1 : 0, ease(dt, 17)) : 0
      // Keep the toes clear of the belt when pressed up to the chute.
      const clearance = wandLift > 0.001 ? 0.32 + 0.68 * smooth(dist(p, mill), 1.06, 1.77) : 1
      const dance = wandDance(
        p.activity?.kind === 'wand' ? now - (p.activity.started ?? p.activity.at) : 0,
        mobile && !roll && !sliding
          ? wandLift * (1 - smooth(run, 0, 0.35)) * (reducedMotion?.matches ? 0.24 : 1)
          : 0,
        skiing ? 0 : shoes ? 0.62 * clearance : clearance,
      )
      const target =
        wandLift > 0.1
          ? bearing(p, mill)
          : helping ||
              guard ||
              roll ||
              loadUp ||
              drive ||
              since < 380 ||
              used < 245 ||
              boost < 295 ||
              fired < 370
            ? p.aim
            : flourish > 0.1
              ? bearing(p, mat)
              : (sighted || placing) && !riding && !cheering
                ? carryYaw
                : runner && !p.horse
                  ? -runner.rotation.y
                  : p.face
      // Face the lens on the first frame. Angle the floppy tips back to
      // clear the next elf's eyes in a closely spaced group.
      if (portrait) yaw = portraitYaw = target
      cap.mesh.rotation.y = mix(
        cap.mesh.rotation.y,
        portrait && people.length > 1 ? 0.38 + (index % 3) * 0.05 : 0,
        ease(dt, 9),
      )
      const toward = wet
        ? bearing(
            p,
            helper ??
              (partner && dist(p, partner) < 6
                ? partner
                : dist(p, bridge) < dist(p, pond)
                  ? bridge
                  : pond),
          )
        : target
      // A stationary player turns out from the bed to play into the room.
      const perform = playingNow && inside && pace < 0.18
      const error = diff(perform ? -2.19 : p.slip ? p.face : toward, yaw)
      let pivot = 0
      const idle = freeToBend && !pace && !item && !p.on && !p.swingAt && !p.useAt
      if (portraitYaw !== undefined && !portrait && idle) {
        // Turn in two steps as the camera comes in. Walking takes over
        // immediately, even before the second boot reaches the snow.
        pivotAge += dt
        pivot = smooth(pivotAge, 0, 0.76)
        yaw = portraitYaw + diff(toward, portraitYaw) * pivot
        if (pivot === 1) portraitYaw = undefined
      } else {
        if (!portrait) portraitYaw = undefined
        // The passenger can still turn to shoot. Only the pusher stays
        // square to the rail and keeps one hand on it during a slap.
        if (grip || p.horse) yaw = p.face
        else if (runner && p.pushing) yaw = -runner.rotation.y
        else if (archery && !p.slip) yaw = carryYaw
        else yaw += error * ease(dt, wet ? 5.5 : since < 330 ? 28 : 16)
      }
      turn = mix(turn, clamp(error * 0.93, -1, 1), ease(dt, 9))
      lag = mix(lag, turn, ease(dt, 7))
      if (collapse || print) {
        // Settle into the actual slope. A fallen elf spans considerably
        // more ground than the two boots used by normal locomotion.
        yaw = print ? print.face : p.face
        run = turn = 0
        const c = Math.cos(yaw),
          s = Math.sin(yaw)
        const height = (x: number, z: number) =>
          snowHeight(at.x + x * c - z * s, at.z + x * s + z * c, cover * float)
        const tilt = Math.atan((height(0, -0.81) - height(0, 0.67)) / 1.48)
        const roll = Math.atan((height(0.35, 0) - height(-0.35, 0)) / 0.7)
        const weight = collapse ? 1 : back
        root.position.y = mix(at.y, height(0, 0), weight)
        root.rotation.set(tilt * weight, -yaw, roll * weight, 'YXZ')
      } else if (runner && p.horse)
        root.rotation.set(runner.rotation.x, -yaw, runner.rotation.z, 'YXZ')
      else root.rotation.set(0, -yaw, 0, 'YXZ')
      const dodgeAngle = p.dodgeYaw - yaw
      // Measure the distance in the rig's local units to keep planted boots still.
      const length = stepLength(pace / scale) * (skiing ? 2.25 : 1 - 0.185 * wade)
      const advance =
        !tuck && pace > 0.05 && travelled < 1.51
          ? Math.min(Math.PI * 0.91, (travelled * Math.PI) / (length * scale))
          : 0
      phase = (phase + advance) % (Math.PI * 2)
      const wobble = brace * Math.sin(phase + index)
      // Both mittens follow the same rigid saw. Rock from the front boot
      // to the heel as the handle comes in, reaching low on the return.
      const draw = grip?.saw?.pull ?? 0
      const stance = grip?.saw?.stance ?? 0
      const rock = grip?.saw ? 0.07 + 0.14 * stance + 0.105 * draw : 0
      const bob =
        dance.bounce +
        (grip ? -0.054 - grip.effort * 0.085 + 0.013 * Math.sin(time * 8.2 + index) : 0) +
        0.055 * Math.min(0, draw) +
        (cheering ? 0.026 * Math.sin(5.83 * time + index) : 0) +
        run * (skiing ? -0.025 + 0.02 * Math.cos(2 * phase) : 0.018 + 0.045 * Math.cos(2 * phase)) +
        wade * (0.027 + 0.024 * Math.cos(2 * phase - 0.46)) +
        0.009 * Math.sin(time * 3.1)
      const lunge = swing * T.MathUtils.smoothstep(since, 66, 150)
      const bank = roll ? Math.sin(dodgeAngle) * fold : 0
      const lean = downed
        ? 1.09 + 0.309 * fall + 0.44 * back
        : p.horse
          ? (rear ? 0.01 : 0.115) + 0.155 * canter
          : riding
            ? -0.081
            : grip
              ? 0.172 - 0.29 * grip.effort + 0.04 * Math.cos(phase) - 0.32 * draw
              : p.pushing
                ? 0.235 + 0.116 * run + 0.07 * glide
                : 0.195 * run +
                  (skiing ? 0.11 * run + 0.49 * glide : 0) +
                  wade * (0.133 + 0.038 * Math.sin(2 * phase)) +
                  0.31 * weight -
                  0.16 * loadUp +
                  0.22 * follow -
                  0.16 * cock +
                  0.079 * guard -
                  0.314 * impact +
                  0.17 * deflect +
                  0.48 * crouch +
                  0.256 * reach +
                  0.37 * lunge -
                  0.32 * hit +
                  0.27 * stroke -
                  0.22 * recoil
      torso.rotation.set(
        cheering ? 0.106 + spring * 0.106 : -lean * (1 - seated) + tilt + 0.14 * brace,
        (0.11 * run + 0.139 * wade) * Math.sin(phase) +
          0.14 * guard +
          0.136 * snap -
          0.38 * impact -
          0.48 * deflect -
          0.49 * swing -
          0.52 * cock +
          0.44 * follow +
          side * (0.53 * loadUp - 0.36 * drive - 0.34 * across),
        cheering
          ? (index % 2 === 0 ? 0.1 : -0.11) * (0.59 + spring)
          : -turn * 0.265 + 0.13 * hit - 0.15 * guard - 0.12 * snap + 0.08 * impact + 0.19 * wobble,
        'YXZ',
      )
      if (archery) torso.rotation.y -= 0.54
      torso.rotation.x += 0.21 * dance.kick
      torso.rotation.y += dance.turn
      torso.rotation.z += wade * 0.072 * Math.cos(phase) - dance.lean
      if (p.horse && sighted) torso.rotation.y -= clamp(diff(p.yaw, yaw), -1.35, 1.35)
      torso.rotation.x -= 0.28 * tug
      // The neck animation still has its own pivot for gaze and expression.
      // Tuck the chin for the roll. Look over the raised arm while blocking.
      collar.rotation.set(
        (cargoRoll ? -0.57 : -0.96) * fold - 0.22 * impact + 0.1 * guard - 0.135 * dance.kick,
        -0.27 * guard + 0.38 * deflect,
        0.13 * guard + 0.4 * dance.lean,
      )
      collar.position.set(0, -chin, 0).applyQuaternion(collar.quaternion)
      collar.position.y += chin
      if (roll) {
        // Roll over the free shoulder with the weapon clear of the face.
        // Leave room between the chest and knees for a carried parcel.
        const side = Math.abs(bank)
        torso.rotation.x = mix(
          torso.rotation.x,
          cargoRoll ? -0.54 : -0.71 - 0.42 * tuck + 0.24 * side,
          fold,
        )
        torso.rotation.y = mix(torso.rotation.y, cargoRoll ? 0 : 0.61 - 0.51 * side, fold)
        torso.rotation.z = mix(torso.rotation.z, 0.035, fold)
      }
      // Roll around the spine, keeping the head at the same end of the print.
      if (angel) torso.rotateY(angel.roll)
      if (wet) {
        torso.rotation.x =
          mix(torso.rotation.x, -0.18 - pulling * 0.73 - 0.19 * grab, wet) + 0.027 * shiver
        torso.rotation.z = 0.044 * shiver + 0.036 * Math.sin(4.2 * time)
      }
      // Brace above the cargo when aiming or striking from a passenger
      // seat. A seated shoulder cannot reach over the top of the logs.
      const seat = p.horse ? 0.72 - saddleDrop * settle : 0.074 + 0.44 * (item ? 1 : swing)
      const hips = downed
        ? 0.278 - 0.092 * fall - 0.095 * back + 0.085 * rolling
        : riding
          ? seat
          : 0.72 - 0.17 * crouch - 0.092 * glide - 0.44 * seated + 0.06 * kick - 0.084 * push
      torso.position
        .set(
          0.036 * guard + 0.043 * impact + dance.shift,
          mix(
            hips + bob - 0.095 * lunge - 0.084 * weight,
            0.468 + 0.069 * tuck - 0.051 * plant,
            fold,
          ) -
            0.163 * guard -
            0.068 * snap -
            0.111 * impact,
          -0.218 * lunge -
            0.16 * drive -
            0.27 * tug -
            0.19 * grab +
            rock +
            (cargoRoll ? 0.273 : 0.248) * fold +
            0.064 * impact,
        )
        .sub(new V(0, 0.72, 0).applyQuaternion(torso.quaternion))
      if (!face)
        head.rotation.y =
          -0.042 * Math.sin(time * 2.12 + index) + 0.415 * fall * (index % 2 ? -1 : 1)
      const body = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(torso.quaternion).add(torso.position)
      const gust = cheering
        ? 0.44 + 0.24 * Math.cos(time * 2.47 + index) + spring * 0.39
        : Math.max(run, glide, canter, 0.46 * dance.knee + 0.22 * dance.lift + 2.8 * dance.hop)
      // The prevailing wind travels down the same axis as the airborne
      // powder. Let the cape stream across the back as the elf turns.
      const squall = inside || cheering || portrait ? 0 : smooth(m.breeze.value.y, 0.025, 0.041)
      const wind =
        squall *
        (1 - tuck) *
        (0.57 + 0.21 * Math.sin(1.21 * time) + 0.18 * Math.sin(3.86 * time + index))
      const acrossWind = wind * (Math.cos(yaw) + 0.16 * Math.sin(yaw))
      const tailWind = wind * (-Math.sin(yaw) + 0.16 * Math.cos(yaw))
      // The leading shoulder gathers snow on a roll. The hem sheds clumps
      // much faster at a run than when standing in the trench.
      const caught = !riding && !p.on ? depth * (1 - float) * Math.max(wade, tuck, 0.68 * glide) : 0
      const shake = Math.max(0, dusting.x - dt * (0.128 + 0.71 * run + 0.37 * Math.abs(turn)))
      dusting.x = Math.max(shake, mix(dusting.x, caught, ease(dt, 11)))
      dusting.y = mix(
        dusting.y,
        Math.max(squall, 0.81 * tuck * cover),
        ease(dt, 1.31 + 1.4 * run + 7 * tuck),
      )
      if (inside || cheering || portrait) dusting.set(0, 0)
      cap.pose.set(
        lag * (1 - tuck) + 2.62 * tuck + wobble + 0.67 * snap - 0.58 * impact + 0.47 * acrossWind,
        gust * (1 - tuck) + 0.5 * kick + wind * 0.34,
        time,
        fall + seated + 2.22 * tuck,
      )
      const billow = p.horse === 'front' ? 0.48 : riding ? 0.947 : gust
      cape.pose.set(
        cheering
          ? -0.514 + lag
          : (lag - 0.5 * bank - 1.24 * dance.turn) * (1 - tuck) +
              0.78 * snap -
              0.68 * deflect +
              0.84 * acrossWind,
        billow * (1 - tuck) + 0.54 * snap + 0.36 * impact + 0.38 * wind + 0.26 * tailWind,
        time,
        fall + back + 0.92 * tuck,
      )
      // Pivot the cape at the clasp as the shoulders lean back. Its hem
      // trails along the ice instead of going under the seated elf.
      if (seated || p.slip || cape.mesh.rotation.x) {
        cape.mesh.rotation.x = -tilt - 0.66 * seated - 0.19 * kick
        cape.mesh.position.copy(clasp).applyQuaternion(cape.mesh.quaternion).negate().add(clasp)
      }
      frost(p, now, yaw, tuck ? 0 : pace)
      // The item leaves inventory immediately. Finish the bite locally
      // unless another action already needs the hand.
      const last = lastBite(p)
      const eaten = now - last
      const eating =
        !item && !downed && !p.slip && !cheering && !p.sled && eaten >= 0 && eaten < 430
      bite.visible = eating && eaten < 295
      // The jam rests on the mitten and jiggles a little with each step.
      const jiggle = item?.kind === 'handJam' ? 0.095 * run * Math.sin(2 * phase - 0.8) : 0
      load.scale.set(1 - jiggle / 2, 1 + jiggle, 1 - jiggle / 2)
      const carrying = !!item
      const tool = isHandheldGear(item)
      // Only animate the accepted drink. A weapon stays in the other
      // hand, and a new action can interrupt the gesture immediately.
      const sip = now - p.drinkAt
      const drinking =
        p.drinkAt > 0 &&
        sip >= 0 &&
        sip < 810 &&
        freeToBend &&
        !grip &&
        !eating &&
        (!item || tool) &&
        !sighted &&
        !playingNow &&
        Math.max(p.fireAt, p.swingAt, p.useAt, p.hitAt, p.guardAt, p.dodgeAt) <= p.drinkAt
      if (drinking && !cup) {
        cup = new T.Mesh(cocoaMug(), m.painted)
        root.add(cup)
      }
      if (cup) cup.visible = drinking
      const action = Math.max(stroke, attack)
      const armSide = index === 1 && !tool ? -1 : 1
      const cargo = p.horse && item && !sighted ? saddleLoad(item, rear) : undefined
      const singleIce =
        item?.kind === 'bundle' && item.items.length === 1 && item.items[0] === 'ice'
      const span =
        item?.kind === 'barrel'
          ? 0.365
          : isToy(item)
            ? 0.238
            : item?.kind === 'bundle'
              ? singleIce
                ? 0.14
                : 0.181
              : 0.27
      if (eating) {
        const sip = last === p.cocktailUntil - tune.cocktailMs
        const hotdog = last === p.jumpUntil - tune.hotdogMs
        const bearrito = last === p.strongUntil - tune.bearritoMs
        bite.geometry = m.geometry(
          sip
            ? 'WispCocktail'
            : hotdog
              ? 'Hotdog'
              : bearrito
                ? 'Bearrito'
                : last === p.jamAt
                  ? 'HandJam'
                  : last === p.quickUntil - tune.iceCreamMs
                    ? 'IceCream'
                    : 'BerryPop',
        )
        bite.material = last === p.jamAt ? m.jam : m.painted
        bite.rotation.y = hotdog || bearrito ? Math.PI : 0
        const lift = smooth(eaten, 0, 197)
        load.position.set(0.38 - 0.23 * lift, 0.953 + bob + 0.137 * lift, -0.404 - 0.029 * lift)
        load.rotation.set(0.24 + 0.15 * lift, 0, -0.244 + 0.57 * lift)
        if (sip) {
          load.position.set(0.39 - 0.29 * lift, 0.95 + bob + 0.26 * lift, -0.46 - 0.1 * lift)
          load.rotation.set(0.78 * lift, 0, 0.08 * lift)
        }
        bite.scale.setScalar(1 - smooth(eaten, sip ? 225 : 159, 295))
      } else if (tool) {
        const low = item.kind === 'shotgun' || item.kind === 'bow'
        load.position.set(
          0.38 - 0.086 * action,
          0.953 + bob + 0.113 * action + 0.128 * recoil,
          -0.404 - 0.292 * action + 0.147 * recoil,
        )
        load.rotation.set(
          low
            ? -0.21 * recoil
            : 0.24 - 0.096 * run - 1.29 * stroke - (recoiling ? 0 : 1.42 * attack),
          low ? 0.082 : -0.39 * attack,
          -0.244 - 0.101 * Math.sin(phase) * run + 0.26 * stroke,
          'YXZ',
        )
        // Carry the sharpened end forward. As the swing takes over,
        // follow its normal arc so the point leads through contact.
        if (item.kind === 'cane') load.rotation.x -= 0.88 * (1 - attack)
        if (wandLift > 0.001) {
          // The shoulder carries the raised mitten. Keep the light upright
          // while the elf dances underneath it.
          const fist = new V(0.319 - 0.105 * dance.reach, 0.32 + 0.143 * dance.reach, -0.147)
          load.position.lerp(body(0.178, 1.072, 0).add(fist), wandLift)
          load.rotation.x = mix(load.rotation.x, -0.11, wandLift)
          load.rotation.z = mix(load.rotation.z, -0.12, wandLift)
        }
        if (playing > 0.001) {
          // Anchor the beak to the mouth through the whole walking stride.
          const tilt = new T.Euler(0.78 + 0.042 * Math.sin(9 * time), Math.PI, 0)
          const grip = new T.Quaternion().setFromEuler(tilt).premultiply(torso.quaternion)
          load.quaternion.slerp(grip, playing)
          load.position.lerp(
            body(0, 1.303, -0.224).sub(new V(0, 0.53, 0).applyQuaternion(grip)),
            playing,
          )
        }
        if (item.kind === 'cocktail') {
          load.position.x += 0.065
          load.rotation.set(0.04, 0, -0.035 - 0.04 * run * Math.sin(phase))
        }
        if (item.kind === 'handJam') {
          load.position.x += 0.18
          load.rotation.set(-0.04 + jiggle / 2, 0, -0.06 + jiggle)
        }
        if (item.kind === 'shotgun') {
          const lift = (spray?.angle ?? 0) * (1 - smooth(fired, 92, 380))
          const align = spray ? diff(yaw, spray.yaw) * (1 - smooth(fired, 92, 380)) : 0
          load.rotation.set(lift + 0.46 * recoil - 0.11 * pump, align, -0.12 - 0.18 * pump, 'YXZ')
          load.position.set(
            0.3,
            0.953 + bob + 0.4 * Math.sin(lift) + 0.09 * recoil,
            -0.404 * Math.cos(lift) + 0.29 * recoil,
          )
        }
        if (attackPose) {
          load.position.x += side * (0.14 * loadUp - (wide ? 0.61 : 0.25) * across)
          load.position.y += (wide ? 0.16 : 0.41) * loadUp - 0.11 * drive
          load.position.z += 0.42 * loadUp - 0.115 * drive
          load.rotation.x += (wide ? 0.2 : 0.72) * loadUp - 0.59 * across
          load.rotation.y += side * (wide ? 1.02 : 0.32) * (across - loadUp)
          load.rotation.z += side * (wide ? -0.92 : -0.27) * loadUp
          if (chopping) {
            load.position.y -= 0.29 * drive
            load.rotation.x -= 0.71 * drive
          }
        }
        if (throwable && toss < 0) {
          load.position.lerp(new V(0.51, 1.42, 0.24), pull)
          load.position.lerp(new V(0.33, 1.55, -0.39), follow)
          load.position.y += 0.19 * Math.sin(Math.PI * follow)
          load.rotation.x += 0.68 * cock - 0.54 * follow
        }
      } else if (item?.kind === 'barrel') {
        load.position.set(0, 0.864 + bob + 0.04 * reach, -0.654 - 0.033 * run)
        load.rotation.set(0.046 * run * Math.cos(phase), 0, turn * 0.074)
      } else {
        // Cradle the bottom edge with one hand and steady the side with
        // the other. The parcel and its tag peek out beyond the cape.
        load.position.set(
          0.413 * armSide,
          0.891 + bob + 0.046 * reach,
          -0.377 - 0.076 * run - 0.081 * reach,
        )
        load.rotation.set(
          0.041 * run * Math.cos(phase),
          item?.kind === 'bundle' ? -0.655 * armSide : 0.084,
          -0.048 + turn * 0.084,
        )
      }
      const aim = archery && atDoor ? { yaw, angle: p.angle, power: 0 } : bowShot
      const nock = bow(p, now, yaw, archery, aim, fold > 0.15)
      if (cargo) {
        // Each elf cradles their load outside a different thigh. Leave
        // the space between the riders clear, including on banked turns.
        const rest = tool ? 1 - Math.max(action, loadUp, across, playing) : 1
        load.scale.setScalar(cargo.size)
        // The recorder already follows the mouth in the seated pose.
        load.position.y -= saddleDrop * settle * (1 - playing)
        load.position.lerp(new V(cargo.x, cargo.y + bob + saddleDrop * (1 - settle), cargo.z), rest)
        load.rotation.x = mix(load.rotation.x, 0.034 * canter, rest)
        load.rotation.y = mix(
          load.rotation.y,
          item?.kind === 'bundle' ? -0.09 : 0.18 * cargo.side,
          rest,
        )
        load.rotation.z = mix(load.rotation.z, cargo.roll, rest)
      } else if (p.horse && tool) {
        load.position.y -= saddleDrop * settle
        if (nock) nock.y -= saddleDrop * settle
        else if (sighted) {
          const angle = diff(yaw, p.yaw)
          load.position.applyAxisAngle(up, angle)
          load.rotation.y += angle
        }
      }
      if (seated && carrying) {
        // Keep the parcel over the lap and the tool clear of the knees.
        load.position.lerp(
          body(tool ? 0.42 : 0, 0.99, item.kind === 'barrel' ? -0.64 : -0.43),
          seated,
        )
        load.rotation.x += 0.46 * seated
      }
      if (cheering) {
        load.position.set(
          0.512,
          1.769 + 0.16 * spring + 0.095 * Math.sin(time * 6.72 + index * 2),
          -0.079,
        )
        load.rotation.set(-0.17, -0.25, -0.33)
      }
      if (roll) {
        const axis = rollFrame(athlete, roll, dodgeAngle, torso, collar, shoes, cargoRoll)
        if (item) rollLoad(load, roll, axis, p, tool, nock)
      } else {
        athlete.quaternion.identity()
        athlete.position.set(0, 0, 0)
      }
      const braceGrip = block ? raiseGuard(load, block) : 0
      streak(attackPose?.kind, age - contact, now, block)
      for (const { side: d, thigh, shin, boot, shoe, ski, skiPole, arm, fore, mitt } of sides) {
        shoe.visible = shoes && !skis
        ski.visible = skiing || (skis && (jumping || !!falling))
        skiPole.visible =
          skiing &&
          !item &&
          !raising &&
          !helping &&
          !weaving &&
          !drinking &&
          !brace &&
          !crouch &&
          since >= 422 &&
          used >= 395 &&
          toss >= 310
        const stride = phase + (d === 1 ? Math.PI : 0)
        // The leading basket meets the snow at the start of the push.
        const contact = pushOff
          ? d === 1
          : advance && stride >= Math.PI && stride - advance < Math.PI
        if (skiPole.visible && stamp && contact && now - lastPlant >= 125) {
          lastPlant = now
          plantPole?.(p, d)
        }
        const step = Math.cos(stride) * run
        const {
          z: sole,
          air,
          landed,
        } = skiing
          ? { z: -0.306 * step, air: 0, landed: false }
          : bootPose(stride, advance, length, Math.min(1, run + 0.51 * wade))
        let skiTilt = 0
        const hip = body(d * 0.104, 0.699, 0.018)
        const ankle = new V(
          d * ((shoes ? 0.172 : 0.108) + 0.023 * run + 0.056 * glide),
          (shoes ? 0.135 : 0.112) + air * 0.279,
          sole + 0.073 * air + d * 0.14 * glide,
        )
        const lead = dance.foot === d
        const footLift =
          dance.hop + (lead ? 0.33 * dance.knee + 0.355 * dance.kick + 0.156 * dance.lift : 0)
        ankle.y += footLift
        if (lead) {
          ankle.x += d * (0.301 * dance.kick + 0.318 * dance.step)
          ankle.z -= 0.118 * dance.knee + 0.298 * dance.kick + 0.049 * dance.lift
        }
        if (pivot) {
          const lift = Math.sin(Math.PI * clamp(2 * pivot - Number(d > 0), 0, 1))
          ankle.y += 0.083 * lift
          ankle.z -= 0.069 * lift
        }
        ankle.z += d * 0.16 * drive
        ankle.x += d * 0.055 * loadUp
        if (!skiing && (sighted || placing || drive || guard || grip) && run > 0.01) {
          // Align the supporting foot to actual travel when strafing.
          const angle = diff(Math.atan2(p.vx, -p.vz), yaw)
          ankle.x -= ankle.z * Math.sin(angle)
          ankle.z *= Math.cos(angle)
        }
        if (block) {
          ankle.x *= 1 - 0.28 * guard
          ankle.z *= 1 - 0.49 * guard
          ankle.x += d * (0.176 * guard + 0.037 * snap)
          ankle.z += d * (0.226 * guard + 0.058 * snap)
        }
        if (roll) {
          ankle.lerp(
            new V(
              d * (shoes ? 0.235 : 0.176),
              (shoes ? 0.135 : 0.112) + ((shoes ? 0.263 : 0.208) + 0.058 * d) * tuck,
              0.089 + d * 0.119 + 0.084 * tuck,
            ),
            fold,
          )
        }
        if (stackRise && !lifting) {
          ankle.y += (0.49 + 0.14 * d) * stackRise
          ankle.z += 0.54 * d * stackRise
        }
        ankle.x += d * 0.048 * stance
        ankle.z += (0.185 + d * 0.19) * stance
        if (angel) {
          const width = (shoes ? 0.177 : 0.119) + 0.618 * Math.sin(angel.leg)
          ankle.set(
            d * Math.cos(angel.roll) * width,
            (shoes ? 0.254 : 0.099) + (0.135 - d * 0.109) * rolling,
            0.021 + 0.635 * Math.cos(angel.leg),
          )
        } else if (downed)
          ankle.set(
            ((shoes ? 0.177 : 0.119) + 0.068 * fall) * d,
            shoes ? 0.254 : 0.099,
            0.656 + step * 0.176 + 0.028 * d * fall,
          )
        else if (p.horse) {
          ankle.lerp(new V((shoes ? 0.602 : 0.555) * d, -0.302, -0.102), settle)
          if (board?.side === -d) {
            ankle.y += 0.37 * Math.sin(Math.PI * lift)
            ankle.z += 0.27 * Math.sin(Math.PI * lift)
          }
        } else if (riding) ankle.set((shoes ? 0.166 : 0.141) * d, shoes ? 0.228 : 0.115, -0.163)
        else if (jumping) ankle.set((shoes ? 0.174 : 0.124) * d, 0.222 + d * 0.07, 0.093 + d * 0.29)
        else if (cheering) {
          const leading = d === (index % 2 ? 1 : -1)
          ankle.set(
            0.187 * d,
            (shoes ? 0.135 : 0.105) + spring * (leading ? 0.303 : 0.061),
            leading ? -0.192 - spring * 0.172 : 0.148 + 0.206 * spring,
          )
        } else if (p.slip || seated) {
          // Slide on the heels, then draw the feet under the hips.
          ankle.lerp(new V(0.214 * d, shoes ? 0.416 : 0.142, -0.558 + 0.053 * d), seated)
          ankle.y += (0.42 + 0.126 * d) * kick
          if (shoes) ankle.y += 0.05 * push
          ankle.z += 0.17 * push - 0.103 * kick
        } else if (wet) {
          ankle.z += 0.16 * Math.sin(time * 5.4 + d) * wet
        } else if (!p.on && !tuck) {
          const x = at.x + scale * (ankle.x * Math.cos(yaw) - ankle.z * Math.sin(yaw)),
            z = at.z + scale * (ankle.x * Math.sin(yaw) + ankle.z * Math.cos(yaw))
          const hard = inside || onDeck(x, z) || onBridge(x, z) || onIce(x, z)
          const sink = hard || shoes ? 0 : 0.036
          if (logLift === 0) {
            const pad =
              shoes && depth ? Math.min(cover * float, m.powder.remaining(x, z)) : cover * float
            let floor = snowHeight(x, z, pad)
            if (skiing) {
              // Fit the running surface between the tip and tail. The free
              // heel comes up on the kick while the ski stays on the snow.
              const dx = 0.68 * Math.sin(yaw),
                dz = 0.68 * Math.cos(yaw)
              const tip = snowHeight(x + dx, z - dz, pad)
              const tail = snowHeight(x - dx, z + dz, pad)
              skiTilt = Math.atan2(tip - tail, 1.36)
              floor = Math.max(floor, (tip + tail) * 0.5)
            }
            ankle.y += clamp(floor - sink - ground, -0.13, 0.145)
          }
          if (!inside)
            m.shadows.cast(
              x + 0.055 * Math.sin(yaw),
              z - 0.055 * Math.cos(yaw),
              skiing ? 0.19 : shoes ? 0.336 : 0.291,
              skiing ? 1.07 : shoes ? 0.611 : 0.476,
              0.91 * (1 - air) ** 2 * (1 - smooth(footLift, 0, 0.19)),
              skiing ? yaw : yaw + d * 0.087,
            )
          if (skiing && !logLift) stamp?.(x, z, yaw, p, true, d)
          else if (landed && logLift === 0) stamp?.(x, z, yaw + d * 0.087, p, shoes)
          else if (shoes && cover && run < 0.08 && !logLift && footLift < 0.01)
            stamp?.(x, z, yaw + d * 0.087, p, true, d)
        }
        if (ski.visible && !falling) {
          // Pivot the free heel about the toe binding, leaving the ski planted.
          const heel = skiing ? 0.31 * Math.max(0, -step) ** 2 : 0
          boot.rotation.set(skiTilt - heel, 0, 0)
          ski.rotation.x = heel
          ski.position.copy(toe).applyQuaternion(ski.quaternion).negate().add(toe)
          ankle.sub(ski.position.clone().applyQuaternion(boot.quaternion))
        }
        const knee = joint(
          hip,
          ankle,
          angel
            ? new V(d * 0.145, -1, -1).applyAxisAngle(new V(0, 0, 1), -angel.roll)
            : new V(
                d * (p.horse ? 0.84 : 0.145 + 0.28 * guard + 0.54 * fold),
                downed ? -1 : riding ? 0.21 : seated + 0.52 * fold + (lead ? dance.knee : 0),
                -1,
              ),
          p.horse ? 0.366 : 0.326,
        )
        segment(thigh, hip, knee, 0.32)
        segment(shin, knee, ankle, 0.306)
        boot.position.copy(ankle)
        if (!ski.visible || falling)
          boot.rotation.set(
            downed
              ? -1.03 + 0.629 * fall
              : riding
                ? 0.252
                : cheering
                  ? -0.489 * spring
                  : (shoes ? -0.474 : -0.99) * air +
                    glide * (runner?.rotation.x ?? 0) +
                    1.04 * seated +
                    0.32 * kick,
            -d * 0.087,
            0.01,
            'XYZ',
          )
        if (lead) {
          boot.rotation.x += 0.185 * dance.knee + 0.73 * dance.kick
          boot.rotation.y -= d * (0.597 * dance.kick + 0.26 * dance.step)
        }
        if (roll) boot.rotation.x = mix(boot.rotation.x, (shoes ? -0.44 : -0.67) * tuck, fold)
        if (block) boot.rotation.y -= d * (0.24 * guard + 0.14 * snap)
        if (falling) {
          ski.rotation.x = 0
          ski.position.set(0, 0, 0)
          boot.rotation.y = -d * (0.09 + 0.28 * kick)
          boot.rotation.x = 0.34 * seated + (0.8 + 0.19 * d) * kick
        }
        if (angel)
          boot.rotation.set(-1.03 - 0.54 * back, -d * (0.087 + angel.leg), -angel.roll, 'YZX')
        const shoulder = body(d * 0.178, 1.072, 0)
        const hand = new V(
          (0.264 + 0.145 * wade) * d + turn * 0.03,
          0.646 + bob + 0.078 * run + 0.149 * step * step + wade * (0.396 - 0.118 * step),
          0.375 * step - 0.076 + wade * (0.194 * step - 0.184),
        )
        if (angel) {
          // Tuck the arms in for the turn, then trace a fan with each mitten.
          const width = mix(0.287, 0.178 + 0.53 * Math.cos(angel.arm), back)
          hand.set(
            d * Math.cos(angel.roll) * width - 0.15 * rolling,
            0.105 - 0.05 * back + (0.233 - d * 0.183) * rolling,
            mix(-0.494, -0.352 + 0.53 * Math.sin(angel.arm), back),
          )
        } else if (downed)
          hand.set(
            (0.287 + 0.217 * fall) * d,
            0.105 - 0.025 * fall,
            -0.494 - 0.172 * step + 0.142 * fall * d,
          )
        else if (grip) {
          if (grip.saw) hand.set(grip.side * 0.044, d * 0.108, -grip.side * d * 0.054)
          else hand.set(0, -0.304, -grip.side * d * 0.146)
          root.worldToLocal(grip.loop.localToWorld(hand))
          hand.z += 0.021
        } else if (p.pushing && runner) {
          // Mitten origin is at the wrist, 21 mm behind the palm.
          hand.set(0.277 * d, 0.921, 1.16)
          root.worldToLocal(runner.localToWorld(hand))
          hand.z += 0.021
        } else if (flourish > 0) {
          const sweep = weaving * Math.PI * 3.62
          const lift = tableHeight + 0.16 + 0.11 * Math.sin(sweep + d * 0.96)
          const pull =
            mat === bowMat ? Math.sin(Math.PI * T.MathUtils.smoothstep(weaving, 0.54, 0.93)) : 0
          const width = 0.322 + 0.149 * Math.cos(sweep) + 0.148 * pull
          hand.lerp(new V(width * d, lift, -0.343 - 0.076 * Math.sin(sweep)), flourish)
        } else if (raising && !carrying && !cheering && !riding) {
          hand.lerp(new V(0.13 * d, 1.743, -0.015), arms)
          hand.z -= Math.sin(Math.PI * arms) * 0.41
        } else if (p.pushing) hand.set(0.277 * d, 0.927, -0.319)
        else if (cheering) {
          if (d > 0 && tool) hand.copy(load.position)
          else {
            const cheer = time * (6.13 + index * 0.275) + index * 1.91 + d * 0.4
            const raised = index % 3 !== 0 || d > 0
            hand.set(
              d * (0.536 + 0.128 * Math.cos(cheer)),
              raised
                ? 1.657 + 0.124 * Math.sin(cheer) + 0.115 * spring
                : 1.105 + 0.134 * Math.cos(cheer),
              -0.112 - 0.09 * Math.cos(cheer),
            )
          }
        } else if (eating) {
          if (d === 1) hand.lerp(load.position, 1 - smooth(eaten, 252, 430))
        } else if (p.horse && (!item || cargo) && playing <= 0.001) {
          if (item && d === cargo?.side) {
            hand.copy(load.position)
            if (!tool) {
              hand.y -= item.kind === 'barrel' ? 0.107 : 0.022
              hand.z += 0.093
            }
          } else {
            if (rear) hand.set(d * 0.216, 0.358, -0.498)
            else hand.set(d * 0.218, 0.381, -0.426)
            hand.y += saddleDrop * (1 - settle)
          }
        } else if (tool) {
          if (playing > 0.001) {
            if (d > 0) hand.copy(load.position)
            const hold = new V(-0.067 * d, d > 0 ? -0.09 : 0.146, 0.032)
            hand.lerp(hold.applyQuaternion(load.quaternion).add(load.position), playing)
          } else if (nock) {
            if (d === 1) hand.copy(nock)
            else hand.set(0, -0.103, 0).applyQuaternion(load.quaternion).add(load.position)
          } else if (d === 1) hand.copy(load.position)
          else if (wandLift > 0.001)
            hand.lerp(
              shoulder
                .clone()
                .add(
                  new V(
                    -0.31 - 0.19 * dance.open + 0.091 * dance.reach,
                    0.025 + 0.132 * dance.open + 0.443 * dance.reach,
                    -0.274 + 0.18 * dance.open + 0.146 * dance.reach,
                  ),
                ),
              wandLift,
            )
          else if (item?.kind === 'shotgun')
            hand
              .set(-0.046, 0.03, mix(-0.48 + 0.23 * pump, -0.24, fold))
              .applyQuaternion(load.quaternion)
              .add(load.position)
          else if (block)
            hand.lerp(
              new V(0, braceGrip, 0).applyQuaternion(load.quaternion).add(load.position),
              guard,
            )
          else if (loadUp || drive)
            hand.lerp(new V(-0.08, 1.05 + 0.14 * loadUp, -0.475), Math.max(loadUp, drive))
          else if (action > 0.01) hand.lerp(new V(0.253, 1.01, -0.638), action)
        } else if (carrying) {
          const target = new V(d * span, 0.018, 0.058)
          if (cargoRoll) target.multiplyScalar(load.scale.x)
          hand.copy(target.applyQuaternion(load.quaternion).add(load.position))
        } else if (crouch > 0)
          hand.lerp(new V(d * 0.19, 0.42 + 0.11 * helping, -0.32 - 0.27 * helping), crouch)
        else if (reach > 0) hand.lerp(new V(d * 0.117, 0.694, -0.588), reach)
        else if (riding) hand.set(0.221 * d, 0.394, -0.225)
        else if (jumping) hand.set(0.641 * d, 1.038, 0.161)
        else if (skiPole.visible) {
          hand.set(
            0.33 * d,
            0.966 + bob - 0.135 * step - 0.176 * glide,
            -0.174 + 0.286 * step - 0.137 * glide,
          )
        }
        if (toss < 310 && d < 0) hand.lerp(new V(-0.34, 1.02, -0.49), cock)
        if (toss >= 0 && toss < 310 && d > 0 && !item) {
          const drop = smooth(toss, 0, 148)
          hand.lerp(new V(0.33 - 0.43 * drop, 1.55 - 0.75 * drop, -0.39 - 0.26 * drop), follow)
        }
        if (d === 1 && since < 422 && !p.slip && !angel && !block && !roll) {
          const recover = p.pushing ? hand.clone() : new V(0.246, 0.665, -0.12)
          const wind = clamp(since / 98, 0, 1),
            punch = T.MathUtils.smoothstep(since, 92, tune.windup)
          hand.lerp(new V(0.64, 1.32, 0.08), wind)
          const span = partner ? Math.hypot(p.x - partner.x, p.z - partner.z) : 1.1
          const target = new V(0.05, 1.207, -clamp(span - 0.19, 0.44, 1.52))
          if (p.pushing) target.applyAxisAngle(up, yaw - p.aim)
          hand.lerp(target, punch)
          hand.lerp(recover, T.MathUtils.smoothstep(since, tune.windup + 33, 422))
        }
        if ((!carrying || (tool && d < 0)) && (brace || seated)) {
          if (brace) hand.lerp(new V(0.684 * d, 1.12 - 0.24 * wobble * d, -0.074), brace)
          if (seated) hand.lerp(new V(0.417 * d, 0.095, 0.48), seated)
          hand.z -= 0.34 * push
        }
        if (hit && !p.pushing && !nock && !grip && !block && !roll) hand.y += hit * 0.27
        if (tug && hole && (!carrying || (tool && d < 0)))
          hand.lerp(new V(0.193 * d, 0.45, -0.55 * dist(p, hole)), tug)
        if (wet) {
          const flail = 1 - smooth(wetAge, 205, 575)
          hand.lerp(
            new V(
              d * (0.554 + 0.052 * flail),
              mix(ground - at.y + 0.091, 1.29 + 0.16 * d, flail) + 0.015 * shiver,
              -0.393 + 0.25 * flail,
            ),
            wet,
          )
          if (helper)
            hand.lerp(new V(0.193 * d, ground - at.y + 0.45, -0.45 * dist(p, helper)), grab)
        }
        if (drinking && cup && d < 0) {
          const raise = smooth(sip, 0, 258) * (1 - smooth(sip, 510, 810))
          hand.lerp(body(-0.184, 1.19, -0.385), raise)
          cup.position.copy(hand)
          cup.rotation.x = 0.64 * smooth(sip, 209, 389) * (1 - smooth(sip, 486, 662))
          cup.scale.setScalar(smooth(sip, 0, 110) * (1 - smooth(sip, 681, 810)))
        }
        if (stackRise && !lifting && !item) {
          hand.x += d * 1.36 * stackRise
          hand.y += 1.48 * stackRise
        }
        if (roll && (!item || (tool && d < 0 && !nock && item.kind !== 'shotgun')))
          hand.lerp(new V(d * 0.346, 0.51 + 0.064 * d, -0.29), fold)
        const pole = nock && d === 1 ? new V(0.9, -0.25, 0.93) : new V(0.63 * d, -1, 0.47)
        if (block) pole.x += d * (0.72 * guard + 0.67 * impact)
        if (angel) pole.x *= Math.cos(angel.roll)
        if (draw > 0) pole.z += draw * 0.92
        const elbow = joint(shoulder, hand, pole, 0.275)
        segment(arm, shoulder, elbow, 0.26)
        segment(fore, elbow, hand, 0.259)
        mitt.position.copy(hand)
        if (skiPole.visible) {
          skiPole.position.copy(hand)
          skiPole.position.z -= 0.021
          skiPole.rotation.set(-0.53 - 0.41 * step - 0.53 * glide, 0, 0.097 * d)
        }
        mitt.rotation.set(
          p.pushing || grip ? 0 : -0.54 * step * (1 - Math.max(fold, guard)),
          angel ? d * (Math.PI / 2 + angel.arm) * back : 0,
          0,
        )
        if (block) mitt.quaternion.slerp(load.quaternion, guard)
        if (roll && item && tool && d === 1 && !nock) mitt.quaternion.slerp(load.quaternion, fold)
        mitt.scale.x = d
      }
      const solid = cheering || inside || onDeck(at.x, at.z) || onBridge(at.x, at.z)
      shade.visible = !p.on && !riding && solid
      if (!p.on && !riding && !cheering && !wet && !inside) {
        if (!downed && !solid)
          trailShadow(
            m.shadows.cast,
            at,
            p.y,
            m.lamps.value * (0.7 - 0.59 * m.daylight.value) * (1 - fall) * (1 - seated),
          )
        m.shadows.cast(
          at.x,
          at.z,
          0.894,
          downed ? 1.11 : 0.763 + 0.5 * seated,
          0.74 - 0.17 * run - 0.21 * Math.min(1, p.y),
          yaw,
        )
      }
      if ((fall || seated) && !solid)
        m.shadows.cast(
          at.x + (fall ? 0.684 : -0.49) * Math.sin(yaw),
          at.z - (fall ? 0.684 : -0.49) * Math.cos(yaw),
          0.754,
          0.986,
          0.84 * (fall + seated),
          yaw,
        )
      shade.position.y = cheering ? 0.006 - hop : (0.046 - p.y) / scale
      shade.position.x = dance.shift
      shade.position.z = -0.19 * fall
      shade.scale.y = 1 + 2.04 * fall
      shade.material.opacity =
        0.72 + 0.261 * fall - 0.19 * run - 0.21 * Math.min(1, p.y + dance.hop)
    },
  }
}

// The crew have unique heads, coats and cloth but share these rigid parts.
// Read the final IK matrices after Three updates the scene, before it builds
// either render list. Stencilled parts stay with the local player.
export function crewLimbs(scene: T.Scene, models: Models, crew: ReturnType<typeof elf>[]) {
  const paint = forInstances(models.finished)
  const reflection = new T.Matrix4().makeScale(-1, 1, 1)
  const local = new T.Matrix4()
  function group(name: string, side?: 'Left' | 'Right') {
    const pieces = crew.map(({ root }) => {
      const parts = root.getObjectsByProperty('name', name) as Model[]
      return { root, parts: side ? [parts[side === 'Left' ? 0 : 1]] : parts }
    })
    const batch = new T.InstancedMesh(
      models.geometry(name),
      paint,
      side ? crew.length : crew.length * 2,
    )
    batch.name = 'Crew' + (side ?? '') + name
    // A negative instance determinant reverses the winding. Reflect the
    // entire left batch so Three flips the front face for that draw and
    // every instance remains right-handed, including in the depth pass.
    const left = side === 'Left'
    if (left) {
      batch.scale.x = -1
      batch.updateMatrixWorld()
    }
    batch.castShadow = batch.receiveShadow = true
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.count = 0
    scene.add(batch)
    return { batch, pieces, left }
  }
  const batches = [
    ...['Thigh', 'Shin', 'Boot', 'Snowshoe', 'Ski', 'SkiPole', 'Sleeve', 'Forearm'].map((name) =>
      group(name),
    ),
    group('Mitten', 'Left'),
    group('Mitten', 'Right'),
  ]
  return (batching = true) => {
    // The cabin has its own scene. Release all shared parts on entry,
    // including those of guests who have yet to come through the door.
    for (const { batch, pieces, left } of batches) {
      batch.count = 0
      for (const { root, parts } of pieces) {
        if (batching && !root.visible) continue
        for (const part of parts) {
          if (!batching || part.material !== models.finished) {
            part.layers.enable(0)
            continue
          }
          part.layers.disable(0)
          if (part.visible) {
            const matrix = left
              ? local.multiplyMatrices(reflection, part.matrixWorld)
              : part.matrixWorld
            batch.setMatrixAt(batch.count++, matrix)
          }
        }
      }
      batch.visible = batch.count > 0
      if (!batch.visible) continue
      batch.instanceMatrix.needsUpdate = true
      batch.computeBoundingSphere()
    }
  }
}
