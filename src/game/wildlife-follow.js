import { G } from '../core/state.js';
import { H, wdelta, wdist2, wrapf } from '../core/constants.js';
import { TERRAIN } from '../world/smooth.js';
import { B } from '../data/blocks.js';
import { groundContact } from './ground-contact.js';
import { collides } from './physics.js';
import { canSeeAnimal } from './wildlife-signal.js';

const offsets = [.68, -.68, 0, 1.16, -1.16, 1.55, -1.55, 2.1, -2.1];
const steps = [0, .72, -.72, 1.2, -1.2];

function room(x, z, y, point, radius) {
  const q = point?.anchor ?? point?.p ?? point;
  return !q || !Number.isFinite(q.x + q.z) || Math.abs(y - q.y) > 2.4 ||
    wdist2(x, z, q.x, q.z) >= radius * radius;
}

// Search only around the current floor. In a lava tube the topmost column
// is the roof, sometimes several metres above the pilot's head.
function stand(x, z, height, occupied) {
  const world = G.world;
  x = wrapf(x);
  z = wrapf(z);
  const ix = Math.floor(x), iz = Math.floor(z);
  let floor = Math.min(H - 1, Math.floor(height + .45));
  const bottom = Math.max(0, Math.ceil(height - 3.25));
  while (floor >= bottom && !world.solidAt(ix, floor, iz)) --floor;
  if (floor < bottom) return null;
  const block = world.get(ix, floor, iz);
  if (!TERRAIN[block] && block !== B.FOUNDATION && block !== B.BRICK) return null;
  const top = floor + 1;
  if (top <= G.water.level || collides(world, x, top, z, .85, 2.25)) return null;
  for (const dx of [-.6, .6]) for (const dz of [-.6, .6]) {
    if (!world.solidAt(x + dx, floor, z + dz) &&
        !world.solidAt(x + dx, floor - 1, z + dz)) return null;
  }
  const y = TERRAIN[block] ? groundContact(world, x, top + .6, z) ?? top : top;
  if (!(y > G.water.level + .15) || Math.abs(y - top) > .8 ||
      !room(x, z, y, G.expedition?.p, 3) ||
      occupied.some(q => !room(x, z, y, q, 2.1)) ||
      G.routeAtlas?.survey?.posts?.some(q => !room(x, z, y, q, 2)) ||
      G.expedition?.relays?.some(q => !room(x, z, y, q, 2))) return null;
  return {x, y, z};
}

function rest(p, anchor, yaw) {
  const facing = anchor ? Math.atan2(wdelta(p.x, anchor.x), wdelta(p.z, anchor.z)) : yaw;
  return {anchor, mode:'idle', facing};
}

export function followPilot(anchor, dt, occupied = []) {
  const { p, yaw } = G.player;
  if (!Number.isFinite(p.x + p.y + p.z + yaw)) return {anchor:null, mode:'idle', facing:0};
  const valid = anchor && Number.isFinite(anchor.x + anchor.y + anchor.z);
  const distance = valid ? Math.hypot(wdelta(p.x, anchor.x), wdelta(p.z, anchor.z), p.y - anchor.y) : Infinity;
  const current = distance <= 12 && stand(anchor.x, anchor.z, anchor.y, occupied);
  if (current && Math.abs(current.y - anchor.y) < .85 && distance > 1.1) {
    // Player forward is (-sin(yaw), -cos(yaw)). Stay behind the right
    // shoulder, leaving the aiming line and the first-person camera clear.
    const dx = wdelta(p.x, current.x) + 2.5 * Math.sin(yaw + offsets[0]);
    const dz = wdelta(p.z, current.z) + 2.5 * Math.cos(yaw + offsets[0]);
    const gap = Math.hypot(dx, dz);
    if (!(dt > 0) || gap < .32) return rest(p, current, yaw);
    const running = distance > 4.6 || G.player.speed > 5.5;
    const stride = Math.min(gap, Math.min(dt, .06) * (running ? 9.6 : 4.9));
    const heading = Math.atan2(dx, dz);
    for (const turn of steps) {
      const facing = heading + turn;
      const x = current.x + Math.sin(facing) * stride, z = current.z + Math.cos(facing) * stride;
      if (wdist2(x, z, p.x, p.z) < 1.15 ** 2) continue;
      const next = stand(x, z, current.y, occupied);
      if (next && Math.abs(next.y - current.y) <= .12 + stride * .9)
        return {anchor:next, mode:running ? 'flee' : 'walk', facing};
    }
    if (distance < 3.2 && Math.abs(p.y - current.y) < 1.6 && canSeeAnimal(p, current))
      return rest(p, current, yaw);
  }

  // Rejoin on the same side of a wall as the pilot after a long jump,
  // a change to the terrain, or a blocked route. Hide if all sites flood.
  for (const radius of [2.5, 3.2, 2]) for (const angle of offsets) {
    const foot = stand(p.x + radius * Math.sin(yaw + angle),
      p.z + radius * Math.cos(yaw + angle), p.y, occupied);
    if (foot && canSeeAnimal(p, foot)) return rest(p, foot, yaw);
  }
  return rest(p, null, yaw);
}
