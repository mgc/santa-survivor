import { valley } from './terrain.ts'
import { defaultDays, type CampaignDays } from './campaign.ts'
import type { Arrow } from './bow.ts'
import type { Horse } from './horse.ts'
import type { BigPresent, Cannon, Saw } from './cannon-body.ts'
import type { Spread } from './shotgun.ts'
import type { AxeStroke, Timber } from './timber.ts'
import type { Vec } from './geometry.ts'
import type { Footing, IceHoles, Velocity } from './ice.ts'
import {
  emptyStock,
  type DefenseKind,
  type Finish,
  type Item,
  type Hat,
  type Product,
  type Stock,
  type Toy,
} from './items.ts'
import { newMachine, type Machine } from './machine.ts'
import { tune } from './rules.ts'
import type { Stats } from './stats.ts'
import type { Elf } from './player.ts'
import type { Design } from './designs.ts'
import type { Tuning } from './tuning.ts'
import type { Difficulty } from './difficulty.ts'
import type { Melee, PracticeKit, TrialKind } from './duel.ts'

export type Drop = Vec & {
  item: Item
  at: number
  from: Vec
  height?: number
  source?: string
  shard?: { index: number; hitAt?: number }
  thrown?: boolean
}
type Throw = Vec & {
  boosted?: true
  id: number
  owner: string
  from: Vec & { y: number }
  releaseAt: number
}
export type Grenade = Throw & { explodeAt: number }
export type Snowball = Throw & { landAt: number; vy: number }
export function projectiles(s: World): (Grenade | Snowball)[] {
  return s.snowballs.length ? [...s.grenades, ...s.snowballs] : s.grenades
}

export type Phase =
  | 'waiting'
  | 'working'
  | 'clearing'
  | 'tally'
  | 'snowflake'
  | 'siege'
  | 'vacation'
  | 'freedom'
  | 'defeat'
export type Weather = 'sun' | 'snow' | 'storm' | 'fog'
export type Order = { day: number; kind: Product; qty: number; done: number }
export type Delivery = Toy & {
  forDay: number
  present?: number
  stageIndex?: number
} // 0 = extra
export type Tally = {
  day: number
  made: number
  today: number
  target: number
  makeup: number
  extra: number
  fancy: number
  giftBonus: number
  bigPresentBonus?: number
  award: number
  earned: number
  missing: Order[]
  score: number
  bank: number
}
export type TableJob = {
  toy: Toy
  owner: string
  fastUntil?: number
  finish: number
  duration: number
}
export type Fold = TableJob & {
  wrap: Finish
  slot?: number
  lastBoost?: number
}
export type Sled = Vec & {
  id: number
  cargo: Item[]
  unloadedAt?: number
  crashAt?: number
  yaw: number
  turnRate?: number // radians per second, sent with the runner pose
  gliding?: boolean
  vx: number
  vz: number
  riders: string[]
  pusher: string
  hitched?: true | 'secondHorse'
}
export type EnemyKind = 'wolf' | 'bear' | 'minion' | 'santa'
export type Enemy = Vec & Footing & {
  id: number
  kind: EnemyKind
  raider?: boolean
  slide?: Velocity | null
  shove?: Velocity
  hp: number
  maxHp: number
  yaw: number
  hitAt: number
  hitBy?: string
  attack?: 'swing' | 'stomp' | 'coal'
  attackAt: number
  readyAt: number
  stunUntil: number
  attackPos: Vec
  mitten?: { at: number; by: string }
  quick?: boolean
  opening?: number
  recoil?: number
  resistedUntil?: number
}
// Once an enemy falls, only its final position and the motion into that
// pose survive. No health, collision, pursuit, targets or attack timers.
export type Corpse = Vec & {
  by?: string
  id: number
  kind: Exclude<EnemyKind, 'santa'>
  at: number
  yaw: number
  side: number
  dx: number
  dz: number
  chop?: Vec & {
    by: string
    round: number
    yaw: number
    weapon: 'axe' | 'sword'
  }
}
// One award per animal or pickup, including when two elves claim it together.
// Bear crowns in saved games have no kind. Keep the takeoff point after pickup.
export type Crown = Vec & { by: string; at: number; yaw: number; kind?: Hat }
export type Defense = Vec & {
  id: number
  kind: DefenseKind
  yaw: number
  hp: number
  fireAt: number
  hitAt: number
}
export type Barrel = Vec & {
  id: number
  explosive: true
  explodeAt?: number
  carrier?: string
  ignitedBy?: string
}
// A crow's position is a function of this leg and the room clock. IDs stay
// with their roost or Workbench approach, even when a flock loses a bird.
export type Crow = {
  id: number
  mode: 'perch' | 'rise' | 'circle' | 'dive' | 'return'
  orbit?: Vec & { player?: string }
  transit?: { from: Vec & { y: number }; viaDoor: number }
  epoch: number
  speed?: number
  start: number
  end: number
  aim?: Vec
  // Sideways clearance in metres on approach and on the way out.
  bend?: [number, number]
  mark?: Vec
  lockedAt?: number
  targetId?: string
  hitAt?: number
}
// Freeze the final wingbeat at impact. The landing is also the pickup spot.
export type FallenCrow = Vec & {
  by?: string
  kind: 'crow'
  id: number
  at: number
  flight: Crow
  duration: number
}
// Compact, immutable seed for both a spray and its eventual snow mark.
// Coordinates are centimetres, direction is in hundredths of a radian.
export type Spill = [
  id: number,
  at: number,
  x: number,
  z: number,
  height: number,
  angle: number,
  damage: number,
]
export type Flash = Vec & {
  at: number
  id: number
  kind:
    | 'blast'
    | 'cannon'
    | 'cannonHit'
    | 'cannonDrop'
    | 'snow'
    | 'fuse'
    | 'sweep'
    | 'stomp'
    | 'coal'
    | 'arrowHit'
    | 'bow'
    | 'shotgun'
    | 'turret'
    | 'hit'
    | 'revive'
    | 'down'
    | 'recorderSqueak'
    | 'wolfHowl'
    | 'wolfDeath'
    | 'guardHit'
    | 'wolfBite'
    | 'parry'
    | 'block'
    | 'wolfMiss'
    | 'miss'
    | 'glance'
    | 'teamSlap'
    | 'chop'
    | 'cut'
    | 'counter'
    | 'evade'
    | 'bearBite'
    | 'caw'
    | 'crowHit'
    | 'crowMiss'
    | 'crowDown'
    | 'icicle'
    | 'wood'
    | 'ore'
  from: Vec
  damage?: number
  shotPower?: number
  spread?: Spread
  timberId?: string
  barrelId?: number
  crowId?: number
  height?: number
  enemyKind?: EnemyKind
  enemyId?: number
  weapon?: Melee
  victimId?: string
}

