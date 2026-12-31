import * as T from 'three'
import type { Models } from './models.ts'
import { lowSpruce, shootPaint, spruceFar, treeMaterial } from './scenery-lod.ts'
import { gust, treeWind } from './tree-wind.ts'

// Bake 32 views and normals of the shared spruce in one draw.
// The left half holds its linear paint and coverage. The right half holds
// normals in each view, so the cards still respond to the live sun and sky.
// A little clear space around each crown keeps mip filtering inside its tile.
const width = 6.4,
  height = 9.6,
  center = 4.2
export function spruceAtlas(m: Models) {
  // Only keep the color atlas resident. Release the depth buffer after
  // baking, and recreate it if the canvas loses its WebGL context.
  const cols = 8 * 160,
    rows = 8 * 240
  const atlas = new T.FramebufferTexture(cols, rows)
  atlas.generateMipmaps = true
  atlas.magFilter = T.LinearFilter
  atlas.minFilter = T.LinearMipmapLinearFilter
  const pass = new T.Scene()
  const camera = new T.Camera()
  const ink = new T.ShaderMaterial({
    uniforms: { needles: { value: m.needles } },
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying vec3 paint, facing;
      varying vec2 sprig;
      flat varying int layer;
      void main() {
        layer = gl_InstanceID / 32;
        int frame = gl_InstanceID % 32;
        float a = float(frame) * 6.28318530718 / 32.;
        vec2 front = vec2(sin(a), cos(a)), right = vec2(front.y, -front.x);
        vec2 tile = vec2(frame % 4 + layer * 4, frame / 4);
        vec2 p = vec2(dot(position.xz, right), position.y - ${center});
        vec2 atlasUV = (tile + .5 + p / vec2(${width.toFixed(1)}, ${height})) / vec2(8., 8.);
        gl_Position = vec4(2. * atlasUV - 1., -.25 * dot(position.xz, front), 1.);
        facing = vec3(dot(normal.xz, right), normal.y, dot(normal.xz, front));
        sprig=uv;
        paint = color.rgb;
      }`,
    fragmentShader:
      shootPaint +
      `
      uniform sampler2D needles;
      varying vec2 sprig;
      varying vec3 paint, facing;
      flat varying int layer;
      void main() {
        vec3 n = normalize(facing) * (gl_FrontFacing || sprig.x>0. ? 1. : -1.);
        vec3 rgb=paint;
        if(sprig.x>0.){
          vec3 needle=texture2D(needles,sprig).rgb;
          if(needle.r<.323)discard;
          rgb=shootPaint(rgb,needle);
        }
        gl_FragColor = vec4(layer == 0 ? rgb : n * .5 + .5, 1.);
      }`,
  })
  const source = new T.InstancedMesh(m.geometry('BlueSpruce'), ink, 64)
  source.frustumCulled = false
  pass.add(source)

  let close: T.MeshLambertMaterial | undefined
  const material = cards(m, atlas, false)
  return {
    geometry: new T.PlaneGeometry(width, height).translate(0, center, 0),
    material,
    dispose() {
      atlas.dispose()
      source.dispose()
      ink.dispose()
      material.dispose()
      close?.dispose()
    },
    close: () => (close ??= cards(m, atlas, true)),
    // Also called after WebGL context restoration, when all GPU targets are empty.
    prepare(renderer: T.WebGLRenderer) {
      const target = new T.WebGLRenderTarget(cols, rows)
      const previous = renderer.getRenderTarget()
      const color = renderer.getClearColor(new T.Color())
      const alpha = renderer.getClearAlpha()
      try {
        renderer.setRenderTarget(target)
        renderer.setClearColor(0, 0)
        renderer.render(pass, camera)
        renderer.copyTextureToTexture(target.texture, atlas)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.setClearColor(color, alpha)
        target.dispose()
      }
    },
  }
}

function cards(m: Models, atlas: T.Texture, low: boolean) {
  // Keep cards upright. Rotating the camera in place cannot change the
  // selected views. Movement around a tree blends through the 31/0 seam.
  // Fade the Low cards into the haze before the 41 m clip plane, even
  // at the edges of the view. Keep the per-tree stagger and cutaway.
  const material = low
    ? treeMaterial(m.canopy(m.smooth, 'fir'), undefined, lowSpruce)
    : treeMaterial(m.painted, spruceFar)
  material.side = T.FrontSide
  material.vertexColors = false
  const apply = material.onBeforeCompile.bind(material)
  material.customProgramCacheKey = () => (low ? 'spruce-close' : 'spruce-atlas')
  material.onBeforeCompile = (s, r) => {
    apply(s, r)
    s.uniforms.spruceAtlas = { value: atlas }
    if (low) treeWind(s, m.breeze)
    const varyings = `
      varying vec4 views;
      varying vec4 card;
    `
    s.vertexShader =
      (low ? gust : '') +
      varyings +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      vec3 base = instanceMatrix[3].xyz;
      vec2 face = normalize(cameraPosition.xz - base.xz);
      vec2 axis = vec2(face.y, -face.x);
      float radiusScale = length(instanceMatrix[0].xz);
      vec3 world = base + vec3(position.x * axis.x, 0., position.x * axis.y) * radiusScale;
      world.y += position.y * instanceMatrix[1].y;
      ${
        low
          ? `
      // Low keeps the two-triangle card. Sway the top in world space
      // and leave the bottom edge pinned in the snow.
      float lag=dot(base.xz,downwind)*.17;
      world.xz+=downwind*(uv.y*radiusScale*force()*leader(pressure(lag),lag));
      `
          : ''
      }
      vec4 mvPosition = viewMatrix * vec4(world, 1.);
      gl_Position = projectionMatrix * mvPosition;
      float angle = atan(dot(face, instanceMatrix[0].xz), dot(face, instanceMatrix[2].xz));
      float index = angle * (32. / 6.28318530718);
      vec2 indices = mod(floor(index) + vec2(0., 1.), 32.);
      vec2 u = (mod(indices, 4.) + uv.x) / 8.;
      vec2 v = (floor(indices / 4.) + uv.y) / 8.;
      views = vec4(u.x, v.x, u.y, v.y);
      // Trunks vary in height independently of their spread. After
      // normalization only the ratio of the two inverse scales matters.
      card = vec4(face, smoothstep(0., 1., fract(index)), radiusScale / instanceMatrix[1].y);
    `,
      )
    const msaa = !low && r.getContext().getContextAttributes()?.antialias
    s.fragmentShader =
      '#define EVERGREEN\n' +
      varyings +
      'uniform sampler2D spruceAtlas;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec4 pigment = mix(texture2D(spruceAtlas, views.xy), texture2D(spruceAtlas, views.zw), card.z);
        if (pigment.a < ${msaa ? '.072' : '.37'}) discard;
        diffuseColor.rgb *= pigment.rgb / pigment.a;
        diffuseColor.a *= smoothstep(.083,.906,pigment.a);
      `,
        )
        .replace(
          'outgoingLight+=edging*',
          'outgoingLight+=edging*smoothstep(.079,.246,diffuseColor.b)*',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec4 encoded = mix(texture2D(spruceAtlas, views.xy + vec2(.5,0.)),
                           texture2D(spruceAtlas, views.zw + vec2(.5,0.)), card.z);
        vec3 n = encoded.rgb * 2. - encoded.a;
        vec3 world = vec3(n.x * card.y + n.z * card.x, n.y * card.w, -n.x * card.x + n.z * card.y);
        normal = normalize(mat3(viewMatrix) * world);
      `,
        )
  }
  return material
}
