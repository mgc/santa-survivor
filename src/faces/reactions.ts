import { features, type Expression } from './head.ts'
import { danger, eyeContact, station } from './attention.ts'
import { clamp } from '../game/geometry.ts'
import { guarding, dodging } from '../game/duel.ts'
import { live, maxHealth, type World } from '../game/world.ts'
import { lastBite, playingRecorder, trapped, type Elf } from '../game/player.ts'
import { freezing, ice } from '../game/ice.ts'
import { snowAngel } from '../game/snow-angel.ts'
import type { Acting } from './rig.ts'

type Mood = Expression | 'Rest'
type Direction = { pitch: number; yaw: number; gaze: number }
type Cue = {
  name: Mood
  strength?: number
  roll?: number
  tip?: number
  wink?: number
  close?: boolean
  target?: Direction
}
const resting: Cue = { name: 'Rest' }
const neutral: Cue = { name: 'Smirk', strength: 0.48 }
const smooth = (v: number) => {
  const k = clamp(v, 0, 1)
  return k * k * (3 - 2 * k)
}
const wink = (ms: number) => smooth(ms / 89) * (1 - smooth((ms - 206) / 153))
const recent = (at: number, now: number, limit: number) => at > 0 && now >= at && now - at < limit

// Presentation only. Never consume the simulation's random stream. Give
// each elf a different clock and leave the lobby quiet between reactions.
function gestures(start: number, random: () => number) {
  let next = start + 2500 + random() * 3600
  let end = start,
    lastWink = -Infinity
  let face: Cue = resting
  return (now: number): Cue => {
    if (now >= next) {
      const choice = random()
      const rare = choice < 0.085 && now - lastWink > 45000
      if (rare) lastWink = now
      face =
        choice < 0.62
          ? { name: 'Smirk', strength: 0.86, roll: 0.061 }
          : { name: 'Grin', strength: 0.82, tip: 0.065 }
      end = now + 1250 + random() * 840
      next = end + 4700 + random() * 5100
    }
    if (now >= end) return resting
    const eye = wink(now - lastWink - 457)
    return eye ? { ...face, wink: eye } : face
  }
}

function blinking(start: number, random: () => number) {
  let at = start + 730 + random() * 3400
  return (now: number, skip: boolean) => {
    if (now < at) return 0
    const elapsed = now - at
    if (skip || elapsed >= 182) {
      at = now + 2590 + random() * 3470
      return 0
    }
    return smooth(elapsed / 61) * (1 - smooth((elapsed - 83) / 99))
  }
}

function social() {
  let friend = ''
  let start = 0,
    next = 0,
    count = 0
  let reaction = 'Smirk'
  return (watcher: ReturnType<typeof eyeContact>, p: Elf, now: number): Cue | undefined => {
    if (!watcher) {
      friend = ''
      return
    }
    if (friend !== watcher.id) {
      friend = watcher.id
      start = 0
      next = Math.max(next, now + 272 + 107 * (p.i % 4))
    }
    if (now >= next) {
      reaction = ['Wink', 'Grin', 'Smirk'][(count++ + p.i) % 3]
      start = now
      next = now + 3960 + ((p.i * 937 + count * 613) % 2360)
    }
    const elapsed = now - start
    if (!start || elapsed > 1260) return { ...neutral, target: watcher }
    return {
      name: reaction === 'Grin' ? 'Grin' : 'Smirk',
      wink: reaction === 'Wink' ? wink(elapsed - 201) : 0,
      target: watcher,
      roll: (p.i % 2 ? -0.1 : 0.087) * Math.sin((Math.PI * elapsed) / 1260),
    }
  }
}

