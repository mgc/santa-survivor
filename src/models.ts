import { marshLights, lightFen } from './marshfire.ts'
import { lampLight, lampShader, trailLight, trailShader } from './lamp-light.ts'
import { snowFrame } from './snow-frame.ts'
import { fixedInstances, SceneryView } from './scenery-view.ts'
import { forInstances } from './scene-draw.ts'
import type { ValleyShadows } from './valley-shadows.ts'
import { winterAir, winterShadows } from './air.ts'
import { valley } from './game/terrain.ts'
import { finishSurface } from './surface.ts'
import {
  type Band,
  groundMaterial,
  groundRangeSquared,
  needleDepth,
} from './scenery-lod.ts'
import { movingShadows } from './groundlight.ts'
import { PackedSnow } from './packed-snow.ts'
import { ReedField, reedMaterial } from './reeds.ts'
import { iceMirror } from './ice-mirror.ts'
import { shadeIcicle } from './icicle.ts'
import type { Vec } from './game/geometry.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export { random } from './random.ts'
export const sunLayer = 1
export type Model = T.Mesh<T.BufferGeometry, T.Material>
const later = ['cabin', 'shore'] as const
type ViewPack = (typeof later)[number]
function modelURL(name: string) {
  const path = import.meta.env.BASE_URL + 'models/' + name + '.glb'
  return import.meta.env.COMPRESSED_MODELS ? path + '.gz' : path
}

async function download(url: string, priority: RequestPriority) {
  const response = await fetch(T.DefaultLoadingManager.resolveURL(url), {
    priority,
    signal: AbortSignal.timeout?.(30000),
  })
  if (!response.ok) throw Error('Model unavailable: ' + response.status)
  return response.blob()
}

