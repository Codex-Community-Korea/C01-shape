// Small routines for the settlement's residents. Only population is saved,
// so each restored place in the roster gets its usual job and gait again.
import { G } from '../core/state.js';
import { SEED, clamp, wdelta, wdist, wrapf } from '../core/constants.js';
import { mulberry32 } from '../core/noise.js';
import { collides } from './physics.js';
import { crewFloor, crewRoute, crewSpot, yieldToPilot } from './crew-navigation.js';

const duties = [
  { role: 'technician', sites: ['factory', 'refinery', 'reactor', 'solar', 'battery'], pace: 1.85 },
  { role: 'grower', sites: ['greenhouse', 'seeder', 'extractor'], pace: 1.6 },
  { role: 'courier', sites: ['pad', 'launchpad', 'factory'], pace: 2.04 },
  { role: 'surveyor', sites: ['lab', 'comms', 'atmos'], pace: 1.72 },
];
const TAU = 2 * Math.PI;
const CHAT_TURN_RATE = 3;
const angle = (x, z, p) => Math.atan2(wdelta(x, p.x), wdelta(z, p.z));
const difference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const range = (c, lo, hi) => lo + (hi - lo) * c.random();

export function initCrew(c, index) {
  const job = duties[index % duties.length];
  c.role = job.role;
  c.sites = job.sites;
  // Rendering, weather and particle effects consume global random numbers.
  // Give each place in the roster an independent, repeatable routine.
  c.random = mulberry32(SEED + index * 7919);
  c.pace = job.pace + .05 * Math.sin(index * 3.7);
  c.strideLength = 1.28 + .07 * Math.cos(index * 2.3);
  c.stridePhase = index * 2.4 % TAU;
  c.offset = index * 1.73;
  c.yaw ??= index * 2.4 % TAU;
  c.wait ??= range(c, .8, 2.1);
  c.wave = c.greeted = 0;
  c.speed = c.cooldown = c.scan = c.gestureTime = c.retry = c.failures = 0;
  c.gesture = null;
}

// The pilot and parked rover are restored *after* the population. Check the
// roster on its first tick too. Keep a displaced resident in the population
// if an entire patch has flooded, but never draw or collide with a fake floor.
export function placeCrew(c, crew, x, z, avoid) {
  let spot = crewSpot(x, z, crew, c, 14, avoid);
  if (!spot) {
    const home = G.buildings.list.find(b => b.type === 'hab' || b.type === 'house');
    if (home) spot = crewSpot(home.cx, home.cz, crew, c, 18);
  }
  c.sheltered = !spot;
  if (!spot) c.recheck = range(c, .7, 1.3);
  c.route = c.chat = null;
  c.inspect = c.wave = 0;
  c.speed = 0;
  c.drawY = null;
  if (spot) c.p.set(spot.x, spot.y, spot.z);
  c.model.group.visible = !!spot;
}

export function sendCrew(c, goal, focus = null, target = null) {
  c.goal = c.errand = goal;
  c.focus = focus;
  c.target = target;
  c.route = c.chat = null;
  c.retry = c.failures = 0;
  c.inspect = c.wave = 0;
}

// Direct children of the building model, and their accessible local side
// (+Z, +X, -Z, -X). Towers and the solar array can be viewed from any side.
const equipment = {
  battery: ['service-point', 0], factory: ['service-point', 0],
  extractor: ['service-point', 1], greenhouse: ['service-point', 3],
  refinery: ['service-point', 3], reactor: ['service-point', 1],
  pad: ['service-point', 1], launchpad: ['gantry-leg', 1], atmos: ['fan-rotor', 0],
  solar: ['solar-panel'], seeder: ['service-point'], lab: ['hologram'], comms: ['comms-dish'],
};

