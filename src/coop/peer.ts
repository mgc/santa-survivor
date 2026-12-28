import { Repo, Presence, isValidDocumentId } from '@automerge/automerge-repo'
import { MemoryStorageAdapter, SubductionBackend } from '@automerge/automerge-repo-subduction'
import { WebSocketNetworkAdapter } from '@automerge/automerge-repo-subduction-network-websocket'
import { Shift } from '../game/shift.ts'
import { practiceKits } from '../game/duel.ts'
import { Practice } from '../game/practice.ts'
import { tune } from '../game/rules.ts'
import { spawn } from '../game/yard.ts'
import type { Action, Input } from '../game/player.ts'
import { createDoc, type GameDoc, Projection } from './state.ts'
import { beforeStep, MotionStream, type Motion } from './motion.ts'

export type Join = {
  url: string
  room: string
  id: string
  practice: boolean
  packageUrl?: string
  preset?: { kit: 'bow' | 'shotgun'; foe: 'bear' | 'crows' }
}
export type Command =
  | { type: 'input'; data: Input }
  | { type: 'press'; data: Action }
  | { type: 'practice'; data: Parameters<Practice['command']>[1] }
const clock = () => Math.floor(performance.timeOrigin + performance.now())
const timeout = 5000

// One independent simulation, document replica and presence session per player.
// The worker owns the message port, while this module owns the network lifecycle.
export async function openPeer(
  { room, id, url, practice, packageUrl, preset }: Join,
  send: (type: string, data?: unknown) => void,
  game = new Shift(),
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
  const projection = new Projection(),
    stream = new MotionStream()
  let leader = initial.coordinator
  if (room) {
    if (initial.world.trial) game = drill.shift
    projection.read(game, initial, now(), true)
  } else projection.remember(game)
  game.localSeat = id
  game.coordinator = leader === id
  const presence = new Presence<{ id: string }>({ handle })
  const commands: Command[] = []
  const missing = new Map<string, number>()
  let since = clock(),
    joined = false,
    dropped = false,
    localWrite = false
  let pending: Motion[] = []
  let refreshedAt = 0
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
    leader = doc.coordinator
    game.coordinator = leader === id
    const previous = game.s.round
    projection.read(game, doc, Math.max(game.s.now, now()))
    stream.hydrate(game.s)
    if (previous !== game.s.round) {
      stream.refresh()
      for (const m of pending) stream.receive(game, m, leader)
      pending = []
    }
  })
  handle.on('ephemeral-message', ({ message }) => {
    const m = message as Motion
    if (!m || m.type !== 'motion' || m.id === id) return
    if (m.id === leader && m.time !== undefined) {
      const delta = m.time - gameClock()
      if (Math.abs(delta - offset) > 200) {
        offset = delta
        game.s.now = now()
      }
    }
    if (m.round > game.s.round) {
      if (pending.length < 60) pending.push(m)
    } else stream.receive(game, m, leader)
  })
  presence.on('snapshot', ({ state }) => {
    if (state.id) stream.forget(state.id)
    stream.refresh()
  })
  presence.start({ initialState: { id }, heartbeatMs: 1000, peerTtlMs: timeout })
  let lastHello = 0
  function membership(t: number) {
    if (clock() - lastHello > 2000) {
      presence.broadcast('id', id)
      lastHello = clock()
    }
    const seen = new Set([
      id,
      ...Object.values(presence.getPeerStates().value)
        .filter((p) => Date.now() - p.lastSeenAt < timeout)
        .map((p) => p.value.id)
        .filter(Boolean),
    ])
    const players = game.s.players
    for (const key of Object.keys(players)) {
      if (seen.has(key)) missing.delete(key)
      else if (!missing.has(key)) missing.set(key, clock())
    }
    // Only seated players can succeed a missing coordinator. Lowest occupied
    // seat wins; a fresh link alone cannot revive an abandoned game.
    if (
      !seen.has(leader) &&
      clock() - since > timeout &&
      clock() - (missing.get(leader) ?? 0) > 600
    ) {
      const candidate = Object.values(players)
        .filter((p) => seen.has(p.id) && p.connected)
        .sort((a, b) => a.i - b.i)[0]
      if (candidate?.id === id) {
        leader = id
        game.coordinator = true
        update((doc) => {
          doc.coordinator = id
        })
        stream.refresh()
      }
    }
    if (!game.coordinator) return
    for (const [key, at] of missing) {
      if (clock() - since < timeout) continue
      if (players[key]?.connected) game.disconnect(key, t)
      if (clock() - at > 60000) {
        game.leave(key, t)
        if (game.s.trial) delete game.s.trial.kits[key]
        missing.delete(key)
      }
    }
    for (const key of seen) {
      if (players[key]?.connected) continue
      if (!players[key] && Object.keys(players).length >= spawn.length) continue
      const fresh = !players[key]
      game.join(key, t)
      if (game.s.trial && fresh) drill.outfit(key)
      stream.refresh()
    }
  }

  socket.subscribe((status) => {
    if (status !== 'connected' && !dropped) {
      commands.length = 0
      dropped = true
      if (joined) send('drop')
    } else if (status === 'connected' && dropped) {
      since = clock()
      missing.clear()
      stream.refresh()
      dropped = false
      presence.broadcast('id', id)
      if (joined) send('reconnect')
    }
  })
  function tick() {
    if (dropped) return
    const t = Math.max(game.s.now, now())
    // Monotonic numeric IDs in a disjoint block per elf per millisecond.
    const slot = game.s.players[id]?.i ?? 0
    game.s.serial = Math.max(game.s.serial, (t - 1577836800000) * 4096 + slot * 512)
    const before = beforeStep(game.s)
    membership(t)
    if (!game.s.players[id]?.connected) {
      if (!refreshedAt) refreshedAt = clock()
      if (clock() - refreshedAt > 12000)
        throw Error(Object.keys(game.s.players).length >= 6 ? 'Room full' : 'Invite expired')
      return
    }
    refreshedAt = 0
    if (!joined) {
      joined = true
      send('join', { roomId: handle.documentId, sessionId: id })
      stream.refresh()
    }
    for (const m of commands.splice(0)) {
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
    // Resolving merged damage can create a final hit and a falling animal.
    // Include those events in this tick's motion packet.
    const edits = projection.changes(game)
    const packet = stream.frame(game, id, before)
    if (edits.length)
      update((doc) => {
        for (const edit of edits) edit(doc)
      })
    if (packet) handle.broadcast(packet)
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
      if (!dropped) commands.push(message)
    },
    async close() {
      clearTimeout(loop)
      presence.stop()
      await repo.shutdown()
    },
  }
}
