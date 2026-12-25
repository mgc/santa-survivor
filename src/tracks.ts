import * as T from 'three'
import { type Elf } from './game/player.ts'
// One fixed two-channel heightfield covers the yard. MAX blending keeps a
// thousand crossings of the same spot from digging through the snow.
export function tracks(renderer: T.WebGLRenderer, scene: T.Scene, step: (p: Elf) => void) {
  const field = new T.WebGLRenderTarget(1536, 1536, { format: T.RGFormat, depthBuffer: false })
  const pass = new T.Scene(),
    eye = new T.Camera()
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
      vertexShader: `varying vec2 q;
  void main(){
    q=position.xy*2.;
    vec2 p=(instanceMatrix*vec4(position,1.)).xy;
    gl_Position=vec4((p-vec2(-1.,7.))/20.,0.,1.);
  }`,
      fragmentShader: `varying vec2 q;
  void main(){
    float l=length(vec2(q.x*1.2,max(0.,abs(q.y)-.22)*1.38));
    l+=.03*sin(q.x*23.)*cos(q.y*27.);
    float tread=step(.53,fract((q.y+.25*abs(q.x))*6.));
    float heel=(1.-smoothstep(.41,.69,l))*(.85+.15*tread);
    float rim=exp(-26.*(l-.81)*(l-.81))*(.77+.22*sin(20.*q.y));
    gl_FragColor=vec4(heel,rim,0.,1.);
  }`,
    }),
    32,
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
  const last = new Map<number, { x: number; z: number; side: number; d: number }>()
  let next = 0
  function stamp(x: number, z: number, a: number, p: Elf) {
    if (brush.count >= 32) return
    temp.position.set(x, z, 0)
    temp.scale.set(0.349, 0.488, 1)
    temp.rotation.z = a
    temp.updateMatrix()
    brush.setMatrixAt(brush.count++, temp.matrix)
    step(p)
    for (let n = 0; n < 12; n++) {
      const i = next++ % N,
        j = i * 3
      positions.set([x, 0.026, z], j)
      vel.set(
        [
          Math.random() * 1.54 - 0.77 - 0.14 * p.vx,
          0.46 + Math.random() * 1.3,
          Math.random() * 1.75 - 0.875 - 0.14 * p.vz,
        ],
        j,
      )
      life[i] = 0.19 + 0.22 * Math.random()
    }
  }
  function reset() {
    last.clear()
    life.fill(0)
    brush.count = 0
    const c = renderer.getClearColor(new T.Color()),
      a = renderer.getClearAlpha()
    renderer.setRenderTarget(field)
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.setRenderTarget(null)
    renderer.setClearColor(c, a)
  }
  reset()
  return {
    texture: field.texture,
    reset,
    update(people: Elf[], dt: number) {
      for (const p of people) {
        let l = last.get(p.i)
        if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 1.8) {
          l = { x: p.x, z: p.z, d: 0, side: 1 }
          last.set(p.i, l)
          continue
        }
        const dx = p.x - l.x,
          dz = p.z - l.z,
          d = Math.hypot(dx, dz)
        if (d < 0.028) continue
        l.d += d
        if (l.d > 0.818) {
          l.d -= 0.818
          l.side *= -1
          const a = Math.atan2(dx, -dz)
          stamp(
            p.x - (l.side * 0.107 * dz) / d,
            p.z + (l.side * 0.107 * dx) / d,
            a + l.side * 0.093,
            p,
          )
        }
        l.x = p.x
        l.z = p.z
      }
      for (let i = 0; i < N; i++) {
        const k = i * 3
        if (life[i] <= 0) {
          positions[k + 1] = -2
          continue
        }
        life[i] -= dt
        vel[k + 1] -= 7.9 * dt
        for (let j = k; j < k + 3; j++) positions[j] += vel[j] * dt
      }
      g.attributes.position.needsUpdate = true
      if (brush.count) {
        const ac = renderer.autoClear
        renderer.autoClear = false
        renderer.setRenderTarget(field)
        brush.instanceMatrix.needsUpdate = true
        renderer.render(pass, eye)
        renderer.setRenderTarget(null)
        renderer.autoClear = ac
        brush.count = 0
      }
    },
  }
}
