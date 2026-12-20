// Dynamic things: item drops, plasma bolts, crystal aliens (AI), colonists, drop pods, supply crates, scanner.
import * as THREE from 'three';
import { G, has } from '../core/state.js';
import { H, near, wdelta, wdist, wrapf, rand, pick, clamp, damp, smooth } from '../core/constants.js';
import { B, isSolid } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';
import { World } from '../world/world.js';
import { collides, moveBody, support } from './physics.js';
import { stepRaider, seekFiringPosition } from './raid-route.js';
import { CREW_R, CREW_H, crewSpot } from './crew-navigation.js';
import { initCrew, placeCrew, sendCrew, tickCrew } from './crew-routine.js';
import { beginPodExit, walkPodExit } from './pod-arrival.js';
import { scheduleRallyArrivals } from './rally-colony.js';
import { groundContact } from './ground-contact.js';
import { createAlien, createAstronaut, glowSprite } from '../render/characters.js';
import { createDropPodModel, createSupplyCrateModel } from '../render/models.js';
import { curveObject, curveMaterial } from '../render/curve.js';
import { bakeModel } from '../render/bake.js';
import { blockColor } from '../render/atlas.js';
import { rockGeometry } from '../render/sky.js';

// A plan-view overlap can span two different floors. Use points inside
// the two upright bodies, including when the pilot is standing on a ledge.
// Query only for a ready strike. A jump and an actual wall both matter.
function reachesTarget(a, reach, building) {
  const p = building ? anchor.set(building.cx, building.y, building.cz) : G.player.p;
  const height = building ? (building.def?.h || 1.8) : (G.player.body?.h || 1.8);
  const top = p.y + height;
  const dx = wdelta(p.x, a.p.x), dz = wdelta(p.z, a.p.z);
  const gap = Math.max(0, a.p.y - top, p.y - a.p.y - a.h);
  if ((building && gap >= a.def.reach) || dx*dx + dz*dz + gap*gap >= reach*reach) return false;
  const y = clamp(p.y + .95, a.p.y + .12, a.p.y + a.h - .12);
  const dy = clamp(y, p.y + .12, top - .12) - y;
  if (dx*dx + dy*dy + dz*dz < 1e-12) return true;
  origin.set(a.p.x, y, a.p.z);
  strike.set(dx, dy, dz);
  const cover = shotCover(origin, strike, 1);
  return !cover || (!!building && cover.structure === building);
}
const anchor = new THREE.Vector3();
const origin = new THREE.Vector3(), strike = new THREE.Vector3();

// The shot is a point. Walk the crossed XZ columns of the sampled model,
// checking the full vertical span in each one, even for a thin tilted panel.
// Use p + v*t throughout, in metres for a bolt, seconds for a spit, or unit time for claws.
function structureEntry(b, p, v, end) {
  const grid = b.contact, { w, d, rate } = grid;
  const x = wdelta(p.x, b.cx);
  if (Math.abs(x) > w / (2 * rate) + Math.abs(v.x) * end) return Infinity;
  const z = wdelta(p.z, b.cz);
  if (Math.abs(z) > d / (2 * rate) + Math.abs(v.z) * end) return Infinity;
  const scale = b.model.group.scale.y, y = p.y - b.y;
  if (Math.min(y, y + v.y * end) > grid.top * scale ||
      Math.max(y, y + v.y * end) < grid.bottom * scale) return Infinity;
  const gx = x * rate + w / 2, gz = z * rate + d / 2;
  const dx = v.x * rate, dz = v.z * rate, sx = Math.sign(dx), sz = Math.sign(dz);
  let i = Math.floor(gx), j = Math.floor(gz), t = 0;
  let tx = dx ? (i + (dx > 0 ? 1 : 0) - gx) / dx : Infinity;
  let tz = dz ? (j + (dz > 0 ? 1 : 0) - gz) / dz : Infinity;
  for (;;) {
    const next = Math.min(tx, tz, end);
    if (i >= 0 && i < w && j >= 0 && j < d) {
      const k = j * w + i, low = grid.low[k] * scale, high = grid.high[k] * scale;
      const y0 = y + v.y * t, y1 = y + v.y * next;
      if (Math.max(y0, y1) >= low && Math.min(y0, y1) <= high) {
        if (y0 < low) return (low - y) / v.y;
        if (y0 > high) return (high - y) / v.y;
        return t;
      }
    }
    if (!(Math.min(tx, tz) <= end)) return Infinity;
    if (next === tx) { i += sx; tx += Math.abs(1 / dx); }
    if (next === tz) { j += sz; tz += Math.abs(1 / dz); }
    t = next;
  }
}

// Reservations govern construction. With a contact grid, the model itself
// supplies cover, including overhangs outside those reservation voxels.
const shotSolid = id => (id !== B.BARRIER || !G.world.contacts) && (G.world.isSolidId?.(id) ?? isSolid(id));
// Lightweight simulations expose solidAt or get without the world raycaster.
const simpleField = {
  raycast: World.prototype.raycast,
  get(x, y, z) {
    if (G.world.solidAt && !G.world.solidAt(x, y, z)) return B.AIR;
    return G.world.get?.(x, y, z) ?? B.BEDROCK;
  }
};
export function shotCover(p, v, end, ownerId) {
  const world = G.world;
  const field = world.raycast ? world : simpleField;
  let hit = field.raycast(p.x, p.y, p.z, v.x, v.y, v.z, end, shotSolid);
  if (world.contacts?.size) for (const b of world.contacts) {
    // A rotating turret muzzle can overlap the barrel's sampled resting pose.
    if (b.hidden || !b.contact?.low || (ownerId != null && b.id === ownerId)) continue;
    const dist = structureEntry(b, p, v, hit?.dist ?? end);
    if (dist < (hit?.dist ?? Infinity)) hit = { dist, structure: b };
  }
  return hit;
}

// A generous combat hitbox may extend to the wrong side of a wall. Check
// just the short segment from a candidate hit to the centre of the body.
const impact = new THREE.Vector3(), inward = new THREE.Vector3();
function exposed(p, v, t, centre, height, ownerId) {
  impact.copy(p).addScaledVector(v, t);
  inward.set(wdelta(centre.x, impact.x), centre.y + height - impact.y, wdelta(centre.z, impact.z));
  return !shotCover(impact, inward, 1, ownerId);
}

function alienEntry(a, p, v, end) {
  const r = a.animal ? a.r : a.boss ? 2.6 : a.hw + .35;
  return bodyEntry(a.p, p, v, end, r, a.h * .5, Math.max(1, a.h * .5 / r));
}

