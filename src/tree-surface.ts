import type { Models } from './models.ts'

// Blue is pigment, red and green are signed slopes. Blend the two
// vertical projections at the quarters of a trunk. Rest coordinates
// keep the relief in place as the tree bends or tips over.
export const treeSurface = /* glsl */ `
  uniform sampler2D treeBark;
  uniform float freshPowder;

  bool barkPaint(vec3 color) {
    return color.r>1.22*color.g && color.r<5.3*color.g &&
           color.r-color.b>.022 && color.r<.43;
  }
  vec3 barkPlates(vec3 p,float seed,float detail,inout vec3 color) {
    vec3 q=p*vec3(.77,.506,.77);
    vec2 offset=vec2(seed,.617*seed);
    vec3 east=texture2D(treeBark,q.xy+offset).rgb;
    vec3 north=texture2D(treeBark,q.zy+offset+.431).rgb;
    float around=smoothstep(.22,.78,abs(p.x)/(.01+abs(p.x)+abs(p.z)));
    vec3 plate=mix(east,north,around)-vec3(.5,.5,.48);
    vec3 ridges=vec3((east.r-.5)*(1.-around),plate.g,(north.r-.5)*around);
    float tint=1.+1.92*plate.b;
    if(detail>0.) {
      // Finer, oblique cracks break up the repeating scales. A dusting
      // of pale green lichen grows on a few of the raised edges.
      vec3 chip=texture2D(treeBark,vec2(q.x-.61*q.z,q.y+.11*q.z)*2.63-offset).rgb-.5;
      tint+=detail*(.71*chip.b+.14*plate.g);
      float moss=smoothstep(.245,.413,plate.b+.81*chip.b);
      color+=detail*moss*vec3(.067,.103,.065);
      ridges+=.39*vec3(chip.xy,-.61*chip.x);
    }
    color*=clamp(tint,.19,1.97);
    return ridges*(detail*2.3);
  }

  // Project the local height differential onto the visible surface.
  // This follows the original orientation even on scaled root flares
  // and falling logs, without storing tangents on every tree vertex.
  vec3 treeNormal(vec3 n,vec3 p,vec3 view,vec3 gradient) {
    vec3 dx=dFdx(view),dy=dFdy(view);
    vec3 a=cross(dy,n),b=cross(n,dx);
    float det=dot(dx,a);
    vec3 tilt=a*dot(dFdx(p),gradient)+b*dot(dFdy(p),gradient);
    vec3 delta=tilt*(sign(det)/max(1.e-10,abs(det)));
    return normalize(n+delta*inversesqrt(1.+dot(delta,delta)));
  }

  // Blowing powder catches in the windward lips and on the shoulders
  // of exposed roots. This shares the storm and settling clock with
  // the ground. Bare patches of bark remain visible between ridges.
  vec3 dustBark(vec3 pigment,vec3 n,float detail) {
    vec3 sky=mat3(viewMatrix)*vec3(-.49,.84,-.079);
    float snow=smoothstep(.44,.95,dot(n,sky));
    return mix(pigment,vec3(.48,.59,.78),.71*freshPowder*detail*snow);
  }
`

// Keep the same material on the bark either side of an axe notch.
// The rings, splinters and bright sapwood keep their original paint.
export function cutWood(m: Pick<Models, 'painted' | 'bark' | 'powder'>) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => 'cut-wood'
  mat.onBeforeCompile = (s, renderer) => {
    m.painted.onBeforeCompile(s, renderer)
    s.uniforms.treeBark = { value: m.bark }
    s.uniforms.freshPowder = m.powder
    s.fragmentShader =
      treeSurface +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        #include <normal_fragment_maps>
        float detail=1.-smoothstep(10.,20.,length(vViewPosition));
        if (detail>0. && barkPaint(vColor.rgb)) {
          vec3 pigment=diffuseColor.rgb;
          vec3 slope=barkPlates(brush,0.,detail,pigment);
          diffuseColor.rgb=mix(diffuseColor.rgb,pigment,detail);
          normal=treeNormal(normal,brush,-vViewPosition,slope);
          diffuseColor.rgb=dustBark(diffuseColor.rgb,normal,detail);
        }`,
      )
  }
  return mat
}
