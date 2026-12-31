import {
  campaignDays,
  canRequireExtraWood,
  consoleDay,
  december,
  robotDay,
  shiftDuration,
} from '../game/campaign.ts'
import type { GraphicsControl } from '../graphics.ts'
import type { ChaseCamera } from '../camera.ts'
import { indoors } from '../game/interior.ts'
import { reservationSeconds } from '../coop/reopen.ts'
import { keyHint, keyName, layout } from './keys.ts'
import { Vector3, type Camera } from 'three'
import { elevation, openFlank } from '../game/terrain.ts'
import { tune } from '../game/rules.ts'
import { musicMuted, muted, needsAudioGesture, toggleMusic, toggleSound } from '../audio.ts'
import { designs, type Design } from '../game/designs.ts'
import { rulesFor } from '../game/tuning.ts'
import { difficulties, gatePackSize } from '../game/difficulty.ts'
import { randomMapSeed } from '../game/map-seed.ts'
import { dist } from '../game/geometry.ts'
import { stationAt, target } from '../game/interaction.ts'
import {
  hasBow,
  qualityBonus,
  gearNames,
  isBenchMaterial,
  isWearable,
  isToy,
  itemName,
  papers,
  products,
} from '../game/items.ts'
import { bench } from '../game/yard.ts'
import { starLit } from '../game/orders.ts'
import { presentCapacity } from '../game/cannon-body.ts'
import { openingSize } from '../game/planner.ts'
import type { Elf } from '../game/player.ts'
import { canMakeSnowAngel } from '../game/snow-angel.ts'
import { canRestart, crownFor, ended, live, online, wornHat, type World } from '../game/world.ts'
import { dayView } from './day.ts'
import {
  branches,
  destination,
  guidance,
  learning,
  places,
  type Destination,
  type Guide,
} from './guide.ts'
import { icon, installIcons } from './icons.ts'
import { menus } from './menus.ts'
import type { LobbyPreview } from './lobby.ts'
import { paperPreference } from './paper.ts'
import { el, wearBonus, html, huntingTip, swatch, txt, type Send } from './signs.ts'
import { snowflake } from './snowflake.ts'
import { results } from './results.ts'
import type { Profile } from '../game/profile.ts'
import { tally } from './tally.ts'
export { el } from './signs.ts'

const mornings = [
  'Make as many presents as you can!',
  'Missed gifts stay on Santa’s list.',
  'Watch each other’s backs at dusk.',
  'Save wisps at dusk for electronic toys.',
  'Make extra gifts for more upgrade points.',
  'Lift a friend to reach the pinecones.',
  'Bring home a sled full of supplies.',
  'Stock up on wisps for the next order.',
  'Try the kitchen for a warm meal.',
  'Keep an eye on your unfinished orders.',
]
// Includes the unfurl and fade.
const morningMs = 10_000
const guidanceMs = 4000
const praiseMs = 5500

function seatStatus(q: Elf, me: Elf) {
  if (q.id === me.id) return q.ready ? 'You · Ready' : 'You'
  if (!q.connected) return 'Reconnecting…'
  return q.ready ? 'Ready' : 'Not ready'
}

