// Let the browser paint the loading screen before replacing the landscape.
// A hidden or throttled tab must still accept the room's next map.
export function paintLoading() {
  return new Promise<void>((resolve) => {
    if (document.hidden) return resolve()
    const frame = requestAnimationFrame(() => {
      clearTimeout(limit)
      setTimeout(resolve, 0)
    })
    const limit = setTimeout(() => {
      cancelAnimationFrame(frame)
      resolve()
    }, 50)
  })
}