// Perception is sampled about ten times a second. Neck and lid transitions
// stay at display rate, and action cues use the same clock as the body.
function respond(start: number, random: () => number) {
  const waiting = gestures(start, random)
  const greet = social()
  let alarmUntil = 0,
    seen = -Infinity
  let refresh = 0
  let threat: ReturnType<typeof danger>
  let watcher: ReturnType<typeof eyeContact>
  let work: ReturnType<typeof station>
  let kill = 0
  return (s: World, p: Elf, people: Elf[], now: number, casting: boolean): Cue => {
    if (s.phase === 'freedom' || s.drill === 'won') return { name: 'Grin', tip: 0.115, roll: 0.063 }
    if ((live(s) || s.phase === 'defeat') && freezing(s, p.id)) {
      const age = now - p.hitAt
      if (age < ice.plungeTime) return { name: 'Alarm', tip: 0.19, close: age > 190 && age < 495 }
      return { name: 'Worry', tip: 0.092 + 0.032 * Math.sin(age * 0.037), roll: -0.056 }
    }
    if ((live(s) || s.phase === 'waiting') && snowAngel(p, now))
      return { name: 'Grin', close: true, tip: -0.09 }
    if (!p.hp || s.phase === 'defeat' || s.drill === 'lost')
      return { name: 'Worry', close: true, tip: -0.179 }
    if (!live(s) && s.phase !== 'waiting') return neutral
    if (p.slip) {
      const age = now - p.slip.at
      if (p.slip.riseAt) return { name: 'Focus', tip: -0.2 }
      if (age < 450) return { name: 'Alarm', tip: 0.18, close: age > 195 && age < 327 }
      return { name: 'Doubt', roll: 0.18, tip: -0.23 }
    }
    if (p.iceSteps > 1.35) return { name: 'Worry', tip: -0.23 }
    if (s.phase === 'waiting') {
      if (
        recent(p.hitAt, now, 245) &&
        (p.hp < maxHealth(s, p) ||
          people.some((q) => q.activity?.kind === 'slap' && q.activity.victim === p.id))
      )
        return { name: 'Alarm', tip: -0.16, roll: 0.21 }
      if (p.roaming && recent(p.swingAt, now, 245)) return { name: 'Grin', tip: 0.062 }
      return waiting(now)
    }
    if (now >= refresh) {
      refresh = now + 89 + ((p.i * 13) % 24)
      threat = danger(s, p, now)
      if (threat) {
        if (now - seen > 1130) alarmUntil = now + 532
        seen = now
      }
      work = threat ? undefined : station(s, p, now)
      watcher = threat || work ? undefined : eyeContact(s, p, people)
      // Arrivals from peers can be out of order. Remember the latest hit
      // even when a burst of falling enemies pushes it out of the log.
      for (const body of s.corpses) {
        if (body.by === p.id && body.at >= s.started && body.at > kill) kill = body.at
      }
    }
    if (!watcher) greet(undefined, p, now)
    if (recent(p.hitAt, now, 348) || dodging(p, now))
      return { name: 'Alarm', target: threat, tip: 0.102 }
    if (trapped(p, now)) return { name: 'Worry', tip: -0.14 }
    if (p.revive) return { name: 'Focus', tip: -0.13 }
    const attack = recent(p.fireAt, now, 448) || recent(p.swingAt, now, 391) || guarding(p, now)
    if (threat && (threat.urgent || alarmUntil > now)) {
      if (attack) return { name: 'Focus', target: threat, tip: -0.048 }
      return { name: alarmUntil > now ? 'Alarm' : 'Worry', target: threat, tip: 0.054 }
    }
    if (
      p.activity?.kind === 'deliver' &&
      p.activity.at >= s.started &&
      recent(p.activity.at, now, 1870)
    )
      return { name: 'Grin', tip: 0.098, roll: 0.067 }
    if (recent(p.drinkAt, now, 1280)) {
      const sipping = now - p.drinkAt
      return { name: 'Grin', tip: 0.088, close: sipping > 255 && sipping < 505 }
    }
    if (recent(lastBite(p), now, 1180))
      return { name: 'Grin', tip: 0.052, wink: wink(now - lastBite(p) - 160) }
    if (recent(kill, now, 1540)) return { name: 'Smirk', target: threat, roll: -0.094 }
    if (attack || recent(p.chopAt, now, 660)) return { name: 'Focus', target: threat, tip: -0.101 }
    if (threat) return { name: 'Worry', strength: 0.81, target: threat }
    if (casting) return { name: 'Grin', tip: 0.095 }
    if (work)
      return {
        name: work.doubtful ? 'Doubt' : 'Focus',
        target: work,
        roll: work.doubtful ? 0.095 : 0,
      }
    if (recent(p.healAt, now, 1020)) return { name: 'Grin', strength: 0.8 }
    return watcher ? (greet(watcher, p, now) ?? neutral) : neutral
  }
}

