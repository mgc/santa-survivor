import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Model, Models } from './models.ts'
import { warpedNormal } from './cloth.ts'

// Animate the same silhouette in sunlight and in the depth pass. The
// sleeves share the mantle's program. Bind landmarks are in model space.
export const deformation = /* glsl */ `
  attribute vec2 panel;
  uniform mat4 joint[PARTS];
  uniform vec4 folds[PARTS];
  #define garment int(panel.y)
  #define pose folds[int(panel.x)]
  #define binding joint[int(panel.x)]
  mat2 hinge() {
    float bend = -pose.x * smoothstep(-1.91,-1.06,position.y);
    float c=cos(bend),s=sin(bend);
    return mat2(c,s,-s,c);
  }
  vec3 fold(vec3 p) {
    if (garment == 0) {
      vec2 elbow = vec2(-1.51,-.182);
      p.yz = elbow+hinge()*(p.yz-elbow);
    } else if(garment==5){
      // Hold the palm fixed while the digits open and close.
      float fan = smoothstep(.51,1.26,-p.y)*pose.x;
      p.x += p.x*.496*fan;
      p.z += .093*fan;
      p.y -= .042*fan;
    } else if (garment == 1) {
      float strand = smoothstep(.789,2.8,-p.y);
      float ripple=sin(3.8*pose.w+.9*p.y+2.2*p.x);
      p.x += strand*(pose.x+.11*ripple);
      p.y += strand*(pose.y+.074*ripple);
      p.z += strand*(pose.z+.072*sin(4.*pose.w+6.*p.x));
    } else if(garment==3){
      p.z-=pose.x*smoothstep(-1.17,-.071,p.y);
    } else if (garment==2) {
      // The sack follows the shoulder by its strap. Pin the embroidery
      // to the folds of the cape, even when the coat lifts over a knee.
      float hem = 1.-smoothstep(.53,3.84,p.y);
      float train = smoothstep(.62,1.5,p.z)*hem;
      float bag = smoothstep(.43,.983,p.z)*smoothstep(2.96,4.11,p.y)*smoothstep(.38,1.14,p.x);
      float knee = smoothstep(-.45,.36,p.x)*(1.-smoothstep(-.17,.77,p.z))*hem;
      float billow=sin(3.83*pose.w+p.x*3.77+1.37*p.y);
      p.x += pose.x*(.87*train+.29*bag);
      p.y += train*(.063+.081*billow+.183*abs(pose.y))+.67*pose.z*knee-.134*pose.y*bag;
      p.z += train*(pose.y+.122*billow)-.76*pose.z*knee+.104*pose.y*bag;
    }
    return p;
  }
`

export const mantleDepth = 'winter-mantle-depth'

