import { Repo, Presence, isValidDocumentId, peerStateKey } from '@automerge/automerge-repo'
import { MemoryStorageAdapter, SubductionBackend } from '@automerge/automerge-repo-subduction'
import { WebSocketNetworkAdapter } from '@automerge/automerge-repo-subduction-network-websocket'
import { Shift } from '../game/shift.ts'
import { isMapSeed, randomMapSeed } from '../game/map-seed.ts'
import { horsePress } from '../game/interaction.ts'
import { practiceKits } from '../game/duel.ts'
import { Practice } from '../game/practice.ts'
import { builtIn, presets, type TuningView } from '../game/tuning.ts'
import { tune } from '../game/rules.ts'
import { live, online, victory } from '../game/world.ts'
import { spawn } from '../game/yard.ts'
import { valley } from '../game/terrain.ts'
import type { Action, Input } from '../game/player.ts'
import { names, readProfile, type Profile } from '../game/profile.ts'
import { editTuning, hasTuningMaps, prepareTuning, type TuningEdit } from './tuning.ts'
import { createDoc, type GameDoc, Projection } from './state.ts'
import { beforeStep, MotionStream, type Motion } from './motion.ts'
import { packMotion, readMotion, type WireMotion } from './pose-wire.ts'
import { validVoice, type VoiceMessage, type VoiceSignal } from './voice.ts'
import { checkInMs, checkRoom, heldUntil, reservationMs, type RoomCheck } from './reopen.ts'

export type Join = {
  url: string
  room: string
  id: string
  practice: boolean
  mapSeed?: number
  profile?: Profile
  prepared?: () => boolean
  packageUrl?: string
  preset?: { kit: 'bow' | 'shotgun'; foe: 'bear' | 'crows' }
}
type Best = { round: number; score: number }
export type Command =
  | { type: 'best'; data: Best }
  | { type: 'tune'; data: TuningEdit }
  | { type: 'tuningView'; data: TuningView | null }
  | { type: 'voice'; data: VoiceSignal }
  | { type: 'profile'; data: Profile }
  | { type: 'input'; data: Input }
  | { type: 'press'; data: Action }
  | { type: 'practice'; data: Parameters<Practice['command']>[1] }
const clock = () => Math.floor(performance.timeOrigin + performance.now())
const timeout = 5000
type SawTime = { type: 'sawTime'; id: string; to: string; sent: number; at: number }

