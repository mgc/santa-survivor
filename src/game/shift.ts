import { random } from '../random.ts'
import { wispSites } from './wisps.ts'
import {
  duskDuration,
  defaultDays,
  isCampaignDays,
  shiftDuration,
  stormTiming,
  weatherAtDawn,
  type CampaignDays,
} from './campaign.ts'
import { indoors, onExitMat } from './interior.ts'
import { carried, isSaw, newCannon, seatCrew } from './cannon-body.ts'
import { requestCannon, requestPresent, settleLoads } from './cannon.ts'
import { hidePresent } from './big-present.ts'
import { letGo, moveLoad, parkPresents, resetLoads } from './carry.ts'
import { requestSaw } from './saw.ts'
import { advanceCannonball } from './cannon-fire.ts'
import { keepCarcasses, settleChops } from './carcasses.ts'
import { dropWearable, loseSkis, settleWearable, unstrap } from './wearables.ts'
import {
  bufferTime,
  dodgeDelay,
  dodging,
  guarding,
  guardDelay,
  locked,
  melee,
  mittenDelay,
  swings,
  combatNear,
} from './duel.ts'
import { minAngle, maxAngle, trackCrow } from './bow.ts'
import { Felling } from './felling.ts'
import { breakIce } from './ice-rescue.ts'
import { ice, occupiedHole } from './ice.ts'
import { throughDay } from './snowpack.ts'
import { SnowPaths } from './snow-paths.ts'
import { angle, clamp, diff, type Vec } from './geometry.ts'
import {
  crossThreshold,
  facingBows,
  settleDrink,
  stationAt,
  target,
  updateRevive,
  use,
} from './interaction.ts'
import { above, board, lift, lower, moveSleds, release, syncStacks } from './hauling.ts'
import { horseSlots, unnamedHorse, type HorseSlot } from './mounts.ts'
import { secondPasture } from './pasture.ts'
import { moveHorse, newHorse, requestHorse, resetHorse, seatHorse, settleHorse } from './horse.ts'
import { limitBundle, spawnBarrel } from './drops.ts'
import {
  boost,
  cancel,
  craft,
  delayJobs,
  settleLoadCrafts,
  settleBow,
  pauseJobs,
  finishJobs,
  updateWand,
  fold,
  queue,
  start,
} from './machine.ts'
import { syncBarrels, drop, equip, recover, releaseHand, snatch, store, take } from './inventory.ts'
import { edit, commit, refundInvalidChoices } from './designs.ts'
import { rulesFor } from './tuning.ts'
import { isDifficulty, type Difficulty } from './difficulty.ts'
import { walk } from './movement.ts'
import { Impacts } from './impacts.ts'
import { canMakeSnowAngel, continueSnowAngel, snowAngel } from './snow-angel.ts'
import { weapons } from './items.ts'
import {
  continueFromLobby,
  hasHighJump,
  newElf,
  keys,
  playRecorder,
  playingRecorder,
  trapped,
  type Action,
  type Input,
  type Elf,
} from './player.ts'
import { tune } from './rules.ts'
import { impact, slapTarget, swing } from './slap.ts'
import { arrive, Battle, cancelAttacks, gateRolls, northRaid, squareThreats, wildlife } from './combat.ts'
import { Flock } from './crows.ts'
import {
  detonate,
  detonateDue,
  advanceSnowballs,
  advanceArrows,
  crashSkis,
  crashSled,
  knockDown,
  fire,
  flash,
  hurt,
  hurtRider,
  settleIcicle,
  walkUnderIce,
  readyAt,
  meleeNear,
  contact,
  isToolWeapon,
  shotTargets,
} from './damage.ts'
import { offer, orderChange, orderRolls, stockYard } from './planner.ts'
import { settle, wispMissing } from './orders.ts'
import { register, SledRides } from './stats.ts'
import {
  canRestart,
  live,
  ended,
  maxHealth,
  newWorld,
  online,
  type Phase,
  type World,
} from './world.ts'
import { patches, quarryBarrels, selectValley, spawn } from './yard.ts'
import { randomMapSeed } from './map-seed.ts'

type Pad = Input & {
  at: number
  latest: number
  queued?: { item: number; at: number; yaw: number } | { slap: number | string | null; at: number }
  pending?: number
  victim?: number | string
  lobbyHitAt?: number
}
function pad(round: number, yaw = 0): Pad {
  return { round, seq: 0, x: 0, z: 0, yaw, at: 0, latest: 0 }
}

// A disconnected elf can still return to revive the crew until the seat expires.
function allDown(crew: Elf[]) {
  return crew.some((p) => p.connected) && crew.every((p) => p.hp === 0)
}

