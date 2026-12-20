// Residents walk on terrain. The physics contact grid also includes the tops
// of sloping domes, rover tyres and machinery. Keep these off the route.
import { G } from '../core/state.js';
import { W, wrapf, wdelta, wdist, wdist2 } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { TERRAIN } from '../world/smooth.js';
import { collides, support } from './physics.js';

export const CREW_R = .28, CREW_H = 1.66;
const PILOT_CLEARANCE = .78;
// A suit's shoulders and a foundation lip extend beyond the boot radius.
// A one-cell passage still has room for a resident down its centre.
const WALL_CLEARANCE = .39;
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function terrain(x, z) {
  const world = G.world, y = world.floorY(x, z) + 1;
  if (y <= (G.water?.level ?? -Infinity)) return;
  const id = world.get(x, y - 1, z);
  if (TERRAIN[id] || (id === B.AIR && world.solidAt(x, y - 1, z))) return y;
}

function occupied(x, y, z, crew, self, spacing) {
  const p = G.player.p;
  if (y < p.y + 1.82 && y + CREW_H > p.y && wdist2(x, z, p.x, p.z) < PILOT_CLEARANCE ** 2) return true;
  if (G.expedition?.intersects?.(x, z, CREW_R * 2, CREW_R * 2, y, CREW_H)) return true;
  const clearance2 = spacing * spacing;
  for (const other of crew) {
    if (other === self || other.sheltered || Math.abs(other.p.y - y) >= CREW_H) continue;
    // Most residents in the settlement are already clear on the first axis.
    const dx = wdelta(x, other.p.x);
    if (dx * dx >= clearance2) continue;
    const dz = wdelta(z, other.p.z);
    if (dx * dx + dz * dz < clearance2) return true;
  }
  return false;
}

// Use the highest natural floor touched by the boots during a one-block
// transition. Reject unsupported edges, even when a mesh could catch a fall.
export function crewFloor(x, z, crew, self, spacing = .76, margin = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let y = terrain(ix, iz);
  if (!y) return;
  for (const b of G.buildings.list) {
    if (Math.abs(wdelta(x, b.cx)) < b.w / 2 + WALL_CLEARANCE + margin &&
        Math.abs(wdelta(z, b.cz)) < b.d / 2 + WALL_CLEARANCE + margin) return;
  }
  let low = y;
  for (let j = Math.floor(z - CREW_R); j <= z + CREW_R; j++) {
    for (let i = Math.floor(x - CREW_R); i <= x + CREW_R; i++) {
      if (i === ix && j === iz) continue;
      const dx = Math.max(0, Math.abs(i + .5 - x) - .5);
      const dz = Math.max(0, Math.abs(j + .5 - z) - .5);
      if (dx * dx + dz * dz >= CREW_R ** 2) continue;
      const h = terrain(i, j);
      if (!h) return;
      low = Math.min(low, h);
      y = Math.max(y, h);
      if (y - low > 1) return;
    }
  }
  if (occupied(x, y, z, crew, self, spacing) ||
      collides(G.world, x, y, z, CREW_R + margin, CREW_H) ||
      support(G.world, x, y, z, CREW_R) !== y) return;
  return y;
}

// If the pilot walks into somebody, yield by just the overlap instead of
// respawning on a different tile. A small lateral bias avoids being pushed
// along the pilot's entire path when approached exactly head-on.
export function yieldToPilot(c, crew) {
  const { p } = c, pilot = G.player.p;
  const dx = wdelta(p.x, pilot.x), dz = wdelta(p.z, pilot.z);
  if (Math.hypot(dx, dz) >= PILOT_CLEARANCE) return false;
  const a = Math.atan2(dx, dz);
  for (const turn of [.12, -.12, .6, -.6]) {
    const x = wrapf(pilot.x + Math.sin(a + turn) * (PILOT_CLEARANCE + .03));
    const z = wrapf(pilot.z + Math.cos(a + turn) * (PILOT_CLEARANCE + .03));
    const y = crewFloor(x, z, crew, c);
    if (!y || Math.abs(y - p.y) > 1) continue;
    p.set(x, y, z);
    c.route = null;
    return true;
  }
  return false;
}

