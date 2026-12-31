import * as T from 'three'
import { compilePass, drawPixel } from './scene-draw.ts'
import { center } from './faces/geometry.ts'
import { buildFace, fittedCap } from './faces/rig.ts'
import { crownMount } from './crown.ts'
import { crownFor, type World } from './game/world.ts'
import { features, skinColor, targets } from './faces/head.ts'
import { contact, Models, random } from './models.ts'
import { names, type Elf } from './game/player.ts'
import { defaults, type Look } from './game/profile.ts'

// Shore models bake bare arms, legs and neck into the shirt and chair.
// Match craft.py's gamma and glTF's byte rounding. Never recolor a shared
// mesh in place, since two elves can choose the same outfit.
function beachwear(mesh: T.Mesh, source: T.BufferGeometry, look: Look, previous?: Look) {
  if (previous && previous.color !== previous.skin) mesh.geometry.dispose()
  mesh.geometry = source
  if (look.color === look.skin) return
  const [r, g, b] = skinColor(look.color)
    .convertLinearToSRGB()
    .toArray()
    .map((c) => c ** 2.2)
  const skin = skinColor(look.skin)
  mesh.geometry = source.clone()
  const color = mesh.geometry.attributes.color
  for (let j = 0; j < color.count; j++) {
    if (
      Math.abs(color.getX(j) - r) < 0.002 &&
      Math.abs(color.getY(j) - g) < 0.002 &&
      Math.abs(color.getZ(j) - b) < 0.002
    )
      color.setXYZ(j, skin.r, skin.g, skin.b)
  }
}

export function lens(camera: T.PerspectiveCamera, fov: number) {
  const target = T.MathUtils.radToDeg(
    2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.72 / camera.aspect)),
  )
  if (camera.fov !== target || camera.near !== 0.055) {
    camera.near = 0.055
    camera.fov = target
    camera.updateProjectionMatrix()
  }
}

// Shoreline in world coordinates. A slow shore break moves the wet edge
// independently of the high-frequency ripples and caustics out to sea.
function water(scene: T.Scene, m: Models) {
  const time = { value: 0 },
    tide = { value: 0 }
  const sea = new T.ShaderMaterial({
    uniforms: { time, tide, paint: { value: m.paint } },
    vertexShader: `
      uniform float time;
      varying vec3 point;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        point=p;
        float wave=.59*sin(p.x*4.7+time*1.3)+.23*sin(p.z*8.-time*1.9+p.x*2.1);
        p.y+=.027*wave+.004*cos(26.*p.z+time*4.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D paint;
      uniform float time,tide;
      varying vec3 point;
      float surf(vec2 p){
        float a=sin(p.x*1.91+p.y*.75)+sin(p.y*2.31-p.x*.41)+sin(p.x*.55-p.y*2.);
        return abs(a)*.333;
      }
      void main(){
        vec2 uv=point.xz;
        float q=uv.x*.985-.64*uv.y-.17*sin(uv.y*1.3-.2)-tide;
        float cloud=texture2D(paint,uv*.25+.01*time).b;
        float wave=q+.18*sin(time*1.634+uv.y*1.901)+.18*(cloud-.5);
        if(wave<.0)discard;
        float near=1.-smoothstep(1.,17.,-uv.y);
        float edge=smoothstep(.0,.14,wave);
        vec2 foam=uv*vec2(5.,8.);
        vec2 wobble=vec2(.29*cos(uv.y*4.-time),.6*sin(uv.x*2.+1.32*time));
        float net=surf(foam+wobble+vec2(.72*time,1.41*time));
        float honey=surf(.88*foam+.65*wobble.yx-vec2(time*.56,time*.23));
        float caustic=pow(1.-min(net,honey),21.);
        vec3 col=mix(vec3(.09,.82,.7),vec3(.008,.438,.522),smoothstep(0.,4.,q));
        col=mix(col,vec3(.014,.195,.427),smoothstep(2.,20.,q));
        col=mix(col,vec3(.25,.695,.818),smoothstep(24.,98.,q));
        col+=vec3(.058,.115,.12)*(1.-net)*cloud;
        col+=vec3(1.,.94,.59)*(.556*caustic*near);
        col=mix(vec3(1.,.846,.563),col,smoothstep(.03,1.,wave));
        float breakLine=1.-smoothstep(.039,.122,wave-.09*net);
        float lace=(1.-smoothstep(.041,.456,wave))*smoothstep(.528,.759,net)*1.77;
        float white=clamp(breakLine+lace,0.,1.);
        col=mix(col,vec3(1.,.991,.942),white);
        float glint=pow(1.-net,22.)*max(0.,sin(uv.y*15.+uv.x*3.-time*1.37));
        col+=vec3(glint*.68);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  // A coarse grid keeps the same wave motion and shoreline on Low.
  const waves = (step: number) =>
    new T.PlaneGeometry(85, 115, 270 / step, 360 / step).rotateX(-Math.PI / 2)
  const plane = waves(1)
  let coarse: T.PlaneGeometry | undefined
  const ocean = new T.Mesh(plane, sea)
  ocean.position.set(0, 0.039, -49)
  scene.add(ocean)
  const beach = new T.MeshLambertMaterial({ color: 0xf7d5ad })
  beach.onBeforeCompile = (s) => {
    s.uniforms.paint = { value: m.paint }
    s.uniforms.tide = tide
    s.vertexShader =
      'varying vec3 ground;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nground=(modelMatrix*vec4(position,1.)).xyz;',
      )
    s.fragmentShader =
      'varying vec3 ground; uniform sampler2D paint; uniform float tide;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 uv=ground.xz;
      vec3 grain=texture2D(paint,uv*.29).rgb-.5;
      float line=uv.x*.985-.64*uv.y-.17*sin(uv.y*1.3-.2)-tide;
      float wet=smoothstep(-.57,-.19,line+.173*grain.b);
      diffuseColor.rgb*=1.+.138*grain.g+.174*grain.b+.107*grain.r-.202*wet;
    `,
      )
  }
  const sand = new T.Mesh(new T.PlaneGeometry(34, 30), beach)
  sand.rotation.x = -Math.PI / 2
  sand.receiveShadow = true
  scene.add(sand)
  return (t: number, offset: number) => {
    ocean.geometry = m.low ? (coarse ??= waves(6)) : plane
    time.value = t
    tide.value = offset
  }
}