// The controller display wraps around the pad's +X, +Z corner. A tree or
// cut bank can block its +X panel. Prefer level footing along the +Z strip
// to balancing on the bank, keeping the same visible equipment target.
function beaconSpot(c, crew, b, point, target) {
  if (crew.some(o => o !== c && !o.sheltered && o.focus === b && o.target && (o.goal || o.inspect > 0))) return;
  const { cx, cz, w, d, rot = 0 } = b;
  const a = rot * Math.PI / 2, cos = Math.cos(a), sin = Math.sin(a);
  const side = (rot % 2 ? d : w) / 2 + .84, front = (rot % 2 ? w : d) / 2 + .5;
  let slope;
  for (const [x, z] of [[side, point.z], [point.x - 1, front], [point.x - 2, front], [point.x, front]]) {
    const spot = crewSpot(cx + x * cos - z * sin, cz + x * sin + z * cos, crew, c, 0);
    if (!spot || Math.abs(spot.y - b.y) > 1 || !canSee(spot, target, b)) continue;
    if (crew.some(o => o !== c && o.goal && wdist(spot.x, spot.z, o.goal.x, o.goal.z) < 1.5)) continue;
    spot.editVersion = G.world.editVersion;
    if (spot.y === b.y) return spot;
    slope ??= spot;
  }
  return slope;
}

function destination(c, crew, b, work) {
  const { cx, cz, w, d, rot = 0 } = b;
  const part = work && equipment[b.type];
  let point = part && b.model?.group?.getObjectByName?.(part[0])?.position;
  // The hierarchy can be batched or rendered in another image of the
  // world. Transform from the authored local position into wrapped space.
  const a = rot * Math.PI / 2;
  // Look through the nearest pane at the outside row of plants. The two
  // ends of a long greenhouse can stand on very different terrain.
  if (point && b.type === 'greenhouse') {
    const dx = wdelta(c.p.x, cx), dz = wdelta(c.p.z, cz);
    const x = dx * Math.cos(a) + dz * Math.sin(a), z = dz * Math.cos(a) - dx * Math.sin(a);
    for (const o of b.model.group.children) if (o.name === part[0] && o.position.x &&
        Math.hypot(x - o.position.x, z - o.position.z) < Math.hypot(x - point.x, z - point.z)) point = o.position;
  }
  const target = point ? {
    x: wrapf(cx + point.x * Math.cos(a) - point.z * Math.sin(a)),
    z: wrapf(cz + point.x * Math.sin(a) + point.z * Math.cos(a)),
    y: b.y + point.y,
  } : null;
  if (target && b.type === 'pad') {
    const spot = beaconSpot(c, crew, b, point, target);
    if (spot && (c.goal || wdist(spot.x, spot.z, c.p.x, c.p.z) >= 1.6)) return { spot, target };
    return;
  }
  const fixed = target && part[1] != null;
  const face = fixed ? (b.type === 'greenhouse' && point.x > 0 ? 1 : part[1]) - rot :
    Math.round(angle(c.p.x, c.p.z, { x: cx, z: cz }) / (Math.PI / 2));
  const gap = work ? .84 : 1.4;
  for (let i = 0; i < (fixed ? 1 : 4); i++) {
    const side = (face + i + 4) % 4;
    const x = side % 2 ? cx + (side === 1 ? 1 : -1) * (w / 2 + gap) : target?.x ?? cx + range(c, -.36, .36) * w;
    const z = side % 2 ? target?.z ?? cz + range(c, -.36, .36) * d : cz + (side ? -1 : 1) * (d / 2 + gap);
    const spot = crewSpot(x, z, crew, c, work ? 0 : 1);
    if (!spot || wdist(spot.x, spot.z, c.p.x, c.p.z) < 1.6) continue;
    if (target && Math.abs(spot.y - b.y) > 1) continue;
    if (crew.some(o => o.goal && wdist(spot.x, spot.z, o.goal.x, o.goal.z) < 1.5)) continue;
    return { spot, target };
  }
}

