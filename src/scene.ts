import { resultPortraits } from './client/elf-portrait.ts'
import type { PathHistory } from './client/path-history.ts'
import { indoors } from './game/interior.ts'
import { arrows } from './archery.ts'
import { launch, releasedArrow } from './game/bow.ts'
import { logRise } from './game/timber.ts'
import { reactions } from './faces/reactions.ts'
import { LobbySlaps, lobbyPortrait } from './lobby.ts'
import { arrivalMagic } from './arrivals.ts'
import type { FaceStyle } from './faces/rig.ts'
import type { ChaseCamera } from './camera.ts'
import { clear } from './game/movement.ts'
import { tableWork } from './game/interaction.ts'
import { blastPreview, thrownItems } from './blast.ts'
import { assault } from './coal.ts'
import { powder } from './powder.ts'
import { cannonView } from './cannon-view.ts'
import { sawView } from './saw-view.ts'
import { horseView } from './horse-view.ts'
import { hitchedSled } from './game/tow.ts'
import { horseSlots, riderSlot, type HorseSlot } from './game/mounts.ts'
import { visibility } from './visibility.ts'
import { crows } from './crows.ts'
import { guardRanks } from './guard-ranks.ts'
import { visitor } from './visitor.ts'
import * as T from 'three'
import { spawn } from './game/yard.ts'
import { crownFor, live, projectiles, type World } from './game/world.ts'
import type { Guide } from './client/guide.ts'
import { freezing, nearbyHole } from './game/ice.ts'
import { dist } from './game/geometry.ts'
import { angelLinger, snowAngel } from './game/snow-angel.ts'
import { casting } from './game/machine.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { elfSupport, snowCover, snowDepth } from './game/snowpack.ts'
import { Models } from './models.ts'
import { createEnvironment } from './environment.ts'
import { effects } from './effects.ts'
import { tracks } from './tracks.ts'
import { goods, marker } from './goods.ts'
import { trophy } from './trophy-art.ts'
import { crewLimbs, elf } from './elf.ts'
import { compilePass, compileView, drawPixel, prepareDraws, resolvePrograms } from './scene-draw.ts'
import { finishWarmup } from './canvas.ts'
import { cabin } from './cabin.ts'
import { temporaryRoom } from './temporary-room.ts'
import { holiday } from './holiday.ts'
import { finales } from './endings.ts'

export async function loadModels(progress: (fraction: number) => void) {
  const models = new Models()
  await models.load(['kit', 'beasts', 'snacks', 'horse'], progress)
  return models
}

// Instanced batches often share both a material and a geometry with other
// passes. Release each only once, including the hidden shadow and portrait
// passes. Three can re-upload the decoded model buffers in the next scene.
function releaseDraws(...roots: T.Object3D[]) {
  const geometries = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  const textures = new Set<T.Texture>()
  for (const root of roots)
    root.traverse((obj) => {
      if (
        obj instanceof T.DirectionalLight ||
        obj instanceof T.SpotLight ||
        obj instanceof T.PointLight
      )
        obj.shadow.dispose()
      if (obj instanceof T.InstancedMesh) obj.dispose()
      if (
        obj instanceof T.Mesh ||
        obj instanceof T.Line ||
        obj instanceof T.Points ||
        obj instanceof T.Sprite
      ) {
        geometries.add(obj.geometry)
        if (Array.isArray(obj.material)) for (const mat of obj.material) materials.add(mat)
        else materials.add(obj.material)
        if (obj.customDepthMaterial) materials.add(obj.customDepthMaterial)
      }
    })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) {
    if ('map' in material && material.map instanceof T.CanvasTexture) textures.add(material.map)
    if (material instanceof T.ShaderMaterial)
      for (const uniform of Object.values(material.uniforms))
        if (uniform.value instanceof T.CanvasTexture || uniform.value instanceof T.DataTexture)
          textures.add(uniform.value)
  }
  for (const texture of textures) texture.dispose()
  // Three releases a WebGL program with its last material. Keep one
  // generation of materials alive until their replacements have drawn.
  // This transfers shared program references without retaining old maps
  // between campaigns or touching renderer internals.
  return () => {
    for (const material of materials) material.dispose()
    materials.clear()
  }
}