export function holiday(m: Models, expressive = true) {
  const s = new T.Scene()
  const ripple = water(s, m)
  const sky = new T.Mesh(
    new T.SphereGeometry(99, 22, 23),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=normalize(position.xyz);
        // As in the valley, the sky must fit inside either far plane.
        gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;
      }`,
      fragmentShader: `
      varying vec3 ray;
      void main(){
        vec3 color=mix(vec3(.97,.884,.671),vec3(.058,.561,.972),smoothstep(-.025,.119,ray.y));
        color=mix(color,vec3(.017,.221,.695),smoothstep(.08,.391,ray.y+.08*ray.x));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  s.add(sky)
  s.fog = new T.FogExp2(0xc5e6ff, 0.0121)
  const sun = new T.DirectionalLight(0xffdfad, 3.22)
  sun.position.set(4.25, 6.34, 3.78)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 0.1, far: 30 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00013
  sun.shadow.normalBias = 0.0078
  sun.shadow.radius = 2
  s.add(sun, sun.target, new T.HemisphereLight(0xb8d8fe, 0xffc7b9, 1.955))
  const rim = new T.DirectionalLight(0xffedbf, 1.143)
  rim.position.set(4.1, 2.65, -4.55)
  s.add(rim)
  const umbrella = m.make('Parasol', s, -0.74, 2, -0.94)
  umbrella.rotation.z = 0.092
  umbrella.rotation.x = 0.108
  const palm = new T.Group()
  s.add(palm)
  m.make('Copra', palm)
  const branches = m.make('Fronds', palm, 0.657, 3.396)
  const car = m.make('Roadster', s, 0, 0.012, 0.9, 0.568)
  car.rotation.y = -0.497
  const shade = contact(car, 1.2, 0.94, 0.72)
  shade.position.y = 0.011
  const boots = Array.from({ length: 2 }, () => {
    const boot = m.make('Boot', s, 0, 0.1, 1.04, 0.91)
    m.make('BootCuff', boot)
    return boot
  })
  const flower = [0, 1, 2].map((i) =>
    m.make('Hibiscus', s, 0, 0.002, i * 0.875 - 0.81, 1.11 - i * 0.124),
  )
  const group = m.make('Islet', s, 14.056, -0.063, -19.4, 0.873)
  const rng = random(613)
  for (let i = 0; i < 8; i++) {
    const x = rng() * 8 - 4
    const trunk = m.make('Copra', group, x, 0.512 + rng(), 1.592, 0.27 + rng() * 0.27)
    trunk.rotation.z = rng() - 0.5
    m.make('Fronds', trunk, 0.66, 3.396)
  }
  m.make('Islet', s, -5.49, -0.02, -38.9, 0.456)
  const clouds = [-29, -15, 20, 26, 36].map((x, i) =>
    m.make('Cumulus', s, x, 1.92 + (i % 3), -54 + i, 1.21 + rng() * 0.49),
  )
  const guests = names.map((_, i) => {
    const chair = m.make('Lounge' + i, s)
    const upper = new T.Group()
    chair.add(upper)
    const shirt = m.make('Shirt' + i, upper)
    const cap = m.make(expressive ? fittedCap(m, i) : 'Cap' + i, upper)
    const round = i % 3 === 2
    let poseGuest: ((look: Look) => void) | undefined
    if (expressive) {
      const guest = buildFace(upper, cap, m.smooth, i)
      const pose = features.map((k) => (k === 'Grin' ? 0.68 : k === 'Smirk' ? 0.32 : 0))
      const smile = {
        pose,
        eyes: targets.map((_, j) => pose[j] ?? 0),
        pitch: 0.035,
        yaw: 0,
        roll: 0,
      }
      guest.apply(smile)
      poseGuest = (look) => {
        if (guest.dress(look, true)) guest.apply(smile)
      }
      m.make(
        round ? 'Tint' : 'Shades',
        guest.face,
        0,
        center - (round ? 1.382 : 1.393),
        round ? -0.043 : -0.046,
      )
    } else {
      m.make('Head' + i, upper)
      cap.position.set(0.002, 0.023, 0.004)
      cap.scale.set(1.082, 1, 1.121)
      m.make(round ? 'Tint' : 'Shades', upper)
    }
    const punch = m.make('Punch', chair, -0.408, 0.758, -0.276)
    punch.rotation.y = Math.PI
    punch.visible = round
    contact(chair, 1.85, 2.04, 0.796).position.y = 0.009
    contact(chair, 1.12, 0.946, 0.778).position.set(0, 0.006, -0.31)
    const feet = [-1, 1].map((side) => {
      contact(chair, 0.32, 0.32, 0.84).position.set(0.341 * side, 0.011, -0.48)
      return contact(chair, 0.381, 0.49, 0.87)
    })
    let previous: Look | undefined
    function dress(look: Look) {
      poseGuest?.(look)
      const { color } = look
      if (previous?.color === color && previous.skin === look.skin) return
      cap.geometry = m.geometry(expressive ? fittedCap(m, color) : 'Cap' + color)
      beachwear(chair, m.geometry('Lounge' + color), look, previous)
      beachwear(shirt, m.geometry('Shirt' + color), look, previous)
      punch.visible = color % 3 === 2
      feet.forEach((foot, side) =>
        foot.position.set(
          (side ? 1 : -1) * (color % 3 ? 0.117 : 0.173),
          0.01,
          color % 2 ? -0.728 : -0.652,
        ),
      )
      previous = look
    }
    return { chair, upper, dress, wear: crownMount(m, cap.parent!, cap) }
  })
  const pivot = new T.Vector3()
  function update(world: World, people: Elf[], t: number, camera: T.PerspectiveCamera) {
    m.daylight.value = 1
    m.lamps.value = 0 // This scene shares the elves, far from the workshop.
    const n = people.length
    const width = Math.max(2.95, (n - 1) * 1.114 + 1.81)
    const left = -0.328 - (n - 1) * 0.557 + 0.041 * Math.max(0, n - 3)
    const drift = 0.03 * Math.sin(0.44 * t)
    const back = 4.13 + Math.max(0, width - 3.94) * 0.782
    const edge = left + (n - 1) * 1.114
    const shore = Math.max(0.712, 0.985 * edge + 0.184) + 0.096 * Math.cos(0.713 * t)
    ripple(t, shore)
    lens(camera, 36.7)
    camera.position.set(
      -0.539 + drift,
      1.559 + 0.023 * Math.cos(0.41 * t),
      back + 0.537 + 0.116 * Math.exp(-t * 0.35),
    )
    camera.lookAt(
      -0.134,
      0.829 + 0.042 * Math.max(0, n - 3) - 0.116 * T.MathUtils.smoothstep(t, 3.12, 5.29),
      0,
    )
    camera.updateMatrixWorld()
    sky.position.copy(camera.position)
    umbrella.position.set(-0.523, 1.895 + Math.max(0, n - 3) * 0.119, -1.25)
    umbrella.scale.setScalar(Math.max(1.08, width * 0.216))
    umbrella.rotation.y = 0.174 + 0.026 * Math.cos(0.94 * t)
    palm.position.set(left - 1.49, 0, -0.92)
    palm.scale.setScalar(0.683 + 0.049 * Math.max(0, n - 3))
    palm.rotation.z = -0.026
    branches.rotation.x = 0.078 * Math.sin(0.931 * t)
    branches.rotation.y = 0.115 * Math.sin(0.618 * t)
    clouds.forEach((c, i) => {
      c.rotation.y = 0.045 * Math.sin(t * 0.039 + i)
    })
    car.position.x = left + 0.964
    car.position.z = 1.27 + Math.max(0, n - 4) * 0.063
    boots.forEach((b, i) => {
      b.position.x = left - 0.38 + i * 0.207
      b.position.z = 0.85 + i * 0.242
      b.rotation.y = -1.63 - i * 0.375
      if (i === 1) b.rotation.z = -1.459
    })
    flower.forEach((f, i) => {
      f.position.x = left - 1.139 - 0.208 * (1 - i)
    })
    for (const guest of guests) guest.chair.visible = false
    people
      .slice()
      .sort((a, b) => a.i - b.i)
      .forEach((p, j) => {
        const { chair, upper, dress, wear } = guests[p.i]
        const look = p.profile ?? defaults[p.i]
        dress(look)
        wear(crownFor(world, p))
        chair.visible = true
        chair.position.set(
          left + j * 1.114,
          0.007,
          (n - 1 - j * 2) * 0.096 + 0.047 * Math.cos(j * 1.593),
        )
        chair.rotation.y = Math.PI + 0.527 - 0.061 * j
        upper.rotation.set(
          0.357 + 0.021 * Math.sin(t * 1.96 + j),
          -0.023 + 0.125 * Math.sin(0.38 * t + j),
          0.036 * Math.cos(0.662 * t + j),
        )
        pivot.set(0, 0.72, 0).applyQuaternion(upper.quaternion)
        upper.position.set(0, 0.459 + 0.005 * Math.sin(1.96 * t + j), -0.018).sub(pivot)
      })
    return s
  }

  // The final tally lasts 6.5 seconds. Link the beach shaders against the
  // actual output (Low uses a linear buffer), then fit one guest per frame.
  let preparedRound = -1,
    guest = 0,
    pass = 0
  let output: T.WebGLRenderTarget | null | undefined
  const eye = new T.PerspectiveCamera(45, 1.75, 0.055, 100)
  eye.position.set(0, 1.6, 10)
  const clothing: T.Material[] = [m.painted, m.smooth, m.finished]
  function prepare(
    round: number,
    people: Elf[],
    age: number,
    renderer: T.WebGLRenderer,
    target: T.WebGLRenderTarget | null,
  ) {
    if (age < 0.6) return
    if (preparedRound !== round) {
      preparedRound = round
      guest = 0
    }
    if (output !== target) {
      output = target
      pass = 0
      void compilePass(renderer, target, s, eye)
      return
    }
    if (age > 1.05 && guest < people.length) {
      const p = people[guest++]
      guests[p.i].dress(p.profile ?? defaults[p.i])
      return
    }
    // A first draw of every material at once stalls even after linking.
    // Space the shore, each costume material and the contact shadows over
    // the quiet part after the last tally animation. Reuse on replay.
    const shadows = clothing.length + 1
    if (pass > shadows || age < 3.25 + 0.4 * pass) return
    const hidden = new Set<T.Material>()
    s.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const mat = o.material
      const batch = mat.transparent ? shadows : 1 + clothing.indexOf(mat)
      if (mat.visible && batch !== pass) hidden.add(mat)
    })
    try {
      for (const mat of hidden) mat.visible = false
      drawPixel(renderer, s, eye, target)
      pass++
    } finally {
      for (const mat of hidden) mat.visible = true
    }
  }
  return { prepare, update, scene: s }
}
