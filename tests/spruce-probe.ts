import * as T from 'three'
import { woodland } from '../src/land.ts'
import { Models } from '../src/models.ts'
import { spruceAtlas } from '../src/spruce-atlas.ts'
import { groveDepth, groveMaterial, sceneryTravel } from '../src/scenery-lod.ts'

// Keep one tree at a fixed on-screen size. A bright, even light and white
// fog against black make holes in the silhouette measurable at any distance.
// Run apart from the timed benchmark because each step reads the framebuffer.
export async function probe(antialias: boolean) {
  const renderer = new T.WebGLRenderer({ antialias })
  const width = 144,
    height = 216
  renderer.setSize(width, height)
  const gl = renderer.getContext()
  const pixels = new Uint8Array(width * height * 4)
  const models = new Models()
  await models.load([], () => {})
  const atlas = spruceAtlas(models)
  atlas.prepare(renderer)
  const forest = new T.Scene()
  woodland(forest, models, atlas)
  const scene = new T.Scene()
  scene.fog = new T.FogExp2(0xffffff, 0.0113)
  const light = new T.HemisphereLight(0xffffff, 0xffffff, 60)
  scene.add(light)
  for (const name of ['SpruceNear', 'SpruceMid', 'SpruceImpostors']) {
    const mesh = forest.getObjectByName(name) as T.InstancedMesh
    mesh.count = 1
    mesh.setMatrixAt(0, new T.Matrix4())
    mesh.setColorAt(0, new T.Color(0xffffff))
    scene.add(mesh)
  }
  const camera = new T.OrthographicCamera(-3.2, 3.2, 4.8, -4.8, 0.01, 295)
  function coverage(d: number, angle = 0) {
    camera.position.set(d * Math.sin(angle), 4.2, d * Math.cos(angle))
    camera.lookAt(0, 4.2, 0)
    renderer.render(scene, camera)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let sum = 0
    for (let i = 1; i < pixels.length; i += 4) sum += pixels[i]
    return sum / (width * height * 255)
  }

  const reference = coverage(126)
  if (!(reference > 0.2)) throw Error('Missing distant spruce')
  function sweep(start: number, end: number, steps: number, fading: boolean) {
    const first = coverage(start)
    let prev = first
    for (let i = 1; i <= steps; i++) {
      const d = start + ((end - start) * i) / steps
      const value = coverage(d)
      if (Math.abs(value - prev) > 0.1 * reference)
        throw Error('Sudden spruce change at ' + d + ' m')
      if (!fading && value < 0.7 * reference) throw Error('Gap at ' + d + ' m')
      prev = value
    }
    if (fading && (first < 0.7 * reference || prev > 0.01)) throw Error('Incomplete weather fade')
  }
  sweep(15, 21, 24, false)
  sweep(46, 60, 56, false)
  sweep(125, 130, 10, false)
  for (let i = 0; i < 32; i++) {
    if (coverage(75, (i * Math.PI) / 16) < 0.75 * reference)
      throw Error('Empty spruce view at step ' + i)
  }
  for (const density of [0.0113, 0.016, 0.028, 0.032]) {
    scene.fog.density = density
    sweep(1.53 / density, 2.2 / density, 45, true)
  }
  // A clipped white crown on black can hide a one-frame flash of snow
  // through the needles. Reverse the contrast, move the tips and orbit
  // through the switches. Measure both total ink and per-pixel change.
  scene.fog.density = 0.0113
  scene.background = new T.Color(0xffffff)
  light.intensity = 0.7
  const previous = new Uint8Array(pixels.length)
  function outline(d: number, angle: number, time: number) {
    models.breeze.value.set(time, 0.041)
    const ink = 1 - coverage(d, angle)
    let diff = 0
    for (let i = 1; i < pixels.length; i += 4) diff += Math.abs(pixels[i] - previous[i])
    previous.set(pixels)
    return { ink, diff: diff / (width * height * 255 * ink) }
  }
  for (const a of [0, 0.48, 1.52, 2.85]) {
    outline(19.999, a, 0.75)
    if (outline(20.001, a, 0.75).diff > 0.005) throw Error('Needles popped at the detail cut')
  }
  const transitions = []
  for (const [start, end] of [
    [15, 22],
    [42, 61],
  ]) {
    let last = outline(start, -0.32, 0)
    let maxChange = 0
    let maxDifference = 0
    for (let i = 1; i <= (end - start) * 8; i++) {
      const d = start + i / 8
      const next = outline(d, -0.32 + i * 0.004, i / 60)
      const change = Math.abs(next.ink - last.ink) / last.ink
      maxChange = Math.max(maxChange, change)
      maxDifference = Math.max(maxDifference, next.diff)
      if (!(next.ink > 0.08 && change < 0.03 && next.diff < 0.06))
        throw Error('Unstable spruce outline on snow at ' + d + ' m: ' + JSON.stringify(next))
      last = next
    }
    transitions.push({ start, end, maxChange, maxDifference })
  }
  // Read the centre of the crown in pixels at a fixed scale of 22.5 px/m.
  // The shaded roots must stay planted as the upper branches bend. Compare
  // two opposite plantings to catch gusts accidentally applied in local axes.
  function centre(bottom: number, top: number) {
    let ink = 0
    let moment = 0
    for (let y = bottom; y < top; y++)
      for (let x = 0; x < width; x++) {
        const sample = 255 - pixels[(y * width + x) * 4 + 1]
        ink += sample
        moment += sample * x
      }
    if (!ink) throw Error('Missing tree section at row ' + bottom)
    return moment / ink
  }
  function gust(phase: number, strength: number) {
    models.breeze.value.set(phase, strength)
    const ink = 1 - coverage(9)
    return { crown: centre(169, 209), root: centre(17, 29), ink }
  }
  function sway(mesh: T.InstancedMesh, angle: number) {
    mesh.setMatrixAt(0, new T.Matrix4().makeRotationY(angle))
    mesh.instanceMatrix.needsUpdate = true
    const still = gust(0, 0)
    const calm = gust(0.67, 0.014)
    const peak = gust(0.67, 0.041)
    const trough = gust(2.25, 0.041)
    const breeze = calm.crown - still.crown
    const storm = peak.crown - still.crown
    const swing = peak.crown - trough.crown
    const drift = Math.abs(still.root - peak.root)
    // Look directly upwind. The trunk now bends along the orthographic
    // viewing axis, leaving only the separate movement of the boughs.
    const upwind = Math.atan2(1, 0.16)
    outline(9, upwind, 0.67)
    const boughs = outline(9, upwind, 2.25).diff
    const result = { mesh: mesh.name, angle, breeze, storm, swing, drift, boughs }
    if (!(
      breeze > 0.1 &&
      storm > 2 &&
      storm > breeze * 2 &&
      swing > 1 &&
      drift < 0.1 &&
      boughs > 0.015
    ))
      throw Error('Unexpected wind on ' + JSON.stringify(result))
    return result
  }
  const near = scene.getObjectByName('SpruceNear') as T.InstancedMesh
  const wind = [sway(near, 0), sway(near, Math.PI)]
  outline(9, 0, 0)
  if (outline(9, 0, Math.PI * 2).diff > 0.001) throw Error('Tree jumped at wind clock wrap')
  outline(43, 0, 0)
  if (outline(43, 0, 2.25).diff > 0.001) throw Error('Distant needles still moving')
  const bare = gust(0, 0).ink
  models.powder.value = 1
  const frost = 1 - gust(0, 0).ink / bare
  if (!(frost > 0.01)) throw Error('Missing fresh powder on the spruce')
  models.powder.value = 0
  const shade = forest.getObjectByName('SpruceShadows') as T.InstancedMesh
  // Basic depth against white makes the moving shadow silhouette legible.
  const depth = shade.customDepthMaterial as T.MeshDepthMaterial
  depth.depthPacking = T.BasicDepthPacking
  scene.overrideMaterial = depth
  camera.layers.mask = shade.layers.mask
  scene.add(shade)
  wind.push(sway(shade, 0))
  // The birches are instanced and the orchard tree stands alone.
  // Inspect the ice-bearing band (1.5–4 m) and the topmost bare twigs
  // in both the normal pass and the sun pass.
  scene.clear()
  scene.add(light)
  camera.layers.set(0)
  // All four metres of the apple tree's broad arms must stay in frame.
  camera.left = -4.25
  camera.right = 4.25
  camera.updateProjectionMatrix()
  const forks = []
  const grove = groveMaterial(models.canopy(models.painted), models)
  const groveShadow = groveDepth(models)
  groveShadow.depthPacking = T.BasicDepthPacking
  for (const name of ['BirchPair', 'HollyTree']) {
    const geometry = models.geometry(name)
    const tree =
      name === 'BirchPair' ? new T.InstancedMesh(geometry, grove, 1) : new T.Mesh(geometry, grove)
    scene.add(tree)
    let bow = 0
    for (const pass of [null, groveShadow]) {
      scene.overrideMaterial = pass
      models.breeze.value.set(0.67, 0)
      coverage(9)
      const still = centre(138, 177)
      const support = centre(48, 103)
      models.breeze.value.set(0.67, 0.041)
      coverage(9)
      const crown = centre(138, 177) - still
      const ice = Math.abs(centre(48, 103) - support)
      const result = { name, shadow: !!pass, crown, ice }
      if (!(crown > 1 && ice < 0.05)) throw Error('Unstable grove ' + JSON.stringify(result))
      if (pass && Math.abs(crown - bow) > 1) throw Error(name + ' shadow lost the moving branches')
      bow = crown
      forks.push(result)
    }
    if (name === 'HollyTree') {
      // The standing and moving versions must share a program. Only the
      // standing one should disappear at the handoff to the distant mesh.
      scene.overrideMaterial = null
      const programs = renderer.info.programs?.length
      if (coverage(49) < 0.999) throw Error('Orchard missed its distant handoff')
      tree.material = groveMaterial(models.canopy(models.painted), models, false)
      if (coverage(49) > 0.99) throw Error('Falling branches faded at the orchard handoff')
      if (renderer.info.programs?.length !== programs) throw Error('Cold shader on the first cut')
    }
    scene.remove(tree)
  }
  checkGround(renderer, models)
  if (gl.getError()) throw Error('WebGL error during scenery test')
  const samples = gl.getParameter(gl.SAMPLES)
  renderer.dispose()
  return { samples, transitions, wind, frost, forks }
}

