import * as T from 'three'
import { snowFrame, snowSpace } from './snow-frame.ts'
import { type Elf } from './game/player.ts'
import { type World } from './game/world.ts'
import type { PathHistory } from './client/path-history.ts'
import { blood } from './blood.ts'
import { snowWake } from './snow-wake.ts'
import { snowCover, snowDepth, support } from './game/snowpack.ts'
import type { PackedSnow } from './packed-snow.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import type { HorseMotion } from './game/horse.ts'
import { ice, onIce } from './game/ice.ts'
import { snowAngel } from './game/snow-angel.ts'
import { spawn } from './game/yard.ts'
import { angelArc, angelPose } from './stride.ts'

const angelSize = 2.24

// One fixed texture covers the valley. Pressure, displaced snow and blood use
// separate channels with MAX blending so repeated crossings never dig deeper.
export function tracks(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  step: (p: Elf) => void,
  pack: PackedSnow,
) {
  const field = new T.WebGLRenderTarget(4096, 4096, { format: T.RGBAFormat, depthBuffer: false })
  const pass = new T.Scene(),
    eye = new T.Camera()
  const spray = blood(scene, pass)
  const wake = snowWake(scene, pass, pack)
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
      vertexShader: `${snowSpace}
  varying vec2 q; varying float shape,cut;
  void main(){
    q=position.xy*2.;
    shape=instanceMatrix[2][2];
    cut=instanceMatrix[3][2];
    vec2 p=(instanceMatrix*vec4(position,1.)).xy;
    gl_Position=snowClip(p);
  }`,
      fragmentShader: `varying vec2 q; varying float shape,cut;
  void main(){
    float l=length(vec2(q.x*1.2,max(0.,abs(q.y)-.22)*1.38));
    l+=.03*sin(q.x*23.)*cos(q.y*27.);
    float tread=step(.53,fract((q.y+.25*abs(q.x))*6.));
    float heel=(1.-smoothstep(.41,.69,l))*(.85+.15*tread);
    float rim=exp(-26.*(l-.81)*(l-.81))*(.77+.22*sin(20.*q.y));
    float press=0.;
    if(shape>3.5){
      // Each ski cuts a continuous groove with a narrow lip on either side.
      float r=length(vec2(q.x,4.*max(0.,abs(q.y)-.76)));
      press=1.-smoothstep(.42,.94,r);
      heel=press*(.61+.23*smoothstep(.13,.28,r));
      rim=exp(-83.*(r-.86)*(r-.86))*.67;
    }else if(shape>2.5){
      // Snowshoe frame and diagonal lacing, with a tapered tail.
      vec2 uv=vec2(q.x*(1.07+.53*q.y),q.y);
      float r=length(uv)+.021*cos(23.*uv.x);
      vec2 ties=abs(fract((uv.y+vec2(.5,-.5)*uv.x)*3.5)-.5);
      float weave=1.-smoothstep(.08,.21,min(ties.x,ties.y));
      float frame=1.-smoothstep(.031,.159,abs(r-.649));
      press=1.-smoothstep(.51,.95,r);
      heel=press*(.19+.274*weave+.476*frame);
      rim=exp(-64.*(r-.893)*(r-.893))*.7;
    }else if(shape>1.5){
      // Round toe, open heel, compacted centre and an outer lip of powder.
      float r=length(vec2(q.x,q.y-.015));
      float openHeel=smoothstep(.18,.48,q.y-abs(q.x)*.84);
      heel=(.49+.51*smoothstep(.22,.46,r))*(1.-smoothstep(.59,.77,r))*(1.-openHeel);
      rim=exp(-66.*(r-.83)*(r-.83))*.93*(1.-openHeel);
    }
    gl_FragColor=vec4(heel,rim,0.,press*cut);
  }`,
    }),
    128,
  )
  // Sweeping away the surface reveals clean snow, including over a stain.
  // Blend only within the silhouette so later footsteps and spills still land.
  const sweeps = new T.InstancedMesh(
    brush.geometry,
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      // The sweep clears blood and treads but must preserve the deep cut.
      blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      uniforms: brush.material.uniforms,
      vertexShader: brush.material.vertexShader,
      fragmentShader: `varying vec2 q; varying float shape;
  // Distance to a limb swept between two angles, in metres.
  float fan(vec2 p, float start, float end, float reach){
    float a=clamp(atan(p.y,p.x),start,end);
    vec2 axis=vec2(cos(a),sin(a));
    return length(p-axis*clamp(dot(p,axis),0.,reach));
  }
  void main(){
    float sweep=shape;
    vec2 p=vec2(abs(q.x),q.y)*${angelSize / 2};
    vec2 shoulder=p-vec2(.178,-.352);
    vec2 hip=p.yx-vec2(.021,.105);
    float arm=mix(${angelArc.low},${angelArc.high},sweep);
    float wing=fan(shoulder,arm,${angelArc.low},.573)-.108;
    float skirt=fan(hip,0.,${angelArc.leg}*sweep,.692)-.123;
    float head=length(p-vec2(0.,-.706))-.195;
    float coat=length(vec2(p.x,p.y-clamp(p.y,-.412,.02)))-.161;
    float d=min(min(wing,skirt),min(head,coat));
    d+=.009*sin(43.*q.x+7.*q.y)*cos(51.*q.y);
    // Shallow concentric furrows from cuffs and heels, with a powder lip.
    float radius=wing<skirt ? length(shoulder) : length(hip);
    float pressure=.91+.075*cos(53.*radius);
    float hollow=(1.-smoothstep(-.047,.022,d))*pressure;
    float rim=exp(-535.*(d-.052)*(d-.052));
    gl_FragColor=vec4(hollow,rim,0.,1.-smoothstep(.05,.119,d));
  }`,
    }),
    spawn.length,
  )
  sweeps.renderOrder = 1
  brush.frustumCulled = sweeps.frustumCulled = false
  brush.count = sweeps.count = 0
  pass.add(brush, sweeps)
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
  const angels = new Map<number, { at: number; pressed: number }>()
  function mark(x: number, z: number, a: number, w: number, d: number, shape = 1, tool = brush) {
    if (tool.count >= tool.instanceMatrix.count || onDeck(x, z)) return
    temp.position.set(x, z, shape >= 3 ? pack.value * (1 - support.shoes) : 0)
    // The unused third scale carries the boot/hoof selector or sweep progress.
    temp.scale.set(w, d, shape)
    temp.rotation.z = a
    temp.updateMatrix()
    tool.setMatrixAt(tool.count++, temp.matrix)
  }
  function scatter(x: number, z: number, vx: number, vz: number, count: number) {
    const ground = elevation(x, z) + snowDepth(x, z, pack.remaining(x, z))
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
  function stampAngel(p: Elf, now: number) {
    const a = snowAngel(p, now)
    if (!a || !p.connected) return
    const last = angels.get(p.i)
    const depth = last?.at === a.at ? last.pressed : 0
    if (depth === 1) return
    // Each stamp contains the entire outward sweep so even a late pose
    // presses the full shape. Closing the arms never fills it back in.
    const { pressed, arm, leg } = angelPose(now - a.at)
    if (pressed <= depth || (pressed < 1 && pressed - depth < 0.05)) return
    mark(a.x, a.z, a.face, angelSize, angelSize, pressed, sweeps)
    angels.set(p.i, { at: a.at, pressed })
    if (now - a.at > 1100) return
    const c = Math.cos(a.face),
      s = Math.sin(a.face)
    const puff = (x: number, z: number) => {
      scatter(a.x + x * c - z * s, a.z + x * s + z * c, 0, 0, 2)
    }
    for (const side of [-1, 1]) {
      puff(side * (0.178 + 0.615 * Math.cos(arm)), -0.352 + 0.615 * Math.sin(arm))
      puff(side * (0.105 + 0.71 * Math.sin(leg)), 0.021 + 0.71 * Math.cos(leg))
    }
  }
  const planted = new Map<number, { x: number; z: number; a: number; pressure: number }>()
  function stamp(x: number, z: number, a: number, p: Elf, shoes: boolean, rest?: number) {
    if (p.y > 0.11 || p.on || p.slip || (p.sled && !p.pushing)) return
    if (rest) {
      // Standing shoes need two shallow pads as well. Reprint only after
      // a turn, a step or several centimetres of additional snowfall.
      const skis = p.footwear?.kind === 'skis'
      if ((!skis && !pack.value) || !shoes || onIce(x, z) || onDeck(x, z) || onBridge(x, z)) return
      const id = 2 * p.i + Number(rest > 0)
      const old = planted.get(id)
      if (
        old &&
        Math.abs(old.x - x) + Math.abs(old.z - z) < 0.13 &&
        Math.abs(old.a - a) < 0.37 &&
        pack.value - old.pressure < 0.07
      )
        return
      planted.set(id, { x, z, a, pressure: pack.value })
      if (skis) mark(x, z, a, 0.258, 1.85, 4)
      else mark(x, z, a, 0.51, 0.978, 3)
      return
    }
    if (onIce(x, z)) return scatter(x, z, p.vx, p.vz, 4)
    mark(x, z, a, shoes ? 0.51 : 0.359, shoes ? 0.978 : 0.512, shoes ? 3 : 1)
    step(p)
    if (!onDeck(x, z)) scatter(x, z, p.vx, p.vz, 12)
  }
  function reset() {
    wake.reset()
    planted.clear()
    spray.reset()
    runners.clear()
    landings.clear()
    angels.clear()
    life.fill(0)
    brush.count = sweeps.count = 0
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
    pass,
    texture: field.texture,
    dispose: () => field.dispose(),
    setLow(low: boolean) {
      const size = low ? 1024 : 4096
      field.setSize(size, size)
      reset()
    },
    prepare() {
      spray.prepare()
      wake.prepare()
      brush.count = sweeps.count = wake.brush.count = 1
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
      mark(x, z, m.yaw, 0.427, 0.49, 2)
      scatter(x, z, m.vx, m.vz, 6 + Math.round(Math.hypot(m.vx, m.vz) * 1.42))
    },
    update(s: World, now: number, dt: number, people = Object.values(s.players), paths?: PathHistory) {
      pack.value = snowCover(s, now)
      wake.update(s, people, now, dt, paths)
      const splash = spray.update(s.blood, now)
      for (const p of people) {
        if (s.phase !== 'defeat') stampAngel(p, now)
        if ((p.knock?.ride || p.knock?.cause === 'ram') && now >= p.knock.at + 330 && now < p.knock.at + 510 &&
          landings.get(p.i) !== p.knock.at) {
          landings.set(p.i, p.knock.at)
          scatter(p.x, p.z, 0, 0, 48)
        }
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
      if (brush.count || sweeps.count || wake.brush.count || splash) {
        const ac = renderer.autoClear
        renderer.autoClear = false
        renderer.setRenderTarget(field)
        if (brush.count) brush.instanceMatrix.needsUpdate = true
        if (sweeps.count) sweeps.instanceMatrix.needsUpdate = true
        renderer.render(pass, eye)
        renderer.setRenderTarget(null)
        renderer.autoClear = ac
        brush.count = sweeps.count = wake.brush.count = 0
      }
    },
  }
}
