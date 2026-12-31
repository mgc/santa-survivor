import * as T from 'three'
import { compileView, drawPixel } from '../scene-draw.ts'
import { elf } from '../elf.ts'
import { features, targets } from '../faces/head.ts'
import { newElf } from '../game/player.ts'
import { defaults, type Profile } from '../game/profile.ts'
import { Models } from '../models.ts'

// A separate portrait rig shares the loaded meshes. Trying on a hat cannot
// change the elf in the yard, even on this screen, until the player saves.
function studio(models: Models, style: 'light' | 'portrait') {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(29, 1, 0.1, 15)
  const portrait = new Models()
  portrait.meshes = models.meshes
  const rig = elf(scene, portrait, 0, style)
  const player = newElf(0)
  player.face = player.aim = Math.PI
  const crew = [player]
  const key = new T.DirectionalLight(0xffe9c5, 2.55)
  key.position.set(-2, 4, 5)
  const rim = new T.DirectionalLight(0xdbfaff, 3.35)
  rim.position.set(2, 3, -3)
  scene.add(new T.HemisphereLight(0xfffaff, 0xbfd5ff, 1.86), key, rim)

  // A CSS mask on the animated canvas is expensive in Firefox. Draw the
  // fade last in clip space, scaling premultiplied RGB and alpha together.
  const fadeHeight = 0.14
  const fade = new T.Mesh(
    new T.PlaneGeometry(2, 2 * fadeHeight).translate(0, fadeHeight - 1, 0),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.ZeroFactor,
      blendDst: T.SrcAlphaFactor,
      vertexShader: `varying float weight;
        void main() {
          weight = uv.y;
          gl_Position = vec4(position, 1.0);
        }`,
      fragmentShader: `varying float weight;
        void main() { gl_FragColor = vec4(weight); }`,
    }),
  )
  fade.frustumCulled = false
  fade.renderOrder = Infinity
  scene.add(fade)

  const pose: number[] = features.map((name) =>
    name === 'Grin' ? 0.56 : name === 'Smirk' ? 0.18 : 0,
  )
  const eyes = targets.map((_, i) => pose[i] ?? 0)
  function poseElf(
    profile: Profile,
    time: number,
    dt: number,
    scale: number,
    angle: number,
    fadeOut: boolean,
  ) {
    const t = time * 0.001
    player.profile = profile
    rig.update(player, time + 10000, dt, crew)
    rig.root.position.set(0, 0, 0)
    rig.root.rotation.y = Math.PI + angle + 0.095 * Math.sin(t * 0.86)
    eyes[targets.indexOf('Blink')] = Math.max(0, 1 - Math.abs((t % 4.1) - 3.6) * 9)
    rig.face!.apply({
      pose,
      eyes,
      pitch: 0.025,
      yaw: 0.049 * Math.sin(t),
      roll: 0.028 * Math.cos(t),
    })
    const y = 0.97 + scale * 0.44
    camera.position.set(0, 1.39 + scale * 0.14, 4.04 - scale * 1.65)
    camera.lookAt(0, y, 0)
    fade.visible = fadeOut
  }
  return { scene, camera, poseElf }
}

// Render the small portraits in the game's context. Read each finished
// frame without waiting on the driver or encoding and decoding PNG files.
export function resultPortraits(renderer: T.WebGLRenderer, models: Models) {
  const { scene, camera, poseElf } = studio(models, 'light')
  const size = 224
  const target = new T.WebGLRenderTarget(size, size, { samples: 4, colorSpace: T.SRGBColorSpace })
  const pose = (profile: Profile) => poseElf(profile, 700, 1 / 30, 0.83, -0.12, true)
  const release = () => target.dispose()
  renderer.domElement.addEventListener('webglcontextlost', release)
  return {
    scene,
    dispose() {
      renderer.domElement.removeEventListener('webglcontextlost', release)
      release()
    },
    prepare() {
      if (renderer.getContext().isContextLost()) return
      // Pose first so the portrait never compiles the gameplay rig's
      // hidden bow, projectiles or effects for the multisample target.
      pose(defaults[0])
      const saved = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        compileView(renderer, scene, camera, true)
      } finally {
        renderer.setRenderTarget(saved)
      }
      // Drivers can defer work until the first draw on this multisample
      // target. Exercise the same clothes, face and fade without a readback.
      drawPixel(renderer, scene, camera, target)
    },
    async still(profile: Profile) {
      const saved = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      const bytes = new Uint8Array(size * size * 4)
      let ready
      try {
        pose(profile)
        renderer.setClearAlpha(0)
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        ready = renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size, bytes)
      } finally {
        renderer.setRenderTarget(saved)
        renderer.setClearAlpha(alpha)
      }
      await ready
      // WebGL reads rows bottom-up. Downsample once for the small in-game
      // faces instead of resampling all ten textures at every animation step.
      const edge = Math.min(size, Math.round(128 * window.devicePixelRatio))
      return createImageBitmap(new ImageData(new Uint8ClampedArray(bytes.buffer), size, size), {
        imageOrientation: 'flipY',
        resizeQuality: 'high',
        resizeWidth: edge,
        resizeHeight: edge,
      })
    },
  }
}

export function elfPortrait(canvas: HTMLCanvasElement, models: Models) {
  const render = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const { scene, camera, poseElf } = studio(models, 'portrait')
  let spin = 0,
    turn = 0,
    zoom = 0,
    close = false
  let start = 0,
    origin = 0
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture(event.pointerId)
    start = event.clientX
    origin = spin
  }
  canvas.onpointermove = (event) => {
    if (canvas.hasPointerCapture(event.pointerId))
      spin = origin + ((event.clientX - start) * 6.28) / canvas.clientWidth
  }
  const button = canvas.parentElement as HTMLButtonElement
  function label() {
    button.title = (close ? 'Show full elf' : 'Zoom in') + ' · Drag to turn'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(close))
  }
  button.onclick = (event) => {
    if (event.detail && Math.abs(event.clientX - start) > 5) return
    close = !close
    label()
  }
  return {
    reset() {
      close = false
      zoom = spin = turn = 0
      label()
    },
    draw(profile: Profile, time: number, dt: number) {
      const ratio = Math.min(2, Math.max(1.25, devicePixelRatio))
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      if (!height || !width) return
      zoom += (Number(close) - zoom) * (1 - Math.exp(-dt * 12))
      turn += (spin - turn) * (1 - Math.exp(-dt * 20))
      if (width !== canvas.width || height !== canvas.height) {
        render.setSize(width, height, false)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
      }
      poseElf(profile, time, dt, zoom, turn, close)
      render.render(scene, camera)
    },
  }
}
