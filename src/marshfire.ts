import * as T from 'three'
import { dist, type Vec } from './game/geometry.ts'
import { pond } from './game/terrain.ts'
import { wispAt, wispSites } from './game/wisps.ts'
import type { World } from './game/world.ts'

// Positions and flicker power in one small, shared set of uniforms. A pickup
// removes the wisp, its light and its reflection in the same frame.
export function marshLights() {
  return {
    fenCenter: { value: new T.Vector2(pond.x, pond.z) },
    fireCount: { value: 0 },
    fires: { value: wispSites.map(() => new T.Vector4()) },
  }
}
type Lights = ReturnType<typeof marshLights>
const sources = /* glsl */ `
  uniform vec4 fires[${wispSites.length}];
  uniform int fireCount;
  uniform vec2 fenCenter;
`

// Limit the lighting work to the fen. Use the actual surface normals on the
// player, reeds and snow without adding a scene-wide point light per wisp.
export function lightFen(shader: T.WebGLProgramParametersWithUniforms, lights: Lights) {
  Object.assign(shader.uniforms, lights)
  shader.fragmentShader =
    sources +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      if(fireCount>0){
        vec3 pos=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        vec2 local=pos.xz-fenCenter;
        if(dot(local,local)<64.){
          float flux=0.;
          for(int i=0;i<fireCount;i++){
            vec3 delta=fires[i].xyz-pos;
            float d2=dot(delta,delta);
            float falloff=max(0.,1.-d2/18.);
            float face=max(0.,dot(normal,mat3(viewMatrix)*delta)*inversesqrt(.05+d2));
            flux+=fires[i].w*falloff*falloff*(.14+face)/(.38+d2);
          }
          outgoingLight+=vec3(.024,.36,1.44)*flux*(diffuseColor.rgb+.115);
        }
      }
      #include <opaque_fragment>
    `,
    )
}

// The ice shader already has a ripple normal. Reflect each luminous heart
// across it, spreading the highlight at shallow viewing angles.
export const reflectedFire =
  sources +
  /* glsl */ `
  vec3 marshReflection(vec3 surface, vec3 ray){
    float pool=0., glint=0.;
    for(int i=0;i<fireCount;i++){
      vec3 delta=fires[i].xyz-surface;
      float d2=dot(delta,delta);
      float along=max(0.,dot(delta,ray));
      float miss=max(0.,d2-along*along);
      glint+=fires[i].w*exp(-miss/(.022+.003*d2))/(1.+.064*d2);
      float falloff=max(0.,1.-d2*.216);
      pool+=fires[i].w*falloff*falloff*delta.y/(.12+d2*d2);
    }
    return vec3(.009,.176,.59)*pool+vec3(.081,.51,1.14)*glint;
  }
`

// Each wisp is one diffuse halo and a cloud of tiny soft points. The motes
// move in world space so they parallax as the player circles the wisp.
// A single instanced draw covers every wild wisp and all of its particles.
const cloudSize = 225
const phaseOffset = 2.399
const pointVertex = /* glsl */ `
  uniform float time;
  varying vec2 p;
  varying float brightness, heat, aurora;
  attribute float phase;
  // Different random targets for each mote. Interpolate two timescales
  // to combine slow diffusion and a small, quick flutter without a loop.
  vec3 randomPoint(float k,float n){
    vec3 v=fract(vec3(k,n,k+n)*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.xxy+v.yxx)*v.zyx);
  }
  vec3 wander(float k,float t){
    float i=floor(t);
    return mix(randomPoint(k,i),randomPoint(k,i+1.),smoothstep(0.,1.,t-i))-.5;
  }
  void main(){
    #ifdef CARRIED
      vec4 eye=modelViewMatrix[3];
      float size=.109*length(modelViewMatrix[1].xyz);
      eye.y+=size*1.27;
      float power=.88;
    #else
      vec4 wisp=fires[gl_InstanceID/${cloudSize}];
      vec4 eye=viewMatrix*vec4(wisp.xyz,1.);
      float size=.30;
      float power=wisp.w*smoothstep(.8,2.3,-eye.z);
    #endif
    float t=time+phase;
    p=position.xy;
    int index=gl_InstanceID%${cloudSize};
    heat=-1.;
    aurora=0.;
    brightness=power;
    if(index==0){
      eye.xy+=p*size*.69;
    }else{
      p*=.64;
      float k=float(index);
      vec3 seed=randomPoint(k,13.);
      float age=t+seed.z*30.;
      float y=2.*seed.x-1.;
      float r=sqrt(1.-y*y);
      float a=seed.y*6.2832+age*(seed.x-.5)*.64;
      vec3 v=vec3(r*cos(a),y,r*sin(a));
      float shell=.09+1.68*seed.z*seed.z;
      vec3 offset=v*(shell+.23*sin(k*3.7+age*1.18));
      offset+=wander(k,age*(.7+.67*seed.y))*(.75+.49*shell);
      offset+=wander(k+241.,age*(2.+seed.x))*.26;
      // Let motes wander freely near the heart. Compress long excursions
      // smoothly into the ball, so no point detaches or hits a hard edge.
      float radius=length(offset);
      vec3 bounded=offset*(.62*inversesqrt(1.+.6*radius*radius));
      eye.xyz+=mat3(viewMatrix)*bounded*size;
      float pulse=.5+.5*cos(k*13.7+t*(2.1+1.8*fract(k*.51)));
      heat=clamp(.94-.44*radius+.45*pulse,0.,1.);
      brightness*=1.-smoothstep(1.38,2.66,radius);
      // A few outer motes turn green in short, staggered pulses.
      // Keep the centre blue-white even at the brightest part of the pulse.
      float shimmer=sin(t*1.68+.58*sin(t*.79)+seed.y*1.36);
      aurora=smoothstep(.18,.91,shimmer)*smoothstep(.69,.88,fract(.75488*k))
             *smoothstep(.42,1.13,radius);
      float width=size*(.016+.039*fract(.38197*k))*(.73+.54*pulse)*(1.+.27*aurora);
      // Keep sub-pixel motes from aliasing as the player backs away.
      float footprint=max(width,-eye.z*.00114);
      brightness*=min(1.,width/footprint)*(.21+.81*pulse+.54*aurora);
      eye.xy+=p*footprint;
    }
    gl_Position=projectionMatrix*eye;
  }
