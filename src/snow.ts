import * as T from 'three'
import { clamp } from './game/geometry.ts'
import { lanterns, tree, mill, wood, berry, stones } from './game/yard.ts'
export function trail(z: number) {
  const d = -z - 10
  return 1.09 + 0.126 * d + Math.sin(0.212 * d) * Math.min(6, d * 0.235)
}
export function elevation(x: number, z: number) {
  const edge = Math.max(0, Math.abs(x + 1) - 18, -12 - z, z - 26)
  const roll =
    0.7 * Math.sin(0.177 * x + 0.086 * z) +
    0.58 * Math.cos(0.23 * z) +
    0.82 * Math.sin(0.13 * x - 0.117 * z)
  const lane = 1 - Math.exp(-Math.pow((x - trail(z)) * 0.21, 2))
  return (
    Math.min(1, edge * 0.31) *
    (edge * (0.113 + 0.048 * Math.sin(x * 0.061)) +
      0.38 * roll +
      lane * (1.12 + roll) * Math.min(3.5, edge * 0.13))
  )
}
export function snow(scene: T.Scene, tracks: T.Texture, paint: T.Texture) {
  const surface = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true })
  const detail = `
 uniform sampler2D prints;
 varying vec2 place;
 float relief(vec2 uv){
  vec2 p=texture2D(prints,uv).rg;
  return -.088*p.r+.039*p.g*(1.-p.r);
 }`
  surface.onBeforeCompile = (s) => {
    s.uniforms.prints = { value: tracks }
    s.uniforms.paint = { value: paint }
    s.vertexShader =
      detail +
      '\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    place=(position.xz-vec2(-1.,7.))/40.+.5;
    transformed.y+=relief(place);
  `,
      )
    s.fragmentShader =
      detail +
      '\nuniform sampler2D paint;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
    #include <color_fragment>
    vec2 boot=texture2D(prints,place).rg;
    vec2 p=place*40.;
    vec3 wash=texture2D(paint,p*.112).rgb-.5;
    vec3 fleck=texture2D(paint,p*.44).rgb-.5;
    vec3 sugar=texture2D(paint,p*1.61).rgb-.5;
    diffuseColor.rgb*=1.+.26*wash.r+.164*fleck.g+.155*sugar.r-.365*boot.r+.076*boot.g;
    diffuseColor.rgb+=vec3(.13,.053,-.06)*wash.r;
   `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    vec2 dx=vec2(1./1536.,0.);
    vec2 grad=vec2(relief(place-dx)-relief(place+dx),relief(place-dx.yx)-relief(place+dx.yx));
    grad=grad*13.+.25*wash.rg+.372*fleck.rg+.26*sugar.rg;
    normal=normalize(normal+mat3(viewMatrix)*vec3(grad.x,0.,grad.y));
   `,
        )
  }
  const ground = new T.PlaneGeometry(40, 40, 300, 300).rotateX(-Math.PI / 2).translate(-1, 0, 7)
  const p = ground.getAttribute('position'),
    c = new T.Float32BufferAttribute(new Float32Array(p.count * 3), 3)
  const pools = [
    [-3.5, -6, 0.91],
    [-5, -6, 1.26],
    [-15.5, -6, 1.36],
    [-12.9, -6, 0.95],
    [-13.6, -6, 1.22],
    ...lanterns.map(([x, z]) => [x, z, 0.86]),
    [tree.x, tree.z, 3.2],
    [mill.x, -6.5, 3.1],
    [wood.x, wood.z, 1.7],
    [berry.x, berry.z, 1.65],
    ...stones.map(([x, z, r]) => [x, z, 1.78 * r]),
  ]
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    const rim = clamp(Math.max(Math.abs(x + 1) - 16, -z - 10, z - 24) * 0.31, 0, 1)
    const wave =
      0.33 * Math.sin(1.62 * x + 0.911 * z) +
      0.37 * Math.cos(0.86 * z + 0.6 * Math.sin(2.38 * x)) +
      0.31 * Math.cos(2.41 * x - 1.64 * z)
    p.setY(i, elevation(x, z) + wave * (0.035 + 0.249 * rim) + rim * 0.127)
    let shadow = 0,
      amber = 0
    for (const [a, b, r] of pools)
      shadow += 0.43 * Math.exp((-((x - a) ** 2 + (z - b) ** 2) * 2) / r ** 2)
    for (const [a, b] of lanterns) amber += 0.72 * Math.exp(-((x - a) ** 2 + (z - b) ** 2) * 1.24)
    const line = Math.abs(x + 8.29 - 5.67 * Math.sin(0.174 * (z + 4.3)))
    const runners =
      Math.exp(-Math.pow((line - 0.54) / 0.121, 2)) *
      clamp((10.36 - z) * 0.4, 0, 1) *
      clamp((z + 4.88) * 1.34, 0, 1)
    p.setY(i, p.getY(i) - 0.041 * runners)
    const light = 0.945 - shadow + 0.064 * wave - 0.072 * runners
    c.setXYZ(i, light * (1 + amber), light * (0.966 + 0.17 * amber), light * (1.033 - 0.46 * amber))
  }
  ground.setAttribute('color', c)
  ground.computeVertexNormals()
  const near = new T.Mesh(ground, surface)
  near.receiveShadow = true
  scene.add(near)
  const hills = new T.PlaneGeometry(316, 316, 280, 280).rotateX(-Math.PI / 2)
  const far = hills.getAttribute('position'),
    color = new T.Float32BufferAttribute(new Float32Array(far.count * 3), 3)
  for (let i = 0; i < far.count; i++) {
    const x = far.getX(i),
      z = far.getZ(i)
    const lane = Math.abs(x - trail(z)),
      road = z < -12 && lane < 2.75
    const y = elevation(x, z)
    const r = road
      ? 1.04
      : 0.742 + 0.143 * Math.sin(x * 0.46 + z * 0.2) + 0.053 * Math.cos(3 * z + x)
    color.setXYZ(i, r * 0.84, r * 0.87, r * 1.06)
    far.setY(i, y - (y === 0 ? 0.29 : 0.065))
  }
  hills.setAttribute('color', color)
  hills.computeVertexNormals()
  const farGround = new T.Mesh(hills, new T.MeshLambertMaterial({ vertexColors: true }))
  scene.add(farGround)
}