// The room sends current state only. The private gameplay seed, future orders and
// player commands are not network state.
export type World = {
  trial?: {
    kind: TrialKind
    score: number
    divesCleared?: number
    goal: number
    kits: Record<string, PracticeKit>
  }
  drill?: 'ready' | 'live' | 'won' | 'lost'
  players: Record<string, Elf>
  stats: Record<string, Stats>
  defeated?: Elf[]
  difficulty: Difficulty
  days: CampaignDays
  mapSeed: number
  tuning?: Tuning
  // Pin the dusk window when the shift starts, even if the preset changes.
  shiftDuskMs?: number
  round: number
  // One opaque ID across every shift and coordinator handoff. Older rooms may lack it.
  runId?: string
  startCrew?: number
  restartRound?: number
  phase: Phase
  now: number
  started: number
  deadline: number
  // A defeat keeps its shift deadline for the final weather and scores.
  readyDeadline: number
  day: number
  dayCrew: number
  weather: Weather
  // Fractions of the shift, shared only for a fresh storm.
  stormTiming?: { onset: number; peak: number }
  // Only the last storm crosses dawn. Drift depth is derived from the shared clock.
  lastStormDay?: number
  // Fraction of the shift completed when a working crew was wiped out.
  stormAtDefeat?: number
  dusk: boolean
  // One dusk roll covers both gates. Zero means a quiet courtyard.
  gateWolves: number
  northWolfAt: number
  iceHoles: IceHoles
  serial: number
  patches: Record<string, number>
  timber: Record<string, Timber>
  axeStrokes: Record<number, AxeStroke>
  stock: Stock
  shelf: Item[]
  mill: Machine
  fold: Fold | null
  tying: TableJob | null
  orders: Order[]
  made: number
  parked: Delivery[]
  dropped: Drop[]
  recorderHunt: { player: string; wolf: number } | null
  delivered: number
  score: number
  bank: number
  cabinBellAt: number
  bedtime: boolean
  tally: Tally | null
  owned: Design[]
  chosen: Partial<Record<Design, string>>
  // Paid quotes survive live price changes until tonight's vote settles.
  chosenPrices: Partial<Record<Design, number>>
  sleds: Sled[]
  horse: Horse | null
  secondHorse?: Horse
  cannon: Cannon | null
  presents: Record<number, BigPresent>
  // Keep the existing document key. Older orders are all big presents.
  presentCrafts: Record<
    string,
    { at: number; round: number; qty: number; kind?: 'bigPresent' | 'saw' }
  >
  saws: Record<number, Saw>
  enemies: Enemy[]
  crowns: Record<string, Crown>
  corpses: (Corpse | FallenCrow)[]
  crows: Crow[]
  // A pending visit expires at the bell. A launched flock spends the
  // campaign's one encounter, even if the crew flees immediately.
  benchRaid: 'quiet' | 'pending' | 'spent'
  defenses: Defense[]
  barrels: Barrel[]
  arrows: Record<number, Arrow>
  grenades: Grenade[]
  snowballs: Snowball[]
  blood: Spill[]
  flashes: Flash[]
  retreat: number
}

