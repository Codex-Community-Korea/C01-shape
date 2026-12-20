import { hash2 } from '../core/noise.js';
import { wdelta } from '../core/constants.js';

// The survey trail follows the saddle in worldgen, then passes the wreck.
// Tile coordinates are canonical even after the player crosses the world seam.
export function trailDistance(x, z) {
  if (z <= 50 || z >= 112) return Infinity;
  const lane = z > 92 ? 97 : 88 + (z - 80) * 0.28 + 1.8 * Math.sin(z * 0.29);
  return Math.abs(wdelta(x, lane));
}

// Look for a bench below a wall, not the steep face itself. All samples stay
// inside scatter's two-cell border. Prefer two separate deposits per tile.
export function findDeposits(world, tile, span, allowed) {
  const candidates = [];
  // Placed blocks, trees and the wreck must not seed new cliff deposits.
  function wallHeight(x, z, floor) {
    const y = world.groundY(x, z);
    return y >= floor + 3 && !allowed(x + 0.5, z + 0.5, world.get(x, y, z)) ? floor : y;
  }
  for (let z = tile.z; z < tile.z + span; z++) for (let x = tile.x; x < tile.x + span; x++) {
    const ground = world.groundY(x, z);
    const distance = trailDistance(x + 0.5, z + 0.5);
    if (distance < 2.9 || !allowed(x + 0.5, z + 0.5, world.get(x, ground, z))) continue;
    const left = wallHeight(x - 2, z, ground), right = wallHeight(x + 2, z, ground);
    const back = wallHeight(x, z - 2, ground), front = wallHeight(x, z + 2, ground);
    const rise = Math.max(left, right, back, front) - ground;
    if (rise < 3 && distance > 4.9) continue;
    const adjacent = [ground, world.groundY(x - 1, z), world.groundY(x + 1, z),
      world.groundY(x, z - 1), world.groundY(x, z + 1)];
    if (Math.max(...adjacent) - Math.min(...adjacent) > 1) continue;
    const cliff = rise >= 3;
    const score = (cliff ? 2 + Math.min(8, rise) * 0.12 : 0) + hash2(x, z, 71);
    candidates.push({ x: x + 0.25 + 0.5 * hash2(x, z, 72), z: z + 0.25 + 0.5 * hash2(x, z, 73),
      cliff, score, downhill: Math.atan2(back - front, left - right) });
  }
  candidates.sort((a, b) => b.score - a.score);
  const first = candidates[0];
  if (!first) return [];
  const second = candidates.find(p => Math.hypot(p.x - first.x, p.z - first.z) > 2.2);
  return second ? [first, second] : [first];
}

// A slab at the head, chips spreading farther downhill. Leave a few loose
// pebbles outside each fan. The caller checks the actual mesh at every point.
export function stonePosition(tile, span, deposits, kind, i, random) {
  const deposit = deposits[i % 2];
  if (deposit && (kind === 2 || i < (deposit.cliff ? 4 : 2))) {
    const angle = deposit.downhill + (random(11) - 0.5) * (deposit.cliff ? 3.9 : 6.28);
    // Group the first few chips against the slab, leaving the fines a long tail.
    const radius = deposit.cliff ? 0.38 : 0.19;
    const reach = kind === 2 ? 0 : radius + random(19) ** 2 * (kind === 0 ? 1.42 : 0.77);
    const x = deposit.x + reach * Math.cos(angle), z = deposit.z + reach * Math.sin(angle);
    if (x >= tile.x && x < tile.x + span && z >= tile.z && z < tile.z + span &&
        trailDistance(x, z) >= 2.6) return { x, z, cliff: deposit.cliff };
  }
  let x = tile.x + random(11) * span;
  const z = tile.z + random(19) * span;
  if (trailDistance(x, z) < 2.6) {
    // Choose a shoulder inside the owning tile, or leave the slot empty.
    x = tile.x + random(29) * span;
    if (trailDistance(x, z) < 2.6) return null;
  }
  return { x, z, cliff: false };
}
