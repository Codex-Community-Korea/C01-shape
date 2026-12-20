import { Object3D, Quaternion, Scene, Vector3, Mesh, MeshStandardMaterial, Color } from 'three';
import { resolveContact } from '../core/physics.js';
import { rockGeometry } from '../render/sky.js';
import { curveObject } from '../render/curve.js';
import { PHYSICS_STEP as STEP, GRAVITY, lerp, near, wdelta, wrapi } from '../core/constants.js';
import { G } from '../core/state.js';
import { B } from '../data/blocks.js';
import { TERRAIN } from '../world/smooth.js';

const ISO = 0.5;
const NORMAL_STEP = 0.35;
const DENSITY_SLOPE_BOUND = Math.sqrt(3);
const HIT_SPEED = 0.5;
const SLEEP_SPEED_SQ = 0.08 ** 2;
const GRAD_EPS = 1e-6;

export function density(world, x, y, z) {
  x -= 0.5; y -= 0.5; z -= 0.5;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const x0 = wrapi(ix), x1 = wrapi(ix + 1);
  const z0 = wrapi(iz), z1 = wrapi(iz + 1);
  const a = lerp(TERRAIN[world.get(x0, iy, z0)], TERRAIN[world.get(x1, iy, z0)], fx);
  const b = lerp(TERRAIN[world.get(x0, iy + 1, z0)], TERRAIN[world.get(x1, iy + 1, z0)], fx);
  const c = lerp(TERRAIN[world.get(x0, iy, z1)], TERRAIN[world.get(x1, iy, z1)], fx);
  const d = lerp(TERRAIN[world.get(x0, iy + 1, z1)], TERRAIN[world.get(x1, iy + 1, z1)], fx);
  return lerp(lerp(a, b, fy), lerp(c, d, fy), fz);
}

function outwardGradient(world, x, y, z, h, out) {
  const dx = density(world, x - h, y, z) - density(world, x + h, y, z);
  const dy = density(world, x, y - h, z) - density(world, x, y + h, z);
  const dz = density(world, x, y, z - h) - density(world, x, y, z + h);
  out.x = dx / (2 * h);
  out.y = dy / (2 * h);
  out.z = dz / (2 * h);
  return out;
}

export function surfaceNormal(world, x, y, z, out) {
  outwardGradient(world, x, y, z, NORMAL_STEP, out);
  const length = Math.hypot(out.x, out.y, out.z) || 1;
  out.x /= length;
  out.y /= length;
  out.z /= length;
  return out;
}

export function surfaceY(world, x, y, z) {
  const bottom = y - 2.5;
  let hi = y;
  let above = density(world, x, hi, z);
  // Density along this ray is linear between successive block centres.
  let next = Math.ceil(y - 0.5) - 0.5;
  while (hi > bottom) {
    const lo = Math.max(bottom, next);
    const below = density(world, x, lo, z);
    if (above <= ISO && below >= ISO && below > above) {
      if (above === ISO) return hi;
      if (below === ISO) return lo;
      // The two samples already bracket a single linear segment, including
      // partial intervals at the start and end of the probe.
      return lo + (hi - lo) * ((below - ISO) / (below - above));
    }
    hi = lo;
    above = below;
    next -= 1;
  }
  return null;
}

// A second gradient can recover the direction when the centre lies on a
// density plateau. In fully buried, locally uniform rock, escape upward.
function penetration(world, p, r, n) {
  const { x, y, z } = p;
  const d = density(world, x, y, z);
  // Each partial derivative of trilinear occupancy is at most one.
  if (d + DENSITY_SLOPE_BOUND * r < ISO) return 0;
  let grad = outwardGradient(world, x, y, z, NORMAL_STEP, n).length();
  if (grad < GRAD_EPS) {
    grad = outwardGradient(world, x, y, z, Math.max(2 * NORMAL_STEP, r), n).length();
    if (grad < GRAD_EPS) {
      n.set(0, 1, 0);
      return d > ISO ? r : 0;
    }
  }
  n.multiplyScalar(1 / grad);
  const distance = (ISO - d) / grad;
  if (d >= ISO) return r - distance;

  // Check the estimate along the normal, including radii that reach back
  // into the field from its saturated air side.
  const edge = density(world, x - n.x * r, y - n.y * r, z - n.z * r);
  if (edge < ISO) return Math.max(0, r - distance);
  let lo = 0, hi = r;
  let probe = Math.min(r, distance);
  for (let i = 0; i < 9; i++) {
    if (density(world, x - n.x * probe, y - n.y * probe, z - n.z * probe) >= ISO) hi = probe;
    else lo = probe;
    probe = (lo + hi) * 0.5;
  }
  return r - probe;
}

