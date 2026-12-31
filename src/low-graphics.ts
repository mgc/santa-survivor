import { toyMeshes } from './mill-preview.ts'
import { finishWarmup } from './canvas.ts'
import { compileView, drawPixel, resolvePrograms } from './scene-draw.ts'
import { lightFen } from './marshfire.ts'
import { snowSpace } from './snow-frame.ts'
import { layerShader, lightBeacon } from './snow-layer.ts'
import * as T from 'three'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import type { Models } from './models.ts'
import type { Environment } from './environment.ts'

const toys = new Set(Object.values(toyMeshes))

function simplify(source: Uint32Array, positions: Float32Array, ratio: number) {
  const target = Math.min(source.length, 3 * Math.max(36, Math.round((source.length * ratio) / 3)))
  return MeshoptSimplifier.simplify(source, positions, 3, target, 0.075, [
    'Permissive',
    'Prune',
    'Sparse',
  ])[0]
}

function reducedIndices(geometry: T.BufferGeometry, name: string, positions: Float32Array) {
  const input = geometry.index!.array
  const source = Uint32Array.from(input)
  // Each needle spray is a separate quad. Simplifying those with the trunk
  // can consume the entire budget before the first snow ledge. Reduce the
  // solids alone, then add back whole sprays from the original index.
  const uv = geometry.getAttribute('uv')
  if (uv && (name === 'Yule' || geometry.hasAttribute('_wind'))) {
    let solid = 0
    for (let i = 0; i < input.length; i += 3) {
      if (uv.getX(input[i]) > 0) continue
      for (let j = 0; j < 3; j++) source[solid++] = input[i + j]
    }
    const core = simplify(source.subarray(0, solid), positions, name === 'Yule' ? 0.095 : 0.11)
    source.set(core)
    let written = core.length
    // A falling crown can be cut through a quad. Keep all its tips.
    const stride = name === 'FallingCrown' ? 1 : name === 'Yule' ? 5 : 3
    let triangle = 0
    for (let i = 0; i < input.length; i += 3) {
      if (uv.getX(input[i]) <= 0) continue
      if (triangle++ % (2 * stride) < 2)
        for (let j = 0; j < 3; j++) source[written++] = input[i + j]
    }
    return source.subarray(0, written)
  }
  // Keep the overlapping scales on the hanging cones.
  if (name === 'SoloCone') return simplify(source, positions, 0.33)
  // The same toy fills the tank and fits on a mitten. Keep hard edges
  // between panels or the glowing rim streaks across the whole toy.
  if (toys.has(name))
    return MeshoptSimplifier.simplify(source, positions, 3, 3 * 500, 0.032, ['Sparse'])[0]
  // In the dream close-up the narrow gable boards must still cover the
  // sky plane, and the candles must reach their separately drawn flames.
  if (['DreamGable', 'DreamLoft', 'DreamShelf', 'Stocking'].includes(name))
    return simplify(source, positions, 0.4)
  if (name === 'DayQuilt' || name === 'DreamQuilt') return simplify(source, positions, 0.1)
  if (name.startsWith('Dream')) return simplify(source, positions, 0.2)
  // Retain more of the features seen close up. At the default fraction
  // the cabin roof develops gaps and adjoining deck boards lose edges.
  const ratio = /^(Cape|FittedCap|Head|YuleSuit|Deck|Floorboards|MagicMill|VeinRock)/.test(name)
    ? 0.14
    : name === 'SleepingCabin'
      ? 0.11
      : 0.065
  // Santa's sleeves and gloves have matching local coordinates but
  // different joints. Collapsing across these seams stretches triangles
  // from one hand to the other. Reduce each contiguous panel separately.
  const panel = geometry.getAttribute('panel')
  let written = 0
  for (let first = 0; first < source.length;) {
    let end = source.length
    if (panel) {
      const joint = panel.getX(source[first])
      end = first + 3
      while (end < source.length && panel.getX(source[end]) === joint) end += 3
    }
    const piece = source.subarray(first, end)
    const faces = simplify(piece, positions, ratio)
    source.set(faces, written)
    written += faces.length
    first = end
  }
  return source.subarray(0, written)
}

// Decoded models survive a valley rebuild. Reuse their simplified indices
// while letting generated geometry (e.g. the fitted costume) expire with
// its scene. Keep a reference to the full index to detect topology changes.
type Faces = { full: T.BufferAttribute; reduced?: T.BufferAttribute }
const reductions = new WeakMap<T.BufferGeometry, Faces>()

