import { squall, weatherNow } from './game/snowpack.ts'
import { duskDuration } from './game/campaign.ts'
import { carried } from './game/cannon-body.ts'
import { onSnow } from './game/movement.ts'
import { horseSlots } from './game/mounts.ts'
import { bellCooldown, indoors } from './game/interior.ts'
import { drawTime } from './game/bow.ts'
import * as T from 'three'
import { clamp, type Vec } from './game/geometry.ts'
import { playingRecorder, type Elf } from './game/player.ts'
import { quickBlade, type Melee } from './game/duel.ts'
import { crownFor, live, projectiles, type World } from './game/world.ts'
import { crownFlight } from './crown.ts'
import { mill, chest, tree, wrap, bowMat } from './game/yard.ts'
import { attackSpec, coalFlight, santaTempo } from './game/combat.ts'
import { timberEffects } from './timber-effects.ts'
import { rackDelay } from './game/shotgun.ts'
import { shotgunEffects } from './shotgun.ts'
import type { Models } from './models.ts'
import { turretEffects } from './turret.ts'
import { audio, screams } from './audio.ts'
import { pan, soundDistance, type SoundPoint } from './client/spatial.ts'
import { tallyCues } from './client/tally-timing.ts'
import { elevation } from './game/terrain.ts'
import { ice, nearbyHole, onIce, sheets, weakIce } from './game/ice.ts'
import { tune } from './game/rules.ts'

