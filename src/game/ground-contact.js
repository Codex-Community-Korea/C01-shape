// Match the visible boots and suspension to the same triangles as the
// surface debris. The controller still stands on the saved voxel/prop grid.
import { G } from '../core/state.js';
import { CS, NC, wrapi } from '../core/constants.js';
import { surfaceY as densityHeight } from './rigid.js';
import { surfaceY as triangleHeight } from '../render/scatter.js';

const nearby = [];
const origins = new WeakMap();

export function groundContact(world, x, start, z, tolerance = .56) {
  const base = densityHeight(world, x, start, z);
  const terrain = G.chunks;
  if (base == null || terrain?.world !== world || !G.scatter) return base;

  // Mesh vertices at a chunk boundary may extend into the adjacent column.
  // Keep the origin in the player's unwrapped coordinates, including at X/Z=0.
  const xa = Math.floor((x - 2) / CS), xb = Math.floor((x + 2) / CS);
  const za = Math.floor((z - 2) / CS), zb = Math.floor((z + 2) / CS);
  nearby.length = 0;
  for (let j = za; j <= zb; ++j) for (let i = xa; i <= xb; ++i) {
    const ox = i * CS, oz = j * CS;
    const chunk = terrain.chunks[wrapi(oz) / CS * NC + wrapi(ox) / CS];
    const geometry = chunk?.meshes.terrain?.geometry;
    if (!geometry) continue;
    let entry = origins.get(geometry);
    if (!entry || entry.x !== ox || entry.z !== oz) {
      entry = G.scatter.surfaceChunk(geometry, ox, oz);
      origins.set(geometry, entry);
    }
    nearby.push(entry);
  }
  let surface = triangleHeight(nearby, x, z, base);
  // A resident walks on the top layer. At a rounded uphill lip the first
  // mesh query can miss the rise just above its normal search window.
  if (tolerance >= 1 && nearby.length && !Number.isFinite(surface))
    surface = triangleHeight(nearby, x, z, base + .5);
  nearby.length = 0;
  // Stay on the current floor when another ledge overhangs it. Missing or
  // not yet rebuilt chunks fall back to the physical terrain.
  return Math.abs(surface - base) < tolerance ? surface : base;
}
