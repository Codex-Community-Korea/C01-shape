// CPU-simulated GPU-drawn particles (soft round points), plus block-debris cubes.
import * as THREE from 'three';
import { GroundDust } from './dust.js';
import { uploadParticleRange } from './particle-upload.js';
import { rockGeometry } from './sky.js';
import { CURVE_VERT, curveU, curveMaterial } from './curve.js';

const vert = /* glsl */`
${CURVE_VERT}
attribute float aAge;
attribute vec4 aStart, aEnd;
attribute vec2 aFade;
varying vec3 vColor; varying float vAlpha;
uniform float uScale;
void main(){
  float t = aAge / aFade.y;
  vec4 look = mix(aStart, aEnd, t);
  vColor = look.rgb;
  vAlpha = aFade.x * min(1.0, t * 8.0) * (1.0 - t * t);
  vec4 wp = curveWorld(modelMatrix * vec4(position, 1.0));
  vec4 mv = viewMatrix * wp;
  gl_PointSize = look.w * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */`
varying vec3 vColor; varying float vAlpha;
uniform float uSoft;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, uSoft, d) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

// Keep the seven largest clean gaps when deaths scatter across the pool.
// Sending a few unchanged slots avoids unbounded bufferSubData calls.
const MAX_LOOK_RANGES = 8;
function markAppearance(buffer, first, end) {
  const ranges = buffer.updateRanges;
  const start = first * buffer.stride;
  const count = (end - first) * buffer.stride;
  if (ranges.length < MAX_LOOK_RANGES) {
    buffer.addUpdateRange(start, count);
    return;
  }
  const last = ranges[ranges.length - 1];
  let gap = start - last.start - last.count;
  let merge = -1;
  for (let i = 1; i < ranges.length; i++) {
    const prev = ranges[i - 1];
    const distance = ranges[i].start - prev.start - prev.count;
    if (distance < gap) { gap = distance; merge = i; }
  }
  if (merge < 0) {
    last.count = start + count - last.start;
    return;
  }
  const prev = ranges[merge - 1], next = ranges[merge];
  prev.count = next.start + next.count - prev.start;
  for (let i = merge; i < ranges.length - 1; i++) ranges[i] = ranges[i + 1];
  next.start = start; next.count = count;
  ranges[ranges.length - 1] = next;
}

class Pool {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.v = new Float32Array(max * 3);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    // The CPU still owns motion and expiry. Only position and the same
    // Float32 age used for expiry need to cross the bus on every frame.
    this.motion = new THREE.InterleavedBuffer(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InterleavedBuffer(new Float32Array(max * 10), 10).setUsage(THREE.DynamicDrawUsage);
    this.dirty = new Uint8Array(max);
    this.look.onUpload(() => {
      this.dirty.fill(0);
      this.look.clearUpdateRanges(); // Initial bufferData also consumes pending edits.
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.motion, 3, 0));
    g.setAttribute('aAge', new THREE.InterleavedBufferAttribute(this.motion, 1, 3));
    g.setAttribute('aStart', new THREE.InterleavedBufferAttribute(this.look, 4, 0));
    g.setAttribute('aEnd', new THREE.InterleavedBufferAttribute(this.look, 4, 4));
    g.setAttribute('aFade', new THREE.InterleavedBufferAttribute(this.look, 2, 8));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCurve: curveU.uCurve, uScale: { value: 300 }, uSoft: { value: additive ? 0.0 : 0.15 } },
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.CustomBlending,
    });
    if (!additive) { // premultiplied "over"
      this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    }
    this.points = new THREE.Points(g, this.mat);
    this.points.visible = false;
    this.points.frustumCulled = false; this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }
  emit(o) {
    if (this.n >= this.max) return;
    const i = this.n++, p = i * 4, k = i * 10;
    const motion = this.motion.array, look = this.look.array;
    motion[p] = o.x; motion[p + 1] = o.y; motion[p + 2] = o.z; motion[p + 3] = 0;
    this.v[i * 3] = o.vx || 0; this.v[i * 3 + 1] = o.vy || 0; this.v[i * 3 + 2] = o.vz || 0;
    this.grav[i] = o.gravity || 0; this.drag[i] = o.drag || 0;
    const c = o.color || [1, 1, 1], c1 = o.color1 || c;
    look[k] = c[0]; look[k + 1] = c[1]; look[k + 2] = c[2]; look[k + 3] = o.size || 0.3;
    look[k + 4] = c1[0]; look[k + 5] = c1[1]; look[k + 6] = c1[2]; look[k + 7] = o.size1 ?? look[k + 3];
    look[k + 8] = o.alpha ?? 1; look[k + 9] = o.life || 1;
    this.dirty[i] = 1;
  }
  update(dt) {
    const { motion, look, dirty, v, drag, grav } = this;
    const m = motion.array;
    let n = this.n, run = -1;
    // A hidden pool may be stepped many times before the next upload.
    // Rebuild only live, contiguous runs and keep flags until GL consumes them.
    look.clearUpdateRanges();
    for (let i = 0; i < n; i++) {
      const p = i * 4, j = i * 3;
      m[p + 3] += dt;
      if (m[p + 3] >= look.array[i * 10 + 9]) { this.copy(n - 1, i); n--; i--; continue; }
      const dr = Math.exp(-drag[i] * dt);
      v[j] *= dr; v[j + 1] = v[j + 1] * dr - grav[i] * dt; v[j + 2] *= dr;
      m[p] += v[j] * dt; m[p + 1] += v[j + 1] * dt; m[p + 2] += v[j + 2] * dt;
      if (dirty[i]) {
        if (run < 0) run = i;
      } else if (run >= 0) {
        markAppearance(look, run, i);
        run = -1;
      }
    }
    this.n = n;
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
    if (!n) return;
    motion.clearUpdateRanges();
    motion.addUpdateRange(0, n * 4);
    motion.needsUpdate = true;
    if (run >= 0) markAppearance(look, run, n);
    if (look.updateRanges.length) look.needsUpdate = true;
  }
  copy(from, to) {
    if (from === to) return;
    this.motion.array.copyWithin(to * 4, from * 4, from * 4 + 4);
    this.look.array.copyWithin(to * 10, from * 10, from * 10 + 10);
    this.v.copyWithin(to * 3, from * 3, from * 3 + 3);
    this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
    this.dirty[to] = 1;
  }
  shift(dx, dz) {
    const m = this.motion.array;
    for (let i = 0; i < this.n * 4; i += 4) { m[i] += dx; m[i + 2] += dz; }
  }
}

