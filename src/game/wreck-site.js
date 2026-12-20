// The wreck is reconstructed outside the saved building list. Its reserved
// blocks can already be in the terrain, including duplicate tiers left by
// older builds. Only an entire matching box identifies a duplicate.
import { B } from '../data/blocks.js';

export function wreckPlacement(world, center, wreck) {
  const x0 = center.x - Math.floor(wreck.size[0] / 2);
  const z0 = center.z - Math.floor(wreck.size[1] / 2);
  const [left, front, right, back, height] = wreck.boxes[0];
  const top = world.groundY(center.x, center.z) + 1;
  function matches(y) {
    if (y + height > top || world.get(center.x, y, center.z) !== B.BARRIER) return false;
    for (let z = z0 + front; z < z0 + back; z++)
      for (let x = x0 + left; x < x0 + right; x++)
        for (let h = y; h < y + height; h++)
          if (world.get(x, h, z) !== B.BARRIER) return false;
    return true;
  }
  for (let y = 1; y + height <= top; y++) {
    if (!matches(y)) continue;
    for (let base = y + height; matches(base); base += height) {
      for (let z = z0 + front; z < z0 + back; z++)
        for (let x = x0 + left; x < x0 + right; x++)
          for (let h = base; h < base + height; h++) {
            world.setRaw(x, h, z, B.AIR);
            // Loading has recording disabled. Persist just the corrected cells.
            world.edits.set(world.idx(x, h, z), B.AIR);
          }
    }
    return { x0, z0, y };
  }
  return { x0, z0, y: top };
}
