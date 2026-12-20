// The low morning sun lights a narrow dust band. The sky deepens in blue
// as the planet is terraformed; a creamy ringed gas giant with ring/planet shadows; a sunlit asteroid belt;
// Milky Way, stars, aurora; sun/hemisphere lights, fog and a PMREM environment map for reflections.
import { G } from '../core/state.js';
import { SurfaceProbe } from './surface-probe.js';
import { InstanceVisibility, mainSurfaceView } from './instance-visibility.js';
import { geologyAt } from './regions.js';
import { badlands } from './badlands.js';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { data as orbitTextures } from '../orbit/binary.js';
import { clamp, lerp } from '../core/constants.js';

const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*n3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
`;

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }
`;

const rainZenith = new THREE.Color(.095, .134, .202);
const rainHorizon = new THREE.Color(.276, .302, .358);
const rainFill = new THREE.Color(.54, .65, .83);
// The visible cloud layer and the reflection capture see the same banks.
const rainClouds = /* glsl */`
uniform float uRain;
vec4 rainSky(vec3 d){
  if (d.y <= -.105) return vec4(0.);
  // Project along the ground wind. Flatten the distant field before the
  // horizon so small folds don't shimmer when the camera turns.
  mat2 wind = mat2(.976, -.218, .218, .976);
  vec2 uv = wind * d.xz / (.22 + max(d.y, 0.));
  uv.x -= .014 * uTime;
  vec3 p = vec3(uv * vec2(1.48, 2.07), 7.13 + .006 * uTime);
  float roll = n3(p * .53 + 3.21);
  p.xy += vec2(.36, 1.13) * roll;
  float bank = fbm3(p);
  float depth = smoothstep(.25, .69, .82 * bank + .18 * roll - .09 * (1. - uRain));

  // Comparing the bank with the next column toward the sun lets light
  // through the thin windward edges, leaving a blue-grey underside.
  float nextBank = n3(p + vec3(.36 * (wind * uSunDir.xz), .21));
  float rim = smoothstep(.03, .35, depth) * (1. - smoothstep(.35, .8, depth));
  rim *= smoothstep(-.24, .22, bank - nextBank);
  float sun = max(dot(d, uSunDir), 0.);
  float glow = smoothstep(.28, .99, sun);
  vec3 silver = mix(vec3(1., .54, .32), vec3(1., .86, .71), smoothstep(.04, .65, uSunDir.y));
  vec3 day = mix(vec3(.22, .25, .30), vec3(.046, .060, .085), depth);
  day += silver * (rim * (.086 + .34 * glow) + smoothstep(.88, 1., sun) * (.23 - .17 * depth));
  vec3 night = mix(vec3(.054, .076, .121), vec3(.011, .018, .038), depth);
  night += vec3(.008, .017, .028) * rim;
  vec3 haze = mix(vec3(.028, .036, .074), uHor, uDay);
  vec3 col = mix(haze, mix(night, day, uDay), .22 + .78 * smoothstep(0., .29, d.y));
  // Thick banks close first. Let the outer ridges show through low mist.
  float cover = uRain * (1. + (1. - uRain) * (depth - .5));
  return vec4(col, cover * smoothstep(-.105, .155, d.y));
}
`;

