import * as T from 'three'
import { turbulence } from './noise.ts'

// Each lobe has a rolling, wind-stretched skin. The hot core cools through
// amber, red and ash before wind disperses the last wisps. All share one draw.
const plume = `
uniform sampler2D clouds;
uniform float clock;
varying vec2 q;
varying vec4 v;
varying float altitude;
void main(){
  float seed=v.x, temp=v.y, fade=v.z;
  vec2 uv=q*vec2(.386,.282)+vec2(seed,2.*seed-clock*.287);
  vec2 drift=texture2D(clouds,uv*.82+clock*.075).rr-.5;
  float body=texture2D(clouds,uv+drift*.264).r-.5;
  float fold=texture2D(clouds,uv*2.73+vec2(-clock*.28,clock*.39)).r-.5;
  float n=body+fold*.35;
  float r=length(q);
  float edge=r+.73*n;
  float softness=.091+.158*clamp(.82-temp,0.,1.);
  float alpha=(1.-smoothstep(.765-softness,.86,edge))*(1.-smoothstep(.79,1.,r));
  alpha*=smoothstep(.032,.39,altitude+.166*n);
  if(alpha<.014)discard;
  float light=clamp(.426+q.y*.373+.2*q.x+1.72*n,0.,1.);
  vec3 ash=mix(vec3(.017,.012,.018),vec3(.268,.236,.235),light*light);
  // Peripheral snow is kicked out horizontally ahead of the rising smoke.
  vec3 snow=mix(vec3(.53,.59,.781),vec3(1.,.906,.736),light);
  float hot=temp-.498*r-.129*q.y-.17*q.x-.94*n;
  vec3 fire=mix(ash,vec3(.49,.026,.005),smoothstep(.01,.33,hot));
  fire=mix(fire,vec3(1.,.153,.003),smoothstep(.256,.546,hot));
  fire=mix(fire,vec3(1.,.679,.059),smoothstep(.495,.813,hot));
  fire=mix(fire,vec3(1.,.979,.71),smoothstep(.773,1.06,hot));
  gl_FragColor=vec4(mix(fire,snow,v.w),alpha*fade);
  #include <colorspace_fragment>
}`

export function plumeLayer(
  parent: T.Group,
  clock: { value: number },
  capacity: number,
  space: 'local' | 'world' = 'local',
) {
  const material = new T.ShaderMaterial({
    // Local discharges put their parent on the ground. A shared batch
    // spanning the valley can be below world zero, even in midair.
    uniforms: { clock, clouds: { value: turbulence }, groundFade: { value: space === 'local' } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform bool groundFade;
      attribute vec4 origin;
      attribute vec4 tint;
      varying vec2 q;
      varying vec4 v;
      varying float altitude;
      void main() {
        vec4 eye=modelViewMatrix*vec4(origin.xyz,1.);
        q=position.xy;
        v=tint;
        v.z*=smoothstep(.74,3.3,-eye.z);
        vec2 offset=q*origin.w*vec2(1.,mix(1.069,.54,v.w));
        altitude=groundFade ? origin.y+dot(offset,viewMatrix[1].xy) : 1.;
        eye.xy+=offset;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: plume,
  })
  return billboards(parent, capacity, material)
}

export function billboards(parent: T.Object3D, capacity: number, material: T.ShaderMaterial) {
  const quad = new T.PlaneGeometry(2, 2)
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute('position', quad.attributes.position)
  const origins = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const colors = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  geo.setAttribute('origin', origins)
  geo.setAttribute('tint', colors)
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  parent.add(mesh)
  return {
    mesh,
    origins,
    colors,
    show(n: number) {
      geo.instanceCount = n
      mesh.visible = n > 0
      origins.needsUpdate = colors.needsUpdate = true
    },
  }
}
