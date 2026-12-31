import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { elf } from '../src/elf.ts'
import { elf as previousElf } from 'reference-elf'
import { newElf } from '../src/game/player.ts'
import { Models } from '../src/models.ts'
import { finishSurface } from '../src/surface.ts'
import { acting } from './acting.js'
import { stepLength } from '../src/stride.ts'

export async function stock(packs, paintUrl) {
  const models = new Models()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  for (const bytes of packs) models.register((await loader.parseAsync(bytes, '')).scene)
  // Both subjects use the same lights and surface shader. The lab stage
  // omits the outdoor air, contact atlas and workshop light field.
  const paint = await new T.TextureLoader().loadAsync(paintUrl)
  paint.wrapT = paint.wrapS = T.RepeatWrapping
  for (const m of [models.finished, models.wool]) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.paint = { value: paint }
      shader.vertexShader =
        'varying vec3 brush;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nbrush=transformed;',
        )
      shader.fragmentShader =
        'const float daylight=1.;uniform sampler2D paint;varying vec3 brush;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
        #include <color_fragment>
        vec3 ink = texture2D(paint,vec2(brush.x+.53*brush.z,brush.y+.41*brush.z)*.535).rgb-.5;
        diffuseColor.rgb *= 1.+.27*ink.r+.12*ink.g+.22*ink.b;
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
        float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        float nap=texture2D(paint,brush.xy*vec2(2.1,3.4)+brush.z*.7).g-.5;
        outgoingLight *= 1.+.36*nap;
        outgoingLight += rim*vec3(.42,.42,.57)*sqrt(diffuseColor.rgb);
        #include <opaque_fragment>
        `,
          )
      finishSurface(shader)
    }
  }
  return models
}

export function actor(models, seat, style, makeElf = elf) {
  const scene = new T.Scene()
  const rim = new T.DirectionalLight(0xffdb94, 3.8)
  rim.position.set(-3, 2, 2)
  const key = new T.DirectionalLight(0xffebd3, 2.58)
  key.position.set(4, 3.1, -4)
  key.castShadow = true
  key.target.position.y = 1.2
  Object.assign(key.shadow.camera, {
    left: -1.36,
    right: 1.36,
    top: 1.36,
    bottom: -1.36,
    near: 2,
    far: 11,
  })
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.002
  key.shadow.bias = -0.00023
  const fill = new T.DirectionalLight(0x87bbff, 0.91)
  fill.position.set(-3, 1, -3)
  scene.add(key, key.target, fill, rim, new T.HemisphereLight(0xfff5ff, 0xeac8ef, 1.48))
  const player = newElf(seat)
  Object.assign(player, { x: 0, z: -6, aim: 0, face: 0, yaw: 0 })
  const rig = makeElf(scene, models, seat, style)
  const expressive = rig.face
  const car = models.make('Roadster', rig.load, 0, 0.019, 0, 0.857)
  const item = { kind: 'car', id: 1 }
  const speed = 4.42
  const length = stepLength(speed)
  // Use a flat part of the deck, then show the actor on a treadmill at the
  // origin. Reconstruct the stride at an absolute time for scrubbing and QA.
  function sample(t, expression, action) {
    const run = action === 'Run' || action === 'Carry'
    car.visible = action === 'Carry'
    player.vz = run ? -speed : 0
    player.hand = car.visible ? item : null
    const now = 300000 + t * 1000
    models.shadows.begin(0, -6)
    rig.reset()
    const phase = ((t * speed) / length) % 2
    const victory = action === 'Cheer' ? (t + 0.24) % 2.6 : null
    for (let k = 0; k < (run ? 3 : 1); k++) {
      rig.root.position.set(0, 0, -6 + (run ? (phase * length) / 3 : 0))
      rig.update(player, now, 0.4, [player], player.hand, victory)
    }
    rig.root.position.set(0, rig.root.position.y - 0.15, 0)
    if (expressive) {
      const frame = acting(t, expression)
      if (run) frame.pitch += 0.172
      expressive.apply(frame)
    }
  }
  return { scene, rig, sample, expressive }
}

export function studio(canvas, models) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.PerspectiveCamera(25, 1, 0.03, 30)
  const cast = new Map()
  function pair(seat, reference = 'Original') {
    if (!cast.has(seat)) {
      cast.set(seat, {
        Original: [actor(models, seat, 'original'), actor(models, seat, 'portrait')],
      })
    }
    const actors = cast.get(seat)
    if (reference === 'Previous' && previousElf !== elf) {
      actors.Previous ??= [actor(models, seat, 'portrait', previousElf), actors.Original[1]]
      return actors.Previous
    }
    return actors.Original
  }
  function draw({ seat, reference, time, expression, action, view, angle, tilt, solo, zoom = 1 }) {
    const { width, height } = canvas
    const w = solo ? width : Math.floor(width / 2)
    camera.aspect = w / height
    const portrait = view === 'Portrait'
    const chase = view === 'Chase'
    const span = chase ? 7.1 : portrait ? 1.238 : action === 'Cheer' ? 3.31 : 2.52
    const extent = portrait ? 1.19 : 1.65
    const d = Math.max(span, extent / camera.aspect) / zoom
    const elevation = tilt + (chase ? 0.38 : portrait ? 0.005 : 0.075)
    const yaw = angle + (chase ? Math.PI : 0)
    const center = portrait ? 1.452 : action === 'Cheer' ? 1.45 : 1.01
    const dist = d / (2 * Math.tan((camera.fov * Math.PI) / 360))

    camera.updateProjectionMatrix()
    renderer.setScissorTest(true)
    const actors = pair(seat, reference)
    for (const i of solo ? [1] : [0, 1]) {
      const { scene, sample } = actors[i]
      sample(time, expression, action)
      const y = center + (portrait ? actors[i].rig.root.position.y : 0)
      camera.position.set(
        Math.sin(yaw) * Math.cos(elevation) * dist,
        y + Math.sin(elevation) * dist,
        -Math.cos(yaw) * Math.cos(elevation) * dist,
      )
      camera.lookAt(0, y, 0)
      renderer.setViewport(solo ? 0 : i * w, 0, w, height)
      renderer.setScissor(solo ? 0 : i * w, 0, w, height)
      renderer.render(scene, camera)
    }
  }
  return { draw, renderer, pair, hasPrevious: previousElf !== elf }
}