// shared by the visible dome and the environment-map capture (ENV skips stars and fine detail)
const skyFrag = /* glsl */`
uniform vec3 uSunDir; uniform float uTime, uTerra, uStorm, uDay, uAurora, uFlare, uEntry, uDrop;
uniform vec3 uZen, uHor, uGround, uLocalAir;
uniform float uDisc;
uniform sampler2D uGalactic;
varying vec3 vDir;
${NOISE}
#ifdef ENV
${rainClouds}
#endif
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  float sunAmt = max(dot(d, uSunDir), 0.0);
#ifdef ENV
  float hz = clamp(1.0 - max(h, 0.0), 0.0, 1.0);
#else
  // At altitude the skyline dips below eye level. Keep the air warm
  // there, instead of mirroring the blue zenith under the horizon.
  float hz = 1. - clamp(max(h, -h * .19), 0., 1.);
#endif
  // thin air: the haze hugs the horizon, the zenith stays close to space
  float t = pow(max(hz,0.0), mix(16., 3.2, uTerra));
  vec3 day = mix(uZen, uHor, t);
  // The ground wind and these high streaks both move along +X and slightly toward +Z.
  // Planar projection keeps their direction continuous when turning around.
  float surfaceAir = (1. - uEntry) * (1. - uTerra);
  float afternoon = smoothstep(.15, .86, uSunDir.y);
  // Forward scattering concentrates the pale warm band toward the sun.
  float horizonDust = exp(-abs(h) * 52.) * surfaceAir * (.68 + 1.2 * sunAmt);
  day += mix(vec3(.088,.028,.014), vec3(.045,.025,.022), afternoon) * horizonDust;
  if (h > .018 && h < .68 && surfaceAir > .01) {
    vec2 wind = d.xz / (h + .154);
    vec2 uv = vec2(dot(wind, vec2(.976,.218)), dot(wind, vec2(-.218,.976)));
    uv.x -= uTime * .008;
    vec3 field = vec3(uv.x * 2.15, uv.y * 4.04, 3.71);
    float flow = n3(field * .46 + 3.4);
    // Uneven shear offsets the thin cirrus across the wind.
    field.y += 1.68 * flow + .44 * sin(uv.x * 2.35 + flow * 5.);
    field.x += .56 * flow;
    field.y += .66 * (n3(field * 1.02) - .5);
    float body = fbm3(field);
    float wisps = n3(vec3(field.x * 5.2, field.y * 7. + 5. * body, 5.3));
    float mask = smoothstep(.502,.753,body + .36 * (wisps - .5));
    mask *= smoothstep(.33,.65,flow + .15 * body);
    mask *= smoothstep(.024,.104,h) * (1. - .78 * smoothstep(.13,.265,h)) * (1. - smoothstep(.34,.68,h));
    vec3 edge = mix(vec3(1.26,.449,.324), vec3(.77,.80,.88), afternoon);
    vec3 shade = mix(vec3(.31,.20,.31), vec3(.29,.40,.56), afternoon);
    vec3 cloud = mix(shade, edge, smoothstep(.32,.76,flow + .32 * wisps));
    day = mix(day, cloud, mask * surfaceAir * (.47 + .19 * sunAmt));
  }
  // Mars: cold blue glow around the sun; terraformed: warm white glow
  vec3 halo = mix(vec3(0.35,0.58,1.0), vec3(1.0,0.86,0.66), uTerra);
  day += halo * (pow(sunAmt, 8.0) * 0.35 + pow(sunAmt, 64.0) * 0.6) * (0.4 + 0.6 * t);
  float low = 1. - smoothstep(-.05, .5, uSunDir.y);
  vec3 sunsetTint = mix(vec3(0.55, 0.7, 1.1), vec3(1.25, 0.62, 0.42), uTerra);
  day = mix(day, day * sunsetTint, low * 0.6 * smoothstep(-0.3, 0.6, dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz + 1e-4))));
#ifdef ENV
  vec3 ground = uGround * (0.25 + 0.75 * uDay);
  day = mix(day, ground, smoothstep(0.0, -0.08, h));
#endif
  vec3 night = vec3(0.004, 0.005, 0.012) + vec3(0.02, 0.016, 0.03) * t;
#ifdef ENV
  night = mix(night, uGround * 0.06, smoothstep(0.0, -0.08, h));
#endif
  // The colony's violet glow illuminates strands in the mineral dust
  // at night. A colder and much lower veil collects in the ice basin.
  if (h>.0 && uDay<.96) {
    float dusk=1.-smoothstep(.14,.96,uDay);
    night += dusk * t * (uLocalAir.x*vec3(.023,.004,.0)+uLocalAir.y*vec3(.0,.012,.025));
    if (uLocalAir.z>.001) {
      vec2 dir=d.xz/max(.01,length(d.xz));
      float phase=dot(dir,vec2(4.7,2.1))+.07*uTime;
      float height=.179+.068*sin(phase+.54*sin(2.5*phase))+.052*sin(dot(dir,vec2(3.,-9.)));
      // A second, lower arc peels away at a fold in the upper sheet.
      float fold=sin(phase*3.9+.79*sin(phase*6.3)+.17*uTime);
      height+=.028*fold+.014*sin(18.*phase+.6*fold);
      float dh=h-height;
      float pleat=dh+.05+.065*fold;
      float lower=smoothstep(-.018,.006,pleat)*(1.-smoothstep(.01,.077,pleat));
      float ribbon=smoothstep(-.036,.008,dh)*(1.-smoothstep(.01,.23,dh));
      float stria=n3(vec3(dir*109.+dh*vec2(11.,-8.),uTime*.13));
      float sheet=n3(vec3(dir*14.+dh*2.,uTime*.07));
      vec3 glow=mix(vec3(.018,.25,.24),vec3(.18,.038,.32),smoothstep(-.028,.068,dh));
      float strands=smoothstep(.26,.76,.62*stria+.38*sheet);
      vec3 folds=glow*ribbon*(.22+.48*strands)*sheet;
      folds+=vec3(.021,.071,.123)*lower*strands*smoothstep(-.4,.72,fold);
      night+=dusk*uLocalAir.z*smoothstep(.0,.056,h)*(.016*vec3(1.,.38,2.)*t+folds);
    }
  }
  vec3 col = mix(night, day, uDay);
#ifdef ENV
  float above = smoothstep(-0.03, 0.06, h);
#else
  float above = 1.0;
#endif
  float starVis = clamp(1.0 - uDay * mix(.55 + .38 * surfaceAir, .97, uTerra), 0.0, 1.0) * above * (1.0 - t * 0.85);
#ifndef ENV
  vec2 equatorial=vec2(atan(d.z,d.x)*0.159155+.5, asin(clamp(d.y,-1.,1.))*.31831+.5);
  col += texture2D(uGalactic,equatorial).rgb * vec3(.68,.77,.98) * starVis;
  // Milky Way: a glowing band with dark dust lanes
  vec3 bandN = normalize(vec3(0.42, 0.5, 0.76));
  float bd = dot(d, bandN);
  float band = exp(-bd * bd * 22.0);
  float mw = fbm3(d * 5.5 + 2.0);
  float lanes = smoothstep(0.42, 0.62, fbm3(d * 9.0 + 7.0)) * exp(-bd * bd * 60.0);
  vec3 mwCol = mix(vec3(0.55, 0.5, 0.62), vec3(0.95, 0.82, 0.7), mw);
  col += mwCol * band * (0.08 + 0.22 * mw) * (1.0 - lanes * 0.85) * starVis;
  col += vec3(0.32, 0.12, 0.42) * pow(fbm3(d * 3.0 + 11.0), 3.0) * 0.35 * starVis;
  col += vec3(0.05, 0.26, 0.36) * pow(fbm3(d * 3.4 + 23.0), 3.5) * 0.3 * starVis;
  // stars: dense faint field + sparse bright ones, denser along the band
  float star = 0.0; vec3 starCol = vec3(1.0);
  for (int L = 0; L < 2; L++) {
    float sc = L == 0 ? 420.0 : 180.0;
    vec3 sp = d * sc; vec3 id = floor(sp); vec3 fp = fract(sp) - 0.5;
    float hs = h31(id + float(L) * 17.0);
    float thr = L == 0 ? 0.93 - band * 0.06 : 0.985;
    if (hs > thr) {
      vec3 off = vec3(h31(id+1.3), h31(id+2.7), h31(id+5.1)) - 0.5;
      float dd = length(fp - off * 0.6);
      float tw = 0.75 + 0.25 * sin(uTime * (1.0 + hs * 5.0) + hs * 60.0);
      float k = (hs - thr) / (1.0 - thr);
      star += smoothstep(L == 0 ? 0.11 : 0.15, 0.0, dd) * tw * (L == 0 ? 0.35 + k : 1.5 + k * 5.0);
      starCol = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.82, 0.62), h31(id + 9.0));
    }
  }
  col += starCol * star * starVis;
  // home (Earth): steady pale-blue point
  vec3 home = normalize(vec3(-0.62, 0.38, 0.69));
  float hd = 1.0 - dot(d, home);
  col += vec3(0.4, 0.65, 1.0) * (smoothstep(0.00004, 0.0, hd) * 5.0 + smoothstep(0.0015, 0.0, hd) * 0.25) * starVis;
  // aurora curtains
  if (uAurora > 0.01 && h > 0.0) {
    float fade = smoothstep(.023, .092, h) * (1. - smoothstep(.51, .84, h));
    if (fade > 0.) {
      // The tilted field converges above the visible curtain. The height
      // cutoff keeps this projection away from its pole.
      vec2 dir = normalize(d.xz - h * vec2(.27, -.24));
      float sheet = n3(vec3(dir * 4.8, .042 * uTime));
      float lace = n3(vec3(dir * 36., .142 * uTime));
      float ray = n3(vec3(dir * 214. + vec2(.34, -.53) * uTime, .13 * uTime));

      // Reuse the star map's longitude. Integer harmonics let the lower
      // edge fold back on itself without a seam when the camera turns.
      float a = (equatorial.x - .5) * 6.2831853;
      float bank = sin(2. * a + 1.7 + .063 * uTime + .92 * sin(a - .047 * uTime));
      float wave = 5. * a + .119 * uTime + 1.65 * bank;
      float roll = sin(2. * wave + 2.1 * sin(wave - .147 * uTime) + sheet);
      float fold = sin(23. * a + .215 * uTime + 3.1 * roll);
      float rim = .239 + .095 * bank + .061 * roll + .013 * fold + .013 * (lace - .5);

      // A narrow mint edge gives way to a longer, violet tail.
      float dy = h - rim;
      float lift = max(dy, 0.) * (1.32 - .48 * lace - .68 * rim);
      float rays = smoothstep(.14, .86, .63 * ray + .37 * lace);
      float edge = smoothstep(-.01, .004, dy) * exp(-lift * 45.);
      float mist = smoothstep(-.035, .012, dy) * exp(-lift * 10.6);
      vec3 tint = mix(vec3(.023, .31, .24), vec3(.205, .057, .44), smoothstep(.007, .124, lift));
      vec3 glow = tint * mist * (.48 + .71 * rays);
      glow += vec3(.094, .49, .31) * edge * (.72 + .34 * rays);
      float energy = smoothstep(.11, .78, sheet - .14 * roll);
      glow *= energy * (.26 + .92 * energy);

      // The far fold catches a thinner band of blue-green light.
      float lower = h - (.62 * rim + .041 + .063 * sin(wave + 1.14 * roll) - .014 * fold);
      float wisp = smoothstep(-.012, .005, lower) * exp(-max(lower, 0.) * 26.);
      glow += vec3(.035, .31, .28) * wisp * (.39 + lace) * smoothstep(.14, .81, .85 - sheet + .29 * roll);
      float arc = smoothstep(.037, .55, abs(dot(dir, vec2(.73, -.68))) + .29 * (sheet - .5) + .17 * roll);
      col += glow * arc * fade * uAurora * (1. - .85 * uDay);
    }
  }
  // sun disc
  col += vec3(1.0, 0.95, 0.85) * smoothstep(0.99955, 0.9998, sunAmt) * uDisc * above;
#endif
  col += vec3(1.0, 0.9, 0.75) * pow(sunAmt, 900.0) * 3.0 * above;
  // clouds after terraforming
  if (h > 0.0 && uTerra > 0.01) {
    vec2 uv = d.xz / (h + 0.12) * 0.9 + vec2(uTime * 0.004, uTime * 0.0017);
    float c = fbm3(vec3(uv * 1.6, uTime * 0.01));
    float cov = smoothstep(0.62 - uTerra * 0.16, 0.85, c) * smoothstep(0.0, 0.2, h) * uTerra;
    vec3 cc = mix(vec3(0.03,0.035,0.06), mix(vec3(1.0,0.74,0.66), vec3(1.0), smoothstep(0.0,0.4,uSunDir.y)), uDay);
    col = mix(col, cc * (0.7 + 0.4 * pow(sunAmt, 4.0)), cov * 0.85);
  }
  #ifndef ENV
  // Wind-sheared dust below the entry corridor. The layer thins before
  // touchdown so the actual mountains and sky take over at ground level.
  if(uEntry>.001){
    vec3 coord=vec3(d.x*3.8+uDrop*.18,d.y*10.+uDrop*.5,d.z*3.8);
    float dustField=fbm3(coord)+.3*fbm3(coord*2.8+vec3(2.,0.,uDrop*.21));
    float air=smoothstep(-.26,.54,-d.y+.30*dustField);
    vec3 haze=mix(vec3(.18,.059,.035),vec3(.95,.48,.235),clamp(dustField,0.,1.));
    col=mix(col,haze,uEntry*air*.93);
  }
  #endif
  #ifndef ENV
  // The continuous badlands close the horizon at every surface height.
  // Fade into dust below the rim at altitude, without drawing a second,
  // camera-locked silhouette behind the moving relief.
  float basinAir = smoothstep(.0, .114, -h) * (1. - uEntry);
  vec3 basinFill = mix(vec3(.21,.158,.288), uHor, .18+.27*afternoon);
  col=mix(col,mix(vec3(.019,.019,.046),basinFill,uDay),basinAir);
  #endif
  // dust storm
  if (uStorm != 0.0) {
    vec3 dust = mix(vec3(0.08,0.04,0.025), vec3(0.55,0.3,0.18), uDay);
    col = mix(col, dust * (0.8 + 0.3 * fbm3(d * 4.0 + uTime * 0.2)), uStorm * 0.9);
  }
  col += vec3(1.0, 0.45, 0.2) * uFlare * 0.3 * (0.6 + 0.4 * sin(uTime * 3.0));
#ifdef ENV
  if (uRain > 0.) {
    vec4 clouds = rainSky(d);
    col = mix(col, clouds.rgb, clouds.a);
  }
#endif
  gl_FragColor = vec4(col, 1.0);
}
`;