export function newWorld(
  round = 0,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = defaultDays(difficulty),
): World {
  return {
    round,
    mapSeed: valley.seed,
    players: {},
    stats: {},
    difficulty,
    days,
    phase: 'waiting',
    now: 0,
    started: 0,
    deadline: 0,
    readyDeadline: 0,
    day: 1,
    dayCrew: 0,
    weather: 'sun',
    dusk: false,
    northWolfAt: 0,
    gateWolves: 0,
    iceHoles: {},
    serial: 0,
    patches: {},
    timber: {},
    axeStrokes: {},
    stock: emptyStock(),
    shelf: [],
    mill: newMachine(),
    fold: null,
    tying: null,
    orders: [],
    made: 0,
    parked: [],
    dropped: [],
    recorderHunt: null,
    delivered: 0,
    score: 0,
    bank: 0,
    cabinBellAt: 0,
    bedtime: false,
    tally: null,
    owned: ['basic', 'wooden', 'axe'],
    chosen: {},
    chosenPrices: {},
    sleds: [],
    horse: null,
    cannon: null,
    presents: {},
    presentCrafts: {},
    saws: {},
    enemies: [],
    crowns: {},
    corpses: [],
    crows: [],
    benchRaid: 'quiet',
    defenses: [],
    barrels: [],
    arrows: {},
    grenades: [],
    snowballs: [],
    blood: [],
    flashes: [],
    retreat: 0,
  }
}
export function online(s: World) {
  return Object.values(s.players).filter((p) => p.connected)
}
export function recordFall(s: World, body: Corpse | FallenCrow) {
  // A long siege can fill the history with guards. Retire the oldest
  // of those before removing wildlife the crew can still harvest.
  if (s.corpses.length >= tune.maxCorpses) {
    const guard = s.corpses.findIndex((b) => b.kind === 'minion')
    s.corpses.splice(Math.max(0, guard), 1)
  }
  s.corpses.push(body)
}
export function crownFor(s: Pick<World, 'crowns'>, p: Pick<Elf, 'id'>) {
  // A new trophy replaces whichever hat the elf was wearing.
  let latest: Crown | undefined
  for (const id in s.crowns) {
    const crown = s.crowns[id]
    if (crown.by === p.id && (!latest || crown.at > latest.at)) latest = crown
  }
  return latest
}
export function wornHat(s: Pick<World, 'crowns'>, p: Pick<Elf, 'id'>): Hat | undefined {
  const award = crownFor(s, p)
  return award && (award.kind ?? 'bearCrown')
}
export function healthScale(s: Pick<World, 'crowns'>, p: Pick<Elf, 'id'>) {
  return wornHat(s, p) === 'wolfHat' ? tune.wolfHealth : 1
}
export function maxHealth(s: World, p: Elf) {
  return tune.maxHealth * healthScale(s, p)
}
export function live(s: World) {
  return (
    (s.phase === 'working' || s.phase === 'clearing' || s.phase === 'siege') &&
    (!s.drill || s.drill === 'live')
  )
}
export function victory(s: World) {
  return s.phase === 'vacation' || s.phase === 'freedom'
}
export function ended(s: World) {
  return victory(s) || s.phase === 'defeat'
}
export function canRestart(s: World) {
  return !s.drill && s.phase !== 'waiting' && !ended(s)
}
