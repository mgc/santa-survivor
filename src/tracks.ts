import * as T from 'three'
import { type Elf } from './game/player.ts'
import { type World } from './game/world.ts'
import { blood } from './blood.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import type { HorseMotion } from './game/horse.ts'
import { ice, onIce } from './game/ice.ts'
// One fixed texture covers the valley. Pressure, displaced snow and blood use
// separate channels with MAX blending so repeated crossings never dig deeper.
export function tracks(renderer: T.WebGLRenderer, scene: T.Scene, step: (p: Elf) => void) {
  const field = new T.WebGLRenderTarget(4096, 4096, { format: T.RGBAFormat, depthBuffer: false })
  const pass = new T.Scene(),
    eye = new T.Camera()
  const spray = blood(scene, pass)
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
      vertexShader: `varying vec2 q; varying float hoof;
  void main(){
    q=position.xy*2.;
    hoof=instanceMatrix[2][2];
    vec2 p=(instanceMatrix*vec4(position,1.)).xy;
    gl_Position=vec4((p-vec2(0.,-36.))/72.,0.,1.);
  }`,
      fragmentShader: `varying vec2 q; varying float hoof;
  void main(){
    float l=length(vec2(q.x*1.2,max(0.,abs(q.y)-.22)*1.38));
    l+=.03*sin(q.x*23.)*cos(q.y*27.);
    float tread=step(.53,fract((q.y+.25*abs(q.x))*6.));
    float heel=(1.-smoothstep(.41,.69,l))*(.85+.15*tread);
    float rim=exp(-26.*(l-.81)*(l-.81))*(.77+.22*sin(20.*q.y));
    if(hoof>1.5){
      // Round toe, open heel, compacted centre and an outer lip of powder.
      float r=length(vec2(q.x,q.y-.015));
      float openHeel=smoothstep(.18,.48,q.y-abs(q.x)*.84);
      heel=(.49+.51*smoothstep(.22,.46,r))*(1.-smoothstep(.59,.77,r))*(1.-openHeel);
      rim=exp(-66.*(r-.83)*(r-.83))*.93*(1.-openHeel);
    }
    gl_FragColor=vec4(heel,rim,0.,1.);
  }`,
    }),
    128,
  )
  brush.frustumCulled = false
  brush.count = 0
  pass.add(brush)
  const temp = new T.Object3D(),
    N = 200
  const positions = new Float32Array(N * 3),
    vel = new Float32Array(N * 3),
    life = new Float32Array(N)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  const powder = new T.Points(
    g,
    new T.PointsMaterial({
      size: 0.049,
      color: 0xf3f5ff,
      transparent: true,
      opacity: 0.77,
      depthWrite: false,
    }),
  )
  powder.frustumCulled = false
  scene.add(powder)
  let next = 0
  const runners = new Map<number, { x: number; z: number }>()
  const landings = new Map<number, number>()
  function mark(x: number, z: number, a: number, w: number, d: number, hoof = false) {
    if (brush.count >= 128 || onDeck(x, z)) return
    temp.position.set(x, z, 0)
    // This is a 2D plane. Its unused third scale selects the hoof brush.
    temp.scale.set(w, d, hoof ? 2 : 1)
    temp.rotation.z = a
    temp.updateMatrix()
    brush.setMatrixAt(brush.count++, temp.matrix)
  }
  function scatter(x: number, z: number, vx: number, vz: number, count: number) {
    const ground = elevation(x, z)
    for (let n = 0; n < count; n++) {
      const i = next++ % N,
        j = i * 3
      positions.set([x, ground + 0.026, z], j)
      vel.set(
        [
          Math.random() * 1.54 - 0.77 - 0.14 * vx,
          0.46 + Math.random() * 1.3,
          Math.random() * 1.75 - 0.875 - 0.14 * vz,
        ],
        j,
      )
      life[i] = 0.19 + 0.22 * Math.random()
    }
  }
  function stamp(x: number, z: number, a: number, p: Elf, shoes: boolean) {
    if (p.y > 0.11 || p.on || p.slip || (p.sled && !p.pushing)) return
    if (onIce(x, z)) return scatter(x, z, p.vx, p.vz, 4)
    mark(x, z, a, shoes ? 0.449 : 0.359, shoes ? 0.926 : 0.512)
    step(p)
    if (!onDeck(x, z)) scatter(x, z, p.vx, p.vz, 12)
  }
  function reset() {
    spray.reset()
    runners.clear()
    landings.clear()
    life.fill(0)
    brush.count = 0
    if (renderer.getContext().isContextLost()) return
    const c = renderer.getClearColor(new T.Color()),
      a = renderer.getClearAlpha()
    renderer.setRenderTarget(field)
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.setRenderTarget(null)
    renderer.setClearColor(c, a)
  }
  // Allocate on the first prepare or quality selection. A Low start
  // never needs the 4096² footprint target.
  return {
    texture: field.texture,
    dispose: () => field.dispose(),
    setLow(low: boolean) {
      const size = low ? 1024 : 4096
      field.setSize(size, size)
      reset()
    },
    prepare() {
      spray.prepare()
      brush.count = 1
      const previous = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(field)
        renderer.render(pass, eye)
      } finally {
        renderer.setRenderTarget(previous)
      }
    },
    reset,
    stamp,
    hoof(x: number, z: number, m: HorseMotion) {
      if (onDeck(x, z) || onBridge(x, z)) return
      if (onIce(x, z)) return scatter(x, z, m.vx, m.vz, 4)
      mark(x, z, m.yaw, 0.427, 0.49, true)
      scatter(x, z, m.vx, m.vz, 6 + Math.round(Math.hypot(m.vx, m.vz) * 1.42))
    },
    update(s: World, now: number, dt: number) {
      const splash = spray.update(s.blood, now)
      for (const p of Object.values(s.players)) {
        if (!p.slip || landings.get(p.i) === p.slip.at || now < p.slip.at + ice.landing) continue
        landings.set(p.i, p.slip.at)
        if (now - p.slip.at < ice.landing + 160) scatter(p.x, p.z, p.vx, p.vz, 27)
      }
      for (const e of s.enemies) {
        if (!e.slide) continue
        const { vx, vz } = e.slide
        if (Math.random() < Math.hypot(vx, vz) * dt * 3) scatter(e.x, e.z, vx, vz, 2)
      }
      for (const v of s.sleds) {
        const prev = runners.get(v.id)
        if (prev) {
          const dx = v.x - prev.x,
            dz = v.z - prev.z,
            d = Math.hypot(dx, dz)
          if (d < 0.098) continue
          if (d < 2.5) {
            for (const side of [-0.564, 0.564]) {
              const x = (v.x + prev.x) / 2 + side * Math.cos(v.yaw)
              const z = (v.z + prev.z) / 2 + side * Math.sin(v.yaw)
              if (onIce(x, z)) scatter(x, z, v.vx, v.vz, 1)
              else mark(x, z, Math.atan2(dx, -dz), 0.189, Math.max(0.74, d * 1.8))
            }
          }
        }
        runners.set(v.id, { x: v.x, z: v.z })
      }
      for (let i = 0; i < N; i++) {
        const k = i * 3
        if (life[i] <= 0) {
          positions[k + 1] = -100
          continue
        }
        life[i] -= dt
        vel[k + 1] -= 7.9 * dt
        for (let j = k; j < k + 3; j++) positions[j] += vel[j] * dt
      }
      g.attributes.position.needsUpdate = true
      if (brush.count || splash) {
        const ac = renderer.autoClear
        renderer.autoClear = false
        renderer.setRenderTarget(field)
        if (brush.count) brush.instanceMatrix.needsUpdate = true
        renderer.render(pass, eye)
        renderer.setRenderTarget(null)
        renderer.autoClear = ac
        brush.count = 0
      }
    },
  }
}