function wake(body) {
  body.sleeping = false;
  body.quiet = 0;
  body.checkIn = 0.25;
}

export class Rigid {
  constructor(scene) {
    this.scene = scene;
    this.bodies = [];
    this.elapsed = 0;
    this.updating = false;
    this.normal = new Vector3();
    this.rotation = new Quaternion();
  }

  add({ mesh, r, p, v, w, bounce = 0.35, friction = 0.6, life = Infinity, onSettle, onHit }) {
    if (!(r > 0) || !Number.isFinite(r)) throw new RangeError('Rigid body radius must be positive and finite');
    const body = {
      mesh, r, bounce, friction, life, onSettle, onHit,
      p: new Vector3().copy(p), v: new Vector3().copy(v),
      w: w ? new Vector3().copy(w) : new Vector3(),
      scale: mesh.scale.clone(),
      index: this.bodies.length,
    };
    wake(body);
    this.bodies.push(body);
    this._place(body, G.player?.p);
    this.scene.add(mesh);
    return body;
  }

  // tumbling rock fragments (mining, impacts): small spheres of rock that bounce, roll down slopes and fade
  chunks(x, y, z, rgb, n = 2, opts = {}) {
    if (!this.geos) { this.geos = [rockGeometry(311, 0).scale(0.16, 0.13, 0.15), rockGeometry(97, 0).scale(0.11, 0.1, 0.12), rockGeometry(53, 0).scale(0.21, 0.16, 0.19)]; this.mats = new Map(); }
    const key = rgb.map((c) => Math.round(c * 20)).join(',') + (opts.hot ? 'h' : '');
    let mat = this.mats.get(key);
    if (!mat) {
      mat = new MeshStandardMaterial({ color: new Color(rgb[0], rgb[1], rgb[2]), roughness: 0.9, emissive: opts.hot ? new Color(1.0, 0.35, 0.08) : new Color(0, 0, 0), emissiveIntensity: opts.hot ? 2.2 : 0 });
      this.mats.set(key, mat);
    }
    for (let i = 0; i < n; i++) {
      while (this.bodies.filter(Boolean).length >= 32) { const old = this.bodies.find(Boolean); if (!old) break; this.remove(old); }
      const g = this.geos[(i + Math.floor(x * 7 + z * 3)) % 3];
      const m = new Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; curveObject(m);
      const sp = opts.speed || 2.4, a = Math.random() * Math.PI * 2;
      const r = g === this.geos[2] ? 0.18 : g === this.geos[0] ? 0.14 : 0.1;
      this.add({ mesh: m, r, p: { x: x + Math.cos(a) * 0.2, y, z: z + Math.sin(a) * 0.2 }, v: { x: Math.cos(a) * sp * (0.4 + Math.random() * 0.6), y: (opts.up || 3) * (0.6 + Math.random() * 0.6), z: Math.sin(a) * sp * (0.4 + Math.random() * 0.6) },
        w: { x: Math.random() * 8 - 4, y: Math.random() * 8 - 4, z: Math.random() * 8 - 4 }, bounce: 0.32, friction: 0.55, life: opts.life || 7 + Math.random() * 3 });
    }
  }

  remove(body) {
    const i = body.index;
    if (this.bodies[i] !== body) return;
    this.bodies[i] = null;
    body.index = -1;
    this.scene.remove(body.mesh);
    if (!this.updating) this._compact();
  }

