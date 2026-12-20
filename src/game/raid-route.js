// Bounded detours around walls and out of caves. Use actual body contacts,
// including the footprint of a brute, instead of assuming the column top
// is walkable. Only moveBody advances the raider along these waypoints.
import { PHYSICS_STEP, W, wdist, wdelta, wrapf } from '../core/constants.js';
import { TERRAIN } from '../world/smooth.js';
import { collides, moveBody, support } from './physics.js';

const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function clearShot(world, p, tx, ty, tz) {
  const dx = wdelta(tx, p.x), dz = wdelta(tz, p.z), dy = ty - p.y - 1.6;
  const d = Math.hypot(dx, dy, dz) || 1;
  return !world.raycast(p.x, p.y + 1.6, p.z, dx / d, dy / d, dz / d, d, id => world.isSolidId(id));
}

// Check the rock beneath any building or canopy above a mined passage.
function buried(world, x, y, z, clearance = 3) {
  for (let top = world.groundY(x, z); top > y + clearance; top--)
    if (TERRAIN[world.get(Math.floor(x), top, Math.floor(z))]) return true;
  return false;
}

function waypoints(node, exiting) {
  const route = [];
  for (let q = node; q.from; q = q.from) route.push({ x: q.x, z: q.z, exiting });
  return route;
}

function raidRoute(world, a, tx, tz, reach, { shotY, ty, exiting = false }) {
  // Brutes need two adjacent cells. Smaller bodies fit in one voxel.
  const centre = v => a.hw > .5 ? wrapf(Math.round(v)) : Math.floor(v) + .5;
  const start = { x: centre(a.p.x), y: a.p.y, z: centre(a.p.z), steps: 0 };
  const goal = Math.max(reach, wdist(a.p.x, a.p.z, tx, tz) - 4);
  const floorY = exiting ? Math.min(ty, world.groundY(tx, tz) + 1) : 0;
  let avoidedDrop = false, opening = null;
  // Returning above the same column is valid when leaving a tunnel.
  const layer = y => exiting ? Math.floor(y) * W * W : 0;
  const seen = new Set([start.x + start.z * W + layer(start.y)]), open = [start];
  for (let budget = 420; open.length && budget > 0; budget--) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].score < open[best].score) best = i;
    const p = open[best];
    open[best] = open[open.length - 1]; open.pop();
    // The jump clears two blocks only with headroom. Check the midpoint
    // too, since raised decks and wreckage can be thinner than a voxel.
    let climb = collides(world, p.x, p.y + a.h, p.z, a.hw, 2.1) ? 0 : 2;
    if (!climb && !collides(world, p.x, p.y + a.h, p.z, a.hw, 1)) climb = 1;
    for (const [dx, dz] of directions) {
      const x = wrapf(p.x + dx), z = wrapf(p.z + dz), column = x + z * W;
      if (!exiting && seen.has(column)) continue;
      const y = support(world, x, p.y + climb - .002, z, a.hw, (exiting ? 2 : 12) + climb);
      if (!Number.isFinite(y) || y > p.y + 2) continue;
      // Don't take a one-way drop beneath the surface to approach a
      // target above. The usual two-block jump couldn't reverse it.
      if (y < p.y - 2 && ty > y + 2 && buried(world, x, y, z)) {
        avoidedDrop = true;
        continue;
      }
      const id = column + layer(y);
      const height = a.h + (exiting ? Math.max(0, p.y - y) : 0);
      if ((exiting && seen.has(id)) || collides(world, x, y, z, a.hw, height)) continue;
      // A hollow ledge won't trigger a jump. Walking under it would put
      // the raider back in the tunnel instead of on top of the ledge.
      if (exiting && y > p.y + 1 && !collides(world, x, p.y, z, a.hw, a.h)) continue;
      if (collides(world, p.x + dx * .5, Math.max(y, p.y), p.z + dz * .5, a.hw, a.h)) continue;
      seen.add(id);
      const distance = wdist(x, z, tx, tz), steps = p.steps + 1;
      const remaining = exiting ? Math.hypot(distance, ty - y) :
          shotY == null ? distance : Math.abs(distance - 10);
      const node = { x, y, z, steps, score: steps + 2 * remaining, from: p };
      if (exiting) {
        if (y > world.groundY(x, z)) {
          if (y >= floorY) return waypoints(node, true);
          opening ??= node;
        }
      } else if (shotY == null ? distance < goal :
          distance >= 8 && distance <= 12 && clearShot(world, node, tx, shotY, tz)) {
        return waypoints(node, false);
      }
      open.push(node);
    }
  }
  if (opening) return waypoints(opening, true);
  // A budget limit or a skipped drop doesn't prove the pocket is sealed.
  return open.length || avoidedDrop ? null : [];
}