`
const pointFragment = /* glsl */ `
  varying vec2 p;
  varying float brightness, heat, aurora;
  void main(){
    float d=dot(p,p);
    if(d>23.) discard;
    float alpha,halo;
    vec3 color;
    if(heat<0.){
      alpha=.99*exp(-d*2.08);
      color=mix(vec3(.012,.285,1.),vec3(1.,1.22,1.4),exp(-d*2.97));
      halo=.65*exp(-d*.74)+.297*exp(-d*.129);
    }else{
      color=mix(vec3(.01,.224,1.12),vec3(.74,1.16,1.68),heat*heat);
      color=mix(color,vec3(.012,1.37,.35),aurora);
      alpha=exp(-d*1.24);
      halo=.19*exp(-d*.45);
    }
    alpha*=min(1.,brightness);
    halo*=brightness*(1.-smoothstep(9.,23.,d));
    vec3 rgb=linearToOutputTexel(vec4(color,1.)).rgb;
    vec3 fringe=mix(vec3(.006,.148,.91),vec3(.003,.91,.27),aurora);
    vec3 glow=linearToOutputTexel(vec4(fringe,1.)).rgb;
    gl_FragColor=vec4(rgb*alpha+glow*halo*(1.-alpha),alpha);
  }
`

function cloud(lights?: Lights) {
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    uniforms: { ...lights, time },
    vertexShader: (lights ? sources : '#define CARRIED\n') + pointVertex,
    fragmentShader: pointFragment,
  })
  const plane = new T.PlaneGeometry(10, 10)
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex(plane.index)
  geo.setAttribute('position', plane.getAttribute('position'))
  geo.instanceCount = lights ? 0 : cloudSize
  return { time, geo, material }
}

export function carriedWisp() {
  const { time, geo, material } = cloud()
  geo.boundingSphere = new T.Sphere(new T.Vector3(0, 0.14, 0), 0.56)
  // Each slot has a different phase, even when several wisps share a hand.
  // Reuse the same small set of buffers across bundles, drops and sleds.
  const slots = wispSites.map((_, i) => {
    const phase = new T.InstancedBufferAttribute(
      new Float32Array([i * phaseOffset]),
      1,
      false,
      cloudSize,
    )
    return geo.clone().setAttribute('phase', phase)
  })
  return { time, make: (index: number) => new T.Mesh(slots[index % slots.length], material) }
}

export function marshfire(scene: T.Scene, lights: Lights) {
  const { time, geo, material } = cloud(lights)
  const phases = new T.InstancedBufferAttribute(
    new Float32Array(wispSites.length),
    1,
    false,
    cloudSize,
  )
  geo.setAttribute('phase', phases.setUsage(T.DynamicDrawUsage))
  geo.boundingSphere = new T.Sphere(new T.Vector3(pond.x, pond.h + 1, pond.z), 6)
  const mesh = new T.Mesh(geo, material)
  scene.add(mesh)
  const wisps = wispSites.map((site, i) => ({
    site,
    phase: i * phaseOffset,
    center: new T.Vector4(),
    depth: 0,
  }))
  const visible: typeof wisps = []
  return (s: World, me: Vec, now: number, eye: Vec) => {
    visible.length = 0
    if (s.phase === 'working' && s.dusk && dist(me, pond) < 58) {
      time.value = (now - s.started) / 1000
      for (const wisp of wisps) {
        const { site, phase } = wisp
        if (!s.patches[site.id]) continue
        const { x, z } = wispAt(s, site, now)
        const t = time.value + phase
        const y = pond.h + 0.89 + 0.128 * Math.sin(t * 1.89) + 0.052 * Math.cos(t * 2.7)
        const power = 0.94 + 0.09 * Math.sin(t * 4.3) + 0.06 * Math.sin(t * 6.1)
        wisp.center.set(x, y, z, power)
        wisp.depth = (eye.x - x) ** 2 + (eye.z - z) ** 2
        visible.push(wisp)
      }
    }
    // Blend overlapping billboards back to front, keeping each one's cloud
    // and individual flicker attached as the camera circles the pond.
    visible.sort((a, b) => b.depth - a.depth)
    for (const [i, wisp] of visible.entries()) {
      lights.fires.value[i].copy(wisp.center)
      phases.setX(i, wisp.phase)
    }
    mesh.visible = visible.length > 0
    lights.fireCount.value = visible.length
    geo.instanceCount = visible.length * cloudSize
    if (visible.length) phases.needsUpdate = true
  }
}
