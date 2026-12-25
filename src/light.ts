import * as T from 'three'
import { clamp } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import { type World } from './game/world.ts'
import { mix, glow } from './models.ts'
const skyShader = `
 uniform float night;
 varying vec3 dir;
 void main(){
  vec3 ray=normalize(dir);
  vec3 sun=normalize(vec3(-.77,.067,-1.));
  float light=length(ray-sun);
  float slope=smoothstep(.0,.61,ray.y);
  vec3 c=mix(vec3(.85,.83,1.),vec3(.21,.44,.88),slope);
  c+=vec3(1.,.36,.086)*exp(-light*4.);
  float a=atan(ray.x,-ray.z);
  float line=.4+.06*sin(4.*a)+.095*sin(8.*a);
  float band=exp(-abs(ray.y-line)*9.)*(.73+.15*sin(a*82.)+.081*sin(144.*a));
  vec2 grid=vec2(a,ray.y)*141.;
  float h=fract(sin(dot(floor(grid),vec2(12.71,37.5)))*431.69);
  float star=step(.968,h)*(1.-smoothstep(0.,.174,length(fract(grid)-.5)));
  vec3 dusk=mix(vec3(.076,.132,.247),vec3(.005,.009,.054),slope);
  dusk+=band*vec3(.038,.283,.266)+star*.73;
  c=mix(c,dusk,night);
  c+=(1.-smoothstep(.031,.032,light))*vec3(1.,.92,.68);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
export function lighting(s: T.Scene, renderer: T.WebGLRenderer) {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const sky = new T.Mesh(
    new T.SphereGeometry(207, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { night: { value: 0 } },
      vertexShader:
        'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: skyShader,
    }),
  )
  const sun = new T.DirectionalLight(),
    hemi = new T.HemisphereLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(3072, 3072)
  Object.assign(sun.shadow.camera, {
    left: -28,
    right: 28,
    top: 21,
    bottom: -21,
    near: 0.2,
    far: 113,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.027
  sun.shadow.bias = -0.00019
  sun.shadow.radius = 1.4
  sun.target.position.set(-1, 0.1, 5)
  s.fog = new T.FogExp2(0xacbee3, 0.014)
  s.add(sky, sun, sun.target, hemi)
  const sunspot = glow(s, -20.3, 6.99, -13.6, 17.25, 0xff9638, 0.47)
  const sunset = glow(s, -20.3, 6.99, -13.6, 6.5, 0xffc46e, 0.68)
  const disc = new T.Mesh(
    new T.SphereGeometry(0.64, 18, 16),
    new T.MeshBasicMaterial({ color: 0xfff3b7, fog: false }),
  )
  disc.position.copy(sunset.position)
  s.add(disc)
  const gold = new T.PointLight(0xffb830, 0, 19, 1.45)
  gold.position.set(5, 3.8, 1.3)
  s.add(gold)
  const colors = [
    0xffd29f, 0x98bbff, 0xffb349, 0x98aeff, 0x668ad5, 0xffde93, 0xd9acb3, 0x6b64a3, 0x93acdd,
    0x3e5587,
  ].map((v) => new T.Color(v))
  return (world: World, now: number) => {
    const remaining = world.deadline - (world.ended || now)
    const night =
      world.phase === 'waiting'
        ? 0
        : T.MathUtils.smoothstep(tune.duskStart - remaining, 0, tune.duskStart)
    const win = world.phase === 'won' ? clamp((now - world.ended) / 590, 0, 1) : 0
    const n = night * (1 - win * 0.8)
    sky.material.uniforms.night.value = n
    sun.position.set(-45, 25 - n * 5, -25 + n * 8)
    sun.color.copy(colors[0]).lerp(colors[1], n).lerp(colors[2], win)
    sun.intensity = mix(3.65, 1.52, n) + win * 0.9
    hemi.color
      .copy(colors[3])
      .lerp(colors[4], n)
      .lerp(colors[5], win * 0.61)
    hemi.groundColor.copy(colors[6]).lerp(colors[7], n)
    hemi.intensity = mix(2.49, 1.35, n)
    s.fog!.color.copy(colors[8]).lerp(colors[9], n)
    gold.intensity = win * 34
    disc.visible = n < 0.83
    disc.material.color.setHex(0xfff3b7).lerp(colors[2], n)
    sunset.material.opacity = 0.69 * (1 - n)
    sunspot.material.opacity = 0.45 * (1 - n)
    return { night, win }
  }
}
