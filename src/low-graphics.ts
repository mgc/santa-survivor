import { lightFen } from './marshfire.ts'
import { layerShader, lightBeacon } from './snow-layer.ts'
import * as T from 'three'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import type { Models } from './models.ts'
import type { createEnvironment } from './environment.ts'

// This module (including the simplifier) is loaded only on the first request
// for Low. Keep the original vertices, paint, rigging and bounds. Swap just
// the triangle lists so a live room can return to High without a scene rebuild.
function reducedFaces(m: Models, scene: T.Scene) {
  const shapes = new Map<T.BufferGeometry, string>()
  for (const [name, geometry] of m.meshes) shapes.set(geometry, name)
  // These use reordered needles, a cut crown or a joined costume in the
  // live scene. Don't simplify procedural faces or other dynamic buffers.
  scene.traverse((item) => {
    if (
      item instanceof T.Mesh &&
      ['FlagFir', 'Yule', 'FallingCrown', 'YuleSuit'].includes(item.name)
    )
      shapes.set(item.geometry, item.name)
  })
  const levels = []
  for (const [geometry, name] of shapes) {
    const full = geometry.index
    if (!full || full.count < 300 || name.endsWith('Shadow')) continue
    // The atlas and lazy timber sections need the original topology even
    // after a context restore or an axe strike while playing on Low.
    if (['BlueSpruce', 'TimberBole', 'TimberNotch', 'BirchPair'].includes(name)) continue
    if (name === 'FlagFir' && geometry === m.geometry(name)) continue
    const positions = geometry.getAttribute('position').array
    if (!(positions instanceof Float32Array)) continue
    // Preserve the chisel rims on copper and the thin snow lip where the
    // icicles attach. Removing the lip leaves the shards floating on Low.
    if (name === 'CopperVein' || name === 'IceLedge') continue
    // Retain more of the features seen close up. At the default fraction
    // the cabin roof develops gaps and adjoining deck boards lose edges.
    const ratio = /^(Cape|FittedCap|Head|YuleSuit|Deck|Floorboards|MagicMill|VeinRock)/.test(name)
      ? 0.14
      : name === 'SleepingCabin'
        ? 0.11
        : 0.065
    const source = Uint32Array.from(full.array)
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
      const count = Math.min(piece.length, 3 * Math.max(36, Math.round((piece.length * ratio) / 3)))
      const [faces] = MeshoptSimplifier.simplify(piece, positions, 3, count, 0.075, [
        'Permissive',
        'Prune',
        'Sparse',
      ])
      source.set(faces, written)
      written += faces.length
      first = end
    }
    const faces = source.subarray(0, written)
    if (!faces.length || faces.length >= full.count) continue
    const reduced =
      full.array instanceof Uint16Array
        ? new T.Uint16BufferAttribute(faces, 1)
        : new T.Uint32BufferAttribute(faces, 1)
    levels.push({ geometry, full, reduced })
  }
  return levels
}

// Retain the original snow colours, lamp pools, boot marks and ice edge.
// Skip the reflection, displaced prints, grain and specular passes.
function snowMaterial(m: Models, maps: ReturnType<typeof createEnvironment>['maps'], ice: boolean) {
  const surface = new T.MeshLambertMaterial({ vertexColors: true })
  surface.customProgramCacheKey = () => (ice ? 'low-ice' : 'low-snow')
  surface.onBeforeCompile = (s) => {
    lightFen(s, m.marsh)
    lightBeacon(s, maps.layer)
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
       place = (position.xz + vec2(0.,36.))/144.+.5;
       transformed.y += displace(place, texture2D(prints,place));
       ${ice ? 'iceEdge=margin;' : ''}`,
      )
    s.fragmentShader =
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
        vec2 uv = (p-vec2(72.,108.)-snowCenter)/${2 * m.shadows.half}.+.5;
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
  environment: Pick<ReturnType<typeof createEnvironment>, 'maps' | 'setLow'>,
) {
  await MeshoptSimplifier.ready
  const levels = reducedFaces(m, scene)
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
  return {
    dispose: () => frame.dispose(),
    frame,
    // Low skips the full shader warm-up. Draw the lane on one pixel so
    // its trees and gate are ready even if the fight faces the other way.
    prepare() {
      const saved = renderer.getRenderTarget()
      try {
        frame.setSize(1, 1)
        renderer.setRenderTarget(frame)
        const eye = new T.PerspectiveCamera(75, 2, 0.055, camera.far)
        eye.position.set(-6.2, 1.2, 8)
        renderer.render(scene, eye)
      } finally {
        renderer.setRenderTarget(saved)
      }
    },
    select(low: boolean) {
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
