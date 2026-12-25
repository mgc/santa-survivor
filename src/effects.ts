import * as T from 'three'
import { dist } from './game/geometry.ts'
import { type Elf } from './game/player.ts'
import { type World } from './game/world.ts'
import { mill, chest, tree } from './game/yard.ts'
import { audio } from './audio.ts'
import { elevation } from './game/terrain.ts'
import { live } from './game/world.ts'
import { isToy } from './game/items.ts'

export function effects(s: T.Scene) {
  const sounds = audio()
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
  let seen = 0,
    nextWarning = 0
  return {
    burst,
    delivered(id: number, position: T.Vector3) {
      // Two deliveries can land in a single snapshot. Celebrate each at its own wheels.
      if (changed('parked' + id, 1)) {
        sounds.play('chime', 0.29, 1 + Math.random() * 0.12)
        burst(position.x, 0.51, position.z, 52, 2.23)
      }
    },
    step(p: Elf) {
      const vol = me?.i === p.i ? 0.138 : 0.077 / (1 + 0.19 * dist(p, me ?? p))
      sounds.play('step', vol, 0.84 + Math.random() * 0.2)
    },
    reset() {
      sounds.reset()
      age.fill(0)
      events.clear()
      seen = nextWarning = 0
    },
    update(state: World, people: Elf[], now: number, dt: number) {
      me = people[0]
      const playing = live(state),
        vacation = state.phase === 'vacation'
      const close = (v: { x: number; z: number }) => 1 / (1 + 0.135 * dist(me!, v))
      const slide = state.sleds.reduce((n, v) => Math.max(n, Math.hypot(v.vx, v.vz) * close(v)), 0)
      sounds.ambience(
        'wind',
        playing ? (state.weather === 'storm' ? 0.118 : state.dusk ? 0.072 : 0.037) : 0,
      )
      sounds.ambience('surf', vacation ? 0.21 : 0)
      sounds.ambience('sled', playing ? Math.min(0.21, slide * 0.038) : 0, 0.74 + slide * 0.04)
      if (changed('phase', state.round)) {
        if (state.phase === 'tally') sounds.play('bell', 0.77)
        if (state.phase === 'siege') sounds.play('ominous', 0.79)
        if (state.phase === 'freedom') sounds.play('chime', 0.71)
        if (state.phase === 'snowflake') sounds.play('wisp', 0.27, 0.76)
      }
      if (state.phase === 'snowflake' && changed('knowledge', 1 + Object.keys(state.chosen).length))
        sounds.play('wisp', 0.22, 1.49)
      if (playing) {
        for (const p of people) {
          const vol = close(p),
            y = elevation(p.x, p.z) + p.y
          if (changed('hit' + p.i, p.hitAt) && now - p.hitAt < 510) {
            sounds.play('slap', 0.72 * vol)
            burst(p.x, y + 1.39, p.z, 34, 1.96)
          }
          if (changed('use' + p.i, p.useAt) && now - p.useAt < 510) {
            const wisp = p.hand?.kind === 'bundle' && p.hand.items.at(-1) === 'wisp'
            const folded = isToy(p.hand) && p.hand.wrap
            sounds.play(
              wisp ? 'wisp' : folded ? 'wrap' : 'clack',
              0.32 * vol,
              0.9 + Math.random() * 0.24,
            )
            burst(p.x + 0.37 * Math.sin(p.aim), y + 0.9, p.z - 0.37 * Math.cos(p.aim), 9, 0.871)
          }
          if (changed('boost' + p.i, p.boostAt) && now - p.boostAt < 410) {
            sounds.play(
              p.hand?.kind === 'scissors' ? 'wrap' : p.hand?.kind === 'saw' ? 'chop' : 'strike',
              0.27 * vol,
              1.3 + Math.random() * 0.36,
            )
            burst(p.x + Math.sin(p.aim), y + 1, p.z - Math.cos(p.aim), 17, 0.89)
          }
          if (changed('weapon' + p.i, p.fireAt) && now - p.fireAt < 510) {
            if (p.hand?.kind === 'sword' || p.hand?.kind === 'cane')
              sounds.play('blade', 0.42 * vol, p.hand.kind === 'sword' ? 1 : 1.26)
          }
        }
        if (changed('wrap', state.fold?.toy.id ?? 0) && state.fold)
          sounds.play('wrap', 0.6 * close(state.players[state.fold.owner] ?? mill))
        for (const v of state.sleds) {
          const age = now - (v.unloadedAt ?? 0)
          if (v.unloadedAt && age >= 585 && age < 1030 && changed('unload' + v.id, v.unloadedAt)) {
            sounds.play('clack', 0.624 * close(chest), 0.69)
            burst(chest.x, 1.179, chest.z, 41, 1.482)
          }
        }
        const running = state.mill.running
        if (running && changed('whirr', now > running.finish - 580 ? running.id : 0))
          sounds.play('mill', 0.65 / (1 + 0.052 * dist(me, mill)))
        if (changed('output', state.made)) {
          burst(mill.x, 0.92, mill.z + 0.29, 43, 1.75)
          sounds.play('clack', 0.57 * close(mill), 0.67)
        }
        if (changed('parked', state.parked.length) && state.parked.length)
          burst(tree.x, 5.8, tree.z, 90, 3.7)
        if (state.phase === 'working') {
          const remaining = Math.max(0, state.deadline - now)
          if (changed('dusk', state.dusk ? 1 : 0)) sounds.play('howl', 0.27, 0.72)
          if (remaining < 10000 && changed('last', Math.ceil(remaining / 1000)))
            sounds.play('clack', 0.19, 0.69)
        }
        // One spatial reminder at the onset of a nearby wind-up. Events
        // are indexed by species and live slot, never by lifetime spawn ID.
        for (const [i, e] of state.enemies.entries()) {
          if (
            changed('windup' + i, e.attackAt) &&
            now >= nextWarning &&
            e.attackAt > now &&
            dist(me, e) < 10.5
          ) {
            if (e.kind === 'santa') sounds.play('growl', 0.42 * close(e), 0.72)
            else if (e.kind === 'minion') sounds.play('strike', 0.17 * close(e), 0.72)
            else sounds.play(e.kind === 'wolf' ? 'howl' : 'growl', 0.32 * close(e), 1.11)
            nextWarning = now + 512
          }
          if (e.kind === 'wolf' || e.kind === 'bear') {
            const danger = dist(me, e) < 14
            if (changed('warn' + e.id, danger ? 1 : 0))
              sounds.play(e.kind === 'wolf' ? 'howl' : 'growl', 0.34)
          }
        }
        for (const f of state.flashes) {
          if (f.id <= seen) continue
          seen = f.id
          const y = elevation(f.x, f.z),
            vol = close(f)
          const clip = {
            wood: 'chop',
            ore: 'strike',
            bow: 'bow',
            shotgun: 'shot',
            turret: 'shot',
            blast: 'boom',
            revive: 'wisp',
            hit: 'clack',
          } as const
          sounds.play(
            clip[f.kind],
            f.kind === 'blast' ? 0.69 * vol : 0.42 * close(f.from),
            f.kind === 'turret' ? 1.45 : 1,
          )
          burst(f.x, y + 0.68, f.z, f.kind === 'blast' ? 109 : 16, f.kind === 'blast' ? 3.52 : 1.67)
        }
      }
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
