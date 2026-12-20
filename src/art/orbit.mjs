import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry,
  RepeatWrapping, ShaderMaterial
} from 'three'

// A small tileable atlas amortises the cost of terrain, impact scars and wispy dust.
// R/G are two independent relief fields, B is illuminated ejecta, A is fine grain.
function makeAtlas() {
  const size = 512, mask = size - 1
  let seed = 0x504844
  const random = () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
  const count = size * size
  const bytes = new Uint8ClampedArray(4 * count)
  // Keep a single scanline of relief. Preserve the summation order and the
  // seeded lattice sequence so the resulting atlas stays byte-identical.
  const relief = new Float32Array(2 * size)
  const fade = x => x * x * (3 - 2 * x)
  const layers = []
  for (let grid = 8, gain = 0.55; grid <= 256; grid *= 2, gain *= 0.58) {
    const field = new Float32Array(grid * grid * 2)
    for (let i = 0; i < field.length; i++) field[i] = random() - 0.5
    const spacing = size / grid
    const blend = new Float64Array(spacing)
    for (let x = 0; x < spacing; x++) blend[x] = fade(x / spacing)
    layers.push({field, spacing, grid, gain, blend})
  }
  for (let y = 0; y < size; y++) {
    relief.fill(0)
    for (const {field, spacing, grid, gain, blend} of layers) {
      const row = Math.floor(y / spacing)
      const bottom = grid * row, top = grid * ((row + 1) % grid)
      const v = blend[y % spacing]
      let k = 0
      for (let x = 0; x < size; x++) {
        const a = Math.floor(x / spacing), b = (a + 1) % grid
        const u = blend[x % spacing]
        for (let j = 0; j < 2; j++) {
          const lo = (1 - u) * field[(bottom + a) * 2 + j] + u * field[(bottom + b) * 2 + j]
          const hi = (1 - u) * field[(top + a) * 2 + j] + u * field[(top + b) * 2 + j]
          relief[k++] += ((1 - v) * lo + v * hi) * gain
        }
      }
    }
    for (let x = 0, i = 4 * y * size; x < size; x++, i += 4) {
      bytes[i] = 128 + relief[x * 2] * 275
      bytes[i + 1] = 128 + relief[x * 2 + 1] * 275
      bytes[i + 2] = 128
      bytes[i + 3] = random() * 255
    }
  }
  for (let i = 0; i < 460; i++) {
    const cx = Math.floor(random() * size), cy = Math.floor(random() * size)
    const radius = 1.6 + 18 * random() ** 8, reach = Math.ceil(1.34 * radius)
    const gain = 0.35 + random() * 0.65
    for (let j = -reach; j <= reach; j++) {
      for (let k = -reach; k <= reach; k++) {
        const idx = 4 * (((cy + j) & mask) * size + ((cx + k) & mask))
        const d = Math.sqrt(k * k + j * j) / radius + (bytes[idx] - 128) / 1650
        if (d > 1.34) continue
        const slope = (j * 0.85 + k * 0.45) / radius
        const wall = Math.exp(-28 * (d - 0.74) ** 2)
        const rim = Math.exp(-88 * (d - 1.02) ** 2)
        bytes[idx + 2] += gain * (rim * (27 + 95 * slope) - wall * (10 + 124 * slope) - (d < 0.8 ? 10 : 0))
      }
    }
  }
  const texture = new DataTexture(new Uint8Array(bytes.buffer), size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const vertexShader = /* glsl */ `
varying vec2 vScreen;
void main() {
  vScreen = uv;
  gl_Position = vec4(position.xy, 0.999, 1.);
}`

const fragmentShader = /* glsl */ `
uniform sampler2D atlas;
uniform float clockS;
varying vec2 vScreen;

vec3 hashCell(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * vec3(.1273,.1031,.1197));
  p += dot(p, p.zyx + 27.31);
  return fract((p.xxy + p.yzz) * p.zyx);
}

vec3 stars(vec2 p, float scale, float pixel, float threshold) {
  vec2 grid = p * scale;
  vec3 pick = hashCell(floor(grid));
  vec2 offset = (fract(grid) - (.16 + .68 * pick.xy)) / scale;
  float light = smoothstep(threshold, 1., pick.z);
  float radius = max(pixel * .64, .00029 + light * .00067);
  vec2 ray = offset / radius;
  float squareD = dot(ray, ray);
  float sparkle = exp2(-squareD * 1.6) + .063 * exp2(-squareD * .13);
  return mix(vec3(.43,.65,.98), vec3(1.,.87,.71), pick.x) * sparkle * light;
}

vec3 night(vec2 p, float pixel) {
  vec2 drift = vec2(clockS * .00058, clockS * -.00032);
  vec2 dust = vec2(p.x + .25 * p.y, p.y - p.x * .5);
  vec2 stain = texture2D(atlas, dust * vec2(.28, .62) + drift).rg;
  float gas = texture2D(atlas, dust * vec2(.56, 1.1) + .12 * stain).r;
  float band = exp(-12. * abs(dust.y - .18 + (stain.g - .5) * .24));
  vec3 sky = vec3(.009,.018,.042) + vec3(.018,.039,.082) * stain.r;
  sky += mix(vec3(.047,.083,.17), vec3(.15,.07,.082), stain.g)
          * (band + .16) * smoothstep(.21,.91,gas + .3 * stain.r);
  sky += .53 * stars(p + drift, 105., pixel, .83);
  sky += .71 * stars(p + drift * 1.7 + .675, 49., pixel, .91);
  sky += .99 * stars(p + drift * 2.2, 23., pixel, .945);
  return sky;
}

vec3 crust(vec2 tangent, vec2 radial, float z, vec2 sunOffset) {
  // Tangential and foreshortened distances along the sphere at the horizon.
  vec2 uv = vec2(dot(tangent, radial), asin(z)) * vec2(1.05,.9);
  uv.x += .0021 * clockS;
  uv += vec2(.35, .26);
  vec2 plains = texture2D(atlas, uv * .48).rg;
  vec2 warped = uv + .091 * plains + .014 * texture2D(atlas, uv * 2.4).rg;
  vec4 ridges = texture2D(atlas, warped * 1.36);
  vec4 rocks = texture2D(atlas, warped * 5.31 - .013 * ridges.gr);
  vec4 fine = texture2D(atlas, uv * 15.);
  vec4 impacts = texture2D(atlas, uv * 1.73);
  float cliff = ridges.g + .22 * rocks.r + .055 * fine.r;
  float valley = .63 * plains.g + .30 * ridges.r + .13 * rocks.g;
  float canyon = abs(cliff - .58);
  float scar = (1. - smoothstep(.005, .036, canyon)) * smoothstep(.5, .78, plains.r);
  float ridge = (1. - smoothstep(.0,.025,abs(cliff - .628))) * plains.r;
  float deposits = smoothstep(.3,.83,valley + .18 * cliff - .12);
  vec3 rock = mix(vec3(.34,.12,.105), vec3(.97,.46,.23), deposits);
  rock += vec3(.18,.16,.107) * smoothstep(.51,.84, plains.r * .56 + rocks.r * .44);
  rock *= 1. + .51 * (ridges.r - .5) + .32 * (rocks.r - .5) + .22 * (fine.g - .5);
  rock *= 1. + .64 * (impacts.b - .502) + .38 * (rocks.b - .502) + .25 * ridge - .43 * scar;
  vec2 wind = uv * vec2(.65, 3.8) + vec2(-.0042 * clockS, 0.) + .19 * ridges.rg;
  float veil = texture2D(atlas,wind).g * .62 + texture2D(atlas,wind * 3.7).r * .38;
  rock = mix(rock, vec3(1.,.77,.58), .4 * smoothstep(.57,.8, veil));
  float angle = dot(tangent, radial);
  float day = 1. - smoothstep(-.22, .67, .77 * z - angle * .56);
  vec3 colour = mix(vec3(.044,.029,.058) + .105 * rock, rock * 1.17, day);
  colour += vec3(.47,.20,.086) * exp(-2.2 * length(sunOffset)) * (.32 + .68 * day);
  return mix(colour, vec3(.99,.59,.40), .52 * exp(-6.4 * z));
}

void main() {
  vec2 px = fwidth(vScreen);
  float ratio = px.y / px.x;
  vec2 screen = vec2(ratio, 1.);
  vec2 p = vScreen * screen;
  float wide = smoothstep(.58, 1.72, ratio);
  // Place the dawn above the ship. The arc is circular at every viewport size.
  vec2 dawn = vec2(.808, mix(.60,.717,wide)) * screen;
  dawn += vec2(.008 * cos(.048*clockS), .009 * sin(.055*clockS));
  vec2 normal = normalize(vec2(-.83 / ratio, 1.));
  vec2 tangent = vec2(normal.y, -normal.x);
  float radius = 1.21 * ratio;
  vec2 fromSun = p - dawn;
  vec2 radial = fromSun / radius + normal;
  float height = (length(radial) - 1.) * radius;
  float z = sqrt(max(0.,1.-dot(radial,radial)));
  float r = length(fromSun);
  float outer = max(0.,height);
  float nearSun = exp(-2.85 * r);
  vec3 color;
  if (height >= 0.) {
    color = night(p, px.y);
    color += vec3(.042,.078,.19) * exp(-10. * outer);
    color += vec3(.13,.285,.52) * exp(-53. * outer);
    color += vec3(.39,.36,.30) * exp(-180. * outer);
    color += vec3(.40,.164,.045) * nearSun * exp(-7.*outer);
  } else {
    color = crust(tangent, radial, z, fromSun);
    color += vec3(.15,.19,.27) * exp(68. * height);
  }
  color += vec3(.86,.69,.42) * exp(-abs(height) * 480.) * (.52 + .48*nearSun);
  color += vec3(.80,.35,.146) * exp(-8.3 * r);
  color += vec3(1.,.76,.47) * exp(-37. * r);
  color += vec3(.54,.38,.25) * exp(-abs(fromSun.y)*370. - abs(fromSun.x)*6.);
  color += vec3(1.,.95,.81) * (1. - smoothstep(.013,.014+px.y,r)) * smoothstep(-.006,.002,height);
  float grain = texture2D(atlas,gl_FragCoord.xy / 512.).a - .5;
  color += .014 * grain;
  color *= mix(.58, 1., smoothstep(.0,.62,vScreen.x));
  color *= 1. - .26 * smoothstep(.35,.76,length(vScreen - .5));
  // Artistic palette is authored in display space. Convert for Three's output transform.
  gl_FragColor = sRGBTransferEOTF(vec4(clamp(color,0.,1.), 1.));
  #include <colorspace_fragment>
}`

export function createOrbit(scene) {
  const atlas = makeAtlas()
  const uniforms = { atlas: { value: atlas }, clockS: { value: 0 } }
  const material = new ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false
  })
  const sky = new Mesh(new PlaneGeometry(2, 2), material)
  sky.name = 'Mars · sunrise'
  sky.frustumCulled = false
  sky.renderOrder = -100
  scene.add(sky)
  return {
    update(timeSeconds) { uniforms.clockS.value = timeSeconds },
    dispose() {
      scene.remove(sky)
      sky.geometry.dispose()
      material.dispose()
      atlas.dispose()
    }
  }
}