function bodyEntry(centre, p, v, end, r, height, scale) {
  const x = wdelta(centre.x, p.x), z = wdelta(centre.z, p.z);
  if (Math.abs(x) > end + r || Math.abs(z) > end + r) return Infinity;
  // Scale the original hit ellipsoid into a sphere for the ray test.
  const y = (centre.y + height - p.y) / scale, vy = v.y / scale;
  const c = x*x + y*y + z*z - r*r;
  if (c < 0) return 0;
  const dot = x*v.x + y*vy + z*v.z;
  const vv = v.x*v.x + vy*vy + v.z*v.z, disc = dot*dot - vv*c;
  return dot > 0 && disc > 0 ? (dot - Math.sqrt(disc)) / vv : Infinity;
}

// Passive wildlife reacts only inside the final, unobstructed bolt segment.
// A tie with the stopping point still belongs to cover or the combat target.
function wildlifeEntry(b, end, centre, radius, height) {
  const half = height * .5;
  const t = bodyEntry(centre,b.p,b.d,end,radius,half,half/radius);
  return t < end && exposed(b.p,b.d,t,centre,half,b.ownerId) ? t : Infinity;
}

// Use the same moving, squashable gel body for the reticle and the muzzle.
export function jellyHit(p, v, end, ownerId) {
  let hit = null;
  for (const c of G.critters?.list ?? []) {
    const { group, body } = c.m;
    if (!group.visible || group.scale.x <= 0) continue;
    const radius = .45 * group.scale.x * body.scale.x;
    const half = .35 * group.scale.y * body.scale.y;
    const height = half - .02;
    const t = bodyEntry(c.p, p, v, end, radius, height, half / radius);
    if (t > end || (t === end && hit) || !exposed(p, v, t, c.p, height, ownerId)) continue;
    hit = { c, t };
    end = t;
  }
  return hit;
}

function pilotEntry(p, v, end) {
  const centre = G.player.p;
  let enter = 0, exit = end;
  for (const key of ['x', 'y', 'z']) {
    const vertical = key === 'y';
    const offset = vertical ? centre.y - p.y : wdelta(centre[key], p[key]);
    const lo = offset - (vertical ? 0 : .6), hi = offset + (vertical ? 1.9 : .6);
    if (!v[key]) {
      if (lo >= 0 || hi <= 0) return Infinity;
      continue;
    }
    const a = lo / v[key], b = hi / v[key];
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (exit <= enter) return Infinity;
  }
  return enter;
}

// A two-block jump can lift a shardling a metre above its neighbour.
// Keep their place in line across that brief gap, never through a ceiling.
function sameRaidLevel(a, b) {
  const high = a.p.y > b.p.y ? a : b, low = high === a ? b : a;
  const top = low.p.y + low.h, gap = high.p.y - top;
  return gap < 0 || (!high.grounded && gap <= 1.1 &&
    !collides(G.world, high.p.x, top, high.p.z, high.hw, gap));
}

const ALIEN = {
  shardling: { hp: 32, speed: 4.6, hw: 0.45, h: 1.0, dmg: 9, reach: 1.7, xp: 1, drop: ['crystal', 1] },
  spitter: { hp: 46, speed: 3.0, hw: 0.4, h: 1.7, dmg: 11, reach: 14, xp: 2, drop: ['crystal', 2] },
  brute: { hp: 150, speed: 2.6, hw: 0.8, h: 2.4, dmg: 22, reach: 2.6, xp: 4, drop: ['crystal', 3] },
  queen: { hp: 1600, speed: 2.2, hw: 2.0, h: 7.0, dmg: 28, reach: 4.5, xp: 50, drop: ['starcore', 1] },
};
const NAMES = ['민준', '서연', '하준', '지우', '도윤', '수아', '아린', '이안', '노아', '유나', '레오', '미카', '하루', '소피', '라일라', '테오'];
const SUITS = ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#c77dff', '#ff8fab', '#90e0ef', '#f4a261'];

// Standalone pad models can also host scripted arrivals without a grid.
const readyPad = b => b.type === 'pad' && !b.hidden && !b.damaged && (b.build ?? 1) >= 1 && (b.eff ?? 1) >= .3;

// The 1.2 m cargo body can catch a ledge or a roof outside its centre
// column. Use the same contact surfaces as a falling suit, including props.
const CRATE_R = .6;
function crateFloor(x, z, top = H) {
  return support(G.world, x, top, z, CRATE_R, top + 1);
}

// A landed crate follows its own floor, even under a new bridge. Clear
// successive layers of fill only while they intersect the cargo body.
function settleCrate(c) {
  let y = c.gy;
  do {
    const face = support(G.world, c.x, y + 1.2, c.z, CRATE_R, 1.25);
    if (face > y) { y = face; continue; }
    if (face < y) y = crateFloor(c.x, c.z, y);
    break;
  } while (y < H);
  if (y !== c.gy) c.m.group.position.y = c.y = c.gy = y;
  return y;
}

export class Entities {
  constructor(scene) {
    this.scene = scene;
    this.jobs = []; // delayed actions on the simulation clock (pause-safe, unlike setTimeout)
    this.drops = []; this.bolts = []; this.aliens = []; this.colonists = []; this.pods = []; this.crates = []; this.scanMarks = []; this.enemyShots = [];
    // Shared pickup shapes. Logs use a cut section of the trunk.
    this.dropGeo = rockGeometry(4242, 1).scale(0.19, 0.16, 0.19);
    this.shardGeo = new THREE.OctahedronGeometry(0.17, 0).scale(0.75, 1.35, 0.75);
    this.boltGeo = new THREE.CapsuleGeometry(0.07, 0.9, 4, 8); this.boltGeo.rotateX(Math.PI / 2);
    this.boltMats = {};
    this.podQueue = 0; this.podTimer = 6;
  }

