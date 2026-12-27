import { chimneys } from './chimneys.ts'
import { lampShader, lampHalos } from './lamp-light.ts'
import { finishSurface } from './surface.ts'
import * as T from 'three'
import { Models, glow, radial } from './models.ts'
import { millTank } from './mill-tank.ts'
import type { ChaseCamera } from './camera.ts'
import { chest, bench, wrap, deck, mill, porch } from './game/yard.ts'
import { hasBench } from './game/designs.ts'
import type { World } from './game/world.ts'
import { clamp, dist, type Vec } from './game/geometry.ts'

// Each flame has a reach across the curved timber and its own elliptical
// reflection on the deck. Anchor occlusion under the occupied bays, leaving
// the Workbench gap unshaded until the first design is committed.
function oak(m: Models, occupied: { value: number }) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => 'painted-wood'
  mat.onBeforeCompile = (shader, renderer) => {
    m.painted.onBeforeCompile(shader, renderer)
    finishSurface(shader, m.workshop)
    shader.uniforms.grainMap = { value: m.relief }
    shader.uniforms.lamps = m.lamps
    shader.uniforms.firelight = { value: m.firelight }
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
       ${lampShader}
       uniform sampler2D grainMap;
       uniform float occupied;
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
       float x=p.x;
       vec4 lamp=lampAt(p);
       float facing=dot(lamp.xyz,normal);
       float light=lamp.w*(.86+.573*facing+.42*(1.-daylight));
       vec2 surface=vec2(brush.x+.53*brush.z,brush.y+.421*brush.z);
       vec2 boardUV = surface*vec2(.48,.27);
       if(p.y<.162 && p.x> -3.6){
         // Match the 51 separate planks in the deck. A different cut of
         // the wood for each board keeps the grain from crossing a joint.
         float plank = floor((p.x+3.5)*(51./19.));
         boardUV=p.xz*vec2(.456,.181)+plank*vec2(.317,.708);
       }
       float grain = texture2D(grainMap,boardUV).b-.5;
       vec3 timberGrain=texture2D(paint,surface*vec2(.564,.135)).rgb-.5;
       float brushWork=1.+timberPaint*warm*(1.-conductor)*(.36*timberGrain.r+.28*timberGrain.b+
         .636*grain*smoothstep(.11,.24,diffuseColor.g/max(.001,diffuseColor.r)));

       outgoingLight*=mix(vec3(.61,.625,.69),vec3(.73,.923,.99),drift);
       outgoingLight+=vec3(1.,.46,.094)*(diffuseColor.rgb+.007)*light*warm*(1.-.837*conductor);
       // Pick up the edge of the brass bevels from across the yard.
       float metal=conductor*occlusion;
       float raised=pow(saturate(1.-abs(dot(normal,normalize(vViewPosition)))),2.);
       // Directional concentration is separate from the highlight angle.
       // A normalized ray keeps the reflection of a lamp narrow even when
       // another fixture lights the reverse side of the metal.
       float focus=dot(lamp.xyz,lamp.xyz);
       float specAngle=saturate(dot(lamp.xyz,reflected)*inversesqrt(.006+focus));
       float glimmer=focus*pow(specAngle,mix(48.,8.,rough));
       vec3 tint=mix(f0,vec3(1.),.22);
       float highlight=6.5*light*glimmer;
       outgoingLight+=metal*lamps*((.047+raised*.28)*vec3(1.,.672,.311)
         +tint*vec3(1.,.81,.6)*highlight/(1.+.86*highlight));
       outgoingLight*=brushWork*mix(.54,1.01,occlusion);
       outgoingLight += metal*f0*lamps*visibility*.09*vec3(1.,.714,.412);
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
  const lamps = m.lamps
  const occupied = { value: 0 }
  const cabinWood = oak(m, occupied),
    wood = oak(m, occupied),
    openings = m.canopy(wood, 'roof')
  const lit = m.lit.clone(),
    lightGlass = m.canopy(lit, 'roof')
  for (const mat of [wood, openings, lit, lightGlass]) mat.clippingPlanes = [m.wall]
  const cabin = m.make('SleepingCabin', s, 0, 0, 0, 1, cabinWood)
  m.make('CabinLights', cabin, 0, 0, 0, 1, m.lit)
  m.make('Floorboards', s, 0, 0, 0, 1, cabinWood).renderOrder = 2
  const posts = porch.map((p, i) => ({
    p,
    mesh: m.make('PorchPost' + i, s, 0, 0, 0, 1, cabinWood),
  }))
  m.make('Deck', s, 0, 0, 0, 1, wood).renderOrder = 2
  m.make('DeckLights', s, 0, 0, 0, 1, lit).castShadow = false
  const eaves = m.make('Eaves', s, 0, 0, 0, 1, openings)
  const corners = [deck.left, deck.right].flatMap((x) =>
    [deck.north, deck.south].map((z) => ({ x, z })),
  )
  const glass = m.make('LanternGlass', s, 0, 0, 0, 1, lightGlass)
  const festive = m.make('Garland', s, 0, 0, 0, 1, openings)
  const bulbs = m.make('GarlandLights', s, 0, 0, 0, 1, lightGlass)
  glass.castShadow = bulbs.castShadow = false
  const halos = lampHalos(s, m.wall, m.daylight)
  const smoke = chimneys(s, m.daylight)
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
      halos(t, level, cabin.visible, eaves.visible, bulbs.visible)
      smoke(t, world.weather === 'storm', level, cabin.visible, eaves.visible)
    },
  }
}

