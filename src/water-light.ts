import * as T from 'three'

// The water and the carved granite use the same local coordinates.
// art/water.py puts three stone faces along the first row of the atlas.
const stoneUV = /* glsl */ `
  uniform sampler2D banks;
  vec2 stoneUV(vec2 p,float index){
    return vec2((index+.5+p.x/2.4)*.25,(p.y+.36)/6.72);
  }
`

export function carvedStone(base: T.Material, map: T.Texture, tint: T.Color, index: number) {
  const material = base.clone()
  material.customProgramCacheKey = () => base.customProgramCacheKey() + '-inscription'
  material.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer)
    s.uniforms.banks = { value: map }
    s.uniforms.inlay = { value: tint }
    s.uniforms.symbolIndex = { value: index }
    s.fragmentShader =
      stoneUV +
      'uniform vec3 inlay;uniform float symbolIndex;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float faceLight=smoothstep(.37,.56,brush.z+.077*brush.y);
        float halo=texture2D(banks,stoneUV(brush.xy,symbolIndex)).g;
        outgoingLight+=inlay*faceLight*(.391+.64*(1.-daylight))*halo;
        #include <opaque_fragment>
        `,
      )
  }
  return material
}

export const waterLight = stoneUV + /* glsl */ `
  uniform mat4 rune[3];
  uniform vec3 inlay;

  // Intersect the reflected view ray with the tilted face of each
  // monolith. The map holds the brightness of the stone, light from
  // the inlay and silhouette coverage. Limit the mip to protect the
  // slender tips even where a pair of ripples cross.
  vec3 carving(vec3 water,vec3 reflected,vec3 surface){
    vec3 tint=mix(vec3(.31,.34,.49),vec3(.075,.15,.28),night);
    for(int j=0;j<3;j++){
      vec3 p=(rune[j]*vec4(water,1.)).xyz;
      vec3 d=mat3(rune[j])*reflected;
      float slope=d.z+.077*d.y;
      if(slope>-.043)continue;
      float t=(.74-p.z-.077*p.y)/slope;
      vec2 q=p.xy+d.xy*t;
      if(t<0.||abs(q.x)>1.16||q.y<-.26||q.y>2.92)continue;
      vec3 hit=textureLod(banks,stoneUV(q,float(j)),min(1.35,t*.14)).rgb;
      vec3 slate=tint*(.028+hit.r*hit.r)+inlay*(.65+.27*night)*hit.g;
      surface=mix(surface,slate,hit.b*.72);
    }
    return surface;
  }

  // The bridge is a separate projection for each bank. Its base stands
  // .939 m above the creek. Leave the opening underneath transparent.
  vec3 arch(vec2 p,vec3 reflected,vec3 surface){
    float side=sign(p.y);
    if(abs(p.y)<2.51||reflected.z*side>=-.02)return surface;
    float t=(side*2.51-p.y)/reflected.z;
    vec2 q=vec2(p.x,-.939)+reflected.xy*t;
    if(abs(q.x)>5.94||q.y>=2.32||q.y<=-.97)return surface;
    vec2 st=vec2(.5+q.x/12.,.5+(q.y+1.)/13.44+.25*step(side,0.));
    vec3 hit=textureLod(banks,st,min(1.34,t*.13)).rgb;
    vec3 stone=(.023+hit.r*hit.r)*mix(vec3(.51,.55,.721),vec3(.081,.143,.246),night);
    return mix(surface,stone,hit.b*.82);
  }

  // The last tile contains shingle. Refract the view through the moving
  // surface onto a sloped bed. In deep water diffuse blue obscures it.
  vec3 bottomLight(vec2 p,vec3 ray,vec3 n,float shore,vec3 bed){
    vec3 below=refract(-ray,n,.75);
    vec2 floorHit=p+below.xz*mix(1.72,.26,shore)/max(.35,-below.y);
    vec2 st=vec2(.875,.25)+clamp(floorHit/vec2(57.6,43.2),vec2(-.12,-.24),vec2(.12,.24));
    vec3 gravel=texture2D(banks,st).rgb;
    float stones=.26+gravel.r+.44*gravel.g+.12*gravel.b;
    return bed*mix(1.,stones,.11+.81*shore);
  }
`