function lobbyView(send: Send, camera: Camera, speaking: ReadonlySet<string>) {
  const you = el('#lobby-you')
  const hat = new Vector3()
  const status = el('#status'),
    roster = el('#roster'),
    decision = el('#decision'),
    ready = el<HTMLButtonElement>('#ready')
  html(el('.wordmark span'), icon('tree'))
  const dates = el('.wordmark small')
  const shifts = el('#shift-count')
  const randomMap = el<HTMLButtonElement>('#random-map')
  const reroll = el<HTMLButtonElement>('#reroll-map')
  const classic = el('#classic-map')
  let mapSeed: number | undefined
  randomMap.onclick = () =>
    send({ key: 'map', qty: mapSeed === undefined ? randomMapSeed() : undefined })
  reroll.onclick = () => send({ key: 'map', qty: randomMapSeed(mapSeed) })
  const campaign = el('#campaign-duration')
  const modes = campaignDays.map((days) => {
    const button = document.createElement('button')
    button.dataset.days = String(days)
    const title = days === 5 ? 'Quick Game' : '12 Days'
    const minutes = shiftDuration(days) / 60_000
    button.innerHTML =
      '<span>' + icon('tick') + title + '</span><small>' + days + ' × ' + minutes + ' min</small>'
    button.setAttribute('aria-label', title + ', ' + days + ' shifts of ' + minutes + ' minutes')
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') !== 'true') send({ key: 'campaign', qty: days })
    }
    campaign.append(button)
    return button
  })
  const level = el('#difficulty div')
  const details = el('#difficulty-detail')
  const buttons = difficulties.map((choice) => {
    const button = document.createElement('button')
    button.dataset.difficulty = choice
    button.innerHTML = icon('tick') + choice[0].toUpperCase() + choice.slice(1)
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') !== 'true') send({ key: 'difficulty', choice })
    }
    level.append(button)
    return button
  })
  return (s: World, p: Elf, preview?: LobbyPreview) => {
    const crew = online(s),
      n = crew.filter((q) => q.ready).length,
      total = crew.length
    const alone = total < 2
    const pending = preview && !preview.canStart ? preview.check : undefined
    // Only identify a player once their actual seat is known.
    const healthy = p.hp === tune.maxHealth
    you.hidden = !!preview || (alone && healthy)
    if (!you.hidden) {
      const { x, y, z } = p
      hat.set(x, elevation(x, z) + y + (p.hp ? 2.22 : 1.33), z).project(camera)
      you.hidden = Math.abs(hat.z) > 1 || Math.abs(hat.x) > 1 || Math.abs(hat.y) > 1
      const health = p.hp ? p.hp + ' HP' : 'Down'
      txt(you, healthy ? 'You' : 'You' + (total > 6 ? '\n' : ' · ') + health)
      you.style.left = (1 + hat.x) * 50 + '%'
      you.style.top = (1 - hat.y) * 50 + '%'
    }
    roster.hidden = !!preview
    details.hidden = !!pending
    const rule = rulesFor(s)
    const wolves = gatePackSize(s.difficulty, total, rule)
    const odds = wolves && rule.gateChance < 100 ? ' (' + rule.gateChance + '%)' : ''
    const order = openingSize(Math.max(total, 1), s.difficulty, s.days, rule)
    txt(dates, 'December ' + december(s, 1) + ' – 24')
    txt(shifts, s.days === 5 ? 'five' : 'twelve')
    mapSeed = s.mapSeed
    const generated = mapSeed !== undefined
    randomMap.disabled = reroll.disabled = !!preview
    if (randomMap.ariaPressed !== String(generated)) randomMap.ariaPressed = String(generated)
    classic.hidden = generated
    reroll.hidden = !generated
    for (const button of modes) {
      button.disabled = !!pending
      const days = Number(button.dataset.days) as 5 | 12
      const chosen = String(days === s.days)
      const seconds = rulesFor(s, days).shiftSeconds
      const time =
        seconds % 60
          ? Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's'
          : seconds / 60 + ' min'
      const description = days + ' × ' + time
      const small = button.querySelector('small')!
      if (small.textContent !== description) {
        small.textContent = description
        button.setAttribute(
          'aria-label',
          (days === 5 ? 'Quick Game' : '12 Days') + ', ' + description,
        )
      }
      if (chosen !== button.getAttribute('aria-pressed'))
        button.setAttribute('aria-pressed', chosen)
    }
    for (const button of buttons) {
      button.disabled = !!pending
      const chosen = String(button.dataset.difficulty === s.difficulty)
      if (chosen !== button.getAttribute('aria-pressed'))
        button.setAttribute('aria-pressed', chosen)
    }
    html(
      details,
      'Day one · ' +
        order +
        ' toys · ' +
        (!wolves && !rule.speedPercent && !rule.damagePercent && !rule.extraEnemies
          ? 'Standard enemies<br>Recommended for new crews'
          : (!wolves
              ? 'No gate raids'
              : rule.gateWaves === 2
                ? wolves + (wolves === 1 ? ' wolf' : ' wolves') + ' per gate'
                : (wolves === 1 ? 'Wolf' : wolves + ' wolves') +
                  ' at ' +
                  openFlank('east') +
                  ' gate') +
            odds +
            '<br>Enemies move ' +
            Math.abs(rule.speedPercent) +
            (rule.speedPercent < 0 ? '% slower and hit ' : '% faster and hit ') +
            Math.abs(rule.damagePercent) +
            (rule.damagePercent < 0 ? '% softer' : '% harder')),
    )
    let title = alone ? 'Waiting for an elf' : n + ' of ' + total + ' ready'
    let hint = alone
      ? 'Invite 1–9 friends to join your crew.'
      : 'Choose a campaign and difficulty together.'
    if (pending?.mode === 'resume') {
      title = 'Game in progress'
      hint = 'Day ' + pending.day + ' · Looking for your crew…'
    } else if (pending?.mode === 'full') {
      title = 'All ten seats held'
      hint = 'Waiting for a seat to open…'
    } else if (pending) {
      title = 'Joining your crew'
      hint = pending.mode === 'checking' ? 'Giving elves time to reconnect…' : 'Waiting for a seat…'
    } else if (preview?.solo) {
      title = 'Starting solo'
      hint = 'Your shift will start when the room opens.'
    } else if (preview && !preview.check) {
      title = 'Gather your crew'
      hint = 'Choose your settings or start solo.'
    }
    txt(status, title)
    txt(el('#join-hint'), hint)
    decision.hidden = !!preview
    const vote = alone ? 'start' : p.ready ? 'cancel' : 'ready up'
    txt(
      decision,
      !p.hp
        ? keyHint(
            canMakeSnowAngel(p, s)
              ? 'WASD to crawl · E for a snow angel'
              : 'WASD to crawl · Full health at the start',
          )
        : !p.roaming
          ? keyHint('WASD to play in the snow · F to slap')
          : layout === 'Controller'
            ? 'A to jump · RB to slap · Y to ' + vote
            : keyHint('WASD to walk · Space to jump · F to slap'),
    )
    let action = alone
      ? 'Start'
      : p.ready
        ? 'Ready · Cancel'
        : n === total - 1
          ? 'Ready & start'
          : 'Ready up'
    if (preview?.solo) action = 'Cancel start'
    if (pending)
      action =
        pending.mode === 'full' || pending.mode === 'checking'
          ? 'Waiting · ' + pending.seconds + 's'
          : 'Joining…'
    ready.disabled = !!pending
    txt(ready, action)
    ready.className = !alone && p.ready ? 'chosen' : 'gold'
    if (preview) return
    const list = Object.values(s.players).sort((a, b) => a.i - b.i)
    html(
      roster,
      list
        .map(
          (q) =>
            '<div class="seat' +
            (q.ready ? ' ready' : '') +
            (!q.connected ? ' out' : '') +
            (list.length === 1 ? ' first' : '') +
            '">' +
            swatch(q) +
            '<p title="' +
            q.name +
            '"><strong>' +
            q.name +
            '</strong><small>' +
            seatStatus(q, p) +
            '</small></p>' +
            (q.ready && p.id !== q.id ? icon('tick') : '') +
            (p.id === q.id
              ? '<button id="edit-elf" aria-label="Edit your elf" title="Edit your elf">' +
                icon('pencil') +
                '<span>Edit</span></button>'
              : '') +
            '</div>',
        )
        .join(''),
    )
    // Preserve the focused Edit button while speech comes and goes.
    list.forEach((elf, i) => roster.children[i].classList.toggle('speaking', speaking.has(elf.id)))
  }
}

