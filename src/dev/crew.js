// Lab-only resident decisions. No quest mutations, inventory writes or save fields.
import { G, has } from '../core/state.js';
import { W, clamp, wdelta, wdist, wrapf } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';
import { collides, support } from '../game/physics.js';
import { initCrew } from '../game/crew-routine.js';
import { findDeposit } from '../game/deposits.js';

const duties = [
  ['정비사', 'factory', 'reactor', 'battery'],
  ['탐사원', 'extractor', 'pad', 'wreck'],
  ['생명유지 담당', 'greenhouse', 'oxygen', 'hab'],
  ['통신원', 'comms', 'pad', 'solar'],
];
const ores = new Set(['scrap', 'regolith', 'sand', 'iron_ore', 'silica', 'ice', 'crystal', 'iridium', 'ti_ore']);
const active = () => globalThis.__sfLab?.v?.crew === true;
const distance = (a, b) => wdist(a.x, a.z, b.x, b.z);
const range = c => Math.hypot(distance(c.p, G.player.p), c.p.y - G.player.p.y);
const air = p => has('breathable') || G.buildings.lifeSupportAt(p.x, p.z) || !!G.expedition?.supplies?.(p);
const depleted = new Map();
let states = new WeakMap(), owner;
function state(c, index = G.entities.colonists.indexOf(c)) {
  if (owner !== G.entities) {
    states = new WeakMap();
    depleted.clear();
    owner = G.entities;
  }
  let s = states.get(c);
  if (!s) {
    s = {index, role: duties[index % duties.length][0], action: 'routine', status: '근무 준비',
      key: null, destination: '', oxygen: 100, danger: false, route: [], next: 0, review: 0,
      origin: {x: c.p.x, z: c.p.z}};
    states.set(c, s);
  }
  return s;
}

export function nearestCrew(maxDistance = 5) {
  if (!active() || !G.player || !G.entities) return null;
  let best = null;
  for (const c of G.entities.colonists) {
    const d = range(c);
    if (d <= maxDistance && (!best || d < maxDistance)) { best = c; maxDistance = d; }
  }
  return best;
}

export function crewState(c) {
  if (!active() || !G.entities?.colonists.includes(c)) return null;
  const {role, action, status, key, destination, oxygen, danger, goal, pin} = state(c);
  const target = !danger && action === 'guide' ? pin : goal;
  return {role, action, status, key, destination, oxygen, danger, safe: air(c.p), distance: range(c),
    target: target ? {x: wrapf(target.x), z: wrapf(target.z)} : null};
}

// Share negative results across residents. The game's locator invalidates
// them on mining or after five seconds, so a depleted world is not rescanned
// on every click. Successful pins stay local to the requesting resident.
function deposit(key, previous) {
  const pin = findDeposit(key, depleted.get(key) || previous);
  if (pin?.empty) depleted.set(key, pin);
  else depleted.delete(key);
  return pin;
}

export function commandCrew(c, action, key = 'scrap') {
  if (!active() || G.mode !== 'play' || !G.player || G.player.dead || !G.entities?.colonists.includes(c) ||
      range(c) > 5 || !['routine', 'follow', 'home', 'guide'].includes(action)) return false;
  const s = state(c);
  let pin = null;
  if (action === 'guide') {
    if (!ores.has(key)) return false;
    pin = deposit(key, s.pin);
    if (!pin || pin.empty) return false;
  }
  Object.assign(s, {action, key: pin?.key ?? null, pin, goal: null, route: [], next: 0, review: 0,
    destination: pin ? ITEMS[key].name : '', status: '요청 확인'});
  return true;
}

// Every edge is checked against physical contacts again as the resident walks.
// This catches newly placed structures, moving rovers and changes to the ground.
function footing(c, x, z, fromY, radius, height) {
  const w = G.world;
  const floor = w.floorY(x, z);
  if (Math.abs(floor + 1 - fromY) > 1.2 || floor + 1 < (G.water?.level ?? -Infinity) ||
      w.get(Math.floor(x), floor, Math.floor(z)) === B.BARRIER) return NaN;
  const y = support(w, x, fromY + 1, z, radius, 2.01);
  if (!Number.isFinite(y) || Math.abs(y - fromY) > 1.01 || collides(w, x, y, z, radius, height) ||
      G.expedition?.intersects?.(x, z, radius * 2, radius * 2, y, height)) return NaN;
  for (const o of G.entities.colonists)
    if (o !== c && Math.abs(o.p.y - y) < height && wdist(x, z, o.p.x, o.p.z) < radius * 2) return NaN;
  return y;
}