// Check the requested point first, then expanding rings of voxel centres.
// A base, a pod and a crew member displaced by flooding use the same rules.
export function crewSpot(x, z, crew, self, radius = 14, avoid) {
  function trySpot(x, z) {
    x = wrapf(x); z = wrapf(z);
    if (avoid?.(x, z)) return;
    const y = crewFloor(x, z, crew, self, 1.3);
    if (!y) return;
    let exits = 0;
    for (const [dx, dz] of directions) {
      if (G.world.floorY(x + dx, z + dz) + 1 < y - 1) return;
      const h = crewFloor(wrapf(x + dx), wrapf(z + dz), crew, self);
      if (h && Math.abs(h - y) <= 1) exits++;
    }
    if (exits >= 2) return { x, y, z };
  }
  let spot = trySpot(x, z);
  if (spot) return spot;
  const cx = Math.floor(x) + .5, cz = Math.floor(z) + .5;
  if (cx !== x || cz !== z) {
    spot = trySpot(cx, cz);
    if (spot) return spot;
  }
  for (let r = 1; r <= radius; r++) {
    for (let j = 0; j < r * 2; j++) {
      const i = j % 2 ? -(j + 1) / 2 : j / 2;
      spot = trySpot(cx + i, cz - r) || trySpot(cx + r, cz + i) ||
        trySpot(cx - i, cz + r) || trySpot(cx - r, cz - i);
      if (spot) return spot;
    }
  }
}

// Check short lines before planning and when removing grid corners. Motion
// still checks each actual step so edits and moving bodies take effect now.
function clearLine(a, b, crew, self, margin = .08) {
  const dx = wdelta(b.x, a.x), dz = wdelta(b.z, a.z);
  const length = Math.hypot(dx, dz), n = Math.ceil(length / .21);
  let y = a.y;
  // At a tight exit or after a failed turn, the first ordinary sample
  // can already be past a foundation corner that blocks the leading boot.
  if (a === self.p && (self.failures || !margin) && length > .01) {
    const h = crewFloor(wrapf(a.x + dx * .01 / length), wrapf(a.z + dz * .01 / length), crew, self);
    if (!h || Math.abs(h - y) > 1) return false;
  }
  for (let i = 1; i <= n; i++) {
    // Leave room to round a corner between samples. Orders may end tight
    // against a wall, so only the intervening stretch needs this margin.
    const h = crewFloor(wrapf(a.x + dx * i / n), wrapf(a.z + dz * i / n),
      crew, self, .8, i === n ? 0 : margin);
    if (!h || Math.abs(h - y) > 1) return false;
    y = h;
  }
  return true;
}

// When two people meet in a doorway, give one the right of way. The
// other can take a short checked leg into open space and resume the same
// order, even if the occupied doorway cuts the entire route in two.
function yieldRoute(c, crew) {
  const p = c.p;
  // An optional errand can be changed. For explicit orders also handle
  // a stand-off in a single-file passage that cannot be routed around.
  const ordered = c.goal !== c.errand;
  for (const other of crew) {
    if (other === c) break;
    if (other.sheltered || !other.goal || Math.abs(other.p.y - p.y) > 1 ||
        wdist2(p.x, p.z, other.p.x, other.p.z) > (ordered ? 1.6 : 1.2) ** 2) continue;
    const dx = wdelta(p.x, other.p.x), dz = wdelta(p.z, other.p.z);
    const away = Math.atan2(dx, dz);
    for (const turn of [-1.1, 1.1, -.6, .6, 0]) {
      if (turn === 0 && ordered) continue;
      const x = wrapf(p.x + Math.sin(away + turn) * 1.35), z = wrapf(p.z + Math.cos(away + turn) * 1.35);
      const y = crewFloor(x, z, crew, c, 1);
      if (y && Math.abs(y - p.y) <= 1 && clearLine(p, {x, z}, crew, c)) return [{x, z}];
    }
    if (!ordered) continue;
    // In a one-cell lane, back out to the first opening beside it.
    const sx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0, sz = sx ? 0 : Math.sign(dz);
    for (let i = 1; i <= 10; i++) {
      const x = wrapf(Math.floor(p.x) + .5 + sx * i), z = wrapf(Math.floor(p.z) + .5 + sz * i);
      const y = crewFloor(x, z, crew, c);
      if (!y) break;
      for (const side of [-1, 1]) {
        const exit = {x: wrapf(x + side * sz), z: wrapf(z - side * sx), pause: 1};
        if (clearLine({x, y, z}, exit, crew, c) && clearLine(p, {x, z}, crew, c, 0))
          return [{x, z}, exit];
      }
    }
  }
}

