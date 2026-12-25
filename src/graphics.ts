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

export function graphicsWarning(issue: 'software' | 'unavailable') {
  const blocked = issue === 'unavailable'
  const panel = document.createElement('aside')
  panel.id = 'graphics-warning'
  panel.className = blocked ? 'plaque unavailable' : 'plaque'
  panel.setAttribute('aria-labelledby', 'graphics-title')
  panel.innerHTML = `<header>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3Z"/><path d="M12 9v5m0 3v.1"/></svg>
      <h2 id="graphics-title">${blocked ? 'WebGL 2 unavailable' : 'Software rendering detected'}</h2>
      ${blocked ? '' : '<button class="dismiss" aria-label="Dismiss graphics warning" title="Dismiss">×</button>'}
    </header>
    <p role="status">${blocked ? 'The game needs WebGL 2 to start. Try enabling graphics acceleration.' : 'Your browser is using the CPU for graphics. This can make the game run slowly.'}</p>
    <ol>${accelerationSteps(navigator.userAgent)}</ol>
    ${blocked ? '<button class="retry">Reload game</button>' : ''}`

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
