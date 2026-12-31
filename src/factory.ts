import { squall } from './game/snowpack.ts'
import { cabinSmoke } from './chimneys.ts'
import { lampShader, lampHalos } from './lamp-light.ts'
import { finishSurface } from './surface.ts'
import * as T from 'three'
import { Models, glow } from './models.ts'
import { millTank } from './mill-tank.ts'
import type { ChaseCamera } from './camera.ts'
import {
  chest,
  bench,
  wrap,
  snackbar,
  paperMat,
  bowMat,
  deck,
  mill,
  porch,
  tableHeight,
  tableRadius,
} from './game/yard.ts'
import { porchBell } from './game/interior.ts'
import { cabinOffset, workshopOffset } from './game/outpost.ts'
import { hasBench } from './game/designs.ts'
import type { World } from './game/world.ts'
import { clamp, dist, type Vec } from './game/geometry.ts'

// Each lantern has a reach across the curved timber and its own elliptical
// reflection on the deck. Anchor occlusion under the occupied bays, leaving
// the Workbench gap unshaded until the first design is committed.
function oak(m: Models, occupied: { value: number }) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => (m.low ? 'plain-wood' : 'painted-wood')
  mat.onBeforeCompile = (shader, renderer) => {
    if (m.low) {
      shader.defines = { ...shader.defines, FLAT_SHADED: 1 }
      return m.smooth.onBeforeCompile(shader, renderer)
    }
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
      // Keep the board seams, plinths and reflection probe in authored deck coordinates.
      timber=(modelMatrix*vec4(position,1.)).xyz-vec3(${workshopOffset},0.,0.);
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
       vec4 lamp=lampAt(p+vec3(${workshopOffset},0.,0.));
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
           occupied*shade(u-vec2(${bench.x - workshopOffset},${bench.z}),vec2(1.14,.51)));
         occlusion=max(occlusion,shade(u-vec2(7.3,-8.17),vec2(1.461,.99)));
         occlusion=max(occlusion,shade(u-vec2(7.3,-6.418),vec2(.477,.486)));
         occlusion=max(occlusion,shade(u-vec2(${wrap.x - workshopOffset},${wrap.z}),vec2(1.16,.51)));
         occlusion=max(occlusion,shade(u-vec2(${snackbar.x - workshopOffset},${snackbar.z}),vec2(.84,.4)));
         occlusion=max(occlusion,shade(vec2(0.,p.z+11.27),vec2(.51,.244)));
         vec2 plinth=vec2(.317);
         occlusion=max(occlusion,shade(vec2(x+3.08,postsY),plinth));
         occlusion=max(occlusion,shade(vec2(x-4.73,postsY),plinth));
         occlusion=max(occlusion,shade(vec2(x-15.08,postsY),plinth));
         float gold=.76*pool((u-vec2(2.,-4.669))*1.69)
          +.96*pool((u-vec2(10.46,-4.669))*1.69)
          +.49*pool((u-vec2(13.413,-4.669))*1.76)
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
  const lightGlass = m.canopy(m.lit, 'roof')
  for (const mat of [wood, openings, lightGlass]) mat.clippingPlanes = [m.wall]
  const cabin = m.make('SleepingCabin', s, cabinOffset, 0, 0, 1, cabinWood)
  m.make('CabinLights', cabin, 0, 0, 0, 1, m.lit)
  const workshop = m.make('Deck', s, workshopOffset, 0, 0, 1, wood)
  workshop.renderOrder = 2
  m.make('Floorboards', workshop, 0, 0, 0, 1, cabinWood).renderOrder = 2
  const posts = porch.map((p, i) => ({
    p,
    mesh: m.make('PorchPost' + i, workshop, 0, 0, 0, 1, cabinWood),
  }))
  const eaves = m.make('Eaves', workshop, 0, 0, 0, 1, openings)
  const corners = [deck.left, deck.right].flatMap((x) =>
    [deck.north, deck.south].map((z) => ({ x, z })),
  )
  const glass = m.make('LanternGlass', workshop, 0, 0, 0, 1, lightGlass)
  glass.castShadow = false
  m.sunlight?.take(cabin)
  m.sunlight?.take(workshop)
  const atPivot = (name: string) =>
    m.make(name, cabin, porchBell.x - cabinOffset, porchBell.y, porchBell.z, 1, cabinWood)
  const bell = atPivot('CabinBell')
  const pull = atPivot('BellPull')
  const festive = m.make('Garland', workshop, 0, 0, 0, 1, openings)
  const bulbs = m.make('GarlandLights', workshop, 0, 0, 0, 1, lightGlass)
  bulbs.castShadow = false
  const halos = lampHalos(s, m.wall, m.daylight, m.fixtures)
  const smoke = cabinSmoke(s, m.daylight)
  return {
    wood,
    solid: cabinWood,
    update: (world: World, now: number, level: number, camera: ChaseCamera, me: Vec) => {
      const t = (now * 0.001) % 10000
      const age = (now - world.cabinBellAt) * 0.001
      const swing = world.cabinBellAt && age > 0 && age < 3 ? Math.exp(-1.65 * age) : 0
      bell.rotation.z = swing ? 0.47 * swing * Math.sin(10 * age) : 0
      pull.rotation.z = bell.rotation.z - (swing ? 0.36 * swing * Math.sin(14 * age) : 0)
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
      lightGlass.color.setScalar(level * 0.94 + 0.08)
      // Once the full deck is behind the cut plane, remove the last
      // unsupported edge of the roof along with the lights below it.
      eaves.visible = glass.visible = !corners.every((q) => m.hidden(q))
      festive.visible = bulbs.visible = eaves.visible && hasBench(world)
      occupied.value = Number(hasBench(world))
      halos(t, level, cabin.visible, eaves.visible, bulbs.visible)
      smoke(t, squall(world), cabin.visible)
    },
  }
}

