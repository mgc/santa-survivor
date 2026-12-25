import * as T from 'three'
import { Models, glow } from './models.ts'
import { stations, mill } from './game/yard.ts'
import { type Machine } from './game/machine.ts'
import { clamp } from './game/geometry.ts'

export function factory(s: T.Scene, m: Models) {
  const base = new T.Group()
  base.position.set(mill.x, 0, mill.z)
  s.add(base)
  m.make('Workshop', base)
  m.make('Windows', base, 0, 0, 0, 1, m.lit)
  for (const x of [-7.31, -3.67, 3.67, 7.31]) glow(base, x, 2.16, 0.12, 2.38, 0xff7f16, 0.95)
  for (const x of [-2.8, 2.8]) glow(base, x, 2.83, -0.12, 1.42, 0xff9016)
  for (const x of [-6.41, -4.74, 4.57]) glow(base, x, 1.71, -0.15, 2.54, 0xff8716, 0.43)
  for (const x of [-8.03, 8.03]) {
    for (const z of [-2.36, -5.57]) glow(base, x, 1.69, z, 2.85, 0xff8716, 0.49)
  }
  glow(base, -1.06, 5.52, -1.37, 2.89, 0xff8c14, 0.62)
  glow(base, 2.61, 5.57, -1.12, 3.53, 0xff8c14, 0.63)
  glow(base, 0, 0.965, -0.18, 2.32, 0xff9917, 0.87)
  const big = m.make('Wheel', base, -1.916, 1.76, -1.69, 1.12)
  const small = m.make('Wheel', base, -1.31, 0.876, -0.845, 0.73)
  const pipe = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, f: { value: 0 } },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float t; uniform float f; varying vec2 v;
  void main(){
   vec2 p=v*vec2(6.283185,1.);
   float a=sin(p.x*3.+p.y*5.-t*1.7);
   float wave=abs(p.y-.51-a*.31+.08*cos(p.x*7.-t));
   float b=exp(-wave*6.)+.52*exp(-wave*38.);
   float shine=pow(abs(cos(p.x*2.+.4)),23.);
   float dust=step(.953,fract(sin(dot(floor(v*vec2(75.,26.)),vec2(41.,7.)))*462.));
   dust*=1.-smoothstep(.03,.29,length(fract(v*vec2(75.,26.))-.5));
   float level=1.-smoothstep(f-.07,f+.02,p.y);
   vec3 light=vec3(.034,.82,.49)*(b+.3*shine+dust+.36*level);
   light+=vec3(.36,.83,.61)*smoothstep(.82,1.38,b)+vec3(.47,.87,.64)*dust;
   gl_FragColor=vec4(vec3(.01,.126,.105)+light*(.64+.94*level),1.);
   #include <colorspace_fragment>
  }`,
  })
  const glass = new T.Mesh(new T.CylinderGeometry(0.895, 0.895, 1.56, 40), pipe)
  glass.position.set(0, 2.268, -1.95)
  base.add(glass)
  const mint = glow(base, 0, 2.32, -0.96, 3.24, 0x60ffbe, 0.46)
  const beacon = glow(base, -1.99, 9.31, -3.93, 5.34, 0xffad1b)
  const signal = new T.Mesh(
    new T.CylinderGeometry(0.77, 0.77, 0.36, 12),
    new T.MeshBasicMaterial({ color: 0xffd24c }),
  )
  signal.position.set(-1.99, 9.06, -4.61)
  base.add(signal)
  const fire = new T.PointLight(0xff8924, 9, 7, 1.43)
  fire.position.set(-0.5, 1.91, 0.68)
  base.add(fire)
  const engine = new T.PointLight(0x4dffc4, 2, 4, 1.42)
  engine.position.set(0, 2.57, -0.85)
  base.add(engine)
  const smoke = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({
      color: 0xffecd7,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    24,
  )
  const o = new T.Object3D()
  base.add(smoke)
  smoke.frustumCulled = false
  return (machine: Machine, total: number, now: number, dt: number) => {
    const t = (now * 0.001) % 10000,
      active = !!machine.finish
    pipe.uniforms.t.value = t
    pipe.uniforms.f.value = active
      ? clamp(1 - (machine.finish - now) / stations.mill.recipe.duration, 0, 1)
      : 0.04
    if (active) {
      big.rotation.z += dt * 1.14
      small.rotation.z -= dt * 1.74
    } else if (!total) {
      big.rotation.z = small.rotation.z = 0
    }
    mint.material.opacity = active ? 0.68 : 0.3
    engine.intensity = active ? 3.43 + 0.75 * Math.cos(t * 6) : 0.52
    fire.intensity = 8 + 0.3 * Math.sin(t * 10) + 0.24 * Math.cos(17 * t)
    signal.visible = beacon.visible = !!machine.output
    beacon.material.opacity = 1.12 + 0.85 * Math.sin(t * 7.8)
    for (let i = 0; i < smoke.count; i++) {
      const age = (t * 0.195 + i / 24) % 1
      const size = (0.35 + 0.52 * age) * Math.min(1, (1 - age) * 4)
      o.position.set(
        -1.99 + age * 3.43 + Math.sin(i * 67) * 0.212,
        9.52 + age * 3.76 + 0.32 * Math.sin(age * 8),
        -4.63 + 0.238 * Math.sin(i * 13),
      )
      o.scale.set(size * 1.27, size, size)
      o.rotation.set(age, age * 3 + i, 0.4 * i)
      o.updateMatrix()
      smoke.setMatrixAt(i, o.matrix)
    }
    smoke.instanceMatrix.needsUpdate = true
  }
}