export function createHud(
  camera: ChaseCamera,
  send: Send,
  menuChanged: () => void,
  graphics: GraphicsControl,
  speaking: ReadonlySet<string>,
  portrait: (look: Profile) => Promise<ImageBitmap>,
) {
  installIcons()
  const lobby = el('#lobby'),
    room = el('#room'),
    elfCount = el('#elf-count'),
    newRoom = el('#new-room'),
    controls = el('#controls'),
    enableSound = el('#enable-sound'),
    play = el('#play'),
    ribbon = el('#shift-ribbon'),
    prompt = el('#prompt'),
    note = el('#note')
  const cabin = el('#snowflake'),
    shipment = el('#tally'),
    ending = el('#outcome'),
    caption = el('#ending-caption')
  const paper = paperPreference(),
    day = dayView(camera, paper, speaking),
    waiting = lobbyView(send, camera, speaking),
    flake = snowflake(send),
    review = tally(),
    finale = results(send, portrait)
  let state: World | undefined, local: Elf | undefined, guide: Guide | undefined
  let trackTool = false
  let requested = false,
    dismissed = false,
    pinned: Destination | undefined
  let begun = 0,
    notice = 0
  let ribbonLeft = 0,
    lastVisible = 0
  let previous: World | undefined
  const fps = el('#fps')
  let sampleStart: number | undefined
  let frameCount = 0
  const station = menus(
    send,
    menuChanged,
    navigate,
    selectPaper,
    toggleFullscreen,
    toggleFps,
    graphics,
  )
  controls.onclick = () => station.open('help')
  el('#low-graphics').onclick = () => {
    station.open('help')
    el('#modal [data-graphics=low]').focus({ preventScroll: true })
  }

  function toggleFps() {
    fps.hidden = !fps.hidden
    sampleStart = undefined
    txt(fps, '… FPS')
  }

  function updateFps(time: number) {
    if (sampleStart === undefined) {
      sampleStart = time
      frameCount = 0
      return
    }
    frameCount++
    const elapsed = time - sampleStart
    if (elapsed < 500) return
    txt(fps, Math.round((1000 * frameCount) / elapsed) + ' FPS')
    sampleStart = time
    frameCount = 0
  }

  async function toggleFullscreen() {
    try {
      // Include the game canvas and all of its HTML controls and menus.
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      toast('Fullscreen unavailable here')
    }
  }

  function selectPaper(choice: string, toy?: string) {
    if (!state || !local || !paper.choose(state, choice)) return
    // A teammate can take the toy or start another fold while the menu is
    // open. Keep the preference without acting on a different parcel.
    const h = local.hand
    if (!state.fold && isToy(h) && !h.wrap && toy === String(h.id))
      send({ key: 'wrap', choice: paper.current })
    else toast('Next gifts · ' + papers[paper.current])
  }
  function navigate(where: Destination | 'guide' | undefined) {
    if (!state || !local) return
    trackTool = false
    dismissed = false
    requested = where === 'guide'
    pinned = where === 'guide' ? undefined : where
    if (pinned) {
      const found = destination(pinned, state, local)
      if (!found) {
        toast('No supplies left here')
        pinned = undefined
      } else toast('Following ' + found.label + ' · J to clear')
    }
  }
  function toast(message: string) {
    message = keyHint(message)
    // Reinforce the instruction already at the target. Repeating the
    // same sentence at the top hides the tree and the next waypoint.
    if (!play.hidden && !prompt.hidden && prompt.textContent === message) {
      prompt.animate([{ filter: 'brightness(1.75)' }, { filter: 'brightness(1)' }], 460)
      return
    }
    txt(note, message)
    note.hidden = false
    notice = performance.now() + 2500
  }
  function announce(title: string, message: string, duration: number) {
    txt(el('#shift-ribbon strong'), title)
    txt(el('#shift-ribbon span'), message)
    ribbon.classList.toggle('complete', duration === praiseMs)
    ribbon.classList.toggle('opening', duration === morningMs)
    ribbon.style.setProperty('--duration', duration + 'ms')
    ribbonLeft = duration
    lastVisible = 0
    ribbon.hidden = false
  }
  function updateRibbon(s: World, time: number) {
    if (ribbon.hidden) return
    // The room clock keeps running while a player reads a menu. Pause
    // only the local ribbon so they never miss the message behind it.
    if (play.hidden) {
      lastVisible = 0
      return
    }
    if (lastVisible) ribbonLeft -= time - lastVisible
    lastVisible = time
    if (ribbonLeft <= 0) ribbon.hidden = true
    // Let lessons resume beneath the morning ribbon at their usual time.
    if (ribbon.classList.contains('opening') && ribbonLeft <= morningMs - guidanceMs) {
      ribbon.classList.remove('opening')
      if (s.day === 3 && s.orders.some((o) => o.kind === 'bird' && o.done < o.qty))
        toast('Pinecones · Lift with Q, jump with a crow hat or hotdog, or shoot them down.')
      else if (s.day === 5 && canRequireExtraWood(s))
        toast('Stock up on wood · Saw redwoods in pairs or craft 1 wood from 4 sticks.')
    }
  }
  function reset(time: number) {
    begun = time
    ribbonLeft = lastVisible = 0
    ribbon.hidden = true
    notice = 0
    station.close()
    pinned = guide = undefined
    trackTool = requested = dismissed = false
    const dawn = state?.phase === 'snowflake'
    state = local = undefined
    lobby.hidden = play.hidden = shipment.hidden = caption.hidden = ending.hidden = note.hidden = true
    cabin.hidden = !dawn
    cabin.inert = dawn
    cabin.classList.toggle('waking', dawn)
  }
  cabin.onanimationend = (e) => {
    if (e.target === cabin && cabin.inert) cabin.hidden = true
  }
  function key(code: string, latest?: World) {
    if (code === 'KeyP') {
      toggleFps()
      return true
    }
    if (code === 'KeyL') {
      void toggleFullscreen()
      return true
    }
    if (code === 'KeyK') {
      toggleMusic()
      toast(musicMuted() ? 'Music off' : muted() ? 'Music on · N to unmute sound' : 'Music on')
      return true
    }
    if (code === 'KeyN') {
      toggleSound()
      toast(muted() ? 'Sound off' : 'Sound on')
      return true
    }
    if (!state || !local) return false
    // An item can arrive after the latest drawn frame. Resolve a new
    // interaction against the freshest state we have received, too.
    const s = latest ?? state,
      p = local
    if (station.active) {
      if (code === 'KeyH' && station.active !== 'help') station.open('help')
      else if (!s.drill && code === 'KeyM' && station.active !== 'orders' && live(s))
        station.open('orders')
      else if (['KeyX', 'Tab', 'KeyH', 'KeyM', 'KeyE'].includes(code)) station.close()
      else return false
      return true
    }
    if (code === 'KeyH' && (s.drill || !ended(s))) {
      station.open('help')
      return true
    }
    if (!live(s)) return false
    if (code === 'KeyJ') {
      if (trackTool) {
        trackTool = requested = false
        dismissed = learning(s)
        toast('Waypoint cleared')
        return true
      }
      if (!pinned && learning(s)) {
        dismissed = !dismissed
        requested = false
        toast(dismissed ? 'Guide hidden · J to show' : 'Next-step guide on')
        return true
      }
      const active = !!pinned || requested
      navigate(active ? undefined : 'guide')
      toast(active ? 'Waypoint cleared' : 'Next-step guide on')
      return true
    }
    if (code === 'KeyM') {
      station.open('orders')
      return true
    }
    if (code === 'Tab') {
      const k = stationAt(p, s)
      station.open(k && !(s.phase !== 'working' && (k === 'mill' || k === 'wrap')) ? k : 'orders')
      return true
    }
    if (code === 'KeyE') {
      const at = target(p, s)
      if (at?.kind === 'revive') return false
      if (at?.trap) {
        send({ key: 'e', id: at.trap.id, choice: 'trap' })
        return true
      }
      if (p.hand?.kind === 'handJam' && (at?.kind === 'eat' || at?.kind === 'heal')) {
        send({ key: 'e', id: p.hand.id, choice: at.elf?.id ?? p.id })
        return true
      }
      if (at?.menu && !at.blocked) {
        station.open(at.menu)
        return true
      }
      if (isToy(p.hand) && !p.hand.wrap) {
        // The room still resolves E, including a nearby handoff.
        send({ key: 'e', choice: paper.current })
        return true
      }
    }
    return false
  }
  function changes(s: World, p: Elf) {
    if (s.phase === 'clearing') {
      trackTool = false
      if (previous?.phase !== 'clearing') {
        ribbon.hidden = true
        pinned = undefined
        requested = true
      }
    } else if (s.drill || !live(s) || (p.hand?.kind !== 'axe' && p.hand?.kind !== 'pickaxe')) {
      trackTool = false
    } else if (!previous || !live(previous) || p.hand.id !== previous.players[p.id]?.hand?.id) {
      trackTool = true
      pinned = undefined
    }
    if (previous) {
      if (s.phase === 'waiting' && canRestart(previous)) toast('Game restarted')
      if (
        previous.phase === 'waiting' &&
        s.phase === 'waiting' &&
        s.difficulty !== previous.difficulty
      )
        toast('Team difficulty · ' + s.difficulty[0].toUpperCase() + s.difficulty.slice(1))
      else if (previous.phase === 'waiting' && s.phase === 'waiting' && s.days !== previous.days)
        toast(
          s.days === 5
            ? 'Quick Game · 5 days'
            : '12 Days · ' +
                (rulesFor(s).shiftSeconds % 60
                  ? rulesFor(s).shiftSeconds + '-second'
                  : rulesFor(s).shiftSeconds / 60 + '-minute') +
                ' shifts',
        )
      for (const q of Object.values(s.players)) {
        if (q.id === p.id) continue
        const before = previous.players[q.id]
        if (!before) toast(q.name + ' joined the crew')
        else if (q.connected !== before.connected)
          toast(
            q.name +
              (q.connected ? ' is back' : ` disconnected · Seat held for ${reservationSeconds}s`),
          )
      }
      for (const q of Object.values(previous.players))
        if (!s.players[q.id]) toast(q.name + ' left the room')
      if (s.phase === 'snowflake' && previous.phase === 'snowflake') {
        for (const [k, who] of Object.entries(s.chosen)) {
          if (!Object.hasOwn(previous.chosen, k)) toast(who + ' chose ' + designs[k as Design].name)
        }
        for (const k of Object.keys(previous.chosen))
          if (!Object.hasOwn(s.chosen, k)) toast(designs[k as Design].name + ' refunded')
      }
      if (live(s) && s.round === previous.round) {
        const before = previous.players[p.id]
        const boxes = Object.values(s.presents)
        const previousBoxes = previous.presents
        if (boxes.some((b) => !b.unmarked && !previousBoxes[b.id]))
          toast('Big present outside the Workbench · Pack 4 loose toys')
        const packed = before?.hand
        if (
          boxes.some(
            (b) =>
              b.toys.length === presentCapacity &&
              previousBoxes[b.id]?.toys.length < presentCapacity,
          )
        )
          toast('Big present full · Lift together on opposite sides')
        else if (
          isToy(packed) &&
          !p.hand &&
          boxes.some((b) => b.toys.some((toy) => toy.id === packed.id))
        )
          toast(itemName(packed) + ' packed in the big present')
        for (const id in s.saws)
          if (!previous.saws[id]) {
            toast('Two-handled saw ready · On the snow in front of the Workbench')
            break
          }
        const hat = wornHat(s, p)
        if (hat && crownFor(s, p)?.at !== crownFor(previous, p)?.at) {
          const label =
            hat === 'bearCrown' ? 'The bear’s crown is yours!' : gearNames[hat] + ' equipped'
          toast(label + ' · ' + wearBonus[hat])
        } else if (p.footwear && p.footwear.id !== before?.footwear?.id) {
          toast(gearNames[p.footwear.kind] + ' equipped · ' + wearBonus[p.footwear.kind])
        } else if (p.useAt !== before?.useAt && p.useCue === 'handle') {
          const made = s.dropped.find(
            (d) =>
              d.at === p.useAt &&
              d.from.x === bench.x &&
              d.from.z === bench.z &&
              isWearable(d.item.kind),
          )
          if (made) toast(itemName(made.item) + ' ready · ' + keyName('E') + ' to wear')
        }
        if (
          p.hand &&
          isBenchMaterial(p.hand.kind) &&
          p.hand.id !== before?.hand?.id &&
          (dismissed || (!learning(s) && !requested))
        )
          toast(huntingTip(s, p.hand.kind).tip)
        if (before?.hp === 0 && p.hp > 0) toast('Revived · Half health')
        if (before && p.jamAt > before.jamAt && p.hp > before.hp)
          toast('Hand Jam · ' + Math.ceil(p.hp) + ' HP')
        if (
          s.phase === 'working' &&
          !learning(s) &&
          !requested &&
          isToy(p.hand) &&
          !isToy(before?.hand)
        )
          toast(
            itemName(p.hand) +
              (p.hand.wrap
                ? s.owned.includes('ribbon') && !hasBow(p.hand) && !s.tying
                  ? ' · Add a bow on the right or deliver'
                  : ' · Deliver under the tree'
                : boxes.some((b) => !b.unmarked && b.toys.length < presentCapacity)
                  ? ' · Pack in the big present or wrap'
                  : ' · Take to the wrapping table'),
          )
        // An early pickup can complete production with the chute empty.
        if (s.made > previous.made && s.mill.output.length && !learning(s))
          toast('Toy ready at the chute')
        if (
          s.delivered > previous.delivered &&
          s.parked.some((t) => t.present && previousBoxes[t.present])
        ) {
          toast('Big present delivered · 4 toys at 3× value')
        } else if (
          s.delivered > previous.delivered &&
          learning(s) &&
          !starLit(previous) &&
          starLit(s)
        ) {
          // Only the required gifts count. An unmatched parcel earns a
          // bonus and never triggers or repeats the celebration.
          note.hidden = true
          announce('Great work, elves!', 'Make extra gifts. Stock up for tomorrow.', praiseMs)
        } else if (s.delivered > previous.delivered) {
          const today = s.orders.filter((o) => o.day === s.day)
          const done = today.reduce((n, o) => n + o.done, 0),
            total = today.reduce((n, o) => n + o.qty, 0)
          const gift = s.parked.at(-1)
          if (gift) {
            const bonus =
              products[gift.kind].deliveryBonus + Number(!gift.forDay) + qualityBonus(gift)
            const message = !gift.forDay
              ? 'Extra delivered'
              : gift.forDay !== s.day
                ? 'Make up delivered · Dec ' + december(s, gift.forDay)
                : done + ' of ' + total + ' delivered'
            toast(message + (bonus ? ' · +' + bonus + ' at the bell' : ''))
          }
        }
      }
    }
    previous = s
  }
  function update(
    s: World,
    p: Elf,
    others: Elf[],
    now: number,
    time: number,
    preview?: LobbyPreview,
  ) {
    if (!fps.hidden) updateFps(time)
    if (!s.drill && !state && s.phase === 'working' && now - s.started < 1000) {
      const left = s.days - s.day
      const title = left ? left + 1 + ' days until Christmas!' : 'CHRISTMAS EVE'
      const warning =
        s.days === 12 && s.day === robotDay - 1
          ? 'Robots required tomorrow. ' +
            (s.owned.includes('mechanical')
              ? 'Stock up on ore!'
              : 'Unlock Mechanical toys tonight.')
          : s.days === 12 && s.day === consoleDay - 1
            ? 'Consoles required tomorrow. Save wisps at dusk!'
            : ''
      const message = !left
        ? 'Santa’s coming. Watch out!'
        : !s.orders.some((o) => o.day === s.day)
          ? 'Catch up on unfinished orders.'
          : left === 1
            ? 'Finish the gifts or prepare to fight.'
            : left === 2 && canRequireExtraWood(s)
              ? 'Save sticks. Four make one wood at the Workbench.'
              : mornings[s.day - 1]
      announce(title, warning || message, morningMs)
      // A single destination on the second morning. Reaching the bench,
      // choosing another pin or pressing J clears it like a map waypoint.
      if (s.day === 2) pinned = 'bench'
    }
    state = s
    local = p
    if (!preview && s !== previous) {
      finale.remember(s)
      paper.update(s, p.id)
      changes(s, p)
    }
    if (time >= notice) note.hidden = true
    if (station.active) station.update(s, p, now, paper.current, pinned)
    room.hidden = !!station.active
    room.classList.toggle('working', s.phase === 'working')
    room.classList.toggle('dream', s.phase === 'snowflake')
    elfCount.hidden = !live(s)
    if (!elfCount.hidden) {
      const n = online(s).length
      txt(elfCount, n === 1 ? '1 elf' : n + ' elves')
    }
    txt(el('#invite kbd'), live(s) ? keyName('I') : 'I')
    controls.hidden = s.phase !== 'waiting'
    newRoom.hidden = s.phase !== 'waiting' && !ended(s)
    enableSound.hidden = controls.hidden || !needsAudioGesture()
    if (s.phase === 'waiting') {
      txt(el('#controls kbd'), keyName('H'))
      lobby.hidden = !!station.active
      waiting(s, p, preview)
      return
    }
    if (live(s)) {
      play.hidden = !!station.active
      updateRibbon(s, time)
      if (station.active) {
        guide = undefined
        return
      }
      if (pinned === 'kitchen' && indoors(p)) pinned = undefined
      if (pinned) {
        const item = Object.hasOwn(branches, pinned) ? 'cone' : pinned
        const landmark = places[pinned as keyof typeof places]
        const reached =
          pinned === 'bench' ? stationAt(p, s) === 'bench' : landmark && dist(p, landmark) < 2.8
        const gathered = p.hand?.kind === 'bundle' && p.hand.items.some((k) => k === item)
        if (reached || (gathered && (learning(s) || item === 'cone'))) pinned = undefined
      }
      const visible = others.filter((q) => indoors(q) === indoors(p))
      guide = indoors(p)
        ? undefined
        : guidance(s, p, visible, pinned, requested, dismissed, trackTool)
      if (guide && indoors(guide))
        guide = { ...places.kitchen, tip: 'Enter the cabin to collect this item.' }
      const guiding = trackTool || requested || !!pinned || (learning(s) && !dismissed)
      day(s, p, visible, now, time - begun, guide, muted(), guiding)
      return
    }
    if (s.phase === 'snowflake') {
      cabin.hidden = false
      flake.update(s, p)
      return
    }
    shipment.hidden = s.phase !== 'tally'
    if (ended(s)) finale.update(s, p, now)
    else review(s, now)
  }
  return {
    toast,
    reset,
    update,
    key,
    get modal() {
      return !!station.active
    },
    get guide() {
      return guide
    },
  }
}