  // drops: fly to the player and land in the inventory
  spawnDrop(item, n, x, y, z, bonus = false) {
    const it = ITEMS[item];
    const col = it.icon && it.icon.block != null ? blockColor(it.icon.block) : new THREE.Color(it.icon.c1).toArray();
    const mat = curveMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(col[0], col[1], col[2]), emissive: new THREE.Color(col[0], col[1], col[2]), emissiveIntensity: it.rare ? 2.5 : 0.6, roughness: 0.4 }));
    const shard = ['ice', 'silica', 'crystal', 'glass', 'clamp', 'starcore', 'iridium', 'cell'].includes(item);
    if (shard) { mat.roughness = 0.15; mat.metalness = 0.1; } else { mat.roughness = 0.75; mat.emissiveIntensity *= 0.6; }
    const wood = item === 'log';
    if (wood) this.logGeo ??= new THREE.CylinderGeometry(.12,.13,.36,9).rotateZ(1.2);
    const m = new THREE.Mesh(wood ? this.logGeo : shard ? this.shardGeo : this.dropGeo, mat); m.frustumCulled = false;
    const glow = glowSprite(it.rare ? '#ff9af0' : '#ffffff', it.rare ? 1.4 : 0.7); glow.material.opacity = it.rare ? 0.7 : 0.3; m.add(glow);
    m.position.set(x, y, z); this.scene.add(m);
    this.drops.push({ item, n, m, age: 0, vx: rand(-2, 2), vy: rand(3, 5), vz: rand(-2, 2), bonus });
  }

  // bolts
  spawnBolt(x, y, z, dir, o) {
    const key = o.color.join(',');
    if (!this.boltMats[key]) this.boltMats[key] = curveMaterial(new THREE.MeshBasicMaterial({ color: new THREE.Color(o.color[0], o.color[1], o.color[2]) }));
    const m = new THREE.Mesh(this.boltGeo, this.boltMats[key]); m.frustumCulled = false;
    m.position.set(x, y, z); m.lookAt(x + dir.x, y + dir.y, z + dir.z);
    this.scene.add(m);
    this.bolts.push({ p: new THREE.Vector3(x, y, z), d: dir.clone(), speed: o.speed || 70, dmg: o.dmg, from: o.from, ownerId: o.ownerId, color: o.color, life: 1.2, m });
  }
  spawnEnemyShot(x, y, z, vel, dmg, color = [0.8, 3, 1.2]) {
    const m = glowSprite(new THREE.Color(color[0] / 3, color[1] / 3, color[2] / 3), 1.1); m.position.set(x, y, z);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), curveMaterial(new THREE.MeshBasicMaterial({ color: new THREE.Color(...color) }))); core.frustumCulled = false; m.add(core);
    this.scene.add(m);
    this.enemyShots.push({ p: new THREE.Vector3(x, y, z), v: vel.clone(), dmg, color, life: 4, m });
  }

  // aliens
  spawnAlien(kind, x, z, opts = {}) {
    const def = ALIEN[kind];
    let y = G.world.groundY(x, z) + 1.2;
    // A downhill spawn can put the uphill half of the body inside a cliff.
    if (opts.wave === 'raid' && (G.world.isSolidId || G.world.solidAt)) {
      while (y < H && collides(G.world, x, y, z, def.hw, def.h)) y++;
    }
    const model = createAlien(kind); curveObject(model.group); this.scene.add(model.group);
    const hpMul = opts.hpMul || 1;
    const a = {
      kind, def, p: new THREE.Vector3(wrapf(x), y, wrapf(z)), v: new THREE.Vector3(), hw: def.hw, h: def.h, grounded: false, step: true,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, yaw: 0, cd: rand(0.5, 1.5), flash: 0, charge: 0, model, stuck: 0, target: null, boss: kind === 'queen', phase: 0, t: 0,
      wave: opts.wave || null, guard: opts.guard || null,
    };
    a.body = a; // moveBody uses p,v,hw,h,grounded,step
    this.aliens.push(a);
    G.fx.burst(near(x, G.player.p.x), y + 0.5, near(z, G.player.p.z), { n: 20, speed: 4, life: 0.8, size: 0.4, size1: 0.05, color: [1.6, 0.5, 3], up: true });
    return a;
  }
  nearestAlien(x, z, maxD, mount) {
    let best = null, bd = maxD;
    // Test from the pivot, not a muzzle that may still face the previous
    // target. Keep ordinary proximity queries independent of line of sight.
    if (mount) origin.set(x, mount.y + mount.model.parts.head.position.y + mount.model.parts.barrel.position.y, z);
    for (const a of this.aliens) {
      if (a.hp <= 0) continue;
      const d = wdist(x, z, a.p.x, a.p.z);
      if (d >= bd) continue;
      if (mount) {
        strike.set(wdelta(a.p.x, x), a.p.y + a.h * .5 - origin.y, wdelta(a.p.z, z));
        if (shotCover(origin, strike, 1, mount.id)) continue;
      }
      bd = d; best = a;
    }
    return best;
  }
  hurtAlien(a, dmg, hitPos) {
    if (a.hp <= 0) return;
    if (!hitPos) hitPos = { x: near(a.p.x, G.player.p.x), y: a.p.y + 1, z: near(a.p.z, G.player.p.z) };
    const crit = Math.random() < 0.12;
    if (crit) dmg *= 2;
    a.hp -= dmg; a.flash = 1;
    G.ui.damageNumber(hitPos.x, hitPos.y + 0.5, hitPos.z, Math.round(dmg), crit);
    G.audio.play('hit', { volume: 0.5, pitch: rand(0.9, 1.2) });
    G.fx.burst(hitPos.x, hitPos.y, hitPos.z, { n: 8, speed: 5, life: 0.4, size: 0.2, size1: 0.02, color: [2, 0.8, 3.2], gravity: 6 });
    if (a.boss) G.ui.bossBar(a);
    // aggro
    a.target = 'player';
    if (a.hp <= 0) this.killAlien(a);
  }
  killAlien(a) {
    const px = near(a.p.x, G.player.p.x), pz = near(a.p.z, G.player.p.z);
    const s = a.boss ? 4 : a.kind === 'brute' ? 1.8 : 1;
    G.fx.burst(px, a.p.y + a.h * 0.5, pz, { n: 60 * s, speed: 8 * s, life: 1.4, size: 0.35, size1: 0.03, color: [1.4, 0.6, 3.4], color1: [3, 0.6, 2], gravity: 6, up: true });
    G.fx.ring(px, a.p.y + 0.3, pz, 0.3, 4 * s, 0xc27bff, 0.6);
    G.fx.flash(px, a.p.y + 1, pz, 0xb06cff, 30 * s, 16 * s, 0.4);
    G.particles.debrisBurst(px, a.p.y + a.h * 0.4, pz, [0.55, 0.3, 1.0], 14);
    G.audio.play('alien_die', { volume: 0.8 });
    G.stats.kills++;
    if (G.fate) G.fate.onKill(a);
    const [item, n] = a.def.drop;
    if (a.boss) { this.after(0.3, () => this.spawnDrop(item, n, px, a.p.y + 2, pz, true)); G.fx.shake = 1.4; G.fx.explosion(px, a.p.y + 3, pz, 3, { ringColor: 0xff4fd8 }); }
    else if (Math.random() < 0.75) this.spawnDrop(item, n + (Math.random() < 0.2 ? 1 : 0), px, a.p.y + 0.6, pz);
    this.scene.remove(a.model.group);
    this.aliens.splice(this.aliens.indexOf(a), 1);
    G.quests.event('kill', a.kind);
    if (G.events) G.events.onKill(a);
  }
  after(t, f) { this.jobs.push({ t, f }); }
  clearAliens() { for (const a of [...this.aliens]) { this.scene.remove(a.model.group); } this.aliens = []; }

  // colonists & pods
  spawnColonist(x, z, avoid) {
    const name = NAMES[this.colonists.length % NAMES.length];
    const model = createAstronaut({ accent: SUITS[this.colonists.length % SUITS.length], glow: pick(['#5ff3ff', '#7dff9a', '#ffb347']), skin: pick(['#f2c9a0', '#e0ac69', '#c68642', '#8d5524']), hair: pick(['#3a2a24', '#111', '#a0522d', '#e8c07a']) });
    model.group.scale.setScalar(0.92);
    bakeModel(model.group, model.parts, 'colonist', model.anim);
    curveObject(model.group); this.scene.add(model.group);
    const c = { name, model, p: new THREE.Vector3(wrapf(x), 0, wrapf(z)), goal: null };
    initCrew(c, this.colonists.length);
    placeCrew(c, this.colonists, x, z, avoid);
    const pilot = G.player.p;
    model.group.position.set(near(c.p.x, pilot.x), c.p.y, near(c.p.z, pilot.z));
    this.colonists.push(c);
    return c;
  }
  // Leave the pilot's approach in front of the habitat clear on restore.
  populateBase(count, hab) {
    const cx = hab?.cx ?? 104, cz = hab?.cz ?? 92;
    const homes = G.buildings.list.filter(b => ['house', 'lab', 'pad'].includes(b.type));
    const avoid = (x, z) => (Math.abs(wdelta(x, cx)) < 3.2 && wdelta(z, cz) > 0 && wdelta(z, cz) < 17) ||
      this.colonists.some(c => !c.sheltered && wdist(x, z, c.p.x, c.p.z) < 1.6);
    for (let i = 0; i < count; i++) {
      const home = homes[i % homes.length] || hab;
      const a = i * 2.399963, r = Math.max(home?.w ?? 7, home?.d ?? 7) / 2 + 2;
      const x = Math.floor((home?.cx ?? cx) + Math.sin(a) * r) + .5;
      const z = Math.floor((home?.cz ?? cz) + Math.cos(a) * r) + .5;
      const c = this.spawnColonist(x, z, avoid);
      c.yaw = Math.atan2(wdelta(home?.cx ?? cx, c.p.x), wdelta(home?.cz ?? cz, c.p.z));
      c.wait = 1 + i * .37;
    }
  }
  dropPod(x, z, n, pad = null) {
    const m = createDropPodModel(); curveObject(m.group); this.scene.add(m.group);
    const gy = G.world.groundY(x, z) + 1;
    m.group.position.set(near(x, G.player.p.x), gy + 120, near(z, G.player.p.z));
    this.pods.push({ m, pad, x: wrapf(x), z: wrapf(z), y: gy + 120, gy, state: 'fall', t: 0, n });
    G.audio.play('whoosh', { volume: 0.6 });
  }
  dropCrate(x, z, loot, opts = {}) {
    const m = createSupplyCrateModel(); curveObject(m.group); this.scene.add(m.group);
    x = wrapf(x); z = wrapf(z);
    const restore = opts.landed && Number.isFinite(opts.landedY) && opts.landedY >= 0 && opts.landedY <= H;
    const gy = restore ? opts.landedY : crateFloor(x, z);
    const c = { m, x, z, y: opts.landed ? gy : gy + 90, gy, landed: !!opts.landed, loot, t: 0, id: opts.id };
    if (restore) settleCrate(c); // Recheck any edits made just before saving.
    m.group.position.set(near(c.x, G.player.p.x), c.y, near(c.z, G.player.p.z));
    this.crates.push(c);
    return c;
  }
  openCrate(c) {
    const items = Object.entries(c.loot);
    for (const [k, n] of items) G.inv.add(k, n, { silent: true });
    G.ui.lootPopup('보급품 획득!', c.loot);
    G.audio.play('pickup_rare');
    const px = near(c.x, G.player.p.x), pz = near(c.z, G.player.p.z);
    G.fx.burst(px, c.gy + 1, pz, { n: 50, speed: 6, life: 1.2, size: 0.3, size1: 0.02, color: [3, 2.4, 0.8], gravity: 5, up: true });
    this.scene.remove(c.m.group);
    this.crates.splice(this.crates.indexOf(c), 1);
    G.quests.event('crate', c.id || 'crate');
  }
  crateInReach(p) {
    return this.crates.find(c => c.landed && wdist(c.x, c.z, p.x, p.z) < 3.2 && Math.abs(settleCrate(c) - p.y) < 3);
  }
  colonistAt(x, y, z, w, d, h) {
    return this.colonists.some(({ p, sheltered }) => !sheltered && y < p.y + CREW_H && y + h > p.y &&
      Math.abs(wdelta(x, p.x)) < w / 2 + CREW_R && Math.abs(wdelta(z, p.z)) < d / 2 + CREW_R);
  }
  blockOccupied(x, y, z) {
    if (this.colonistAt(x + .5, y, z + .5, 1, 1, 1)) return true;
    for (const a of this.aliens) { const dx = wdelta(x + 0.5, a.p.x), dz = wdelta(z + 0.5, a.p.z); if (Math.abs(dx) < a.hw + 0.5 && Math.abs(dz) < a.hw + 0.5 && y + 1 > a.p.y && y < a.p.y + a.h) return true; }
    return false;
  }

  // scanner (Q): highlight ores nearby
  scan(p) {
    if (this.scanCd > 0) return G.ui.toast('스캐너 재충전 중...');
    this.scanCd = 5;
    for (const m of this.scanMarks) this.scene.remove(m.s);
    this.scanMarks = [];
    G.audio.play('notify', { pitch: 0.7 }); G.audio.play('levelup', { volume: 0.4 });
    G.player.assistDrone('scan');
    const R = 14, found = [];
    const cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
    const want = { [B.ICE]: '#7fdcff', [B.IRON_ORE]: '#ffb07a', [B.TI_ORE]: '#e8f0ff', [B.SILICA]: '#ffffff', [B.CRYSTAL]: '#d08cff', [B.METEORITE]: '#ff9a3c' };
    for (let dy = -10; dy <= 6; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const id = G.world.get(cx + dx, cy + dy, cz + dz);
      if (want[id]) found.push([dx * dx + dy * dy + dz * dz, cx + dx, cy + dy, cz + dz, id]);
    }
    found.sort((a, b) => a[0] - b[0]);
    // A dense ice lens can otherwise fill all 70 slots ahead of the pinned
    // ore. Move just that scanned voxel to the front, even across a seam.
    const pin = G.ui.trackedDeposit;
    if (pin) {
      const i = found.findIndex(([,x,y,z]) => y + 1 === pin.y &&
        wdelta(x + .5, pin.x) === 0 && wdelta(z + .5, pin.z) === 0);
      if (i > 0) found.unshift(found.splice(i, 1)[0]);
    }
    const counts = {};
    for (const f of found.slice(0, 70)) {
      const s = glowSprite(want[f[4]], 0.9); s.position.set(f[1] + 0.5, f[2] + 0.5, f[3] + 0.5);
      s.material.depthTest = false; s.renderOrder = 20; this.scene.add(s);
      this.scanMarks.push({ s, t: 0, d: Math.sqrt(f[0]) });
      counts[f[4]] = (counts[f[4]] || 0) + 1;
    }
    const names = { [B.ICE]: '얼음', [B.IRON_ORE]: '철광석', [B.TI_ORE]: '티타늄', [B.SILICA]: '규사', [B.CRYSTAL]: '오로라이트', [B.METEORITE]: '이리듐' };
    const txt = Object.entries(counts).map(([k, n]) => `${names[k]} ${n}`).join(' · ');
    G.ui.toast(txt ? `루미　${txt}` : '주변에 유용한 광물이 없습니다');
    G.quests.event('scan');
  }

  // update
  update(dt) {
    for (let i = this.jobs.length - 1; i >= 0; i--) { const j = this.jobs[i]; j.t -= dt; if (j.t <= 0) { this.jobs.splice(i, 1); j.f(); } }
    const P = G.player; const px = P.p.x, pz = P.p.z;
    this.scanCd = (this.scanCd || 0) - dt;
    // scan markers fade in by distance, out after 9s
    for (let i = this.scanMarks.length - 1; i >= 0; i--) {
      const m = this.scanMarks[i]; m.t += dt;
      const a = clamp((m.t * 18 - m.d) / 3, 0, 1) * clamp((9 - m.t) / 2, 0, 1);
      m.s.material.opacity = a * (0.6 + 0.4 * Math.sin(m.t * 5 + m.d));
      if (m.t > 9) { this.scene.remove(m.s); this.scanMarks.splice(i, 1); }
    }
    // drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]; d.age += dt;
      const m = d.m;
      if (d.age < 0.3) { d.vy -= 18 * dt; m.position.x += d.vx * dt; m.position.y += d.vy * dt; m.position.z += d.vz * dt; }
      else {
        const tgt = new THREE.Vector3(px, P.p.y + 1.1, pz);
        const k = Math.min(1, dt * (6 + d.age * 14));
        m.position.lerp(tgt, k);
        if (m.position.distanceTo(tgt) < 0.5 || d.age > 2) {
          G.inv.add(d.item, d.n);
          if (d.bonus) G.ui.floatText(px, P.p.y + 2.4, pz, `×${d.n} 대박!`, '#ffd36e');
          G.audio.play(ITEMS[d.item].rare ? 'pickup_rare' : 'pickup', { volume: 0.55, pitch: rand(0.95, 1.15) });
          this.scene.remove(m); this.drops.splice(i, 1);
          continue;
        }
      }
      m.rotation.y += dt * 5; m.rotation.x += dt * 3;
    }
    // Player and turret bolts stop at the nearest reachable target or cover.
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.life -= dt;
      if (dt <= 0) continue;
      const step = b.speed * dt;
      const cover = shotCover(b.p, b.d, step, b.ownerId);
      let travel = cover?.dist ?? step, target = null;
      // Append hostile wildlife so a distance tie still favours cover and
      // campaign enemies. Turrets keep their original target list.
      const wildlife = b.from === 'player' ? G.wildlife?.targets() : null;
      const candidates = wildlife?.length ? this.aliens.concat(wildlife) : this.aliens;
      for (const a of candidates) {
        const t = alienEntry(a, b.p, b.d, travel);
        if (t > travel || (t === travel && (target || cover))) continue;
        if (exposed(b.p, b.d, t, a.p, a.h * .5, b.ownerId)) {
          travel = t; target = a;
        }
      }
      const jelly = b.from === 'player' && jellyHit(b.p, b.d, travel, b.ownerId);
      const popped = jelly && (jelly.t < travel || (!target && !cover));
      if (popped) travel = jelly.t;
      if (b.from === 'player' && !b.startled && G.wildlife?.startleAlong?.(b,travel,wildlifeEntry))
        b.startled = true;
      b.p.addScaledVector(b.d, travel);
      const hit = popped || target || cover;
      if (popped) G.critters.pop(jelly.c, b.p);
      else if (target?.animal) G.wildlife.hit(target.animal, b.dmg, b.p);
      else if (target) this.hurtAlien(target, b.dmg, b.p);
      else if (cover && !cover.structure && cover.id !== B.BARRIER) G.fx.sparks(b.p.x, b.p.y, b.p.z, b.color, 6, 4);
      if (b.from === 'player' && !hit) { // a few particles for a trail
        G.particles.emit({ x: b.p.x, y: b.p.y, z: b.p.z, life: 0.18, size: 0.22, size1: 0.02, color: b.color });
      }
      if (hit || b.life <= 0) { this.scene.remove(b.m); this.bolts.splice(i, 1); continue; }
      b.m.position.copy(b.p);
    }
    // enemy shots
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const s = this.enemyShots[i]; s.life -= dt;
      if (dt <= 0) continue;
      s.v.y -= 6 * dt;
      const cover = shotCover(s.p, s.v, dt);
      const t = pilotEntry(s.p, s.v, cover?.dist ?? dt);
      const pilot = Number.isFinite(t) && exposed(s.p, s.v, t, P.p, .95);
      s.p.addScaledVector(s.v, pilot ? t : cover?.dist ?? dt); s.m.position.copy(s.p);
      G.particles.emit({ x: s.p.x, y: s.p.y, z: s.p.z, life: 0.3, size: 0.35, size1: 0.02, color: s.color });
      const hit = pilot || cover;
      if (pilot) P.damage(s.dmg, { x: s.p.x - s.v.x, z: s.p.z - s.v.z });
      else if (cover) {
        const bld = cover.structure?.def ? cover.structure :
          cover.id === B.BARRIER && G.buildings?.findAt?.(cover.x, cover.y, cover.z);
        if (bld) G.buildings.damage(bld, s.dmg * 0.8);
      }
      if (hit || s.life <= 0) {
        G.fx.burst(s.p.x, s.p.y, s.p.z, { n: 14, speed: 4, life: 0.5, size: 0.3, size1: 0.02, color: s.color, gravity: 4 });
        if (hit) G.audio.play('alien_spit', { volume: 0.4, pitch: 0.7 });
        this.scene.remove(s.m); this.enemyShots.splice(i, 1);
      }
    }
    this.updateAliens(dt);
    this.updateColonists(dt);
    this.updatePods(dt);
  }

  updateAliens(dt) {
    const P = G.player; const px = P.p.x, pz = P.p.z;
    for (const a of [...this.aliens]) {
      a.t += dt; a.flash = Math.max(0, a.flash - dt * 5); a.cd -= dt;
      const rx = near(a.p.x, px), rz = near(a.p.z, pz);
      const dPlayer = Math.hypot(rx - px, rz - pz);
      // despawn far night stragglers at day
      if (!a.wave && !a.boss && !a.guard && G.sky.night < 0.2 && dPlayer > 50) { this.scene.remove(a.model.group); this.aliens.splice(this.aliens.indexOf(a), 1); continue; }
      // choose target
      let tx, tz, tb = null;
      const aggro = a.boss ? 60 : a.guard ? 26 : 32;
      const targetIsPlayer = (dPlayer < aggro || a.target === 'player') && !P.dead;
      if (targetIsPlayer) { tx = px; tz = pz; }
      else {
        tb = G.buildings.nearest(a.p.x, a.p.z, 70, (b) => b.type !== 'lamp' && b.type !== 'flag');
        if (tb) { tx = near(tb.cx, rx); tz = near(tb.cz, rz); }
        else if (a.guard) { tx = near(a.guard.x, rx); tz = near(a.guard.z, rz); }
        else { const hab = G.buildings.get('hab'); tx = hab ? near(hab.cx, rx) : rx; tz = hab ? near(hab.cz, rz) : rz; }
      }
      const dx = tx - rx, dz = tz - rz; const dist = Math.hypot(dx, dz) || 1;
      let want = 1;
      const reachB = tb ? Math.max(tb.w, tb.d) / 2 + a.def.reach * 0.6 : a.def.reach;
      if (a.kind === 'spitter') want = dist > 12 ? 1 : dist < 8 ? -0.6 : 0;
      else if (dist < reachB * 0.8) want = 0;
      if (a.guard && !tb && dist < 3) want = 0;
      const spd = a.def.speed * (a.boss && a.phase >= 2 ? 1.4 : 1);
      const raid = a.wave === 'raid';
      const ty = targetIsPlayer ? P.p.y : tb?.y;
      let vx = dx / dist, vz = dz / dist;
      if (raid && dt > 0 && a.route?.length) {
        const next = a.route.at(-1), x = wdelta(next.x, rx), z = wdelta(next.z, rz);
        const d = Math.hypot(x, z);
        if ((!next.exiting || Math.abs(ty - a.p.y) < 1) &&
            (a.kind === 'spitter' ? dist < 7 : dist < reachB)) a.route = null;
        else {
          want = 1;
          vx = x / Math.max(d, .65); vz = z / Math.max(d, .65);
          if (d < .42) a.route.pop();
        }
      }
      let moveX = vx * spd * want, moveZ = vz * spd * want;
      // Earlier raiders have already moved. Yield once per pair, leaving
      // cave exits and the withdrawal of trapped groups unobstructed.
      if (raid && dt > 0 && this.aliens.length > 1 && !a.route?.at(-1)?.exiting) {
        const nextX = a.p.x + a.v.x * dt, nextZ = a.p.z + a.v.z * dt;
        for (const b of this.aliens) {
          if (b === a) break;
          if (b.wave !== 'raid' || b.hp <= 0 || b.trappedAt != null) continue;
          const space = a.hw + b.hw + .1, x = wdelta(nextX, b.p.x);
          if (Math.abs(x) >= space) continue;
          const z = wdelta(nextZ, b.p.z), d2 = x*x + z*z;
          if (d2 >= space*space || !sameRaidLevel(a, b)) continue;
          // Ease off at rest so a group settles instead of circling.
          const d = Math.sqrt(d2), push = (want ? 4 : 2.25) * spd * (1 - d / space);
          // Back out diagonally if centres coincide or a blocked jump
          // leaves two bodies wedged together. One axis can slide free.
          if (d < space * (a.stuck > .85 ? .5 : .2)) {
            const back = push * Math.SQRT1_2;
            moveX += dx < 0 ? back : -back;
            moveZ += dz < 0 ? back : -back;
          } else {
            // Pass on the side that keeps the target ahead.
            const side = dx * z > dz * x ? -.4 : .4;
            moveX += (x - z * side) * push / d;
            moveZ += (z + x * side) * push / d;
          }
        }
        const speed2 = moveX*moveX + moveZ*moveZ;
        if (speed2 > spd*spd) {
          const k = spd / Math.sqrt(speed2);
          moveX *= k; moveZ *= k;
        }
      }
      a.v.x += (moveX - a.v.x) * Math.min(1, dt * 6);
      a.v.z += (moveZ - a.v.z) * Math.min(1, dt * 6);
      if (raid) {
        if (stepRaider(G.world, a, dt, tx, tz, reachB, want > 0, dPlayer <= aggro || a.target, ty)) {
          this.scene.remove(a.model.group);
          this.aliens.splice(this.aliens.indexOf(a), 1);
          continue;
        }
      } else {
        const res = moveBody(G.world, a, dt);
        if (res.blocked && a.grounded) { a.v.y = 7.5; a.stuck += dt; } else a.stuck = Math.max(0, a.stuck - dt);
        if (a.stuck > 3) { a.p.y += 2; a.stuck = 0; }
      }
      if (a.p.y < -10) { a.p.y = G.world.groundY(a.p.x, a.p.z) + 2; }
      a.yaw = Math.atan2(dx, dz);
      // attacks
      if (a.kind === 'spitter') {
        if (dist < 18 && a.cd <= 0) { a.charge = Math.min(1, a.charge + dt * 1.6); if (a.charge >= 1) { a.charge = 0; a.cd = 2.2; this.spit(a, rx, rz, tx, tz, targetIsPlayer, tb); } }
      } else if (a.boss) this.bossAI(a, dt, rx, rz, dPlayer);
      else if (dist < reachB && a.cd <= 0 && (targetIsPlayer || tb) && reachesTarget(a, reachB, tb)) {
        a.cd = a.kind === 'brute' ? 1.6 : 1.0;
        if (targetIsPlayer) P.damage(a.def.dmg, { x: rx, z: rz });
        else if (tb) { G.buildings.damage(tb, a.def.dmg); G.fx.sparks(near(tb.cx, px), tb.y + 1, near(tb.cz, pz), [3, 1, 2], 8, 5); }
        G.audio.play('alien_screech', { volume: 0.4, pitch: a.kind === 'brute' ? 0.6 : 1.2, distance: dPlayer });
        if (a.kind === 'brute') { G.fx.ring(rx, a.p.y + 0.2, rz, 0.5, 5, 0xff3c8a, 0.5); G.fx.shake = Math.max(G.fx.shake, 0.4); }
      }
      if (Math.random() < dt * 0.15 && dPlayer < 30) G.audio.play('alien_screech', { volume: 0.25, pitch: rand(0.8, 1.4), distance: dPlayer });
      // render
      a.model.group.position.set(rx, a.p.y, rz);
      a.model.group.rotation.y = a.yaw;
      a.model.group.visible = dPlayer < 120;
      a.model.anim(dt, { t: G.t, speed: Math.hypot(a.v.x, a.v.z), flash: a.flash, charge: a.charge, rage: a.phase });
    }
  }
  spit(a, rx, rz, tx, tz, atPlayer, tb) {
    const sy = a.p.y + 1.6;
    const ty = atPlayer ? G.player.p.y + 1 : (tb ? tb.y + 1.5 : a.p.y);
    const dx = tx - rx, dz = tz - rz, d = Math.hypot(dx, dz) || 1;
    if (a.wave === 'raid' && atPlayer && d <= 12.5 && !a.route?.length)
      seekFiringPosition(G.world, a, tx, ty, tz);
    const T = clamp(d / 14, 0.5, 1.4);
    const vel = new THREE.Vector3(dx / T, (ty - sy) / T + 3 * T, dz / T);
    this.spawnEnemyShot(rx, sy, rz, vel, a.def.dmg);
    G.audio.play('alien_spit', { volume: 0.5 });
  }
  bossAI(a, dt, rx, rz, dPlayer) {
    const P = G.player;
    const hpf = a.hp / a.maxHp;
    const phase = hpf > 0.66 ? 0 : hpf > 0.33 ? 1 : 2;
    if (phase !== a.phase) { a.phase = phase; G.ui.say('LUMI', phase === 1 ? '여왕이 분노했어요! 결정 탄막을 조심하세요!' : '마지막 힘을 쥐어짜고 있어요... 조금만 더!'); G.audio.play('boss_roar'); G.fx.shake = 1; a.cd = 2; }
    a.special = (a.special || 4) - dt;
    if (a.cd <= 0 && dPlayer < a.def.reach + 1 && reachesTarget(a, a.def.reach + 1)) { a.cd = 1.4; P.damage(a.def.dmg, { x: rx, z: rz }); G.fx.ring(rx, a.p.y + 0.2, rz, 1, 8, 0xff4fd8, 0.6); G.audio.play('explosion', { volume: 0.6 }); }
    if (a.special <= 0) {
      const pick2 = Math.random();
      if (pick2 < 0.4 || phase === 0) {
        // crystal barrage
        const n = 6 + phase * 4;
        for (let i = 0; i < n; i++) {
          const ang = Math.atan2(P.p.x - rx, P.p.z - rz) + (i - n / 2) * 0.12;
          const sp = 13 + phase * 2;
          this.after(i * 0.06, () => {
            if (a.hp <= 0) return;
            this.spawnEnemyShot(rx, a.p.y + 4.5, rz, new THREE.Vector3(Math.sin(ang) * sp, 4, Math.cos(ang) * sp), 12, [2.6, 0.6, 2.6]);
          });
        }
        G.audio.play('alien_spit', { volume: 0.8, pitch: 0.6 });
      } else if (pick2 < 0.7) {
        // shockwave slam
        a.charge = 1;
        this.after(0.9, () => {
          if (a.hp <= 0) return;
          a.charge = 0; const qx = near(a.p.x, G.player.p.x), qz = near(a.p.z, G.player.p.z);
          G.fx.ring(qx, a.p.y + 0.3, qz, 1, 16, 0xff4fd8, 0.9); G.fx.ring(qx, a.p.y + 0.3, qz, 1, 11, 0x5ff3ff, 0.7);
          G.fx.shake = 1.2; G.audio.play('meteor_impact', { volume: 0.7 });
          const d = Math.hypot(G.player.p.x - qx, G.player.p.z - qz);
          if (d < 14 && G.player.body.grounded) G.player.damage(20, { x: qx, z: qz });
        });
        G.ui.say('LUMI', '충격파가 와요! 점프하세요!', 2);
      } else {
        // summon shardlings
        for (let i = 0; i < 2 + phase; i++) this.spawnAlien('shardling', a.p.x + rand(-6, 6), a.p.z + rand(-6, 6), { wave: 'boss' });
        G.audio.play('boss_roar', { volume: 0.7 });
      }
      a.special = 5.5 - phase * 1.3;
    }
  }

  updateColonists(dt) {
    const pilot = G.player.p;
    let canPlan = true;
    for (const [index, c] of this.colonists.entries()) {
      if (!c.role) initCrew(c, index);
      const cd = wdist(c.p.x, c.p.z, pilot.x, pilot.z);
      if (c.arrival) c.wait = Math.max(c.wait, dt + .1);
      if (tickCrew(c, this.colonists, dt, cd < 70, canPlan)) canPlan = false;
      const group = c.model.group;
      group.visible = !c.sheltered && cd < 70;
      if (!group.visible) { if (c.arrival) c.arrival = null; continue; }
      // Follow the smoothed mesh near the camera without changing the voxel
      // height used by navigation, building placement and collision checks.
      const p = c.p;
      c.footTimer = (c.footTimer || 0) - dt;
      if (c.footTimer <= 0 || c.floorY !== p.y || c.drawY == null || (c.speed && !c.walking)) {
        // A boot reaches the upper voxel before its centre does. Cache the
        // absolute surface, never a stale offset from the previous voxel.
        c.floorY = p.y;
        // Walkers stay on the highest open terrain. A rounded one-block
        // rise at a foundation can differ from density by more than .56m.
        const h = groundContact(G.world, p.x, p.y + .6, p.z, 1.08);
        c.footY = h == null ? p.y : clamp(h, p.y - 1, p.y + .94);
        // A ramp can cross the voxel height mid-step. Resume the slower
        // cadence only once both the surface and boots are level with it.
        const slope = Math.abs(c.footY - p.y) > .05 || Math.abs((c.drawY ?? p.y) - p.y) > .05;
        c.footTimer = c.speed > 0 ? (slope ? .03 : cd < 30 ? .08 : .16) : .42;
      }
      c.walking = c.speed > 0;
      c.drawY = damp(c.drawY ?? c.footY, c.footY, 24, dt);
      group.position.set(near(p.x, pilot.x), c.drawY, near(p.z, pilot.z));
      group.rotation.y = c.yaw;
      const exit = c.arrival && walkPodExit(c, this.colonists, dt);
      if (!group.visible) continue;
      const sh = cd < 22;
      if (c.shadow !== sh) { c.shadow = sh; group.traverse(o => { if (o.isMesh) o.castShadow = sh; }); }
      c.model.anim(dt, { t: G.t + c.offset, speed: exit?.speed ?? c.speed, footing: exit?.footing, grounded: true, tool: null,
        helmetOff: has('breathable'), lamp: G.sky.night > .3, crew: true, role: c.role,
        stridePhase: c.stridePhase, strideLength: exit?.strideLength ?? c.strideLength, lookYaw: c.lookYaw ?? 0,
        aimPitch: exit ? -.19 : c.aimPitch ?? 0, gesture: c.gesture, gestureTime: c.gestureTime });
    }
  }

  vacantBeds() { return Math.min(16, G.buildings.housing?.() ?? 16) - this.colonists.length; }
  updatePods(dt) {
    const P = G.player;
    const base = G.buildings;
    if (G.rally && has('breathable')) {
      if (G.rally.flying || G.mode !== 'play' || G.paused || G.menu || P.dead) dt = 0;
      if (dt > 0) scheduleRallyArrivals(this);
    }
    if (dt > 0 && this.podQueue > 0) {
      this.podTimer = Math.max(0, this.podTimer - dt);
      if (!this.podTimer && !this.pods.some(p => p.state !== 'gone' && p.state !== 'leave')) {
        const pad = base.list.find(readyPad);
        const n = Math.min(this.podQueue, this.vacantBeds(), 3);
        if (pad && n > 0) {
          this.podQueue -= n; this.podTimer = 22; this.podHold = false;
          this.dropPod(pad.cx, pad.cz, n, pad);
          G.ui.toast(`이주민 캡슐 진입 중 (${n}명)`);
        } else if (!this.podHold) {
          this.podHold = true;
          G.ui.toast(n <= 0 ? '이주민 대기 중 · 빈 주거 공간이 필요합니다' : '이주민 대기 중 · 착륙장과 전력을 확인하세요', 'warn');
        }
      }
    }
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i]; p.t += dt;
      const rx = near(p.x, P.p.x), rz = near(p.z, P.p.z);
      const pad = p.pad || base.get('pad');
      // Keep the assigned deck even if a second pad comes back online.
      // Before the hatch opens, wave off and rebook a compromised landing.
      if (dt > 0 && p.pad && (p.state === 'fall' || p.state === 'land') &&
          (!base.list.includes(pad) || !readyPad(pad) || this.vacantBeds() < p.n)) {
        p.state = 'leave'; p.t = 0; p.m.setDoorOpen?.(0);
        this.podQueue += p.n; this.podTimer = 5;
        G.ui.toast('착륙 보류 · 안전해지면 다시 접근합니다', 'warn');
      }
      // gy is the original voxel reservation, also used by the flight
      // clock. Only the hull and exhaust settle on the painted deck.
      const deck = pad && wdist(p.x, p.z, pad.cx, pad.cz) < .01 &&
        pad.model?.group?.getObjectByName('touchdown-markings');
      const top = deck ? pad.y + deck.position.y * pad.model.group.scale.y : p.gy;
      if (p.state === 'land' || p.state === 'wait') {
        // Let the first suit come into view as the hatch swings down.
        const age = p.state === 'land' ? p.t - 1.4 : p.t;
        p.m.setDoorOpen?.(THREE.MathUtils.smoothstep(age, -.38, .68) -
          THREE.MathUtils.smoothstep(age, 6.8, 7.92));
      }
      if (p.state === 'fall') {
        const v = Math.max(6, (p.y - p.gy) * 1.2);
        p.y -= v * dt;
        if (p.y <= p.gy) {
          p.y = p.gy; p.state = 'land'; p.t = 0;
          G.fx.puff(rx, top + .035, rz, [0.7, 0.5, 0.4], 20, 1.3);
          G.audio.play('pod_land', { distance: Math.hypot(rx - P.p.x, rz - P.p.z) });
        }
      } else if (p.state === 'land') {
        if (p.t > 1.4) {
          // The hatch faces +Z. Disembark beyond the pad's reserved deck,
          // then fan out to different clear patches in front of it.
          const exit = p.z + (pad?.d ?? 3) / 2 + .75;
          for (let k = 0; k < p.n; k++) {
            const lane = k - (p.n - 1) / 2;
            const c = this.spawnColonist(p.x + lane * 1.45, exit);
            const spot = crewSpot(p.x + lane * 3, exit + 3 + c.random() * 2, this.colonists, c, 3);
            if (spot) sendCrew(c, spot);
            c.yaw = 0;
            c.wait = .15 + k * .42;
            if (deck && spot && !c.sheltered) beginPodExit(c, p, pad, top, k);
          }
          G.quests.event('colonists', p.n);
          G.ui.toast(`이주민 ${p.n}명 도착! (인구 ${this.colonists.length})`);
          G.audio.play('quest_complete');
          p.state = 'wait'; p.t = 0;
        }
      } else if (p.state === 'wait') {
        if (p.t > 8) { p.state = 'leave'; p.t = 0; }
      } else if (p.state === 'leave') {
        p.y += (2 + p.t * 14) * dt;
        if (p.y > p.gy + 120) { p.state = 'gone'; }
      }
      const height = p.y - p.gy, u = Math.min(1, height / 5);
      const y = p.y + (top - p.gy) * (1 - smooth(u)) - .85 * height * (1 - u) ** 2;
      p.m.group.position.set(rx, y, rz);
      if (p.state === 'fall')
        G.particles.emit({ x: rx + rand(-0.4, 0.4), y, z: rz + rand(-0.4, 0.4), vx: rand(-1, 1), vy: rand(-6, -3), vz: rand(-1, 1), life: 0.5, size: 1.1, size1: 0.2, color: [3, 1.6, 0.5], color1: [1, 0.2, 0.05], drag: 1 });
      else if (p.state === 'leave')
        G.particles.emit({ x: rx + rand(-0.3, 0.3), y, z: rz + rand(-0.3, 0.3), vx: rand(-1, 1), vy: -8, vz: rand(-1, 1), life: 0.6, size: 1, size1: 0.2, color: [3, 1.6, 0.5], color1: [1, 0.2, 0.05] });
      if (p.m.update) p.m.update(dt, { t: G.t, dt, fire: p.state === 'fall' || p.state === 'leave' ? 1 : 0 });
      if (p.state === 'gone') { this.scene.remove(p.m.group); this.pods.splice(i, 1); }
    }
    // crates falling
    for (const c of this.crates) {
      const rx = near(c.x, P.p.x), rz = near(c.z, P.p.z);
      if (c.landed) settleCrate(c);
      else {
        c.gy = crateFloor(c.x, c.z);
        c.y -= Math.max(5, (c.y - c.gy) * 0.9) * dt;
        G.particles.emit({ x: rx, y: c.y + 0.5, z: rz, vx: rand(-0.5, 0.5), vy: 2, vz: rand(-0.5, 0.5), life: 0.6, size: 0.6, size1: 0.1, color: [0.6, 2.4, 3] });
        if (c.y <= c.gy) { c.y = c.gy; c.landed = true; G.fx.puff(rx, c.gy + 0.2, rz, [0.7, 0.5, 0.4], 14, 1); G.audio.play('pod_land', { volume: 0.6, distance: Math.hypot(rx - P.p.x, rz - P.p.z) }); }
      }
      c.m.group.position.set(rx, c.y, rz);
      c.m.update && c.m.update(dt, { t: G.t, dt });
      // walk-over pickup
      if (c.landed && Math.hypot(rx - P.p.x, rz - P.p.z) < 1.8 && Math.abs(c.gy - P.p.y) < 2.5) { this.openCrate(c); break; }
    }
  }
}
export { ALIEN };
