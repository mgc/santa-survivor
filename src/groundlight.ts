import * as T from 'three'
import type { Models } from './models.ts'
import { arch, birches, crane, forest, orchard, patches, runes, tree } from './game/yard.ts'

// A single red channel covers the snow and water. Stationary feet, needles,
// plinths and rocks cast tight contact shadows even on the shaded sides of
// slopes. Accumulate the strongest contact rather than blackening overlaps.
export function groundLight() {
  const n = 1536
  const pixels = new Uint8Array(n * n)
  const texture = new T.DataTexture(pixels, n, n, T.RedFormat)
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipMapLinearFilter
  texture.generateMipmaps = true
  function ink(x: number, z: number, w: number, d: number, strength: number, yaw = 0) {
    const k = n / 144
    const cx = k * (x + 72) - 0.5,
      cz = k * (z + 108) - 0.5
    const radius = Math.ceil(k * Math.max(w, d))
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const u1 = Math.max(0, Math.floor(cx) - radius),
      u2 = Math.min(n - 1, Math.ceil(cx) + radius)
    const v1 = Math.max(0, Math.floor(cz) - radius),
      v2 = Math.min(n - 1, Math.ceil(cz) + radius)
    const sx = 1 / (w * k),
      sz = 1 / (d * k)
    for (let v = v1; v <= v2; v++) {
      for (let u = u1; u <= u2; u++) {
        const a = ((u - cx) * c - (v - cz) * s) * sx,
          b = ((u - cx) * s + (v - cz) * c) * sz
        const f = 1 - a * a - b * b
        if (f <= 0) continue
        const i = v * n + u
        pixels[i] = Math.max(pixels[i], Math.round(255 * strength * f * f))
      }
    }
  }
  function paint(m: Models) {
    for (const [name, batch] of m.batches) {
      const size = footprint[name.split(':')[0]]
      if (!size) continue
      for (const matrix of batch.matrices) {
        const v = matrix.elements
        ink(
          v[12],
          v[14],
          size[0] * Math.hypot(v[0], v[2]),
          size[1] * Math.hypot(v[8], v[10]),
          size[2],
          Math.atan2(-v[2], v[0]),
        )
      }
    }
    for (const t of forest) {
      ink(t.x, t.z, 2.61 * t.size, 2.43 * t.size, 0.546)
      ink(t.x, t.z, 1.332 * t.size, 1.271 * t.size, 0.99)
    }
    for (const [x, z] of birches) ink(x, z, 1.197, 1.236, 0.96)
    for (const [x, z, r] of runes) ink(x, z, r * 1.562, r * 1.327, 0.874)
    for (const sign of [-1, 1]) ink(arch.x + 3.46 * sign, arch.z, 2.429, 2.273, 0.887)
    ink(crane.x, crane.z, 3.181, 2.764, 0.881, -0.131)
    ink(orchard.x, orchard.z, 2.364, 2.279, 0.92)
    ink(tree.x, tree.z, 2.835, 2.835, 0.93)
    for (const p of patches) {
      if (p.item === 'wood') ink(p.x, p.z, 1.573, 1.453, 0.958)
      else if (!p.tool && !p.high && p.item !== 'wisp') ink(p.x, p.z, 1.162, 0.972, 0.772)
    }
    texture.needsUpdate = true
  }
  return { texture, paint }
}
const footprint: Record<string, [number, number, number]> = {
  CliffRibs: [1.518, 1.027, 0.921],
  DriftRock: [1.861, 1.656, 0.99],
  Scree: [1.729, 1.587, 0.886],
  GrassFan: [0.472, 0.451, 0.562],
  SnowFern: [0.741, 0.762, 0.801],
  Rowan: [0.488, 0.536, 0.773],
  Snowstone: [1.774, 1.643, 0.956],
  Shale: [2.094, 2.021, 0.916],
  Pebble: [1.793, 1.647, 0.947],
  FrostBank: [1.827, 1.716, 0.917],
  PoolIce: [1.36, 1.06, 0.748],
  Reeds: [1.536, 0.845, 0.895],
  Straw: [0.511, 0.464, 0.884],
  Twigs: [1.062, 0.988, 0.756],
  HollySprig: [0.687, 0.656, 0.821],
  VeinRock: [2.698, 2.742, 0.994],
  Post: [0.422, 0.413, 0.797],
  Hook: [0.351, 0.347, 0.862],
  Basalt: [1.857, 1.913, 0.989],
}

// Project close moving contacts onto the actual snow, including the sunken
// treads and steep crossings. A single R8 pass covers everyone in view.
// The map moves in whole texels so an idle foot stays still as we walk by.
export function movingShadows() {
  const half = 24,
    size = 1536,
    limit = 256
  const atlas = new T.WebGLRenderTarget(size, size, { format: T.RedFormat, depthBuffer: false })
  const center = new T.Vector2()
  const pass = new T.Scene(),
    eye = new T.Camera()
  pass.background = new T.Color(0)
  const quads = new T.InstancedMesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      vertexShader: `varying vec2 q;
    varying float density;
    void main(){
      q=position.xy;
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      gl_Position=vec4(p.xy,0.,1.);
      density=p.z;
    }`,
      fragmentShader: `varying vec2 q;
    varying float density;
    void main(){
      float depth=max(0.,1.-dot(q,q));
      gl_FragColor=vec4(density*depth*depth*depth,0.,0.,1.);
    }`,
    }),
    limit,
  )
  const matrix = new T.Matrix4()
  quads.frustumCulled = false
  quads.instanceMatrix.setUsage(T.DynamicDrawUsage)
  pass.add(quads)
  return {
    center,
    half,
    texture: atlas.texture,
    begin(x: number, z: number) {
      quads.count = 0
      const k = size / (2 * half)
      center.set(Math.round(x * k) / k, Math.round(z * k) / k)
    },
    cast(x: number, z: number, w: number, d: number, density: number, yaw = 0) {
      if (!(density > 0) || quads.count === limit) return
      const dx = x - center.x,
        dz = z - center.y
      const edge =
        1 - T.MathUtils.smoothstep(Math.max(Math.abs(dx), Math.abs(dz)), half - 6, half - 2)
      if (!edge) return
      const c = Math.cos(yaw) / half,
        s = Math.sin(yaw) / half
      matrix.set(
        c * w,
        -s * d,
        0,
        dx / half,
        s * w,
        c * d,
        0,
        dz / half,
        0,
        0,
        1,
        density * edge,
        0,
        0,
        0,
        1,
      )
      quads.setMatrixAt(quads.count++, matrix)
    },
    render(renderer: T.WebGLRenderer) {
      const saved = renderer.getRenderTarget()
      renderer.setRenderTarget(atlas)
      quads.instanceMatrix.needsUpdate = true
      renderer.render(pass, eye)
      renderer.setRenderTarget(saved)
    },
  }
}
