// Device IDs are scoped to this origin. Never sync them to the room.
const key = 'santa-survivor:microphone'
let sessionChoice: string | undefined

function savedMic() {
  try {
    return localStorage.getItem(key) ?? sessionChoice
  } catch {
    return sessionChoice
  }
}

export function rememberMic(id: string) {
  sessionChoice = id
  try {
    localStorage.setItem(key, id)
  } catch {
    // Still remember this choice for the life of the tab.
  }
}

type Input = Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label' | 'groupId'>

// Browsers don't mark virtual inputs. Match known drivers conservatively,
// including their "Default - ..." and "Communications - ..." aliases.
const virtual =
  /\b(?:steam streaming mic(?:rophone)?|vb[- ]?audio|virtual audio cable|voice[ -]?meeter|obs (?:virtual|audio|microphone)|blackhole \d+ch)\b/i

export function preferredMic(devices: Input[], saved?: string) {
  const inputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId)
  const manual = inputs.find((d) => d.deviceId === saved)
  if (manual) return manual
  // The standard puts the system default first. Some browsers also expose
  // a named default alias alongside the actual device.
  const first = inputs.find((d) => d.deviceId === 'default') ?? inputs[0]
  if (!first) return
  const knownVirtual = inputs.filter((d) => virtual.test(d.label))
  const physical = (d: Input) =>
    !knownVirtual.some((v) => v === d || (v.groupId && v.groupId === d.groupId))
  if (physical(first)) return first
  return inputs.find((d) => d.label && physical(d)) ?? first
}

async function available() {
  try {
    return await navigator.mediaDevices.enumerateDevices()
  } catch {
    return []
  }
}

export async function openMic(signal: AbortSignal, manual?: string) {
  async function capture(deviceId?: ConstrainDOMString) {
    signal.throwIfAborted()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    })
    const [track] = stream.getAudioTracks()
    if (signal.aborted || !track || track.readyState === 'ended') {
      for (const t of stream.getTracks()) t.stop()
      throw new DOMException('No live microphone')
    }
    track.enabled = false
    return track
  }

  // A deliberate switch must either succeed exactly or keep the old mic.
  if (manual) return capture({ exact: manual })
  const saved = savedMic()
  const devices = await available()
  const first = preferredMic(devices, saved)
  if (first && (first.deviceId === saved || first.label)) {
    try {
      return await capture({ exact: first.deviceId })
    } catch (error) {
      // A device can disappear between enumeration and opening it. Never
      // retry a permission denial, or overwrite a missing headset's preference.
      if (
        !(error instanceof DOMException) ||
        !['NotFoundError', 'OverconstrainedError', 'NotReadableError'].includes(error.name)
      )
        throw error
    }
  }

  // On first use the list may be anonymous until permission is granted.
  // Keep this temporary input disabled and out of the call during selection.
  const initial = await capture(saved ? { ideal: saved } : undefined)
  const stop = () => initial.stop()
  signal.addEventListener('abort', stop, { once: true })
  try {
    const active = initial.getSettings()
    if (saved && active.deviceId === saved) return initial
    const best = preferredMic(await available(), saved)
    if (
      !best ||
      best.deviceId === active.deviceId ||
      (best.groupId && best.groupId === active.groupId) ||
      best.label === initial.label
    )
      return initial
    try {
      const replacement = await capture({ exact: best.deviceId })
      stop()
      return replacement
    } catch {
      // A second device can be unavailable even with capture permission.
      signal.throwIfAborted()
      return initial
    }
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