function approach(x: number, y: number, rate: number) {
  return Math.abs(x - y) < 0.002 ? y : x + (y - x) * rate
}

// Each rig keeps its own history, including a smooth release on loss of
// eye contact. Reusing a seat, a new round or a clock reset clears it.
export function reactions(random: () => number = Math.random) {
  let id = '',
    round = -1,
    last = -Infinity
  let decide: ReturnType<typeof respond>
  let blink: ReturnType<typeof blinking>
  let gaze = 0,
    closed = 0
  const pose = features.map(() => 0)
  const frame: Acting & { name: Mood } = { pose, eyes: [], pitch: 0, yaw: 0, roll: 0, name: 'Rest' }
  return (s: World, p: Elf, people: Elf[], now: number, casting = false) => {
    const reset = id !== p.id || round !== s.round || now < last - 150 || now - last > 1600
    if (reset) {
      id = p.id
      round = s.round
      blink = blinking(now, random)
      decide = respond(now, random)
    }
    const dt = clamp((now - last) * 0.001, 0, 0.16)
    last = now
    const cue = decide(s, p, people, now, casting)
    const waiting = s.phase === 'waiting' && !p.roaming
    const rate = (k: number) => (reset ? 1 : 1 - Math.exp(-dt * k))
    const faceSpeed = rate(waiting ? 5 : cue.name === 'Alarm' ? 26 : 14)
    frame.name = cue.name
    const strength = cue.strength ?? 1
    for (let i = 0; i < features.length; i++)
      pose[i] = approach(pose[i], features[i] === cue.name ? strength : 0, faceSpeed)
    const wink = cue.wink ?? 0
    closed = approach(closed, Number(!!cue.close), rate(19))
    const shut =
      Math.max(closed, blink(now, !!wink || cue.name === 'Alarm' || !!cue.close)) * (1 - wink)
    const open = 1 - shut - wink
    gaze = approach(gaze, cue.target?.gaze ?? 0, rate(29))
    for (let i = 0; i < pose.length; i++) frame.eyes[i] = pose[i] * open
    frame.eyes[pose.length] = shut
    frame.eyes[pose.length + 1] = wink
    frame.eyes[pose.length + 2] = open * Math.max(0, -gaze)
    frame.eyes[pose.length + 3] = open * Math.max(0, gaze)
    const sway = now * 0.00212 + p.i
    const pace = p.on || p.sled || p.horse ? 0 : Math.min(1, Math.hypot(p.vx, p.vz) / 4.4)
    const nod = (waiting ? 0.252 : pace * 0.172) + (cue.tip ?? 0) + (cue.target?.pitch ?? 0)
    const turn = cue.close ? (p.i % 2 ? -0.39 : 0.39) : (cue.target?.yaw ?? -0.042 * Math.sin(sway))
    frame.pitch = approach(frame.pitch, nod + 0.016 * Math.sin(sway * 0.83), rate(10))
    frame.yaw = approach(frame.yaw, turn, rate(9))
    frame.roll = approach(frame.roll, cue.roll ?? 0, rate(waiting ? 4 : 9))
    if (playingRecorder(p)) {
      // Keep looking with the eyes while the mouth stays on the instrument.
      frame.pitch = frame.yaw = frame.roll = 0
    }
    return frame
  }
}
