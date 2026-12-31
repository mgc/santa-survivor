import * as T from 'three'
import { glow, type Models } from './models.ts'
import { millPreview } from './mill-preview.ts'
import { workshopProbe } from './surface.ts'
import { mill } from './game/yard.ts'
import { recipes } from './game/recipes.ts'
import { tune } from './game/rules.ts'
import { emergenceMs } from './game/machine.ts'
import type { World } from './game/world.ts'

const mode = { idle: 0, wooden: 1, mechanical: 2, electronic: 3 } as const
const colors = [0x69baff, 0x4bffac, 0x9676ff, 0x00eaff]
export const doorSwingMs = 250
const tankHeight = 1.56

// The same continuous aurora runs on both walls of the cylinder. Only
// pixels where the forming toy hides the far wall need to change colour.
const fragment = `
  #include <fog_pars_fragment>
  ${workshopProbe}
  varying vec3 reflection;
  uniform float daylight;
  uniform float t, spin, progress, flash, power, preview;
  uniform int recipe;
  varying vec2 uvTank;
  varying float facing;
  varying float across, azimuth;
  const float tau = 6.2831853;

  const int idle = ${mode.idle};
  const int mechanical = ${mode.mechanical};
  const int electronic = ${mode.electronic};

  vec3 curtains(float a,float y) {
    // Only the broad ribbons turn at rotor speed. Thin streaks drift locally.
    float glass=uvTank.x*tau;
    float curl=glass+.27*y+.075*sin(4.*glass-t);
    float fibres=.68+.20*sin(39.*curl-t)+.12*cos(91.*curl+1.2*t);
    float fold=y-.50-.235*sin(a)-.073*cos(2.*a+.63*t);
    float wave=y-.39-.19*cos(a+.43*sin(.72*t));
    float veil=exp(-abs(fold)*mix(25.,5.,step(0.,fold)));
    float ridge=exp(-abs(fold)*89.);
    float lower=exp(-abs(wave)*19.);
    if (recipe==idle)
      return vec3(.003,.017,.066)+vec3(.015,.66,.42)*veil*fibres
        +vec3(.12,.11,.51)*lower+vec3(.12,.58,.42)*ridge;
    return vec3(.002,.065,.042)+vec3(.012,.78,.37)*(veil*fibres+.54*lower)
      +vec3(.54,1.,.73)*(ridge+.45*exp(-abs(wave)*73.));
  }

  vec3 spiral(float x,float phase,vec3 dye) {
    // Different widths and intensities at the front and back of a turn.
    float depth=.5+.5*cos(phase);
    float d=abs(x-.62*sin(phase))/(.67+.52*depth);
    float fibre=exp(-54.*abs(d-.082));
    return (.28+.72*depth)*(dye*(1.1*exp(-5.*d)+.59*fibre)
      +vec3(.68,.77,1.)*exp(-47.*d));
  }

  vec3 pulses(float a,float y) {
    float beat=t*.87;
    float wave=fract(1.47*y+beat-.25*sin(a));
    float ring=abs(wave-.5);
    float glass=uvTank.x*tau;
    float spark=.018*sin(23.*glass+6.*t)+.012*cos(57.*glass-13.*t)+.006*sin(103.*glass);
    float arc=abs(wave-.5+spark);
    float current=pow(.5+.5*cos(tau*beat),4.);
    float trace=pow(.5+.5*cos(22.*glass),12.);
    vec3 cyan=vec3(.002,.8,1.);
    return vec3(.001,.038,.094)+cyan*(.17*current+1.25*exp(-11.*ring)
      +trace*(.13+.33*current)*exp(-3.*ring)+.54*exp(-35.*abs(ring-.11)))
      +vec3(.72,1.,1.)*exp(-84.*arc);
  }

  void main() {
    float a=uvTank.x*tau-spin;
    float y=uvTank.y;
    vec3 c;
    if (recipe==mechanical) {
      float phase=7.8*y+spin-azimuth+.23*sin(5.*y+t);
      c=vec3(.018,.005,.10)+spiral(across,phase,vec3(.016,.24,1.))
        +spiral(across,phase+tau*.5,vec3(.45,.026,1.));
    } else if (recipe==electronic) {
      c=pulses(a,y);
    } else {
      c=curtains(a,y);
    }
    float fill=1.-smoothstep(progress-.057,progress+.057,y+.02*sin(a));
    c*=1.+.44*fill;
    if (flash>0.) {
      float rays=pow(.5+.5*cos(9.*uvTank.x*tau-2.*t),3.);
      vec3 amber=vec3(1.,.35,.013)*(.73+.32*rays)
        +vec3(1.,.68,.23)*exp(-5.*abs(y-.24-.46*flash));
      c=mix(c,amber,flash);
    }
    float edge=clamp(facing,0.,1.);
    c*=.36+.64*edge;
    float glint=exp(-38.*abs(across+.66))+.52*exp(-63.*abs(across-.73));
    c+=vec3(.56,.84,1.)*(.32*pow(1.-edge,4.)+.21*glint);
    // Keep the recipe visible through the middle of the glass. The
    // room is clearest where the cylinder curves away from the eye.
    vec3 env=interior(normalize(reflection),.26,daylight,1.);
    c+=env*vec3(.69,.94,.82)*(.019+.26*pow(1.-edge,3.));
    // A thin film of light stays in front of the toy. Everywhere else
    // the matching ribbon on the far wall keeps the aurora at full strength.
    float alpha=1.;
    #ifndef FLIP_SIDED
      float windowLight=smoothstep(.15,.59,edge)*(1.-smoothstep(.53,.81,abs(y-.5)*1.78));
      alpha-=.87*preview*windowLight;
    #endif
    gl_FragColor=vec4(c*power,alpha);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`

