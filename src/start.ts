import { startAnalytics } from './client/analytics.ts'

// The inline mobile path has already replaced the game markup on touch devices.
if (new URLSearchParams(location.search).has('explore')) {
  await import('./client/explorer.ts')
} else if (document.getElementById('yard')) {
  startAnalytics()
  // Give the paper a chance to reach the first frame without delaying the lobby.
  const paper = new Image()
  paper.alt = ''
  paper.src = import.meta.env.BASE_URL + 'santa-letter.webp'
  paper.decode().then(
    () => document.getElementById('santa-letter')!.append(paper),
    (error) => console.warn('Could not load Santa’s letter', error),
  )
  await import('./main.ts')
  // Register the install prompt listener before Chrome sees the manifest.
  document.head.append(document.querySelector<HTMLTemplateElement>('#game-links')!.content)
  document.body.hidden = false
}