export class Particles {
  constructor(scene) {
    this.dust = new GroundDust(scene);
    this.add = new Pool(scene, 7000, true);
    this.norm = new Pool(scene, 3500, false);
    // debris cubes
    const MAXD = 400;
    this.dmax = MAXD; this.dn = 0;
    this.dp = new Float32Array(MAXD * 3); this.dv = new Float32Array(MAXD * 3); this.dl = new Float32Array(MAXD); this.dr = new Float32Array(MAXD * 3);
    this.debris = new THREE.InstancedMesh(rockGeometry(77, 0).scale(0.1, 0.085, 0.1), curveMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9 })), MAXD);
    this.debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXD * 3), 3);
    this.debris.count = 0; this.debris.frustumCulled = false; this.debris.castShadow = false;
    scene.add(this.debris);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.pv = new THREE.Vector3();
    this.solid = () => false;
  }
  setScale(h) { this.add.mat.uniforms.uScale.value = h * 0.55; this.norm.mat.uniforms.uScale.value = h * 0.55; }
  emit(o) { (o.additive === false ? this.norm : this.add).emit(o); }
  debrisBurst(x, y, z, color, n = 10) {
    for (let k = 0; k < n; k++) {
      if (this.dn >= this.dmax) break;
      const i = this.dn++;
      this.dp[i * 3] = x + Math.random() - 0.5; this.dp[i * 3 + 1] = y + Math.random() - 0.5; this.dp[i * 3 + 2] = z + Math.random() - 0.5;
      this.dv[i * 3] = (Math.random() - 0.5) * 4; this.dv[i * 3 + 1] = 2 + Math.random() * 4; this.dv[i * 3 + 2] = (Math.random() - 0.5) * 4;
      this.dl[i] = 0.7 + Math.random() * 0.6;
      this.dr[i * 3] = Math.random() * 6; this.dr[i * 3 + 1] = Math.random() * 6; this.dr[i * 3 + 2] = Math.random() * 6;
      const k2 = 0.8 + Math.random() * 0.35;
      this.debris.instanceColor.setXYZ(i, color[0] * k2, color[1] * k2, color[2] * k2);
    }
  }
  update(dt) {
    this.dust.update(dt, this.norm);
    this.add.update(dt); this.norm.update(dt);
    let n = this.dn;
    for (let i = 0; i < n; i++) {
      this.dl[i] -= dt;
      if (this.dl[i] <= 0) {
        const j = n - 1;
        for (let k = 0; k < 3; k++) { this.dp[i * 3 + k] = this.dp[j * 3 + k]; this.dv[i * 3 + k] = this.dv[j * 3 + k]; this.dr[i * 3 + k] = this.dr[j * 3 + k]; }
        this.dl[i] = this.dl[j];
        this.debris.instanceColor.setXYZ(i, this.debris.instanceColor.getX(j), this.debris.instanceColor.getY(j), this.debris.instanceColor.getZ(j));
        n--; i--; continue;
      }
      this.dv[i * 3 + 1] -= 18 * dt;
      const nx = this.dp[i * 3] + this.dv[i * 3] * dt, ny = this.dp[i * 3 + 1] + this.dv[i * 3 + 1] * dt, nz = this.dp[i * 3 + 2] + this.dv[i * 3 + 2] * dt;
      if (this.solid(nx, ny - 0.08, nz)) { this.dv[i * 3 + 1] *= -0.3; this.dv[i * 3] *= 0.6; this.dv[i * 3 + 2] *= 0.6; }
      else { this.dp[i * 3] = nx; this.dp[i * 3 + 1] = ny; this.dp[i * 3 + 2] = nz; }
      const sc = Math.min(1, this.dl[i] * 2.5);
      this.e.set(this.dr[i * 3] * this.dl[i], this.dr[i * 3 + 1] * this.dl[i], 0);
      this.q.setFromEuler(this.e); this.s.set(sc, sc, sc); this.pv.set(this.dp[i * 3], this.dp[i * 3 + 1], this.dp[i * 3 + 2]);
      this.m4.compose(this.pv, this.q, this.s); this.debris.setMatrixAt(i, this.m4);
    }
    this.dn = n; this.debris.count = n;
    uploadParticleRange(this.debris.instanceMatrix, n);
    uploadParticleRange(this.debris.instanceColor, n);
  }
  shift(dx, dz) {
    this.add.shift(dx, dz); this.norm.shift(dx, dz);
    for (let i = 0; i < this.dn; i++) { this.dp[i * 3] += dx; this.dp[i * 3 + 2] += dz; }
  }
}
