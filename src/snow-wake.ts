import * as T from 'three'
import { snowFrame, snowSpace } from './snow-frame.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { horseSlots } from './game/mounts.ts'
import type { PathHistory } from './client/path-history.ts'
import type { TrailStamp } from './game/snow-paths.ts'
import { dodging } from './game/duel.ts'
import { snowAngel } from './game/snow-angel.ts'
import { snowDepth, support } from './game/snowpack.ts'
import { bodyPrint, bootFront, type PackedSnow } from './packed-snow.ts'
import { angelPose } from './stride.ts'
import { elevation } from './game/terrain.ts'
import { random } from './random.ts'
import { clamp, type Vec } from './game/geometry.ts'

// One swept capsule per body, in the same MAX pass as bootprints. Alpha
// stores the depth of the furrow and green the ridge of displaced powder.
// Make the wall irregular in world space, so stopping or turning doesn't
// make the cut sparkle. Runners and paws use a shallower profile.
function plough(pass: T.Scene) {
  const brush = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      uniforms: { mapCenter: snowFrame() },
      vertexShader: `
        ${snowSpace}
        varying vec3 shape;
        varying vec4 mark;
        void main(){
          vec2 p=(instanceMatrix*vec4(position,1.)).xy;
          float w=length(instanceMatrix[0].xy), d=length(instanceMatrix[1].xy);
          float span=w-instanceMatrix[2][0];
          shape=vec3(2.*position.x,2.*position.y*d/span,d/span-1.);
          mark=vec4(p,instanceMatrix[2][2],instanceMatrix[3][2]);
          gl_Position=snowClip(p);
        }`,
      fragmentShader: `
        varying vec3 shape;
        varying vec4 mark;
        void main(){
          float r=length(vec2(shape.x,max(0.,abs(shape.y)-shape.z)));
          if(r>1.)discard;
          float lumps=sin(7.9*mark.x+3.1*mark.y)*sin(9.2*mark.y-5.3*mark.x);
          float crumb=sin(17.2*mark.x-10.5*mark.y)*sin(16.7*mark.y+8.4*mark.x);
          r+=.043*lumps+.018*crumb;
          // A second pass over the same footprint removes unsupported
          // pieces of the upper wall. The packed floor stays in place.
          float slip=max(0.,-mark.w)*smoothstep(.26,.72,r);
          r-=slip*(.104+.043*lumps+.032*crumb);
          float cut=1.-smoothstep(.213,.796,r);
          float rolled=1.-smoothstep(.0,.197,abs(r-.742));
          gl_FragColor=vec4(0.,max(0.,mark.w)*rolled*(.71+.19*lumps+.099*crumb),0.,cut*mark.z);
        }`,
    }),
    512,
  )
  brush.frustumCulled = false
  brush.count = 0
  brush.instanceMatrix.setUsage(T.DynamicDrawUsage)
  pass.add(brush)
  return brush
}

type Prone = { face: number; wings: number }
type Sweep = Vec & {
  at: number
  carry: number
  pressure: number
  width: number
  stride: number
  prone?: Prone
}
const chunkCount = 196

