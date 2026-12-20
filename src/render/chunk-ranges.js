// Surface Nets emits the ground in height order, then the props in rows.
// Keep the first through the last potentially visible triangle in one draw.
// Spans always start on a complete triangle so gl_VertexID % 3 (terrain
// material barycentrics), original vertex order and collision data survive.
import { Box3, Frustum, Mesh, Sphere, Vector3 } from 'three';
import { curveU } from './curve.js';

const SPAN = 3 * 64;

function packed(attribute, size) {
  return attribute.isBufferAttribute && attribute.array instanceof Float32Array &&
    !attribute.normalized && attribute.itemSize === size && attribute.count * size === attribute.array.length;
}

export function canSplit(mesh, geometry, position, sway) {
  return mesh.constructor === Mesh && !mesh.material.wireframe && !geometry.index && !geometry.groups.length &&
    packed(position, 3) && position.count > SPAN && position.count % 3 === 0 &&
    (!sway || (packed(sway, 1) && sway.count === position.count));
}

// Use the same position scan for both the full box and the individual spans.
// A new attribute version (e.g. seated wreckage) invalidates both at once.
export function splitBounds(geometry) {
  const { position, aSway } = geometry.attributes;
  const xyz = position.array, sway = aSway?.array;
  const box = geometry.boundingBox ??= new Box3();
  box.makeEmpty();
  const spans = new Float32Array(6 * Math.ceil(position.count / SPAN));
  let peak = 0;
  for (let i = 0, j = 0; i < position.count; i += SPAN, j += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    const end = Math.min(i + SPAN, position.count);
    for (let k = i * 3; k < end * 3; k += 3) {
      const x = xyz[k], y = xyz[k+1], z = xyz[k+2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    box.min.x = Math.min(box.min.x, x0); box.min.y = Math.min(box.min.y, y0); box.min.z = Math.min(box.min.z, z0);
    box.max.x = Math.max(box.max.x, x1); box.max.y = Math.max(box.max.y, y1); box.max.z = Math.max(box.max.z, z1);
    let wind = 0;
    if (sway) {
      for (let k = i; k < end; k++) wind = Math.max(wind, sway[k]);
      peak = Math.max(peak, wind);
      wind = 1.5 * Math.max(wind, .76 * wind * wind);
    }
    spans[j] = x0 - .07 * wind; spans[j+1] = y0; spans[j+2] = z0 - .05 * wind;
    spans[j+3] = x1 + .07 * wind; spans[j+4] = y1; spans[j+5] = z1 + .05 * wind;
  }
  return { spans, peak };
}

// The span box includes the wind allowance. Its farthest corner gives
// an upper bound on the distance to every original vertex in the span.
function spanRadiusSq(spans, j, x, y, z) {
  const dx = Math.max(Math.abs(x - spans[j]), Math.abs(x - spans[j+3]));
  const dy = Math.max(Math.abs(y - spans[j+1]), Math.abs(y - spans[j+4]));
  const dz = Math.max(Math.abs(z - spans[j+2]), Math.abs(z - spans[j+5]));
  return dx*dx + dy*dy + dz*dz;
}

// Three uses this sphere to sort even meshes with frustumCulled disabled.
// Keep the unbent, unswayed centre and exact radius. Once a span fits
// inside the current sphere, scanning it cannot increase the radius.
export function sortSphere(geometry, spans) {
  const sphere = geometry.boundingSphere = new Sphere();
  const { x, y, z } = geometry.boundingBox.getCenter(sphere.center);
  const xyz = geometry.attributes.position.array;
  let maxSq = 0;
  for (let a = 0, j = 0; a < xyz.length; a += 3*SPAN, j += 6) {
    if (spans && spanRadiusSq(spans, j, x, y, z) <= maxSq) continue;
    const end = Math.min(a + 3*SPAN, xyz.length);
    for (let i = a; i < end; i += 3) {
      const dx = x - xyz[i], dy = y - xyz[i+1], dz = z - xyz[i+2];
      maxSq = Math.max(maxSq, dx*dx + dy*dy + dz*dz);
    }
  }
  sphere.radius = Math.sqrt(maxSq);
}

// Maximise n*x - q*x*x on one axis of the footprint. A concave
// parabola may peak inside the interval. Otherwise use the higher end.
function support(n, q, a, b) {
  const slope = n - q * (a + b);
  if (q > 0 && Math.abs(slope) < q * (b - a)) return n * n / (4 * q);
  const x = slope > 0 ? b : a;
  return x * (n - q * x);
}

function outside(xyz, i, dx, dz, p) {
  const x = xyz[i] + dx, z = xyz[i+2] + dz;
  return p.x*x + p.y*xyz[i+1] + p.z*z - p.q*(x*x + z*z) < p.edge;
}

// Reuse six plane equations across the spans. All coordinates are local
// except x and z, which are relative to the eye as in the vertex shader.
export class SpanClip {
  planes = Array.from({length:6}, () => ({}));

  lastFrustum = new Frustum();
  lastEye = new Vector3();
  revision = 0;

  begin({ eye, frustum }) {
    const curve = curveU.uCurve.value;
    if (this.curve === curve && this.lastEye.equals(eye) &&
        this.lastFrustum.planes.every((plane, i) => plane.equals(frustum.planes[i]))) return;
    this.lastFrustum.copy(frustum);
    this.lastEye.copy(eye);
    this.curve = curve;
    this.revision++;
  }

  // Bounds own this record, so replacing either attribute or updating
  // its version also discards the range. Earlier draws can change the
  // shared vertex allowance even when the camera and mesh are stationary.
  range(view, box, matrix, local) {
    const saved = local.clip ??= {};
    if (saved.revision === this.revision && saved.budget === this.remaining &&
        saved.x === matrix[12] && saved.y === matrix[13] && saved.z === matrix[14]) {
      this.remaining = saved.remaining;
      return saved;
    }
    const budget = this.remaining;
    this.prepare(view, box, matrix, local.wind);
    const count = local.position.count, spans = local.spans.length / 6;
    const start = this.count ? this.boundary(local, 0, spans, 1) : 0;
    const end = this.count && start < count ?
      this.boundary(local, spans-1, Math.floor(start / SPAN)-1, -1) : count;
    saved.revision = this.revision;
    saved.x = matrix[12]; saved.y = matrix[13]; saved.z = matrix[14];
    saved.budget = budget;
    saved.remaining = this.remaining;
    saved.start = start;
    saved.end = end;
    return saved;
  }

  prepare(view, box, matrix, wind) {
    const { min, max } = box;
    const { x, z } = view.eye;
    const k = curveU.uCurve.value;
    this.dx = matrix[12] - x;
    this.dz = matrix[14] - z;
    // Both wind endpoints lie inside the expanded footprint. Bound the
    // resulting change of y by the largest slope on each axis.
    const wx = .07 * wind, wz = .05 * wind;
    const wy = 2 * Math.abs(k) * (wx * Math.max(Math.abs(min.x-x), Math.abs(max.x-x)) +
      wz * Math.max(Math.abs(min.z-z), Math.abs(max.z-z)));
    this.count = 0;
    for (const { normal:n, constant:c } of view.frustum.planes) {
      // A plane that contains the whole padded mesh cannot reject a span.
      if (c + n.x*(n.x > 0 ? min.x : max.x) + n.y*(n.y > 0 ? min.y : max.y) +
          n.z*(n.z > 0 ? min.z : max.z) >= 0) continue;
      const p = this.planes[this.count++];
      p.x = n.x; p.y = n.y; p.z = n.z; p.q = k * n.y;
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      // Project the same .08 padding used by the mesh box onto this plane.
      p.limit = -c - n.x*x - n.y*matrix[13] - n.z*z - .08*(ax+ay+az);
      p.edge = p.limit - ax*wx - ay*wy - az*wz;
    }
  }

  intersects(data, j) {
    const { dx, dz } = this;
    for (let h = 0; h < this.count; h++) {
      const p = this.planes[h];
      if (p.y * data[p.y > 0 ? j+4 : j+1] +
          support(p.x, p.q, data[j]+dx, data[j+3]+dx) +
          support(p.z, p.q, data[j+2]+dz, data[j+5]+dz) < p.limit) return false;
    }
    return true;
  }

  // A span can straddle a plane even if its triangles don't. From the
  // outermost vertex, reject complete triangles behind the same plane.
  // Stop at the first uncertainty or when this frame's allowance runs out.
  skip(xyz, i, count, step) {
    const { dx, dz } = this;
    const limit = Math.min(count, this.remaining);
    for (let h = 0; h < this.count; h++) {
      const p = this.planes[h];
      if (!outside(xyz, i, dx, dz, p)) continue;
      let n = 1;
      while (n < limit && outside(xyz, i + n*step, dx, dz, p)) n++;
      this.remaining -= Math.min(n+1, limit);
      return n - n%3;
    }
    this.remaining--;
    return 0;
  }

  boundary(local, first, stop, step) {
    const { position, spans } = local;
    for (let i = first; i !== stop; i += step) {
      if (!this.intersects(spans, 6*i)) continue;
      const a = i*SPAN, b = Math.min(position.count, a+SPAN);
      const edge = step > 0 ? a : b;
      if (this.remaining < 3) return edge;
      const n = this.skip(position.array, 3*(step > 0 ? a : b-1), b-a, step*3);
      if (n < b-a) return edge + step*n;
    }
    return step > 0 ? position.count : 0;
  }
}

// Draw ranges belong to geometries. Change one only around the owner's
// colour draw, so a clone or an off-camera shadow pass sees the full buffer.
class Draw {
  range = { start: 0, count: 0 };
  before = (renderer, scene, camera, geometry) => {
    if (camera === this.camera && geometry === this.geometry && !scene.overrideMaterial) {
      this.full = geometry.drawRange;
      geometry.drawRange = this.range;
    }
  };
  after = () => {
    if (this.full) {
      this.geometry.drawRange = this.full;
      this.full = null;
    }
  };
  clear() {
    this.after(); // renderer threw before onAfterRender
    if (this.mesh.onBeforeRender === this.before) this.mesh.onBeforeRender = Mesh.prototype.onBeforeRender;
    if (this.mesh.onAfterRender === this.after) this.mesh.onAfterRender = Mesh.prototype.onAfterRender;
    this.mesh = this.camera = this.geometry = null;
  }
}

export function trimRange(mesh, camera, local, view, box, active, clip) {
  const matrix = mesh.matrixWorld.elements, { drawRange } = mesh.geometry;
  // Preserve custom draw ranges and user-supplied callbacks.
  if (drawRange.start !== 0 || drawRange.count !== Infinity || local.draw?.mesh ||
      mesh.onBeforeRender !== Mesh.prototype.onBeforeRender ||
      mesh.onAfterRender !== Mesh.prototype.onAfterRender) return true;
  const { start, end } = clip.range(view, box, matrix, local);
  const count = local.position.count;
  if (start >= end) return false;
  if (start || end < count) {
    const draw = local.draw ??= new Draw();
    draw.mesh = mesh;
    draw.geometry = mesh.geometry;
    draw.camera = camera;
    draw.range.start = start;
    draw.range.count = end - start;
    mesh.onBeforeRender = draw.before;
    mesh.onAfterRender = draw.after;
    active.push(draw);
  }
  return true;
}
