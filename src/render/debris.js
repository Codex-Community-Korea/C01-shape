// Rock chunks that fly out when a block breaks: a pooled InstancedMesh with simple ballistic physics,
// bouncing on solid cells and shrinking away. Positions are stored near the player like other effects.
import * as THREE from 'three';
import { rockGeometry } from './sky.js';
import { uploadParticleRange } from './particle-upload.js';
import { curveMaterial } from './curve.js';

const MAX = 220;
export class Debris {
  constructor(scene, solidAt) {
    this.solidAt = solidAt;
    const mat = curveMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.05 }), null, 'debris');
    this.mesh = new THREE.InstancedMesh(rockGeometry(911, 1), mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.r = new Float32Array(MAX * 3); this.w = new Float32Array(MAX * 3);
    this.s = new Float32Array(MAX); this.age = new Float32Array(MAX); this.life = new Float32Array(MAX); this.col = new Float32Array(MAX * 3);
    this.n = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }
  // colour: [r,g,b] 0..1 (linear-ish block colour)
  burst(x, y, z, color, n = 7, power = 1) {
    for (let k = 0; k < n; k++) {
      let i = this.n < MAX ? this.n++ : (Math.random() * MAX) | 0;
      const a = Math.random() * Math.PI * 2, sp = (1.5 + Math.random() * 3) * power;
      this.p[i * 3] = x + (Math.random() - 0.5) * 0.6; this.p[i * 3 + 1] = y + (Math.random() - 0.3) * 0.5; this.p[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
      this.v[i * 3] = Math.cos(a) * sp; this.v[i * 3 + 1] = 2.5 + Math.random() * 4 * power; this.v[i * 3 + 2] = Math.sin(a) * sp;
      for (let j = 0; j < 3; j++) { this.r[i * 3 + j] = Math.random() * 6.3; this.w[i * 3 + j] = (Math.random() - 0.5) * 14; }
      this.s[i] = 0.05 + Math.random() * 0.11; this.age[i] = 0; this.life[i] = 1.4 + Math.random() * 1.2;
      const v = 0.75 + Math.random() * 0.4;
      this.col[i * 3] = color[0] * v; this.col[i * 3 + 1] = color[1] * v; this.col[i * 3 + 2] = color[2] * v;
    }
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.swap(i, --this.n); continue; }
      const o = i * 3;
      this.v[o + 1] -= 16 * dt;
      const nx = this.p[o] + this.v[o] * dt, ny = this.p[o + 1] + this.v[o + 1] * dt, nz = this.p[o + 2] + this.v[o + 2] * dt;
      if (this.solidAt(nx, ny - this.s[i], nz)) { // bounce and roll to a stop
        this.v[o + 1] = Math.abs(this.v[o + 1]) * 0.3; this.v[o] *= 0.55; this.v[o + 2] *= 0.55;
        for (let j = 0; j < 3; j++) this.w[o + j] *= 0.6;
        if (Math.abs(this.v[o + 1]) < 0.6) this.v[o + 1] = 0;
      } else { this.p[o] = nx; this.p[o + 1] = ny; this.p[o + 2] = nz; }
      for (let j = 0; j < 3; j++) this.r[o + j] += this.w[o + j] * dt;
      i++;
    }
    const m = this.mesh;
    for (let k = 0; k < this.n; k++) {
      const o = k * 3, fade = Math.min(1, (this.life[k] - this.age[k]) / 0.4);
      this._e.set(this.r[o], this.r[o + 1], this.r[o + 2]); this._q.setFromEuler(this._e);
      this._v.set(this.p[o], this.p[o + 1], this.p[o + 2]); this._s.setScalar(this.s[k] * fade);
      this._m.compose(this._v, this._q, this._s); m.setMatrixAt(k, this._m);
      m.setColorAt(k, this._c.setRGB(this.col[o], this.col[o + 1], this.col[o + 2]));
    }
    m.count = this.n;
    uploadParticleRange(m.instanceMatrix, this.n);
    uploadParticleRange(m.instanceColor, this.n);
  }
  swap(a, b) {
    for (const arr of [this.p, this.v, this.r, this.w, this.col]) for (let j = 0; j < 3; j++) arr[a * 3 + j] = arr[b * 3 + j];
    this.s[a] = this.s[b]; this.age[a] = this.age[b]; this.life[a] = this.life[b];
  }
}
