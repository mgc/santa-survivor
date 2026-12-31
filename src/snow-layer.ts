import * as T from 'three'
import { driftSample, driftSize } from './game/snowpack.ts'
import type { Elf } from './game/player.ts'
import { snowSpace } from './snow-frame.ts'
import { bootFront } from './packed-snow.ts'

// RGB holds the potential depth in centimetres and the two *negative*
// slopes. Vertex fetches also work on Low, where the landscape has fewer
// triangles but must still support the runners and hide the elf's boots.
export function snowLayer() {
  const n = driftSize
  const data = new Uint8Array(n * n * 4)
  const map = new T.DataTexture(data, n, n)
  map.magFilter = map.minFilter = T.LinearFilter
  const cover = { value: 0 }
  const roll = { value: new T.Vector4(0, 0, 0, 0) }
  return {
    cover,
    map,
    roll,
    beacon: { value: new T.Vector4(0, 0, 0, 0) },
    advance(p: Elf, dt: number, active: boolean) {
      const v = roll.value
      if (!active || p.sled || p.horse || p.on || p.y > 0.3 || !p.hp) {
        v.set(0, 0, 0, 0)
        return
      }
      const k = 1 - Math.exp(-dt * 13)
      const pace = 1 / Math.max(2.4, Math.hypot(p.vx, p.vz))
      v.set(p.x, p.z, T.MathUtils.lerp(v.z, p.vx * pace, k), T.MathUtils.lerp(v.w, p.vz * pace, k))
    },
    bed(x: number, z: number, h: number) {
      // The last channel holds ground level for windblown snow.
      data[4 * (x + n * z) + 3] = T.MathUtils.clamp(Math.round((h + 2) * 8.5), 0, 255)
    },
    finish() {
      const slope = (diff: number) =>
        T.MathUtils.clamp(Math.round(128 + (64 * diff * (n - 1)) / 28800), 0, 255)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = 4 * (i + j * n)
          data[k] = driftSample(i, j)
          data[k + 1] = i && i < n - 1 ? slope(driftSample(i - 1, j) - driftSample(i + 1, j)) : 128
          data[k + 2] = j && j < n - 1 ? slope(driftSample(i, j - 1) - driftSample(i, j + 1)) : 128
        }
      map.needsUpdate = true
    },
  }
}

// Light the actual surface, including the walls and the bottom of a cut.
// The guide supplies a centre, inverse radius and brightness. Its edge
// covers about one pixel at distance, including on the smaller Low target.
export function lightBeacon(
  shader: T.WebGLProgramParametersWithUniforms,
  layer: ReturnType<typeof snowLayer>,
) {
  shader.uniforms.beacon = layer.beacon
  shader.fragmentShader =
    'uniform vec4 beacon;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      if(beacon.z>0.){
        vec2 offset=(snowWorld(place)-beacon.xy)*beacon.z;
        float radius=length(offset);
        float aa=clamp(.57*fwidth(radius),.002,.11);
        if(radius<1.9){
          float d=abs(radius-1.01);
          float edge=1.-smoothstep(.023-aa,.023+aa,d);
          float glow=1.-smoothstep(.0,.76,d);
          outgoingLight+=vec3(.69,.29,.037)*beacon.w*(.093+.47*glow)*
            (1.-smoothstep(1.36,1.9,radius));
          outgoingLight=mix(outgoingLight,vec3(1.91,.55,.026),edge*beacon.w);
        }
      }
      #include <opaque_fragment>`,
    )
}

// Old footprints press the layer that was there at the time of contact.
// Later snowfall can fill the trench. Overlapping shapes are combined by
// maximum pressure, so an idle elf can't tunnel below the ground plane.
export const layerShader = `
  ${snowSpace}
  uniform sampler2D snowPack;
  uniform float cover;
  uniform vec4 roll;
  varying vec3 fresh;
  float ridge(vec4 print){
    return print.g*(1.-print.r)*(1.-smoothstep(.02,.35,print.a));
  }
  float displace(vec2 uv,vec4 print){
    fresh=vec3(0.);
    if(cover<=0.)return 0.;
    vec3 cap=texture2D(snowPack,(uv*${driftSize - 1}.+.5)/${driftSize}.).rgb;
    fresh=vec3(cap.r*2.55,(cap.gb*255.-128.)/64.);
    float rise=fresh.x*max(0.,cover-print.a);
    // Loose snow rolls towards the shoulders of the trench. On stopping,
    // the moving crest settles into the smaller, lasting lateral ridges.
    vec2 d=snowWorld(uv)-roll.xy;
    float extra=0.;
    if(dot(d,d)<1.43 && rise>.1){
      float width=.59+.33*fresh.x*cover;
      float pace=length(roll.zw);
      vec2 dir=roll.zw/max(.001,pace);
      // Match the compressed front of the boot cut. Most of the displaced
      // snow curls around the arms, with a lower lip at the chest.
      float stretch=width/${bootFront}-1.;
      vec2 wall=d+dir*max(0.,dot(d,dir))*stretch;
      float r=length(wall);
      vec2 axis=wall/max(.001,r);
      float along=dot(axis,dir);
      float ahead=pace*max(0.,along+.22)*(1.-.77*smoothstep(.55,1.,along));
      float t=(r/width-.786)*3.26;
      float belt=max(0.,1.-t*t);
      extra=rise*.13*ahead*belt*belt;
      vec2 slope=axis+dir*max(0.,along)*stretch;
      fresh.yz+=slope*(1.695*ahead*belt*t*fresh.x/width);
    }
    return rise*(1.+.082*ridge(print))+extra;
  }
`