// gas giant + rings, both in world space so the shadows line up
const giantVert = /* glsl */`
varying vec3 vWPos;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const GIANT_U = /* glsl */`
uniform vec3 uSunDir; uniform float uTime, uVis; uniform vec3 uPC; uniform float uPR; uniform vec3 uRN; uniform float uRI, uRO;
uniform sampler2D tRing;
varying vec3 vWPos;
`;
const planetFrag = /* glsl */`
${GIANT_U}
${NOISE}
void main(){
  vec3 n = normalize(vWPos - uPC);
  float lat = dot(n, uRN);
  vec3 t1 = normalize(cross(uRN, vec3(0.0, 0.0, 1.0))); vec3 t2 = cross(uRN, t1);
  float lon = atan(dot(n, t2), dot(n, t1)) + uTime * 0.004;
  vec3 q = vec3(lat * 7.0, cos(lon) * 1.6, sin(lon) * 1.6);
  float warp = fbm3(q + vec3(0.0, 0.0, uTime * 0.002));
  float y = lat + (warp - 0.5) * 0.05 + (fbm3(q * 4.0) - 0.5) * 0.012;
  float b = 0.5 + 0.2 * sin(y * 29.0) + 0.14 * sin(y * 61.0 + 1.3) + 0.08 * sin(y * 137.0 + 0.7) + 0.08 * sin(y * 9.0 + 2.0);
  vec3 tan = vec3(0.74, 0.6, 0.42), cream = vec3(0.92, 0.84, 0.67), pale = vec3(0.98, 0.95, 0.86);
  vec3 col = mix(tan, cream, smoothstep(0.25, 0.72, b));
  col = mix(col, pale, smoothstep(0.72, 0.95, b) * 0.65);
  col = mix(col, vec3(0.6, 0.62, 0.64), smoothstep(0.72, 0.96, abs(lat)) * 0.55);
  col *= 0.93 + 0.07 * fbm3(vec3(y * 160.0, cos(lon) * 10.0, sin(lon) * 10.0));
  vec2 so = vec2(lon - 1.2, (lat + 0.32) * 3.2);
  col = mix(col, vec3(0.98, 0.9, 0.78), smoothstep(0.16, 0.05, length(so)) * 0.5);
  float ndl = dot(n, uSunDir);
  float diff = smoothstep(-0.08, 0.55, ndl);
  vec3 v = normalize(cameraPosition - vWPos);
  float mu = max(dot(n, v), 0.0);
  float limb = 0.5 + 0.5 * pow(mu, 0.45);
  float sh = 1.0; float den = dot(uSunDir, uRN);
  if (abs(den) > 1e-4) {
    float s = dot(uPC - vWPos, uRN) / den;
    if (s > 0.0) { float r = length(vWPos + uSunDir * s - uPC); if (r > uRI && r < uRO) sh = 1.0 - texture2D(tRing, vec2((r - uRI) / (uRO - uRI), 0.5)).r * 0.8; }
  }
  vec3 lit = col * diff * sh * limb * 1.35;
  lit += vec3(0.95, 0.85, 0.7) * pow(1.0 - mu, 5.0) * smoothstep(-0.15, 0.5, ndl) * 0.5;
  lit += col * 0.012;
  gl_FragColor = vec4(lit * uVis, 1.0);
}
`;
const ringFrag = /* glsl */`
${GIANT_U}
void main(){
  float r = length(vWPos - uPC);
  float u = (r - uRI) / (uRO - uRI);
  vec4 rt = texture2D(tRing, vec2(u, 0.5));
  float alpha = rt.r * smoothstep(0.0, 0.01, u) * smoothstep(1.0, 0.99, u);
  vec3 oc = vWPos - uPC; float bq = dot(oc, uSunDir); float c = dot(oc, oc) - uPR * uPR; float disc = bq * bq - c;
  float shadow = (disc > 0.0 && bq < 0.0) ? 0.06 : 1.0;
  vec3 v = normalize(cameraPosition - vWPos);
  float sunUp = abs(dot(uSunDir, uRN));
  bool sameSide = sign(dot(uSunDir, uRN)) == sign(dot(v, uRN));
  float light = sameSide ? (0.45 + 0.85 * sunUp) : (0.12 + 0.5 * (1.0 - alpha)) * (0.4 + sunUp);
  vec3 col = mix(vec3(0.7, 0.62, 0.5), vec3(0.97, 0.92, 0.82), rt.g) * light * shadow;
  gl_FragColor = vec4(col * 1.15 * uVis, alpha * 0.94 * uVis);
}
`;

// Saturn-like radial profile: faint C ring, dense B ring, Cassini gap, A ring with a gap, thin F ring
function ringTexture() {
  const N = 2048, data = new Uint8Array(N * 4);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fine = new Float32Array(N); for (let i = 0; i < N; i++) fine[i] = rnd();
  for (let k = 0; k < 3; k++) for (let i = 1; i < N - 1; i++) fine[i] = (fine[i - 1] + fine[i] * 2 + fine[i + 1]) / 4;
  for (let i = 0; i < N; i++) {
    const u = i / N; let a = 0, b = 0.5;
    if (u < 0.2) { a = 0.12 + 0.1 * Math.sin(u * 140); b = 0.3; }
    else if (u < 0.55) { a = 0.72 + 0.12 * Math.sin(u * 60); b = 0.85; }
    else if (u < 0.6) { a = 0.04; b = 0.2; }
    else if (u < 0.9) { a = 0.55 + 0.1 * Math.sin(u * 90); b = 0.65; if (u > 0.84 && u < 0.85) a = 0.03; }
    else if (u > 0.955 && u < 0.965) { a = 0.5; b = 0.9; }
    a *= 0.7 + 0.6 * fine[i]; b = clamp(b * (0.8 + 0.4 * fine[(i * 7) % N]), 0, 1);
    data[i * 4] = clamp(a, 0, 1) * 255; data[i * 4 + 1] = b * 255; data[i * 4 + 2] = 0; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true; return t;
}

// lumpy rock: displaced icosphere (also used for boulders and debris)
export function rockGeometry(seed, detail = 3) {
  return shapeRock(seed, new THREE.IcosahedronGeometry(1, detail));
}

function shapeRock(seed, g) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const bumps = Array.from({ length: 9 }, () => ({ d: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), a: (rnd() - 0.4) * 0.35, k: 2 + rnd() * 10 }));
  const sc = new THREE.Vector3(1, 0.6 + rnd() * 0.35, 0.75 + rnd() * 0.25);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1; for (const b of bumps) r += b.a * Math.pow(Math.max(0, v.dot(b.d)), b.k);
    r += (Math.sin(v.x * 9 + seed) * Math.sin(v.y * 7) * Math.sin(v.z * 8)) * 0.05;
    p.setXYZ(i, v.x * r * sc.x, v.y * r * sc.y, v.z * r * sc.z);
  }
  // Average unit face normals, including both sides of the UV seam.
  const faces = g.index ? g.toNonIndexed() : g;
  faces.computeVertexNormals();
  const nr = faces.attributes.normal, acc = new Map(), normals = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!acc.has(key)) acc.set(key, [0, 0, 0]);
    normals.push(acc.get(key));
  }
  for (let i = 0; i < nr.count; i++) {
    const a = normals[g.index ? g.index.getX(i) : i];
    a[0] += nr.getX(i); a[1] += nr.getY(i); a[2] += nr.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const a = normals[i], l = Math.hypot(...a) || 1;
    g.attributes.normal.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  return g;
}

// Belt variants share topology and UV seams. Displace each vertex once
// and keep the editable triangle lists used on the ground independent.
function skyRocks(detail) {
  const base = mergeVertices(new THREE.IcosahedronGeometry(1, detail), Number.EPSILON);
  return seed => shapeRock(seed, new THREE.BufferGeometry().copy(base));
}

// Three includes the PMREM face width in the program key for environment lighting.
// Match the 128px surface probe without shifting roughness by a mip.
// The baked studio is linear RGBA16F, so average each level independently.
function lowEntryMap(studio) {
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils;
  const faces = studio.image.map(face => {
    const mipmaps = face.mipmaps.map(({width, data}) => {
      const size = width / 2, row = width * 4;
      const pixels = new Uint16Array(size * size * 4);
      let j = 0;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = 2 * y * row + 8 * x;
        for (let c = i; c < i + 3; c++) {
          pixels[j++] = toHalfFloat(.25 * (fromHalfFloat(data[c]) + fromHalfFloat(data[c+4])
            + fromHalfFloat(data[c+row]) + fromHalfFloat(data[c+row+4])));
        }
        pixels[j++] = data[i+3]; // constant alpha
      }
      return { width:size, height:size, data:pixels };
    });
    return { width:mipmaps[0].width, height:mipmaps[0].height, mipmaps };
  });
  const map = new THREE.CompressedCubeTexture(faces, studio.format, studio.type);
  map.colorSpace = studio.colorSpace;
  map.minFilter = studio.minFilter;
  map.magFilter = studio.magFilter;
  map.isPMREMTexture = true;
  map.needsUpdate = true;
  return map;
}

function resizeStars(image, width) {
  if (typeof document === 'undefined') return image;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.max(1, Math.floor(image.height * width / image.width));
    const context = canvas.getContext('2d');
    if (context) {
      context.drawImage(image, 0, 0, width, canvas.height);
      if (!context.isContextLost?.()) return canvas;
    }
  } catch { /* Three still enforces the device limit on the original image. */ }
  return image;
}

export class Sky {
  constructor(scene) {
    this.scene = scene;
    // The orbital and ground scenes share a renderer. Keep one GPU texture
    // for the same sky across takeoff, atmospheric entry and the surface.
    const shared = this.orbitTextures = Object.create(null);
    const loader = new THREE.TextureLoader();
    const load = (file, srgb = true) => {
      const map = shared[file] = loader.load(orbitTextures[file], texture => {
        if (texture === this.u?.uGalactic.value) this.applyQuality();
        this.onTextureReady?.();
      });
      if (srgb) map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    };
    const galaxies = load('8k_stars_milky_way.jpg');
    this.u = {
      uGalactic: { value: galaxies }, uEntry:{value:0}, uDrop:{value:0},
      uRain: { value: 0 }, uDisc: { value: 40 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 }, uTerra: { value: 0 }, uStorm: { value: 0 },
      uLocalAir: { value:new THREE.Vector3() }, uDay: { value: 1 }, uAurora: { value: 0 }, uFlare: { value: 0 },
      uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGround: { value: new THREE.Color(0.2, 0.1, 0.06) },
    };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 32),
      new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }));
    // skyVert puts every fragment on the far plane. Draw after opaque
    // terrain so depth testing can reject hidden sky before shading it.
    dome.renderOrder = 10; dome.frustumCulled = false;
    this.dome = dome; scene.add(dome);
    // Use real depth inside the asteroid belt so the mist veils distant ridges.
    // Composite after the rings, before water, glass and falling drops.
    this.clouds = new THREE.Mesh(dome.geometry, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vDir;
        uniform float uTime, uDay; uniform vec3 uSunDir, uHor;
        ${NOISE}
        ${rainClouds}
        void main(){ gl_FragColor = rainSky(normalize(vDir)); }`,
    }));
    this.clouds.scale.setScalar(.2);
    this.clouds.renderOrder = -6;
    this.clouds.visible = false;
    dome.add(this.clouds);
    this.terrain=badlands(scene,this.u,NOISE);
    // environment capture scene (same sky without stars)
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16),
      new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: skyVert, fragmentShader: '#define ENV\n' + skyFrag, side: THREE.BackSide, depthWrite: false })));
    this.envRT = null; this.envTimer = 0; this.pmrem = null;

    // ringed giant
    this.planetDir = new THREE.Vector3(-0.78, 0.61, -0.48).normalize();
    const PR = 165, RI = 205, RO = 380;
    this.gu = {
      uSunDir: this.u.uSunDir, uTime: this.u.uTime, uVis: { value: 1 }, uPC: { value: new THREE.Vector3() }, uPR: { value: PR },
      uRN: { value: new THREE.Vector3(0.19, 0.955, -0.23).normalize() }, uRI: { value: RI }, uRO: { value: RO }, tRing: { value: ringTexture() },
    };
    this.giant = new THREE.Group();
    const planet = new THREE.Mesh(new THREE.SphereGeometry(PR, 96, 64), new THREE.ShaderMaterial({ uniforms: this.gu, vertexShader: giantVert, fragmentShader: planetFrag, fog: false }));
    planet.renderOrder = -9;
    const ring = new THREE.Mesh(new THREE.RingGeometry(RI, RO, 256, 1), new THREE.ShaderMaterial({ uniforms: this.gu, vertexShader: giantVert, fragmentShader: ringFrag, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    ring.renderOrder = -8;
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.gu.uRN.value);
    this.giant.add(planet, ring);
    scene.add(this.giant);

    // asteroid belt and moons: sunlit rock
    const tl = new THREE.TextureLoader();
    const rockMap = tl.load('./tex/rock_diff.jpg'); rockMap.colorSpace = THREE.SRGBColorSpace; rockMap.wrapS = rockMap.wrapT = THREE.RepeatWrapping;
    const rockNor = tl.load('./tex/rock_nor.jpg'); rockNor.wrapS = rockNor.wrapT = THREE.RepeatWrapping;
    this.rockTex = { map: rockMap, normal: rockNor };
    const beltMap = load('diff.jpg');
    const beltNormal = load('nor_gl.jpg', false);
    const rockMat = new THREE.MeshStandardMaterial({ map: beltMap, normalMap: beltNormal, normalScale: new THREE.Vector2(1.6, 1.6), color: 0x9a8c84, roughness: 0.95, envMapIntensity: 0.25, fog: false });
    rockMat.onBeforeCompile = (sh) => {
      // drop asteroids below the horizon so they never show through the ground haze
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 ic = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); if (ic.y - cameraPosition.y < 12.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        vElev = normalize(ic.xyz - cameraPosition).y; vBWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal); }`).replace('#include <common>', '#include <common>\nvarying float vElev; varying vec3 vBWN;');
      // aerial perspective: low rocks sink into the horizon haze, high ones stay crisp
      sh.uniforms.uHazeCol = this.u.uHor; sh.uniforms.uBeltSun = this.u.uSunDir;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vElev; varying vec3 vBWN; uniform vec3 uHazeCol; uniform vec3 uBeltSun;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n/* rocks in space stay sunlit: keep a hard terminator even when the ground is in night */ gl_FragColor.rgb *= mix(0.28, 1.0, smoothstep(-0.15, 0.55, dot(normalize(vBWN), uBeltSun)));\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeCol * 0.7, 0.18 * (1.0 - smoothstep(0.02, 0.35, vElev)));');
    };
    this.belt = new THREE.Group();
    const beltN = new THREE.Vector3(0.62, 0.55, -0.56).normalize();
    this.beltN = beltN;
    const e1 = new THREE.Vector3().crossVectors(beltN, new THREE.Vector3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(beltN, e1);
    let s = 99; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const asteroid = skyRocks(3), moon = skyRocks(4);
    for (let gi = 0; gi < 6; gi++) {
      const n = 310;
      const im = new THREE.InstancedMesh(asteroid(31 + gi * 17), rockMat, n);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, clump = 0.6 + 0.4 * Math.sin(a * 3.0 + 1.0);
        const r = 520 + (rnd() - 0.5) * 120 + (rnd() < 0.08 ? -220 : 0);
        pos.copy(e1).multiplyScalar(Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r).addScaledVector(beltN, (rnd() - 0.5) * (gi%2?98:37));
        const size = (rnd() < 0.04 ? 14 + rnd() * 16 : 1.2 + Math.pow(rnd(), 2.5) * 9) * clump;
        q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)); scl.set(size, size, size);
        im.setMatrixAt(i, m4.compose(pos, q, scl));
      }
      im.frustumCulled = false; im.renderOrder = -7;
      this.belt.add(im);
    }
    scene.add(this.belt);

    this.moons = [0, 1].map((i) => {
      const m = new THREE.Mesh(moon(7 + i * 5), new THREE.MeshStandardMaterial({ map: rockMap, normalMap: rockNor, color: i ? 0x8c847e : 0xb3a69a, roughness: 1, fog: false }));
      m.scale.setScalar(i ? 9 : 15);
      m.renderOrder = -9; scene.add(m); return m;
    });

    // lights: hard key light from the sun, weak fill (thin air means deep shadows)
    this.sun = new THREE.DirectionalLight(0xffffff, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera; sc.left = -56; sc.right = 56; sc.top = 56; sc.bottom = -56; sc.near = 1; sc.far = 300;
    this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x553322, 0.5);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xcc8866, 40, 150);
    this.sunDir = new THREE.Vector3();
    this.dayAmt = 1; this.night = 0;
    this.fogColor = new THREE.Color();
  }

  // Keep the original Image for promotion without another load. Only the
  // active downsample needs a canvas, including after WebGL context loss.
  applyQuality() {
    const map = this.u.uGalactic.value;
    const source = this.starImage ??= map.image;
    if (!source?.width || !source.height) return;
    const limit = G.renderer?.capabilities?.maxTextureSize || Infinity;
    // Three handles hardware limits. Only retain a scratch canvas when
    // our budget is smaller than what the device would upload itself.
    const cap = G.renderTier === 'low' ? 2048 : G.renderTier === 'medium' ? 4096 : Infinity;
    const width = cap < limit ? Math.min(source.width, cap) : source.width;
    if (width === this.starWidth) return;
    this.starWidth = width;
    const image = width === source.width ? source : resizeStars(source, width);
    if (image === map.image) return;
    // WebGL texture storage has immutable dimensions. Release the allocation
    // while preserving every orbit and surface reference to the Three texture.
    map.dispose();
    if (map.image !== source) map.image.width = 0;
    map.image = image;
    map.needsUpdate = true;
  }

  // Keep a single PMREM layout across automatic medium/low changes. The
  // flight warmup passes the surface tier while the orbital budget is active.
  useSmallProbe(tier) {
    return tier === 'low' || (tier === 'medium' && G.settings.quality === 'auto');
  }

  // Queue the two small-probe capture programs before the first capture.
  // Both cube passes use a linear HDR target. Compiling against the canvas
  // would prime different variants. Capture still waits for the ground.
  prepareProbe(renderer) {
    const probe = this.probe = new SurfaceProbe(G.renderTier === 'low');
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(probe.source);
      renderer.compile(this.envScene, probe.eye.children[0]);
      renderer.compile(probe.scene, probe.filter.children[0]);
    } finally {
      renderer.setRenderTarget(target, face, level);
    }
  }

  entryEnvironment(small) {
    if (this.envRT) return this.envRT.texture;
    if (!small) return G.orbit.studioLight();
    return this.entryMap ??= lowEntryMap(G.orbit.studioLight());
  }

  // environment map for reflections, refreshed every few seconds
  updateEnv(renderer, dt) {
    const tier = G.renderTier, small = this.useSmallProbe(tier);
    // Keep the studio lighting on the incoming hull until the ground appears.
    // On a repeat descent, reuse the live surface probe as before.
    if (this.u.uEntry.value > .01 && G.cine?.cur?.kind === 'intro') {
      if (!this.envRT) {
        if (small && this.entryMap && !this.probe && renderer.extensions.has('KHR_parallel_shader_compile')) {
          this.prepareProbe(renderer);
        }
        this.scene.environment = this.entryEnvironment(small);
      }
      this.envTimer = 0;
      return;
    }
    this.envTimer -= dt;
    if (this.envTimer > 0 && this.envRT && small === !!this.probe) return;
    this.envTimer = tier === 'low' && !G.env.storm && !this.u.uEntry.value ? 6 : 2.5;
    const old = this.envRT;
    if (small) {
      this.probe ??= new SurfaceProbe(tier === 'low');
      this.envRT = this.probe.update(renderer,this.envScene);
      if (this.pmrem) { this.pmrem.dispose(); this.pmrem = null; }
    } else {
      this.pmrem ??= new THREE.PMREMGenerator(renderer);
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200, { size: 256 });
    }
    this.scene.environment = this.envRT.texture;
    if (this.entryMap) { this.entryMap.dispose(); this.entryMap = null; }
    if (!small && this.probe) { this.probe.dispose(); this.probe = null; }
    else if (old && old !== this.envRT) old.dispose();
  }

  // time01: 0..1 over a day, env: {terra, storm, flare, aurora, rain}
  update(dt, t, time01, cam, focus, env) {
    const u = this.u;
    u.uTime.value = t;
    const a = time01 * Math.PI * 2;
    this.sunDir.set(Math.cos(a) * 0.82, Math.sin(a), Math.cos(a) * 0.25 + 0.3).normalize();
    u.uSunDir.value.copy(this.sunDir);
    const sy = this.sunDir.y;
    const dayAmt = clamp((sy + 0.14) / 0.3, 0, 1);
    this.dayAmt = dayAmt; this.night = 1 - dayAmt;
    u.uDay.value = dayAmt;
    u.uTerra.value = env.terra; u.uStorm.value = env.storm; u.uFlare.value = env.flare;
    u.uAurora.value = env.aurora;
    // The rain event already supplies the onset and tail. Let the cloud
    // cover build ahead of the heaviest drops, without a second timer.
    const rain = !u.uEntry.value && env.rain > 0 ? Math.min(1, env.rain) : 0;
    const cover = rain * (2 - rain) * (1 - env.storm);
    u.uRain.value = cover;
    u.uDisc.value = 40 * (1 - cover) ** 3;
    this.clouds.visible = cover > 0;
    const T = env.terra;
    // Warm edge light at a shallow solar angle, cooler and clearer at noon.
    const high = THREE.MathUtils.smoothstep(sy, .15, .86);
    const lowSun = (1 - high) * (1 - T);
    const zen = u.uZen.value.setRGB(.068 + .027 * high, .15 + .067 * high, .349 + .14 * high);
    zen.lerp(new THREE.Color(.06, .2, .62), T);
    const hor = u.uHor.value.setRGB(.641 - .081 * high, .315 + .084 * high, .326 + .125 * high);
    const [sand, basin, impact, hive] = geologyAt(cam.position.x, cam.position.z);
    const surface = (1 - u.uEntry.value) * (1 - T);
    // Suspended oxides warm the slip faces. Cold air pools in the
    // crater, while crystal dust catches violet light above the hive.
    const local = surface * (1 - env.storm) * (1 - THREE.MathUtils.smoothstep(cam.position.y, 45, 68));
    const warm = local * (sand + .63 * impact);
    const cold = local * basin, violet = local * hive;
    u.uLocalAir.value.set(warm,cold,violet);
    zen.r += .072 * warm + .062 * violet;
    zen.b += .11 * cold + .14 * violet - .06 * warm;
    zen.g += .064 * cold - .052 * violet;
    hor.r += surface * (.15 * sand - .12 * basin - .14 * hive + .08 * impact);
    hor.g += .11 * cold - .063 * violet;
    hor.b += surface * (.068 * basin + .165 * hive - .051 * sand);
    hor.lerp(new THREE.Color(.70, .84, .98), T);
    if (cover > 0) {
      zen.lerp(rainZenith, .91 * cover);
      hor.lerp(rainHorizon, .79 * cover);
    }
    u.uGround.value.setRGB(lerp(0.24, 0.16, T), lerp(0.12, 0.2, T), lerp(0.07, 0.1, T));
    const fog = hor.clone().multiplyScalar(.8).lerp(zen, .1);
    fog.lerp(new THREE.Color(.223, .162, .304), (.71 + .10 * high) * (1 - T));
    fog.r += surface * (.081 * sand - .065 * basin - .083 * hive);
    fog.b += surface * (.054 * basin + .127 * hive);
    fog.lerp(new THREE.Color(.022,.026,.064), 1 - dayAmt);
    fog.b += (1-dayAmt)*(.058*violet+.021*cold);
    fog.r += (1-dayAmt)*.029*violet;
    fog.lerp(new THREE.Color(.5,.3,.18).multiplyScalar(.3 + .7 * dayAmt), env.storm * .9);
    if (cover > 0) fog.lerp(zen, .52 * cover * dayAmt);
    this.fogColor.copy(fog);
    this.scene.fog.color.copy(fog);
    this.scene.fog.near = lerp(lerp(11 + 6 * high,40,T), 6, env.storm);
    this.scene.fog.far = lerp(lerp(78 + 19 * high - surface * (11 * sand + 18 * hive),145,T), 38, env.storm);

    this.dome.position.copy(cam.position);
    this.terrain(cam.position);
    const vis = 1 - env.storm * 0.9;
    const gp = this.planetDir.clone().multiplyScalar(900).add(cam.position);
    this.giant.position.copy(gp);
    this.gu.uPC.value.copy(gp);
    this.gu.uVis.value = clamp(vis * (1 - T * 0.25), 0, 1);
    this.giant.visible = vis > 0.15;
    this.belt.position.copy(cam.position);
    this.belt.rotateOnWorldAxis(this.beltN, dt * 0.004);
    this.belt.visible = vis > 0.3;
    // The belt casts no shadows, is absent from the reflection scene and
    // is excluded from GTAO. Only the main camera needs these instances.
    const singleView = this.belt.visible && mainSurfaceView(G, this.scene, cam) &&
      !this.belt.children.some(mesh => mesh.castShadow || mesh.receiveShadow);
    if (singleView) {
      this.beltView ??= new InstanceVisibility(this.belt.children);
      this.belt.updateWorldMatrix(true, false);
      const m = this.belt.matrixWorld.elements;
      // The shader already rejects centres below 12m. Keep a small
      // tolerance for float rounding and test whole rocks at screen edges.
      this.beltView.select(cam, this.belt.matrixWorld, (sphere, frustum) => {
        const { x, y, z } = sphere.center;
        return x * m[1] + y * m[5] + z * m[9] + m[13] - cam.position.y >= 11.9 &&
          frustum.intersectsSphere(sphere);
      });
    } else if (this.beltView) {
      this.beltView.restore();
      this.beltView = null;
    }
    this.moons.forEach((m, i) => {
      const ma = t * (i ? 0.011 : 0.006) + i * 2.4;
      const dir = new THREE.Vector3(Math.cos(ma), 0.35 + 0.25 * Math.sin(ma * 0.7 + i), Math.sin(ma)).normalize();
      m.position.copy(dir.multiplyScalar(i ? 520 : 600)).add(cam.position);
      m.rotation.y = t * 0.02;
      m.visible = vis > 0.15 && m.position.y - cam.position.y > -20;
    });
    // lights
    const sunUp = sy > -0.05;
    const ld = sunUp ? this.sunDir : new THREE.Vector3(-this.sunDir.x * 0.6, Math.max(0.35, -sy), -this.sunDir.z * 0.6).normalize();
    const fx = Math.round(focus.x), fz = Math.round(focus.z);
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + ld.x * 140, focus.y + ld.y * 140, fz + ld.z * 140);
    const sunCol = new THREE.Color(1.0, lerp(0.9, 0.96, T), lerp(0.8, 0.9, T));
    sunCol.lerp(new THREE.Color(1.0, .72, .49), lowSun);
    sunCol.b += .105 * cold + .086 * violet - .092 * warm;
    sunCol.g += .026 * cold - .044 * warm - .072 * violet;
    const storm = 1 - env.storm * 0.75;
    if (sunUp) { this.sun.color.copy(sunCol); this.sun.intensity = (3.4 + .89 * lowSun) * clamp((sy + 0.05) / 0.22, 0, 1) * storm; }
    else { this.sun.color.setRGB(.44, .61, 1.0); this.sun.intensity = 1.16 * storm * clamp((-sy - 0.05) / 0.2, 0, 1); }
    // fill: sky-coloured from above, warm bounce from the red ground
    this.hemi.color.copy(hor).lerp(zen, 0.55).lerp(new THREE.Color(.42,.58,1.09),.88*(1-T)).lerp(new THREE.Color(.44, .61, .99), 1 - dayAmt);
    this.hemi.groundColor.setRGB(lerp(.39, .22, T), lerp(.215, .26, T), lerp(.215, .16, T));
    this.hemi.groundColor.b += .122 * cold + .194 * violet;
    this.hemi.groundColor.r += .08 * warm + .11 * violet;
    this.hemi.intensity = lerp(1.16, 1.39 - .52 * T, dayAmt) * (1 - env.storm * 0.3) + T * 0.15;
    this.scene.environmentIntensity = lerp(.29, .55, dayAmt);
    if (cover > 0) {
      this.scene.fog.near *= 1 - .32 * cover;
      this.scene.fog.far *= 1 - .28 * cover;
      // Trade direct light for diffuse fill. At night keep the terrain
      // readable without moving the sun or changing gameplay darkness.
      this.sun.intensity *= 1 - cover * (.13 + .56 * dayAmt);
      this.hemi.color.lerp(rainFill, .72 * cover * dayAmt);
      this.hemi.intensity *= 1 + .18 * cover;
      this.scene.environmentIntensity *= 1 - .22 * cover * dayAmt;
    }
  }
}
