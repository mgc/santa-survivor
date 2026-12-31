import { carols, type Carol } from './carols.ts'
import type { HorseSlot } from './mounts.ts'
import { tune } from './rules.ts'
import { wornHat, type World } from './world.ts'
import { neutralAngle } from './bow.ts'
import type { SawDirection } from './cannon-body.ts'
import type { Swing } from './duel.ts'
import { dist, type Vec } from './geometry.ts'
import { doorstep, entry, indoors, porchReach } from './interior.ts'
import { isToy, type BeltItem, type Footwear, type Item } from './items.ts'
import { laterSpawn, spawn } from './yard.ts'
import type { TuningView } from './tuning.ts'
import { names, type Profile } from './profile.ts'

export { names }

export type Elf = Vec & {
  id: string
  i: number
  name: string
  profile?: Profile
  tuningView?: TuningView
  previousBest?: number
  // Leaves the lineup on first input. Shared with poses only, never a vote.
  roaming?: boolean
  connected: boolean
  ready: boolean
  // A reliable, per-seat choice. A late vote cannot count on a later day.
  sleepRound: number | null
  ack: number
  vx: number
  vz: number
  y: number // height above terrain, including stack / jump
  vy: number
  yaw: number
  face: number
  hand: Item | null
  pack: (BeltItem | null)[]
  armor: { id: number; kind: 'armor' } | null
  footwear: { id: number; kind: Footwear } | null
  hp: number
  on: string // id of lower elf, '' if on own feet
  sled: number // id of sled riding/pushing, 0 otherwise
  horse: 'front' | 'rear' | null // derived from the shared seating order
  pushing: boolean
  skiGlide: boolean
  iceSteps: number
  iceSeed: number | null
  underIcicle: { id: string; hitAt?: number } | null
  slip: { at: number; riseAt?: number; water?: Vec } | null
  iceExit: (Vec & { at: number }) | null
  // Short-lived gestures follow player motion. The mill validates each wave.
  activity?:
    | { at: number; kind: 'deliver' | 'work' | 'blocked' }
    | { at: number; kind: 'angel'; x: number; z: number; face: number }
    | { at: number; kind: 'slap'; victim: string }
    | { at: number; kind: 'wand'; item: number; job: number; started: number }
    | { at: number; kind: 'saw'; site: string; direction: SawDirection }
  useAt: number
  useCue: 'handle' | 'wisp' | 'wrap' | 'door' | 'bite' | 'freeze' | 'cook' | null
  swingAt: number
  hitAt: number
  trap: (Vec & { id: number; until: number }) | null
  revive: { id: string; at: number; hitAt: number; trapUntil?: number } | null
  knock: {
    id: number
    at: number
    from: Vec & { y: number }
    to: Vec
    cause?: 'fall' | 'dismount' | 'ram'
    ride?: 'skis' | 'sled'
  } | null
  impactAt: number
  aim: number
  melee: Swing | null
  guardAt: number
  guardItem: number
  dodgeAt: number
  dodgeYaw: number
  drawing: { at: number; item: number; crow?: number } | null
  playingRecorder: { at: number; item: number; carol?: Carol } | null
  angle: number
  shotPower: number
  fireAt: number
  swiftUntil: number
  jumpUntil: number
  strongUntil: number
  cocktailUntil: number
  quickUntil: number
  jamAt: number
  drinkAt: number
  drink: { id: number; round: number; at: number } | null
  tryOn: (Vec & { id: number; round: number; droppedAt: number }) | null
  bowRequest: { id: number; round: number; at: number; take: boolean } | null
  boostAt: number
  chopAt: number
  healAt: number
}

// A bite finishes after the corresponding item has left the hand.
export function lastBite(p: Elf) {
  return Math.max(
    p.swiftUntil - tune.popsicleMs,
    p.jumpUntil - tune.hotdogMs,
    p.strongUntil - tune.bearritoMs,
    p.cocktailUntil - tune.cocktailMs,
    p.quickUntil - tune.iceCreamMs,
    p.jamAt || -Infinity,
  )
}

export function capacity(p: Elf, s: World, now = s.now) {
  const base = p.strongUntil > now ? tune.strongCapacity : tune.capacity
  return base + (wornHat(s, p) === 'bearCrown' ? tune.crownCapacity : 0)
}

export function hasHighJump(p: Elf, s: World) {
  return p.jumpUntil > s.now || wornHat(s, p) === 'crowHat'
}

export function trapped(p: Elf, now: number) {
  return !!p.trap && p.trap.until > now
}

function canPlayRecorder(p: Elf, item: number) {
  return (
    p.connected &&
    !p.sleepRound &&
    p.hp > 0 &&
    !p.slip &&
    !p.pushing &&
    p.hand?.kind === 'recorder' &&
    item === p.hand.id
  )
}

export function playRecorder(p: Elf, item: number | undefined, now: number, carol?: Carol) {
  if (item === undefined || !canPlayRecorder(p, item)) p.playingRecorder = null
  else if (p.playingRecorder?.item !== item)
    p.playingRecorder = { at: now, item, carol: carol && carols.includes(carol) ? carol : carols[0] }
}

// A pose and its inventory change can arrive in either order in co-op.
export function playingRecorder(p: Elf) {
  return !!p.playingRecorder && canPlayRecorder(p, p.playingRecorder.item)
}

export function recorderLure(crew: Elf[], now: number) {
  return crew.find(
    (p) =>
      p.playingRecorder && now - p.playingRecorder.at >= tune.recorderDelay && playingRecorder(p),
  )
}

