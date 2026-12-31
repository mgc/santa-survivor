import * as T from 'three'
import { horseDepth } from './horse-hair.ts'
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

// Three's compile walks every object, including sun-only copies. Those
// only need the depth pass. Keep hidden actors on the camera's layers so
// bringing them on screen later won't require another program. Passing
// the real scene as the target supplies its lights and fog exactly once.
export function compileView(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  visibleOnly = false,
) {
  const view = new T.Group()
  view.traverse = (visit) => {
    const include = (object: T.Object3D) => {
      if (camera.layers.test(object.layers)) visit(object)
    }
    if (visibleOnly) scene.traverseVisible(include)
    else scene.traverse(include)
  }
  renderer.compile(view, camera, scene)
}

// Resolve Three's lazy uniform/attribute locations in one batch. Asking
// for them during the first draw repeatedly blocks behind GPU commands.
export function resolvePrograms(renderer: T.WebGLRenderer) {
  if (renderer.getContext().isContextLost()) return
  for (const program of renderer.info.programs ?? []) program.getUniforms()
}

// Shader keys depend on the output color space. Request the program
// with its real target bound. The caller can fence an entire batch.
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
    renderer.compile(objects, camera, lights)
    return objects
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
      // compile walks color materials. Animated casters can be
      // outside the initial shadow camera. Request one example
      // of each deformation, matching Three's depth state.
      const key = caster.customProgramCacheKey()
      if (!prepared.has(key) && key === reedDepthKey) {
        prepared.add(key)
        caster.side = T.DoubleSide
        samples.add(new T.InstancedMesh(o.geometry, caster, 1))
      }
      const solid = key === mantleDepth || key === horseDepth
      if (
        !prepared.has(key) &&
        !(o instanceof T.InstancedMesh) &&
        (solid || [treeShadowProgram, windShadowProgram, needleShadowProgram].includes(key))
      ) {
        prepared.add(key)
        caster.side = T.DoubleSide
        caster.alphaTest = solid ? 0 : 0.5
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
      // The gate and garlands use ordinary meshes. Hanging cones use an
      // untinted instanced batch. The initial sun camera can miss either.
      if (layout <= 1 && mat.alphaToCoverage && mat.side === T.DoubleSide) {
        variant.side = T.DoubleSide
        variant.alphaTest = 0.5
        samples.add(
          layout === 1
            ? new T.InstancedMesh(o.geometry, variant, 1)
            : new T.Mesh(o.geometry, variant),
        )
      }
      depth.set(key, variant)
    }
    o.customDepthMaterial = variant
  })
  return samples
}
