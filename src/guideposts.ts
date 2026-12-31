import * as T from 'three'
import { boards, flags } from './game/yard.ts'
import { elevation } from './game/terrain.ts'
import type { Elf } from './game/player.ts'
import { radial, type Models } from './models.ts'
import { trailLamps } from './lamp-light.ts'

// Hide a foreground sign as a unit, including the lamp and its glow.
// The arrow, letters and cloth all share the same post coordinates.
function marked<TMat extends T.Material>(base: TMat, hidden: { value: T.Vector2 }) {
  const mat = base.clone()
  mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-sign'
  mat.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r)
    s.uniforms.hidden = hidden
    s.vertexShader =
      'uniform vec2 hidden;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 localSign=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        localSign=instanceMatrix*localSign;
      #endif
      if(distance(localSign.xz,hidden)<2.54)gl_Position=vec4(1.,1.,2.,1.);
    `,
      )
  }
  return mat
}

// Raised wooden pointers carry hand-painted labels on both faces. The arrow
// itself points along the route, so the name stays correct on the way back.
function trailBoards(s: T.Scene, m: Models, post: T.Material, hidden: { value: T.Vector2 }) {
  const names = ['Holly Hollow', 'Wisp Fen', 'Timber Run', 'Split Crown', 'Outpost']
  if (boards)
    names.push('Redwoods', 'North Gate', 'South Meadow', 'South Gate', 'West Gate', 'East Gate')
  const map = document.createElement('canvas')
  map.width = 512
  map.height = 128 * names.length
  const g = map.getContext('2d')!
  g.font = 'bold 76px Georgia,serif'
  g.textAlign = 'center'
  g.lineWidth = 7
  for (let i = 0; i < names.length; i++) {
    g.strokeStyle = '#311b20'
    g.strokeText(names[i], 256, 128 * i + 90, 492)
    g.fillStyle = '#ffe8a9'
    g.fillText(names[i], 256, 128 * i + 89, 492)
  }
  const ink = new T.CanvasTexture(map)
  ink.colorSpace = T.SRGBColorSpace
  ink.anisotropy = 4
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const directions = boards ?? [
    [0, 0, Math.PI],
    [1, 1, 0],
    [2, 3, Math.PI - 0.23],
    [2, 2, 0.242, 1],
    [3, 0, Math.PI + 0.639],
    [4, 3, Math.PI * 0.68],
    [5, 4, -0.529],
    [6, 3, Math.PI],
    [6, 2, 0.136, 1],
    [7, 1, 0.072],
    [9, 4, -0.573],
  ]
  // Leave the original paired arrows at their authored heights. Generated
  // junctions can have five branches. Extend the post above the lantern and
  // leave room between pointers for their snowy top edges.
  const step = 0.646
  // The extension is narrower than the hook. Keep the root embedded
  // even when the arrow points away from the slight lean of the timber.
  const reach = boards ? 0.35 : 0.424
  const levels = new Uint8Array(flags.length)
  if (boards) {
    for (const [i, , , lower = 0] of boards) levels[i] = Math.max(levels[i], lower)
    flags.forEach(([x, z], i) => {
      if (!levels[i]) return
      const height = 0.32 + step * levels[i]
      m.place(
        'Post',
        x + 0.017,
        elevation(x, z) + 3.74,
        z,
        [1.84, height / 1.23, 1.8],
        0,
        0xffffff,
        true,
        post,
      )
    })
  }
  for (const [i, name, yaw, lower = 0] of directions) {
    const [x, z] = flags[i],
      a = Math.sin(yaw),
      b = Math.cos(yaw)
    const y =
      elevation(x, z) + (boards ? 3.939 + (levels[i] - lower) * step : lower ? 3.896 : 3.939)
    const u = x + 0.091 * a + reach * b,
      v = z + 0.091 * b - reach * a
    m.place('ArrowBoard', u, y, v, 1, yaw, 0xffffff, true, post)
    for (const side of [-1, 1]) {
      const start = vertices.length / 3
      for (const [h, k] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const px = 0.677 + side * (h - 0.5) * 1.489,
          pz = 0.099 * side
        vertices.push(u + b * px + a * pz, y + 0.353 * (k - 0.5), v - a * px + b * pz)
        uv.push(h, 1 - (name + 1 - k) / names.length)
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const board = new T.Mesh(
    geometry,
    marked(
      new T.MeshBasicMaterial({ map: ink, alphaTest: 0.3, alphaToCoverage: true }),
      hidden,
    ),
  )
  s.add(board)
}

// Keep the lantern in the original lit instance batch. The four panes
// share local coordinates and the same flame. The broad warm gradient
// remains when a distant flame is smaller than a pixel.
function lantern(base: T.MeshBasicMaterial, wind: { value: number }) {
  const glass = base.clone()
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind
    shader.vertexShader =
      'varying vec3 pane;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         pane=(position-vec3(.615,1.18,0.))/vec3(.1145,.18,.1105);`,
      )
    shader.fragmentShader =
      'varying vec3 pane;uniform float wind;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float u=abs(pane.x)>abs(pane.z)?pane.z:pane.x;
         float v=pane.y;
         float width=max(fwidth(u),fwidth(v));
         float nearPane=1.-smoothstep(.07,.34,width);
         float sway=.66*sin(wind*2.3)+.34*sin(wind*5.2);
         float heat=1.-smoothstep(.0,1.37,length(vec2(u,v*1.17)));
         vec3 light=mix(vec3(.83,.19,.016),vec3(1.31,.92,.26),heat);
         float x=u-.114*sway*(v+.45);
         float flame=length(vec2(x*(2.81+1.48*v),1.58*(v+.178-.052*sway)));
         float core=1.-smoothstep(.45,1.11,flame);
         float rim=smoothstep(.88,1.,abs(u));
         light+=nearPane*vec3(.53,.634,.78)*core;
         light+=nearPane*vec3(.296,.259,.127)*rim;
         diffuseColor.rgb=mix(vec3(1.,.696,.219),light,.57+.43*nearPane);
         `,
      )
  }
  return glass
}

// Brush space on Hook is measured from the foot of the sign before its
// instance transform. The name boards occupy a separate local frame below
// y=.4, outside the lantern pool. Keep the ink on the boards legible.
function guideWood(base: T.MeshLambertMaterial, wind: { value: number }) {
  const post = base.clone()
  post.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.uniforms.wind = wind
    // The upturned copper roof stays dark on top. The inside edges of the
    // eaves and the wooden crossbar face the flame.
    shader.vertexShader =
      'varying float towardGlass;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 ray=vec3(.615,1.18,0.)-position;
        towardGlass=clamp(.4+.8*dot(normal,normalize(ray)),.06,1.);`,
      )
    shader.fragmentShader =
      'uniform float wind;varying float towardGlass;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 delta=brush-vec3(.615,1.18,0.);
      float d=dot(delta,delta);
      float falloff=max(0.,1.-1.576*d);
      float ember=falloff*falloff*(.228+.83*towardGlass)*(.92+.052*sin(wind*2.3));
      outgoingLight+=vec3(1.,.472,.09)*ember*(diffuseColor.rgb+.047);
      #include <opaque_fragment>
    `,
      )
  }
  return post
}

export function guideposts(s: T.Scene, m: Models) {
  const fabric = document.createElement('canvas')
  fabric.width = 128
  fabric.height = 256
  const g = fabric.getContext('2d')!
  // A doubled hem follows the swallowtail cut at the foot of the flag.
  // Paint stitching in the cloth map, so it filters with the rune.
  const clothLight = g.createLinearGradient(0, 0, 128, 0)
  for (const [x, color] of [
    [0, '#821911'],
    [0.19, '#c52416'],
    [0.38, '#dd341d'],
    [0.58, '#b01616'],
    [0.88, '#db3017'],
    [1, '#9a1711'],
  ] as const)
    clothLight.addColorStop(x, color)
  g.fillStyle = clothLight
  g.fillRect(0, 0, 128, 256)
  g.fillStyle = '#4f0c1028'
  for (let y = 0; y < 256; y += 3) g.fillRect(0, y, 128, 1)
  g.lineWidth = 3
  g.strokeStyle = '#ffb44d'
  g.strokeRect(5, 4, 118, 244)
  g.lineWidth = 1.5
  g.setLineDash([5, 4])
  g.strokeStyle = '#ffde9c'
  g.strokeRect(11, 10, 106, 233)
  g.setLineDash([])
  g.lineWidth = 6
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = '#ffe5b1'
  g.beginPath()
  g.moveTo(64, 33)
  g.lineTo(64, 186)
  for (let i = 0; i < 3; i++) {
    const y = 46 + 32 * i
    const w = 26 + i * 6
    g.moveTo(64 - w, y + 34)
    g.lineTo(64, y)
    g.lineTo(64 + w, y + 34)
  }
  g.stroke()
  g.fillStyle = '#ffcb68'
  for (const [x, y, r] of [
    [64, 28, 8],
    [64, 201, 9],
    [35, 200, 4],
    [93, 200, 4],
  ]) {
    g.beginPath()
    g.moveTo(x - r, y)
    g.lineTo(x, y - r)
    g.lineTo(x + r, y)
    g.lineTo(x, y + r)
    g.fill()
  }
  const tex = new T.CanvasTexture(fabric)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const cloth = new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide, emissive: 0x490b08 })
  const wind = { value: 0 }
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind
    // The lantern is 61 cm to the right of the banner's centre. Evaluate
    // its spill in the moving local cloth coordinates, with no new light.
    shader.vertexShader = 'varying float lanternLight;\n' + shader.vertexShader
    shader.fragmentShader =
      'varying float lanternLight;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.,.41,.078)*lanternLight*(diffuseColor.rgb+.023);`,
      )
    shader.vertexShader =
      'uniform float wind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float sway=wind+instanceMatrix[3].x*1.16+uv.y*3.;
      transformed.z+=(1.-uv.y)*(.108*sin(sway)+.061*sin(sway*2.+uv.x*3.));
      transformed.x+=(1.-uv.y)*(.092+.096*sin(sway*.7));
      vec3 ray=transformed-vec3(.612,.109,-.197);
      lanternLight=.088/(.075+dot(ray,ray));`,
      )
  }
  const shape = new T.PlaneGeometry(0.538, 1.483, 8, 10)
  const v = shape.getAttribute('position')
  for (let i = 0; i < v.count; i++) {
    const f = v.getX(i),
      t = v.getY(i)
    v.setZ(i, 0.031 * Math.cos(f * 17) + 0.026 * Math.sin(t * 3))
    // Lift several rows together so the notch never inverts a triangle.
    const hem = T.MathUtils.smoothstep(-t, 0.19, 0.74)
    v.setY(i, t + hem * (0.252 - 0.69 * Math.abs(f)))
  }
  shape.computeVertexNormals()
  const hidden = { value: new T.Vector2(-100, -100) }
  const banners = new T.InstancedMesh(shape, marked(cloth, hidden), flags.length)
  const pose = new T.Object3D()
  const post = marked(guideWood(m.painted, wind), hidden)
  const lamp = marked(lantern(m.lit, wind), hidden)
  trailBoards(s, m, post, hidden)
  flags.forEach(([x, z, yaw], i) => {
    const y = elevation(x, z),
      sign = Math.cos(yaw)
    m.place('Hook', x, y, z, 1.952, yaw, 0xffffff, true, post)
    m.place('Flame', x, y, z, 1.952, yaw, 0xffffff, false, lamp)
    pose.position.set(x + 0.589 * sign, y + 2.194, z + 0.197 * sign)
    pose.rotation.y = yaw
    pose.updateMatrix()
    banners.setMatrixAt(i, pose.matrix)
  })
  banners.castShadow = true
  const flares = new T.Points(
    new T.BufferGeometry().setFromPoints(trailLamps),
    new T.PointsMaterial({
      map: radial(['#fff', '#ffffff59', '#ffffff22', '#ffffff00']),
      size: 4,
      color: 0xff8620,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  flares.material = marked(flares.material, hidden)
  s.add(banners, flares)
  return (camera: T.Camera, me: Elf, now: number) => {
    wind.value = (now * 0.0031) % 10000
    const from = camera.position
    const dx = me.x - from.x,
      dz = me.z - from.z
    const d = Math.max(0.01, dx * dx + dz * dz)
    hidden.value.set(-100, -100)
    for (const [x, z] of flags) {
      const u = x - from.x,
        v = z - from.z
      const f = (u * dx + v * dz) / d
      if (f < -0.27 || f > 0.978) continue
      if ((u - dx * f) ** 2 + (v - dz * f) ** 2 < (3.8 - 2.129 * f) ** 2) {
        hidden.value.set(x, z)
        break
      }
    }
  }
}