export class Shift {
  // In co-op each worker advances only its own elf. The elected worker
  // additionally runs the calendar, jobs, fuses, empty sleds and creatures.
  localSeat?: string
  coordinator = true
  private hoofprints: Record<HorseSlot, Vec[]> = { horse: [], secondHorse: [] }
  attach(id: string, held?: Pad) {
    const p = this.s.players[id]
    if (!p) return
    // Reattaching a seat must not replay the previous session's last hit.
    if (this.s.phase === 'waiting') delete p.activity
    const next = pad(this.s.round, p.yaw)
    // Keep steering until the first input of day one arrives. Retain its
    // original expiry and discard queued actions and sequence numbers.
    if (held && this.s.now - held.at <= tune.inputTimeout) {
      next.x = held.x
      next.z = held.z
      next.at = held.at
    }
    this.pads.set(id, next)
  }
  resumeCalendar(frozenAt: number, waveAt: number) {
    this.frozenAt = frozenAt
    this.battle.waveAt = waveAt
  }
  calendar() {
    return { frozenAt: this.frozenAt, waveAt: this.battle.waveAt }
  }
  slapEnabled = tune.slap
  s: World
  pads = new Map<string, Pad>()
  private seed: number
  private orderRoll: () => number
  private gateRoll: () => number
  private frozenAt = 0
  private battle = new Battle()
  private arrowTimes = new Map<number, number>()
  private sweptAt = 0
  private felling = new Felling()
  private rides = new SledRides()
  readonly paths = new SnowPaths()
  private flock: Flock