function chooseErrand(c, crew) {
  const choices = [];
  const offDuty = G.sky.night > .65 || (c.focus && c.random() < .18);
  for (const b of G.buildings.list) {
    const home = b.type === 'house' || b.type === 'hab', work = c.sites.includes(b.type);
    if (b.damaged || b.hidden || b.build < 1 || (!work && !home && !['lab', 'pad', 'greenhouse', 'comms'].includes(b.type))) continue;
    const d = wdist(b.cx, b.cz, c.p.x, c.p.z);
    if (d > 36) continue;
    const busy = crew.some(o => o !== c && o.focus === b && (o.goal || o.inspect > 0));
    const score = range(c, 0, 2.6) + d * .085 + (busy ? 3 : 0) +
      (b === c.focus ? 5 : 0) - ((offDuty ? home : work) ? 4 : 0);
    choices.push({ b, work, score });
  }
  choices.sort((a, b) => a.score - b.score);
  for (const { b, work } of choices) {
    const visit = destination(c, crew, b, work);
    if (visit) return sendCrew(c, visit.spot, b, visit.target);
  }
}

function canSee(p, other, fixture) {
  const dx = wdelta(other.x, p.x), dz = wdelta(other.z, p.z);
  const rise = other.y - p.y - (fixture ? 1.4 : 0);
  const n = Math.ceil(Math.hypot(dx, dz) / .32);
  for (let i = 1; i < n; i++) {
    const u = i / n;
    if (collides(G.world, p.x + dx * u, p.y + 1.4 + rise * u, p.z + dz * u, .06, .12, fixture)) return false;
  }
  return true;
}

// Recheck the reserved tile after construction or a failed approach.
// Keep the same retry and route search budget as every other errand.
function recheckBeacon(c, crew, canPlan) {
  const { goal, focus, target } = c;
  const retry = !c.route && c.failures && canPlan;
  if (c.retry > 0 || (!retry && goal.editVersion === G.world.editVersion)) return;
  goal.editVersion = G.world.editVersion;
  const y = crewFloor(goal.x, goal.z, [], c); // Ignore passing walkers.
  if (y && Math.abs(y - focus.y) <= 1 && canSee(goal, target, focus)) return;
  const visit = destination(c, crew, focus, true);
  if (!visit) return blocked(c);
  c.goal = c.errand = visit.spot;
  c.route = null;
}

function converse(c, crew) {
  c.scan = range(c, .85, 1.5);
  for (const other of crew) {
    if (other === c || other.goal || other.chat || other.wave || other.inspect > 0 || other.sheltered || other.cooldown > 0 ||
        other.wait < .7 || other.speed || !other.role || Math.abs(c.p.y - other.p.y) > .4) continue;
    const dx = wdelta(other.p.x, c.p.x), dz = wdelta(other.p.z, c.p.z);
    const d = Math.hypot(dx, dz);
    if (d < 1.45 || d > 2.6 || !crewFloor(c.p.x + dx / 2, c.p.z + dz / 2, crew, c) || !canSee(c.p, other.p)) continue;
    // Wait for the larger of the two turns before the first gesture.
    // Share the remaining time equally without extending either errand.
    const yaw = Math.atan2(dx, dz);
    const rotation = Math.max(Math.abs(difference(yaw, c.yaw)), Math.abs(difference(yaw + Math.PI, other.yaw)));
    const delay = Math.max(.28, (rotation - .32) / CHAT_TURN_RATE);
    const half = (3.88 - delay) / 2;
    c.chat = { other, time: -delay, half, first: true };
    other.chat = { other: c, time: -delay, half, first: false };
    for (const o of [c, other]) {
      o.cooldown = range(o, 28, 44);
      o.wait = range(o, 4.1, 5.2);
    }
    return;
  }
  // Only one resident acknowledges a passing pilot. A conversation or an
  // equipment check takes priority, and a wall blocks the greeting.
  const p = G.player.p, d = wdist(c.p.x, c.p.z, p.x, p.z);
  if (G.player.dead || G.expedition?.riding || d < 1.35 || d > 4.7 ||
      Math.abs(p.y - c.p.y) > 1 || crew.some(o => o.greeted > G.t) || !canSee(c.p, p)) return;
  c.wave = 1.6;
  c.wait = Math.max(c.wait, 2.7);
  c.greeted = G.t + 16;
  c.cooldown = range(c, 36, 52);
}

