// Inspect the context the game actually uses, once at startup. Some browsers
// restrict this extension or expose only a generic renderer for privacy.
export function rendererName(gl: {
  readonly RENDERER: number
  getExtension(
    name: 'WEBGL_debug_renderer_info',
  ): { readonly UNMASKED_RENDERER_WEBGL: number } | null
  getParameter(id: number): unknown
}) {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return String(
      gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) || 'Unknown renderer',
    )
  } catch {
    return 'Unknown renderer'
  }
}

// ANGLE, Mesa and Microsoft D3D12 can all be hardware accelerated.
export function isSoftwareRenderer(name: string) {
  return /\b(?:Microsoft Basic Render Driver|Microsoft Basic Display Adapter|WARP|SwiftShader|llvmpipe|softpipe|lavapipe|swrast|OpenSWR|software rasterizer|software renderer|GDI Generic)\b/i.test(
    name,
  )
}

export function highPixelRatio() {
  return Math.min(devicePixelRatio, 1.35)
}

// Pixel budgets expressed as 16:9 widths. Start at 480 × 270 regardless
// of desktop size and DPR. The DOM controls and HUD stay at full resolution.
const widths = [256, 320, 384, 480, 576, 720, 864]
export class GraphicsRate {
  private level = 3
  private start = -1
  private frames = 0
  private slow = 0
  private fast = 0

  lowPixelRatio(width: number, height: number) {
    return Math.min(1, (widths[this.level] * 0.75) / Math.sqrt(width * height))
  }

  reset() {
    this.start = -1
    this.frames = this.slow = this.fast = 0
  }

  // Count actual animation intervals after the reveal. A single long
  // frame can spoil one window but can't trigger a quality change alone.
  frame(time: number, low: boolean) {
    if (this.start < 0) this.start = time + 1000
    if (time <= this.start) return
    const elapsed = time - this.start
    this.frames++
    if (elapsed < 1000) return
    const fps = (1000 * this.frames) / elapsed
    this.frames = 0
    this.start = time
    this.slow = fps < (low ? 25 : 20) ? this.slow + 1 : 0
    if (!low) return this.slow >= 2 ? 'low' : undefined

    // On Low only, react quickly to sustained load. Require substantially
    // more headroom for longer before raising the resolution again.
    this.fast = fps > 48 ? this.fast + 1 : 0
    if (this.slow >= 2 && this.level > 0) this.level--
    else if (this.fast >= 6 && this.level < widths.length - 1) this.level++
    else return
    this.reset()
    return 'resize'
  }
}

export type GraphicsControl = {
  low: boolean
  choose: (low: boolean) => void
}

export function graphicsButtons(low: boolean) {
  return `<div class="graphics-options" role="group" aria-label="Graphics quality">
    Graphics
    <button type="button" data-graphics="high" aria-pressed="${!low}">High</button>
    <button type="button" data-graphics="low" aria-pressed="${low}">Low</button>
  </div>`
}

function accelerationSteps(ua: string) {
  const edge = /Edg\//.test(ua)
  if (edge || (/Chrom(e|ium)\//.test(ua) && !/OPR\//.test(ua))) {
    const address = edge ? 'edge://settings/system' : 'chrome://settings/system'
    return `<li>Open this address in a new tab.
      <div class="settings-address">
        <input aria-label="Settings address" readonly value="${address}">
        <button title="Copy settings address" aria-live="polite">Copy</button>
      </div></li>
      <li>Turn on <strong>Use graphics acceleration when available</strong>, then relaunch ${edge ? 'Edge' : 'Chrome'}.</li>`
  }
  if (/Firefox\//.test(ua)) {
    return `<li>In <strong>Settings → General → Performance</strong>, uncheck <strong>Use recommended performance settings</strong>.</li>
      <li>Turn on <strong>Use hardware acceleration when available</strong>, then restart Firefox.</li>`
  }
  return `<li>Open your browser’s settings and search for <strong>hardware acceleration</strong>.</li>
    <li>Turn it on if available, then restart your browser.</li>`
}

export function graphicsWarning(
  issue: 'software' | 'slow' | 'unavailable',
  graphics?: GraphicsControl,
) {
  const blocked = issue === 'unavailable'
  const title = blocked
    ? 'WebGL 2 unavailable'
    : issue === 'slow'
      ? 'Low frame rate detected'
      : 'Software rendering detected'
  const reason = blocked
    ? 'The game needs WebGL 2 to start. Try enabling graphics acceleration.'
    : issue === 'slow'
      ? 'The game ran below 20 FPS on the welcome screen.'
      : 'Your browser is using the CPU for graphics.'
  const panel = document.createElement('aside')
  panel.id = 'graphics-warning'
  panel.className = blocked ? 'plaque unavailable' : 'plaque'
  panel.setAttribute('aria-labelledby', 'graphics-title')
  panel.innerHTML = `<header>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3Z"/><path d="M12 9v5m0 3v.1"/></svg>
      <h2 id="graphics-title">${title}</h2>
      ${blocked ? '' : '<button class="dismiss" aria-label="Dismiss graphics warning" title="Dismiss">×</button>'}
    </header>
    <p role="status">${reason}${blocked ? '' : ' Low mode reduces effects to keep the game running smoothly.'}</p>
    ${graphics ? graphicsButtons(graphics.low) : ''}
    <ol>${accelerationSteps(navigator.userAgent)}</ol>
    ${blocked ? '<button class="retry">Reload game</button>' : ''}`

  if (graphics) {
    for (const option of panel.querySelectorAll<HTMLButtonElement>('[data-graphics]'))
      option.onclick = () => graphics.choose(option.dataset.graphics === 'low')
  }
  const button = panel.querySelector<HTMLButtonElement>('.retry, .dismiss')!
  button.onclick = () => (blocked ? location.reload() : panel.remove())

  const address = panel.querySelector('input')
  const copy = panel.querySelector<HTMLButtonElement>('.settings-address button')
  if (address && copy) {
    address.onclick = () => address.select()
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(address.value)
        copy.textContent = 'Copied'
      } catch {
        address.focus()
        address.select()
        copy.textContent = /Mac/.test(navigator.userAgent) ? '⌘C' : 'Ctrl+C'
      }
    }
  }
  return panel
}
