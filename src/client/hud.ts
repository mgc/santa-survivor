import type { Camera } from 'three'
import { musicMuted, muted, toggleMusic, toggleSound } from '../audio.ts'
import { designs, type Design } from '../game/designs.ts'
import { dist } from '../game/geometry.ts'
import { stationAt, target } from '../game/interaction.ts'
import { isToy, itemName, papers } from '../game/items.ts'
import type { Elf } from '../game/player.ts'
import { live, online, type World } from '../game/world.ts'
import { dayView } from './day.ts'
import { branches, destination, guidance, places, type Destination, type Guide } from './guide.ts'
import { icon, installIcons } from './icons.ts'
import { menus } from './menus.ts'
import { paperPreference } from './paper.ts'
import { el, html, swatch, txt, type Send } from './signs.ts'
import { snowflake } from './snowflake.ts'
import { tally } from './tally.ts'
export { el } from './signs.ts'

function lobbyView(send: Send) {
  const status = el('#status'),
    roster = el('#roster'),
    ready = el('#ready')
  html(el('.wordmark span'), icon('tree'))
  ready.onclick = () => send({ key: 'ready' })
  return (s: World, p: Elf) => {
    const crew = online(s),
      n = crew.filter((q) => q.ready).length,
      total = crew.length
    const alone = total < 2
    txt(status, alone ? 'Waiting for an elf' : n + ' of ' + total + ' ready')
    txt(
      el('#join-hint'),
      alone
        ? 'Invite 1–5 friends. Wrap and deliver all five orders by Christmas Eve.'
        : 'Deliver five days of presents by Christmas Eve. Leave work unfinished and face Santa.',
    )
    txt(
      el('#decision'),
      alone
        ? 'Start with two. Friends can join at any time.'
        : 'Start when everyone here is ready. Friends can join later.',
    )
    txt(
      ready,
      p.ready ? 'Ready · Cancel' : n === total - 1 && !alone ? 'Ready & start' : 'Ready up',
    )
    ready.className = p.ready ? 'chosen' : 'gold'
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
            '<p><strong>' +
            q.name +
            (p.id === q.id ? ' · You' : '') +
            '</strong><small>' +
            (!q.connected ? 'Reconnecting…' : q.ready ? 'Ready' : 'Not ready') +
            '</small></p>' +
            (q.ready ? icon('tick') : '') +
            '</div>',
        )
        .join(''),
    )
  }
}

