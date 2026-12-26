import * as T from 'three'
import { Models, glow, radial } from './models.ts'
import type { ChaseCamera } from './camera.ts'
import { chest, bench, wrap, deck, mill, porch } from './game/yard.ts'
import { hasBench } from './game/designs.ts'
import type { World } from './game/world.ts'
import { clamp, dist, type Vec } from './game/geometry.ts'

// Each flame has a reach across the curved timber and its own elliptical
// reflection on the deck. Anchor occlusion under the occupied bays, leaving
// the Workbench gap unshaded until the first design is committed.
function oak(m: Models, lamps: { value: number }, occupied: { value: number }) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => 'painted-wood'
  mat.onBeforeCompile = (shader, renderer) => {
    m.painted.onBeforeCompile(shader, renderer)
    shader.uniforms.lamps = lamps
    shader.uniforms.occupied = occupied
    shader.vertexShader =
      'varying vec3 timber;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      timber=(modelMatrix*vec4(position,1.)).xyz;
    `,
      )
    shader.fragmentShader =
      `varying vec3 timber;
       uniform float lamps;
       uniform float occupied;
       float lamp(vec3 p){ return 1./(.521+dot(p,p)); }
       float pool(vec2 p){ return 1./(1.+dot(p,p)); }
       float shade(vec2 p,vec2 box){
         return pool(max(abs(p)-box,vec2(0.))*2.513);
       }
      ` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
       vec3 p=timber;
       float drift=smoothstep(.156,.372,diffuseColor.g)*smoothstep(.143,.41,diffuseColor.b);
       float warm=1.-drift;
       float timberPaint=smoothstep(.011,.21,diffuseColor.r-diffuseColor.b);
       vec2 d=p.yz-vec2(3.493,-4.231);
       float x=p.x;
       float light=1.207*(lamp(vec3(x+1.426,d))+lamp(vec3(x-1.989,d))+lamp(vec3(x-6.197,d))
         +lamp(vec3(x-10.46,d))+lamp(vec3(x-13.41,d)));
       light+=1.33*(lamp(p-vec3(2.1,2.7,-7.92))+lamp(p-vec3(12.83,2.7,-7.92)));
       light+=1.79*lamp(p-vec3(7.3,1.01,-6.81));
       vec2 c=p.yz-vec2(2.22,-3.53);
       light+=1.541*(lamp(vec3(x+13.29,c))+lamp(vec3(x+10.54,c)));
       light+=.552*(lamp(p-vec3(-15.176,1.86,-3.83))+lamp(p-vec3(13.47,5.75,-2.48)));
       light*=lamps;
       vec2 surface=vec2(brush.x+.53*brush.z,brush.y+.421*brush.z);
       vec3 timberGrain=texture2D(paint,surface*vec2(.564,.135)).rgb-.5;
       float brushWork=1.+timberPaint*warm*(.36*timberGrain.r+.498*timberGrain.b);

       outgoingLight*=mix(vec3(.66,.706,.775),vec3(.712,.79,.993),drift);
       outgoingLight+=vec3(1.,.46,.094)*(diffuseColor.rgb+.007)*light*warm;
       // Pick up the edge of the brass bevels from across the yard.
       float metal=warm*smoothstep(.26,.74,diffuseColor.r)*smoothstep(.026,.158,diffuseColor.g);
       float raised=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
       outgoingLight+=metal*(.17+raised*.24)*vec3(1.,.596,.188)*lamps;
       outgoingLight*=brushWork;
       // Translucent edges on blue snow catch the warm sun.
       vec2 crystals=texture2D(paint,(p.xz+p.y*.31)*vec2(.254,.376)).rg-.5;
       outgoingLight+=drift*daylight*vec3(.24,.119,.066)*max(.0,normal.y);
       outgoingLight+=drift*(crystals.r*.21+crystals.g*.117)*vec3(.864,.87,1.);
       if(p.y<.162 && p.x> -3.6) {
         vec2 u=p.xz;
         float postsY=p.z+3.72;
         float occlusion=max(shade(u-vec2(-1.7,-6.2),vec2(.873,.445)),
           occupied*shade(u-vec2(2.6,-7.2),vec2(1.355,.606)));
         occlusion=max(occlusion,shade(u-vec2(7.3,-8.17),vec2(1.461,.99)));
         occlusion=max(occlusion,shade(u-vec2(7.3,-6.418),vec2(.477,.486)));
         occlusion=max(occlusion,shade(u-vec2(12.5,-7.2),vec2(1.383,.61)));
         occlusion=max(occlusion,shade(vec2(0.,p.z+11.27),vec2(.51,.244)));
         vec2 plinth=vec2(.317);
         occlusion=max(occlusion,shade(vec2(x+3.08,postsY),plinth));
         occlusion=max(occlusion,shade(vec2(x-4.73,postsY),plinth));
         occlusion=max(occlusion,shade(vec2(x-15.08,postsY),plinth));
         float gold=.76*pool((u-vec2(2.,-4.669))*1.69)
          +.96*pool((u-vec2(10.46,-4.669))*1.69)
          +.49*pool((u-vec2(13.413,-4.669))*1.76)
          +.856*pool((u-vec2(7.3,-5.388))*1.85)
          +.48*pool((u-vec2(-1.426,-4.669))*1.66);
         outgoingLight += lamps*gold*vec3(.569,.226,.049)*brushWork;
         outgoingLight *= 1.-.836*occlusion;
       }
       vec3 hot=max(vec3(0.), outgoingLight-vec3(.67,.49,.33));
       outgoingLight-=.643*hot*warm;
       #include <opaque_fragment>
      `,
      )
  }
  return mat
}