// The orthographic view keeps each silhouette fixed. Advance just the chase
// eye between list refreshes, including while the sun draws the depth pass.
function checkGround(renderer: T.WebGLRenderer, models: Models) {
  const scene = new T.Scene()
  scene.add(new T.AmbientLight(0xffffff, 60))
  const camera = new T.OrthographicCamera(-1.3, 1.3, 1.3, -1.3, 0.1, 100)
  camera.position.set(0, 0.3, 10)
  const gl = renderer.getContext()
  const size = 128
  renderer.setSize(size, size)
  const pixels = new Uint8Array(size * size * 4)
  for (const [name, start, end] of [
    ['Pebble', 33, 45],
    ['Scree', 33, 45],
    ['DriftRock', 43, 58],
    ['Snowstone', 41, 56],
    ['Straw', 29, 40],
    ['GrassFan', 44, 55],
  ] as const) {
    // At the origin the stable per-instance offset is zero.
    models.place(name, 0, 0, 0, name === 'Straw' ? 3 : 1)
    models.flush(scene)
    const mesh = scene.children.at(-1) as T.InstancedMesh
    if (!mesh.customDepthMaterial) throw Error('Missing shadow fade for ' + name)
    function brightness(d: number) {
      models.sceneryEye.set(0, d)
      renderer.render(scene, camera)
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let sum = 0
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
      return sum
    }
    const from = camera.clone()
    from.position.z = end + sceneryTravel - 0.01
    models.thinScenery(from, 0)
    for (const pass of [null, mesh.customDepthMaterial]) {
      scene.overrideMaterial = pass
      const full = brightness(start)
      if (!full || brightness(end)) throw Error('Incomplete fade for ' + name)
      let previous = 0
      for (let step = 1; step <= 16; step++) {
        const d = end - ((end - start) * step) / 16
        const amount = brightness(d) / full
        if (amount < previous - 0.02 || amount > previous + 0.16)
          throw Error(name + ' coverage jumped at ' + d + ' m from ' + previous + ' to ' + amount)
        if (step === 8 && Math.abs(amount - 0.5) > 0.14) throw Error('Uneven fade for ' + name)
        previous = amount
      }
    }
    scene.remove(mesh)
  }
}