// Hold the exit pose and camera until the elf moves, turns or takes aim.
// A carried bow or building kit would otherwise point straight at the door.
export function facingOut(p: Vec & Partial<Elf>) {
  return (
    p.useCue === 'door' &&
    p.yaw === 0 &&
    p.face === Math.PI &&
    !p.drawing &&
    !p.vx &&
    !p.vz &&
    dist(p, doorstep) < porchReach
  )
}

// The cabin has its own coordinates. Sound crosses at the same door as enemies.
export function hearsRecorder(listener: Vec, musician: Vec) {
  const inside = indoors(musician)
  const distance =
    indoors(listener) === inside
      ? dist(listener, musician)
      : dist(listener, inside ? doorstep : entry) + dist(musician, inside ? entry : doorstep)
  return distance <= tune.recorderRadius
}

// The coordinator supplies the exact position where the jaws closed.
// A guest might have predicted several more steps by the time it arrives.
export function pin(p: Elf, trap: NonNullable<Elf['trap']>) {
  p.trap = trap
  stopAt(p, trap)
}

export function stopAt(p: Elf, spot: Vec) {
  p.skiGlide = false
  p.slip = null
  p.iceSteps = 0
  p.revive = null
  p.drawing = null
  p.playingRecorder = null
  p.x = spot.x
  p.z = spot.z
  p.vx = p.vz = p.y = p.vy = 0
  p.dodgeAt = p.guardAt = p.impactAt = 0
  p.melee = null
}

// Send the cue with the gesture. A peer's hand can change before the next
// frame, and actions with their own effects only need the animation here.
export function markUse(p: Elf, at: number, cue: Elf['useCue']) {
  p.useAt = at
  p.useCue = cue
}
export function pickupCue(item: Item | null): Elf['useCue'] {
  if (item?.kind === 'bundle' && item.items.at(-1) === 'wisp') return 'wisp'
  return isToy(item) && item.wrap ? 'wrap' : 'handle'
}

export type Control = Vec & {
  yaw: number
  angle?: number
  coast?: boolean
  recorder?: number
  carol?: Carol
}
export type Input = Control & { round: number; seq: number; useHeld?: boolean }
export const keys = [
  'ready',
  'solo',
  'restart',
  'difficulty',
  'campaign',
  'buy',
  'undo',
  'e',
  'f',
  'x',
  'jump',
  'snatch',
  'unstrap',
  'lift',
  'ride',
  'push',
  'equip',
  'draw',
  'loose',
  'lower',
  'click',
  'sawLeft',
  'sawRight',
  'guard',
  'dodge',
  'nameHorse',
  'unqueue',
  'queue',
  'craft',
  'store',
  'take',
  'cancel',
  'wrap',
] as const
export type HorseUse = 'tame' | 'ride' | 'dismount' | 'hitch' | 'unhitch'
export type Action = {
  key: (typeof keys)[number]
  horseUse?: HorseUse
  horseSlot?: HorseSlot
  sawAt?: number
  round: number
  seq: number
  yaw: number
  angle?: number
  choice?: string
  price?: number
  qty?: number
  id?: number
}

export function spawnYaw(at: Vec, day = 1) {
  // The right wing of the line is closer to the fir. Aim slightly
  // further right there so its gold star stays clear of the clock.
  const dx = at.x - spawn[0].x
  const focus = 2.91 + (day === 1 && dx > 0 ? 0.6 : 0.224) * dx
  return Math.atan2(focus - at.x, at.z + 6)
}

// The new shift owns its inventory, health and action timers. A player who
// was already out on the snow keeps just their motion through the handoff.
export function continueFromLobby(p: Elf, previous?: Elf) {
  if (!previous?.connected || !previous.roaming) return
  const { x, y, z, vx, vy, vz, face, yaw } = previous
  Object.assign(p, { x, y, z, vx, vy, vz, face, yaw })
}

export function newElf(i: number, id = String(i), day = 1): Elf {
  const at = day > 1 ? laterSpawn[i] : spawn[i]
  const yaw = spawnYaw(at, day)
  return {
    ...at,
    id,
    i,
    name: names[i],
    connected: true,
    ready: false,
    sleepRound: null,
    ack: 0,
    vx: 0,
    vz: 0,
    y: 0,
    vy: 0,
    yaw,
    face: yaw,
    hand: null,
    pack: [null, null, null],
    armor: null,
    footwear: null,
    hp: tune.maxHealth,
    on: '',
    sled: 0,
    horse: null,
    pushing: false,
    skiGlide: false,
    iceSteps: 0,
    iceSeed: null,
    underIcicle: null,
    slip: null,
    iceExit: null,
    useAt: 0,
    useCue: null,
    swingAt: 0,
    hitAt: 0,
    trap: null,
    revive: null,
    knock: null,
    impactAt: 0,
    aim: 0,
    melee: null,
    guardAt: 0,
    guardItem: 0,
    dodgeAt: 0,
    dodgeYaw: 0,
    angle: neutralAngle,
    drawing: null,
    playingRecorder: null,
    shotPower: 0,
    fireAt: 0,
    swiftUntil: 0,
    jumpUntil: 0,
    strongUntil: 0,
    cocktailUntil: 0,
    quickUntil: 0,
    jamAt: 0,
    drinkAt: 0,
    drink: null,
    tryOn: null,
    bowRequest: null,
    boostAt: 0,
    chopAt: 0,
    healAt: 0,
  }
}
