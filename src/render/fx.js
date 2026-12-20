// Visual effects built on the particle pools: explosions, sparks, rings, flashes, markers, camera shake.
import * as THREE from 'three';
import { curveMaterial } from './curve.js';
import { rand } from '../core/constants.js';

export class FX {
  constructor(scene, particles) {
    this.scene = scene; this.P = particles;
    this.shake = 0;
    this.lights = [];
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffaa55, 0, 30, 1.6); scene.add(l); this.lights.push({ l, life: 0, max: 1, peak: 0 }); }
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 64); this.ringGeo.rotateX(-Math.PI / 2);
    this.markers = [];
    this.beamGeo = new THREE.CylinderGeometry(0.25, 0.25, 1, 12, 1, true);
  }
  flash(x, y, z, color = 0xffaa55, peak = 30, dist = 30, dur = 0.5) {
    let s = this.lights.reduce((a, b) => (a.life < b.life ? a : b));
    s.l.position.set(x, y, z); s.l.color.set(color); s.l.distance = dist; s.life = dur; s.max = dur; s.peak = peak;
  }
  ring(x, y, z, r0, r1, color, dur = 0.6, opacity = 0.9) {
    const mat = curveMaterial(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const m = new THREE.Mesh(this.ringGeo, mat); m.position.set(x, y, z); m.frustumCulled = false; m.renderOrder = 6;
    this.scene.add(m); this.rings.push({ m, age: 0, dur, r0, r1, op: opacity });
  }
  // persistent pulsing ground marker + sky beam (meteor targets, waypoints)
  marker(x, y, z, color = 0xff3b3b, radius = 3, beam = true) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const mat = curveMaterial(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const r = new THREE.Mesh(this.ringGeo, mat); r.scale.setScalar(radius); g.add(r);
    const r2 = new THREE.Mesh(this.ringGeo, mat); r2.scale.setScalar(radius * 0.5); g.add(r2);
    let b = null;
    if (beam) {
      const bm = curveMaterial(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      b = new THREE.Mesh(this.beamGeo, bm); b.scale.set(1, 60, 1); b.position.y = 30; g.add(b);
    }
    g.traverse((o) => (o.frustumCulled = false)); g.renderOrder = 6;
    this.scene.add(g);
    const h = { g, r, r2, b, mat, radius, t: 0, alive: true, remove: () => { h.alive = false; this.scene.remove(g); } };
    this.markers.push(h);
    return h;
  }
  burst(x, y, z, o) {
    const n = o.n || 20;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() - (o.up ? 0.1 : 0.5)) * Math.PI;
      const sp = (o.speed || 5) * (0.4 + Math.random() * 0.8);
      this.P.emit({
        x: x + rand(-1, 1) * (o.spread || 0), y: y + rand(-1, 1) * (o.spread || 0), z: z + rand(-1, 1) * (o.spread || 0),
        vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + (o.vy || 0), vz: Math.sin(a) * Math.cos(e) * sp,
        life: (o.life || 0.8) * (0.6 + Math.random() * 0.8), size: o.size || 0.3, size1: o.size1 != null ? o.size1 : (o.size || 0.3) * 0.2,
        color: o.color, color1: o.color1, gravity: o.gravity || 0, drag: o.drag != null ? o.drag : 1.5, additive: o.additive !== false, alpha: o.alpha,
      });
    }
  }
  explosion(x, y, z, scale = 1, opts = {}) {
    this.burst(x, y, z, { n: 40 * scale, speed: 9 * scale, life: 0.7, size: 1.6 * scale, size1: 3.2 * scale, color: [3, 1.4, 0.4], color1: [0.8, 0.12, 0.04], drag: 3, spread: 0.6 * scale });
    this.burst(x, y, z, { n: 50 * scale, speed: 18 * scale, life: 0.9, size: 0.22, size1: 0.05, color: [4, 2.6, 1.0], color1: [2, 0.4, 0.1], gravity: 12, drag: 0.6, up: true });
    this.burst(x, y + 0.5, z, { n: 26 * scale, speed: 3 * scale, life: 3.2, size: 2.2 * scale, size1: 5 * scale, color: [0.22, 0.16, 0.14], color1: [0.4, 0.32, 0.28], gravity: -1.2, drag: 1.2, additive: false, alpha: 0.75, spread: 1.0 * scale });
    if (opts.dust) this.burst(x, y, z, { n: 30 * scale, speed: 7 * scale, life: 2.2, size: 1.2 * scale, size1: 3.5 * scale, color: opts.dust, color1: opts.dust, gravity: 2, drag: 2.5, additive: false, alpha: 0.6, up: true });
    if(opts.ring!==false)this.ring(x, y + 0.3, z, 0.5, 9 * scale, opts.ringColor || 0xffb060, 0.7);
    this.flash(x, y + 2, z, 0xff9a4a, 60 * scale, 30 * scale, 0.6);
  }
  sparks(x, y, z, color = [3, 2.2, 1], n = 8, speed = 5) {
    this.burst(x, y, z, { n, speed, life: 0.35, size: 0.12, size1: 0.02, color, gravity: 9, drag: 1, up: true });
  }
  puff(x, y, z, color = [0.7, 0.38, 0.24], n = 8, size = 0.7) {
    this.burst(x, y, z, { n, speed: 1.8, life: 1.1, size, size1: size * 2.4, color, gravity: -0.4, drag: 2.5, additive: false, alpha: 0.55, up: true });
  }
  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    for (const s of this.lights) {
      if (s.life > 0) { s.life -= dt; s.l.intensity = s.peak * Math.max(0, s.life / s.max) ** 2; } else s.l.intensity = 0;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.age += dt; const t = r.age / r.dur;
      if (t >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); continue; }
      const e = 1 - (1 - t) ** 3;
      r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.m.material.opacity = r.op * (1 - t);
    }
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const h = this.markers[i]; if (!h.alive) { this.markers.splice(i, 1); continue; }
      h.t += dt;
      const p = 0.5 + 0.5 * Math.sin(h.t * 8);
      h.mat.opacity = 0.45 + 0.5 * p;
      h.r2.scale.setScalar(h.radius * (0.3 + ((h.t * 0.8) % 1) * 0.7));
      h.r.rotation.y += dt;
    }
  }
  shift(dx, dz) {
    for (const r of this.rings) { r.m.position.x += dx; r.m.position.z += dz; }
    for (const h of this.markers) { h.g.position.x += dx; h.g.position.z += dz; }
  }
}