// Reuse the furnace door's triangles. The cut plane and power follow the
// other emissive panes. Sliding pigment fields break up the tongues of fire.
function hearthFire(m: Models, lit: T.MeshBasicMaterial, time: { value: number }) {
  const face = lit.clone()
  face.clippingPlanes = lit.clippingPlanes
  face.color = lit.color
  face.onBeforeCompile = (s) => {
    s.uniforms.fireTime = time
    s.uniforms.coals = { value: m.paint }
    s.vertexShader =
      'varying vec2 hearth;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nhearth=(position.xy-vec2(0.,.525))/vec2(.91,.65);',
      )
    s.fragmentShader =
      'varying vec2 hearth; uniform float fireTime; uniform sampler2D coals;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float t=fireTime;
        vec2 p=hearth;
        vec2 uv=p*vec2(.191,.053)-vec2(0.,t*.11);
        vec2 flow=texture2D(coals,uv).rg-.5;
        float curl=p.x+flow.r*.166+.029*sin(p.y*6.-t*3.);
        float rise=.62-.71*abs(p.x)+.067*sin(t*4.)+.146*cos(curl*26.)+.136*sin(curl*17.+t*2.);
        float heat=smoothstep(-.258,.282,rise-p.y+flow.g*.462);
        vec3 fire=mix(vec3(.199,.014,.001),vec3(1.24,.234,.004),heat);
        fire+=vec3(.502,.57,.129)*smoothstep(.262,.923,heat-.74*p.y);
        float opening=smoothstep(.0,.094,min(.5-abs(p.x),min(p.y,1.-p.y)));
        // Light through the iron grate above the conveyor.
        float slot=abs(fract(p.x*6.+.5)-.5);
        float grate=smoothstep(.043,.108,slot)+smoothstep(.136,.223,p.y);
        outgoingLight=diffuse*fire*(.22+.78*opening*min(1.,grate));
        #include <opaque_fragment>
      `,
      )
  }
  return face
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
  const clock = { value: 0 }
  m.make('Furnace', base, 0, 0, 0, 1, hearthFire(m, lit, clock)).castShadow = false
  const rack = m.make('LongChute', base, 0, 0, 0, 1, wood)
  const tank = millTank(base, m, wood)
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
  return (world: World, now: number, dt: number, camera: ChaseCamera, me: Vec) => {
    const active = world.phase === 'working'
    const level =
      world.phase === 'defeat' ? 1 - T.MathUtils.smoothstep(now - world.started, 2300, 5400) : 1
    const t = (now * 0.001) % 10000
    clock.value = t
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
    const open =
      world.sleds.some((v) => v.unloadedAt && now - v.unloadedAt < 903) ||
      Object.values(world.players).some(
        (p) => p.connected && now - p.useAt < 615 && dist(p, chest) < 2.68,
      )
    lid.rotation.x += ((open ? -1.08 : 0) - lid.rotation.x) * (1 - Math.exp(-dt * 12))
    hum.material.opacity = level * Math.max(0, -lid.rotation.x) * 0.79
    const flash = tank(world, now, dt, level)
    furnace.visible = !m.hidden(mill)
    fire.intensity =
      level * (3.91 + 0.264 * Math.sin(t * 10) + 0.162 * Math.cos(17 * t) + 6 * flash)
    furnace.material.opacity = level * (0.421 + 0.053 * Math.cos(t * 12) + 0.56 * flash)
    signal.visible = beacon.visible = active && world.mill.output.length > 0
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.8)
    beacon.material.opacity = 0.623 + pulse * 1.38
    pickup.visible = signal.visible
    pickup.material.opacity = 0.33 + 0.48 * pulse
    ribbon.visible = world.phase === 'working' && !!world.fold
    ribbon.material.opacity = 0.426 + 0.261 * pulse
  }
}
