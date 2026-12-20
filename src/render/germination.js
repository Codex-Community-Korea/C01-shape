// Only live sowing records a shoot. Saved plants, harvested cells and trees
// keep their usual geometry, collision, lighting and block lifetimes.
import { clamp, smooth, wdist2 } from '../core/constants.js';
import { hash2 } from '../core/noise.js';

const beds = new WeakMap();
export const sproutsFor = world => beds.get(world)?.plants;

export function seedBed(world, eye, low) {
  if (!eye) return null;
  const reach = low ? 18 : 26, capacity = low ? 96 : 160;
  return (x, y, z, d2) => {
    if (wdist2(x + .5, z + .5, eye.x, eye.z) + (y - eye.y) ** 2 > reach * reach) return;
    const k = world.idx(x, y, z);
    if (world.blocks[k] == null) return;
    let bed = beds.get(world);
    if (!bed) beds.set(world, bed = { plants: new Map(), elapsed: 0, step: low ? 1/30 : 0 });
    if (bed.plants.size >= capacity) return;
    // A ripple from each impact site, staggered without using simulation RNG.
    bed.plants.set(k, { id: world.blocks[k], age: -.115 * Math.sqrt(d2) - .18 * hash2(x,z,191),
      life: 1.28 + .47 * hash2(x,z,194) });
  };
}

// Keep the soil anchor and buried root. The stem emerges first. Lower leaves
// fan out while the crown is still folded, then the petals open last.
function unfold(shoot, target) {
  const { age, life, x, y, z, start, mature } = shoot;
  if (age >= life) return target.set(mature, start);
  const t = Math.max(0, age) / life;
  const height = .16 + .84 * smooth(Math.min(1, t * 1.22));
  const leaves = .21 + .79 * smooth(Math.min(1, t * 1.34));
  const crown = .14 + .86 * smooth(Math.max(0, (t - .3) / .7));
  for (let i = 0, j = start; i < mature.length; i += 3, j += 3) {
    const dy = mature[i+1] - y;
    const width = leaves + (crown - leaves) * clamp((dy - .21) * 3, 0, 1);
    target[j] = x + (mature[i] - x) * width;
    target[j+1] = dy > 0 ? y + dy * height : mature[i+1];
    target[j+2] = z + (mature[i+2] - z) * width;
  }
}

// A neighbouring dig or another pulse may rebuild this same chunk. Transfer
// each shoot's age to its freshly seated vertices before the first upload.
export class ShootBatch {
  ranges = [];
  add(shoot, first, count, x, y, z) {
    this.ranges.push({ shoot, start: first * 3, length: count * 3, x, y, z });
  }
  bind(geometry) {
    const position = geometry.attributes.position;
    const ref = new WeakRef(position); // don't retain streamed-out chunk buffers
    for (const { shoot, start, length, x, y, z } of this.ranges) {
      const mature = position.array.slice(start, start + length);
      Object.assign(shoot, { ref, start, mature, x, y, z });
      unfold(shoot, position.array);
    }
  }
}

export function advanceSprouts(world, dt) {
  const bed = beds.get(world);
  if (!bed || !dt) return;
  // Step the entire bed together so a low-tier chunk can reuse its bounds
  // and GPU buffers on intervening frames.
  bed.elapsed += dt;
  if (bed.elapsed < bed.step - 1e-6) return;
  for (const [key, shoot] of bed.plants) {
    if (world.blocks[key] !== shoot.id) { bed.plants.delete(key); continue; }
    shoot.age += bed.elapsed;
    if (shoot.age >= shoot.life) bed.plants.delete(key);
    if (shoot.age <= 0) continue;
    const position = shoot.ref?.deref();
    if (!position) continue;
    unfold(shoot, position.array);
    // A culled chunk can miss several draws. Retain its pending ranges only
    // once until Three uploads them, including the exact mature positions.
    if (!position.updateRanges.some(r => r.start === shoot.start))
      position.addUpdateRange(shoot.start, shoot.mature.length);
    position.needsUpdate = true;
  }
  bed.elapsed = 0;
  if (!bed.plants.size) beds.delete(world);
}
