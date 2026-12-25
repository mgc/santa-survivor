import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export type Model = T.Mesh<T.BufferGeometry, T.Material>
export class Models {
  meshes = new Map<string, T.BufferGeometry>()
  painted = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  lit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  batches = new Map<
    string,
    { mat: T.Material; shadow: boolean; matrices: T.Matrix4[]; colors: T.Color[] }
  >()
  paint = new T.Texture()
  daylight = { value: 1 }
  lift = { value: 0 }
  eyeTarget = { value: new T.Vector3() }
  // Hollow out just the obstructing foreground foliage along the boom.
  // All boughs and garlands share the same cutoff, including the tiny bulbs.
  canopy<TMat extends T.Material>(base: TMat) {
    const mat = base.clone()
    mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-canopy'
    mat.onBeforeCompile = (s, r) => {
      base.onBeforeCompile(s, r)
      s.uniforms.eyeTarget = this.eyeTarget
      s.uniforms.lift = this.lift
      s.vertexShader =
        'varying vec3 viewFromCamera;uniform float lift;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `
    #include <project_vertex>
    vec3 localBranch=transformed;
    #ifdef USE_INSTANCING
     localBranch=(instanceMatrix*vec4(transformed,1.)).xyz;
    #endif
    float bend=smoothstep(1.,2.98,length(localBranch.xz))*(1.-smoothstep(1.85,4.5,localBranch.y));
    mvPosition.xyz+=mat3(viewMatrix)*vec3(0.,lift*bend,0.);
    gl_Position=projectionMatrix*mvPosition;
    viewFromCamera=mvPosition.xyz;
   `,
        )
      s.fragmentShader =
        'varying vec3 viewFromCamera;uniform vec3 eyeTarget;\n' +
        s.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
    #include <clipping_planes_fragment>
    float f=clamp(dot(viewFromCamera,eyeTarget)/max(.001,dot(eyeTarget,eyeTarget)),0.,1.);
    float gap=length(viewFromCamera-eyeTarget*f);
    float limit=mix(1.56,1.06,f);
    float amount=smoothstep(limit-.018,limit+.028,gap);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    if(amount<1.&&grain>=amount)discard;
   `,
        )
    }
    return mat
  }
  async load() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    await Promise.all(
      ['mill', 'grove', 'cast'].map(async (name) => {
        const { scene } = await loader.loadAsync('/models/' + name + '.glb')
        scene.updateMatrixWorld(true)
        scene.traverse((o) => {
          if (!(o instanceof T.Mesh)) return
          const geo: T.BufferGeometry = o.geometry
          // Undo meshopt quantization exactly once, leaving local pivots intact.
          for (const key of ['position', 'normal']) {
            const a = geo.getAttribute(key),
              b = new T.Float32BufferAttribute(new Float32Array(a.count * 3), 3)
            for (let i = 0; i < a.count; i++) b.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i))
            geo.setAttribute(key, b)
          }
          geo.applyMatrix4(o.matrixWorld)
          this.meshes.set(o.name, geo)
        })
      }),
    )
    const paint = (this.paint = await new T.TextureLoader().loadAsync('/paint.png'))
    paint.wrapS = paint.wrapT = T.RepeatWrapping
    paint.anisotropy = 4
    this.painted.onBeforeCompile = (s) => {
      s.uniforms.paint = { value: paint }
      s.uniforms.daylight = this.daylight
      s.vertexShader =
        'varying vec3 brush;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nbrush=position;',
        )
      s.fragmentShader =
        'uniform sampler2D paint;uniform float daylight; varying vec3 brush;\n' +
        s.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
   #include <color_fragment>
   vec3 ink=texture2D(paint,vec2(brush.x+.53*brush.z,brush.y+.41*brush.z)*.535).rgb-.5;
   float dark=1.-smoothstep(.19,.65, diffuseColor.b);
   diffuseColor.rgb*=1.+.32*ink.r+.12*ink.g+.57*dark*ink.b;
   `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
    vec3 dir=normalize(vViewPosition);
    vec3 axis=normalize(mat3(viewMatrix)*vec3(-.85,.43,-.47));
    float edging=pow(max(0.,1.-abs(dot(normal,dir))),2.)*max(0.,dot(normal,axis)+.18);
    outgoingLight+=edging*mix(vec3(.16,.23,.44),vec3(.48,.29,.123),daylight);
    // Keep saturated pigments legible under the blue evening sky.
    outgoingLight+=diffuseColor.rgb*vec3(.18,.094,.061)*(1.-.73*daylight);
    #include <opaque_fragment>
   `,
          )
    }
  }
  geometry(name: string) {
    const g = this.meshes.get(name)
    if (!g) throw Error('Missing mesh ' + name)
    return g
  }
  make(
    name: string,
    parent: T.Object3D,
    x = 0,
    y = 0,
    z = 0,
    size = 1,
    mat: T.Material = this.painted,
  ) {
    const o = new T.Mesh(this.geometry(name), mat)
    o.position.set(x, y, z)
    o.scale.setScalar(size)
    o.name = name
    o.castShadow = o.receiveShadow = mat !== this.lit
    parent.add(o)
    return o
  }
  place(
    name: string,
    x: number,
    y: number,
    z: number,
    size: number | number[] = 1,
    yaw = 0,
    color: T.ColorRepresentation = 0xffffff,
    shadow = true,
    mat: T.Material = this.painted,
    tilt = 0,
  ) {
    const key = name + ':' + mat.id + ':' + shadow
    const b = this.batches.get(key) ?? {
      mat,
      shadow,
      matrices: [] as T.Matrix4[],
      colors: [] as T.Color[],
    }
    const scale =
      typeof size === 'number' ? new T.Vector3().setScalar(size) : new T.Vector3(...size)
    const q = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, tilt, 'YXZ'))
    b.matrices.push(new T.Matrix4().compose(new T.Vector3(x, y, z), q, scale))
    b.colors.push(new T.Color(color))
    this.batches.set(key, b)
  }
  flush(scene: T.Scene) {
    for (const [key, b] of this.batches) {
      const mesh = new T.InstancedMesh(this.geometry(key.split(':')[0]), b.mat, b.matrices.length)
      b.matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, b.colors[i])
      })
      mesh.receiveShadow = mesh.castShadow = b.shadow
      mesh.name = key
      scene.add(mesh)
    }
    this.batches.clear()
  }
}
// A soft transparent contact or pool of light on the snow.
export function radial(stops: string[]) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
const halo = radial(['#fff', '#ffffff53', '#ffffff1f', '#ffffff08', '#ffffff00'])
export function glow(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  color = 0xff9430,
  intensity = 0.7,
) {
  const m = new T.SpriteMaterial({
    map: halo,
    blending: T.AdditiveBlending,
    color,
    opacity: intensity,
    transparent: true,
    depthWrite: false,
  })
  const sp = new T.Sprite(m)
  sp.position.set(x, y, z)
  sp.scale.set(w, w, 1)
  parent.add(sp)
  return sp
}
export function contact(parent: T.Object3D, w: number, d: number, alpha: number) {
  const m = new T.MeshBasicMaterial({
    map: halo,
    color: 0x10163a,
    opacity: alpha,
    depthWrite: false,
    transparent: true,
  })
  const o = new T.Mesh(new T.PlaneGeometry(w, d), m)
  o.rotation.x = -Math.PI / 2
  o.position.y = 0.046
  parent.add(o)
  return o
}
export function mix(a: number, b: number, f: number) {
  return a + (b - a) * f
}
