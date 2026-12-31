import { WebGLRenderer } from 'three'

// Alpha-to-coverage uses the fragment alpha to pick MSAA samples. The
// covered samples already have the right RGB. Compositing that alpha a
// second time against the page leaves a fringe on needles and distant
// trees. Three requests an alpha channel even with renderer.alpha false,
// so create the opaque drawing buffer here. RGBA offscreen targets are
// independent of these attributes.
export function gameRenderer(canvas: HTMLCanvasElement) {
  const options: WebGLContextAttributes = {
    alpha: false,
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance',
  }
  const context = canvas.getContext('webgl2', options)
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new WebGLRenderer({ canvas, context, ...options })
  // Cache the texture limit while the GPU is idle. A first lookup during
  // shadow setup would synchronously wait for the yard's shader compiles.
  renderer.capabilities.getMaxAnisotropy()
  return renderer
}

// Uploading the first visible frame into a queue full of warm-up draws
// can block input for seconds. Let the DOM lobby keep painting meanwhile.
export async function finishWarmup(renderer: WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!done) return
  gl.flush()
  // A busy driver can leave a fence unsignalled across many frames.
  // Fall back to the ordinary draw, even if animation frames are paused.
  // Cold links and the first draw can each take 3–4s on ANGLE.
  // A premature timeout turns the next WebGL query into a blocking wait.
  const limit = performance.now() + 4500
  while (performance.now() < limit && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED)
    await new Promise((resolve) => setTimeout(resolve, 16))
  gl.deleteSync(done)
}
