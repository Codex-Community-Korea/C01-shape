// Shared surface detail for hand-built models: panel lines (object space, so they stick to moving parts),
// grime and rain-like streaks, and a dusting of Mars regolith on upward faces. Applied through
// onBeforeCompile so it chains with the planet-curvature patch from curve.js.
import * as THREE from 'three';

const DETAIL_GLSL = /* glsl */`
varying vec3 vDP; varying vec3 vDN; varying vec3 vDWN; varying vec3 vDWP;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float dGrid(vec2 p, vec2 cell) {
  vec2 f = abs(fract(p / cell) - 0.5) * cell;
  float d = min(cell.x * 0.5 - f.x, cell.y * 0.5 - f.y);
  return 1.0 - smoothstep(0.005, 0.014, d);
}
void hullDetail(inout vec3 c, out float grime, out float line) {
  vec3 w = abs(normalize(vDN)); w = w * w * w * w; w /= (w.x + w.y + w.z + 1e-4);
  vec3 p = vDP;
  vec2 cx = vec2(2.3, 1.15), cy = vec2(2.3, 2.3);
  line = dGrid(p.zy + 0.31, cx) * w.x + dGrid(p.xz + 0.17, cy) * w.y + dGrid(p.xy + 0.23, cx) * w.z;
  // each panel gets its own slight shade, like replaced or weathered plates
  float pv = dHash(floor(vec3(p.z / cx.x + 0.13, p.y / cx.y + 0.11, 7.0))) * w.x
           + dHash(floor(vec3(p.x / cy.x + 0.07, 3.0, p.z / cy.y + 0.07))) * w.y
           + dHash(floor(vec3(p.x / cx.x + 0.1, p.y / cx.y + 0.1, 5.0))) * w.z;
  c *= 1.0 + (pv - 0.5) * 0.1 * DETAIL;
  float n = dNoise(vDWP * 1.7) * 0.6 + dNoise(vDWP * 5.3) * 0.4;
  grime = smoothstep(0.5, 0.9, n);
  float streak = smoothstep(0.58, 0.92, dNoise(vec3(vDWP.x * 5.0, vDWP.y * 0.5, vDWP.z * 5.0)));
  c *= 1.0 - line * 0.3 * DETAIL;
  c *= 1.0 - (grime * 0.22 + streak * 0.14) * DETAIL;
  float dust = smoothstep(0.3, 0.9, vDWN.y) * smoothstep(0.35, 0.75, dNoise(vDWP * 0.9 + 3.1));
  c = mix(c, vec3(0.62, 0.38, 0.26), dust * 0.4 * DETAIL);
  grime *= DETAIL; line *= DETAIL;
}
`;

export function detailify(mat, amount = 1) {
  if (mat.userData.detailed) return mat;
  mat.userData.detailed = true;
  const amt = amount.toFixed(2);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDP; varying vec3 vDN; varying vec3 vDWN; varying vec3 vDWP;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ mat4 partMatrix = modelMatrix;
#ifdef USE_INSTANCING
  partMatrix = partMatrix * instanceMatrix;
#endif
  vec3 sc = vec3(length(partMatrix[0].xyz), length(partMatrix[1].xyz), length(partMatrix[2].xyz));
  vDP = position * sc; vDN = normal; vDWN = normalize(mat3(partMatrix) * (normal / max(sc * sc, vec3(1e-8)))); /* inverse-transpose for rotation*scale */ vDWP = (partMatrix * vec4(position, 1.0)).xyz; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n#define DETAIL ${amt}\n${DETAIL_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat dGrime, dLine; hullDetail(diffuseColor.rgb, dGrime, dLine);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + dGrime * 0.22 + dLine * 0.3, 0.04, 1.0);');
  };
  mat.customProgramCacheKey = () => 'detail' + amt;
  return mat;
}

const cache = new Map();
// PBR presets by look; colour is any THREE colour input
export function pbr(color, look = 'paint', extra = {}) {
  const key = `${color}:${look}:${JSON.stringify(extra)}`;
  if (cache.has(key)) return cache.get(key);
  const L = {
    paint: { roughness: 0.42, metalness: 0.08, d: 1 },       // white/grey hull paint
    gloss: { roughness: 0.2, metalness: 0.25, d: 0.55 },      // racing livery
    metal: { roughness: 0.36, metalness: 0.85, d: 0.8 },      // bare structural metal
    dark: { roughness: 0.5, metalness: 0.5, d: 0.8 },         // dark composite
    rubber: { roughness: 0.85, metalness: 0, d: 0.4 },
    glass: { roughness: 0.04, metalness: 0.9, d: 0 },         // tinted canopy (opaque, reflective)
  }[look];
  const m = new THREE.MeshStandardMaterial({ color, roughness: L.roughness, metalness: L.metalness, ...extra });
  if (L.d > 0) detailify(m, L.d);
  cache.set(key, m);
  return m;
}