export function factory(s: T.Scene, m: Models) {
  const { wood, solid, update: lamps } = hearth(s, m)
  const cabinChest = m.make('TeamChest', s, chest.x, deck.h, chest.z, 1, solid)
  const lid = m.make('ChestLid', cabinChest, 0, 0.854, -0.555, 1, solid)
  const hum = glow(cabinChest, 0, 0.874, 0.161, 1.921, 0xffcd67)
  const workbench = m.make('Workbench', s, bench.x, deck.h, bench.z, 1, solid)
  const pegboard = m.make('ToolRack', s, bench.x, deck.h, bench.z, 1, wood)
  const wrapping = m.make('Wrapping', s, wrap.x, deck.h, wrap.z, 1, solid)
  const counter = m.make('Snackbar', s, snackbar.x, deck.h, snackbar.z, 1, solid)
  const rolls = m.make('FancyRolls', wrapping, 0, 0, 0, 1, solid)
  const spools = m.make('RibbonSpools', wrapping, 0, 0, 0, 1, solid)
  const bags = m.make('GiftBags', wrapping, 0, 0, 0, 1, solid)
  const base = m.make('MagicMill', s, mill.x, deck.h, mill.z, 1, wood)
  const rack = m.make('LongChute', base, 0, 0, 0, 1, wood)
  const tank = millTank(base, m, wood)
  // Keep the ready light on the mill's brass crown, under the roof.
  const beacon = glow(base, 0, 3.54, -1.95, 1.72, 0xffb236)
  const pickup = glow(base, 0, 0.548, 0.47, 1.71, 0xffac32)
  const paper = glow(wrapping, paperMat.x - wrap.x, tableHeight + 0.16, 0.25, 1.5, 0xffbb45)
  const ribbon = glow(wrapping, bowMat.x - wrap.x, tableHeight + 0.16, 0.25, 1.5, 0xffc445)
  // Both oak shaders are prepared at load time. Use the cabin's solid
  // material on the deck and the mill when the cut plane is parked
  // below the ground. The roof and garland retain their own cutaways.
  const panels: T.Mesh[] = []
  s.traverse((mesh) => {
    if (mesh instanceof T.Mesh && mesh.material === wood) panels.push(mesh)
  })
  return (world: World, now: number, dt: number, camera: ChaseCamera, me: Vec) => {
    const surface = m.wall.normal.y === 1 ? solid : wood
    for (const panel of panels) panel.material = surface
    const active = world.phase === 'working'
    const level =
      world.phase === 'defeat' ? 1 - T.MathUtils.smoothstep(now - world.started, 2300, 5400) : 1
    const t = (now * 0.001) % 10000
    lamps(world, now, level, camera, me)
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
    workbench.visible = pegboard.visible && inFront(bench, tableRadius)
    wrapping.visible = inFront(wrap, tableRadius)
    counter.visible = inFront(snackbar, 1.1)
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
    tank(world, now, dt, level)
    pickup.visible = beacon.visible = active && world.mill.output.length > 0
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.8)
    beacon.material.opacity = 0.38 + pulse * 0.68
    pickup.material.opacity = 0.33 + 0.48 * pulse
    paper.visible = active && !!world.fold
    ribbon.visible = active && !!world.tying
    paper.material.opacity = ribbon.material.opacity = 0.426 + 0.261 * pulse
  }
}
