import * as T from 'three'
import { attackSpec, coalFlight, coalImpact, santaTempo } from './game/combat.ts'
import { clamp, dist, type Vec } from './game/geometry.ts'
import { actorRise, snowCover, snowDepth } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import type { Enemy, World } from './game/world.ts'
import { glow, mix, random } from './models.ts'
import { plumeLayer } from './plume.ts'
import { snowHeight } from './snow.ts'
import { coalRelease } from './visitor.ts'

// Negative time is the tell. The outside edge always marks the actual
// radius. The moving inner line reaches that edge at the moment of impact.
// A boot cracks the snow outwards. Coals have an inward-moving crosshair.
const warning = `
uniform float clock;
uniform float duration;
uniform float radius;
uniform bool fire;
varying vec2 p;
float line(float d, float w){
  return 1.-smoothstep(w, w+max(fwidth(d),.012), abs(d));
}
void main(){
  float d=length(p);
  float a=atan(p.y,p.x);
  float l=d/radius;
  if(l>1.56) discard;
  vec3 hot=fire?vec3(1.,.089,.011):vec3(.245,.542,1.);
  vec3 light=fire?vec3(1.,.811,.136):vec3(.808,.995,1.);
  float angles=abs(fract(a*1.90986+.5)-.5);
  float alpha;
  vec3 color;
  if(clock<0.){
    float f=clamp(1.+clock/duration,0.,1.);
    float beat=.5+.5*cos(18.*f+14.*f*f);
    float rim=line(d-radius+.085,.066);
    float timer=line(d-mix(.35,radius-.132,f),.033+.019*beat);
    float fill=1.-smoothstep(.976,1.,l);
    float sigil;
    if(fire) {
      float arms=min(abs(p.x),abs(p.y));
      float target=line(d-mix(1.163,.291,f),.038)+line(arms,.037)*step(d,1.38)*step(.12,d);
      float hooks=line(d-radius+.19+angles*.66,.058)*step(angles,.39);
      sigil=clamp(target+hooks,0.,1.);
    }else{
      float teeth=step(angles,.33)*(line(d-radius+.53-angles*.83,.037)+.47*line(d-radius+.73-angles*.83,.032));
      sigil=clamp(teeth+line(l-.16,.008),0.,1.);
    }
    float pulse=smoothstep(-.51,-.43,clock);
    vec3 edge=mix(hot,light,.28*beat+.55*pulse);
    vec3 inside=fire?vec3(.75,.026,.003):vec3(.072,.23,.83);
    color=mix(inside,edge,clamp(rim+sigil,0.,1.));
    color=mix(color,light,timer);
    alpha=clamp(.911*rim+.882*timer+.894*sigil+fill*(.124+.055*beat+.096*pulse),0.,1.);
  }else{
    float wave=1.41*(1.-exp(-6.*clock));
    float halo=exp(-7.3*abs(wave-l)-clock*2.9);
    float core=exp(-1.7*l*l-clock*5.8);
    float flash=clamp(1.7*core+2.6*halo,0.,1.);
    if(fire){
      float r=d+.077*sin(7.*a)+.086*sin(13.*a);
      float ash=(1.-smoothstep(.117,2.1,r))*smoothstep(.063,.35,clock)*(1.-smoothstep(.317,1.32,clock));
      color=mix(vec3(.074,.03,.036),mix(hot,light,flash),flash);
      alpha=clamp(.74*ash+flash,0.,1.);
    }else{
      float crack=abs(fract(a*2.06901+.083*sin(3.*d+a*4.)+.043*sin(11.*d-a*6.))-.5);
      float splits=line(crack,.022)*(1.-smoothstep(.61,1.19,l))*smoothstep(l,l+.24,wave);
      float frost=splits*(1.-smoothstep(.12,.95,clock));
      color=mix(vec3(.034,.093,.267),light,clamp(flash+frost,0.,1.));
      alpha=clamp(flash+frost,.0,.94);
    }
  }
  gl_FragColor=vec4(color,alpha);
  #include <colorspace_fragment>
}`