export function createHud(camera: Camera, send: Send, menuChanged: () => void) {
  installIcons()
  const lobby = el('#lobby'),
    room = el('#room'),
    controls = el('#controls'),
    play = el('#play'),
    note = el('#note')
  const cabin = el('#snowflake'),
    shipment = el('#tally'),
    ending = el('#outcome')
  const paper = paperPreference(),
    day = dayView(camera, paper),
    waiting = lobbyView(send),
    flake = snowflake(send),
    review = tally(send)
  let state: World | undefined, local: Elf | undefined, guide: Guide | undefined
  let requested = false,
    dismissed = false,
    pinned: Destination | undefined
  let begun = 0,
    notice = 0
  let previous: World | undefined
  const station = menus(send, menuChanged, navigate, selectPaper)
  controls.onclick = () => station.open('help')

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
    txt(note, message)
    note.hidden = false
    notice = performance.now() + 2500
  }
  function reset(time: number) {
    begun = time
    notice = 0
    station.close()
    pinned = guide = undefined
    requested = dismissed = false
    const dawn = state?.phase === 'snowflake'
    state = local = undefined
    el('#loading').hidden = true
    lobby.hidden = play.hidden = shipment.hidden = ending.hidden = note.hidden = true
    cabin.hidden = !dawn
    cabin.inert = dawn
    cabin.classList.toggle('waking', dawn)
  }
  cabin.onanimationend = (e) => {
    if (e.target === cabin && cabin.inert) cabin.hidden = true
  }
  function key(code: string, latest?: World) {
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
    if (s.phase === 'snowflake' && (code === 'KeyX' || code === 'Escape')) {
      flake.dismiss()
      return true
    }
    if (station.active) {
      if (code === 'KeyH' && station.active !== 'help') station.open('help')
      else if (code === 'KeyM' && station.active !== 'orders' && live(s)) station.open('orders')
      else if (['KeyX', 'Tab', 'KeyH', 'KeyM', 'KeyE'].includes(code)) station.close()
      else return false
      return true
    }
    if (code === 'KeyH' && (live(s) || s.phase === 'waiting')) {
      station.open('help')
      return true
    }
    if (!live(s)) return false
    if (code === 'KeyJ') {
      if (!pinned && !s.delivered && s.phase === 'working') {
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
      station.open(k && !(s.phase === 'siege' && (k === 'mill' || k === 'wrap')) ? k : 'orders')
      return true
    }
    if (code === 'KeyE') {
      const at = target(p, s)
      if (at?.menu && !at.blocked) {
        station.open(at.menu)
        return true
      }
      if (paper.current !== 'basic' && isToy(p.hand) && !p.hand.wrap) {
        // The room still resolves E, including a nearby revive or handoff.
        send({ key: 'e', choice: paper.current })
        return true
      }
    }
    return false
  }
  function changes(s: World, p: Elf) {
    if (previous) {
      for (const q of Object.values(s.players)) {
        if (q.id === p.id) continue
        const before = previous.players[q.id]
        if (!before) toast(q.name + ' joined the crew')
        else if (q.connected !== before.connected)
          toast(q.name + (q.connected ? ' is back' : ' disconnected · Seat held for 60s'))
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
        if (before?.hp === 0 && p.hp > 0) toast('Revived · Half health')
        if (
          s.phase === 'working' &&
          s.delivered &&
          !requested &&
          isToy(p.hand) &&
          !isToy(before?.hand)
        )
          toast(
            itemName(p.hand) +
              (p.hand.wrap ? ' · Deliver under the tree' : ' · Take to the wrapping table'),
          )
        if (s.made > previous.made && s.delivered > 0) toast('Toy ready at the chute')
        if (s.delivered > previous.delivered) {
          const today = s.orders.filter((o) => o.day === s.day)
          const done = today.reduce((n, o) => n + o.done, 0),
            total = today.reduce((n, o) => n + o.qty, 0)
          const gift = s.parked.at(-1)
          toast(
            !gift?.forDay
              ? 'Extra delivered · +1 at the bell'
              : gift.forDay !== s.day
                ? 'Make up delivered · Dec ' + (gift.forDay + 19)
                : done + ' of ' + total + ' delivered',
          )
        }
      }
    }
    previous = s
  }
  function update(s: World, p: Elf, others: Elf[], now: number, time: number) {
    if (!state && s.phase === 'working' && s.day === 2 && now - s.started < 3000)
      toast(
        s.owned.includes('axe')
          ? 'Make an axe with 2 sticks and 1 stone.'
          : 'Gather sticks and lift a friend for pinecones.',
      )
    state = s
    local = p
    if (s !== previous) {
      paper.update(s, p.id)
      changes(s, p)
    }
    if (time >= notice) note.hidden = true
    if (station.active) station.update(s, p, now, paper.current, pinned)
    room.hidden = !!station.active
    room.classList.toggle('working', s.phase === 'working')
    room.classList.toggle('dream', s.phase === 'snowflake')
    controls.hidden = s.phase !== 'waiting'
    if (s.phase === 'waiting') {
      lobby.hidden = !!station.active
      waiting(s, p)
      return
    }
    if (live(s)) {
      play.hidden = !!station.active
      if (station.active) {
        guide = undefined
        return
      }
      if (pinned) {
        const item = Object.hasOwn(branches, pinned) ? 'cone' : pinned
        const reached =
          Object.hasOwn(places, pinned) && dist(p, places[pinned as keyof typeof places]) < 2.8
        const gathered = p.hand?.kind === 'bundle' && p.hand.items.some((k) => k === item)
        if (reached || (gathered && (!s.delivered || item === 'cone'))) pinned = undefined
      }
      guide = guidance(s, p, others, pinned, requested, dismissed)
      const guiding = requested || !!pinned || (s.phase === 'working' && !s.delivered && !dismissed)
      day(s, p, others, now, time - begun, guide, muted(), guiding)
      return
    }
    if (s.phase === 'snowflake') {
      cabin.hidden = false
      flake.update(s, p)
      return
    }
    shipment.hidden = s.phase !== 'tally'
    review(s, p, now)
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