function hearth(s: T.Scene, m: Models) {
  const lamps = { value: 1 }
  const occupied = { value: 0 }
  const cabinWood = oak(m, lamps, occupied),
    wood = oak(m, lamps, occupied),
    openings = m.canopy(wood, 'roof')
  const lit = m.lit.clone(),
    lightGlass = m.canopy(lit, 'roof')
  for (const mat of [wood, openings, lit, lightGlass]) mat.clippingPlanes = [m.wall]
  const cabin = m.make('SleepingCabin', s, 0, 0, 0, 1, cabinWood)
  m.make('CabinLights', cabin, 0, 0, 0, 1, m.lit)
  m.make('Floorboards', s, 0, 0, 0, 1, cabinWood)
  const posts = porch.map((p, i) => ({
    p,
    mesh: m.make('PorchPost' + i, s, 0, 0, 0, 1, cabinWood),
  }))
  m.make('Deck', s, 0, 0, 0, 1, wood)
  m.make('DeckLights', s, 0, 0, 0, 1, lit).castShadow = false
  const eaves = m.make('Eaves', s, 0, 0, 0, 1, openings)
  const corners = [deck.left, deck.right].flatMap((x) =>
    [deck.north, deck.south].map((z) => ({ x, z })),
  )
  const glass = m.make('LanternGlass', s, 0, 0, 0, 1, lightGlass)
  const festive = m.make('Garland', s, 0, 0, 0, 1, openings)
  const bulbs = m.make('GarlandLights', s, 0, 0, 0, 1, lightGlass)
  glass.castShadow = bulbs.castShadow = false
  const flames = [-1.426, 1.989, 6.197, 10.463, 13.413].map((x) =>
    glow(s, x, 3.493, -3.949, 2.906, 0xff8d16),
  )
  const lanterns = [
    [-13.286, 2.222, -3.48],
    [-10.539, 2.222, -3.48],
    [-15.17, 1.86, -3.89],
    [-15.48, 4.67, -5.28],
    [-8.89, 4.73, -7.4],
    [13.485, 5.624, -2.247],
    [15.99, 5.75, -7.4],
  ].map(([x, y, z], i) => ({
    light: glow(x < 0 ? cabin : s, x, y, z, i < 2 ? 3.35 : 3.46, 0xff8d22),
    intensity: i < 2 ? 0.95 : 0.57,
  }))
  const smoke = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({
      transparent: true,
      opacity: 0.54,
      size: 2.84,
      depthWrite: false,
      map: radial(['#fff', '#ffffffc8', '#ffffff40', '#ffffff02']),
      color: 0xffdec6,
    }),
  )
  const pos = new T.Float32BufferAttribute(new Float32Array(33 * 3), 3)
  smoke.geometry.setAttribute('position', pos)
  smoke.frustumCulled = false
  cabin.add(smoke)
  return {
    wood,
    solid: cabinWood,
    lit,
    update: (world: World, t: number, level: number, camera: ChaseCamera, me: Vec) => {
      const cinema = world.phase === 'freedom'
      cabin.visible = cinema || !camera.hideCabin
      // A porch post is narrow enough to fit entirely inside the camera
      // arm. Hide the post and brackets as a unit before they block a hat.
      const eye = camera.position
      const dx = me.x - eye.x,
        dz = me.z - eye.z,
        length2 = Math.max(0.0001, dx * dx + dz * dz)
      for (const { p, mesh } of posts) {
        const x = p.x - eye.x,
          z = p.z - eye.z
        const f = (x * dx + z * dz) / length2
        const between = f >= -0.1 && f < 1 && Math.hypot(x - f * dx, z - f * dz) < 1.16
        mesh.visible = cinema || (!between && !m.hidden(p))
      }
      lamps.value = level * (1 + 0.011 * Math.sin(11 * t) + 0.014 * Math.sin(18 * t))
      lit.color.setScalar(level * 0.94 + 0.08)
      lightGlass.color.copy(lit.color)
      // Once the full deck is behind the cut plane, remove the last
      // unsupported edge of the roof along with the lights below it.
      eaves.visible = glass.visible = !corners.every((q) => m.hidden(q))
      festive.visible = bulbs.visible = eaves.visible && hasBench(world)
      occupied.value = Number(hasBench(world))
      for (const { light, intensity } of lanterns) {
        const fade = T.MathUtils.smoothstep(eye.distanceTo(light.position), 1.38, 3.5)
        light.visible = fade > 0
        light.material.opacity = fade * intensity
      }
      flames.forEach((f, i) => {
        // A lamp can graze the lens while circling the fir. Keep the
        // lit glass but ease out its additive halo before it fills the view.
        const fade = T.MathUtils.smoothstep(eye.distanceTo(f.position), 1.38, 3.5)
        f.visible = fade > 0 && !m.hidden(f.position)
        f.material.opacity = fade * level * (0.894 + 0.132 * Math.sin(t * 6 + i * 3))
      })
      for (let i = 0; i < pos.count; i++) {
        const age = (i / pos.count + t * 0.147) % 1
        const scale = age * age
        pos.setXYZ(
          i,
          -14.13 + 5.62 * scale + 0.28 * Math.cos(age * 12 + i * 0.71),
          8.042 + age * 5.47 + 0.132 * Math.cos(age * 19 + i),
          -7.88 + 0.184 * Math.sin(i * 13),
        )
      }
      pos.needsUpdate = true
    },
  }
}

