import * as T from 'three'
import type { Models, Model } from './models.ts'

// A tall enemy or a low eave can pass between the camera and the local elf
// in a close fight. Mark the visible parts of the elf in stencil first.
// A single, subdued frost silhouette remains on genuinely occluded pixels.
// It never reveals hostiles or other players on the far side of cover.
export function visibility(m: Models, root: T.Group) {
  const marked = (original: T.Material) => {
    const mat = original.clone()
    mat.onBeforeCompile = original.onBeforeCompile
    mat.stencilWrite = true
    mat.stencilRef = 1
    mat.stencilZPass = T.ReplaceStencilOp
    return mat
  }
  const solid = marked(m.painted)
  const wool = marked(m.wool)
  const frost = new T.ShaderMaterial({
    vertexShader: `
      varying float edge;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        edge=1.-abs(dot(normalize(normalMatrix*normal), normalize(p.xyz)));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying float edge;
      void main(){
        float rim=smoothstep(.23,.93,edge);
        gl_FragColor=vec4(mix(vec3(.059,.379,.51),vec3(.793,1.,.888),rim),.61+.35*rim);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    depthFunc: T.GreaterDepth,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.NotEqualStencilFunc,
    stencilZPass: T.ReplaceStencilOp,
  })
  const groups: T.Group[] = [],
    parts: Model[] = []
  root.traverse((o) => {
    if (o instanceof T.Group) groups.push(o)
    if (o instanceof T.Mesh && (o.material === m.painted || o.material === m.wool)) parts.push(o)
  })
  const copies = parts.map((o) => {
    const outline = new T.Mesh(o.geometry, frost)
    outline.visible = false
    o.add(outline)
    return outline
  })
  let showing = false
  return (active: boolean) => {
    if (active === showing) return
    showing = active
    for (const group of groups) group.renderOrder = active ? 4 : 0
    for (const part of parts) {
      const cloth = part.material === wool || part.material === m.wool
      part.material = cloth ? (active ? wool : m.wool) : active ? solid : m.painted
    }
    for (const mesh of copies) mesh.visible = active
  }
}