// Small splits between the coal's angular scales reveal its hot core.
// Paint a darker crust on each triangle, without allocating a light.
function charcoal(parent: T.Group) {
  const heart = new T.Mesh(
    new T.IcosahedronGeometry(0.469, 1),
    new T.MeshBasicMaterial({ color: 0xff9117 }),
  )
  const rng = random(261)
  const points = heart.geometry.attributes.position
  // Move the duplicated corners together, then pull individual pieces
  // back from the fault lines by different amounts.
  const grain = random(277)
  const lumps = new Map<string, T.Vector3>()
  for (let i = 0; i < points.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(points, i)
    const key = v
      .toArray()
      .map((a) => Math.round(a * 100))
      .join()
    if (!lumps.has(key)) {
      v.x += 0.167 * (grain() - 0.5)
      v.y += 0.151 * (grain() - 0.5)
      v.z += 0.164 * (grain() - 0.5)
      lumps.set(key, v.setLength(0.398 + 0.147 * grain()))
    }
    const warped = lumps.get(key)!
    points.setXYZ(i, warped.x, warped.y, warped.z)
  }
  const ring = new T.Vector3(),
    middle = new T.Vector3()
  const vertices: number[] = [],
    colors: number[] = []
  const rgb = new T.Color()
  for (let i = 0; i < points.count; i += 3) {
    middle.set(0, 0, 0)
    for (let j = 0; j < 3; j++) middle.add(ring.fromBufferAttribute(points, i + j))
    middle.multiplyScalar(1 / 3)
    const scale = 1.123 + rng() * 0.214
    const edges = Array.from({ length: 3 }, () => 0.075 + grain() ** 3 * 0.291)
    const dark = rgb
      .set(0x150d16)
      .lerp(new T.Color(0x982114), rng() ** 4)
      .clone()
    function corner(j: number, outer: boolean) {
      ring
        .fromBufferAttribute(points, i + j)
        .lerp(middle, edges[j] * (outer ? 1 : 0.163))
        .multiplyScalar(outer ? scale : 0.991)
      vertices.push(ring.x, ring.y, ring.z)
      rgb.set(0xff4e08)
      if (outer) rgb.copy(dark)
      colors.push(rgb.r, rgb.g, rgb.b)
    }
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3
      corner(j, false)
      corner(k, false)
      corner(j, true)
      corner(k, false)
      corner(k, true)
      corner(j, true)
    }
    for (let j = 0; j < 3; j++) corner(j, true)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  heart.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
  parent.add(heart)
  return heart
}

const up = new T.Vector3(0, 1, 0)
const smooth = T.MathUtils.smoothstep
const flight = coalFlight / 1000