export function millTank(base: T.Object3D, m: Models, wood: T.Material) {
  const big = m.make('Wheel', base, 1.56, 2.138, -3.13, 1.23, wood)
  const small = m.make('Wheel', base, -1.56, 1.964, -3.13, 0.74, wood)
  const left = m.make('MillDoor', base, -0.5, 0.94, -0.476, 1, wood)
  const right = m.make('MillDoor', base, 0.5, 0.94, -0.476, 1, wood)
  right.scale.x = -1
  const gear = m.make('MillGear', base, -0.142, 0.88, -1.37, 1, wood)
  const pinion = m.make('MillPinion', base, 0.268, 1.013, -1.37, 1, wood)
  const glowInside = glow(base, 0, 1.14, -1.21, 1.68, 0xffad45)
  const inlay = m.lit.clone()
  inlay.clippingPlanes = wood.clippingPlanes
  const booster = m.make('Booster', big, 0, 0, 0, 1, inlay)
  booster.castShadow = false
  const uniforms = {
    workshopProbe: { value: m.workshop },
    daylight: m.daylight,
    t: { value: 0 },
    spin: { value: 0 },
    recipe: { value: 0 },
    progress: { value: 0 },
    preview: { value: 0 },
    flash: { value: 0 },
    power: { value: 1 },
  }
  const material = new T.ShaderMaterial({
    fog: true,
    transparent: true,
    uniforms: { ...uniforms, ...T.UniformsUtils.clone(T.UniformsLib.fog) },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 reflection;
      varying vec2 uvTank;
      varying float facing;
      varying float across, azimuth;
      void main(){
        vec4 q=modelViewMatrix*vec4(position,1.);
        vec3 eye=cameraPosition-modelMatrix[3].xyz;
        vec3 surface=position;
        vec2 front=normalize(eye.xz);
        vec2 right=vec2(front.y,-front.x);
        azimuth=atan(eye.x,eye.z);
        uvTank=uv;
        #ifdef FLIP_SIDED
          // Trace a ray from the far wall to the near wall of the same
          // cylinder. Sample the same ribbon at both ends, even on a slant.
          vec3 ray=eye-position;
          surface-=ray*(2.*dot(position.xz,ray.xz)/max(.0001,dot(ray.xz,ray.xz)));
          float angle=atan(dot(surface.xz,right),dot(surface.xz,front));
          uvTank=vec2((azimuth+angle)/6.2831853,.5+surface.y/${tankHeight});
        #endif
        vec3 n=normalize(normalMatrix*vec3(surface.x,0.,surface.z));
        facing=dot(n,normalize(-q.xyz));
        reflection=transpose(mat3(viewMatrix))*reflect(normalize(q.xyz),n);
        across=dot(normalize(surface.xz),right);
        #ifdef USE_FOG
          vFogDepth=-q.z;
        #endif
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader: fragment,
  })
  const glass = new T.Mesh(new T.CylinderGeometry(0.878, 0.878, tankHeight, 64, 1, true), material)
  glass.name = 'AuroraTank'
  glass.position.set(0, 2.268, -1.95)
  // Draw the front after solids and before the halo.
  glass.renderOrder = -1
  base.add(glass)
  // Opaque solids (including the toy) occlude the back. No new geometry,
  // screen texture or extra draw while idle.
  const behind = new T.Mesh(
    glass.geometry,
    new T.ShaderMaterial({
      side: T.BackSide,
      fog: true,
      uniforms: material.uniforms,
      vertexShader: material.vertexShader,
      fragmentShader: fragment,
    }),
  )
  behind.name = 'AuroraBackdrop'
  behind.visible = false
  glass.add(behind)
  const preview = millPreview(glass, m)
  const halo = glow(base, 0, 2.268, -0.53, 3.36)
  const light = new T.PointLight(0xffffff, 0, 4.8, 1.6)
  light.position.copy(halo.position)
  base.add(light)
  const cylinder = { x: mill.x, z: mill.z + glass.position.z }
  const gold = new T.Color(0xffac18)
  let round = -1,
    made = 0,
    lastFlash = -Infinity
  return (world: World, now: number, dt: number, level: number) => {
    const working = world.phase === 'working'
    const job = working ? world.mill.running : null
    const family = job && recipes[job.kind].requires
    const recipe =
      family === 'wooden' || family === 'mechanical' || family === 'electronic'
        ? mode[family]
        : mode.idle
    const swift = world.owned.includes('swiftMill')
    // One cycle takes 75% of the usual time with Swift mill.
    const rate = job?.wandUntil && now < job.wandUntil ? tune.wandSpeed : 1
    const step = (swift ? dt / 0.75 : dt) * rate
    booster.visible = swift
    if (job) {
      big.rotation.z += step * 1.141
      small.rotation.z -= step * 1.842
    }
    // The daily count also catches early pickups and back-to-back jobs.
    // A new client or a new day should never replay an old flash.
    if (world.round !== round || !working) lastFlash = -Infinity
    else if (world.made > made) lastFlash = now
    round = world.round
    made = world.made
    // Open ahead of the pickup window. The same completion that flashes
    // the glass closes the doors even when an elf takes the toy early.
    const untilSlide = job ? job.finish - emergenceMs - now : Infinity
    uniforms.preview.value = preview(job, untilSlide - doorSwingMs, dt)
    behind.visible = uniforms.preview.value > 0
    const open = 1 - T.MathUtils.smoothstep(Math.min(untilSlide, now - lastFlash), 0, doorSwingMs)
    left.rotation.y = -open * Math.PI * 0.5
    right.rotation.y = -left.rotation.y
    gear.visible = pinion.visible = glowInside.visible = open > 0 && !m.hidden(mill)
    gear.rotation.z = big.rotation.z
    // Fifteen teeth drive ten, with the pinion phased into the gaps.
    pinion.rotation.z = -1.5 * gear.rotation.z - 0.16
    glowInside.material.opacity = 0.94 * level * open
    const charge = job
      ? 0.54 * T.MathUtils.smoothstep(now, job.finish - emergenceMs, job.finish)
      : 0
    const flash = Math.max(charge, 1 - T.MathUtils.smoothstep(now - lastFlash, 55, 780))
    // Keep the current turning between jobs. Integrate the angle so changing
    // gears never jumps a ribbon to another side of the glass.
    const turnsPerSecond = (job ? 1.15 : 0.8) * (swift ? 3 : 1) * rate
    const tau = Math.PI * 2
    uniforms.spin.value = (uniforms.spin.value + dt * turnsPerSecond * tau) % tau
    uniforms.t.value += step
    uniforms.recipe.value = recipe
    uniforms.progress.value = job
      ? T.MathUtils.clamp(1 - (job.finish - now) / job.duration, 0, 1)
      : 0
    uniforms.flash.value = flash
    uniforms.power.value = 0.055 + 0.945 * level
    glass.visible = halo.visible = !m.hidden(cylinder)
    halo.material.color.setHex(colors[recipe]).lerp(gold, flash)
    light.color.copy(halo.material.color)
    light.intensity = level * ((job ? 2.6 : 1.6) + 4 * flash)
    inlay.color.copy(halo.material.color).multiplyScalar(2.3 * level)
    halo.material.opacity = level * ((job ? 0.27 : 0.15) + 0.54 * flash)
    return flash
  }
}
