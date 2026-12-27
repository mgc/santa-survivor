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
  return new WebGLRenderer({ canvas, context, ...options })
}