// Stretch the paint along the falling locks. Break the long strokes
// across the cuffs and shearling. Sample in bind space so the fibres
// move with the beard, including while the hood turns into the fire.
function shearling(s: T.WebGLProgramParametersWithUniforms) {
  const panel = 'varying vec2 fleece;\n'
  s.vertexShader =
    panel +
    s.vertexShader.replace(
      '#include <color_vertex>',
      `#include <color_vertex>
    // The longest upper fang ends at -.675. The lower tusks move on
    // a separate jaw, so only the hanging locks receive the long grain.
    fleece.x = garment==1 ? smoothstep(.69,.96,-position.y) : 0.;
    fleece.y = garment==0 || garment==2 ? .64 : 0.;`,
    )
  s.fragmentShader =
    panel +
    s.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
    #include <normal_fragment_maps>
    float wool=1.-smoothstep(.07,.45,finish.b);
    float silver=wool*(fleece.x+fleece.y)*smoothstep(.04,.27,min(diffuseColor.g,diffuseColor.b));
    float side=smoothstep(-.4,.4,brush.x)-.5;
    float sweep=brush.x+.36*brush.z-side*.56*min(brush.y+1.04,0.)*fleece.x;
    vec2 grain=texture2D(paint,vec2(sweep*.832,brush.y*mix(.25,.091,fleece.x))).rg-.5;
    float hair=silver*dot(grain,vec2(.67,1.24));
    diffuseColor.rgb*=1.+.61*hair;
    normal=normalize(normal+hair*.28*cross(normal,viewMatrix[1].xyz));
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
    // Soft backscatter picks out the silver tips and the folds of
    // the coat in moonlight. Keep the mouth and metal hardware dark.
    vec3 frost=mix(vec3(.41,.646,1.),vec3(1.,.81,.572),daylight);
    float edge=1.-abs(dot(normal,geometryViewDir));
    float skyFace=saturate(dot(viewMatrix[1].xyz,normal)*.6+.64);
    float comb=clamp(.85+hair,.12,1.72);
    float soft=occlusion*(wool*.061+silver*.314*comb);
    outgoingLight+=frost*sqrt(diffuseColor.rgb)*soft*(.42*skyFace+edge*edge);
    #include <opaque_fragment>
    `,
      )
}

// Keep the original joints as sockets for the tongue, eyes, traces and
// projectile. Send the nine solid pieces to the GPU in one draw, with
// their transforms and four deformation controls per joint.
export function costume(root: T.Group, m: Models) {
  const pieces: T.BufferGeometry[] = []
  const joints: T.Matrix4[] = []
  const folds: T.Vector4[] = []
  function bind(mesh: Model, part: 'arm' | 'beard' | 'coat' | 'boot' | 'jaw' | 'glove') {
    const role = { arm: 0, beard: 1, coat: 2, boot: 3, jaw: 4, glove: 5 }[part]
    const g = new T.BufferGeometry(),
      source = mesh.geometry
    for (const [key, attribute] of Object.entries(source.attributes))
      g.setAttribute(key, attribute)
    g.setIndex(source.index)
    mesh.updateWorldMatrix(true, false)
    if (mesh.matrixWorld.determinant() < 0 && g.index) {
      // A draw has one winding. Reverse the reflected sleeve's faces
      // once on load, leaving its hand in the original local frame.
      const index = g.index.clone()
      const a = index.array
      for (let i = 0; i < a.length; i += 3) {
        const j = a[i]
        a[i] = a[i + 2]
        a[i + 2] = j
      }
      g.setIndex(index)
    }
    // The shader only needs XY, but a four-byte stride avoids a costly
    // byte-pair fetch on ANGLE in both the colour and depth passes.
    const stitch = new T.BufferAttribute(
      new Uint8Array(4 * source.attributes.position.count),
      4,
    )
    for (let i = 0; i < stitch.count; i++) stitch.setXY(i, pieces.length, role)
    g.setAttribute('panel', stitch)
    pieces.push(g)
    joints.push(mesh.matrixWorld)
    const curve = new T.Vector4()
    folds.push(curve)
    mesh.layers.disable(0)
    return curve
  }
  function modify<M extends T.Material>(base: M, depth = false) {
    const mat = base.clone()
    mat.customProgramCacheKey = () =>
      depth ? mantleDepth : base.customProgramCacheKey() + '-winter-mantle'
    mat.onBeforeCompile = (s, r) => {
      base.onBeforeCompile(s, r)
      s.uniforms.folds = { value: folds }
      s.uniforms.joint = { value: joints }
      s.vertexShader =
        deformation.replaceAll('PARTS', String(joints.length)) +
        warpedNormal('fold') +
        s.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `#include <beginnormal_vertex>
         if (garment==0) objectNormal.yz=hinge()*objectNormal.yz;
         if ((garment==1 && position.y<-.78) || garment==2 || garment==5)
           objectNormal=warpedNormal(position,objectNormal);
         if (garment==3) {
           float u=clamp((position.y+1.17)/1.099,0.,1.);
           objectNormal.y+=pose.x*(6./1.099)*u*(1.-u)*objectNormal.z;
         }
         objectNormal=mat3(binding)*objectNormal;`,
          )
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\ntransformed=fold(transformed);',
          )
          // Evaluate brush grain in the local frame before placing a piece.
          .replace(
            '#include <project_vertex>',
            'transformed=(binding*vec4(transformed,1.)).xyz;\n#include <project_vertex>',
          )
      if (!depth && !m.low) shearling(s)
    }
    return mat
  }
  function sew(material: T.Material) {
    const geometry = mergeGeometries(pieces)
    pieces.length = 0
    const suit = new T.Mesh(geometry, modify(material))
    suit.name = 'YuleSuit'
    suit.customDepthMaterial = modify(new T.MeshDepthMaterial(), true)
    suit.castShadow = suit.receiveShadow = true
    // Joint matrices already include the root transform. Keep the mesh
    // at identity, with a bound that follows both the attack and the coat.
    suit.matrixWorldAutoUpdate = false
    root.add(suit)
    const bounds = new T.Sphere(new T.Vector3(), 7)
    geometry.boundingSphere = bounds
    return {
      root,
      geometry,
      joints,
      folds,
      fit() {
        bounds.center.copy(root.position)
        bounds.center.y += 4
      },
    }
  }
  return { bind, sew }
}
export type Suit = ReturnType<ReturnType<typeof costume>['sew']>

// The arm transform describes the forearm. Undo the bend on the upper
// sleeve in the vertex shader and keep its root pinned to the shoulder.
// Thus the same transform also places anything in the palm.
const offset = new T.Vector3()
export function bendArm(arm: T.Object3D, bend: number) {
  const y = -1.51,
    z = -0.182,
    c = Math.cos(bend) - 1,
    s = Math.sin(bend)
  offset.set(0, y * c + z * s, z * c - y * s).applyQuaternion(arm.quaternion)
  arm.position.set(arm.scale.x * 1.347, 5.023, -0.275).add(offset)
}
