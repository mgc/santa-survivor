import { startAnalytics } from './client/analytics.ts'

// The inline mobile path has already replaced the game markup on touch devices.
if (document.getElementById('yard')) {
  startAnalytics()
  await import('./main.ts')
  // Register the install prompt listener before Chrome sees the manifest.
  document.head.append(document.querySelector<HTMLTemplateElement>('#game-links')!.content)
  document.body.hidden = false
}