// A raider can track the pilot directly below a roof without ever
// bumping a wall. Ignore brief crossings and retry after terrain edits.
function surfaceRoute(world, a, tx, ty, tz, reach, advancing) {
  if (a.route?.at(-1)?.exiting) return;
  // Melee pursuit stops within horizontal reach, even under a thin roof.
  // A low ceiling over the pilot still counts as part of the tunnel.
  const clearance = advancing || a.kind === 'spitter' ? 3 : 0;
  if (ty == null || ty < a.p.y + 1.5 || !buried(world, a.p.x, a.p.y, a.p.z, clearance) ||
      buried(world, tx, ty, tz, 0)) {
    a.nextExit = null;
    return;
  }
  a.nextExit ??= a.t + 1;
  if (a.t < a.nextExit) return;
  a.nextExit = a.t + 2;
  if (a.kind === 'spitter' && clearShot(world, a.p, tx, ty + 1, tz)) return;
  return raidRoute(world, a, tx, tz, reach, { ty, exiting: true });
}

// Keep firing on the normal cooldown. When cover blocks the shot, look
// for another position in the spitter's usual 8–12 m band.
export function seekFiringPosition(world, a, tx, ty, tz) {
  if (!clearShot(world, a.p, tx, ty, tz)) a.route = raidRoute(world, a, tx, tz, 12, { shotY: ty });
}

// Return true only for a distant, sealed-off raider that should withdraw
// without invoking the kill, loot or experience handlers.
export function stepRaider(world, a, dt, tx, tz, reach, advancing, engaged, ty) {
  if (!(dt > 0)) return false;
  // At 20 Hz a single integration loses enough height to miss a two-block ledge.
  const n = a.v.y > 0 ? Math.ceil(dt / PHYSICS_STEP) : 1;
  let blocked = false;
  for (let j = 0; j < n; j++) if (moveBody(world, a, dt / n).blocked) blocked = true;
  a.p.x = wrapf(a.p.x); a.p.z = wrapf(a.p.z);

  if (engaged) a.trappedAt = null;
  if (blocked && advancing) a.stuck += dt;
  else if (a.grounded) { a.stuck = 0; a.trappedAt = null; }
  if (!a.grounded) return false;
  const exit = surfaceRoute(world, a, tx, ty, tz, reach, advancing);
  if (exit?.length) {
    a.route = exit;
    a.stuck = 0;
    a.trappedAt = null;
    return false;
  }
  if (!blocked) return false;
  if (!advancing || a.stuck <= .65) {
    a.v.y = 7.5;
    return false;
  }
  a.stuck = 0;
  const spitter = a.kind === 'spitter';
  a.route = raidRoute(world, a, tx, tz, spitter ? 12 : reach, { ty });
  if (a.route?.length !== 0 || engaged || wdist(a.p.x, a.p.z, tx, tz) <= (spitter ? 18 : reach)) {
    a.trappedAt = null;
    return false;
  }
  a.trappedAt ??= a.t;
  return a.t - a.trappedAt > 30;
}
