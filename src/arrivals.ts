import * as T from 'three'
import { indoors } from './game/interior.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { live, type World } from './game/world.ts'
import { spawn } from './game/yard.ts'
import { turbulence } from './noise.ts'
import { billboards } from './plume.ts'
import { random } from './random.ts'

// Soft mint clouds and four-point gold stars share a single draw, even
// when a guest discovers all five companions in the first room snapshot.
const material = () =>
  new T.ShaderMaterial({
    uniforms: { clouds: { value: turbulence } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec4 origin, tint;
    varying vec2 q;
    varying vec4 v;
    void main() {
      vec4 eye=modelViewMatrix*vec4(origin.xyz,1.);
      v=tint;
      v.z*=smoothstep(.8,2.7,-eye.z);
      q=position.xy;
      eye.xy+=q*origin.w;
      gl_Position=projectionMatrix*eye;
    }`,
    fragmentShader: `
    uniform sampler2D clouds;
    varying vec2 q;
    varying vec4 v;
    void main() {
      float seed=v.x, t=v.y, r=length(q);
      if(v.w<.5) {
        vec2 uv=q*.35+vec2(seed,seed*2.-t*.27);
        float n=texture2D(clouds,uv).r-.5+.4*(texture2D(clouds,uv*2.65+t*.33).r-.5);
        float edge=r+.66*n;
        float a=(1.-smoothstep(.36,.94,edge))*(1.-smoothstep(.73,1.,r));
        float light=smoothstep(.03,.96,1.-r+.28*q.y+.72*n);
        vec3 mist=mix(vec3(.036,.71,.57),vec3(1.,.99,.77),light);
        gl_FragColor=vec4(mist,a*v.z);
      } else {
        vec2 p=abs(q)*vec2(1.21,.95);
        float star=1.-smoothstep(.76,.95,p.x+p.y+10.*p.x*p.y);
        vec3 gold=mix(vec3(1.,.48,.023),vec3(1.,1.,.78),star);
        gl_FragColor=vec4(gold,v.z*min(1.,star+.86*exp(-5.*r*r)));
      }
      #include <colorspace_fragment>
    }`,
  })

const smooth = T.MathUtils.smoothstep
const revealAt = 0.15
const smoke = 10
const rng = random(2512)
const particles = Array.from({ length: smoke + 21 }, (_, i) => ({
  angle: i * 2.39996,
  seed: rng() * 7,
  height: i < smoke ? 0.23 + 0.36 * (i % 5) : 0.25 + 1.34 * rng(),
  size: i < smoke ? 0.52 + rng() * 0.23 : 0.054 + rng() ** 2 * 0.154,
  life: i < smoke ? 0.44 + rng() * 0.22 : 0.65 + rng() * 0.41,
}))
const lifetime = Math.max(...particles.map((p) => p.life))

export function arrivalMagic(scene: T.Scene) {
  const { mesh, origins, colors, show } = billboards(
    scene,
    spawn.length * particles.length,
    material(),
  )
  const seats = spawn.map(() => ({ id: '', age: Infinity, x: 0, y: 0, z: 0 }))
  let started = false
  function reset() {
    started = mesh.visible = false
    for (const seat of seats) seat.id = ''
  }
  reset()
  function update(s: World, actors: Elf[], dt: number, reducedMotion: boolean) {
    const waiting = s.phase === 'waiting'
    if (!waiting && !live(s)) {
      reset()
      return actors
    }
    let n = 0,
      delay = 0,
      revealing = false
    for (const seat of seats) if (seat.id && !s.players[seat.id]?.connected) seat.id = ''
    for (const p of actors) {
      const seat = seats[p.i]
      if (seat.id !== p.id) {
        seat.id = p.id
        // A shift already underway must not replay the whole crew's entry.
        const arrive = waiting ? p !== actors[0] || p.i !== 0 : started && !indoors(p)
        seat.age = arrive ? -delay : Infinity
        if (arrive && waiting) delay += 0.09
        seat.x = p.x
        seat.y = elevation(p.x, p.z) + p.y
        seat.z = p.z
      }
      if (reducedMotion) seat.age = Infinity
      if (seat.age >= lifetime) continue
      // Use display time across the switch from preview to network time.
      seat.age += dt
      if (seat.age < revealAt) revealing = true
      if (seat.age <= 0) continue
      // In the portrait the puff travels with the camera. In play the elf
      // can immediately run out of it, leaving the magic at their feet.
      const x = waiting ? p.x + 0.45 * Math.sin(p.face) : seat.x
      const y = waiting ? elevation(p.x, p.z) : seat.y
      const z = waiting ? p.z - 0.45 * Math.cos(p.face) : seat.z
      for (const [i, bit] of particles.entries()) {
        const t = seat.age / bit.life
        if (t >= 1) continue
        const star = i >= smoke
        const bloom = 1 - Math.exp(-t * 11)
        const arc = bit.angle + p.i * 2 + t * (star ? 1.8 : 0.8)
        const radius = bloom * (star ? 0.48 + 0.046 * bit.seed : 0.17 + 0.43 * t)
        const lift = star ? t * (1.37 + 0.31 * bit.seed - 1.61 * t) : t * 0.62
        const pulse = star ? 0.76 + 0.24 * Math.sin(17 * t + bit.seed) : 1
        const alpha = smooth(t, 0, 0.13) * (1 - smooth(t, star ? 0.54 : 0.24, 1))
        origins.setXYZW(
          n,
          x + radius * Math.cos(arc),
          y + bit.height + lift,
          z + radius * Math.sin(arc),
          bit.size * bloom * pulse,
        )
        colors.setXYZW(n++, bit.seed, t, alpha * (star ? 1 : waiting ? 0.94 : 0.5), Number(star))
      }
    }
    started = true
    if (n || mesh.visible) show(n)
    if (!waiting || !revealing) return actors
    // Swap the red preview for the assigned costume inside the cloud.
    // Draw the other portraits as their individual puffs reach full size.
    if (seats[actors[0].i].age < revealAt) return [{ ...actors[0], i: 0 }]
    return actors.filter((p) => seats[p.i].age >= revealAt)
  }
  return { reset, update }
}
