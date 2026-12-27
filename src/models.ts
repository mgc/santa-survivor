import { type Band, furthest, groundMaterial, sceneryTravel } from './scenery-lod.ts'
import { movingShadows } from './groundlight.ts'
import type { Vec } from './game/geometry.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export const sunLayer = 1
export type Model = T.Mesh<T.BufferGeometry, T.Material>
export class Models {
  readonly shadows = movingShadows()
  meshes = new Map<string, T.BufferGeometry>()
  private sunFaces = new Map<string, T.BufferAttribute>()
  painted = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  wool = this.painted.clone()
  lit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  batches = new Map<
    string,
    { mat: T.Material; shadow: boolean; matrices: T.Matrix4[]; colors: T.Color[] }
  >()
  // Keep one plane instance shared by the painted deck and all its fixtures.
  readonly wall = new T.Plane(new T.Vector3(0, 1, 0), 300)
  hidden(p: Vec) {
    return this.wall.normal.x * p.x + this.wall.normal.z * p.z + this.wall.constant < -0.1
  }
  paint = new T.Texture()
  daylight = { value: 1 }
  eyeTarget = { value: new T.Vector3() }
  readonly sceneryEye = new T.Vector2()
  private scenery: ((x: number, z: number, dx: number, dz: number) => void)[] = []
  // Hollow out just the obstructing foreground foliage along the boom.
  // All boughs and garlands share the same cutoff, including the tiny bulbs.
  canopy<TMat extends T.Material>(
    base: TMat,
    kind: 'fir' | 'bough' | 'roof' | 'foliage' = 'foliage',
  ) {
    const aperture =
      kind === 'roof'
        ? '1.55,.838'
        : kind === 'fir' || kind === 'bough'
          ? '1.85,.56'
          : '3.619,1.339'
    const mat = base.clone()
    mat.alphaToCoverage = !base.transparent
    mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-' + kind
    mat.onBeforeCompile = (s, r) => {
      base.onBeforeCompile(s, r)
      s.uniforms.eyeTarget = this.eyeTarget
      s.vertexShader =
        'varying vec3 viewFromCamera;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          // The delivery tree's UV stores each sprig's tip and tier.
          // Test its whole silhouette at once, including its cap of snow.
          kind === 'bough'
            ? `
          #include <project_vertex>
          vec2 tip=(vec2(uv.x,1.-uv.y)-.5)*10.;
          float height=2.86+1.635*(3.69-length(tip));
          vec3 sprig=vec3(.82*tip.x,height,.82*tip.y);
          viewFromCamera=length(tip)>.1?(modelViewMatrix*vec4(sprig,1.)).xyz:mvPosition.xyz;
          `
            : '#include <project_vertex>\nviewFromCamera=mvPosition.xyz;',
        )
      s.fragmentShader =
        'varying vec3 viewFromCamera;uniform vec3 eyeTarget;\n' +
        s.fragmentShader
          .replace(
            '#include <clipping_planes_fragment>',
            `
    #include <clipping_planes_fragment>
    float f=max(0.,dot(viewFromCamera,eyeTarget)/max(.001,dot(eyeTarget,eyeTarget)));
    float gap=length(viewFromCamera-eyeTarget*f);
    float limit=mix(${aperture},f)*(1.-smoothstep(.867,1.055,f));
    if(f<1.055&&gap<limit)discard;
    float coverage = f<1.055 ? smoothstep(limit,limit+${kind === 'bough' ? '.203' : '.024'},gap) : 1.;
   `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
    diffuseColor.a*=coverage;
    #include <opaque_fragment>`,
          )
    }
    return mat
  }
  register(scene: T.Group) {
    scene.updateMatrixWorld(true)
    scene.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const geo: T.BufferGeometry = o.geometry
      // Shadow meshes reuse the painted mesh's packed vertices. Only
      // their indices differ, so there's no second vertex buffer to expand.
      if (o.userData.castsFor) {
        this.sunFaces.set(o.userData.castsFor, geo.index!)
        return
      }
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
  }
  async load(extra: string[], progress: (fraction: number) => void) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const files = ['mill', 'outpost', 'landmarks', 'grove', 'cast', ...extra]
    // One share per model and one for the paint texture. A server without
    // Content-Length still advances the meter as each mesh finishes decoding.
    const loaded = new Array<number>(files.length + 1).fill(0)
    function mark(index: number, fraction = 1) {
      loaded[index] = fraction
      progress(loaded.reduce((sum, part) => sum + part, 0) / loaded.length)
    }
    const [paint] = await Promise.all([
      new T.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'paint.png').then((texture) => {
        mark(files.length)
        return texture
      }),
      ...files.map(async (name, index) => {
        const { scene } = await loader.loadAsync(
          import.meta.env.BASE_URL + 'models/' + name + '.glb',
          (event) => {
            if (event.lengthComputable && event.total > 0)
              mark(index, 0.9 * Math.min(1, event.loaded / event.total))
          },
        )
        this.register(scene)
        mark(index)
      }),
    ])
    this.paint = paint
    paint.wrapS = paint.wrapT = T.RepeatWrapping
    paint.anisotropy = 4
    this.painted.onBeforeCompile = (s) => {
      s.uniforms.paint = { value: paint }
      s.uniforms.daylight = this.daylight
      s.vertexShader =
        'varying vec3 brush;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nbrush=transformed;',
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
    // Bounce snow light onto coats in shadow. The bright embroidery
    // catches more light than the wool, even as the sun goes down.
    this.wool.onBeforeCompile = (shader, renderer) => {
      this.painted.onBeforeCompile(shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    float seam = smoothstep(.38, .77, min(diffuseColor.r, diffuseColor.g));
    float velvet = 1.-abs(dot(normal,dir));
    float bounce = .073 + .11*daylight + .14*seam + .086*velvet*velvet;
    outgoingLight += diffuseColor.rgb * vec3(1.,.924,.863) * bounce;
    outgoingLight += edging * mix(vec3(.052,.094,.169),vec3(.38,.157,.059),daylight);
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
    const faces = this.sunFaces.get(name)
    if (faces && o.castShadow) {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', o.geometry.getAttribute('position'))
      geometry.setIndex(faces)
      // A child follows the parent's transform and visibility, including
      // the chase camera hiding the cabin. Only the sun can see this layer.
      const caster = new T.Mesh(geometry, mat)
      caster.layers.set(sunLayer)
      caster.castShadow = true
      o.castShadow = false
      o.add(caster)
    }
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
      const name = key.split(':')[0]
      const band = groundFade[name]
      const material = band ? groundMaterial(b.mat, band, this.sceneryEye) : b.mat
      const mesh = new T.InstancedMesh(this.geometry(name), material, b.matrices.length)
      if (band && b.shadow)
        mesh.customDepthMaterial = groundMaterial(b.mat, band, this.sceneryEye, true)
      b.matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, b.colors[i])
      })
      mesh.castShadow = b.shadow
      mesh.receiveShadow = b.shadow || b.mat === this.painted
      mesh.name = key
      scene.add(mesh)
      // One draw per prop type. Compact just the instances in range when the
      // camera changes cells, including a margin for off-screen shadow casters.
      const radius = band ? furthest(band) + sceneryTravel : detailRange[name]
      const margin = name === 'FlagFir' ? 40 : 17
      if (!radius) continue
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      if (mesh.instanceColor) mesh.instanceColor.setUsage(T.DynamicDrawUsage)
      this.scenery.push((x, z, dx, dz) => {
        let count = 0
        for (let i = 0; i < b.matrices.length; i++) {
          const matrix = b.matrices[i]
          const u = matrix.elements[12] - x,
            v = matrix.elements[14] - z
          const d = u * u + v * v
          if (d > radius * radius || u * dx + v * dz < Math.sqrt(d) * 0.46 - margin) continue
          mesh.setMatrixAt(count, matrix)
          mesh.setColorAt(count++, b.colors[i])
        }
        mesh.count = count
        mesh.visible = count > 0
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      })
    }
    this.batches.clear()
  }
  thinScenery(x: number, z: number, dx: number, dz: number) {
    for (const cull of this.scenery) cull(x, z, dx, dz)
  }
}
const groundFade: Record<string, Band> = {
  Pebble: [33, 45],
  Scree: [33, 45],
  DriftRock: [43, 58],
  Snowstone: [41, 56],
  Straw: [29, 40],
  GrassFan: [44, 55],
}
const detailRange: Record<string, number> = {
  Basalt: 112,
  SnowFern: 48,
  Rowan: 50,
  FlagFir: 99,
  CliffRibs: 51,
  IceFringe: 54,
  HollySprig: 29,
  Shale: 72,
  FrostBank: 45,
  PoolIce: 45,
  Reeds: 52,
  Twigs: 64,
  VeinRock: 67,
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