// The brass service hatch is set into the vessel at .45 radians from
// its front. The two links move in the XY plane. Pivot the wrist into
// line with the hatch before extending the plunger along the radius.
export function gripper(base: T.Object3D, m: Models, wood: T.Material) {
  const socket = m.make('ArmSocket', base, 0, 0, 0, 1, wood)
  const elbow = m.make('ArmLink', socket, 1.64, 1.113, -1.115, 1, wood)
  const wrist = m.make('ArmWrist', elbow, 0, 0.91, 0.144, 1, wood)
  const servo = new T.Group()
  wrist.add(servo)
  servo.position.set(0, 0.91, 0.26)
  const piston = m.make('ArmPlunger', servo, 0, 0, 0, 1, wood)
  const claw = m.make('ArmClaw', servo, 0, 0, 0, 1, wood)
  const hatch = 0.45
  const x = (1.95 - 1.115 + 0.144 + 0.26) * Math.tan(hatch)
  let stroke = 0
  return (visible: boolean, target: number, dt: number) => {
    socket.visible = visible
    if (!visible) {
      stroke = 0
      return
    }
    // A boost can skip half a second of the job. Catch up through the
    // same sequence of poses instead of snapping through the rim.
    stroke += clamp(target - stroke, -1.73 * dt, 1.73 * dt)
    const reach = T.MathUtils.smoothstep(stroke, 0, 0.608)
    const extension = 0.414 * T.MathUtils.smoothstep(stroke, 0.61, 0.931)
    const dx = T.MathUtils.lerp(1.54, x, reach) - 1.64
    const dy = T.MathUtils.lerp(2.015, 2.268, reach) + 0.189 * Math.sin(reach * Math.PI) - 1.113
    const bend = Math.acos(Math.hypot(dx, dy) / (2 * 0.91))
    elbow.rotation.z = Math.atan2(-dx, dy) - bend
    wrist.rotation.z = 2 * bend
    const tilt = T.MathUtils.lerp(0.065, Math.PI * 0.5, T.MathUtils.smoothstep(reach, 0.154, 0.816))
    servo.rotation.set(tilt, hatch, -(elbow.rotation.z + wrist.rotation.z), 'ZYX')
    piston.visible = extension > 0.049
    piston.scale.y = extension
    claw.position.y = -extension
  }
}

