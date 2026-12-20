import { MathUtils } from 'three';
import { G } from '../core/state.js';
import { clamp, lerp, near, wdelta, wdist } from '../core/constants.js';
import { collides } from './physics.js';
import { CREW_H, CREW_R } from './crew-navigation.js';

// The barrier is reserved for the building. Keep the resident's checked
// spot outside it and use the actual suit for the short trip to that spot.
export function beginPodExit(c, pod, pad, top, index) {
  const { ramp, parts } = pod.m;
  const dx = wdelta(c.p.x, pod.x), dz = wdelta(c.p.z, pod.z);
  if (!ramp || Math.abs(dx) > 2 || dz < 3.9 || dz > 5.5 ||
      Math.abs(c.p.y - pad.y) > .8 || wdist(pod.x, pod.z, G.player.p.x, G.player.p.z) > 65) return;
  const hinge = parts.door.position;
  const run = ramp.length * Math.sin(ramp.angle);
  const start = hinge.z, end = start + run, turn = end - .38;
  const lane = z => dx * MathUtils.smoothstep(z, turn, dz);
  // An occupied or flooded lane may have been relocated around a wall.
  // Never interpolate across that wall from inside the cabin.
  for (let z = 3.3; z < dz; z += .2)
    if (collides(G.world, pod.x + lane(z), pad.y + .05, pod.z + z, CREW_R, CREW_H, pad)) return;
  const sill = hinge.y + ramp.half / Math.sin(ramp.angle);
  const grade = Math.cos(ramp.angle) / Math.sin(ramp.angle);
  const floor = (x, z) => {
    const h = (sill + grade * clamp(z - start, 0, run)) *
      (1 - MathUtils.smoothstep(z, end + .04, end + .19));
    return lerp(top + h, c.drawY, MathUtils.smoothstep(Math.hypot(x, z), 3.265, 3.72));
  };
  const a = c.arrival = {
    pod, pad, stop: c.p.clone(), goal: c.goal, dx, dz, lane, turn, floor,
    x: 0, z: -.06, delay: index * .93, speed: 0, strideLength: .88 * c.strideLength,
    // The rig solves in the unscaled, forward-facing local suit frame.
    footing(x, z) {
      const g = c.model.group, scale = g.scale.y;
      const ground = floor(a.x + (x * a.cos + z * a.sin) * scale, a.z + (z * a.cos - x * a.sin) * scale);
      return (ground - g.position.y) / scale;
    },
  };
  c.model.group.visible = false;
}

export function walkPodExit(c, crew, dt) {
  const a = c.arrival, group = c.model.group;
  if (c.goal !== a.goal || !a.stop.equals(c.p) ||
      a.pod.state !== 'wait' || (a.pod.t > 6.75 && a.z < 3) ||
      a.pad.hidden || !G.buildings.list.includes(a.pad)) {
    c.arrival = null;
    return;
  }
  a.delay -= dt;
  if (a.delay > 0) { group.visible = false; return; }
  const left = a.dz - a.z;
  a.speed = Math.min(.88 * clamp(c.pace, 1.72, 1.91), a.speed + 4 * dt, Math.sqrt(9 * left));
  // Divide by arc length per metre of forward travel to keep the speed
  // and gait even as each passenger turns off the ramp.
  const bend = a.dz - a.turn;
  const u = clamp((a.z + a.speed * dt / 2 - a.turn) / bend, 0, 1);
  const slope = a.dx * 6 * u * (1 - u) / bend;
  let z = Math.min(a.dz, a.z + dt * a.speed / Math.hypot(1, slope));
  let x = a.lane(z);
  const pilot = G.player.p;
  // Wait for a passer-by, and let the next suit queue inside the hatch.
  const wx = a.pod.x + x, wz = a.pod.z + z, y = a.floor(x, z);
  const close = p => Math.abs(y - p.y) < CREW_H && wdist(wx, wz, p.x, p.z) < .82;
  if (close(pilot) || G.expedition?.intersects?.(wx, wz, 2 * CREW_R, 2 * CREW_R, y, CREW_H) ||
      crew.some(o => o !== c && o.model.group.visible && close(o.model.group.position))) {
    a.speed = 0;
    if (a.z < 0) { group.visible = false; return; }
    x = a.x; z = a.z;
  }
  const step = Math.hypot(x - a.x, z - a.z);
  group.position.set(near(a.pod.x + x, pilot.x), a.floor(x, z), near(a.pod.z + z, pilot.z));
  group.rotation.y = Math.atan(slope);
  a.cos = Math.cos(group.rotation.y); a.sin = Math.sin(group.rotation.y);
  c.stridePhase = (c.stridePhase + 2 * Math.PI * step / a.strideLength) % (2 * Math.PI);
  a.x = x; a.z = z;
  if (z === a.dz) c.arrival = null;
  return a;
}
