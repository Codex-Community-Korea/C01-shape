// Planet curvature: every material bends the world down with distance from the camera,
// so the flat torus world reads as a tiny round planet. Applied only to the final position;
// shadows/lighting use flat world space, so everything stays consistent.
import * as THREE from 'three';
import { CURVE } from '../core/constants.js';

export const curveU = { uCurve: { value: CURVE } };

// Extend both ends of the vertical interval by the extrema of the
// quadratic bend over the footprint. This also covers a camera inside
// the footprint and mixed assemblies with flat-space materials.
export function bendBounds(box, eye, curved = true) {
  const { min, max } = box;
  const dx = Math.max(Math.abs(min.x-eye.x), Math.abs(max.x-eye.x));
  const dz = Math.max(Math.abs(min.z-eye.z), Math.abs(max.z-eye.z));
  const nx = Math.max(0, min.x-eye.x, eye.x-max.x);
  const nz = Math.max(0, min.z-eye.z, eye.z-max.z);
  const farDrop = curveU.uCurve.value * (dx*dx + dz*dz);
  const nearDrop = curved ? curveU.uCurve.value * (nx*nx + nz*nz) : 0;
  min.y -= Math.max(nearDrop, farDrop);
  max.y -= Math.min(nearDrop, farDrop);
  return box;
}

export const CURVE_GLSL = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 cwPos = modelMatrix * mvPosition;
vec2 cwD = cwPos.xz - cameraPosition.xz;
cwPos.y -= dot(cwD, cwD) * uCurve;
mvPosition = viewMatrix * cwPos;
gl_Position = projectionMatrix * mvPosition;
`;

// Patch a built-in material. `extra(shader)` can further edit the shader; `key` must change when extra does.
export function curveMaterial(mat, extra = null, key = '') {
  if (mat.userData.curved) return mat;
  mat.userData.curved = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.uCurve = curveU.uCurve;
    if (mat.isSpriteMaterial) {
      shader.vertexShader = 'uniform float uCurve;\n' + shader.vertexShader.replace('vec4 mvPosition = modelViewMatrix[ 3 ];',
        'vec4 cwC = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec2 cwD = cwC.xz - cameraPosition.xz; cwC.y -= dot(cwD, cwD) * uCurve; vec4 mvPosition = viewMatrix * cwC;');
    } else shader.vertexShader = 'uniform float uCurve;\n' + shader.vertexShader.replace('#include <project_vertex>', CURVE_GLSL);
    if (extra) extra(shader);
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(shader, renderer);
  };
  const base = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => 'curve:' + key + ':' + base();
  mat.needsUpdate = true;
  return mat;
}

export function curveObject(obj) {
  obj.traverse((o) => {
    if (!o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) if (!m.isShaderMaterial) curveMaterial(m);
    o.frustumCulled = false; // curvature moves geometry; avoid wrong culling
  });
  return obj;
}

// GLSL snippet for custom ShaderMaterials
export const CURVE_VERT = /* glsl */`
uniform float uCurve;
vec4 curveWorld(vec4 wp) { vec2 d = wp.xz - cameraPosition.xz; wp.y -= dot(d, d) * uCurve; return wp; }
`;