// This module (including the simplifier) is loaded only on the first request
// for Low. Keep the original vertices, paint, rigging and bounds. Swap just
// the triangle lists so a live room can return to High without a scene rebuild.
function reducedFaces(m: Models, known: Set<T.BufferGeometry>, scene?: T.Scene) {
  const shapes = new Map<T.BufferGeometry, string>()
  for (const [name, geometry] of m.meshes)
    if (!known.has(geometry)) {
      known.add(geometry)
      shapes.set(geometry, name)
    }
  // These use reordered needles, a cut crown or a joined costume in the
  // live scene. Don't simplify procedural faces or other dynamic buffers.
  scene?.traverse((item) => {
    if (
      item instanceof T.Mesh &&
      ['FlagFir', 'Yule', 'FallingCrown', 'FenRedwood', 'ConeSpruce', 'YuleSuit'].includes(item.name)
    )
      shapes.set(item.geometry, item.name)
  })
  const levels = []
  for (const [geometry, name] of shapes) {
    const full = geometry.index
    if (!full || full.count < 300 || name.endsWith('Shadow')) continue
    // The atlas and lazy timber sections need the original topology even
    // after a context restore or an axe strike while playing on Low.
    if (['BlueSpruce', 'TimberBole', 'BirchPair'].includes(name)) continue
    if ((name === 'FlagFir' || name === 'Yule') && geometry === m.geometry(name)) continue
    const positions = geometry.getAttribute('position').array
    if (!(positions instanceof Float32Array)) continue
    // Preserve the chisel rims on copper and the thin snow lip where the
    // icicles attach. Removing the lip leaves the shards floating on Low.
    if (name === 'CopperVein' || name === 'IceLedge') continue
    let cached = reductions.get(geometry)
    if (cached?.full !== full) {
      const faces = reducedIndices(geometry, name, positions)
      cached = { full }
      if (faces.length && faces.length < full.count)
        cached.reduced =
          full.array instanceof Uint16Array
            ? new T.Uint16BufferAttribute(faces, 1)
            : new T.Uint32BufferAttribute(faces, 1)
      reductions.set(geometry, cached)
    }
    if (cached.reduced) levels.push({ geometry, full, reduced: cached.reduced })
  }
  return levels
}

// Retain the original snow colours, lamp pools, boot marks and ice edge.
// Skip the reflection, displaced prints, grain and specular passes.
function snowMaterial(m: Models, maps: Environment['maps'], ice: boolean) {
  const surface = new T.MeshLambertMaterial({ vertexColors: true })
  surface.customProgramCacheKey = () => (ice ? 'low-ice' : 'low-snow')
  surface.onBeforeCompile = (s) => {
    lightFen(s, m.marsh)
    lightBeacon(s, maps.layer)
    s.uniforms.mapCenter = m.mapCenter
    s.uniforms.paint = { value: m.paint }
    s.uniforms.shade = { value: maps.shade }
    s.uniforms.prints = { value: maps.tracks }
    s.uniforms.lamps = m.lamps
    s.uniforms.contactAtlas = { value: m.shadows.texture }
    s.uniforms.snowCenter = { value: m.shadows.center }
    s.uniforms.frost = { value: maps.frost }
    s.uniforms.snowPack = { value: maps.layer.map }
    s.uniforms.cover = maps.layer.cover
    s.uniforms.roll = maps.layer.roll
    const varying = 'varying vec2 place; ' + (ice ? 'varying float iceEdge;' : '')
    s.vertexShader =
      layerShader +
      'uniform sampler2D prints;' +
      varying +
      (ice ? 'attribute float margin;' : '') +
      '\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       place = snowUV(position.xz);
       transformed.y += displace(place, texture2D(prints,place));
       ${ice ? 'iceEdge=margin;' : ''}`,
      )
    s.fragmentShader =
      snowSpace +
      varying +
      `
      uniform sampler2D paint, shade, prints, contactAtlas, frost;
      varying vec3 fresh;
      uniform float cover;
      uniform vec2 snowCenter;
      uniform float lamps;
      ` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 p = place*144.;
        vec3 grain = texture2D(paint,p*.212).rgb-.5;
        vec4 boot = texture2D(prints,place);
        diffuseColor.rgb *= 1.-vec3(.49,.38,.23)*min(1.,fresh.x*boot.a);
        diffuseColor.rgb *= vec3(.91,.95,1.)*(.96+.4*grain.r-.41*boot.r+.106*boot.g);
        ${
          ice
            ? `
          float inset = -iceEdge+.18*grain.g;
          vec3 veins = texture2D(frost,p/16.).rgb;
          float rime = 1.-smoothstep(.04,.87,inset);
          vec3 glass = vec3(.077,.354,.571)*(.97+.89*grain.g-.56*veins.r);
          glass = mix(glass, vec3(.842,1.,1.11), saturate(.72*rime+veins.g));
          diffuseColor.rgb = mix(diffuseColor.rgb,glass,smoothstep(-.065,.074,inset));
        `
            : ''
        }
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.43,.01,.016),boot.b);
        vec2 ground = texture2D(shade,place).rg;
        ground.r *= 1.-.9*smoothstep(.028,.336,fresh.x*max(0.,cover-boot.a));
        vec2 uv = (snowWorld(place)-snowCenter)/${2 * m.shadows.half}.+.5;
        float moving = texture2D(contactAtlas,uv).r;
        diffuseColor.rgb *= (1.-moving)*(1.-ground.r*vec3(.968,.919,.791));
        totalEmissiveRadiance += vec3(1.,.384,.071)*ground.g*lamps;
      `,
      )
  }
  return surface
}

