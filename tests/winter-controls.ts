import { Session as GameSession } from '../src/coop/session.ts'
import { keyName, layout } from '../src/client/keys.ts'

const views = {
  storm: ['Storm', 'Snow builds to a blizzard over 35 seconds.'],
  drifts: ['Drifts', 'Walk straight into the drifts in ordinary boots.'],
  snowshoes: ['Snowshoes', 'Cross the same drifts in snowshoes.'],
  sled: ['Sled', 'Push the sled down the same trail.'],
  forest: ['Forest', 'Look up into the branches as the gusts pass.'],
  fen: ['Fen', 'Walk through the reeds at Wisp Fen.'],
  wolf: ['Wolf', 'Open with a block, then parry as the wolf lunges.'],
}
export type Preset = keyof typeof views
const names = Object.keys(views) as Preset[]
const view = (name: string): Preset => (Object.hasOwn(views, name) ? (name as Preset) : 'storm')

// Install before main registers the production room-switch reload handler.
let navigate: (() => void) | undefined
addEventListener('hashchange', (e) => {
  if (!navigate) return
  e.stopImmediatePropagation()
  navigate()
})

function controls(session: GameSession) {
  const nav = document.querySelector<HTMLElement>('#winter nav')!
  const links = names.map((name) => {
    const link = document.createElement('a')
    link.href = '#' + name
    link.textContent = views[name][0]
    nav.append(link)
    return link
  })
  const hint = document.querySelector<HTMLElement>('#winter strong')!
  const bindings = document.querySelector<HTMLElement>('#winter small')!
  const replay = () => session.send('winter', session.roomId)
  const hide = () => document.body.classList.toggle('scenic')

  function show(name: Preset) {
    session.roomId = name
    links.forEach((link, i) => {
      if (names[i] === name) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    })
    hint.textContent = views[name][1]
    const look = document.pointerLockElement ? 'Mouse' : 'Drag'
    const keys =
      name === 'wolf'
        ? [
            ['WASD', 'Move'],
            ['Shift', 'Roll'],
            [layout === 'Controller' ? 'RMB' : 'Right click', 'Block'],
            ['Click', 'Strike'],
          ]
        : name === 'sled'
          ? [
              ['W', 'Push'],
              [look, 'Steer'],
              ['S', 'Brake'],
              ['G', 'Release'],
            ]
          : [
              ['WASD', 'Move'],
              ['Space', 'Jump'],
              [look, 'Look'],
            ]
    if (layout !== 'Controller') {
      if (document.pointerLockElement) keys.push(['Esc', 'Free mouse'])
      keys.push(['[ ]', 'Scenes'])
    }
    bindings.replaceChildren()
    for (const [code, label] of keys) {
      const key = document.createElement('kbd')
      key.textContent =
        layout === 'Controller' && (code === 'Drag' || code === 'Mouse')
          ? 'Right stick'
          : keyName(code)
      const action = document.createElement('span')
      action.append(key, label)
      bindings.append(action)
    }
  }

  function cycle(dir: number) {
    const focus = document.activeElement
    if (focus instanceof HTMLElement && nav.contains(focus)) focus.blur()
    const index = names.indexOf(view(session.roomId))
    location.hash = names[(index + dir + names.length) % names.length]
  }
  show(view(session.roomId))
  document.addEventListener('pointerlockchange', () => show(view(session.roomId)))
  document.querySelector<HTMLButtonElement>('#winter-reset')!.onclick = replay
  document.querySelector<HTMLButtonElement>('#winter-hide')!.onclick = hide
  navigate = () => {
    const name = view(location.hash.slice(1))
    if (location.hash !== '#' + name) history.replaceState(history.state, '', '#' + name)
    show(name)
    replay()
  }
  addEventListener(
    'keydown',
    (e) => {
      if (!['KeyR', 'KeyU', 'BracketLeft', 'BracketRight'].includes(e.code)) return
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open], #modal:not([hidden])')
      )
        return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (e.repeat) return
      if (e.code === 'KeyR') replay()
      else if (e.code === 'KeyU') hide()
      else cycle(e.code === 'BracketLeft' ? -1 : 1)
    },
    true,
  )
}

// This build-only alias keeps direct links, Back and Forward on the same session.
export class Session extends GameSession {
  override async open(room: string, id: string) {
    const session = await super.open(view(room), id)
    controls(session)
    return session
  }
}