export class Models {
  low = false
  readonly shadows = movingShadows()
  readonly marsh = marshLights()
  // Meshes for the loading pixel. Share the live geometry and material
  // without moving props or changing culling during a context restore.
  readonly warmup = new T.Group()
  meshes = new Map<string, T.BufferGeometry>()
  private sunFaces = new Map<string, T.BufferAttribute>()
  painted = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  smooth = this.painted.clone()
  copper = this.painted.clone()
  icicle = this.painted.clone()
  readonly icicleClusters = new Map<string, T.Group>()
  finished = this.painted.clone()
  jam = new T.MeshPhongMaterial({
    vertexColors: true,
    emissive: 0x2f0010,
    specular: 0xffc7c2,
    shininess: 38,
  })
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
  relief = new T.Texture()
  ripples = new T.Texture()
  banks = new T.Texture()
  needles = new T.Texture()
  bark = new T.Texture()
  readonly breeze = { value: new T.Vector2() }
  readonly powder = new PackedSnow()
  readonly reeds = new ReedField()
  workshop = new T.Texture()
  daylight = { value: 1 }
  readonly lamps = { value: 1 }
  readonly fixtures = new T.Vector3()
  readonly bulbs = { value: 0 }
  readonly glass = new T.Color()
  // Energy in linear RGB, updated after the attack and cannon choose the
  // point light for the current frame. Both particle passes read it directly.
  readonly flashPosition = { value: new T.Vector3() }
  readonly flashEnergy = { value: new T.Color(0) }
  readonly mirror = iceMirror(this)
  readonly firelight = lampLight()
  readonly mapCenter = snowFrame()
  readonly trail = trailLight()
  eyeTarget = { value: new T.Vector3() }
  readonly sceneryEye = new T.Vector2()
  readonly sun = new T.DirectionalLight()
  sunlight?: ValleyShadows
  readonly view = new SceneryView()
  private scenery: ((view: SceneryView) => void)[] = []
  // Hollow out just the obstructing foreground foliage along the boom.
  // All boughs and garlands share the same cutoff, including the tiny bulbs.
  canopy<TMat extends T.Material>(
    base: TMat,
    kind: 'fir' | 'bough' | 'roof' | 'foliage' = 'foliage',
  ) {
    const aperture =
      kind === 'roof'
        ? new T.Vector2(1.55, 0.838)
        : kind === 'fir' || kind === 'bough'
          ? new T.Vector2(1.85, 0.56)
          : new T.Vector2(3.619, 1.339)
    const mat = base.clone()
    mat.alphaToCoverage = !base.transparent
    mat.customProgramCacheKey = () =>
      base.customProgramCacheKey() + (kind === 'bough' ? '-bough' : '-canopy')
    mat.onBeforeCompile = (s, r) => {
      base.onBeforeCompile(s, r)
      s.uniforms.eyeTarget = this.eyeTarget
      s.uniforms.aperture = { value: aperture }
      s.vertexShader =
        (kind === 'bough' ? 'attribute vec2 _tip;\n' : '') +
        'varying vec3 viewFromCamera;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          // The delivery tree keeps each sprig's cutaway anchor in _tip.
          // Test its whole silhouette at once, including its cap of snow.
          kind === 'bough'
            ? `
          #include <project_vertex>
          vec2 tip=(vec2(_tip.x,1.-_tip.y)-.5)*10.;
          float height=2.86+1.635*(3.69-length(tip));
          vec3 anchor=vec3(.82*tip.x,height,.82*tip.y);
          viewFromCamera=length(tip)>.1?(modelViewMatrix*vec4(anchor,1.)).xyz:mvPosition.xyz;
          `
            : '#include <project_vertex>\nviewFromCamera=mvPosition.xyz;',
        )
      s.fragmentShader =
        'varying vec3 viewFromCamera;uniform vec3 eyeTarget;uniform vec2 aperture;\n' +
        s.fragmentShader
          .replace(
            '#include <clipping_planes_fragment>',
            `
    #include <clipping_planes_fragment>
    float f=max(0.,dot(viewFromCamera,eyeTarget)/max(.001,dot(eyeTarget,eyeTarget)));
    float gap=length(viewFromCamera-eyeTarget*f);
    float limit=mix(aperture.x,aperture.y,f)*(1.-smoothstep(.867,1.055,f));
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
      // Expand positions to keep the authored pivots. Keep glTF's fourth
      // normal lane so ANGLE can bind the vertices without repacking them.
      const a = geo.getAttribute('position')
      const b = new T.BufferAttribute(new Float32Array(a.count * 3), 3)
      for (let i = 0; i < a.count; i++) b.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i))
      geo.setAttribute('position', b)
      const n = geo.getAttribute('normal')
      if (
        n instanceof T.InterleavedBufferAttribute &&
        n.offset === 0 &&
        n.data.stride === 4 &&
        n.normalized &&
        (n.array instanceof Int8Array || n.array instanceof Int16Array)
      ) {
        // applyMatrix4 normalizes each direction. Widen before it writes
        // back so deformed meshes retain unit normals at SNORM16 precision.
        const normals = n.array instanceof Int8Array ? new Int16Array(n.array) : n.array
        geo.setAttribute('normal', new T.BufferAttribute(normals, 4, true))
      }
      geo.applyMatrix4(o.matrixWorld)
      this.meshes.set(o.name, geo)
    })
  }
  // Keep prefetched files as blobs. Only a view asking for the pack
  // allocates the array buffer, inflates gzip and builds Three geometries.
  private downloads = new Map<string, Promise<Blob>>()
  async prefetchViews() {
    for (const name of later) {
      if (this.extras.has(name) || this.downloads.has(name)) continue
      const pending = download(modelURL(name), 'low')
      this.downloads.set(name, pending)
      try {
        await pending
      } catch {
        // A speculative fetch can fail silently. Demand gets a fresh try.
        this.downloads.delete(name)
      }
    }
  }

  async loadPack(name: string, progress?: (event: ProgressEvent) => void) {
    const url = modelURL(name)
    let bytes: ArrayBuffer
    if (progress) {
      const file = new T.FileLoader().setResponseType('arraybuffer')
      bytes = (await file.loadAsync(url, progress)) as ArrayBuffer
    } else {
      const pending = this.downloads.get(name) ?? download(url, 'auto')
      this.downloads.delete(name)
      bytes = await (await pending).arrayBuffer()
    }
    // A host may have already delivered the gzip as Content-Encoding.
    // Keep progress tied to actual transfers in either case.
    const magic = new Uint8Array(bytes, 0, 2)
    if (magic[0] === 0x1f && magic[1] === 0x8b) {
      if (typeof DecompressionStream === 'function') {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
        bytes = await new Response(stream).arrayBuffer()
      } else {
        const { gunzipSync } = await import('fflate')
        bytes = gunzipSync(new Uint8Array(bytes)).buffer as ArrayBuffer
      }
    }
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const { scene } = await loader.parseAsync(bytes, '')
    this.register(scene)
  }

  // These requests can outlive a valley or an entire campaign. Share the
  // result with the decoded meshes, without capturing a particular scene.
  private extras = new Map<ViewPack, { ready: boolean; retryAt: number }>()
  request(name: ViewPack) {
    let state = this.extras.get(name)
    if (!state) {
      state = { ready: false, retryAt: 0 }
      this.extras.set(name, state)
    }
    if (!state.ready && performance.now() >= state.retryAt) {
      state.retryAt = Infinity
      this.loadPack(name).then(
        () => {
          state.ready = true
        },
        (error) => {
          console.warn('Could not load ' + name, error)
          state.retryAt = performance.now() + 5000
        },
      )
    }
    return state.ready
  }

  async load(extra: string[], progress: (fraction: number) => void) {
    const files = ['mill', 'outpost', 'landmarks', 'grove', 'cast', ...extra]
    // One share per model or texture. A server without
    // Content-Length still advances the meter as each mesh finishes decoding.
    const loaded = new Array<number>(files.length + 7).fill(0)
    function mark(index: number, fraction = 1) {
      loaded[index] = fraction
      progress(loaded.reduce((sum, part) => sum + part, 0) / loaded.length)
    }
    const textures = new T.TextureLoader()
    async function tile(name: string, index: number) {
      const map = await textures.loadAsync(import.meta.env.BASE_URL + name + '.webp')
      map.wrapS = map.wrapT = T.RepeatWrapping
      mark(files.length + index)
      return map
    }
    const [paint, relief, ripples, needles, workshop, banks, bark] = await Promise.all([
      tile('paint', 0),
      tile('relief', 1),
      tile('ripples', 2),
      tile('needles', 3),
      tile('workshop', 4),
      tile('banks', 5),
      tile('bark', 6),
      ...files.map(async (name, index) => {
        await this.loadPack(name, (event) => {
          if (event.lengthComputable && event.total > 0)
            mark(index, 0.9 * Math.min(1, event.loaded / event.total))
        })
        mark(index)
      }),
    ])
    this.workshop = workshop
    workshop.flipY = false
    workshop.wrapT = T.ClampToEdgeWrapping
    workshop.generateMipmaps = false
    workshop.minFilter = T.LinearFilter
    this.needles = needles
    this.bark = bark
    bark.flipY = false
    bark.anisotropy = 2
    needles.flipY = false
    needles.anisotropy = 2
    needles.wrapS = needles.wrapT = T.ClampToEdgeWrapping
    this.relief = relief
    this.banks = banks
    banks.flipY = false
    banks.wrapS = banks.wrapT = T.ClampToEdgeWrapping
    this.ripples = ripples
    ripples.flipY = false
    relief.anisotropy = 2
    this.paint = paint
    paint.anisotropy = 4
    this.materials()
  }
  // A new valley needs fresh light fields, mirrors, instance batches and shader
  // uniforms. Keep the decoded assets so it never downloads a second copy.
  forValley() {
    const next = new Models()
    next.meshes = this.meshes
    next.extras = this.extras
    next.downloads = this.downloads
    next.sunFaces = this.sunFaces
    for (const key of [
      'paint',
      'relief',
      'ripples',
      'needles',
      'workshop',
      'banks',
      'bark',
    ] as const)
      next[key] = this[key]
    next.materials()
    return next
  }
  private materials() {
    const { paint, ripples } = this
    // Keep the shared winter lighting on faces without projecting the
    // scenery's paint grain across the cheeks and animated features.
    const rim = new T.Vector3().fromArray(valley.sun)
    this.smooth.onBeforeCompile = (s) => {
      s.uniforms.daylight = this.daylight
      s.uniforms.rimSun = { value: rim }
      s.fragmentShader =
        'uniform vec3 rimSun; uniform float daylight;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
    vec3 dir=normalize(vViewPosition);
    vec3 axis=normalize(mat3(viewMatrix)*rimSun);
    float edging=pow(max(0.,1.-abs(dot(normal,dir))),2.)*max(0.,dot(normal,axis)+.18);
    outgoingLight+=edging*mix(vec3(.16,.23,.44),vec3(.48,.29,.123),daylight);
    // Keep saturated pigments legible under the blue evening sky.
    outgoingLight+=diffuseColor.rgb*vec3(.18,.094,.061)*(1.-.73*daylight);
    #include <opaque_fragment>
   `,
        )
      winterAir(s)
      winterShadows(s, this.sunlight)
      lightFen(s, this.marsh)
    }
    this.painted.onBeforeCompile = (s, renderer) => {
      this.smooth.onBeforeCompile(s, renderer)
      s.uniforms.paint = { value: paint }
      s.vertexShader =
        'varying vec3 brush;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nbrush=position;',
        )
      s.fragmentShader =
        'uniform sampler2D paint; varying vec3 brush;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `
   #include <color_fragment>
   #ifndef EVERGREEN
   vec3 ink=texture2D(paint,vec2(brush.x+.53*brush.z,brush.y+.41*brush.z)*.535).rgb-.5;
   float dark=1.-smoothstep(.19,.65, diffuseColor.b);
   diffuseColor.rgb*=1.+.32*ink.r+.12*ink.g+.57*dark*ink.b;
   #endif
   `,
        )
    }
    this.copper.onBeforeCompile = (s, renderer) => {
      this.painted.onBeforeCompile(s, renderer)
      // The plates and loose chips reflect a warm strip of sky.
      // Leave the oxidised roots matte and skip the layered stone grain.
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float copper=smoothstep(.01,.17,diffuseColor.r-diffuseColor.g);
        vec3 reflected=reflect(-dir,normal);
        float glint=pow(saturate(dot(reflected,normalize(vec3(-.31,.75,.55)))),12.);
        outgoingLight+=copper*(diffuseColor.rgb*vec3(.38,.27,.23)*(.47+.53*daylight)
                              +vec3(.64,.32,.17)*glint*(.34+.66*daylight));
        #include <opaque_fragment>
        `,
      )
    }
    this.icicle.onBeforeCompile = (s, renderer) => {
      this.smooth.onBeforeCompile(s, renderer)
      shadeIcicle(s, ripples)
    }
    // The glossy skin still catches the window and sky in the cabin's
    // shadow. Both reflections follow the surface as it moves in the hand.
    this.jam.onBeforeCompile = (s) => {
      s.uniforms.daylight = this.daylight
      s.fragmentShader = 'uniform float daylight;\n' + s.fragmentShader
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 eye = normalize(vViewPosition);
        vec3 ray = reflect(-eye, normal);
        float rim = pow(1. - saturate(dot(normal, eye)), 3.);
        float sky = pow(saturate(dot(ray, normalize(vec3(-.5, .7, .5)))), 18.);
        float sheen = pow(saturate(dot(ray, normalize(vec3(.9, .35, -.2)))), 9.);
        outgoingLight += diffuseColor.rgb * (.18 + .38 * saturate(normal.y) + .52 * rim);
        outgoingLight += vec3(1., .73, .78) * (sky + .17 * sheen + .13 * rim);
        #include <opaque_fragment>
        `,
      )
      winterAir(s)
      winterShadows(s, this.sunlight)
    }
    this.finished.onBeforeCompile = (shader, renderer) => {
      // Three keeps one uniform table per material, even when it switches
      // back to a cached program. Keep the High samplers in the Low table
      // or a restored coat can bind its volume textures to the shadow unit.
      shader.uniforms.lamps = this.lamps
      shader.uniforms.firelight = { value: this.firelight }
      shader.uniforms.trail = { value: this.trail }
      shader.uniforms.mapCenter = this.mapCenter
      if (this.low) {
        shader.uniforms.paint = { value: paint }
        return this.smooth.onBeforeCompile(shader, renderer)
      }
      this.painted.onBeforeCompile(shader, renderer)
      finishSurface(shader)
      shader.fragmentShader =
        lampShader +
        trailShader +
        shader.fragmentShader
          .replace(
            '#include <lights_fragment_end>',
            `
    #include <lights_fragment_end>
    vec3 yard = cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
    vec3 toFlame = lanternRay(yard);
    float flameD2 = dot(toFlame,toFlame);
    float flame = lanternPower(flameD2)*lamps;
    if(flame>0.){
      directLight.direction = mat3(viewMatrix)*toFlame*inversesqrt(.002+flameD2);
      directLight.color = vec3(1.,.411,.083)*flame*(13.-4.*daylight);
      directLight.visible = true;
      RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,
                geometryClearcoatNormal,material,reflectedLight);
      reflectedLight.directDiffuse += .026*directLight.color*material.diffuseColor;
    }
            `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
    if(abs(yard.x)<19.2 && abs(yard.z+6.)<7.2 && yard.y<9.3) {
      vec4 lamp=lampAt(yard);
      float fade=1.-smoothstep(.83,1.,max(abs(yard.x)/19.2,abs(yard.z+6.)/7.2));
      fade*=1.-smoothstep(7.8,9.3,yard.y);
      float facing=saturate(dot(lamp.xyz,normal)*.76+.37);
      outgoingLight+=fade*lamp.w*facing*(diffuseColor.rgb+.017)*vec3(1.,.456,.112);
    }
    #include <opaque_fragment>
        `,
          )
    }
    // Bounce snow light onto coats in shadow. The bright embroidery
    // catches more light than the wool, even as the sun goes down.
    this.wool.onBeforeCompile = (shader, renderer) => {
      this.finished.onBeforeCompile(shader, renderer)
      if (this.low) return
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    // Felt scatters light back along the contour. Use rest coordinates
    // for the nap so it stays stitched to the cloth during the wind pass.
    float nap = texture2D(paint,brush.xy*vec2(2.1,3.4)+brush.z*.7).g-.5;
    outgoingLight *= 1.+.39*nap;
    float seam = smoothstep(.38, .77, min(diffuseColor.r, diffuseColor.g));
    float velvet = 1.-abs(dot(normal,dir));
    float bounce = .073 + .11*daylight + .14*seam + .086*velvet*velvet;
    outgoingLight += diffuseColor.rgb * vec3(1.,.924,.863) * bounce;
    outgoingLight += (1.-conductor)*velvet*velvet*(.27+.32*nap)*sqrt(diffuseColor.rgb)*mix(vec3(.42,.61,1.),vec3(1.,.72,.54),daylight);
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
  make(name: string, parent: T.Object3D, x = 0, y = 0, z = 0, size = 1, mat?: T.Material) {
    const geometry = this.geometry(name)
    mat ??= geometry.hasAttribute('_surface') ? this.finished : this.painted
    const o = new T.Mesh(geometry, mat)
    o.position.set(x, y, z)
    o.scale.setScalar(size)
    o.name = name
    o.castShadow = o.receiveShadow = mat !== this.lit
    const faces = this.sunFaces.get(name)
    if (faces && o.castShadow) {
      // The bounding sphere of an entire building extends well beyond
      // its walls. Check its box too before submitting the full shell.
      const world = new T.Box3()
      o.geometry.computeBoundingBox()
      const bounds = o.geometry.boundingBox!
      o.intersectsFrustum = (f) =>
        f.intersectsObject(o) && f.intersectsBox(world.copy(bounds).applyMatrix4(o.matrixWorld))
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', o.geometry.getAttribute('position'))
      // Three includes normal presence in its program key even for depth.
      // Share the original attribute so eaves and other cutaways reuse the
      // same shader as solid scenery when they first enter the sun camera.
      geometry.setAttribute('normal', o.geometry.getAttribute('normal'))
      geometry.setIndex(faces)
      // A child follows the parent's transform and visibility, including
      // the chase camera hiding the cabin. Only the sun can see this layer.
      const caster = new T.Mesh(geometry, mat)
      if (name === 'Yule') {
        geometry.setAttribute('uv', o.geometry.getAttribute('uv'))
        geometry.setAttribute('_tip', o.geometry.getAttribute('_tip'))
        caster.customDepthMaterial = needleDepth(this)
      }
      caster.layers.set(sunLayer)
      caster.intersectsFrustum = (f) =>
        f.intersectsBox(world.copy(bounds).applyMatrix4(caster.matrixWorld))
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
    color: T.ColorRepresentation | null = 0xffffff,
    shadow = true,
    mat: T.Material = this.painted,
    tilt = 0,
  ) {
    // Untinted instances can share a shader with a batch that has no
    // instanceColor attribute. Keep their layout separate from tinted ones.
    const key = name + ':' + mat.id + ':' + shadow + (color === null ? ':plain' : '')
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
    if (color !== null) b.colors.push(new T.Color(color))
    this.batches.set(key, b)
  }
  flush(scene: T.Scene) {
    const paint = forInstances(this.painted)
    for (const [key, b] of this.batches) {
      const name = key.split(':')[0]
      const band = groundFade[name]
      const base = b.mat === this.painted ? paint : b.mat
      const material = band ? groundMaterial(base, band, this) : base
      const mesh = new T.InstancedMesh(this.geometry(name), material, b.matrices.length)
      if (name === 'Reeds') {
        mesh.material = reedMaterial(this.painted, this.reeds, this.breeze)
        mesh.customDepthMaterial = reedMaterial(this.painted, this.reeds, this.breeze, true)
      }
      if (band && b.shadow) mesh.customDepthMaterial = groundMaterial(b.mat, band, this, true)
      b.matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        if (b.colors.length) mesh.setColorAt(i, b.colors[i])
      })
      // Preserve sun-facing geometry before the eye list is compacted.
      // Reeds still bend around moving elves and need their live depth pass.
      const cached = this.sunlight && b.shadow && name !== 'Reeds'
      if (cached) {
        const shape = this.meshes.get(name + 'Shadow') ?? mesh.geometry
        for (const matrix of b.matrices) this.sunlight!.add(shape, matrix)
      }
      mesh.castShadow = b.shadow && !cached
      mesh.receiveShadow = b.shadow || b.mat === this.painted
      mesh.name = key
      scene.add(mesh)
      // A chest-high boulder can be off camera and still cast a visible
      // shadow. Compact the eye and sun lists independently, sharing geometry.
      const radius = detailRange[name] ?? Infinity
      if (!band && radius === Infinity && b.matrices.length === 1) continue
      const caster =
        mesh.castShadow && b.matrices.length > 1
          ? new T.InstancedMesh(
              this.meshes.get(name + 'Shadow') ?? mesh.geometry,
              mesh.material,
              b.matrices.length,
            )
          : null
      if (caster) {
        mesh.castShadow = false
        caster.castShadow = true
        caster.count = 1
        caster.setMatrixAt(0, b.matrices[0])
        caster.layers.set(sunLayer)
        caster.name = key + ':sun'
        caster.customDepthMaterial = mesh.customDepthMaterial
        caster.frustumCulled = false
        caster.instanceMatrix.setUsage(T.DynamicDrawUsage)
        scene.add(caster)
      }
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.instanceColor?.setUsage(T.DynamicDrawUsage)
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      const bounds = b.matrices.map((m) =>
        mesh.geometry.boundingSphere!.clone().applyMatrix4(m),
      )
      if (name === 'Reeds') for (const sphere of bounds) sphere.radius += 0.85
      // The ground shader staggers the fade by position. Avoid drawing
      // fully faded outcrops in the eye or the shadow pass.
      const cutoff =
        band &&
        b.matrices.map(({ elements }) => groundRangeSquared(band, elements[12], elements[14]))
      const visible = fixedInstances(mesh)
      const shadows = caster && fixedInstances(caster)
      this.scenery.push((view) => {
        const eye = view.eye
        // Leave room for the stagger and camera travel after the 9–12 m
        // fade on Low. Obstacles, resources and route markers stay put.
        const reach = (this.low && band ? 14 : radius) ** 2
        const ranges = !this.low && cutoff
        for (let i = 0; i < b.matrices.length; i++) {
          const matrix = b.matrices[i]
          const u = matrix.elements[12] - eye.x,
            v = matrix.elements[14] - eye.z
          if (u * u + v * v > (ranges ? ranges[i] : reach)) continue
          if (shadows && !this.low && view.casts(bounds[i])) shadows.add(matrix)
          if (!mesh.castShadow && !view.sees(bounds[i])) continue
          visible.add(matrix, b.colors[i])
        }
        visible.finish()
        shadows?.finish()
      })
    }
    this.batches.clear()
  }
  thinScenery(camera: T.Camera, turn: number) {
    this.view.refresh(camera, this.sun, turn)
    for (const cull of this.scenery) cull(this.view)
    return this.view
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