function turn(c, target, dt, rate) {
  const delta = difference(target, c.yaw);
  c.yaw += clamp(delta * (1 - Math.exp(-13 * dt)), -rate * dt, rate * dt);
  c.lookYaw = clamp(difference(target, c.yaw), -.6, .6);
}

function rest(c, crew, dt) {
  c.speed = 0;
  c.wait = Math.max(0, c.wait - dt);
  if (!c.goal && !c.chat && !c.wave && !(c.inspect > 0) && c.cooldown <= 0 && c.scan <= 0 && c.wait > .7)
    converse(c, crew);
  if (c.chat) {
    const chat = c.chat, other = chat.other;
    chat.time += dt;
    if (other.goal || other.sheltered || other.chat?.other !== c || chat.time >= 2 * chat.half ||
        wdist(c.p.x, c.p.z, other.p.x, other.p.z) > 2.8) c.chat = null;
    else {
      turn(c, angle(other.p.x, other.p.z, c.p), dt, CHAT_TURN_RATE);
      if (chat.time >= 0) c.gesture = chat.first === (chat.time < chat.half) ? 'talk' : 'listen';
      return;
    }
  }
  const pilot = G.player.p, d = wdist(c.p.x, c.p.z, pilot.x, pilot.z);
  if (c.wave > 0) {
    if (d > 6 || G.player.dead || G.expedition?.riding) c.wave = 0;
    else {
      const yaw = angle(pilot.x, pilot.z, c.p);
      turn(c, yaw, dt, 3.2);
      if (Math.abs(difference(yaw, c.yaw)) < .42) {
        c.wave = Math.max(0, c.wave - dt);
        c.gesture = 'wave';
      }
      return;
    }
  }
  if (c.focus && !c.goal) {
    const x = c.target?.x ?? c.focus.cx, z = c.target?.z ?? c.focus.cz;
    const yaw = angle(x, z, c.p);
    turn(c, yaw, dt, 2.8);
    if (c.inspect > 0) {
      if (Math.abs(difference(yaw, c.yaw)) < .32) {
        c.inspect -= dt;
        c.gesture = c.role === 'surveyor' ? 'point' : 'inspect';
        c.aimPitch = c.target ? clamp(Math.atan2(c.target.y - c.p.y - 1.46,
          wdist(x, z, c.p.x, c.p.z)), -.45, .57) : -.23;
      }
      return;
    }
  }
  if (d < 3.2) c.lookYaw = clamp(difference(angle(pilot.x, pilot.z, c.p), c.yaw), -.6, .6);
}

function blocked(c) {
  c.speed = 0;
  c.route = null;
  // Count consecutive failures in one place, not separate encounters
  // spread over a successful trip across a busy base.
  const left = wdist(c.goal.x, c.goal.z, c.p.x, c.p.z);
  if (c.failures && left < c.blockedAt - 1) c.failures = 0;
  c.blockedAt = left;
  c.retry = Math.min(2.5, range(c, .2, .4) * ++c.failures);
  if (c.failures >= 3 && c.goal === c.errand) {
    c.goal = c.errand = null;
    c.wait = range(c, .8, 1.7);
  }
}

// Give an approaching walker room before our collision radii touch. For
// head-on encounters both choose their own right, so they pass on opposite
// sides instead of repeatedly backing up and planning the same path.
function passingAngle(c, crew, heading, distance) {
  const sx = Math.sin(heading), sz = Math.cos(heading);
  let closest = Math.min(2.3, distance), offset = 0;
  for (const other of crew) {
    if (other === c || other.sheltered || Math.abs(other.p.y - c.p.y) > 1) continue;
    const dx = wdelta(other.p.x, c.p.x), dz = wdelta(other.p.z, c.p.z);
    const ahead = sx * dx + sz * dz, right = sz * dx - sx * dz;
    if (ahead <= 0 || ahead >= closest || Math.abs(right) >= 1) continue;
    closest = ahead;
    const side = right > .12 ? -1 : 1;
    offset = side * Math.atan2(1 - Math.abs(right), Math.max(.2, ahead - .55));
  }
  if (!offset) return heading;
  // In a single-file passage a sidestep can point straight at a wall.
  // Check the leading boot before turning the whole suit into it.
  const side = heading + offset, step = Math.min(.45, closest * .5);
  const y = crewFloor(wrapf(c.p.x + Math.sin(side) * step), wrapf(c.p.z + Math.cos(side) * step), crew, c);
  return y && Math.abs(y - c.p.y) <= 1 ? side : heading;
}