export async function build(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  m: Models,
  progress: (fraction: number) => void,
  style: FaceStyle = 'light',
  startLow = false,
) {
  // Leave room for input and newer room snapshots between the layout,
  // landscape, actor and shader work. Snow preparation yields per row.
  async function checkpoint(fraction: number) {
    progress(fraction)
    if (!document.hidden) await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  if (style === 'original' && !m.meshes.has('Head0')) await m.loadPack('heads')
  renderer.localClippingEnabled = true
  const fx = effects(scene, m)
  const arrivals = arrivalMagic(scene)
  let lobbySlaps = new LobbySlaps()
  const trail = tracks(renderer, scene, fx.step, m.powder)
  await checkpoint(0.06)
  const environment = await createEnvironment(scene, m, renderer, trail.texture, () =>
    checkpoint(0.14),
  )
  await checkpoint(0.22)
  m.flush(scene)
  m.view.filterCasters(scene)
  const avatars = spawn.map((_, i) => elf(scene, m, i, style, fx.plant))
  m.mirror.mount(avatars)
  const perform = avatars.map(() => reactions())
  const outlines = avatars.map((a) => visibility(m, a))
  const pose = crewLimbs(scene, m, avatars)
  const props = goods(scene, m, camera.position, fx.turrets),
    ring = marker(scene, environment.maps.layer.beacon.value, m.powder)
  // Fit the skins before Low can simplify the animal's source triangles.
  // The hidden loading draw also warms the shared rigid coat shader.
  trophy(m, m.warmup, 'wolfHead')
  trophy(m, m.warmup, 'wolfHat')
  // Placing a kit can pull the camera back far enough to reveal a barrel.
  m.make('Powder', m.warmup)
  const hand = new T.Vector3()
  const patrol = guardRanks(scene, m)
  const enemies = visitor(scene, m, hand, patrol, fx.turrets)
  const flock = crows(scene, m)
  const assaultFX = assault(scene)
  m.flashPosition.value = assaultFX.spill.position
  const blast = blastPreview(scene)
  const shafts = arrows(scene, m.shadows)
  const inFlight = thrownItems(scene, m)
  const powderFX = powder(scene)
  const cannon = cannonView(scene, m, assaultFX.spill)
  const saws = sawView(scene, m)
  const horse = horseView(scene, m, trail.hoof, fx.hoof)
  const horses: Partial<Record<HorseSlot, typeof horse>> = { horse }
  const endings = finales(scene, m, [environment.treeLight, assaultFX.spill])
  let loft: ReturnType<typeof cabin> | undefined
  let fallback: ReturnType<typeof temporaryRoom> | undefined
  let enteredAt: number | undefined
  const otherScenes = new Set<T.Scene>()
  let intruders: ReturnType<typeof visitor> | undefined
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let vacation: ReturnType<typeof holiday> | undefined
  const portraits = resultPortraits(renderer, m)
  const casters = prepareDraws(scene, () => {
    pose()
    patrol.pose()
  })
  // Exercise the first draws that otherwise stall Practice and the
  // opening of the siege. Borrow buffers for the High loading pixel
  // without moving a live actor during a context restore.
  const samples = new T.Group()
  const warmed = new Set<T.BufferGeometry>()
  function warmPart(part?: T.Object3D) {
    if (!(part instanceof T.Mesh) || warmed.has(part.geometry)) return
    warmed.add(part.geometry)
    const sample = new T.Mesh(part.geometry, part.material)
    sample.frustumCulled = false
    sample.receiveShadow = part.receiveShadow
    sample.castShadow = part.castShadow
    sample.customDepthMaterial = part.customDepthMaterial
    samples.add(sample)
  }
  warmPart(environment.iceTile)
  warmPart(scene.getObjectByName('WolfFur'))
  warmPart(scene.getObjectByName('WolfMask'))
  warmPart(scene.getObjectByName('YuleSuit'))
  horse.root.traverse((part) => {
    if (part.name.startsWith('Horse')) warmPart(part)
  })
  const simplify = async () => {
    const { lowGraphics } = await import('./low-graphics.ts')
    return lowGraphics(renderer, scene, camera, m, environment)
  }
  let prepared: ReturnType<typeof simplify> | undefined
  let low: Awaited<ReturnType<typeof simplify>> | undefined
  // Three keeps the old driver's disposal callbacks on render targets
  // across a context reset. Detach them before the next resize or switch.
  function releaseTargets() {
    trail.dispose()
    m.shadows.dispose()
    low?.dispose()
  }
  function contextLost() {
    releaseTargets()
    m.sunlight?.reset()
  }
  renderer.domElement.addEventListener('webglcontextlost', contextLost)
  let requested = false
  let pendingLowWarmup = false
  async function setLow(value: boolean) {
    requested = value
    if (value === m.low) return
    // A player can switch straight back to High while the Low-only module
    // is still loading. Never apply an obsolete request.
    if (value) {
      const mode = await (prepared ??= simplify())
      if (!requested || m.low) return
      low = mode
    }
    low!.select(value)
    trail.setLow(value)
    if (!value) {
      low!.dispose()
      low = undefined
    } else if (pendingLowWarmup) {
      // A live switch uses a different render target and no shadows.
      // Warm the hidden gear on that target before the first craft.
      m.warmup.visible = true
      try {
        // Never yield to a live frame with the spare equipment visible.
        low!.drawLane()
        pendingLowWarmup = false
      } finally {
        m.warmup.visible = false
      }
    }
  }
  function render(world: T.Scene, eye: T.Camera) {
    if (world !== scene) otherScenes.add(world)
    if (m.sunlight) m.sunlight.active.value = world === scene
    if (low) low.render(world, eye)
    else renderer.render(world, eye)
  }
  for (const mesh of m.warmup.children) mesh.frustumCulled = false
  m.warmup.visible = false
  scene.add(m.warmup)
  // Submit the programs together. With several views sharing ANGLE,
  // compileAsync's per-material status queries can stall for over a minute.
  // Poll one bounded fence while the CPU builds the terrain. The hidden
  // draw in prepare() still resolves any unfinished pipeline on first use.
  if (!startLow) {
    compileView(renderer, scene, camera)
    compilePass(renderer, m.sun.shadow.map as T.WebGLRenderTarget, casters, camera, scene)
    m.shadows.compile(renderer)
    m.mirror.compile(renderer)
  }
  await Promise.all([
    startLow ? undefined : finishWarmup(renderer),
    environment.shapeSnow((t) => progress(0.32 + t * 0.68)),
  ])
  return {
    avatars,
    portraits,
    models: m,
    setLow,
    render,
    retire() {
      requested = false
      fx.silence()
      renderer.domElement.removeEventListener('webglcontextlost', contextLost)
      // Low temporarily swaps index buffers on the shared model library.
      low?.select(false)
      releaseTargets()
      portraits.dispose()
      environment.dispose()
      m.mirror.dispose()
      m.trail.dispose()
      m.firelight.dispose()
      m.reeds.map.dispose()
      const release = releaseDraws(
        scene,
        samples,
        casters,
        ...otherScenes,
        portraits.scene,
        trail.pass,
        m.shadows.pass,
      )
      renderer.renderLists.dispose()
      return release
    },
    // Some drivers defer pipeline setup until the first actual draw, even
    // after linking. Pay that cost during loading on one hidden pixel.
    async prepare(camera: T.Camera, step?: (fraction: number) => Promise<void>) {
      // Creating the multisample target can wait on pending WebGL commands.
      // Allocate it only after the main scene has finished compiling.
      portraits.prepare()
      if (step) await step(0.25)
      environment.prepare()
      if (step) await step(0.5)
      trail.prepare()
      if (step) await step(0.75)
      pendingLowWarmup = !low
      const { root: sample, ribbon } = avatars[0]
      const visible = sample.visible
      const sweeping = ribbon.visible
      try {
        m.warmup.visible = true
        // Low skips the full compile. Draw one elf with the blade trail
        // to keep the first block and the first stride free of shader links.
        sample.visible = ribbon.visible = true
        if (low) {
          await low.prepare()
          return
        }
        scene.add(samples)
        powderFX.prepare(camera)
        assaultFX.prepare(camera)
        outlines[0](true)
        resolvePrograms(renderer)
        drawPixel(renderer, scene, camera)
      } finally {
        m.warmup.visible = false
        samples.removeFromParent()
        outlines[0](false)
        sample.visible = visible
        ribbon.visible = sweeping
        powderFX.reset()
        assaultFX.reset()
        trail.reset()
      }
    },
    silence: fx.silence,
    recorder: fx.recorder,
    door: fx.door,
    reset(dawn: boolean) {
      if (dawn) {
        avatars.forEach((a) => a.reset())
        trail.reset()
        environment.reset()
      }
      fx.reset(dawn)
      arrivals.reset()
      lobbySlaps = new LobbySlaps()
      assaultFX.reset()
      powderFX.reset()
    },
    update(
      s: World,
      people: Elf[],
      now: number,
      dt: number,
      camera: ChaseCamera,
      ears: T.Matrix4,
      guide?: Guide,
      emptyLobby = false,
      paths?: PathHistory,
    ) {
      if (m.sunlight) m.sunlight.active.value = false
      const age = Math.max(0, now - s.started) / 1000
      // Downloads may already be complete. Only open the shared cabin
      // on entry, at a tally leading to upgrades, or on a direct join.
      const inside = indoors(people[0]) && (live(s) || s.phase === 'tally')
      const dream = s.phase === 'snowflake'
      const upgrading = s.phase === 'tally' && s.day < s.days && s.bank > 0
      if (!loft && (inside || dream || upgrading) && m.request('cabin')) {
        low?.includeNewModels()
        loft = cabin(m)
        otherScenes.add(loft.scene)
        intruders = undefined
      }
      if (!inside) enteredAt = undefined
      else if (!loft && !fallback) {
        enteredAt ??= performance.now()
        if (performance.now() - enteredAt >= 2500) fallback = temporaryRoom()
      }
      if (loft && upgrading && !inside) loft.prepare(age, renderer, low?.frame ?? null)
      const beach = s.phase === 'vacation'
      const won = s.phase === 'tally' && s.day === s.days && s.tally?.missing.length === 0
      if (!vacation && (won || beach) && m.request('shore')) {
        low?.includeNewModels()
        vacation = holiday(m, style !== 'original')
        otherScenes.add(vacation.scene)
      }
      if (won) vacation?.prepare(s.round, people, age, renderer, low?.frame ?? null)

      // No placeholder yard behind a different view. Keep the HUD and
      // network live while the canvas fades through black.
      const room = loft ?? fallback
      if ((inside && !room) || (dream && !loft) || (beach && !vacation)) return
      const parent = inside && room ? room.occupants : scene
      if (avatars[0].root.parent !== parent) {
        arrivals.reset()
        avatars.forEach((a, i) => {
          outlines[i](false)
          parent.add(a.root)
        })
        if (inside) pose(false)
      }
      if (inside && room) {
        const loft = room
        const lens = loft.enter(reducedMotion.matches ? 2 : age, camera, s, now)
        m.eyeTarget.value.set(0, 0.85, 0).applyMatrix4(lens.matrixWorldInverse)
        props.begin()
        avatars.forEach((a) => (a.root.visible = false))
        const guests = people.filter(indoors)
        // The cabin uses individual meshes, outside the yard's instancing passes.
        if (s.enemies.some(indoors)) intruders ??= visitor(loft.occupants, m)
        intruders?.(s, now, dt, guests[0])
        flock(s, now, guests[0], false, parent)
        fx.update(s, guests, now, dt, ears)
        for (const p of guests) {
          if (p.sleepRound || (s.phase === 'tally' && s.bedtime)) continue
          const rig = avatars[p.i]
          rig.update(p, now, dt, guests, p.hand, null, live(s) ? fx.floorStep : undefined)
          rig.face?.apply(perform[p.i](s, p, guests, now))
          rig.wear(crownFor(s, p))
          if (p.hand && p.hand.kind !== 'bow') props.inHand(p.hand, rig.load)
        }
        props.floorItems(s, now, people[0], parent)
        props.finish()
        render(loft.scene, lens)
        return null
      }
      const waiting = s.phase === 'waiting'
      if (waiting && !emptyLobby) {
        people = lobbyPortrait(people, camera.position)
        lobbySlaps.update(people, now)
      }
      fx.update(s, people, now, dt, ears)
      powderFX.update(s, now, camera)
      // Render the loft through its own lens. Leave the chase camera and
      // the valley's snow and shadow buffers untouched until dawn.
      if (dream && loft) {
        loft.update(reducedMotion.matches ? 2 : age, s, camera.aspect, innerWidth <= 690)
        render(loft.scene, loft.camera)
        return null
      }
      if (beach && vacation) return vacation.update(s, people, age, camera)
      const { cinema, actors: cast } = endings(s, people, age, camera)
      const actors = emptyLobby
        ? []
        : arrivals.update(s, waiting ? people : cast, dt, reducedMotion.matches)
      // The yard still needs its light and camera target before the
      // first elf appears through the cloud.
      const me = s.phase === 'defeat' ? actors[0] : people[0]
      if (cinema) m.eyeTarget.value.set(0, 0, -4.11)
      else {
        const float = elfSupport(!!me.footwear, !!me.sled, !!me.horse)
        const rise = snowDepth(me.x, me.z, snowCover(s, now)) * float
        m.eyeTarget.value
          .set(me.x, elevation(me.x, me.z) + rise + me.y + 1, me.z)
          .applyMatrix4(camera.matrixWorldInverse)
      }
      if (cinema) {
        m.wall.normal.set(0, 1, 0)
        m.wall.constant = camera.far
      } else m.wall.copy(camera.wall)
      environment.update(s, waiting ? people : actors, now, dt, camera)
      m.shadows.begin(camera.position.x, camera.position.z)
      const mounts = enemies(s, now, dt, me, cinema)
      const birds = flock(s, now, me, !!cinema)
      shafts(s, now, mounts, birds)
      blast(s, me)
      inFlight(s, now)
      const boss = s.phase === 'siege' ? s.enemies.find((e) => e.kind === 'santa') : undefined
      assaultFX.update(s, now, boss, hand, camera)
      // The attack resets the shared light each frame before the cannon
      // can use it for a muzzle flash.
      cannon.update(s, me, now, dt, camera.position)
      saws.update(s, me, now, dt)
      m.flashEnergy.value.copy(assaultFX.spill.color).multiplyScalar(assaultFX.spill.intensity)
      const danger = boss && Math.hypot(me.x - boss.x, me.z - boss.z) < 12.58
      avatars.forEach((a, i) => {
        a.root.visible = false
        outlines[i](i === me.i && !!danger)
      })
      props.begin()
      props.update(s, me, now, dt, fx.delivered)
      // The original rig warms all variants. Build a second rig only
      // when its horse arrives, including a join after the fourth dawn.
      for (const slot of horseSlots) {
        let mount = horses[slot]
        if (!s[slot] && !mount?.root.visible) continue
        if (!mount) {
          mount = horses[slot] = horseView(scene, m, trail.hoof, fx.hoof, slot)
          // Keep the new animated material and depth pass reachable for
          // disposal even if Low or distance has hidden the moving locks.
          warmPart(mount.root.getObjectByName('HorseTail'))
        }
        const hitched = hitchedSled(s, slot)
        mount.update(s, now, dt, camera, hitched && props.runner(hitched.id))
      }
      const throws = projectiles(s)
      for (const p of actors) {
        if (!cinema && indoors(p)) continue
        const rig = avatars[p.i]
        if (!cinema && p.i !== me.i && m.hidden(p) && !clear(me, p, undefined, s)) continue
        const toss = throws.findLast((g) => g.owner === p.id)
        const item: Elf['hand'] =
          toss && now < toss.releaseAt && p.hp
            ? { kind: 'landAt' in toss ? 'snowball' : 'grenade', id: toss.id }
            : p.hand
        const logLift = !cinema && !p.sled && !p.horse ? logRise(s, p) : 0
        const work = tableWork(p, s)
        const dancing = !cinema && casting(p, s, now)
        rig.update(
          p,
          now,
          dt,
          actors,
          item,
          s.phase === 'freedom' ? age : null,
          live(s) || (waiting && p.roaming) ? trail.stamp : undefined,
          p.horse ? horses[riderSlot(s, p.id)]?.body : p.sled ? props.runner(p.sled) : undefined,
          s.phase === 'defeat' ? age : undefined,
          work?.owner === p.id ? work : undefined,
          toss?.releaseAt,
          waiting && !p.roaming,
          logLift,
          item?.kind === 'bow' ? (releasedArrow(s, p, now) ?? launch(s, p, now)) : undefined,
          item?.kind === 'shotgun' && now - p.fireAt < 380
            ? s.flashes.findLast((f) => f.spread && f.at === p.fireAt && f.victimId === p.id)?.spread
            : undefined,
          !cinema ? nearbyHole(s, p) : null,
          !cinema ? (props.grip(p.id) ?? cannon.grip(s, p) ?? saws.grip(p)) : undefined,
          !cinema ? s : undefined,
          paths,
          dancing,
        )
        rig.face?.apply(perform[p.i](s, p, actors, now, dancing))
        rig.wear(crownFor(s, p), cinema ? Infinity : now)
        if (item && item.kind !== 'bow') props.inHand(item, rig.load, dancing ? now : 0)
      }
      // A quality switch starts with a clean atlas. Replay the crew's
      // cuts and rebuild the hollows under the fallen cast.
      if (
        live(s) ||
        s.phase === 'defeat' ||
        (waiting && people.some((p) => p.roaming)) ||
        s.blood.length
      )
        trail.update(s, now, dt, actors, paths)
      props.finish()
      m.shadows.render(renderer)
      if (!low) m.mirror.render(renderer, camera)
      // Both the fractured rim and the angel mark the rescue spot. Keep
      // the HUD direction without washing them out in the gold glow.
      const rescue = guide?.playerId && s.players[guide.playerId]
      const angel = rescue && snowAngel(rescue, now, angelLinger)
      const marked = rescue && (freezing(s, rescue.id) || (angel && dist(rescue, angel) < 1.6))
      ring(now, live(s) && !marked ? guide : undefined)
      return scene
    },
  }
}
