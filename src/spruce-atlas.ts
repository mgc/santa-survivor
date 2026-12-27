import * as T from 'three'
import type { Models } from './models.ts'
import { spruceFar, treeMaterial } from './scenery-lod.ts'

// Bake sixteen views of the actual middle-distance tree in one draw.
// The left half holds its linear paint and coverage. The right half holds
// normals in each view, so the cards still respond to the live sun and sky.
// A little clear space around each crown keeps mip filtering inside its tile.
const width = 6,
  height = 9.6,
  center = 4.2
export function spruceAtlas(m: Models) {
  const target = new T.WebGLRenderTarget(8 * 160, 4 * 256, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const pass = new T.Scene()
  const camera = new T.Camera()
  const ink = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying vec3 paint, facing;
      flat varying int layer;
      void main() {
        layer = gl_InstanceID / 16;
        int frame = gl_InstanceID % 16;
        float a = float(frame) * 6.28318530718 / 16.;
        vec2 front = vec2(sin(a), cos(a)), right = vec2(front.y, -front.x);
        vec2 tile = vec2(frame % 4 + layer * 4, frame / 4);
        vec2 p = vec2(dot(position.xz, right), position.y - ${center});
        vec2 uv = (tile + .5 + p / vec2(${width.toFixed(1)}, ${height})) / vec2(8., 4.);
        gl_Position = vec4(2. * uv - 1., -.25 * dot(position.xz, front), 1.);
        facing = vec3(dot(normal.xz, right), normal.y, dot(normal.xz, front));
        paint = color.rgb;
      }`,
    fragmentShader: `
      varying vec3 paint, facing;
      flat varying int layer;
      void main() {
        vec3 n = normalize(facing) * (gl_FrontFacing ? 1. : -1.);
        gl_FragColor = vec4(layer == 0 ? paint : n * .5 + .5, 1.);
      }`,
  })
  const source = new T.InstancedMesh(m.geometry('BlueSpruceMid'), ink, 32)
  source.frustumCulled = false
  pass.add(source)

  // Keep cards upright. Rotating the camera in place cannot change the
  // selected views. Movement around a tree blends through the 15/0 seam.
  const material = treeMaterial(m.painted, spruceFar)
  material.side = T.FrontSide
  material.vertexColors = false
  const apply = material.onBeforeCompile.bind(material)
  material.customProgramCacheKey = () => 'spruce-atlas'
  material.onBeforeCompile = (s, r) => {
    apply(s, r)
    s.uniforms.spruceAtlas = { value: target.texture }
    const varyings = `
      varying vec4 views;
      varying vec4 card;
    `
    s.vertexShader =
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
      vec4 mvPosition = viewMatrix * vec4(world, 1.);
      gl_Position = projectionMatrix * mvPosition;
      float angle = atan(dot(face, instanceMatrix[0].xz), dot(face, instanceMatrix[2].xz));
      float index = angle * (16. / 6.28318530718);
      vec2 indices = mod(floor(index) + vec2(0., 1.), 16.);
      vec2 u = (mod(indices, 4.) + uv.x) / 8.;
      vec2 v = (floor(indices / 4.) + uv.y) / 4.;
      views = vec4(u.x, v.x, u.y, v.y);
      // Trunks vary in height independently of their spread. After
      // normalization only the ratio of the two inverse scales matters.
      card = vec4(face, smoothstep(0., 1., fract(index)), radiusScale / instanceMatrix[1].y);
    `,
      )
    s.fragmentShader =
      varyings +
      'uniform sampler2D spruceAtlas;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec4 pigment = mix(texture2D(spruceAtlas, views.xy), texture2D(spruceAtlas, views.zw), card.z);
        if (pigment.a < .32) discard;
        diffuseColor.rgb *= pigment.rgb / pigment.a;
        diffuseColor.a *= smoothstep(.22,.78,pigment.a);
      `,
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
  return {
    geometry: new T.PlaneGeometry(width, height).translate(0, center, 0),
    material,
    // Also called after WebGL context restoration, when all GPU targets are empty.
    prepare(renderer: T.WebGLRenderer) {
      const previous = renderer.getRenderTarget()
      const color = renderer.getClearColor(new T.Color())
      const alpha = renderer.getClearAlpha()
      try {
        renderer.setRenderTarget(target)
        renderer.setClearColor(0, 0)
        renderer.render(pass, camera)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.setClearColor(color, alpha)
      }
    },
  }
}
