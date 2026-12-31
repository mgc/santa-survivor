// One in-memory relay, independent Automerge peers and no renderer. A seeded
// coordinator lets scenario tests skip a hike or a five-minute shift.
import { relay } from '../scripts/relay.ts'
import { openPeer, type Command } from '../src/coop/peer.ts'
import { Shift } from '../src/game/shift.ts'
import type { Action, Elf } from '../src/game/player.ts'
import type { World } from '../src/game/world.ts'
import { bearing, type Vec } from '../src/game/geometry.ts'

type Peer = Awaited<ReturnType<typeof openPeer>>
type Listener = (type: string, data?: unknown) => void

// Script an effect inside the tick so the production motion encoder observes it.
class Scene extends Shift {
  beforeStep?: () => void
  override step(now: number) {
    this.beforeStep?.()
    this.beforeStep = undefined
    super.step(now)
  }
}

export class Player {
  id: string
  peer!: Peer
  s!: World
  seq = 0
  clockSkew = 0
  blocked: string[] = []
  constructor(id: string) {
    this.id = id
  }
  get p() {
    return this.s.players[this.id]
  }
  send(key: Action['key'], extra: Partial<Action> = {}) {
    const data = { key, seq: ++this.seq, round: this.s.round, yaw: this.p.yaw, ...extra }
    // Send each edge twice to exercise sequence validation.
    this.peer.command({ type: 'press', data })
    this.peer.command({ type: 'press', data })
  }
}

export async function fixtures(seed = 628, audience?: string, mapSeed = 1) {
  const sync = await relay(0, audience)
  let bytes = 0
  sync.server.on('connection', (socket) =>
    socket.on('message', (data) => {
      if (!Array.isArray(data)) bytes += data.byteLength
    }),
  )
  const players = new Map<string, Player>()
  let offset = 0
  const clock = () => Date.now() + offset
  function coordinator() {
    const leader = [...players.values()].find((p) => p.peer.game.coordinator)
    if (!leader) throw Error('Waiting for coordinator')
    return leader.peer.game
  }
  async function disconnect(id: string) {
    const player = players.get(id)
    players.delete(id)
    await player?.peer.close()
  }
  return {
    url: sync.url,
    repo: sync.repo,
    get bytes() {
      return bytes
    },
    get sockets() {
      return [...sync.server.clients]
    },
    roomId: '',
    async join(
      id: string = crypto.randomUUID(),
      room?: string,
      notify?: Listener,
      prepared?: () => boolean,
      profile?: import('../src/game/profile.ts').Profile,
    ) {
      const player = new Player(id)
      let resolve!: () => void, reject!: (reason: Error) => void
      const ready = new Promise<void>((ok, fail) => {
        resolve = ok
        reject = fail
      })
      player.peer = await openPeer(
        { url: sync.url, id, room: room ?? this.roomId, practice: false, prepared, profile },
        (type, data) => {
          if (type === 'snap') {
            player.s = structuredClone(data as World)
            resolve()
          }
          if (type === 'blocked') player.blocked.push(String(data))
          if (type === 'error') reject(Error(String(data)))
          notify?.(type, data)
        },
        new Scene(seed, mapSeed),
        () => clock() + player.clockSkew,
      )
      players.set(id, player)
      this.roomId = player.peer.roomId
      try {
        await ready
        return player
      } catch (error) {
        await disconnect(id)
        throw error
      }
    },
    disconnect,
    command(id: string, message: Command) {
      players.get(id)?.peer.command(message)
    },
    get s() {
      return coordinator().s
    },
    get crew() {
      return Object.values(this.s.players).sort((a, b) => a.i - b.i)
    },
    advance(ms: number) {
      offset += ms
      coordinator().step(clock())
    },
    change(edit: (s: World, crew: Elf[]) => void) {
      const s = this.s
      const previous = [...s.enemies]
      edit(s, this.crew)
      // Damage counters remove a foe on other replicas. Simply discarding
      // its local pose would bring it back on the next document change.
      for (const e of previous) {
        if (!s.enemies.some((current) => current.id === e.id)) s.enemies.push({ ...e, hp: 0 })
      }
    },
    nextStep(edit: (s: World, crew: Elf[]) => void) {
      const game = coordinator()
      if (!(game instanceof Scene)) throw Error('Expected a staged campaign')
      game.beforeStep = () => this.change(edit)
    },
    pose(i: number, x: number, z: number, face: Vec | number = 0, iceSeed?: number) {
      const id = this.crew[i].id
      const yaw = typeof face === 'number' ? face : bearing({ x, z }, face)
      // Each peer owns its pose, so place the actor on its own simulation too.
      for (const { peer } of players.values()) {
        const p = peer.game.s.players[id]
        if (!p) continue
        Object.assign(p, { x, z, yaw, face: yaw, vx: 0, vz: 0 })
        if (iceSeed !== undefined) p.iceSeed = iceSeed
        const pad = peer.game.pads.get(id)
        if (pad) Object.assign(pad, { x: 0, z: 0, yaw })
      }
    },
    async close() {
      await Promise.all([...players.keys()].map(disconnect))
      await sync.close()
    },
  }
}
