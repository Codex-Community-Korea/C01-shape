// CPU-simulated GPU-drawn particles (soft round points), plus block-debris cubes.
import * as THREE from 'three';
import { GroundDust } from './dust.js';
import { uploadParticleRange } from './particle-upload.js';
import { rockGeometry } from './sky.js';
import { CURVE_VERT, curveU, curveMaterial } from './curve.js';

const vert = /* glsl */`
${CURVE_VERT}
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying vec3 vColor; varying float vAlpha;
uniform float uScale;
void main(){
  vColor = aColor; vAlpha = aAlpha;
  vec4 wp = curveWorld(modelMatrix * vec4(position, 1.0));
  vec4 mv = viewMatrix * wp;
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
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

class Pool {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3); this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.alpha = new Float32Array(max); this.a0 = new Float32Array(max);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.attrP = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.attrC = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.attrS = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.attrA = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.attrP); g.setAttribute('aColor', this.attrC); g.setAttribute('aSize', this.attrS); g.setAttribute('aAlpha', this.attrA);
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
    this.points.frustumCulled = false; this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }
  emit(o) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx || 0; this.v[i * 3 + 1] = o.vy || 0; this.v[i * 3 + 2] = o.vz || 0;
    const c = o.color || [1, 1, 1], c1 = o.color1 || c;
    this.c0[i * 3] = c[0]; this.c0[i * 3 + 1] = c[1]; this.c0[i * 3 + 2] = c[2];
    this.c1[i * 3] = c1[0]; this.c1[i * 3 + 1] = c1[1]; this.c1[i * 3 + 2] = c1[2];
    this.s0[i] = o.size || 0.3; this.s1[i] = o.size1 != null ? o.size1 : this.s0[i];
    this.a0[i] = o.alpha != null ? o.alpha : 1;
    this.life[i] = o.life || 1; this.age[i] = 0; this.grav[i] = o.gravity || 0; this.drag[i] = o.drag || 0;
  }
  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.copy(n - 1, i); n--; i--; continue; }
      const t = this.age[i] / this.life[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= dr; this.v[i * 3 + 1] = this.v[i * 3 + 1] * dr - this.grav[i] * dt; this.v[i * 3 + 2] *= dr;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      for (let k = 0; k < 3; k++) this.col[i * 3 + k] = this.c0[i * 3 + k] + (this.c1[i * 3 + k] - this.c0[i * 3 + k]) * t;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * Math.min(1, t * 8) * (1 - t * t);
    }
    this.n = n;
    this.points.geometry.setDrawRange(0, n);
    uploadParticleRange(this.attrP, n);
    uploadParticleRange(this.attrC, n);
    uploadParticleRange(this.attrS, n);
    uploadParticleRange(this.attrA, n);
  }
  copy(from, to) {
    if (from === to) return;
    for (let k = 0; k < 3; k++) {
      this.p[to * 3 + k] = this.p[from * 3 + k]; this.v[to * 3 + k] = this.v[from * 3 + k];
      this.c0[to * 3 + k] = this.c0[from * 3 + k]; this.c1[to * 3 + k] = this.c1[from * 3 + k]; this.col[to * 3 + k] = this.col[from * 3 + k];
    }
    this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from]; this.size[to] = this.size[from];
    this.a0[to] = this.a0[from]; this.alpha[to] = this.alpha[from];
    this.life[to] = this.life[from]; this.age[to] = this.age[from]; this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
  }
  shift(dx, dz) { for (let i = 0; i < this.n; i++) { this.p[i * 3] += dx; this.p[i * 3 + 2] += dz; } }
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