  impulse(x, y, z, radius, strength) {
    if (!(radius > 0) || !strength) return;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (!b) continue;
      const dx = wdelta(b.p.x, x), dy = b.p.y - y, dz = wdelta(b.p.z, z);
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= radius) continue;
      const kick = strength * (1 - dist / radius);
      if (dist > 0) b.v.addScaledVector(this.normal.set(dx, dy, dz), kick / dist);
      else b.v.y += kick;
      const horizontal = Math.hypot(dx, dz);
      if (horizontal > 0) {
        b.w.addScaledVector(this.normal.set(-dz, 0, dx), kick / (b.r * horizontal));
      } else b.w.x += kick / b.r;
      wake(b);
    }
  }

  update(dt) {
    this._update(dt, G.world);
  }

  _update(dt, world) {
    if (this.updating || dt < 0 || !Number.isFinite(dt)) return;
    this.updating = true;
    const count = this.bodies.length;
    const player = G.player?.p;
    try {
      this.elapsed += dt;
      while (this.elapsed + 1e-10 >= STEP) {
        this._tick(world, count);
        this.elapsed = Math.max(0, this.elapsed - STEP);
      }

      for (let i = 0; i < count; i++) {
        const b = this.bodies[i];
        if (!b) continue;
        b.life -= dt;
        if (b.life <= 0 || b.p.y < -10) this.remove(b);
        else this._place(b, player);
      }
    } finally {
      this.updating = false;
      this._compact();
    }
  }

  _tick(world, count) {
    for (let i = 0; i < count; i++) {
      const b = this.bodies[i];
      if (!b?.sleeping) continue;
      b.checkIn -= STEP;
      if (b.checkIn > 1e-10) continue;
      b.checkIn += 0.25;
      // Allow a small gap to account for the contact solver's tolerance.
      const gap = Math.min(0.025, b.r * 0.1);
      const n = this.normal;
      if (!world || penetration(world, b.p, b.r + gap, n) <= 0 || n.y <= 0.2) wake(b);
    }

    let left = STEP;
    while (left > 1e-10) {
      let dt = left;
      for (let i = 0; i < count; i++) {
        const b = this.bodies[i];
        if (!b || b.sleeping) continue;
        const travel = Math.min(0.125, b.r * 0.25);
        dt = Math.min(dt, travel / (b.v.length() + GRAVITY * left));
      }
      for (let i = 0; i < count; i++) {
        const b = this.bodies[i];
        if (!b || b.sleeping) continue;
        b.v.y -= GRAVITY * dt;
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < -10) this.remove(b);
      }
      // Resolve pairs before terrain so separation cannot leave a body
      // embedded in the floor at the end of the substep.
      for (let i = 0; i < count; i++) {
        const a = this.bodies[i];
        if (!a) continue;
        for (let j = i + 1; j < count && a.index >= 0; j++) {
          const b = this.bodies[j];
          if (b && !(a.sleeping && b.sleeping)) this._pair(a, b);
        }
      }
      for (let i = 0; i < count; i++) {
        const b = this.bodies[i];
        if (b && !b.sleeping) this._terrain(b, world, dt);
      }
      left -= dt;
    }
  }

  _terrain(body, world, dt) {
    const { p, v, w, r, mesh } = body;
    const n = this.normal;
    const depth = world ? penetration(world, p, r, n) : 0;
    let hitSpeed = 0, settled = false;
    if (depth > 0) {
      p.addScaledVector(n, Math.min(depth, r * 0.5, 0.1));
      const inwardSpeed = -v.dot(n);
      if (inwardSpeed > 0) {
        // A centre already inside the solid gets positional recovery and
        // stops moving inward. Bouncing it can launch a deeply buried body.
        const restitution = depth < r && inwardSpeed >= HIT_SPEED ? body.bounce : 0;
        resolveContact(v,n,restitution,body.friction);
        if (inwardSpeed >= HIT_SPEED) hitSpeed = inwardSpeed;
      }
      if (n.y > 0.2) {
        w.crossVectors(v, n).multiplyScalar(1 / r);
        if (v.lengthSq() < SLEEP_SPEED_SQ && depth < r * 0.1) {
          body.quiet += dt;
          settled = body.quiet >= 0.6;
        } else body.quiet = 0;
      } else body.quiet = 0;
    } else body.quiet = 0;

    const speed = w.length();
    if (speed > 0) {
      const halfAngle = speed * dt * 0.5;
      const k = Math.sin(halfAngle) / speed;
      this.rotation.set(w.x * k, w.y * k, w.z * k, Math.cos(halfAngle));
      mesh.quaternion.premultiply(this.rotation).normalize();
    }
    if (settled) {
      body.sleeping = true;
      body.checkIn = 0.25;
      v.set(0, 0, 0);
      w.set(0, 0, 0);
      body.onSettle?.();
    }
    if (hitSpeed && body.index >= 0) body.onHit?.(hitSpeed);
  }

  _pair(a, b) {
    const dx = wdelta(b.p.x, a.p.x), dy = b.p.y - a.p.y, dz = wdelta(b.p.z, a.p.z);
    const radii = a.r + b.r;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= radii * radii) return;
    const n = this.normal;
    const distance = Math.sqrt(distSq);
    if (distance > 0) n.set(dx, dy, dz).multiplyScalar(1 / distance);
    else n.set(1, 0, 0);

    const closing = (a.v.x - b.v.x) * n.x + (a.v.y - b.v.y) * n.y + (a.v.z - b.v.z) * n.z;
    const push = Math.min((radii - distance) * 0.5, a.r * 0.5, b.r * 0.5, 0.1);
    if (a.sleeping) wake(a);
    if (b.sleeping) wake(b);
    a.p.addScaledVector(n, -push);
    b.p.addScaledVector(n, push);
    if (closing <= 0) return;
    const bounce = closing >= HIT_SPEED ? Math.min(a.bounce, b.bounce) : 0;
    const kick = closing * (1 + bounce) * 0.5;
    a.v.addScaledVector(n, -kick);
    b.v.addScaledVector(n, kick);
    if (closing >= HIT_SPEED) {
      a.onHit?.(closing);
      if (b.index >= 0) b.onHit?.(closing);
    }
  }

  _place(body, player) {
    const { mesh, p, scale, life } = body;
    mesh.position.set(player ? near(p.x, player.x) : p.x, p.y, player ? near(p.z, player.z) : p.z);
    mesh.scale.copy(scale).multiplyScalar(Math.min(1, Math.max(0, life / 0.6)));
  }

  _compact() {
    let write = 0;
    for (let read = 0; read < this.bodies.length; read++) {
      const b = this.bodies[read];
      if (!b) continue;
      this.bodies[write] = b;
      b.index = write++;
    }
    this.bodies.length = write;
  }
}

export function _selfTest(world) {
  // Local occupancy fixtures give repeatable flat and 45-degree terrain
  // without editing the caller's world.
  const fixture = {
    get(x, y, z) {
      if (x >= 0 && x < 48 && z >= 0 && z < 16) {
        return y < (x < 12 ? 8 : 34 - x) ? B.REGOLITH : B.AIR;
      }
      return world.get(x, y, z);
    },
  };
  const rigid = new Rigid(new Scene());
  const flat = rigid.add({ mesh: new Object3D(), r: 0.2, p: { x: 6, y: 10, z: 8 }, v: { x: 0, y: 0, z: 0 } });
  const slope = rigid.add({ mesh: new Object3D(), r: 0.2, p: { x: 22, y: 14, z: 8 }, v: { x: 0, y: 0, z: 0 } });
  let rolled = false;
  for (let i = 0; i < 360; i++) {
    rigid._update(STEP, fixture);
    if (slope.p.x > 22.3 && Math.abs(slope.mesh.quaternion.z) > 0.05) rolled = true;
  }
  return { restY: flat.p.y, rolled };
}