// Split a grid corner into two smaller turns. On a right angle the
// midpoint cuts in by .095 on each axis, within the .11 left beside a
// foundation. Check the actual ground and occupants before using the cut.
function roundCorner(from, corner, to, crew, self) {
  const ax = wdelta(from.x, corner.x), az = wdelta(from.z, corner.z);
  const bx = wdelta(to.x, corner.x), bz = wdelta(to.z, corner.z);
  const a = Math.hypot(ax, az), b = Math.hypot(bx, bz);
  if (Math.min(a, b) < .65) return;
  const dot = (ax * bx + az * bz) / (a * b);
  if (dot < -.85 || dot > .5) return; // Nearly straight or doubling back.
  const inset = .19;
  const entry = { x: wrapf(corner.x + inset * ax / a), z: wrapf(corner.z + inset * az / a) };
  const exit = { x: wrapf(corner.x + inset * bx / b), z: wrapf(corner.z + inset * bz / b) };
  entry.y = crewFloor(entry.x, entry.z, crew, self);
  if (entry.y && clearLine(entry, exit, crew, self, 0)) return [entry, exit];
}

// Bounded local A*. Cache cells for this search only. A global navigation
// bitmap would scale with planet width and go stale after mining or parking.
export function crewRoute(c, crew) {
  const { p, goal } = c;
  if (c.failures >= 2) {
    const aside = yieldRoute(c, crew);
    if (aside) return aside;
  }
  let end = { x: wrapf(goal.x), z: wrapf(goal.z) };
  const distance = wdist(p.x, p.z, end.x, end.z);
  if (distance > 30) {
    const scale = 22 / distance;
    end = crewSpot(p.x + wdelta(end.x, p.x) * scale, p.z + wdelta(end.z, p.z) * scale, crew, c, 6);
    if (!end) return;
  }
  // Two walkers can exchange places. Allow a departing resident at the
  // destination when planning, then enforce separation on every real step.
  crew = crew.filter(o => !o.goal || wdist2(o.p.x, o.p.z, end.x, end.z) > .8 ** 2);
  if (!crewFloor(end.x, end.z, crew, c)) return;
  if (clearLine(p, end, crew, c)) return [end];
  const cells = new Map(), open = [];
  function cell(x, z) {
    const id = Math.floor(x) + Math.floor(z) * W;
    let node = cells.get(id);
    if (!node) {
      const dx = Math.abs(wdelta(x, end.x)), dz = Math.abs(wdelta(z, end.z));
      node = { x, z, y: crewFloor(x, z, crew, c), cost: Infinity, h: dx + dz };
      cells.set(id, node);
    }
    return node;
  }
  const start = cell(Math.floor(p.x) + .5, Math.floor(p.z) + .5);
  start.y = p.y; start.cost = start.score = 0;
  open.push(start);
  for (let budget = 240; open.length && budget > 0; budget--) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].score < open[best].score) best = i;
    const a = open[best];
    open[best] = open[open.length - 1]; open.pop();
    a.closed = true;
    // A destination beside a projecting conveyor may be on the boundary
    // between two blocked cells. Join from the next clear row as well.
    if (a.h <= 2 && clearLine(a, end, crew, c)) {
      const path = [end];
      // Do not preview a turn from a cell centre to that very same point.
      for (let b = a; b !== start; b = b.from) if (b.h > 0) path.push(b);
      // At a concave corner the current position and its cell centre can
      // see different exits. Keep that first half-step until checked.
      if (wdist2(start.x, start.z, p.x, p.z) > .04 ** 2 && crewFloor(start.x, start.z, crew, c)) path.push(start);
      const route = [];
      let from = p;
      while (path.length) {
        let i = Math.max(0, path.length - 8);
        while (i < path.length - 1 && !clearLine(from, path[i], crew, c)) i++;
        // A service point can be closer to the next cell than to its own
        // centre. Check the first stride at full suit width before making
        // somebody step back and turn around just for the extra margin.
        if (path[i] === start && i > 0 && clearLine(p, path[i - 1], crew, c, 0)) i--;
        const corner = route.at(-1);
        const arc = corner && roundCorner(route.at(-2) ?? p, corner, path[i], crew, c);
        if (arc) { route.pop(); route.push(...arc); }
        from = path[i];
        route.push({ x: from.x, z: from.z });
        path.length = i;
      }
      return route;
    }
    for (const [dx, dz] of directions) {
      const b = cell(wrapf(a.x + dx), wrapf(a.z + dz));
      if (b.closed || !b.y || Math.abs(b.y - a.y) > 1) continue;
      const cost = a.cost + 1 + (a.y === b.y ? 0 : .45);
      if (cost >= b.cost) continue;
      if (!b.from) open.push(b);
      b.from = a; b.cost = cost; b.score = cost + 1.08 * b.h;
    }
  }
}
