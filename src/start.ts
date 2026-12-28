export {}

// iPadOS can report a desktop Mac user agent, even with a mouse connected.
const mobile =
  /Android|Mobi|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ||
  matchMedia('(pointer: coarse) and (hover: none)').matches

// Keep the game bundle, its preloads and the YouTube frame on separate paths.
if (mobile) {
  await import('./mobile.css')
  document.body.replaceChildren(document.querySelector<HTMLTemplateElement>('#mobile')!.content)
} else {
  await import('./main.ts')
  // Register the install prompt listener before Chrome sees the manifest.
  document.head.append(document.querySelector<HTMLTemplateElement>('#game-links')!.content)
}
document.body.hidden = false