function walk(c, x, y, z, step, dt) {
  c.p.set(x, y, z);
  c.speed = step / dt;
  c.stridePhase = (c.stridePhase + TAU * step / c.strideLength) % TAU;
}

// Step out of the projected track before the moving rover overlaps us.
// Its axis-aligned reservation is wider across a diagonal approach.
function yieldToRover(c, crew, dt) {
  const rover = G.expedition, p = c.p;
  if (!rover?.riding || !rover.v || Math.abs(p.y - rover.p.y) > 2) return;
  const speed = Math.hypot(rover.v.x, rover.v.z);
  if (speed < .5) return;
  const fx = rover.v.x / speed, fz = rover.v.z / speed;
  const dx = wdelta(p.x, rover.p.x), dz = wdelta(p.z, rover.p.z);
  const ahead = dx * fx + dz * fz, side = dx * fz - dz * fx;
  const width = 2.4 * (Math.abs(fx) + Math.abs(fz));
  if (ahead < 0 || ahead > width + speed * 1.6 || Math.abs(side) >= width || !canSee(p, rover.p)) return;
  const step = Math.min(.18, dt * Math.min(3.1, c.speed + 8 * dt));
  for (const sign of [side < 0 ? -1 : 1, side < 0 ? 1 : -1]) {
    if (side * sign < -.2) continue;
    const x = wrapf(p.x + sign * fz * step), z = wrapf(p.z - sign * fx * step);
    const y = crewFloor(x, z, crew, c);
    if (!y || Math.abs(y - p.y) > 1) continue;
    c.route = c.chat = null;
    c.inspect = c.wave = 0;
    c.wait = .55;
    const heading = Math.atan2(sign * fz, -sign * fx);
    turn(c, heading, dt, 6);
    if (Math.abs(difference(heading, c.yaw)) > 1 && ahead > width + speed) c.speed = 0;
    else walk(c, x, y, z, step, dt);
    return true;
  }
}

