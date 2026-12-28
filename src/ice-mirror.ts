import * as T from 'three'
import { drape } from './cloth.ts'
import { icePatches } from './game/ice.ts'
import { tree } from './game/yard.ts'
import { yardLamps } from './lamp-light.ts'
import { garland, treeScale } from './tree-wire.ts'
import { compilePass } from './scene-draw.ts'
import type { Models } from './models.ts'
import type { elf } from './elf.ts'

// Project a virtual point below the ice through the eye onto y=0. Both
// puddles sit at zero elevation. One small 48 × 24 m texture covers
// both, including a margin for distortion by the scratches.
export const mirrorUV = /* glsl */ `
  vec2 mirrorUV(vec2 p){
    return (p+vec2(24.,0.))/vec2(48.,24.);
  }
`
const projection =
  mirrorUV +
  /* glsl */ `
  vec4 mirror(vec3 p){
    float h=max(0.,p.y);
    float w=cameraPosition.y+h;
    vec2 point=mix(cameraPosition.xz,p.xz,cameraPosition.y/w);
    vec2 uv=mirrorUV(point);
    return vec4((2.*uv-1.)*w,h-cameraPosition.y,w);
  }
`

function reflections(m: Models) {
  const sources = yardLamps()
  const { bulbs } = garland()
  bulbs.forEach((p, i) => {
    sources.push([
      tree.x + p.x * treeScale,
      p.y * treeScale,
      tree.z + p.z * treeScale,
      0.697,
      0.965,
      3 + i,
    ])
  })
  const points = new T.BufferGeometry()
  points.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      sources.flatMap((s) => s.slice(0, 3)),
      3,
    ),
  )
  points.setAttribute(
    'bulb',
    new T.Float32BufferAttribute(
      sources.flatMap((s) => s.slice(3)),
      3,
    ),
  )
  const lights = new T.Points(
    points,
    new T.ShaderMaterial({
      uniforms: {
        activeBulbs: m.bulbs,
        glass: { value: m.glass },
        power: { value: m.fixtures },
        cut: { value: new T.Vector4() },
      },
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      vertexShader:
        projection +
        `
      uniform float activeBulbs;
      uniform vec3 glass,power;
      uniform vec4 cut;
      attribute vec3 bulb;
      varying vec3 tint;
      void main(){
        gl_Position=mirror(position);
        int group=int(bulb.z);
        float strength=bulb.y;
        if(group>=3){
          vec2 fir=vec2(${tree.x},${tree.z});
          float face=dot(normalize(position.xz-fir),normalize(cameraPosition.xz-fir));
          strength*=step(bulb.z-2.,activeBulbs)*smoothstep(-.1,.53,face);
          tint=glass*vec3(1.,.72,.3);
        } else {
          strength*=power[group];
          if(group>0 && dot(cut,vec4(position,1.))<-.1)strength=0.;
          tint=vec3(1.,.515,.132);
        }
        if(strength<=0.) gl_Position.xy=vec2(2.*gl_Position.w);
        tint*=strength;
        gl_PointSize=clamp(bulb.x*29.*cameraPosition.y/gl_Position.w,2.,67.);
      }`,
      fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        q.x*=1.61;
        float r=dot(q,q);
        float f=max(0.,1.-r);
        gl_FragColor=vec4(tint*f*f/(1.+12.*r),0.);
      }`,
    }),
  )
  lights.frustumCulled = false
  return lights
}

// Project the body axis onto the plane, then find the closest point
// of that segment in each ellipse's unit circle. Leave space for the
// ragged rim, hat tip, outstretched hands and falling pose.
export function onMirror(eye: T.Vector3, feet: T.Vector3) {
  const near = eye.y / (eye.y + Math.max(0, feet.y))
  const far = eye.y / (eye.y + Math.max(0, feet.y + 2.84))
  for (const sheet of icePatches) {
    const dx = eye.x - sheet.x,
      dz = eye.z - sheet.z
    const u = (dx * sheet.cos + dz * sheet.sin) / sheet.rx
    const v = (dz * sheet.cos - dx * sheet.sin) / sheet.rz
    const x = feet.x - eye.x,
      z = feet.z - eye.z
    const a = (x * sheet.cos + z * sheet.sin) / sheet.rx
    const b = (z * sheet.cos - x * sheet.sin) / sheet.rz
    const t = T.MathUtils.clamp(-(u * a + v * b) / Math.max(0.00001, a * a + b * b), far, near)
    if ((u + t * a) ** 2 + (v + t * b) ** 2 < (1 + (1.5 + 0.68) / sheet.rz) ** 2) return true
  }
  return false
}

// Just positions, colour and one joint index for the mirror. Use the
// fourth byte of the colour for the joint. No lighting, morph targets
// or duplicated texture data are needed in the reflected silhouette.
function reflectedElf(avatar: ReturnType<typeof elf>, pass: T.Scene) {
  const { root, garments } = avatar
  const parts = [...garments.map((g) => g.mesh), ...avatar.reflection]
  const vertices = parts.reduce((sum, p) => sum + p.geometry.attributes.position.count, 0)
  const xyz = new T.BufferAttribute(new Float32Array(3 * vertices), 3)
  const dye = new T.BufferAttribute(new Uint8Array(4 * vertices), 4)
  const count = parts.reduce(
    (sum, p) => sum + (p.geometry.index ?? p.geometry.attributes.position).count,
    0,
  )
  const index = vertices < 65535 ? new Uint16Array(count) : new Uint32Array(count)
  const channel = (value: number) => Math.round(255 * T.MathUtils.clamp(value, 0, 1))
  let base = 0,
    next = 0
  parts.forEach(({ geometry }, joint) => {
    const { position, color } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      xyz.setXYZ(base + i, position.getX(i), position.getY(i), position.getZ(i))
      dye.setXYZW(
        base + i,
        channel(color.getX(i)),
        channel(color.getY(i)),
        channel(color.getZ(i)),
        joint,
      )
    }
    const faces = geometry.index
    for (let i = 0; i < (faces ?? position).count; i++)
      index[next++] = base + (faces ? faces.getX(i) : i)
    base += position.count
  })
  const geometry = new T.BufferGeometry()
  geometry.setIndex(new T.BufferAttribute(index, 1))
  geometry.setAttribute('position', xyz)
  geometry.setAttribute('dye', dye)
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        joints: { value: parts.map((p) => p.matrixWorld) },
        poses: { value: garments.map((g) => g.pose) },
      },
      vertexShader:
        projection +
        drape +
        `
      uniform mat4 joints[${parts.length}];
      uniform vec4 poses[2];
      attribute vec4 dye;
      varying vec3 pigment;
      void main(){
        int j=int(dye.w);
        vec3 p=position;
        if(j<2)p=drape(p,poses[j],j==0);
        gl_Position=mirror((joints[j]*vec4(p,1.)).xyz);
        pigment=dye.rgb/255.;
      }`,
      fragmentShader: `
      varying vec3 pigment;
      void main(){gl_FragColor=vec4(pigment,1.);}
    `,
    }),
  )
  mesh.frustumCulled = false
  pass.add(mesh)
  return (eye: T.Vector3) => {
    mesh.visible = root.visible && onMirror(eye, root.position)
    if (mesh.visible) root.updateMatrixWorld()
  }
}

export function iceMirror(m: Models) {
  const pass = new T.Scene()
  const lens = new T.Camera()
  const atlas = new T.WebGLRenderTarget(768, 384)
  const lights = reflections(m)
  pass.add(lights)
  const enabled = { value: false }
  const view = new T.Frustum()
  const matrix = new T.Matrix4()
  const areas = icePatches.map(
    (p) =>
      new T.Box3(
        new T.Vector3(p.x - 7.3, -0.12, p.z - 4.5),
        new T.Vector3(p.x + 7.3, 0.12, p.z + 4.5),
      ),
  )
  const crew: ReturnType<typeof reflectedElf>[] = []
  function mount(avatars: ReturnType<typeof elf>[]) {
    for (const avatar of avatars) crew.push(reflectedElf(avatar, pass))
  }
  const saved = new T.Color()
  return {
    enabled,
    texture: atlas.texture,
    mount,
    compile: (renderer: T.WebGLRenderer) => compilePass(renderer, atlas, pass, lens),
    render(renderer: T.WebGLRenderer, camera: T.Camera) {
      const eye = camera.position
      view.setFromProjectionMatrix(
        matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      enabled.value =
        eye.y > 0.12 && areas.some((b) => view.intersectsBox(b) && b.distanceToPoint(eye) < 52)
      if (!enabled.value) return
      lens.position.copy(eye)
      const wall = m.wall
      lights.material.uniforms.cut.value.set(
        wall.normal.x,
        wall.normal.y,
        wall.normal.z,
        wall.constant,
      )
      for (const pose of crew) pose(eye)
      const target = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      renderer.getClearColor(saved)
      try {
        renderer.setRenderTarget(atlas)
        renderer.setClearColor(0, 0)
        renderer.render(pass, lens)
      } finally {
        renderer.setClearColor(saved, alpha)
        renderer.setRenderTarget(target)
      }
    },
  }
}