// One throw at a time. The release is the socket at the exact end of
// the throw. A spectator joining during flight sees the same arc.
export function assault(scene: T.Scene) {
  const root = new T.Group()
  scene.add(root)
  root.visible = false
  const clock = { value: 0 },
    radius = { value: 1 },
    duration = { value: 1 },
    fire = { value: false }
  const snow = new T.PlaneGeometry(13.8, 13.8, 30, 30).rotateX(-Math.PI / 2)
  const ring = new T.Mesh(
    snow,
    new T.ShaderMaterial({
      uniforms: { clock, radius, duration, fire },
      vertexShader: `varying vec2 p;
      void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: warning,
      transparent: true,
      depthWrite: false,
    }),
  )
  ring.renderOrder = 2
  root.add(ring)
  const rock = charcoal(root)
  const heat = glow(root, 0, 0, 0, 4.3, 0xff5912, 0.693)
  const flash = glow(root, 0, 0.581, 0, 10, 0xff9933, 1)
  // Follow the real coal socket and the impact, including for a late
  // spectator. Keep the light outside the hidden effect group so the
  // light count (and compiled material programs) never changes mid-fight.
  const spill = new T.PointLight(0xff7822, 0, 8, 1.72)
  scene.add(spill)
  const vapor = plumeLayer(root, clock, 36)
  const rng = random(528)
  const chips = Array.from({ length: 117 }, (_, i) => {
    const azimuth = 2.39996 * i + 0.44 * rng()
    const side = i < 36 ? 1 : 0.28 + 0.72 * rng()
    return {
      dx: Math.sin(azimuth),
      dz: Math.cos(azimuth),
      drift: side,
      age: rng(),
      scale: 0.63 + 0.89 * rng(),
      speed: 1.38 + 5.35 * rng(),
      spin: 7 + rng() * 19,
    }
  })
  const shards = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial(),
    chips.length,
  )
  const tmp = new T.Object3D(),
    color = new T.Color()
  shards.setColorAt(0, color)
  shards.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shards.instanceColor!.setUsage(T.DynamicDrawUsage)
  shards.frustumCulled = false
  root.add(shards)
  const aim = new T.Vector3(),
    tip = new T.Vector3()
  let at = 0,
    lift = 2
  let lastCover = 0
  function place(kind: 'stomp' | 'coal', q: Vec, cover = 0) {
    const spec = attackSpec({ kind: 'santa', attack: kind })
    radius.value = spec.radius
    duration.value = spec.windup * 0.001
    fire.value = kind === 'coal'
    if (
      root.visible &&
      root.position.x === q.x &&
      root.position.z === q.z &&
      Math.abs(cover - lastCover) < 0.005
    )
      return
    lastCover = cover
    const h = elevation(q.x, q.z) + snowDepth(q.x, q.z, cover)
    root.position.set(q.x, h, q.z)
    const points = snow.attributes.position
    for (let i = 0; i < points.count; i++) {
      const x = q.x + points.getX(i),
        z = q.z + points.getZ(i)
      const surface = Math.max(elevation(x, z), snowHeight(x, z)) + snowDepth(x, z, cover)
      points.setY(i, surface - h + 0.091)
    }
    points.needsUpdate = true
  }
  function arc(q: T.Vector3, u: number) {
    const rise = 4 * lift * u * (1 - u)
    q.set(aim.x * (1 - u), mix(aim.y, 0.379, u) + rise, aim.z * (1 - u))
  }
  function draw(seconds: number, camera: T.Camera) {
    // The warning pulse still coincides with the elf's jump window.
    // Accelerate the coals, sparks and impact so the next tell is clear.
    const t = seconds * santaTempo
    clock.value = seconds < 0 ? seconds : t
    root.visible = true
    shards.count = 0
    const burning = fire.value,
      moving = seconds >= -flight
    const live = burning && t < 0
    const fraction = clamp(1 + seconds / flight, 0, 1)
    const scale = live ? smooth((seconds + duration.value) * santaTempo, 0, 0.453) : 1
    const eye = camera.position
    rock.visible = live
    heat.visible = live
    flash.visible = t >= 0 && t < 0.61
    spill.intensity = 0
    if (live) {
      if (moving) arc(rock.position, fraction)
      rock.rotation.set(1.571 + t * 5.2 + fraction * 3.1, t * 4.36 + fraction * 1.5, t * 3.117)
      rock.scale.set(1, 0.979, 0.905).multiplyScalar(scale)
      heat.position.copy(rock.position)
      heat.scale.setScalar((3.78 + 0.371 * Math.sin(t * 40)) * scale)
      tip.copy(rock.position).add(root.position)
      heat.material.opacity = 0.843 * smooth(tip.distanceTo(eye), 1.7, 3.49)
      spill.position.copy(tip)
      spill.color.setHex(0xff7822)
      spill.intensity = scale * scale * (14.2 + 1.3 * Math.sin(t * 40) + 0.72 * Math.sin(t * 57))
    } else if (flash.visible) {
      flash.material.color.set(burning ? 0xff9428 : 0xb3e6ff)
      flash.material.opacity =
        (burning ? 1.43 : 0.633) *
        Math.exp(-6.84 * t) *
        smooth(root.position.distanceTo(eye), 1.11, 3.48)
      spill.position.copy(root.position)
      spill.position.y += burning ? 1.03 : 0.64
      spill.color.setHex(burning ? 0xff6a1b : 0x82dfff)
      spill.intensity = (burning ? 23 : 16) * Math.exp(-6.84 * t) * (1 - smooth(t, 0.4, 0.61))
    }
    // Taper the wake along the ballistic path. Coals spin and spark in
    // Santa's hand. The stomp stays visually quiet until contact.
    let billows = 0
    for (let i = 0; i < chips.length && (t >= 0 || live); i++) {
      const b = chips[i],
        pos = tmp.position
      if (live) {
        const tail = (b.age + 3.48 * t + 9) % 1
        const u = fraction - 0.386 * tail
        if (moving) arc(pos, Math.max(u, 0))
        else pos.copy(rock.position)
        const r = (0.443 + tail * 0.333) * b.drift * scale
        pos.x += b.dx * r
        pos.y += tail * (moving ? 0.57 : 1.12) * scale + 0.101
        pos.z += b.dz * r
        if (i < 25) {
          const width = b.scale * (1 - tail * 0.26) * scale * (moving ? 0.473 : 0.389)
          vapor.origins.setXYZW(billows, pos.x, pos.y, pos.z, width)
          vapor.colors.setXYZW(billows++, b.spin, 1.144 - tail * 0.686, (1 - tail ** 2) * 0.89, 0)
        }
        if (i >= 88) break
        const w = 0.038 * (1 - tail * 0.761) * b.scale * scale
        tmp.scale.set(w, w * (moving ? 3.39 : 1.93), w)
        color.setRGB(1.79, 0.26 + 0.86 * b.age, 0.019)
      } else {
        const lag = t - b.age * 0.054
        if (lag < 0) continue
        const plume = i < 32
        const snow = !burning || i < 9
        const u = clamp(lag / (snow ? 0.711 : 1.21), 0, 1)
        const spread = 1 - Math.exp(-lag * (snow ? 7.16 : 10.78))
        const r =
          spread * (snow ? radius.value * (0.73 + 0.397 * b.age) : 0.39 + 1.18 * b.drift * b.scale)
        if (plume && u < 1) {
          const height = snow
            ? 0.17 + b.drift * 0.272 + lag * 0.457
            : 0.36 + 0.52 * spread + b.speed * 0.347 * lag
          const width = (snow ? 1.07 : 1.29) * b.scale * (0.196 + 0.776 * spread)
          vapor.origins.setXYZW(billows, b.dx * r, height, b.dz * r, width)
          vapor.colors.setXYZW(
            billows++,
            b.spin,
            1.2 - 1.745 * lag,
            (snow ? 0.597 : 0.91) * (1 - u * u),
            Number(snow),
          )
        }
        const drift = (burning ? 9.19 : 11.77) * b.drift * lag
        const h = 0.15 + b.speed * (burning ? 1.311 : 0.956) * lag - 9.81 * lag * lag
        if (h < 0) continue
        pos.set(b.dx * drift, h, b.dz * drift)
        const w = clamp(h * 4, 0.1, 1) * b.scale
        if (burning && i % 4 !== 0) {
          tmp.scale.set(0.044, 0.191, 0.043).multiplyScalar(w)
          color.setRGB(1.68, 0.141 + b.age, 0.017)
        } else {
          tmp.scale.set(0.094, 0.149, 0.074).multiplyScalar(w)
          if (burning) color.setHex(0x431b22)
          else color.setRGB(0.4 + b.age * 0.57, 0.58 + b.age * 0.41, 1)
        }
      }
      tmp.rotation.set(t * b.spin, b.age * 6, t * 6.9 + i)
      tmp.updateMatrix()
      shards.setColorAt(shards.count, color)
      shards.setMatrixAt(shards.count++, tmp.matrix)
    }
    vapor.show(billows)
    shards.visible = shards.count > 0
    shards.instanceMatrix.needsUpdate = true
    shards.instanceColor!.needsUpdate = true
  }
  function reset() {
    at = 0
    root.visible = false
    spill.intensity = 0
  }
  return {
    spill,
    prepare(camera: T.Camera) {
      place('coal', { x: 0, z: 0 })
      aim.set(-1.6, 6.18, -4)
      draw(-0.24, camera)
    },
    reset,
    update(s: World, now: number, boss: Enemy | undefined, hand: T.Vector3, camera: T.Camera) {
      if (s.phase !== 'siege') return reset()
      const cover = snowCover(s, now)
      if (boss?.attackAt && (boss.attack === 'coal' || boss.attack === 'stomp')) {
        const throwing = boss.attack === 'coal'
        const t = Math.min(-0.001, (now - boss.attackAt) / 1000)
        const pos = throwing ? coalImpact(s, boss) : boss.attackPos
        place(boss.attack, pos, cover)
        at = 0
        if (throwing) {
          if (t < -flight) {
            if (!Number.isFinite(hand.x)) return reset()
            rock.position.copy(hand).sub(root.position)
          } else {
            aim.copy(coalRelease).applyAxisAngle(up, -boss.yaw)
            aim.x += boss.x - root.position.x
            aim.z += boss.z - root.position.z
            aim.y += elevation(boss.x, boss.z) + actorRise(s, boss, cover) - root.position.y
            lift = 1.962 + 0.042 * dist(boss, pos)
          }
        }
        draw(t, camera)
        return
      }
      // A trap or retreat can cancel a throw. Never play an unconfirmed hit.
      for (const f of s.flashes)
        if ((f.kind === 'coal' || f.kind === 'stomp') && f.at > at) {
          place(f.kind, f, cover)
          at = f.at
        }
      if (!at || now - at > 1300 / santaTempo) return reset()
      draw(Math.max(0, (now - at) * 0.001), camera)
    },
  }
}