const axes = [[1,0],[-1,0],[0,1],[0,-1]];
// Bounded weighted A* on wrapped voxel centres, one plan per simulation tick.
// A distant target is approached in stages. Never move to an untested point.
function plan(c, goal, stop, radius, height, blocked) {
  const root = {x: Math.floor(c.p.x) + .5, z: Math.floor(c.p.z) + .5, y: c.p.y, cost: 0, score: 0};
  let best = root, bestDist = distance(root, goal);
  const frontier = [root], visited = new Set([root.z * W + root.x]);
  for (let n = 0; n < 180 && frontier.length; n++) {
    let i = 0;
    for (let k = 1; k < frontier.length; k++) if (frontier[k].score < frontier[i].score) i = k;
    const here = frontier[i];
    frontier[i] = frontier.at(-1); frontier.pop();
    const d = distance(here, goal);
    if (d < bestDist) { best = here; bestDist = d; }
    if (d <= stop) break;
    for (const [dx, dz] of axes) {
      const x = wrapf(here.x + dx), z = wrapf(here.z + dz), id = z * W + x;
      if (visited.has(id) || (blocked && x === blocked.x && z === blocked.z)) continue;
      const y = footing(c, x, z, here.y, radius, height);
      if (!Number.isFinite(y)) continue;
      visited.add(id);
      const cost = here.cost + 1 + .35 * Math.abs(y - here.y);
      const score = cost + 1.25 * (Math.abs(wdelta(goal.x, x)) + Math.abs(wdelta(goal.z, z)));
      frontier.push({x, y, z, cost, score, prev: here});
    }
  }
  const route = [];
  for (let p = best; p.prev; p = p.prev) route.push({x: p.x, z: p.z});
  if (!route.length && bestDist <= stop && distance(root, c.p) > .001) route.push(root);
  return route;
}

function location(b, index) {
  const a = index * 2.4 + .55;
  return {x: wrapf(b.cx + Math.sin(a) * (b.w / 2 + 1.8)),
    z: wrapf(b.cz + Math.cos(a) * (b.d / 2 + 1.8)), name: b.def?.name || '기지'};
}

function shelter(c, s) {
  let closest, best = Infinity;
  function offer(p, name, stop) {
    const d = distance(c.p, p);
    if (d < best) { closest = {x: p.x, z: p.z, name, stop}; best = d; }
  }
  for (const b of G.buildings.list) {
    if (!b.def?.ls || b.damaged || (b.type === 'wreck' && has('built_hab')) ||
        (b.type === 'oxygen' && b.eff < .3)) continue;
    offer({x: b.cx, z: b.cz}, b.def.name, b.def.ls * .75);
  }
  if (G.expedition?.p) offer(G.expedition.p, '로버', 5);
  for (const relay of G.expedition?.relays || []) offer(relay, '산소 중계기', 7);
  return closest || {...s.origin, name: '출발 지점', stop: 1};
}

function aim(c, point, dt) {
  const a = Math.atan2(wdelta(point.x, c.p.x), wdelta(point.z, c.p.z));
  if (!Number.isFinite(c.yaw)) c.yaw = a;
  c.yaw += Math.atan2(Math.sin(a - c.yaw), Math.cos(a - c.yaw)) * (1 - Math.exp(-11 * dt));
}