export function factory(s: T.Scene, m: Models) {
  const { wood, solid, lit, update: lamps } = hearth(s, m)
  const cabinChest = m.make('TeamChest', s, chest.x, deck.h, chest.z, 1, solid)
  const lid = m.make('ChestLid', cabinChest, 0, 0.854, -0.555, 1, solid)
  const hum = glow(cabinChest, 0, 0.874, 0.161, 1.921, 0xffcd67)
  const workbench = m.make('Workbench', s, bench.x, deck.h, bench.z, 1, solid)
  const pegboard = m.make('ToolRack', s, bench.x, deck.h, bench.z, 1, wood)
  const wrapping = m.make('Wrapping', s, wrap.x, deck.h, wrap.z, 1, solid)
  const rolls = m.make('FancyRolls', wrapping, 0, 0, 0, 1, solid)
  const spools = m.make('RibbonSpools', wrapping, 0, 0, 0, 1, solid)
  const bags = m.make('GiftBags', wrapping, 0, 0, 0, 1, solid)
  const base = m.make('MagicMill', s, mill.x, deck.h, mill.z, 1, wood)
  m.make('Furnace', base, 0, 0, 0, 1, lit).castShadow = false
  const rack = m.make('LongChute', base, 0, 0, 0, 1, wood)
  const booster = m.make('Booster', base, 0, 0, 0, 1, wood)
  const big = m.make('Wheel', base, 1.38, 2.138, -2.24, 1.23, wood)
  const small = m.make('Wheel', base, -1.356, 1.964, -1.794, 0.74, wood)
  const saw = m.make('MillSaw', base, -0.95, 0.751, -0.516, 0.774, wood)
  const armature = gripper(base, m, wood)
  // Curved glass, rising sparks and two travelling folds of aurora.
  const pipe = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, f: { value: 0 }, hatch: { value: 0 }, power: { value: 1 } },
    vertexShader: `
      varying vec2 v;
      varying float edge;
      void main(){
        v=uv;
        vec4 q=modelViewMatrix*vec4(position,1.);
        edge=max(0.,dot(normalMatrix*normal,normalize(-q.xyz)));
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader: `
      uniform float t;
      uniform float f;
      uniform float power;
      uniform float hatch;
      varying float edge;
      varying vec2 v;
      void main(){
        vec2 p=v*vec2(6.283185,1.);
        if(hatch>.5 && length((p-vec2(.45,.5))*vec2(.878,1.56))<.283)discard;
        float a=.227*sin(p.x*2.+p.y*5.9-t*1.24);
        float y=p.y-.441-a+.058*cos(p.x*5.+p.y*2.-t);
        float b=exp(-abs(y)*mix(23.,5.713,step(0.,y)));
        float streak=.54+.22*cos(p.x*21.+t*2.)+.14*sin(p.x*34.-t*3.62);
        float lower=p.y-.183+.097*cos(3.*p.x+p.y*4.-t*1.72);
        float band=exp(-abs(lower)*13.);
        float shine=pow(max(0.,cos(p.x*2.-.391)),38.);
        vec2 cells=v*vec2(78.,27.)-vec2(0.,t*1.26);
        vec2 code=floor(cells);
        float twinkle=fract(sin(dot(code,vec2(41.,7.)))*462.);
        float dust=step(.927,twinkle)*(1.-smoothstep(.016,.374,length(fract(cells)-.5)));
        float level=1.-smoothstep(f-.08,f+.11,p.y-.035*sin(p.x*5.-2.*t));
        vec3 jade=vec3(.004,.056,.043)*(1.+.627*shine+.353*streak);
        jade+=vec3(.007,.368,.218)*(b*(1.14+2.46*streak)+.711*band+.33*level);
        jade+=vec3(.94,1.072,.681)*(pow(b,5.)+.537*pow(band,6.));
        jade+=vec3(.776,1.16,.553)*dust*(.784+.269*sin(t*3.+twinkle*79.));
        jade*=.35+.65*edge;
        jade+=vec3(.21,.53,.397)*(.663*pow(1.-edge,5.)+.236*shine);
        gl_FragColor=vec4(jade*power,1.);
        #include <colorspace_fragment>
      }`,
  })
  const glass = new T.Mesh(new T.CylinderGeometry(0.878, 0.878, 1.56, 48, 1, true), pipe)
  glass.position.set(0, 2.268, -1.95)
  base.add(glass)
  const mint = glow(base, 0, 2.32, -0.96, 3.18, 0x46ffec, 0.46)
  const furnace = new T.Mesh(
    new T.PlaneGeometry(2.939, 2.939),
    new T.MeshBasicMaterial({
      map: radial(['#fff', '#ffffff68', '#ffffff26', '#ffffff11', '#ffffff00']),
      color: 0xff8f20,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
    }),
  )
  furnace.position.set(0, 0.831, -0.351)
  base.add(furnace)
  const beacon = glow(base, 0, 8.862, -2.64, 4.81, 0xffb236)
  const signal = new T.Mesh(
    new T.CylinderGeometry(0.366, 0.368, 0.217, 12),
    new T.MeshBasicMaterial({ color: 0xffdc64 }),
  )
  signal.position.set(0, 8.731, -2.64)
  base.add(signal)
  const fire = new T.PointLight(0xff952f, 7, 6, 1.49)
  fire.position.set(-0.086, 1.378, 0.517)
  base.add(fire)
  const pickup = glow(base, 0, 0.548, 0.47, 1.71, 0xffac32)
  const ribbon = glow(wrapping, 0, 1.3, 0.297, 1.95, 0xffbb45)
  const cylinder = { x: mill.x, z: mill.z + glass.position.z }
  return (world: World, now: number, dt: number, camera: ChaseCamera, me: Vec) => {
    const active = world.phase === 'working'
    const level =
      world.phase === 'defeat' ? 1 - T.MathUtils.smoothstep(now - world.started, 2300, 5400) : 1
    const t = (now * 0.001) % 10000
    lamps(world, t, level, camera, me)
    // Small stations fit under the raised combat camera. Cut one away
    // as a whole only if it crosses the line from the eye to the elf.
    // Otherwise a plane meant for the roof would bisect it in the lane.
    const inFront = (p: Vec, radius: number) => {
      if (!m.hidden(p)) return true
      const dx = camera.position.x - me.x,
        dz = camera.position.z - me.z
      const x = p.x - me.x,
        z = p.z - me.z
      const f = clamp((x * dx + z * dz) / Math.max(0.001, dx * dx + dz * dz), 0, 1)
      return Math.hypot(x - f * dx, z - f * dz) > radius
    }
    cabinChest.visible = inFront(chest, 1.33)
    pegboard.visible = hasBench(world)
    workbench.visible = pegboard.visible && inFront(bench, 1.8)
    wrapping.visible = inFront(wrap, 1.8)
    rolls.visible = world.owned.includes('fancy')
    spools.visible = world.owned.includes('ribbon')
    bags.visible = world.owned.includes('bag')
    rack.visible = world.owned.includes('bigChute')
    booster.visible = world.owned.includes('swiftMill')
    const open =
      world.sleds.some((v) => v.unloadedAt && now - v.unloadedAt < 903) ||
      Object.values(world.players).some(
        (p) => p.connected && now - p.useAt < 615 && dist(p, chest) < 2.68,
      )
    lid.rotation.x += ((open ? -1.08 : 0) - lid.rotation.x) * (1 - Math.exp(-dt * 12))
    hum.material.opacity = level * Math.max(0, -lid.rotation.x) * 0.79
    const job = world.mill.running
    const progress = job ? clamp(1 - (job.finish - now) / job.duration, 0, 1) : 0.037
    pipe.uniforms.t.value = t
    pipe.uniforms.f.value = active ? progress : 0.037
    pipe.uniforms.power.value = 0.055 + 0.945 * level
    const running = active && job
    if (running) {
      big.rotation.z += dt * 1.141
      small.rotation.z -= dt * 1.842
    }
    const machine = !!job && (job.kind === 'robot' || job.kind === 'console')
    const arm = active && machine
    const unlocked =
      machine || world.owned.includes('mechanical') || world.owned.includes('electronic')
    pipe.uniforms.hatch.value = unlocked ? 1 : 0
    const cycles = arm && job ? Math.max(1, Math.round(job.duration / 2860)) : 0
    armature(unlocked, 1 - Math.abs(1 - 2 * ((progress * cycles) % 1)), dt)
    saw.visible = !!running && !arm
    saw.position.y = 0.961 + 0.128 * Math.sin(t * 9)
    saw.rotation.z = t * 9
    mint.visible = furnace.visible = !m.hidden(mill)
    glass.visible = !m.hidden(cylinder)
    mint.material.opacity = level * (running ? 0.293 : 0.224)
    fire.intensity = level * (3.91 + 0.264 * Math.sin(t * 10) + 0.162 * Math.cos(17 * t))
    furnace.material.opacity = level * (0.421 + 0.053 * Math.cos(t * 12))
    signal.visible = beacon.visible = active && world.mill.output.length > 0
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.8)
    beacon.material.opacity = 0.623 + pulse * 1.38
    pickup.visible = signal.visible
    pickup.material.opacity = 0.33 + 0.48 * pulse
    ribbon.visible = world.phase === 'working' && !!world.fold
    ribbon.material.opacity = 0.426 + 0.261 * pulse
  }
}
