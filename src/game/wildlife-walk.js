import { G } from '../core/state.js';
import { wdelta, wdist2 } from '../core/constants.js';
import { findFooting } from './wildlife-sites.js';

const returning = new WeakSet();
export function isReturning(site) { return returning.has(site); }
export function setReturning(site, value) {
  if (value) returning.add(site);
  else returning.delete(site);
}
const pace = { titan:1.3, horn: .46, frost: .66, tide: .29, whisker: .41, sand: .52, coal: .58, red: .48 };
const clearance = { titan: 4.6, horn: 1.9, frost: 1.5, tide: 1.6, whisker: 1.6, sand: 1.7, coal: 1.7, red: 1.8 };

// Allow an animal already inside another footprint to move out, never farther in.
function blocked(a, x, z, other, radius) {
  if (!other || Math.abs(other.y - a.y) >= 2.5) return false;
  const range = wdist2(x, z, other.x, other.z);
  return range < radius * radius && range <= wdist2(a.x, a.z, other.x, other.z);
}

function stride(site, a, dx, dz, length, limit, occupied, self) {
  const x = a.x + dx, z = a.z + dz;
  // A flood may force the first safe foothold outside the patrol radius.
  // Allow a return from that position without extending the chase boundary.
  const home2 = wdist2(x, z, site.x, site.z);
  if (home2 > limit * limit && home2 >= wdist2(a.x, a.z, site.x, site.z)) return null;
  const titan = site.key === 'titan';
  if (blocked(a, x, z, G.expedition?.p, titan ? 5.4 : 3.1)) return null;
  for (const other of occupied) {
    if (other !== self && blocked(a, x, z, other, clearance[site.key] ?? 1.7)) return null;
  }

  // Only sample this foothold. A ring search could teleport across a pit.
  const next = findFooting(site, x, z, 0);
  const climb = titan ? .85 + length * .7 : .08 + length * .7;
  return next && Math.abs(next.y - a.y) <= climb ? next : null;
}

export function stepWildlife(site, anchor, mode, facing, dt, speed = 0, occupied = []) {
  const flee = mode === 'flee', chase = speed > 0;
  if (!anchor || !(dt > 0) || !Number.isFinite(speed) || !Number.isFinite(facing)) return anchor;
  if (!chase && !flee && mode !== 'walk') return anchor;

  const dx = wdelta(site.x, anchor.x), dz = wdelta(site.z, anchor.z);
  const home = Math.hypot(dx, dz);
  const titan = site.key === 'titan', dash = titan && mode === 'attack';
  const radius = titan ? 9 : site.id === 'lava' ? 1.6 : site.id === 'crash' ? 2.2 : 3.5;
  if (home >= radius) returning.add(site);
  if (home < radius * .3) returning.delete(site);
  if (!chase && !flee && returning.has(site)) facing = Math.atan2(dx, dz);

  const gap = clearance[site.key] ?? 1.7;
  let awayX = 0, awayZ = 0;
  for (const other of occupied) {
    if (!other || other === anchor || Math.abs(other.y - anchor.y) >= 2.5) continue;
    const x = wdelta(anchor.x, other.x), z = wdelta(anchor.z, other.z);
    const d2 = x*x + z*z;
    if (!d2 || d2 >= gap*gap) continue;
    const push = gap / Math.sqrt(d2) - 1;
    awayX += x * push;
    awayZ += z * push;
  }
  if (!dash && (awayX || awayZ)) facing = Math.atan2(awayX, awayZ);

  const limit = chase ? (titan ? 32 : 10) : radius + 1.4;
  const travel = Math.min(dt, .1) * (chase ? speed : flee ? 2.4 : pace[site.key] ?? .48);
  // Probe short segments even during a charge, including across the world seam.
  const count = Math.ceil(travel / (titan ? .35 : .18)), length = travel / count;
  const sx = Math.sin(facing) * length, sz = Math.cos(facing) * length;
  let current = anchor;
  for (let i = 0; i < count; ++i) {
    // A telegraphed charge hits a wall rather than turning after the pilot.
    const next = stride(site, current, sx, sz, length, limit, occupied, anchor)
      || (!dash && (stride(site, current, sz, -sx, length, limit, occupied, anchor)
      || stride(site, current, -sz, sx, length, limit, occupied, anchor)));
    if (!next) break;
    current = next;
  }
  return current;
}