function decide(c, s, nearby, safe) {
  const player = G.player;
  const threat = G.entities.aliens.find(a => a.hp > 0 && distance(a.p, c.p) < 10);
  const storm = G.env.storm > .6 || G.env.flare > 0;
  const low = s.oxygen < 25 || (s.refill && s.oxygen < 80);
  const escort = !player.dead && player.lowO2 && !player.inLS && nearby < 10 && s.action !== 'routine';
  s.refill = low;
  s.danger = !!(threat || storm || low || escort);
  function go(goal, stop, speed, status, destination, look = goal) {
    if (!s.goal || !goal || distance(s.planned || s.goal, goal) > 2 || s.stop !== stop) {
      s.route = []; s.next = 0;
      s.planned = null;
    }
    s.goal = goal && {x: wrapf(goal.x), z: wrapf(goal.z)};
    Object.assign(s, {stop, speed, status, destination, look});
  }
  if (s.danger) {
    const refuge = shelter(c, s);
    if (threat && distance(c.p, threat.p) < 8) {
      const a = Math.atan2(wdelta(c.p.x, threat.p.x), wdelta(c.p.z, threat.p.z));
      return go({x: c.p.x + 6 * Math.sin(a), z: c.p.z + 6 * Math.cos(a)}, 1, 4.6, '외계 생명체 회피 중', '안전 지대');
    }
    if (safe && !threat) return go(null, 0, 0, low ? '산소 충전 중' : '안전 지대 대기', refuge.name, player.p);
    return go(refuge, refuge.stop, 4.3, escort ? '산소 공급처로 안내 중' : '긴급 대피 중', refuge.name);
  }
  if (s.action === 'follow') {
    if (player.dead || nearby < 2.25) return go(null, 0, 0, '동행 대기', '조종사', player.p);
    return go(player.p, 1.65, nearby > 7 ? 5.4 : 3.8, '조종사를 따라가는 중', '조종사');
  }
  if (s.action === 'guide') {
    s.pin = deposit(s.key, s.pin);
    if (!s.pin || s.pin.empty) {
      s.action = 'routine'; s.key = null;
      return go(null, 0, 0, '남은 자원 없음', '', player.p);
    }
    const label = ITEMS[s.key].name + (s.pin.depth ? ' · 지하 ' + s.pin.depth + 'm' : '');
    if (distance(c.p, s.pin) <= 2.1) return go(null, 0, 0, '채굴 지점 도착', label, s.pin);
    if (nearby > 8) return go(null, 0, 0, '조종사를 기다리는 중', label, player.p);
    return go(s.pin, 1.6, 3.1, '자원 안내 중', label);
  }
  const home = G.buildings.get('hab') || G.buildings.get('wreck');
  if (s.action === 'home' || G.sky.night > .65) {
    const point = home ? location(home, s.index) : s.origin;
    if (distance(c.p, point) < 1.3) return go(null, 0, 0, '기지에서 휴식 중', point.name || '기지', player.p);
    return go(point, .85, 3.2, '기지로 복귀 중', point.name || '기지');
  }
  if (nearby < 3.5 && !player.dead) return go(null, 0, 0, '대화 대기', '조종사', player.p);
  const shift = Math.floor(G.t / (12 + s.index % 4));
  const jobs = duties[s.index % duties.length].slice(1);
  const building = G.buildings.get(jobs[shift % jobs.length]) || home;
  const point = building ? location(building, s.index + shift) : s.origin;
  if (distance(c.p, point) < 1.3) return go(null, 0, 0, '시설 점검 중', point.name || '기지', building && {x: building.cx, z: building.cz});
  go(point, .85, 1.85 + .15 * (s.index % 4), '근무지로 이동 중', point.name || '기지');
}

// Return the predicate used by updateColonists to run exactly one controller.
// Let the game finish pod exits, explicit orders and sheltered placement.
const all = () => true, none = () => false;
const useStockCrew = c => !!(c.goal || c.sheltered);
export function advanceCrew(entities, dt, radius, height) {
  if (!active()) { owner = null; return all; }
  if (!(dt > 0) || G.mode !== 'play' || G.menu || G.paused) return none;
  let budget = 1;
  for (const [i, c] of entities.colonists.entries()) {
    if (useStockCrew(c)) {
      const s = states.get(c);
      if (s) { s.route = []; s.next = s.review = 0; }
      continue;
    }
    if (!c.role) initCrew(c, i);
    const s = state(c, i), safe = air(c.p);
    s.oxygen = clamp(s.oxygen + (safe ? 12 : G.env.storm > .6 ? -3 : -1.5) * dt, 0, 100);
    s.review -= dt; s.next -= dt;
    if (s.review <= 0) {
      decide(c, s, range(c), safe);
      s.review = .18 + .025 * (i % 5);
    }
    c.speed = 0;
    if (!s.goal || distance(c.p, s.goal) <= s.stop) {
      if (s.look) aim(c, s.look, dt);
      continue;
    }
    if (!s.route.length && budget && s.next <= 0) {
      s.planned = s.goal;
      s.route = plan(c, s.goal, s.stop, radius, height, s.blocked);
      s.blocked = null;
      budget--;
      s.next = s.route.length ? .35 : 1.5;
    }
    const waypoint = s.route.at(-1);
    if (!waypoint) { s.status = '통행로 확인 중'; continue; }
    const d = distance(waypoint, c.p), step = Math.min(d, s.speed * dt, .2);
    if (d < .001) { s.route.pop(); continue; }
    const x = wrapf(c.p.x + wdelta(waypoint.x, c.p.x) * step / d);
    const z = wrapf(c.p.z + wdelta(waypoint.z, c.p.z) * step / d);
    const y = footing(c, x, z, c.p.y, radius, height);
    if (!Number.isFinite(y)) { s.blocked = waypoint; s.route = []; s.next = .28; continue; }
    aim(c, waypoint, dt);
    c.p.set(x, y, z);
    c.speed = step / dt;
    const tau = 2 * Math.PI;
    c.stridePhase = (c.stridePhase + tau * step / c.strideLength) % tau;
    if (step >= d) s.route.pop();
  }
  return useStockCrew;
}