// Boot phase follows actual distance through acceleration, turns and stops.
function travel(c, crew, dt) {
  const { p, goal, route } = c;
  const left = wdist(goal.x, goal.z, p.x, p.z);
  if (left < .13) {
    c.speed = 0;
    c.goal = c.errand = c.route = null;
    if (c.focus && c.sites.includes(c.focus.type)) {
      c.inspect = c.role === 'surveyor' ? 1.8 : range(c, 2.2, 3.2);
      c.wait = c.inspect + range(c, 1.25, 2.4);
    } else c.wait = G.sky.night > .65 ? range(c, 5, 8) : range(c, 3.1, 5.8);
    return;
  }
  while (route.length > 1 && wdist(route[0].x, route[0].z, p.x, p.z) < .055) route.shift();
  const to = route[0], distance = wdist(to.x, to.z, p.x, p.z);
  // Long orders are planned in short legs to bound the search on large maps.
  if (distance < .055) {
    c.route = null;
    c.speed = 0;
    if (to.pause) { c.wait = to.pause; c.failures = 0; }
    return;
  }
  const direct = angle(to.x, to.z, p);
  const heading = passingAngle(c, crew, direct, distance);
  const previousYaw = c.yaw;
  turn(c, heading, dt, 4.2);
  const error = difference(heading, c.yaw);
  let pace = Math.min(c.pace, left * 2.55) * Math.max(0, Math.cos(error));
  if (route.length > 1 && distance < .85) {
    const bend = difference(angle(route[1].x, route[1].z, to), direct);
    const approach = 1 - distance / .85;
    pace *= 1 - .66 * Math.min(1, Math.abs(bend)) * approach;
    // Look into the next leg unless someone needs our attention first.
    if (heading === direct) c.lookYaw = clamp(c.lookYaw + bend * .7 * approach, -.6, .6);
  }
  const speed = c.speed + clamp(pace - c.speed, -5 * dt, 3.3 * dt);
  const step = Math.min(.19, speed * dt, distance);
  // Start facing the path. Once walking, carry the stride around a bend
  // along the suit's forward axis instead of sliding across the boots.
  if (step < 1e-6 || Math.abs(error) > (c.speed ? 1.15 : .65)) { c.speed = 0; return; }
  let x = wrapf(p.x + Math.sin(c.yaw) * step), z = wrapf(p.z + Math.cos(c.yaw) * step);
  let y = crewFloor(x, z, crew, c);
  // Steering around a passer-by or leaning into a turn can put one boot
  // outside a narrow lane. Try the checked centre line before replanning.
  if (!y && Math.abs(difference(c.yaw, direct)) < 1) {
    c.yaw = previousYaw;
    turn(c, direct, dt, 4.2);
    if (Math.abs(difference(direct, c.yaw)) > .44) { c.speed = 0; return; }
    x = wrapf(p.x + Math.sin(direct) * step);
    z = wrapf(p.z + Math.cos(direct) * step);
    y = crewFloor(x, z, crew, c);
  }
  if (!y || Math.abs(y - p.y) > 1) { blocked(c); return; }
  walk(c, x, y, z, step, dt);
}

// Returns true when this tick spent a route search. Limit planning bursts
// after a save load or when several people meet at the same narrow passage.
export function tickCrew(c, crew, dt, visible, canPlan) {
  const external = c.goal && c.goal !== c.errand;
  if (!external) c.order = null;
  if (external && (c.order !== c.goal || c.orderX !== c.goal.x || c.orderZ !== c.goal.z)) {
    c.order = c.goal; c.orderX = c.goal.x; c.orderZ = c.goal.z;
    c.wait = c.retry = c.failures = c.inspect = c.wave = 0;
    c.focus = c.target = c.chat = c.route = null;
  }
  if ((!visible && !external) || c.sheltered) {
    c.recheck = (c.recheck || 0) - dt;
    if (c.recheck > 0) return;
    c.recheck = range(c, .7, 1.3);
  }
  const { p } = c;
  const y = crewFloor(p.x, p.z, crew, c);
  if (!c.sheltered && y && Math.abs(y - p.y) <= 1) p.y = y;
  else if (c.sheltered || !yieldToPilot(c, crew)) placeCrew(c, crew, p.x, p.z);
  if (c.sheltered || (!visible && !external) || !(dt > 0)) return;

  if (c.focus && (c.focus.damaged || c.focus.hidden || !G.buildings.list.includes(c.focus))) {
    sendCrew(c, null);
    c.wait = range(c, .5, 1.5);
  }
  const previous = c.gesture;
  c.gesture = null;
  c.aimPitch = c.lookYaw = 0;
  c.cooldown -= dt; c.scan -= dt;
  if (yieldToRover(c, crew, dt)) return false;
  let planned = false;
  if (!c.goal && c.wait <= 0) {
    chooseErrand(c, crew);
    if (!c.goal) c.wait = range(c, 2, 4);
  }
  if (!c.goal || c.wait > 0) rest(c, crew, dt);
  else {
    c.retry -= dt;
    if (!external && c.target && c.focus?.type === 'pad') recheckBeacon(c, crew, canPlan);
    if (!c.route && c.retry <= 0 && canPlan) {
      c.route = crewRoute(c, crew);
      planned = true;
      if (!c.route) blocked(c);
    }
    if (c.route) travel(c, crew, dt);
    else c.speed = 0;
  }
  c.gestureTime = c.gesture === previous ? c.gestureTime + dt : 0;
  return planned;
}
