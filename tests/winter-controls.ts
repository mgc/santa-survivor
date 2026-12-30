import { Session as GameSession } from '../src/coop/session.ts'
import { keyName, layout } from '../src/client/keys.ts'
import { snowCover, snowDepth } from '../src/game/snowpack.ts'
import type { World } from '../src/game/world.ts'

import { downhill, forecast, names, startView, views, type Preset } from './winter-settings.ts'

const options = [
  ['boots', 'Boots', 'B'],
  ['shoes', 'Snowshoes', 'Shift+1'],
  ['sled', 'Sled', 'Shift+2'],
  ['horse', 'Horse', 'Shift+3'],
  ['skis', 'Skis', 'Shift+4'],
] as const

// Install before main registers the production room-switch reload handler.
let navigate: (() => void) | undefined
addEventListener('hashchange', (e) => {
  if (!navigate) return
  e.stopImmediatePropagation()
  navigate()
})

function controls(session: GameSession, initial: string) {
  let { scene, calendar, gear } = startView(initial)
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
  const days = document.getElementById('winter-days')!
  const kit = document.getElementById('winter-gear')!
  const depth = document.getElementById('winter-depth')!
  const weather = document.getElementById('winter-weather')!
  let riding = false,
    pushing = false
  const buttons = Array.from({ length: 12 }, (_, i) => {
    const day = i + 1
    const button = document.createElement('button')
    button.textContent = String(day)
    button.setAttribute('aria-label', 'Day ' + day)
    if (day <= 9) button.setAttribute('aria-keyshortcuts', String(day))
    button.onclick = () => {
      calendar.day = day
      session.send('morning', calendar)
    }
    days.append(button)
    return button
  })
  const storms = [2, 3].map((day) => {
    const button = document.createElement('button')
    button.textContent = 'Day ' + day + ' storm'
    button.title = 'Toggle a blizzard on Day ' + day
    button.onclick = () => {
      calendar.storms = calendar.storms.includes(day)
        ? calendar.storms.filter((d) => d !== day)
        : [...calendar.storms, day].sort()
      session.send('morning', calendar)
    }
    weather.append(button)
    return button
  })
  const toggles = options.map(([key, name, shortcut]) => {
    const button = document.createElement('button')
    button.textContent = name
    button.title =
      (key === 'boots' ? 'Remove all gear' : 'Toggle ' + name.toLowerCase()) + ' · ' + shortcut
    button.setAttribute('aria-keyshortcuts', shortcut)
    button.onclick = () => {
      if (key === 'boots') gear = { shoes: false, skis: false, sled: false, horse: false }
      else {
        gear[key] = !gear[key]
        if (key === 'skis') gear.shoes = false
        if (key === 'shoes') gear.skis = false
      }
      session.send('gear', gear)
    }
    kit.append(button)
    return button
  })

  function show(name: Preset) {
    session.roomId = scene = name
    links.forEach((link, i) => {
      if (names[i] === name) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    })
    hint.textContent = views[name][1]
    document.body.classList.toggle('workbench', name === 'workbench')
    document.body.classList.toggle('downhill', downhill(name))
    document.getElementById('winter-run')!.hidden = !downhill(name)
    const meter = document.getElementById('winter-speed')!
    days.hidden = name !== 'timber' && name !== 'drifts'
    kit.hidden = weather.hidden = depth.hidden = days.hidden
    if (!days.hidden) {
      buttons.forEach((button, i) => {
        const day = i + 1
        button.title = 'Day ' + day + ' · ' + forecast({ ...calendar, day }).label
        button.setAttribute('aria-pressed', String(day === calendar.day))
      })
      storms.forEach((button, i) =>
        button.setAttribute('aria-pressed', String(calendar.storms.includes(i + 2))),
      )
      hint.textContent = buttons[calendar.day - 1].title
      options.forEach(([key], i) => {
        const active =
          key === 'boots' ? !gear.shoes && !gear.skis && !gear.sled && !gear.horse : gear[key]
        toggles[i].setAttribute('aria-pressed', String(active))
      })
    }
    meter.hidden = days.hidden && name !== 'trail' && !downhill(name)
    const look = document.pointerLockElement ? 'Mouse' : 'Drag'
    const keys =
      name === 'workbench'
        ? [
            ['E', 'Workbench or pickup'],
            ['Tab', 'Workbench'],
          ]
        : downhill(name)
          ? [
              ['W', name === 'horse' ? 'Gallop' : 'Push'],
              [look, 'Steer'],
              ['S', 'Brake'],
              ['A/D', 'Trim'],
              ...(name === 'skis'
                ? [
                    ['Space', 'Jump'],
                    ['E', 'Pick up / hold to revive'],
                  ]
                : [['E', 'Hold to revive']]),
            ]
          : !days.hidden && riding
            ? [
                ['WASD', 'Ride'],
                ['Space', 'Spur'],
                ['E', 'Dismount'],
              ]
            : name === 'wolf'
              ? [
                  ['WASD', 'Move'],
                  ['Shift', 'Roll'],
                  [layout === 'Controller' ? 'RMB' : 'Right click', 'Block'],
                  ['Click', 'Strike'],
                ]
              : !days.hidden && pushing
                ? [
                    ['W', 'Push'],
                    [look, 'Steer'],
                    ['S', 'Brake'],
                    ['G', 'Release'],
                  ]
                : name === 'trail'
                  ? [
                      ['W', 'Follow'],
                      ['A', 'Fresh snow'],
                      ['D', 'Back to track'],
                      [look, 'Look'],
                    ]
                  : [
                      ['WASD', 'Move'],
                      ['Space', 'Jump'],
                      [look, 'Look'],
                    ]
    if (layout !== 'Controller') {
      if (document.pointerLockElement) keys.push(['Esc', 'Free mouse'])
      if (days.hidden) keys.push(['[ ]', 'Scenes'])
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
    const index = names.indexOf(scene)
    location.hash = names[(index + dir + names.length) % names.length]
  }
  show(scene)
  document.addEventListener('pointerlockchange', () => {
    // A fresh shift normally captures the mouse. Keep the day and scene
    // controls clickable when the shift started from the preview toolbar.
    if (document.pointerLockElement && document.activeElement?.closest('#winter'))
      document.exitPointerLock()
    show(scene)
  })
  document.querySelector<HTMLButtonElement>('#winter-reset')!.onclick = replay
  document.querySelector<HTMLButtonElement>('#winter-hide')!.onclick = hide
  navigate = () => {
    const hash = location.hash.slice(1)
    const name = startView(hash).scene
    if (name !== hash) return location.reload()
    show(name)
    replay()
  }
  addEventListener(
    'keydown',
    (e) => {
      const digit = Number(e.code.replace(/^Digit/, ''))
      const pick =
        !days.hidden &&
        (e.code === 'KeyB' ? toggles[0] : e.shiftKey ? toggles[digit] : buttons[digit - 1])
      if (!pick && !['KeyR', 'KeyU', 'BracketLeft', 'BracketRight'].includes(e.code)) return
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
      if (pick) {
        if (days.contains(document.activeElement) || kit.contains(document.activeElement))
          pick.focus()
        pick.click()
      } else if (e.code === 'KeyR') replay()
      else if (e.code === 'KeyU') hide()
      else cycle(e.code === 'BracketLeft' ? -1 : 1)
    },
    true,
  )
  // Follow the actual seat, including a manual release or a gallop crash.
  let previous = -1
  let peak = 0
  const run = document.getElementById('winter-run')!
  return (s: World) => {
    const p = s.players[session.sessionId]
    if (p && downhill(scene) && s.players.blue) {
      if (s.round !== previous) peak = 0
      previous = s.round
      peak = Math.max(peak, Math.hypot(p.vx, p.vz))
      const blue = s.players.blue.hp
      const line =
        'Peak ' +
        peak.toFixed(1) +
        ' m/s · You ' +
        p.hp +
        ' HP · ' +
        (blue ? 'Blue ' + blue + ' HP' : 'Blue needs a revive')
      if (run.textContent !== line) run.textContent = line
    }
    if (days.hidden || !p) return
    if (
      previous === s.round &&
      riding === !!p.horse &&
      pushing === p.pushing &&
      gear.shoes === (p.footwear?.kind === 'shoes') &&
      gear.skis === (p.footwear?.kind === 'skis')
    )
      return
    previous = s.round
    riding = !!p.horse
    pushing = p.pushing
    gear = {
      shoes: p.footwear?.kind === 'shoes',
      skis: p.footwear?.kind === 'skis',
      sled: !!s.sleds.length,
      horse: !!s.horse,
    }
    show(scene)
  }
}

// This build-only alias keeps direct links, Back and Forward on the same session.
export class Session extends GameSession {
  private syncControls?: (s: World) => void
  // Read the speed from the simulation, even while the camera is catching up.
  override on: GameSession['on'] = (key, handler) => {
    if (key !== 'snap') return super.on(key, handler)
    const meter = document.getElementById('winter-speed')!
    const depth = document.getElementById('winter-depth')!
    const hint = document.querySelector<HTMLElement>('#winter strong')!
    const snapshot = handler as (s: World) => void
    super.on('snap', (s) => {
      snapshot(s)
      this.syncControls?.(s)
      const p = s.players[this.sessionId]
      if (!p || meter.hidden) return
      if (this.roomId === 'drifts' || this.roomId === 'timber') {
        const fresh = snowDepth(p.x, p.z, snowCover(s)).toFixed(2) + ' m deep'
        if (depth.textContent !== fresh) depth.textContent = fresh
      }
      const guide = s.players['trail-guide']
      if (guide && this.roomId === 'trail') {
        const tip =
          Math.hypot(guide.vx, guide.vz) < 0.05
            ? 'Follow the track for speed. Step left to try fresh snow.'
            : views.trail[1]
        if (hint.textContent !== tip) hint.textContent = tip
      }
      const v = s.sleds.find((v) => v.id === p.sled) ?? p
      const text = Math.hypot(v.vx, v.vz).toFixed(2) + ' m/s'
      if (meter.textContent !== text) meter.textContent = text
    })
  }

  override async open(room: string, id: string) {
    const session = await super.open(room, id)
    this.syncControls = controls(session, room)
    return session
  }
}