export async function lowGraphics(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  m: Models,
  environment: Pick<Environment, 'maps' | 'setLow'>,
) {
  await MeshoptSimplifier.ready
  const known = new Set<T.BufferGeometry>()
  const levels = reducedFaces(m, known, scene)
  // Optional interiors and the beach can arrive while Low is active.
  // Only simplify new meshes. Existing indices may already be reduced.
  function includeNewModels() {
    const extra = reducedFaces(m, known)
    levels.push(...extra)
    if (m.low) for (const { geometry, reduced } of extra) geometry.setIndex(reduced)
  }
  const materials = {
    snow: snowMaterial(m, environment.maps, false),
    ice: snowMaterial(m, environment.maps, true),
  }
  // Keep the original needle filtering. The shared 32-view spruce atlas
  // is baked once, even when the player starts on Low and switches later.
  const maps = [m.paint, m.relief, environment.maps.frost].map((map) => ({
    map,
    samples: map.anisotropy,
  }))
  const far = camera.far
  const mist = scene.fog!
  const fog = new T.Fog(0, 21, 40)
  fog.color = mist.color

  // The canvas' multisample count is fixed for the life of its context.
  // Render the world once at one sample per pixel, retaining the stencil
  // buffer for the local elf outline. Only the final copy touches MSAA.
  const frame = new T.WebGLRenderTarget(1, 1, { stencilBuffer: true })
  const screen = new T.Camera()
  const copy = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map: frame.texture, depthTest: false, depthWrite: false }),
  )
  // Low does not precompile every actor. Draw the lane on one pixel so
  // its trees and gate are ready even if the fight faces the other way.
  const lane = new T.PerspectiveCamera(75, 2, 0.055, fog.far + 1)
  lane.position.set(-6.2, 1.2, 8)
  function drawLane() {
    frame.setSize(1, 1)
    drawPixel(renderer, scene, lane, frame)
  }
  return {
    dispose() {
      frame.dispose()
      copy.geometry.dispose()
      copy.material.dispose()
      materials.snow.dispose()
      materials.ice.dispose()
    },
    frame,
    drawLane,
    async prepare() {
      // Batch the visible Low programs against the linear target. Avoid
      // a multi-second stall on the first draw, especially in software.
      const saved = renderer.getRenderTarget()
      try {
        frame.setSize(1, 1)
        renderer.setRenderTarget(frame)
        compileView(renderer, scene, lane, true)
      } finally {
        renderer.setRenderTarget(saved)
      }
      await finishWarmup(renderer)
      resolvePrograms(renderer)
      drawLane()
    },
    includeNewModels,
    select(low: boolean) {
      if (low) includeNewModels()
      for (const { geometry, full, reduced } of levels) geometry.setIndex(low ? reduced : full)
      renderer.shadowMap.enabled = m.sun.castShadow = !low
      m.low = low
      for (const { map, samples } of maps) {
        map.anisotropy = low ? 1 : samples
        map.needsUpdate = true
      }
      m.shadows.setLow(low)
      camera.far = low ? fog.far + 1 : far
      camera.updateProjectionMatrix()
      scene.fog = low ? fog : mist
      environment.setLow(low ? materials : undefined)
    },
    render(world: T.Scene, eye: T.Camera) {
      const canvas = renderer.domElement
      frame.setSize(canvas.width, canvas.height)
      renderer.setRenderTarget(frame)
      renderer.render(world, eye)
      renderer.setRenderTarget(null)
      renderer.render(copy, screen)
    },
  }
}
