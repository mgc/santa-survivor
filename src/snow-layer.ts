import * as T from 'three'
import { driftSample, driftSize } from './game/snowpack.ts'

// RGB holds the potential depth in centimetres and the two *negative*
// slopes. Vertex fetches also work on Low, where the landscape has fewer
// triangles but must still support the runners and hide the elf's boots.
export function snowLayer() {
  const n = driftSize
  const data = new Uint8Array(n * n * 4)
  const map = new T.DataTexture(data, n, n)
  map.magFilter = map.minFilter = T.LinearFilter
  const cover = { value: 0 }
  return {
    cover,
    map,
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

// Old footprints press the layer that was there at the time of contact.
// Later snowfall can fill the trench. Overlapping shapes are combined by
// maximum pressure, so an idle elf can't tunnel below the ground plane.
export const layerShader = `
  uniform sampler2D snowPack;
  uniform float cover;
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
    return rise*(1.+.127*ridge(print));
  }
`