// One independent simulation, document replica and presence session per player.
// The worker owns the message port, while this module owns the network lifecycle.
export async function openPeer(
  { room, id, url, practice, mapSeed, packageUrl, preset, profile, prepared = () => true }: Join,
  send: (type: string, data?: unknown) => void,
  game = new Shift(undefined, room ? valley.seed : mapSeed),
  gameClock = clock,
) {
  if (room && !isValidDocumentId(room)) throw Error('Invalid invite')
  const fail = (error: unknown) => send('error', String(error))
  const socket = new WebSocketNetworkAdapter(url, { retry: { initialMs: 250, maxMs: 2000 } })
  const backend = new SubductionBackend({ network: [socket], storage: new MemoryStorageAdapter() })
  const repo = new Repo({ backend })
  const drill = new Practice()
  let offset = 0
  const now = () => gameClock() + offset
  // The world clock tolerates 200 ms of skew per player. Measure the round trip
  // for saw carriers so both get the full timing window, even on different clocks.
  let sawClock: { leader: string; sent: number; rtt: number; offset: number } | undefined
  // Keep the last shared time across a handoff until the next echo arrives.
  const sawNow = () => gameClock() + (sawClock?.offset ?? offset)
  drill.now = now
  async function connect() {
    await socket.connected()
    if (!room) {
      if (practice) {
        drill.reset(false)
        game = drill.shift
      }
      game.join(id, now())
      if (practice) drill.outfit(id)
      if (practice && preset) {
        drill.command(id, { round: game.s.round, foe: preset.foe })
        game = drill.shift
        drill.command(id, { round: game.s.round, kit: practiceKits.indexOf(preset.kit) })
      }
    }
    const handle = isValidDocumentId(room)
      ? await repo.find<GameDoc>(room)
      : await repo.create(createDoc(game, id, packageUrl))
    const initial = handle.doc()
    if (initial?.version !== 1) throw Error('Incompatible workshop')
    return { handle, initial }
  }
  let timer: ReturnType<typeof setTimeout>
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('Sync connection timed out')), 15000)
  })
  const { handle, initial } = await Promise.race([connect(), deadline])
    .finally(() => clearTimeout(timer))
    .catch(async (error) => {
      await repo.shutdown()
      throw error
    })
  let projection = new Projection(),
    stream = new MotionStream()
  let leader = initial.coordinator
  let legacyTuning = !hasTuningMaps(initial)
  if (room) {
    if (initial.world.trial) game = drill.shift
    projection.read(game, initial, now(), true)
  } else projection.remember(game)
  game.localSeat = id
  game.coordinator = leader === id
  type Visitor = {
    id: string
    loadingId?: string
    pose1?: true
    checking?: boolean
    profile?: Profile
    tuningView?: TuningView | null
    best?: Best | null
  }
  const presence = new Presence<Visitor>({ handle })
  // Presence sends a snapshot to new arrivals and accepts a single-channel
  // update on Save. A wardrobe change never edits the campaign or seat.
  const checked = new WeakMap<object, Profile | undefined>()
  function dress({ id, profile, tuningView, best }: Visitor) {
    if (!Object.hasOwn(game.s.players, id)) return
    const p = game.s.players[id]
    if (profile && typeof profile === 'object' && !checked.has(profile))
      checked.set(profile, readProfile(profile))
    const look = profile && checked.get(profile)
    if (look) p.profile = look
    else if (p.profile) delete p.profile
    p.name = look?.name ?? names[p.i]
    if (
      best?.round === game.s.round &&
      victory(game.s) &&
      Number.isSafeInteger(best.score) &&
      best.score >= 0
    )
      p.previousBest = best.score
    else delete p.previousBest
    if (
      tuningView &&
      presets.includes(tuningView.preset) &&
      (tuningView.field === undefined ||
        Object.hasOwn(builtIn[tuningView.preset], tuningView.field))
    )
      p.tuningView = tuningView
    else if (p.tuningView) delete p.tuningView
  }
  const commands: Command[] = []
  const missing = new Map<string, number>()
  const unconfirmed = new Set<string>()
  let reservationsChanged = false
  let vacancyAt = 0
  let since = clock(),
    joined = false,
    dropped = false,
    localWrite = false
  let compactPoses = false
  let pending: Motion[] = []
  let refreshedAt = 0
  let lastCheckIn = 0
  let openedLobby = !room && !practice
  let reopen = room ? checkRoom(initial, id, since) : undefined
  if (reopen) game.coordinator = false
  // A deserted lobby keeps its map. For an expired campaign, prepare the
  // valley we would host while listening for other visitors. Only the winner
  // publishes its choice, so leave that preview under the snow until then.
  const keepValley = initial.world.phase === 'waiting' && isMapSeed(initial.world.mapSeed)
  const proposedSeed =
    reopen?.mode === 'lobby' && !keepValley ? randomMapSeed(game.s.mapSeed) : undefined
  if (room) send('valley', proposedSeed ?? game.s.mapSeed)
  let status: RoomCheck | undefined
  function waiting(mode: RoomCheck['mode'], seconds = 0) {
    const { day, days, difficulty } = game.s
    if (
      status?.mode === mode &&
      status.seconds === seconds &&
      status.difficulty === difficulty &&
      status.days === days &&
      status.day === day
    )
      return
    status = { mode, seconds, difficulty, day, days, provisionalMap: proposedSeed !== undefined }
    send('waiting', status)
  }
  function update(edit: (doc: GameDoc) => void) {
    localWrite = true
    try {
      void handle.change(edit).catch(fail)
    } finally {
      localWrite = false
    }
  }
  handle.on('change', ({ doc }) => {
    if (localWrite || !doc) return
    reopen = undefined
    leader = doc.coordinator
    const previous = game.s.round
    // Play again keeps seated peers in the same session. Preserve their
    // motion sequence numbers and the coordinator's clock offset.
    const seated = joined && doc.world.players[id]?.connected
    if (!seated && doc.world.phase === 'waiting' && doc.world.round !== previous) {
      // A new lobby under the same document ID. Discard the old simulation's
      // transient jobs, commands and buffered motion as well as its save.
      game = new Shift(undefined, valley.seed)
      game.localSeat = id
      projection = new Projection()
      stream = new MotionStream()
      missing.clear()
      unconfirmed.clear()
      reservationsChanged = false
      vacancyAt = 0
      commands.length = pending.length = 0
      offset = 0
      sawClock = undefined
    }
    game.coordinator = leader === id
    projection.read(game, doc, Math.max(game.s.now, now()))
    // Peers can notice the same loss on different ticks. Once the host
    // records a deadline, carry it through every subsequent handoff.
    for (const key of missing.keys()) {
      const player = game.s.players[key]
      if (!player) missing.delete(key)
      else if (!player.connected) {
        const until = heldUntil(doc, key)
        if (until) missing.set(key, until - reservationMs)
      }
    }
    stream.hydrate(game.s, leader)
    if (previous !== game.s.round) {
      stream.refresh()
      for (const m of pending) stream.receive(game, m, leader)
      pending = []
    }
  })
  // Repeat the current radio key with the voice heartbeat so a late
  // listener or a lost release catches up without a saved game edit.
  let voice: Extract<VoiceSignal, { kind: 'hello' }> | undefined
  function signal(data: VoiceSignal) {
    handle.broadcast({ type: 'voice', id, ...data })
  }
  handle.on('ephemeral-message', (event) => {
    const m = event.message as WireMotion | SawTime | VoiceMessage
    if (m?.type === 'voice') {
      if (dropped || !joined || !validVoice(m, voice?.session) || m.id === id) return
      const peer = presence.getPeerStates().value[peerStateKey(event)]
      if (
        peer?.value.id === m.id &&
        Date.now() - peer.lastSeenAt < timeout &&
        game.s.players[id]?.connected &&
        game.s.players[m.id]?.connected
      ) {
        if (voice) send('voice', m)
        else if (m.kind === 'hello' || m.kind === 'bye')
          send('voice', { type: 'voice', id: m.id, kind: m.kind, session: m.session })
      }
      return
    }
    if (m?.type === 'sawTime') {
      if (m.to !== id || m.id !== leader || sawClock?.leader !== leader || m.sent !== sawClock.sent)
        return
      // Use the fastest round trip so a queued packet cannot shift the beat.
      const rtt = gameClock() - m.sent
      if (rtt >= 0 && rtt < sawClock.rtt && Number.isFinite(m.at)) {
        sawClock.rtt = rtt
        sawClock.offset = m.at - m.sent - Math.round(rtt / 2)
      }
      return
    }
    if (!m || m.type !== 'motion' || m.id === id) return
    const packet = readMotion(m)
    if (!packet) return
    if (
      game.coordinator &&
      m.pull?.saw &&
      m.pull.sent !== undefined &&
      game.s.saws[m.pull.saw]?.grips[m.id]
    )
      handle.broadcast({ type: 'sawTime', id, to: m.id, sent: m.pull.sent, at: sawNow() })
    unconfirmed.delete(m.id)
    reopen = undefined
    if (m.id === leader && m.time !== undefined) {
      const delta = m.time - gameClock()
      if (Math.abs(delta - offset) > 200) {
        offset = delta
        game.s.now = now()
      }
    }
    if (m.round > game.s.round) {
      if (pending.length < 60) pending.push(packet)
    } else stream.receive(game, packet, leader)
  })
  presence.on('snapshot', ({ state }) => {
    const seat = state.id || state.loadingId
    if (seat) stream.forget(seat)
    stream.refresh()
  })
  // Listen during asset loading without claiming a playable seat.
  let loading = !prepared()
  presence.start({
    initialState: {
      pose1: true,
      ...(loading ? { id: '', loadingId: id, checking: true } : { id, checking: !!reopen }),
      ...(profile && { profile }),
    },
    heartbeatMs: 1000,
    peerTtlMs: timeout,
  })
  let lastHello = 0
  function openLobby() {
    openedLobby = true
    const { mapSeed } = game.s
    const seed = keepValley ? mapSeed : (proposedSeed ?? randomMapSeed(mapSeed))
    const lobby = new Shift(undefined, seed)
    lobby.s.round = game.s.round + 1
    lobby.s.difficulty = game.s.difficulty
    lobby.s.days = game.s.days
    lobby.join(id, now())
    const fresh = createDoc(lobby, id, initial['@patchwork']?.suggestedImportUrl)
    // Presets belong to the room, across campaigns and stale lobby reopens.
    delete fresh.difficultyTuning
    delete fresh.proposedDifficultyTuning
    // Replace all collections together. The synchronous change event
    // hydrates the elected writer as well as the other visitors.
    lastCheckIn = clock()
    void handle
      .change((doc) => {
        Object.assign(doc, fresh, { activeAt: lastCheckIn })
      })
      .catch(fail)
  }
  function resumeCampaign(t: number, wall: number, seen: Set<string>, protectedUntil: number) {
    for (const p of Object.values(game.s.players)) {
      const until = p.connected ? protectedUntil : (heldUntil(initial, p.id) ?? protectedUntil)
      // Count an on-time return even if the election used the final seconds.
      if (until <= (seen.has(p.id) ? since : wall)) game.leave(p.id, t)
      else if (!seen.has(p.id)) missing.set(p.id, until - reservationMs)
    }
    game.join(id, t)
    reservationsChanged = true
    leader = id
  }
  function membership(t: number) {
    if (loading && prepared()) {
      loading = false
      lastHello = 0
    }
    if (clock() - lastHello > 2000) {
      presence.broadcast(loading ? 'loadingId' : 'id', id)
      if (voice && game.s.players[id]?.connected) signal(voice)
      lastHello = clock()
    }
    const peers = Object.values(presence.getPeerStates().value).filter(
      (p) => Date.now() - p.lastSeenAt < timeout,
    )
    const seen = new Set([id, ...peers.map((p) => p.value.id).filter(Boolean)])
    const players = game.s.players
    // One broadcast reaches everyone, including loading visitors. Fall back
    // to named poses for older builds and seats with missing presence.
    compactPoses =
      peers.every(({ value }) => value.pose1 === true) &&
      Object.values(players).every((p) => !p.connected || seen.has(p.id))
    const wall = clock()
    if (reopen) {
      // Never promote a visitor over a live elf, even if the coordinator has
      // disappeared. Existing seats can still take over below.
      if (peers.some(({ value }) => !value.checking && players[value.id]?.connected)) {
        reopen = undefined
      } else {
        // A lone visitor can finish the whole check behind the loader. If
        // several arrive together, elect only among ready visitors so a
        // stalled download cannot win the election and block everyone.
        const returning = new Set([...seen].filter((key) => players[key]))
        const remaining = reopen.poll(
          wall,
          id,
          returning.size ? returning : seen,
          loading && peers.length > 0,
        )
        if (loading || remaining) {
          waiting(reopen.mode, remaining)
          return
        }
        const decision = reopen
        reopen = undefined
        if (decision.mode === 'lobby') return openLobby()
        resumeCampaign(t, wall, seen, decision.protectedUntil)
      }
    }
    if (loading) return
    for (const key of Object.keys(players)) {
      if (seen.has(key)) missing.delete(key)
      else if (!missing.has(key)) {
        const until = !players[key].connected && heldUntil(handle.doc(), key)
        missing.set(key, until ? until - reservationMs : wall)
      }
    }
    // A live crew elects a successor by seat number, ahead of visitors.
    if (!seen.has(leader) && wall - since > timeout && wall - (missing.get(leader) ?? 0) > 600) {
      const candidate = Object.values(players)
        .filter((p) => seen.has(p.id) && p.connected)
        .sort((a, b) => a.i - b.i)[0]
      if (candidate?.id === id) leader = id
    }
    if (leader !== id) return
    // A join can time out while the admission is in flight. Only hold a new
    // seat once the guest acknowledges it (checking=false) or sends motion.
    for (const { value } of peers) {
      if (value.checking === false) unconfirmed.delete(value.id)
    }
    for (const [key, at] of missing) {
      if (wall - since < timeout) continue
      if (players[key]?.connected) {
        game.disconnect(key, t)
        reservationsChanged = true
      }
      if (unconfirmed.delete(key) || wall - at >= reservationMs) {
        game.leave(key, t)
        reservationsChanged = true
        // Presence retains a timed-out visitor for up to five seconds. A new
        // occupant must have contacted us since the seat actually opened.
        vacancyAt = Date.now()
        if (game.s.trial) delete game.s.trial.kits[key]
        missing.delete(key)
      }
    }
    for (const key of seen) {
      if (players[key]?.connected) continue
      const fresh = !players[key]
      if (fresh && Object.keys(players).length >= spawn.length) continue
      if (fresh && !peers.some((p) => p.value.id === key && p.lastSeenAt > vacancyAt)) continue
      game.join(key, t)
      if (fresh) unconfirmed.add(key)
      else reservationsChanged = true
      if (game.s.trial && fresh) drill.outfit(key)
      stream.refresh()
    }
  }

  socket.subscribe((status) => {
    if (status !== 'connected' && !dropped) {
      reopen = undefined
      commands.length = 0
      voice = undefined
      dropped = true
      if (joined) send('drop')
      else fail('Connection lost while joining')
    } else if (status === 'connected' && dropped) {
      since = clock()
      missing.clear()
      stream.refresh()
      dropped = false
      presence.broadcast('id', id)
      presence.broadcast('pose1', true)
      if (profile) presence.broadcast('profile', profile)
      const best = presence.getLocalState().best
      if (best) presence.broadcast('best', best)
      if (presence.getLocalState().tuningView) presence.broadcast('tuningView', null)
      if (joined) send('reconnect')
    }
  })
  function tick() {
    if (dropped) return
    const t = Math.max(game.s.now, now())
    // Reserve 16 disjoint blocks of 512 IDs per millisecond, one block per seat.
    const slot = game.s.players[id]?.i ?? 0
    game.s.serial = Math.max(game.s.serial, (t - 1577836800000) * 8192 + slot * 512)
    const before = beforeStep(game.s)
    membership(t)
    if (reopen) return
    if (loading) {
      if (!game.s.trial) waiting('joining')
      return
    }
    if (!game.s.players[id]?.connected) {
      if (!joined) waiting('joining')
      if (!refreshedAt) refreshedAt = clock()
      if (clock() - refreshedAt > 12000) {
        presence.stop()
        const full = Object.keys(game.s.players).length >= spawn.length
        throw Error(full ? 'Room full' : 'Join timed out')
      }
      return
    }
    refreshedAt = 0
    // Joining and disconnecting seats can advance the clock. Only enable
    // the coordinator's calendar once the entire crew is accounted for,
    // especially when the next morning fell during the outage.
    const promoted = leader === id && !game.coordinator
    if (promoted) {
      game.coordinator = true
      lastCheckIn = 0
      stream.refresh()
    }
    if (!joined) {
      joined = true
      presence.broadcast('checking', false)
      send('join', {
        roomId: handle.documentId,
        sessionId: id,
        practice: !!game.s.trial,
        openedLobby,
      })
      stream.refresh()
    }
    for (const m of commands.splice(0)) {
      if (m.type === 'profile' && (game.s.phase === 'waiting' || live(game.s))) {
        const next = readProfile(m.data)
        if (next) presence.broadcast('profile', (profile = next))
      }
      if (m.type === 'input') game.input(id, m.data, t)
      if (m.type === 'press') {
        const reason = game.press(id, m.data, t)
        if (reason) send('blocked', reason)
      }
      if (m.type === 'practice' && game.s.trial) {
        drill.command(id, m.data)
        game = drill.shift
        game.localSeat = id
        game.coordinator = leader === id
      }
    }
    game.step(t)
    // A room can host many games. Only the coordinator creates the shared run ID.
    // Keep the room link, seat IDs and browser analytics identity separate.
    const s = game.s
    if (game.coordinator && !s.runId && s.phase !== 'waiting' && s.drill !== 'ready') {
      s.runId = crypto.randomUUID()
      s.startCrew = s.dayCrew || online(s).length
    }
    // Resolving merged damage can create a final hit and a falling animal.
    // Include those events in this tick's motion packet.
    const edits = projection.changes(game)
    const packet = stream.frame(game, id, before)
    // Publish a handoff with its roster and remaining holds in one change.
    if (promoted) {
      edits.push((doc) => {
        doc.coordinator = id
      })
    }
    if (game.coordinator && !game.s.trial && legacyTuning) {
      legacyTuning = false
      edits.push(prepareTuning)
    }
    if (game.coordinator && reservationsChanged && !game.s.trial) {
      reservationsChanged = false
      const holds = Object.fromEntries(
        [...missing]
          .filter(([key]) => game.s.players[key]?.connected === false)
          .map(([key, at]) => [key, at + reservationMs]),
      )
      edits.push((doc) => {
        doc.reservedUntil = holds
      })
    }
    if (game.coordinator && !game.s.trial && clock() - lastCheckIn >= checkInMs) {
      lastCheckIn = clock()
      edits.push((doc) => {
        doc.activeAt = lastCheckIn
      })
    }
    if (edits.length)
      update((doc) => {
        for (const edit of edits) edit(doc)
      })
    if (packet?.pull?.saw) {
      if (sawClock?.leader !== leader)
        sawClock = { leader, sent: -Infinity, rtt: Infinity, offset: sawClock?.offset ?? offset }
      const local = gameClock()
      if (local - sawClock.sent >= (sawClock.rtt === Infinity ? 600 : 3000))
        packet.pull.sent = sawClock.sent = local
    }
    if (packet) handle.broadcast(compactPoses ? packMotion(packet) : packet)
    // Starting a shift replaces the player objects. Apply looks to the new
    // seats before their very first frame, independent of player order.
    // Victory records travel with presence, never in the saved campaign.
    if (presence.getLocalState().best && !victory(game.s)) presence.broadcast('best', null)
    dress(presence.getLocalState())
    for (const { value } of Object.values(presence.getPeerStates().value))
      if (value.id && value.id !== id) dress(value)
    // The local worker packs this view separately from network traffic.
    send('snap', game.s)
  }
  // Use a monotonic schedule rather than a 33 ms interval, which drifts
  // against the 30 Hz physics step. Bound catch-up after a suspended tab.
  const period = 1000 / tune.hz
  let due = performance.now()
  function pump() {
    try {
      tick()
    } catch (error) {
      fail(error)
      return
    }
    due += period
    if (performance.now() - due > 3 * period) due = performance.now() + period
    loop = setTimeout(pump, Math.max(0, due - performance.now()))
  }
  let loop = setTimeout(pump, 0)
  return {
    get game() {
      return game
    },
    roomId: handle.documentId,
    command(message: Command) {
      if (dropped) return
      if (message.type === 'best') {
        if (joined && victory(game.s) && game.s.stats[id] && message.data.round === game.s.round)
          presence.broadcast('best', message.data)
        return
      }
      if (message.type === 'tuningView') {
        if (joined && !game.s.trial) presence.broadcast('tuningView', message.data)
        return
      }
      if (message.type === 'tune') {
        // Between ticks, use the normal document change event so even the
        // author sees exactly the same projection as every other player.
        const edit = message.data
        if (joined && game.s.players[id]?.connected && !game.s.trial)
          void handle.change((doc) => editTuning(doc, edit)).catch(fail)
        return
      }
      if (message.type === 'voice') {
        const data = message.data
        if (data.kind === 'hello') voice = data
        if (voice?.session !== data.session) return
        if (data.kind === 'bye') voice = undefined
        if (joined && game.s.players[id]?.connected) signal(data)
        return
      }
      // Stamp each edge on this peer's game clock, before the 30 Hz
      // simulation batches inputs. The two partners can be on different ticks.
      if (
        message.type === 'press' &&
        (message.data.key === 'sawLeft' || message.data.key === 'sawRight')
      ) {
        message = { type: 'press', data: { ...message.data, sawAt: sawNow() } }
      }
      if (message.type === 'press' && message.data.key === 'e' && !message.data.horseUse) {
        const action = horsePress(game.s, id, message.data.yaw)
        if (action) message = { type: 'press', data: { ...message.data, ...action } }
      }
      commands.push(message)
    },
    async close() {
      clearTimeout(loop)
      presence.stop()
      await repo.shutdown()
    },
  }
}
