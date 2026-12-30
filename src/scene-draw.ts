import * as T from 'three'
import { mantleDepth } from './mantle.ts'
import { reedDepthKey } from './reeds.ts'
import { needleShadowProgram, treeShadowProgram, windShadowProgram } from './scenery-lod.ts'

// Above QHD the extra shadow detail becomes visible and the swap
// chain has more pixels to move. Allocate the sun map once per scene.
const largeBuffer = 5_000_000
export function shadowSize(canvas: Pick<HTMLCanvasElement, 'width' | 'height'>, limit: number) {
  return Math.min(canvas.width * canvas.height >= largeBuffer ? 3840 : 3072, limit)
}

// Keep the shader hooks when separating an instanced material from the
// same paint on individual meshes. The uniforms still share live values.
export function forInstances<M extends T.Material>(base: M) {
  const result = base.clone()
  result.onBeforeCompile = base.onBeforeCompile
  result.customProgramCacheKey = () => base.customProgramCacheKey()
  return result
}

// Shader keys depend on the output color space. Request the program
// with its real target bound and restore the canvas before yielding.
export function compilePass(
  renderer: T.WebGLRenderer,
  target: T.WebGLRenderTarget | null,
  objects: T.Object3D,
  camera: T.Camera,
  lights?: T.Scene,
) {
  const saved = renderer.getRenderTarget()
  // Three renders a shadow with the scene lighting but passes null
  // for the fog. Even unused fog changes the program cache key.
  const fog = lights?.fog ?? null
  try {
    if (lights) lights.fog = null
    renderer.setRenderTarget(target)
    // SwiftShader can submit programs but cannot poll their link status
    // in parallel. Avoid asking Three for an unsupported extension.
    if (!renderer.extensions.has('KHR_parallel_shader_compile')) {
      renderer.compile(objects, camera, lights)
      return Promise.resolve(objects)
    }
    return renderer.compileAsync(objects, camera, lights)
  } finally {
    if (lights) lights.fog = fog
    renderer.setRenderTarget(saved)
  }
}

// Some drivers defer pipeline setup until the first actual draw. Render
// a single pixel before the regular frame overwrites the same output.
export function drawPixel(
  renderer: T.WebGLRenderer,
  world: T.Scene,
  camera: T.Camera,
  target: T.WebGLRenderTarget | null = null,
) {
  const saved = renderer.getRenderTarget()
  const previous = renderer.getScissor(new T.Vector4())
  const scissor = renderer.getScissorTest()
  try {
    renderer.setRenderTarget(target)
    renderer.setScissor(0, 0, 1, 1)
    renderer.setScissorTest(true)
    renderer.render(world, camera)
  } finally {
    renderer.setRenderTarget(saved)
    renderer.setScissor(previous)
    renderer.setScissorTest(scissor)
  }
}

export function prepareDraws(scene: T.Scene, pose: () => void) {
  // The valley root stays at the origin. Walk only active subtrees before
  // either render list is built. Pooled actors are updated on the frame
  // they reappear, including the child meshes seen only by the sun.
  scene.matrixWorldAutoUpdate = false
  scene.onBeforeRender = () => {
    for (const child of scene.children) if (child.visible) child.updateMatrixWorld()
    pose()
  }

  // A full command buffer can stall the next draw while the compositor
  // swaps buffers. Request prompt dispatch on a new framebuffer and at
  // high pixel counts. Small buffers can amortize this hint across several
  // frames. flush() submits pending work without waiting for completion.
  let area = 0,
    draws = 0
  scene.onAfterRender = (renderer) => {
    const canvas = renderer.domElement
    const pixels = canvas.width * canvas.height
    if (pixels !== area) {
      area = pixels
      draws = 0
    }
    draws++
    if (draws <= 120 || pixels >= largeBuffer || draws % 4 === 0) renderer.getContext().flush()
  }

  // Every world shadow is sampled from depth. Three caches the last set
  // of program parameters on each material. Mixing single meshes, batches
  // and coverage masks on the same depth material invalidates that cache.
  const samples = new T.Group()
  const prepared = new Set<string>()
  const depth = new Map<number, T.MeshDepthMaterial>()
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    if (o.customDepthMaterial) {
      const caster = o.customDepthMaterial
      caster.colorWrite = false
      // compileAsync walks color materials. The boss and the trees may
      // both be outside the initial shadow camera. Request one example
      // of each deformation, matching Three's depth state.
      const key = caster.customProgramCacheKey()
      if (!prepared.has(key) && key === reedDepthKey) {
        prepared.add(key)
        caster.side = T.DoubleSide
        samples.add(new T.InstancedMesh(o.geometry, caster, 1))
      }
      if (
        !prepared.has(key) &&
        !(o instanceof T.InstancedMesh) &&
        [treeShadowProgram, windShadowProgram, needleShadowProgram, mantleDepth].includes(key)
      ) {
        prepared.add(key)
        caster.side = T.DoubleSide
        caster.alphaTest = key === mantleDepth ? 0 : 0.5
        samples.add(new T.Mesh(o.geometry, caster))
      }
      return
    }
    const mat = o.material
    if (Array.isArray(mat) || mat.map || mat.alphaMap || mat.alphaTest) return
    const layout = o instanceof T.InstancedMesh ? (o.instanceColor ? 2 : 1) : 0
    const key = layout + (mat.alphaToCoverage ? 3 : 0) + mat.side * 6
    let variant = depth.get(key)
    if (!variant) {
      variant = new T.MeshDepthMaterial({ colorWrite: false })
      // The delivery tree now has its own masked depth program. The
      // gate and garlands still need the plain coverage variant even
      // if the first loading pose misses them.
      if (layout === 0 && mat.alphaToCoverage && mat.side === T.DoubleSide) {
        variant.side = T.DoubleSide
        variant.alphaTest = 0.5
        samples.add(new T.Mesh(o.geometry, variant))
      }
      depth.set(key, variant)
    }
    o.customDepthMaterial = variant
  })
  return samples
}