// A handful of transparent billboards travel with the larger fragments.
// They expand as the powder disperses. Grain and opacity fall off at the
// edges so the cloud breaks apart instead of drawing a row of circles.
function powderCloud(scene: T.Scene) {
  const plane = new T.PlaneGeometry(1, 1)
  const g = new T.InstancedBufferGeometry()
  const center = new T.InstancedBufferAttribute(new Float32Array(4 * chunkCount), 4)
  center.setUsage(T.DynamicDrawUsage)
  g.setIndex(plane.index)
  g.setAttribute('position', plane.getAttribute('position'))
  g.setAttribute('centerAge', center)
  const dust = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      attribute vec4 centerAge;
      varying vec3 plume;
      void main(){
        float t=centerAge.w;
        vec4 c=modelViewMatrix*vec4(centerAge.xyz,1.);
        float fade=smoothstep(.022,.087,t)*(1.-smoothstep(.103,.55,t));
        plume=vec3(2.*position.xy,fade*(1.-smoothstep(11.,25.,-c.z)));
        c.xy+=(.161+.858*t)*position.xy;
        gl_Position=projectionMatrix*c;
      }`,
      fragmentShader: `
      varying vec3 plume;
      void main(){
        float a=1.-dot(plume.xy,plume.xy);
        if(a<=0.)discard;
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float veil=.218+.079*sin(14.*plume.x+6.*plume.y)*cos(12.*plume.y);
        gl_FragColor=vec4(.68,.8,1.,plume.z*a*a*(veil+.138*step(.931,grain)));
        #include <colorspace_fragment>
      }`,
    }),
  )
  dust.frustumCulled = false
  dust.visible = false
  scene.add(dust)
  return {
    center,
    draw(count: number) {
      dust.visible = count > 0
      if (!count) return
      g.instanceCount = count
      center.needsUpdate = true
    },
  }
}

// Chunks split to either side of a moving body. Some roll back from the
// lip a moment later. They fall to the compacted floor under gravity,
// rather than hanging at a fixed height as the elf crosses a slope.
function slough(scene: T.Scene, pack: PackedSnow) {
  const mist = powderCloud(scene)
  const crumb = new T.IcosahedronGeometry(1, 1)
  const vertex = crumb.getAttribute('position')
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i),
      y = vertex.getY(i),
      z = vertex.getZ(i)
    const d = 1 + 0.23 * Math.sin(11.31 * x + 9.73 * y - 3.17 * z)
    vertex.setXYZ(i, d * x, d * y, d * z)
  }
  const clods = new T.InstancedMesh(
    crumb,
    new T.MeshLambertMaterial({ color: 0xbacdf8, emissive: 0x202344 }),
    chunkCount,
  )
  clods.instanceMatrix.setUsage(T.DynamicDrawUsage)
  clods.frustumCulled = false
  clods.receiveShadow = true
  clods.count = 0
  scene.add(clods)
  const pose = new T.Object3D()
  const rng = random(2305)
  let slot = 0
  const chunks = Array.from({ length: chunkCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    base: 0,
    size: 0,
    age: 0,
    spin: 0,
    landed: false,
  }))
  return {
    prepare() {
      clods.visible = true
      clods.count = 1
      mist.draw(1)
    },
    kick(
      p: Vec,
      dx: number,
      dz: number,
      speed: number,
      width: number,
      depth: number,
      cut: number,
      count: number,
    ) {
      const ground = elevation(p.x, p.z)
      for (let i = 0; i < count; i++) {
        const q = chunks[slot++ % chunks.length]
        const side = rng() < 0.5 ? -1 : 1
        const spill = rng() < 0.44
        const out = side * width * (spill ? 0.318 : 0.158 + rng() * 0.14)
        const ahead = spill ? -0.17 - rng() * 0.28 : 0.26 + rng() * 0.13
        const across = side * (spill ? -0.21 - rng() * 0.54 : 0.32 + rng() * 1.34)
        const along = (spill ? -0.32 : 0.17 * speed) + (rng() - 0.5) * 1.05
        q.x = p.x + ahead * dx - out * dz
        q.z = p.z + ahead * dz + out * dx
        q.y = ground + depth + (spill ? rng() * 0.12 : -rng() * 0.137)
        q.base = ground + depth * (spill ? 1 - cut : 0.95)
        q.vx = along * dx - across * dz
        q.vz = along * dz + across * dx
        q.vy = spill ? 0.18 + rng() * 0.51 : 0.79 + 1.89 * rng()
        q.spin = rng() * 16 - 8
        q.size = (0.006 + rng() ** 3 * 0.036) * (0.63 + 0.52 * depth)
        q.age = spill ? -0.076 - 0.204 * rng() : 0
        q.landed = false
      }
    },
    reset() {
      clods.count = 0
      clods.visible = false
      mist.draw(0)
      for (const q of chunks) q.size = 0
    },
    draw(dt: number) {
      clods.count = 0
      let billows = 0
      for (const q of chunks) {
        if (!q.size) continue
        q.age += dt
        if (q.age < 0) continue
        q.vy -= 11.2 * dt
        q.x += q.vx * dt
        q.y += q.vy * dt
        q.z += q.vz * dt
        // The far runner or a recent boot may have cut through this
        // spot since takeoff. Check the ground again on first contact.
        if (!q.landed && q.vy < 0 && q.y < q.base + 0.22) {
          q.base = elevation(q.x, q.z) + snowDepth(q.x, q.z, pack.remaining(q.x, q.z))
          if (q.y < q.base + q.size) {
            q.landed = true
            q.vy *= -0.22
            q.vx *= 0.54
            q.vz *= 0.54
            q.spin *= 1.42
          }
        }
        if (q.y < q.base - 0.08 || q.age > 0.72) {
          q.size = 0
          continue
        }
        const scale =
          q.size * Math.min(1, q.age * 25, (q.y - q.base + 0.08) * 7.4, (0.72 - q.age) * 6)
        pose.position.set(q.x, q.y, q.z)
        pose.rotation.set(q.spin * q.age, q.spin, q.age * 9)
        pose.scale.set(scale, scale * 0.77, scale * 1.31)
        pose.updateMatrix()
        clods.setMatrixAt(clods.count++, pose.matrix)
        if (q.age < 0.55 && q.size > 0.009)
          mist.center.setXYZW(billows++, q.x, q.y + 0.034, q.z, q.age)
      }
      mist.draw(billows)
      clods.visible = clods.count > 0
      if (clods.count) clods.instanceMatrix.needsUpdate = true
    },
  }
}

export function snowWake(scene: T.Scene, pass: T.Scene, pack: PackedSnow) {
  const brush = plough(pass)
  const bits = slough(scene, pack)
  const temp = new T.Object3D()
  const last = new Map<string, Sweep>()
  // Each entry is a short section of unsupported wall. Keep the queue
  // bounded even if the whole crew is rolling through deep snow at once.
  const settling = Array.from({ length: 64 }, () => ({ pose: new T.Matrix4(), at: 0 }))
  let queued = 0
  let cover = 0
  let history: PathHistory | undefined
  let cursor = 0
  function stamp(
    x: number,
    z: number,
    dx: number,
    dz: number,
    width: number,
    pressure: number,
    bank: number,
    bootFacing?: number,
  ) {
    // Shorten both ends of a boot stroke. Even a tiny backwards correction
    // as prediction comes to rest mustn't dig a full-width hole in front.
    const yaw = dx || dz ? Math.atan2(dx, -dz) : (bootFacing ?? 0)
    const span = bootFacing === undefined ? width : 2 * bootFront
    pack.press(x, z, dx, dz, width * 0.35, pressure, span * 0.35, yaw)
    // The plane's local Z is zero. Its unused column carries the pressure
    // and the shortening for the two caps, including on later slides.
    temp.position.set(x - 0.5 * dx, z - 0.5 * dz, bank)
    temp.scale.set(width, Math.hypot(dx, dz) + span, pressure)
    temp.rotation.z = yaw
    temp.updateMatrix()
    temp.matrix.elements[8] = width - span
    brush.setMatrixAt(brush.count++, temp.matrix)
  }
  // Stamp the exact route as well as the animated stroke. This fills in
  // bends skipped between display frames, without repeating the spray.
  const imprint: TrailStamp = (x, z, dx, dz, cover, sled) => {
    const depth = snowDepth(x - 0.5 * dx, z - 0.5 * dz, cover)
    // The sled lightly flattens the strip between the two deeper runner grooves.
    const width = sled ? 1.85 : 1.17 + 0.664 * depth
    const cut = sled ? 0.075 : 1 - support.boots
    // A stationary snowfall update has no heading. Repress only the
    // ground underfoot, without opening a new direction in the bank.
    const span = sled || dx || dz ? width : 2 * bootFront
    stamp(
      x,
      z,
      dx,
      dz,
      span,
      cover * cut,
      Math.min(1, depth * 2.7) * Math.sqrt(cut),
      sled ? undefined : 0,
    )
  }
  function sweep(
    id: string,
    p: Vec,
    width: number,
    floor: number,
    now: number,
    jump = 0,
    prone?: Prone,
    boots?: number,
  ) {
    // Never interpolate across teleports, respawns or a newly mounted seat.
    const before = last.get(id)
    const close =
      before &&
      now - before.at < 270 &&
      Math.abs(p.x - before.x) < 2.7 &&
      Math.abs(p.z - before.z) < 2.7
    const dx = close ? p.x - before.x : 0
    const dz = close ? p.z - before.z : 0
    const d = Math.hypot(dx, dz)
    const body = prone && bodyPrint(p, prone.face, cover)
    const depth = body?.depth ?? snowDepth(p.x, p.z, cover)
    if (body) width = body.width
    const cut = 1 - floor - jump / (depth || 1)
    if (depth < 0.01 || cut <= 0 || brush.count === brush.instanceMatrix.count) {
      if (before) last.delete(id)
      return
    }
    const pressure = cover * cut
    const current = before ?? { x: p.x, z: p.z, at: now, carry: 0, pressure, width, stride: 0 }
    if (
      close &&
      d < 0.002 &&
      current.pressure >= pressure - 0.005 &&
      width - current.width < 0.025 &&
      prone?.face === current.prone?.face &&
      (prone?.wings ?? 0) <= (current.prone?.wings ?? 0)
    ) {
      current.at = now
      return
    }
    const speed = clamp((d * 1000) / Math.max(1, now - current.at), 0, 12)
    let loose = false
    if (d > 0.001 && depth > 0.12) {
      // Probe the snow in front of the cut. Already packed snow sends
      // only a few crystals up when we walk back down the same trench.
      const probe = (boots === undefined ? width * 0.41 : bootFront) / d
      const pressed = pack.pressure(p.x + dx * probe, p.z + dz * probe)
      const fresh = Math.max(0.028, 1 - pressed / pressure)
      loose = fresh * depth * cut > 0.46 && (current.stride % 0.17) + d >= 0.17
      current.carry += d * (11 + 43 * cut) * Math.min(1, depth * 1.45) * fresh
      const count = Math.floor(current.carry)
      if (count) {
        bits.kick(p, dx / d, dz / d, speed, width, depth, cut, Math.min(16, count))
        current.carry -= count
      }
    }
    current.x = p.x
    current.z = p.z
    current.at = now
    current.pressure = pressure
    current.width = width
    current.prone = prone
    current.stride += d
    if (!before) last.set(id, current)
    const bank = Math.min(1, depth * 2.7) * Math.sqrt(cut)
    if (body && prone) {
      // Keep the head-to-heel span separate from travel so turning in
      // place opens a new cut without throwing a stride's worth of powder.
      const { x, z, dx, dz } = body
      if (prone.wings && brush.count + 2 < brush.instanceMatrix.count) {
        // Widen the floor beneath the moving mittens and heels. The
        // separate angel brush still paints the precise cuff and hem.
        for (const side of [-1, 1]) {
          const offset = side * prone.wings * 0.33
          stamp(
            x - 0.117 * dx - offset * dz,
            z - 0.117 * dz + offset * dx,
            0.78 * dx,
            0.78 * dz,
            width * 0.81,
            pressure,
            bank * 0.55,
          )
        }
      }
      stamp(x, z, dx, dz, width, pressure, bank)
    } else {
      if (floor === support.boots) width *= 1 + 0.056 * Math.sin(current.stride * 8.16)
      stamp(p.x, p.z, dx, dz, width, pressure, bank, boots)
    }
    if (loose) {
      const wall = settling[queued++ % settling.length]
      wall.pose.copy(temp.matrix)
      wall.at = now + 156 + 74 * Math.sin(12.91 * p.x + 8.22 * p.z)
    }
  }
  function reset() {
    brush.count = 0
    history = undefined
    cursor = 0
    last.clear()
    queued = 0
    for (const wall of settling) wall.at = 0
    pack.clear()
    bits.reset()
    cover = 0
  }
  return {
    brush,
    prepare: bits.prepare,
    reset,
    update(s: World, people: Elf[], now: number, dt: number, paths?: PathHistory) {
      const next = pack.value
      if (!next) {
        if (cover) reset()
        return
      }
      cover = next
      for (const p of people) {
        const shoes = !!p.footwear
        if (!p.connected && s.phase !== 'defeat') continue
        if (p.horse || p.on || (p.sled && !p.pushing)) continue
        const roll = dodging(p, now)
        const wide = roll || !p.hp
        if (shoes && !wide && !p.pushing) continue
        const floor = p.pushing ? support.runners : shoes ? support.shoes : support.boots
        const width = 1.17 + 0.664 * snowDepth(p.x, p.z, cover)
        let prone: Prone | undefined
        if (!p.hp && p.y <= 0.025) {
          const a = s.phase !== 'defeat' ? snowAngel(p, now) : undefined
          prone = {
            face: a?.face ?? p.face,
            wings: a ? Math.floor(angelPose(now - a.at).pressed * 12) / 12 : 0,
          }
        }
        const boots = !wide && floor === support.boots ? p.face : undefined
        sweep(
          'elf' + p.i,
          p,
          wide ? width + 0.52 : p.pushing ? 1.14 : width,
          floor,
          now,
          p.y,
          prone,
          boots,
        )
      }
      for (const e of s.enemies) {
        if (!e.hp) continue
        const big = e.kind === 'bear' || e.kind === 'santa'
        sweep('beast' + e.id, e, big ? 2.69 : 1.63, big ? support.horse : support.paws, now)
      }
      for (const slot of horseSlots) {
        const horse = s[slot]
        if (horse) sweep(slot, horse.motion, 2.18, support.horse, now)
      }
      for (const v of s.sleds) {
        for (const side of [-0.564, 0.564]) {
          const x = v.x + side * Math.cos(v.yaw),
            z = v.z + side * Math.sin(v.yaw)
          sweep('sled' + v.id + (side < 0 ? 'L' : 'R'), { x, z }, 0.62, support.runners, now)
        }
      }
      // Two small slides, irregularly spaced along the trench. Submit
      // with the ordinary tracks so these need no extra framebuffer.
      for (let i = 0; i < Math.min(queued, settling.length); i++) {
        const wall = settling[i]
        if (!wall.at || now < wall.at) continue
        if (now - wall.at > 480 || brush.count === brush.instanceMatrix.count) {
          wall.at = 0
          continue
        }
        const again = wall.pose.elements[14] > 0 && now - wall.at < 110
        wall.pose.elements[14] = again ? -0.58 : -1
        brush.setMatrixAt(brush.count++, wall.pose)
        wall.at = again ? wall.at + 121 : 0
      }
      bits.draw(dt)
      if (paths) {
        if (history !== paths) {
          history = paths
          cursor = 0
        }
        cursor = paths.replay(cursor, brush.instanceMatrix.count - brush.count, imprint)
      }
      // Enemies are assigned new ids as each wave arrives.
      if (last.size > 48) for (const [key, p] of last) if (now - p.at > 270) last.delete(key)
      if (brush.count) {
        brush.instanceMatrix.clearUpdateRanges()
        brush.instanceMatrix.addUpdateRange(0, brush.count * 16)
        brush.instanceMatrix.needsUpdate = true
      }
    },
  }
}