  constructor(seed = Math.floor(Math.random() * 4294967296), mapSeed = randomMapSeed()) {
    selectValley(mapSeed)
    this.s = newWorld()
    this.seed = seed >>> 0
    this.orderRoll = orderRolls(this.seed)
    this.gateRoll = gateRolls(this.seed)
    this.flock = new Flock(this.seed)
    stockYard(this.s, 2)
  }
  private random = () => {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  join(id: string, now = this.s.now) {
    this.advance(now)
    const s = this.s
    if (!id || Object.hasOwn(Object.prototype, id) || this.pads.has(id))
      throw new Error('Invalid seat')
    if (s.phase === 'waiting' && !online(s).length) s.started = s.now
    let p = s.players[id]
    if (!p) {
      const i = spawn.findIndex((_, j) => !Object.values(s.players).some((q) => q.i === j))
      if (i < 0) throw new Error('No free elf slot')
      p = s.players[id] = newElf(i, id, s.day)
    }
    p.connected = true
    p.ready = false
    p.ack = 0
    this.attach(id)
    if (canRestart(s)) register(s, p)
    if (s.phase === 'snowflake' || s.phase === 'waiting' || ended(s)) this.checkReady()
    return p
  }
  disconnect(id: string, now: number) {
    this.advance(now)
    const s = this.s,
      p = s.players[id]
    if (!p?.connected) return
    this.pads.delete(id)
    p.playingRecorder = null
    p.drawing = null
    p.connected = p.ready = false
    p.sleepRound = null
    p.drink = null
    p.tryOn = null
    p.bowRequest = null
    if (this.coordinator) letGo(s, id)
    p.revive = null
    p.melee = null
    p.impactAt = 0
    if (!ended(s)) releaseHand(s, p)
    if (live(s)) {
      release(s, p)
      this.rides.sample(s, this.coordinator)
    }
    this.checkReady()
    this.outcome()
    if (this.coordinator && this.everyoneAsleep()) this.closeWorkshop()
  }
  leave(id: string, now: number) {
    this.disconnect(id, now)
    const s = this.s,
      p = s.players[id]
    if (!p) return
    // Return the absent elf’s inventory in place, including during a vote.
    releaseHand(s, p)
    for (const item of p.pack) if (item) drop(s, p, item)
    if (p.footwear) dropWearable(s, p, p.footwear)
    if (p.armor) dropWearable(s, p, p.armor)
    const hole = occupiedHole(s, id)
    if (hole) hole.victim = ''
    delete s.players[id]
    // A seat that expires may have been the last possible rescuer.
    this.outcome()
  }

  private phase(name: Phase, deadline = 0) {
    const s = this.s
    if (live(s)) this.rides.sample(s, this.coordinator, true)
    if (s.phase === 'siege' || name === 'defeat') cancelAttacks(s)
    // A projectile still in flight at the bell cannot hit a fresh spawn.
    s.grenades.length = 0
    s.snowballs.length = 0
    s.arrows = {}
    resetLoads(s)
    resetHorse(s)
    for (const slot of horseSlots) this.hoofprints[slot].length = 0
    this.arrowTimes.clear()
    s.phase = name
    if (name !== 'tally') s.bedtime = false
    s.started = s.now
    s.deadline = deadline
    s.readyDeadline = 0
    s.round++
    delete s.restartRound
    for (const p of Object.values(s.players)) {
      p.ready = false
      p.sleepRound = null
      p.drawing = null
      p.playingRecorder = null
      delete p.activity
      p.revive = null
      p.drink = null
      p.tryOn = null
      p.bowRequest = null
      p.slip = null
      p.iceSteps = 0
      p.ack = 0
      p.melee = null
      p.impactAt = p.vx = p.vz = 0
      if (p.connected) this.pads.set(p.id, pad(s.round, p.yaw))
    }
  }
  private readyToProceed(crew: Elf[]) {
    const s = this.s
    const lobby = s.phase === 'waiting'
    const dream = s.phase === 'snowflake'
    const timer = dream ? 'deadline' : 'readyDeadline'
    const waiting = crew.filter((p) => !p.ready).length
    // A solo start still needs confirmation. A solo replay or purchase takes one vote.
    if (!waiting && crew.length >= (lobby ? 2 : 1)) return true
    if (waiting !== 1 || crew.length < (lobby ? 5 : 2)) {
      s[timer] = 0
      return false
    }
    // Only one elf is still deciding. Share a deadline so settings edits,
    // design changes and coordinator handoffs cannot extend the countdown.
    const start = lobby
      ? Math.max(s.started + tune.lobbyWait, s.now)
      : s.now + (dream ? 0 : tune.replayWait)
    s[timer] ||= start + tune.dawnCountdown
    return s.now >= s[timer]
  }
  private checkReady() {
    if (!this.coordinator) return
    const s = this.s,
      crew = online(s)
    if ((s.restartRound === s.round && canRestart(s)) || (ended(s) && this.readyToProceed(crew))) {
      this.resetCampaign(crew.length, randomMapSeed(s.mapSeed))
      this.phase('waiting')
      return
    }
    if (s.phase === 'snowflake') {
      refundInvalidChoices(s)
      if (!this.readyToProceed(crew)) return
      commit(s)
      this.morning()
      return
    }
    if (s.phase === 'waiting' && this.readyToProceed(crew)) this.startGame(crew.length)
  }
  private resetCampaign(
    crewSize: number,
    mapSeed: number,
    difficulty?: Difficulty,
    days?: CampaignDays,
  ) {
    const s = this.s
    selectValley(mapSeed)
    const fresh = (this.s = newWorld(s.round, difficulty, days))
    if (this.localSeat) fresh.serial = s.serial
    fresh.now = s.now
    if (s.tuning) fresh.tuning = s.tuning
    for (const [id, p] of Object.entries(s.players))
      fresh.players[id] = { ...newElf(p.i, id), connected: p.connected }
    stockYard(fresh, crewSize)
    this.resumeCalendar(0, 0)
  }
  private startGame(crewSize: number) {
    const lobby = this.s
    const held = new Map(this.pads)
    this.resetCampaign(crewSize, lobby.mapSeed, lobby.difficulty, lobby.days)
    this.morning(true)
    for (const p of Object.values(this.s.players)) {
      if (p.connected) register(this.s, p)
      continueFromLobby(p, lobby.players[p.id])
      if (p.connected) this.attach(p.id, held.get(p.id))
    }
  }

  private stand() {
    const s = this.s
    s.iceHoles = {}
    // A fuse burns only during play, including when the next phase is the siege.
    if (this.frozenAt)
      for (const b of s.barrels) if (b.explodeAt !== undefined) b.explodeAt += s.now - this.frozenAt
    for (const p of Object.values(s.players)) {
      p.strongUntil = 0
      limitBundle(s, p)
      const { hand, pack, armor, footwear, connected } = p
      Object.assign(p, newElf(p.i, p.id, s.day), {
        hand,
        pack,
        armor,
        footwear,
        connected,
        hp: maxHealth(s, p),
      })
      if (p.connected) this.pads.set(p.id, pad(s.round, p.yaw))
    }
    for (const sled of s.sleds) {
      sled.riders = []
      sled.pusher = ''
      sled.vx = sled.vz = sled.turnRate = 0
      sled.gliding = false
    }
    syncBarrels(s)
    s.flashes = []
    this.battle = new Battle()
  }
  private morning(first = false) {
    const s = this.s
    if (!first) {
      if (s.weather === 'storm') s.lastStormDay = s.day
      keepCarcasses(s)
      s.day++
      delayJobs(s, s.now - this.frozenAt)
      s.weather = weatherAtDawn(s.day, this.random())
    } else {
      s.cannon = newCannon()
      for (const pos of [{ x: -19, z: 4 }, { x: 20, z: 7.5 }, ...quarryBarrels]) spawnBarrel(s, pos)
    }
    s.dusk = false
    s.gateWolves = 0
    s.northWolfAt = 0
    s.blood = []
    s.tally = null
    s.made = 0
    s.parked = []
    // The number at the bell that starts the shift sets both orders and
    // danger. An invitation stays useful without moving today's goalposts.
    s.dayCrew = online(s).length
    if (s.day >= 3 && !s.horse) s.horse = newHorse(s.now)
    s.crows = this.flock.dawn(s.day, s)
    const rules = rulesFor(s)
    s.shiftDuskMs = rules.duskSeconds * 1000
    const duration = shiftDuration(s.days, rules)
    // Fork the dawn roll so storm timing never shifts orders, wildlife or later weather.
    if (s.weather === 'storm' && s.lastStormDay !== s.day - 1)
      s.stormTiming = stormTiming(duration, random(this.seed ^ 0x9e3779b9))
    else delete s.stormTiming
    this.phase('working', s.now + duration)
    this.stand()
    if (s.day === 4 && !s.secondHorse) {
      const spot = secondPasture(s)
      if (spot) s.secondHorse = newHorse(s.now, spot)
    }
    recover(s)
    start(s)
    const change = orderChange(s.day, rules, this.orderRoll)
    s.orders.push(...offer(s, this.random, s.dayCrew, change))
    if (first) hidePresent(s)
  }
  private dusk() {
    const s = this.s
    s.dusk = true
    const n = Math.max(wispMissing(s) + 1, s.dayCrew, rulesFor(s).minWisps)
    // Favor the approach from the trail but leave room for a deeper light.
    const wisps = wispSites
      .map((p) => ({ p, rank: p.z + this.random() * 9 }))
      .sort((a, b) => b.rank - a.rank)
    for (const { p } of wisps.slice(0, n)) s.patches[p.id] = 1
    wildlife(s, this.random, this.gateRoll)
  }
  private everyoneAsleep(crew = online(this.s)) {
    const s = this.s
    return (
      s.phase === 'working' &&
      s.day < s.days &&
      crew.length > 0 &&
      crew.every((p) => p.hp > 0 && p.sleepRound === s.round)
    )
  }
  private closeWorkshop() {
    const s = this.s
    if (s.phase !== 'working') return
    // Per-seat votes can arrive in any order, including while an enemy
    // crosses the gate. Only the coordinator commits an early settlement.
    const blocked = squareThreats(s).length > 0
    s.bedtime = s.now < s.deadline && !blocked && this.everyoneAsleep()
    if (s.now < s.deadline && !s.bedtime) return
    for (const patch of patches) if (patch.starter || patch.item === 'wisp') s.patches[patch.id] = 0
    pauseJobs(s, Math.min(s.now, s.deadline))
    if (blocked) {
      // Park undelivered presents and free both carriers to fight.
      parkPresents(s)
      // Keep the same round, active attacks, player poses and projectiles.
      // The bell still cuts off work, even if the fight takes a long time.
      for (const p of Object.values(s.players)) p.sleepRound = null
      s.phase = 'clearing'
      return
    }
    this.collect()
  }
  private collect() {
    const s = this.s
    for (const p of Object.values(s.players)) release(s, p)
    s.enemies = []
    s.crows = []
    if (s.benchRaid === 'pending') s.benchRaid = 'quiet'
    settle(s)
    s.parked = []
    // Fuses kept burning while the workshop was closed. Only mill and
    // wrapping timers need the extra pause between the bell and safety.
    if (s.phase === 'clearing') {
      s.bedtime = false // Ignore bed requests still in flight at the bell.
      delayJobs(s, s.now - s.deadline)
      this.frozenAt = s.now
    } else this.frozenAt = Math.min(s.now, s.deadline)
    this.phase('tally', s.now + (s.day === s.days ? tune.lastTally : tune.tally))
    // Settle immediately. Leave the full tally and all its beats after the blackout.
    if (s.bedtime) {
      s.started += tune.bedtimeMs
      s.deadline += tune.bedtimeMs
    }
  }
  private afterTally() {
    const s = this.s
    if (s.day === s.days) {
      if (!s.tally!.missing.length) this.phase('vacation')
      else {
        this.phase('siege')
        this.stand()
        arrive(s, this.gateRoll)
        this.battle.waveAt = s.now + 14_000
      }
    } else if (s.bank > 0) this.phase('snowflake')
    else this.morning()
  }
  protected outcome() {
    if (!this.coordinator) return
    const s = this.s
    if (!live(s)) return
    const crew = Object.values(s.players)
    if (allDown(crew)) {
      // Finish the solo plunge in the chase camera before cutting to defeat.
      const hole = crew.length === 1 && occupiedHole(s, crew[0].id)
      if (hole && s.now - hole.at < ice.plungeTime) return
      // Preserve the fallen crew and the time of day, even if seats are
      // released or reused before the group starts the next game.
      s.defeated = structuredClone(crew)
      for (const p of s.defeated) {
        p.vx = p.vz = p.vy = p.y = 0
        p.on = ''
        p.sled = 0
        p.horse = null
        p.pushing = false
      }
      // The defeat camera keeps looking at this same bank. Capture
      // the storm before phase() repurposes the shift's start time.
      if (s.phase === 'working' && s.weather === 'storm') s.stormAtDefeat = throughDay(s, s.now)
      this.phase('defeat', s.phase === 'siege' ? 0 : s.deadline)
    } else if (s.phase === 'clearing') {
      if (!squareThreats(s).length) this.collect()
    } else if (
      s.phase === 'siege' &&
      s.enemies.some((e) => e.kind === 'santa' && e.hp <= s.retreat)
    )
      this.phase('freedom')
  }

  advance(now: number) {
    const s = this.s
    if (!Number.isFinite(now) || now < s.now) return
    const previous = s.now
    s.now = now
    // Keep any final blow visible until its normal short expiry.
    if (s.flashes.length)
      s.flashes = s.flashes.filter((f) => now - f.at < 700).slice(-tune.maxFlashes)
    if (this.coordinator && s.phase === 'tally' && now >= s.deadline) {
      this.afterTally()
      return
    }
    if (s.phase === 'snowflake' || ended(s)) {
      this.checkReady()
      return
    }
    if (s.phase === 'waiting') {
      this.checkReady()
      if (this.s !== s) return
      // Each attacker checks contact. Only the coordinator applies damage,
      // once per hit even when the same pose is broadcast again.
      for (const [id, u] of this.pads) {
        const p = s.players[id]
        if (!this.localSeat || this.localSeat === id) {
          if (p.impactAt && now >= p.impactAt) impact(p, u.victim, s)
          const next = u.queued
          if (next && 'slap' in next && now >= next.at) {
            u.queued = undefined
            if (
              this.slapEnabled &&
              p.hp &&
              !p.slip &&
              !p.impactAt &&
              now - next.at <= tune.inputTimeout
            )
              u.victim = swing(p, s, next.slap)
          }
        }
        const hit = p.activity
        if (hit?.kind !== 'slap' || hit.at <= (u.lobbyHitAt ?? 0)) continue
        u.lobbyHitAt = hit.at
        const friend = s.players[hit.victim]
        if (this.coordinator && p.hp && friend && friend !== p) {
          // Give the document and the fast motion packet the same contact
          // time. The arriving health update must not replay the reaction.
          const at = Math.max(friend.hitAt, hit.at)
          if (hurt(s, friend, tune.lobbySlapDamage, p, false)) friend.hitAt = at
        }
      }
      return
    }
    if (!live(s)) return
    if (this.coordinator && s.horse && (s.phase !== 'working' || now < s.deadline)) settleHorse(s)
    if (this.coordinator && s.cannon) {
      advanceCannonball(s, this.sweptAt)
      this.sweptAt = now
    }
    if (this.coordinator && (s.phase !== 'working' || now < s.deadline)) {
      settleChops(s)
      settleLoadCrafts(s)
      settleLoads(s)
    }
    if (this.coordinator) advanceArrows(s, this.arrowTimes)
    if (this.coordinator) this.felling.advance(s, s.phase === 'working' && now >= s.deadline)
    if (this.coordinator && (s.barrels.length || s.grenades.length)) detonateDue(s)
    if (this.coordinator && s.snowballs.length) advanceSnowballs(s, previous)
    const players = online(s)
    if (this.coordinator) {
      for (const p of players) if (p.underIcicle?.hitAt) settleIcicle(s, p)
    }
    if (this.coordinator && s.phase === 'working') {
      // A last-second wipeout takes precedence over the bell, even if
      // the solo plunge is still playing.
      if ((now >= s.deadline || s.bedtime) && allDown(Object.values(s.players))) {
        this.outcome()
        return
      }
      updateWand(s)
      finishJobs(s, now)
      if (now >= s.deadline || s.bedtime || this.everyoneAsleep(players)) {
        this.closeWorkshop()
        if (s.phase !== 'working') return
      }
      if (!s.dusk && s.deadline - now <= duskDuration(s.days, s)) this.dusk()
      if (s.deadline - now <= duskDuration(s.days, s) / 2) northRaid(s)
    }
    for (const p of players) {
      if (this.coordinator && p.drink) settleDrink(s, p)
      if (this.coordinator && p.tryOn) settleWearable(s, p)
      if (this.coordinator && p.bowRequest) settleBow(s, p)
      if (this.localSeat && this.localSeat !== p.id) continue
      limitBundle(s, p)
      const u = this.pads.get(p.id)
      if (!u) continue
      if (p.revive) {
        if (now - Math.max(p.revive.at, u.at) > tune.inputTimeout) p.revive = null
        else updateRevive(p, s)
      }
      if (!p.hp || p.drawing?.item !== p.hand?.id) p.drawing = null
      if (now - u.at > tune.inputTimeout || !playingRecorder(p)) p.playingRecorder = null
      const m = p.melee
      if (!p.hp || p.slip || trapped(p, now) || (m && m.item !== p.hand?.id)) {
        p.melee = null
        u.queued = undefined
        u.pending = undefined
      } else if (m && u.pending === m.at) {
        const left = m.at + swings[m.kind].contact - now
        if (left > 85) {
          m.aim = p.aim = diff(m.aim + clamp(diff(p.yaw, m.aim), -0.11, 0.11), 0)
        }
        if (left <= 0) {
          u.pending = undefined
          contact(s, p, m.kind, this.coordinator)
        }
      }
      const next = u.queued
      if (next && now >= next.at) {
        u.queued = undefined
        if ('slap' in next) {
          // A follow-up is only for the enemy targeted on the early tap.
          if (
            this.slapEnabled &&
            p.hp &&
            !p.impactAt &&
            !locked(p, now) &&
            !dodging(p, now) &&
            !guarding(p, now)
          )
            u.victim = swing(p, s, next.slap)
        } else if (
          p.hp &&
          p.hand?.id === next.item &&
          melee(p.hand.kind) &&
          meleeNear(s, { ...p, yaw: next.yaw }, p.hand.kind) &&
          !p.impactAt &&
          !dodging(p, now) &&
          !guarding(p, now)
        ) {
          p.yaw = next.yaw
          fire(s, p, p.hand.kind, this.coordinator)
          u.pending = p.melee?.at
        }
      }
      if (p.impactAt && now >= p.impactAt) impact(p, u.victim, s, this.coordinator)
    }
    this.outcome()
  }

  private accept(id: string, m: Input | Action) {
    const u = this.pads.get(id)
    if (
      !u ||
      !m ||
      typeof m !== 'object' ||
      m.round !== this.s.round ||
      !Number.isSafeInteger(m.seq) ||
      m.seq <= u.latest ||
      (m.angle !== undefined && !Number.isFinite(m.angle)) ||
      !Number.isFinite(m.yaw) ||
      Math.abs(m.yaw) > Math.PI + 0.01
    )
      return
    return u
  }
  // Record even a guest's tap that starts and stops between two pose packets.
  // The coordinator fills in the wolf ID once, for the entire game.
  private startHunt(p: Elf) {
    if (!this.s.recorderHunt && playingRecorder(p) && !indoors(p))
      this.s.recorderHunt = { player: p.id, wolf: 0 }
  }
  input(id: string, m: Input, now: number) {
    const u = this.accept(id, m)
    if (
      !u ||
      (!live(this.s) && this.s.phase !== 'waiting') ||
      !Number.isFinite(now) ||
      now < this.s.now ||
      (now >= this.s.deadline && this.s.phase === 'working') ||
      !Number.isFinite(m.x) ||
      !Number.isFinite(m.z)
    )
      return
    const p = this.s.players[id]
    if (this.s.phase === 'waiting') p.roaming = true
    // A keyup can arrive in the tick that completes the hold. Credit time
    // already held, but never bridge a gap in the input stream.
    if (
      p.revive &&
      (now - Math.max(p.revive.at, u.at) > tune.inputTimeout ||
        (m.useHeld !== true && now - p.revive.at < tune.reviveHold))
    )
      p.revive = null
    if (now - u.at > tune.inputTimeout) p.playingRecorder = null
    playRecorder(p, m.recorder, now, m.carol)
    this.startHunt(p)
    u.at = now
    u.latest = u.seq = m.seq
    if (m.angle !== undefined) this.s.players[id].angle = clamp(m.angle, minAngle, maxAngle)
    u.yaw = m.yaw
    u.coast = m.coast === true
    u.useHeld = m.useHeld === true
    u.x = clamp(m.x, -1, 1)
    u.z = clamp(m.z, -1, 1)
  }
  press(id: string, m: Action, now: number): string | undefined {
    if (!Number.isFinite(now) || now < this.s.now) return
    this.advance(now)
    const u = this.accept(id, m)
    if (
      !u ||
      !keys.includes(m.key) ||
      (m.horseSlot !== undefined && !horseSlots.includes(m.horseSlot)) ||
      (m.choice !== undefined && (typeof m.choice !== 'string' || m.choice.length > 48)) ||
      (m.qty !== undefined && !Number.isSafeInteger(m.qty)) ||
      (m.price !== undefined && !Number.isSafeInteger(m.price)) ||
      (m.id !== undefined && !Number.isSafeInteger(m.id))
    )
      return
    u.latest = m.seq
    const s = this.s,
      p = s.players[id]
    if (m.key === 'nameHorse') {
      const slot = m.horseSlot ?? unnamedHorse(s, id)
      const h = slot && s[slot]
      const name = m.choice?.trim()
      if (h?.tamer === id && !h.name && name) h.name = name
      return
    }
    if (m.key === 'difficulty') {
      if (s.phase !== 'waiting' || !isDifficulty(m.choice) || m.choice === s.difficulty) return
      s.difficulty = m.choice
      s.days = defaultDays(m.choice)
      return
    }
    if (m.key === 'campaign') {
      if (s.phase === 'waiting' && isCampaignDays(m.qty)) s.days = m.qty
      return
    }
    if (m.key === 'solo') {
      if (this.coordinator && s.phase === 'waiting' && online(s).length === 1) this.startGame(1)
      return
    }
    if (m.key === 'restart') {
      if (!canRestart(s)) return
      // Guests publish the current round. Only the coordinator resets the
      // campaign, so late or simultaneous requests cannot reset a new game.
      s.restartRound = s.round
      this.checkReady()
      return
    }
    if (m.key === 'ready') {
      if (s.phase === 'waiting' || s.phase === 'snowflake' || ended(s)) {
        p.ready = !p.ready
        this.checkReady()
      }
      return
    }
    if (m.key === 'e' && !p.hp) {
      if (canMakeSnowAngel(p, s) && !snowAngel(p, now)) {
        if (s.phase === 'waiting') p.roaming = true
        p.vx = p.vz = 0
        p.activity = { kind: 'angel', at: now, x: p.x, z: p.z, face: p.face }
      }
      return
    }
    if (s.phase === 'waiting') {
      if (m.key === 'unqueue') u.queued = undefined
      if (m.key !== 'f' && m.key !== 'jump') return
      p.roaming = true
    }
    if (m.key === 'buy' || m.key === 'undo') return edit(s, p, m.choice, m.key === 'undo', m.price)
    if (m.key !== 'click' || m.choice !== undefined || (u.queued && 'slap' in u.queued))
      u.queued = undefined
    if (
      (!live(s) && s.phase !== 'waiting') ||
      !p.hp ||
      (p.knock && now < p.knock.at + tune.knockTime) ||
      trapped(p, now) ||
      p.slip ||
      p.impactAt ||
      dodging(p, now) ||
      guarding(p, now) ||
      locked(p, now)
    )
      return
    p.yaw = m.yaw
    if (m.key !== 'e') p.revive = null
    if (m.angle !== undefined) p.angle = clamp(m.angle, minAngle, maxAngle)
    if (!['draw', 'loose', 'jump'].includes(m.key)) p.drawing = null
    const blocked = this.action(p, u, m)
    if (!playingRecorder(p)) p.playingRecorder = null
    limitBundle(s, p)
    this.outcome()
    if (this.coordinator && m.key === 'e' && this.everyoneAsleep()) this.closeWorkshop()
    return blocked
  }
  private action(p: Elf, u: Pad, m: Action): string | undefined {
    const s = this.s
    if (p.sleepRound && m.key !== 'e') return
    if (horseSlots.some((slot) => s[slot]?.requests[p.id]?.action === 'tame')) return
    if (m.key === 'e' && m.horseUse) {
      const q = target(p, s)
      if (
        q?.action !== m.horseUse ||
        q.sled?.id !== m.id ||
        q.horseSlot !== (m.horseSlot ?? 'horse')
      )
        return
    }
    if (p.horse) {
      if (m.key === 'e') return requestHorse(s, p, 'dismount', this.coordinator)
      if (m.key === 'jump' && p.horse === 'front')
        return requestHorse(s, p, 'spur', this.coordinator)
      if (m.key === 'push' || m.key === 'ride' || m.key === 'lift') return
    }
    const load = carried(s, p.id)
    if (load) {
      if (m.key === 'x' || m.key === 'e') {
        const action = m.key === 'x' ? 'lower' : 'leave'
        if ('toys' in load) return requestPresent(s, p, load, action, this.coordinator)
        return isSaw(load)
          ? requestSaw(s, load, p, action, this.coordinator)
          : requestCannon(s, p, action, this.coordinator)
      }
      if (
        isSaw(load) &&
        (m.key === 'sawLeft' || m.key === 'sawRight') &&
        (m.id === undefined || m.id === load.id)
      )
        return requestSaw(s, load, p, m.key, this.coordinator, m.choice, m.sawAt)
      return
    }
    if (
      p.bowRequest ||
      s.presentCrafts[p.id] ||
      Object.values(s.presents).some((box) => box.requests[p.id])
    )
      return
    if (m.key === 'unstrap') {
      unstrap(s, p)
      return
    }
    if (indoors(p) && !['e', 'x', 'equip', 'snatch', 'craft', 'jump'].includes(m.key)) return
    switch (m.key) {
      case 'draw':
        if (p.hand?.kind === 'bow' && !p.drawing && !p.pushing)
          p.drawing = { item: p.hand.id, at: Math.max(s.now, readyAt(p, 'bow')) }
        return
      case 'loose':
        if (p.hand?.kind === 'bow') fire(s, p, 'bow')
        p.drawing = null
        return
      case 'lower':
      case 'unqueue':
        return
      case 'guard':
      case 'dodge': {
        if (!combatNear(s, p) || p.sled || p.on || p.y > 0 || p.vy) return
        if (m.key === 'guard') {
          if (!melee(p.hand?.kind) || (p.guardAt && s.now - p.guardAt < guardDelay)) return
          p.guardAt = s.now
          p.guardItem = p.hand!.id
          p.aim = p.yaw
        } else {
          if (p.dodgeAt && s.now - p.dodgeAt < dodgeDelay) return
          flash(s, 'evade', p)
          p.dodgeAt = s.now
          p.dodgeYaw = Math.hypot(u.x, u.z) > 0.08 ? angle(u.x, u.z) : p.yaw + Math.PI
          p.aim = p.yaw
        }
        return
      }
      case 'e': {
        const wasInside = indoors(p)
        const reason = use(p, s, m, this.coordinator)
        if (indoors(p) !== wasInside) {
          this.startHunt(p)
          u.x = u.z = 0
          u.yaw = p.yaw
        }
        return reason
      }
      case 'x':
        releaseHand(s, p)
        return
      case 'jump':
        if (p.y === 0 && p.vy === 0 && !p.on && !p.sled) {
          const launch = p.footwear?.kind === 'skis' ? tune.skiJump : tune.jump
          p.vy = hasHighJump(p, s) ? tune.highJump : launch
        }
        return
      case 'f': {
        if (!this.slapEnabled) return
        const lobby = s.phase === 'waiting'
        const at = p.swingAt + (lobby ? tune.lobbySlapCooldown : mittenDelay)
        const buffer = lobby ? tune.lobbySlapBuffer : bufferTime
        if (p.swingAt && s.now < at && at - s.now <= buffer) {
          const q = slapTarget(p, s, at)
          if (lobby || (q && 'kind' in q)) u.queued = { slap: q?.id ?? null, at }
          return
        }
        u.victim = swing(p, s)
        return
      }
      case 'lift':
        return lift(s, p)
      case 'ride':
      case 'push': {
        const reason = board(s, p, m.key === 'push')
        this.rides.sample(s, this.coordinator)
        return reason
      }
      case 'snatch': {
        const box = !p.hand && target(p, s)?.present?.box
        if (box && box.toys.length && !Object.keys(box.grips).length)
          return requestPresent(s, p, box, 'unpack', this.coordinator)
        return snatch(s, p)
      }
      case 'equip':
        if (above(s, p)) return 'Lower your teammate before equipping'
        return equip(p, m.qty)
      case 'click': {
        const item = p.hand?.kind
        if (item === 'bow' || item === 'recorder') return
        const k = isToolWeapon(item) ? item : weapons.find((w) => w === item)
        if (m.choice !== undefined) {
          if (!isToolWeapon(item) || shotTargets(s, p, item).length) return
          return use(p, s, m, this.coordinator)
        }
        if (k) {
          const at = readyAt(p, k)
          if (melee(k) && s.now < at && at - s.now <= bufferTime && meleeNear(s, p, k)) {
            u.queued ??= { item: p.hand!.id, at, yaw: p.yaw }
            return
          }
          fire(s, p, k, this.coordinator)
          if (p.melee && p.melee.at === s.now) u.pending = s.now
        } else boost(s, p, m.id, this.coordinator)
        return
      }
    }
    const station = stationAt(p, s)
    if (station === 'chest') {
      if (m.key === 'store') return store(s, p)
      if (m.key === 'take') return take(s, p, m.id)
    }
    const work = (error?: string) => {
      p.activity = { at: s.now, kind: error ? 'blocked' : 'work' }
      return error
    }
    if ((station === 'bench' || station === 'kitchen') && m.key === 'craft')
      return work(craft(s, p, m.choice, m.qty, station, this.coordinator))
    if (s.phase !== 'working') return 'Collection is closed'
    if (station === 'mill') {
      if (m.key === 'queue') return work(queue(s, m.choice, m.qty, p))
      if (m.key === 'cancel') return work(cancel(s, m.id))
    }
    if (station === 'wrap' && m.key === 'wrap')
      return work(facingBows(p, s) ? 'Face the paper mat on the left' : fold(s, p, m.choice))
    return 'Move closer and face the station'
  }

  step(now: number) {
    if (!Number.isFinite(now) || now < this.s.now) return
    this.advance(now)
    if (this.localSeat && this.s.restartRound === this.s.round) this.checkReady()
    const s = this.s
    const waiting = s.phase === 'waiting'
    if (!live(s) && !waiting) return
    this.paths.begin(s)
    const players = online(s)
    const impacts = new Impacts()
    for (const [id, u] of this.pads) {
      if (this.localSeat && this.localSeat !== id) continue
      const p = s.players[id]
      if (waiting && !p.roaming) continue
      p.ack = u.seq
      if (now - u.at > tune.inputTimeout) {
        u.x = u.z = 0
        u.coast = false
        u.useHeld = false
      }
      if (!p.hp && u.useHeld) continueSnowAngel(p, s)
      const wasUp = !p.slip
      const { x, z } = p
      const rebound = walk(p, u, 1 / tune.hz, players, s, now, this.paths)
      // Only deliberate movement toward the camera crosses the sill. Do
      // this on the owning worker, never in a prediction replay or a push.
      if (u.z > 0.08 && onExitMat(p) && p.hp && !p.y && !p.vy && !trapped(p, now)) {
        if (!crossThreshold(p, s)) {
          this.startHunt(p)
          u.x = u.z = 0
          u.yaw = p.yaw
          continue
        }
      }
      const rammed =
        !waiting &&
        p.footwear?.kind === 'skis' &&
        p.hp &&
        !p.y &&
        !p.vy &&
        !p.slip &&
        impacts.sweep(
          s,
          { x, z },
          p,
          tune.radius,
          [id],
          Math.hypot(p.vx, p.vz) >= tune.skiTopSpeed * tune.fullSpeed,
        )
      if (rebound || rammed) {
        // A powder collision gets its damage and knockback from the blast.
        if (rammed) loseSkis(s, p, p)
        else if (rebound) crashSkis(s, p, rebound)
        u.pending = u.queued = undefined
        u.coast = false
      }
      if (waiting) continue
      if (wasUp && p.slip) {
        u.pending = u.queued = undefined
        lower(s, p)
      }
      if (p.drawing) trackCrow(s, p)
    }
    if (waiting) return
    if (this.coordinator) {
      if (s.cannon) moveLoad(s, s.cannon, this.pads)
      for (const id in s.presents) moveLoad(s, s.presents[id], this.pads)
      for (const id in s.saws) moveLoad(s, s.saws[id], this.pads)
    }
    seatCrew(s)
    if (s.horse) {
      if (this.coordinator) {
        for (const slot of horseSlots) {
          const h = s[slot]
          if (!h) continue
          const thrown = moveHorse(s, this.pads, this.hoofprints[slot], impacts, slot)
          // Both riders and their cargo must be clear before a knockout releases gear.
          if (thrown) for (const id of thrown) hurtRider(s, s.players[id], h.motion, 'horse')
        }
      } else seatHorse(s)
    }
    if (this.coordinator) {
      breakIce(s, players)
      walkUnderIce(s, players, this.random)
    }
    syncStacks(s)
    if (this.coordinator && !s.mill.running && s.mill.queue.length) start(s)
    moveSleds(s, this.pads, this.localSeat, this.coordinator, impacts)
    // Record every seat after moving everyone. The order of the crew
    // cannot give one player a head start on a fresh cut.
    this.paths.sample(s)
    this.rides.sample(s, this.coordinator)
    syncBarrels(s)
    if (impacts.crashes.length || impacts.hits.size || impacts.barrels.size) {
      for (const v of impacts.crashes) crashSled(s, v)
      for (const [p, push] of impacts.hits) {
        const from = { x: p.x - push.x, z: p.z - push.z }
        if (knockDown(s, p, ++s.serial, push, from)) p.knock!.cause = 'ram'
      }
      for (const b of impacts.barrels) detonate(s, b)
      this.outcome()
      if (!live(s)) return
    }
    if (!this.coordinator) return
    this.flock.update(s)
    this.battle.update(s, !!this.localSeat)
    settleLoads(s)
    if (s.flashes.length > tune.maxFlashes) s.flashes = s.flashes.slice(-tune.maxFlashes)
    this.outcome()
  }
}