// A valley can change while the tab stays open. Keep one audio context and
// one set of sound controls, independent of the scene's particles and cues.
let mixer: ReturnType<typeof audio> | undefined
// Keep the knockdown voices in rotation across days and new valleys on replay.
let nextScream = 0
export function effects(s: T.Scene, models: Models) {
  const sounds = (mixer ??= audio())
  const instruments = new Set<number>()
  const timber = timberEffects(s, sounds)
  const shotgun = shotgunEffects(s)
  const turrets = turretEffects(s, models)
  // Use the short crack at the start of the coal recording and the tearing
  // part of the wrapping sound. The swing itself plays even on a miss.
  function cut(weapon: Melee, vol: number, pitch: number, side: SoundPoint) {
    const heavy = weapon === 'axe' || weapon === 'pickaxe'
    const rate = pitch * (heavy ? 0.84 : quickBlade(weapon) ? 1.53 : 1.16)
    sounds.play('cinder', (heavy ? 0.59 : 0.37) * vol, rate, side, 0, 0.003, 0.14)
    sounds.play('wrap', (heavy ? 0.55 : 0.62) * vol, rate * 0.94, side, 0.008, 0.415, 0.26)
  }
  // One soft, low flutter, trimmed before the next wingbeat.
  function rustle(vol: number, side: SoundPoint, rate = 0.76 + Math.random() * 0.12) {
    sounds.play('wings', vol, rate, side, 0, 0.113, 0.138)
  }
  const count = 512,
    positions = new Float32Array(count * 3),
    speed = new Float32Array(count * 3),
    age = new Float32Array(count)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  const sparks = new T.Points(
    g,
    new T.PointsMaterial({
      color: 0xffdf7d,
      size: 0.089,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sparks.frustumCulled = false
  s.add(sparks)
  let cursor = 0
  function burst(x: number, y: number, z: number, n: number, force: number) {
    for (let i = 0; i < n; i++) {
      const k = cursor++ % count
      age[k] = 0.35 + Math.random() * 0.39 * force
      positions.set([x, y, z], k * 3)
      const a = Math.random() * Math.PI * 2,
        r = Math.random() * force
      speed.set([Math.cos(a) * r, Math.random() * force * 2 - 0.21, Math.sin(a) * r], k * 3)
    }
  }
  const events = new Map<string, number>()
  let me: Elf | undefined
  function changed(key: string, value: number) {
    const old = events.get(key) ?? 0
    events.set(key, value)
    return value > 0 && old !== value
  }
  const seen = new Set<number>()
  const nextBreath = new Map<number, number>()
  // Isolated effort breaths in elf-haul.wav, with a little lead-in.
  const breaths = [0, 0.77, 1.43, 2.06, 2.56, 3.17, 3.88, 4.53, 5.15, 5.67, 6.21, 6.84, 7.35]
  let nextCreak = 0,
    nextWarning = 0,
    nextRustle = 0
  let previousRustle = ''
  let lastFloor = 0
  let warning: AudioBufferSourceNode | undefined
  function silenceWarning() {
    warning?.stop()
    warning = undefined
  }
  const health = new Map<number, number>()
  // Skip beats that have already happened on a late join. The pop, the
  // flying sparks and the envelope share their timing with the tally art.
  function prizes(state: World, age: number) {
    const tally = state.tally
    if (!tally || state.phase !== 'tally') return
    const beat = (at: number) => age >= at && age < at + 165 && changed('cue' + at, 1)
    const lid = (at: number, pitch: number, points: number, side: number) => {
      if (!beat(at)) return
      sounds.play('clack', 0.34, pitch * 1.32, side)
      if (points) sounds.play('wisp', 0.36, pitch, side)
    }
    if (tally.day !== state.days) {
      // Advanced designs become available after the first-day award.
      const bonus = tally.award || tally.giftBonus
      if (bonus) lid(tallyCues.award, 0.91, bonus, -0.46)
      lid(tallyCues.made, 1.08, tally.made, -0.27)
      lid(tallyCues.extra, 1.28, tally.extra, 0.08)
      lid(tallyCues.fancy, 1.56, tally.fancy, 0.38)
    } else {
      lid(tallyCues.made, 0.74, 0, -0.13)
      lid(tallyCues.extra, 0.91, 0, 0.13)
      lid(tallyCues.fancy, 1.31, tally.earned, 0)
    }
    if (beat(tallyCues.total)) {
      if (tally.earned) sounds.play('glitter', 0.27, 1.04)
      sounds.play('chime', tally.earned ? 0.26 : 0.13, tally.earned ? 1.13 : 0.8)
    }
    if (beat(tallyCues.santa)) sounds.play('wrap', 0.21, 1.4)
  }
  return {
    turrets,
    burst,
    door: () => sounds.play('door', 0.43, 0.97 + 0.055 * Math.random()),
    delivered(id: number, position: T.Vector3) {
      // Two deliveries can land in a single snapshot. Celebrate each at its own wheels.
      if (changed('parked' + id, 1)) {
        sounds.play('chime', 0.29, 1 + Math.random() * 0.12)
        burst(position.x, 0.51, position.z, 52, 2.23)
      }
    },
    step(p: Elf) {
      const vol = me?.i === p.i ? 0.138 : 0.077 / (1 + 0.19 * soundDistance(me ?? p, p, 0))
      sounds.play('step', vol, 0.84 + Math.random() * 0.2, p.i === me?.i ? 0 : pan(p, 1, 0, 0))
    },
    plant(p: Elf, side: number) {
      if (!me || !onSnow(p) || soundDistance(me, p) > 22) return
      const local = me.i === p.i
      const gain = local ? 0.12 : 0.09 / (1 + 0.19 * soundDistance(me, p, 0))
      const pitch = 0.96 + 0.09 * Math.random()
      sounds.play(
        'ski-pole',
        gain,
        pitch,
        local ? side * 0.19 : pan(p, 1, 0, 0),
        0,
        side > 0 ? 0.25 : 0,
        0.25,
      )
    },
    hoof(at: Vec, hind: boolean, riders: string[]) {
      if (!me) return
      const distance = soundDistance(me, at, 0)
      if (distance > 26) return
      const riderGain = riders.includes(me.id) ? 10 ** (3 / 20) : 1
      const volume = riderGain / (1 + 0.19 * distance)
      const hoof = pan(at, 1, 0, 0)
      const rate = (hind ? 0.69 : 0.79) + Math.random() * 0.059
      sounds.play('step', 0.116 * volume, rate, hoof)
      sounds.play('clack', 0.115 * volume, rate * 0.77, hoof, 0, 0, 0.106)
    },
    // Boot contacts on the floorboards use the same stride as snow prints.
    floorStep(x: number, z: number, _yaw: number, p: Elf) {
      if (!me) return
      const gain = p.i === me.i ? 0.225 : 0.136 / (1 + 0.15 * soundDistance(me, { x, z }, 0))
      // Six 450 ms contacts, with enough headroom for the reflections to ring out.
      lastFloor = (lastFloor + 1 + Math.floor(Math.random() * 5)) % 6
      sounds.play(
        'floor',
        gain,
        1.11 + Math.random() * 0.14,
        p.i === me.i ? 0 : pan({ x, z }, 1, 0, 0),
        0,
        lastFloor * 0.45,
        0.45,
      )
    },
    silence: () => sounds.reset(),
    recorder: sounds.recorder,
    reset(dawn: boolean) {
      silenceWarning()
      sounds.reset(dawn)
      shotgun.reset()
      turrets.reset()
      age.fill(0)
      events.clear()
      nextBreath.clear()
      health.clear()
      if (dawn) seen.clear()
      nextCreak = nextWarning = nextRustle = 0
    },
    update(state: World, people: Elf[], now: number, dt: number, ears: T.Matrix4) {
      me = people[0]
      const playing = live(state),
        waiting = state.phase === 'waiting',
        outside = (playing && !indoors(me)) || waiting,
        vacation = state.phase === 'vacation'
      const close = (v: Vec) =>
        indoors(me!) !== indoors(v) ? 0 : 1 / (1 + 0.135 * soundDistance(me!, v))
      sounds.updatePans(me, ears)
      timber(state, me, now)
      if (playing && outside)
        for (const slot of horseSlots) {
          const horse = state[slot]
          if (!horse) continue
          const pos = horse.motion
          if (horse.tamedAt && now - horse.tamedAt < 800 && changed('tame' + slot, horse.tamedAt)) {
            sounds.play('glitter', 0.42 * close(pos), 1.06, pan(pos))
            burst(pos.x, elevation(pos.x, pos.z) + 2.55, pos.z, 18, 0.86)
          }
          if (pos.mode === 'bounce' && changed('crash' + slot, pos.until))
            sounds.play('horse-crash', 0.82 * close(pos), 1, pan(pos))
        }
      const open = clamp((Math.hypot(me.x, me.z) - 13) / 23, 0, 1)
      const weather = weatherNow(state, now)
      const storm = weather === 'storm'
      const elapsed = now - state.started
      // Every listener gets the strike, even indoors or across the valley.
      // Wait for the clapper and coalesce simultaneous pulls by two peers.
      const bell = state.cabinBellAt
      if (
        playing &&
        bell &&
        now - bell >= 100 &&
        now - bell < 1200 &&
        bell - (events.get('cabin-bell') ?? -Infinity) >= bellCooldown
      ) {
        events.set('cabin-bell', bell)
        sounds.play('cabin-bell', storm ? 0.55 : 0.46)
      }
      sounds.music(state, now)
      instruments.clear()
      if (playing)
        for (const p of people) {
          const song = p.playingRecorder
          if (!song || !playingRecorder(p)) continue
          instruments.add(song.item)
          // Duck the sustained note under the involuntary squeak, keeping the
          // loop and the lure on their original clock while the button is held.
          const breath = p.hitAt >= song.at ? T.MathUtils.smoothstep(now - p.hitAt, 235, 385) : 1
          sounds.recorder(song.item, close(p) * (0.04 + 0.96 * breath), song.carol, pan(p))
        }
      sounds.stopRecordersExcept(instruments)
      prizes(state, elapsed)
      // Share one loop, following the loudest sled or ice scrape.
      let slide = 0,
        scrape = 0,
        hiss = 0,
        skiSpeed = 0,
        skier: Vec = me,
        runners: Vec = me
      for (const v of state.sleds) {
        if (v.crashAt && now - v.crashAt < 450 && changed('sledCrash' + v.id, v.crashAt)) {
          sounds.play('wallop', 0.8 * close(v), 0.81, pan(v))
          sounds.play('timber-snow', 0.63 * close(v), 1.09, pan(v), 0.17)
        }
        const speed = Math.hypot(v.vx, v.vz) * close(v)
        if (speed > slide) {
          runners = v
          slide = speed
        }
      }
      for (const slot of horseSlots) {
        const hooves = state[slot]?.motion
        if (!hooves || !onIce(hooves.x, hooves.z)) continue
        const speed = Math.hypot(hooves.vx, hooves.vz) * close(hooves) * 0.46
        if (speed > Math.max(slide, scrape)) runners = hooves
        scrape = Math.max(scrape, speed)
      }
      for (const p of people) {
        // Feather the runners under a brighter, speed-sensitive powder hiss.
        // Use one spatial loop for the loudest skier in a group.
        if (
          p.footwear?.kind === 'skis' &&
          p.hp &&
          !p.y &&
          !p.slip &&
          !p.on &&
          !p.horse &&
          !p.sled &&
          !carried(state, p.id) &&
          onSnow(p)
        ) {
          const speed = Math.hypot(p.vx, p.vz)
          const fast = T.MathUtils.smoothstep(speed, 7, tune.skiTopSpeed)
          const volume = close(p) * (p.skiGlide ? 1 : 0.56)
          const level = (0.09 * Math.min(1, speed / 8) + 0.21 * fast) * volume
          if (level > hiss) {
            hiss = level
            skier = p
            skiSpeed = speed
          }
          const rumble = 2.7 * fast * volume
          if (rumble > slide) {
            runners = p
            slide = rumble
          }
        }
        if (!(p.iceSteps || p.slip) || !onIce(p.x, p.z)) continue
        const speed = Math.hypot(p.vx, p.vz) * close(p) * 0.61
        if (speed > Math.max(slide, scrape)) {
          runners = p
          scrape = speed
        }
      }
      const forest = state.phase === 'siege' ? 0.025 : state.dusk ? 0.057 : storm ? 0.08 : 0.117
      const gust =
        state.phase === 'siege'
          ? 0.055
          : storm
            ? 0.064 + 0.102 * squall(state, now)
            : state.dusk
              ? 0.083
              : weather === 'snow'
                ? 0.061
                : 0.032
      sounds.ambience('forest', outside ? forest * (0.85 + open * 0.49) : 0)
      sounds.ambience('gust', outside ? gust * (0.82 + open * 0.44) : 0)
      sounds.ambience('surf', vacation ? 0.21 : 0)
      sounds.ambience(
        'ski-glide',
        playing && outside ? hiss : 0,
        0.77 + 0.019 * skiSpeed,
        pan(skier),
      )
      sounds.ambience(
        'sled',
        playing || waiting ? Math.min(0.21, Math.max(slide, scrape) * 0.038) : 0,
        scrape > slide ? 1.32 + scrape * 0.05 : 0.74 + slide * 0.04,
        pan(runners),
      )
      const job = state.phase === 'working' ? state.mill.running : null
      const range = soundDistance(me, mill)
      const level = job ? (1 - T.MathUtils.smoothstep(range, 4, 26)) / (1 + range * 0.075) : 0
      const pushed = job?.lastBoost ? clamp(1 - (now - job.lastBoost) / 620, 0, 1) : 0
      const rate = job?.wandUntil && now < job.wandUntil ? tune.wandSpeed : 1
      const rpm = (state.owned.includes('swiftMill') ? 1.14 : 0.935) * rate + pushed * 0.18
      const side = pan(mill, 0.82)
      if (changed('enchant', rate > 1 ? job!.id : 0))
        sounds.play('glitter', 0.28 * level, 1.18, side)
      sounds.ambience('clockwork', level * 0.47, rpm, side)
      sounds.ambience('flywheel', level * 0.316, rpm * 1.12, side)
      const fold = state.phase === 'working' && !state.fold?.toy.wrap ? state.fold : null
      const progress = fold ? clamp(1 - (fold.finish - now) / fold.duration, 0, 1) : 0
      const nearTable = fold ? close(wrap) * (1 - T.MathUtils.smoothstep(soundDistance(me, wrap), 4, 19)) : 0
      const snip = fold?.lastBoost ? clamp(1 - (now - fold.lastBoost) / 480, 0, 1) : 0
      const pitch = (fold?.wrap === 'bag' ? 1.18 : 0.94) + 0.15 * progress + 0.21 * snip
      sounds.ambience(
        'paper',
        nearTable * (0.39 + 0.07 * Math.sin(progress * Math.PI)),
        pitch,
        pan(wrap),
      )
      if (fold && progress >= 0.76 && changed('seal', fold.toy.id))
        sounds.play('glitter', 0.23 * nearTable, 1.27, pan(wrap))
      const tying = state.phase === 'working' && !state.tying?.toy.bow ? state.tying : null
      if (tying) {
        const gain = close(bowMat) * (1 - T.MathUtils.smoothstep(soundDistance(me, bowMat), 4, 19))
        const t = 1 - (tying.finish - now) / tying.duration
        if (t >= 0.14 && changed('tie', tying.toy.id))
          sounds.play('wrap', 0.35 * gain, 1.32, pan(bowMat))
        if (t >= 0.71 && changed('bow', tying.toy.id))
          sounds.play('glitter', 0.41 * gain, 1.53, pan(bowMat))
      }
      // Ready can be the gesture that starts decoding audio. Retry only during
      // the opening beat, and latch the cue once the source actually starts.
      if (
        state.phase === 'working' &&
        elapsed >= 320 &&
        elapsed < 1000 &&
        !events.has('morning') &&
        sounds.play('cowbells', 0.28, 1.35)
      )
        events.set('morning', state.round)
      if (changed('phase', state.round)) {
        if (state.phase === 'tally' && elapsed < 340) sounds.play('bell', 0.41)
        if (state.phase === 'siege' && elapsed < 340) sounds.play('ominous', 0.51)
        if (state.phase === 'freedom' && elapsed < 340) sounds.play('chime', 0.39)
        if (state.phase === 'snowflake') {
          sounds.play('wisp', 0.27, 0.76)
          events.set('knowledge', 1 + Object.keys(state.chosen).length)
        }
      }
      if (state.phase === 'snowflake' && changed('knowledge', 1 + Object.keys(state.chosen).length))
        sounds.play('wisp', 0.22, 1.49)
      if (waiting) {
        // A quiet bell for an arrival, a higher note for a ready mark.
        // The last vote goes straight to the morning cowbells.
        const seats = people.length
        const ready = people.reduce((count, p) => count + Number(p.ready), 0)
        if (seats > (events.get('seats') ?? seats)) sounds.play('chime', 0.15, 1.02)
        else if (ready > (events.get('ready') ?? ready)) sounds.play('chime', 0.105, 1.37)
        events.set('seats', seats)
        events.set('ready', ready)
      }
      if (outside) {
        // Rare details move between the trees, with a different recording
        // each time. Birdsong recedes after dusk or in a storm.
        if (!nextRustle) nextRustle = now + 8500 + Math.random() * 5100
        if (now >= nextRustle && state.phase !== 'siege') {
          const winter = storm || weather === 'snow'
          const choices = [
            ...(['snowfall', 'snowdrift'] as const),
            ...(winter ? (['flake'] as const) : []),
            ...(!storm && !state.dusk ? (['birds', 'raven'] as const) : []),
          ].filter((n) => n !== previousRustle)
          const sound = choices[Math.floor(Math.random() * choices.length)]
          previousRustle = sound
          const side = (Math.random() > 0.5 ? 1 : -1) * (0.26 + 0.43 * Math.random())
          const levels = {
            flake: 0.088,
            birds: 0.144,
            raven: 0.079,
            snowfall: 0.187,
            snowdrift: 0.203,
          }
          const gain = levels[sound] * (0.83 + 0.46 * open)
          sounds.play(sound, gain, 0.888 + Math.random() * 0.158, side)
          nextRustle = now + 17200 + Math.random() * (winter ? 23100 : 40800)
        }
      }
      if (playing || waiting) {
        for (const p of people) {
          const vol = close(p)
          const hp = health.get(p.i) ?? 100
          health.set(p.i, p.hp)
          const crash = state.players[p.id]?.knock
          if (
            (crash?.ride === 'skis' || crash?.cause === 'ram') &&
            now - crash.at < 450 &&
            changed('impact' + p.i, crash.id)
          ) {
            sounds.play('wallop', 0.67 * vol, 0.94, pan(p))
            sounds.play('timber-snow', 0.54 * vol, 1.25, pan(p), 0.19)
          }
          // Only the first weighted step on weak ice. A slide, jump or
          // recovery on the same sheet does not count as another entry.
          const foot = 'creak' + p.i
          if (!weakIce(p.x, p.z)) events.delete(foot)
          else if (p.iceSteps && changed(foot, 1) && now >= nextCreak && soundDistance(me, p) < 25) {
            const hear = 1 - T.MathUtils.smoothstep(soundDistance(me, p), 10, 25)
            sounds.play('ice-creak', 0.35 * vol * hear, 1.04 + p.i * 0.028, pan(p), 0, 0, 1.17)
            nextCreak = now + 750
          }
          // Use the confirmed fall time so replaying a predicted step
          // cannot trigger the landing twice.
          const slip = state.players[p.id]?.slip
          if (
            slip &&
            (!slip.water || nearbyHole(state, slip.water)) &&
            now - slip.at < ice.landing &&
            changed('slip' + p.i, slip.at)
          ) {
            rustle(0.18 * vol, pan(p), 1.29)
            const delay = (ice.landing - (now - slip.at)) / 1000
            sounds.play('wallop', 0.31 * vol, 1.24, pan(p), delay, 0, 0.33)
          }
          if (changed('hit' + p.i, p.hitAt) && now - p.hitAt < 510) {
            // A mitten or snatch can knock cargo loose without dealing damage.
            if (waiting || p.hp >= hp) {
              sounds.play('slap', 0.72 * vol, 1, pan(p))
              burst(p.x, elevation(p.x, p.z) + p.y + 1.39, p.z, 34, 1.96)
            }
          }
        }
      }
      if (playing) {
        for (const g of projectiles(state)) {
          if (now < g.releaseAt || now - g.releaseAt > 160) continue
          if (changed('throw' + g.owner, g.id))
            sounds.play('blade', 0.28 * close(g.from), 0.88, pan(g.from), 0, 0.028, 0.29)
        }
        // Follow a close pass even if the elf ducks out of the way. Test
        // against the live clock so leaving the ridge cancels distant foley.
        for (const c of state.crows) {
          if (c.mode !== 'dive' || !c.mark || !c.hitAt) continue
          if (c.lockedAt && now < c.hitAt && changed('tuck' + c.id, c.lockedAt)) {
            const near = 1 - T.MathUtils.smoothstep(soundDistance(me, c.mark), 2, 13)
            sounds.play('wings', 0.32 * near, 1.36, pan(c.mark))
          }
          const since = now - c.hitAt
          if (since < -24 || since > 135 || !changed('flight' + c.id, c.hitAt)) continue
          const near = 1 - T.MathUtils.smoothstep(soundDistance(me, c.mark), 2, 13)
          sounds.play('wings', 0.52 * near, 0.91 + c.id * 0.095, pan(c.mark))
        }
        for (const b of state.barrels)
          if (b.explodeAt) sounds.fuse(b.id, b.explodeAt - now, 0.91 * close(b), pan(b))
        for (const d of state.defenses)
          if (d.kind === 'trap' && now - d.fireAt < 510 && changed('trap' + d.id, d.fireAt))
            sounds.play('strike', 0.24 * close(d), 0.85, pan(d), 0, 0, 0.31)
        for (const sheet of sheets) {
          const hole = state.iceHoles[sheet]
          if (
            (!hole?.victim && !hole?.animal) ||
            now - hole.at >= 550 ||
            !changed('ice-break' + sheet, hole.at)
          )
            continue
          const hear = 1 - T.MathUtils.smoothstep(soundDistance(me, hole), 14, 36)
          if (!hear) continue
          // Skip the sharp crack and play just the splash on re-entry.
          const first = hole.at === hole.openedAt
          sounds.play(
            'ice-break',
            0.58 * close(hole) * hear,
            first ? 1 : 0.91,
            pan(hole),
            0,
            first ? 0 : 0.146,
          )
        }
        for (const p of people) {
          const vol = close(p),
            y = elevation(p.x, p.z) + p.y
          const load = carried(state, p.id)
          const grip = load?.grips[p.id]
          if (load && grip && soundDistance(me, p) < 18) {
            const strain = load.motion.tension
            if (changed('heave' + p.i, grip.at)) {
              sounds.play('timber-strain', 0.29 * vol, 1.18, pan(p), 0, 0.045, 0.48)
              nextBreath.set(p.i, now + 72 + p.i * 87)
            }
            if (
              now >= (nextBreath.get(p.i) ?? 0) &&
              (now - grip.at < 560 || strain || Math.hypot(p.vx, p.vz) > 0.12)
            ) {
              const take = breaths[Math.floor(Math.random() * breaths.length)]
              const pitch =
                [0.91, 1.08, 0.83, 1.18, 1, 0.87, 1.13, 0.96, 1.04, 0.8][p.i] *
                (0.95 + Math.random() * 0.12)
              const local = p.id === me.id
              const level = local ? 0.46 : 0.38 / Math.sqrt(Object.keys(load.grips).length)
              sounds.play('elf-haul', vol * (level + 0.09 * strain), pitch, pan(p), 0, take, 0.45)
              nextBreath.set(
                p.i,
                now + 690 + Math.random() * 820 + (local ? 0 : 330) - strain * 270,
              )
            }
          }
          const crown = crownFor(state, p)
          if (crown) {
            const flight = crownFlight()
            const landed = now - crown.at - flight
            if (landed >= 0 && landed < 240 && changed('crown' + p.i, crown.at)) {
              if (flight) burst(p.x, y + 1.68, p.z, 25, 1.38)
              sounds.play('glitter', 0.36 * vol, 1.14, pan(p))
            }
          }
          if (changed('draw' + p.i, p.drawing?.at ?? 0) && p.drawing)
            sounds.play('timber-strain', 0.28 * vol, 1.7, pan(p), 0, 0.05, 0.42)
          if (
            changed('taut' + p.i, p.drawing && now - p.drawing.at >= drawTime ? p.drawing.at : 0) &&
            p.drawing &&
            now - p.drawing.at >= drawTime
          )
            sounds.play('clack', 0.19 * vol, 1.58, pan(p), 0, 0, 0.15)
          if (changed('drink' + p.i, p.drinkAt) && now - p.drinkAt < 550) {
            const sip = Math.max(0, 200 - (now - p.drinkAt)) / 1000
            sounds.play('ice-break', 0.19 * vol, 1.53, pan(p), sip, 0.21, 0.28)
            sounds.play('wisp', 0.32 * vol, 1.23, pan(p), sip + 0.1)
            burst(p.x, y + 1.21, p.z, 21, 1.25)
          }
          if (changed('use' + p.i, p.useAt) && now - p.useAt < 510) {
            if (p.useCue === 'door') {
              // The local latch starts with the blackout, before this frame.
              if (p.i !== me.i) sounds.play('door', 0.29 * vol, 1, pan(p))
            } else if (p.useCue === 'bite' && p.cocktailUntil - tune.cocktailMs === p.useAt) {
              const sip = Math.max(0, 190 - (now - p.useAt)) / 1000
              sounds.play('ice-break', 0.16 * vol, 1.6, pan(p), sip, 0.21, 0.25)
              sounds.play('wisp', 0.34 * vol, 1.42, pan(p), sip + 0.08)
              burst(p.x, y + 1.27, p.z, 20, 1.3)
            } else if (p.useCue === 'bite') {
              // Keep the crunch in sync with the mitten reaching the mouth.
              const soft =
                p.jumpUntil - tune.hotdogMs === p.useAt ||
                p.strongUntil - tune.bearritoMs === p.useAt ||
                p.jamAt === p.useAt
              const bite = Math.max(0, 192 - (now - p.useAt)) / 1000
              sounds.play(
                'cinder',
                (soft ? 0.127 : 0.22) * vol,
                soft ? 1.06 : 1.63,
                pan(p),
                bite,
                0.002,
                0.154,
              )
              sounds.play('wisp', 0.27 * vol, 1.17, pan(p), bite + 0.06)
            } else if (p.useCue === 'cook') {
              sounds.play('cinder', 0.25 * vol, 1.24, pan(p), 0, 0, 0.35)
              sounds.play('clack', 0.15 * vol, 1.37, pan(p), 0.23, 0, 0.13)
            } else if (p.useCue === 'freeze') {
              sounds.play('clack', 0.18 * vol, 1.42, pan(p), 0, 0, 0.13)
              sounds.play('glitter', 0.21 * vol, 1.32, pan(p), 0.045)
            } else if (p.useCue === 'handle') rustle(0.095 * vol, pan(p))
            else if (p.useCue) sounds.play(p.useCue, 0.32 * vol, 0.9 + Math.random() * 0.24, pan(p))
            burst(p.x + 0.37 * Math.sin(p.aim), y + 0.9, p.z - 0.37 * Math.cos(p.aim), 9, 0.871)
          }
          if (
            changed('boost' + p.i, p.boostAt) &&
            now - p.boostAt < 410 &&
            p.activity?.kind !== 'wand'
          ) {
            sounds.play(
              p.hand?.kind === 'scissors' ? 'wrap' : p.hand?.kind === 'saw' ? 'chop' : 'strike',
              0.27 * vol,
              1.3 + Math.random() * 0.36,
              pan(p),
            )
            burst(p.x + Math.sin(p.aim), y + 1, p.z - Math.cos(p.aim), 17, 0.89)
          }
          if (changed('weapon' + p.i, p.fireAt) && now - p.fireAt < 510) {
            if (p.hand?.kind === 'sword' || quickBlade(p.hand?.kind))
              sounds.play('blade', 0.42 * vol, p.hand.kind === 'sword' ? 1 : 1.26, pan(p))
            if (p.hand?.kind === 'axe')
              sounds.play('axe-swing', 0.09 * vol, 0.78 + Math.random() * 0.08, pan(p))
            if (p.hand?.kind === 'pickaxe') sounds.play('blade', 0.39 * vol, 1.08, pan(p))
          }
        }
        if (changed('wrap', state.fold?.toy.id ?? 0) && state.fold)
          sounds.play('wrap', 0.39 * nearTable, 1.09, pan(wrap))
        for (const v of state.sleds) {
          const age = now - (v.unloadedAt ?? 0)
          if (v.unloadedAt && age >= 585 && age < 1030 && changed('unload' + v.id, v.unloadedAt)) {
            rustle(0.19 * close(chest), pan(chest), 0.59)
            burst(chest.x, 1.179, chest.z, 41, 1.482)
          }
        }
        const running = state.mill.running
        if (running && changed('whirr', now > running.finish - 580 ? running.id : 0))
          sounds.play('mill', 0.65 / (1 + 0.052 * soundDistance(me, mill)), 1, pan(mill))
        if (changed('output', state.made)) {
          burst(mill.x, 0.92, mill.z + 0.29, 43, 1.75)
          // Only a toy that lands in the chute gets a mechanical tap.
          if (state.mill.output.length)
            sounds.play('clack', 0.29 * close(mill), 0.67, pan(mill), 0, 0.11, 0.12)
        }
        if (changed('parked', state.parked.length) && state.parked.length)
          burst(tree.x, 5.8, tree.z, 90, 3.7)
        if (state.phase === 'working') {
          const remaining = Math.max(0, state.deadline - now)
          if (
            changed('dusk', state.dusk ? 1 : 0) &&
            remaining > duskDuration(state.days, state) - 2000
          ) {
            const call = (['howl', 'december', 'chorus'] as const)[(state.day - 1) % 3]
            sounds.play(call, 0.172, state.day < 4 ? 1 : 0.938, state.day % 2 ? -0.34 : 0.27)
          }
          if (remaining < 10000 && changed('last', Math.ceil(remaining / 1000)))
            sounds.play('clack', 0.19, 0.69)
        }
        // A trap cancels the sound as well as the wind-up. Joiners pick
        // up only the remaining part of the throw, timed to release.
        const boss = state.enemies.find((e) => e.kind === 'santa' && e.attackAt > now)
        if (!boss) silenceWarning()
        else if (changed('boss', boss.attackAt)) {
          silenceWarning()
          const left = boss.attackAt - now
          const elapsed = Math.max(0, attackSpec(boss).windup - left)
          if (boss.attack === 'coal') {
            const gain = Math.max(close(boss), close(boss.attackPos))
            // Skip the quiet lead-in so the rush still peaks at release
            // (1.18s in the recording) without pitching it up an octave.
            const rate = 1.36
            warning = sounds.play(
              'pitch',
              0.54 * gain,
              rate,
              pan(boss),
              0,
              Math.max(0, 1.18 - ((left - coalFlight) * rate) / 1000),
            )
          } else if (boss.attack === 'stomp') {
            const rate = 0.819 * santaTempo
            warning = sounds.play(
              'cowbells',
              0.67 * close(boss),
              rate,
              pan(boss),
              0,
              (elapsed * rate) / 1000,
            )
          } else if (elapsed < 450 / santaTempo) {
            // Cut the snarl on contact or interruption, before the next tell.
            warning = sounds.play('growl', 0.42 * close(boss), 0.83, pan(boss), 0, 0.08)
          }
        }
        // One spatial reminder at the onset of a nearby wind-up. Events
        // are indexed by species and live slot, never by lifetime spawn ID.
        for (const [i, e] of state.enemies.entries()) {
          if (e.kind === 'santa') continue
          if (
            changed('windup' + i, e.attackAt) &&
            now >= nextWarning &&
            e.attackAt > now &&
            soundDistance(me, e) < 10.5
          ) {
            if (e.kind === 'minion') sounds.play('strike', 0.26 * close(e), 0.72, pan(e))
            else
              sounds.play(
                e.kind === 'wolf' ? 'snarl' : 'growl',
                0.41 * close(e),
                e.kind === 'bear' ? (e.quick ? 1.14 : 0.78) : 0.89 + Math.random() * 0.17,
                pan(e),
              )
            nextWarning = now + 512
          }
          if (e.kind === 'wolf' || e.kind === 'bear') {
            const danger = soundDistance(me, e) < 14
            if (changed('warn' + e.id, danger ? 1 : 0) && !e.attackAt)
              sounds.play('growl', 0.218, e.kind === 'wolf' ? 1.27 : 0.765, pan(e))
          }
        }
      }
      // A lethal attack and the switch into the tally/defeat can be in
      // the same packet. Dispatch its last sound once across that boundary.
      for (const f of state.flashes) {
        if (seen.has(f.id) || now < f.at) continue
        seen.add(f.id)
        if (seen.size > 256) seen.delete(seen.values().next().value!)
        if (now - f.at > 510 || indoors(me) !== indoors(f)) continue
        const y = elevation(f.x, f.z),
          vol = close(f),
          side = pan(f)
        const jitter = 0.93 + Math.random() * 0.115
        if (f.timberId) {
          sounds.play('chop', 0.66 * vol, 0.86 * jitter, side)
          continue
        }
        switch (f.kind) {
          case 'icicle':
            // Just the crack, before the splash in the frozen pond recording.
            sounds.play('ice-break', 0.67 * vol, 1.26 * jitter, side, 0, 0, 0.19)
            burst(f.x, y + (f.height ?? 3.5), f.z, 24, 1.35)
            break
          case 'recorderSqueak':
            sounds.play('recorder-squeak', 0.49 * vol, jitter, side)
            break
          case 'wolfHowl': {
            // Keep the lone opening call anchored to the trail as the listener turns.
            const level = 0.67 / (1 + 0.012 * soundDistance(me, f))
            // A first click may also be unlocking audio. Retry until the flash expires.
            if (!sounds.play('howl', level, 0.94, pan(f), 0, 0.93, 3.65)) seen.delete(f.id)
            break
          }
          case 'sweep':
          case 'down': {
            // A knockout is also a sweep hit. Give each victim just one
            // voice, including when the last blow ends the siege.
            if (f.kind === 'sweep') {
              sounds.play('wallop', 1.18 / (1 + 0.078 * soundDistance(me, f)), 0.9 * jitter, side)
              if (
                state.flashes.some(
                  (q) => q.kind === 'down' && q.at === f.at && q.victimId === f.victimId,
                )
              )
                break
            }
            const seat = (f.victimId && state.players[f.victimId]?.i) || 0
            const voice = screams[nextScream++ % screams.length]
            sounds.play(
              voice,
              (f.kind === 'sweep' ? 0.56 : 0.63) * vol,
              voice === 'elf-wilhelm'
                ? 1
                : [0.94, 1.03, 0.86, 0.98, 1.07, 1.12, 1.16, 0.91, 1.01, 0.82][seat],
              side,
              0.065,
            )
            break
          }
          case 'caw': {
            // Each flock has three voices. Calls fade with distance.
            const bird = f.crowId ?? 0
            const level = (1 - T.MathUtils.smoothstep(soundDistance(me, f), 8, 28)) * vol
            const rate = [1.08, 0.92, 0.975][bird % 3] * jitter
            const crow = state.crows.find((c) => c.id === bird)
            if (crow?.mode === 'rise') sounds.play('wings', 0.32 * level, rate, side)
            if (crow) sounds.play(bird % 3 === 1 ? 'caw-rough' : 'caw', 0.54 * level, rate, side)
            break
          }
          case 'crowDown':
            sounds.play('wings', 0.38 * vol, 0.82 * jitter, side)
            burst(f.x, y + (f.height ?? 1), f.z, 18, 1.9)
            break
          case 'crowMiss':
            break
          case 'crowHit':
            // The wing rush is also audible on a miss. Only contact
            // produces the short thwack and the blood event.
            if (soundDistance(me, f) < 16) sounds.play('slap', 0.38 * vol, 1.58 * jitter, side)
            break
          case 'glance':
            sounds.play('slap', 0.19 * vol, 1.44 * jitter, side)
            break
          case 'teamSlap':
            sounds.play('slap', 0.54 * vol, 0.91 * jitter, side)
            sounds.play('wallop', 0.42 * vol, 1.18 * jitter, side)
            burst(f.x, y + 0.78, f.z, 20, 1.72)
            break
          case 'evade':
            sounds.play('blade', 0.29 * vol, 1.08 * jitter, side)
            break
          case 'guardHit':
            sounds.play('strike', 0.47 * vol, 0.8 * jitter, side)
            sounds.play('wallop', 0.46 * vol, 0.95 * jitter, side)
            break
          case 'miss':
            sounds.play('blade', 0.27 * vol, 0.63 * jitter, side)
            break
          case 'wolfMiss':
            sounds.play('blade', 0.19 * vol, 0.75 * jitter, side)
            break
          case 'block':
          case 'parry':
            sounds.play('strike', 0.6 * vol, f.kind === 'parry' ? 1.48 : 0.87, side)
            if (f.kind === 'parry') sounds.play('chime', 0.37 * vol, 1.41, side)
            burst(f.x, y + 1.18, f.z, f.kind === 'parry' ? 32 : 10, 2.1)
            break
          case 'chop':
          case 'cut':
          case 'counter':
            if (f.weapon) cut(f.weapon, (f.kind === 'counter' ? 1.24 : 1) * vol, jitter, side)
            // The jaws and the sword share the victim's reaction. Only a
            // weapon adds a blade sound, and deaths have their own voice.
            if (f.enemyKind === 'wolf')
              sounds.play('wolf-whine', 0.3 * vol, 1.12 * jitter, side, 0.035, 0, 0.7)
            else if (f.enemyKind === 'bear' || f.enemyKind === 'santa')
              sounds.play(
                'growl',
                0.42 * vol,
                (f.enemyKind === 'bear' ? 0.92 : 0.68) * jitter,
                side,
                0.035,
                0.16,
                0.55,
              )
            else
              sounds.play(
                'elf-cry',
                0.38 * vol,
                (f.enemyKind === 'minion' ? 1.24 : 1) * jitter,
                side,
                0.035,
              )
            if (!f.weapon) break
            burst(
              0.7 * f.x + 0.3 * f.from.x,
              y + 0.91,
              0.7 * f.z + 0.3 * f.from.z,
              f.kind === 'counter' ? 26 : 12,
              1.98,
            )
            break
          case 'wolfBite':
          case 'bearBite':
            sounds.play(
              f.kind === 'wolfBite' ? 'wolf-bite' : 'bear-bite',
              0.79 * vol,
              jitter,
              pan(f.from),
            )
            break
          case 'wolfDeath':
            if (f.weapon) cut(f.weapon, vol, jitter, side)
            sounds.play('wolf-fall', 0.681 * vol, jitter * 0.91, side)
            sounds.play('wolf-whine', 0.328 * vol, jitter * 0.873, side, 0.093)
            break
          case 'stomp':
            sounds.play('stomp', 1.06 / (1 + 0.064 * soundDistance(me, f)), 0.91 * jitter, pan(f, 0.62))
            break
          case 'coal':
            sounds.play('boom', 0.52 * vol, 1.32 * jitter, side)
            sounds.play('cinder', 0.88 * vol, 0.84 * jitter, side)
            break
          case 'fuse':
            sounds.play('strike', 0.32 * vol, 1.61, side)
            break
          case 'cannonDrop': {
            const weight = (f.shotPower ?? 1) * vol
            sounds.play('wallop', 0.74 * weight, 0.69, side, 0.13)
            sounds.play('timber-snow', 0.69 * weight, 0.87, side, 0.14, 0, 0.72)
            sounds.play('rack', 0.23 * weight, 0.75, side, 0.16, 0, 0.61)
            break
          }
          case 'turret': {
            const flight = turrets.fire(f, now)
            const source = pan(f.from)
            const level = close(f.from)
            sounds.play('shotgun', 0.47 * level, 0.84 * jitter, source, 0, 0, 0.29)
            sounds.play('boom', 0.65 * level, 1.18 * jitter, source, 0.012, 0, 0.45)
            sounds.play('powder', 0.42 * vol, 1.54 * jitter, side, flight, 0, 0.51)
            break
          }
          case 'cannon': {
            const level = 1 / (1 + 0.06 * soundDistance(me, f))
            sounds.play('shotgun', level, 0.67, side)
            sounds.play('boom', level * 0.91, 0.72, side, 0.018)
            sounds.play('powder', level * 0.67, 0.79, pan(f, 0.54), 0.063)
            burst(f.x, y + (f.height ?? 1.7), f.z, 46, 2.35)
            break
          }
          case 'cannonHit':
            sounds.play('powder', 1.13 / (1 + 0.038 * soundDistance(me, f)), 0.91, pan(f, 0.66))
            sounds.play('cinder', vol * 0.81, 0.77, side)
            break
          case 'blast':
            if (f.barrelId !== undefined) {
              sounds.play(
                'powder',
                1.06 / (1 + 0.064 * soundDistance(me, f)),
                0.96 + 0.055 * Math.random(),
                pan(f, 0.53),
              )
            } else {
              sounds.play('powder', 0.96 / (1 + 0.064 * soundDistance(me, f)), 1.19 * jitter, pan(f, 0.6))
              sounds.play('strike', 0.37 * vol, 1.56 * jitter, pan(f, 1, -0.32), 0.09, 0, 0.42)
              sounds.play('strike', 0.21 * vol, 1.94 * jitter, pan(f, 1, 0.32), 0.24, 0, 0.34)
            }
            break
          case 'snow':
            sounds.play('timber-snow', 0.52 * vol, 1.3 * jitter, side, 0, 0, 0.54)
            break
          case 'shotgun': {
            const gain = close(f.from),
              direction = pan(f.from)
            sounds.play('shotgun', 0.71 * gain, jitter * 0.94, direction)
            sounds.play('rack', 0.59 * gain, 0.94, direction, rackDelay / 1000)
            shotgun.fire(state, f, now)
            break
          }
          case 'bow': {
            const power = f.shotPower ?? 1
            sounds.play(
              'bow',
              (0.23 + 0.51 * power) * close(f.from),
              1.32 - 0.42 * power,
              pan(f.from),
            )
            break
          }
          case 'arrowHit':
            sounds.play('arrow-hit', (0.53 + 0.42 * (f.shotPower ?? 1)) * vol, jitter, side)
            if (!f.damage) burst(f.x, y + (f.height ?? 0), f.z, 9, 0.74)
            break
          case 'hit':
            // A single shot or blast can produce several impact flashes.
            burst(f.x, y + (f.height ?? 0.68), f.z, 16, 1.67)
            break
          default: {
            const clip = {
              wood: 'chop',
              ore: 'strike',
              revive: 'wisp',
            } as const
            sounds.play(clip[f.kind], 0.42 * close(f.from), 1, pan(f.from))
            burst(f.x, y + (f.height ?? 0.68), f.z, 16, 1.67)
          }
        }
      }
      shotgun.update(now)
      turrets.update(state, now)
      for (let i = 0; i < count; i++) {
        const k = i * 3
        if (age[i] <= 0) {
          positions[k + 1] = -100
          continue
        }
        age[i] -= dt
        speed[k + 1] -= 6.8 * dt
        for (let j = k; j < k + 3; j++) positions[j] += speed[j] * dt
      }
      g.attributes.position.needsUpdate = true
    },
  }
}
