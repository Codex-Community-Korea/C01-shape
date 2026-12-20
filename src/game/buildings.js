// Buildings: placement (ghost), foundations, collision barriers, power grid, production, life support, turrets.
import * as THREE from 'three';
import { G, has, flag } from '../core/state.js';
import { MIN_POWER, W, wrapi, near, wdist, wdelta, clamp, rand } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { BUILDINGS, ITEMS } from '../data/content.js';
import { Farm } from './farming.js';
import { repairReserveWarning } from './placement-cost.js';
import { groundedShip, launchShip, callsign } from './recovery.js';
import { createBuildingModel } from '../render/models.js';
import { deployHabitat } from '../render/habitat-deployment.js';
import { releaseSpores } from '../render/glasshouse.js';
import { curveObject, curveMaterial, CURVE_VERT, curveU } from '../render/curve.js';
import { ContactGrid, buildingContact, traceStructure } from './contact-grid.js';
import { foundation } from '../render/foundation.js';
import { WATER_FINAL } from '../world/worldgen.js';
import { treeAt, isLeaf } from '../world/trees.js';

export { MIN_POWER };
export const REPAIR_COST = Object.freeze({ iron: 2 });

// Production clocks and the F panel use the same units of work per second.
export function productionRate(b, population) {
  if (b.damaged || b.build < 1 || population < (b.def.needPop || 0)) return 0;
  const speed = b.nursery ? .5 : b.eff;
  return speed >= MIN_POWER ? speed * (1 + population * .05) : 0;
}

const masonry = new Set([B.LOG, B.BRICK, B.GLASS, B.PANEL, B.LAMP, B.CRYSTAL_LAMP]);
const soil = new Set([B.REGOLITH, B.SAND, B.BASALT, B.ICE]);
const isFill = (world, x, y, z, id) => soil.has(id) && world.edits?.get(world.idx(x,y,z)) === id;

// Outline exactly the cell to remove, including the trunk of an adjacent
// overhanging tree. Leave the middle of each edge open so the soil shows.
function blockerCorners() {
  const ends = [];
  for (const x of [-.51,.51]) for (const y of [-.51,.51]) for (const z of [-.51,.51]) {
    ends.push(x,y,z, x*.35,y,z, x,y,z, x,y*.35,z, x,y,z, x,y,z*.35);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(ends,3));
  const mark = new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
    color:0xffe6ac, transparent:true, depthTest:false, depthWrite:false, toneMapped:false
  }));
  mark.renderOrder = 16;
  return curveObject(mark);
}

// Use the same easing on the first restored frame and during construction.
const buildHeight = e => Math.max(.02, 1 + 2.2 * (e - 1) ** 3 + 1.2 * (e - 1) ** 2);

// Match the open sole/helmet boundaries in physics.contact so standing
// on a panel is safe, but a moving panel cannot enter the body.
function panelOverlap(b, body) {
  if (!body?.p) return false;
  const { p, hw, h } = body;
  return Number.isFinite(buildingContact(b, p.x, p.z, hw, p.y + 1e-5, p.y + h - 1e-5, true));
}

const nearPanel = (b, p) => p && wdist(b.cx, b.cz, p.x, p.z) < 4;
function panelAngles(b) {
  // Save the last tested orientation. The visual model can be slightly
  // ahead of the contact grid between samples.
  const { x, y } = new THREE.Euler().setFromQuaternion(b.contactPose, 'YXZ');
  return [x, y];
}

const WRECK = { get name() { return callsign() + ' · 불시착 지점'; }, size: [15, 7], h: 4, cost: {}, power: 0, ls: 18, hp: 9999, boxes: [[2, 1, 14, 6, 3]], desc: '추락한 우리 배. 비상 산소장이 아직 작동 중.' };

// At a distance the oxygen boundary reads as a thin layer of air. Close
// to the pilot it catches light in short vertical eddies, not a solid wall.
// Measure the crossing in XZ like lifeSupportAt(), including over slopes.
const bubbleVert = `${CURVE_VERT}
uniform vec2 uPilot;
varying vec3 vN; varying vec3 vV; varying vec2 vOffset;
void main() {
  vec4 wp = modelMatrix * vec4(position,1.0);
  vOffset = wp.xz - uPilot;
  vN = normal;
  wp = curveWorld(wp);
  vV = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const bubbleFrag = `uniform float uTime; uniform vec3 uColor; uniform float uAlpha;
varying vec3 vN; varying vec3 vV; varying vec2 vOffset;
void main() {
  vec3 view = vV * inversesqrt(max(dot(vV,vV), 0.00001));
  float rim = 1.0 - min(1.0, abs(dot(normalize(vN),view)));
  float foot = 1.0 - smoothstep(.045, .36, vN.y);
  float here = 1.0 - smoothstep(1.0, 21.0, dot(vOffset,vOffset));
  float drift = sin(vN.x*53.0 + vN.z*35.0 + uTime*.58 + sin(vN.y*12.0 - uTime));
  float filament = smoothstep(.6, 1.0, drift);
  float air = foot*(.003 + .007*rim*rim);
  float crossing = here*foot*(.038 + .10*filament);
  gl_FragColor = vec4(uColor, uAlpha * (air + crossing));
}`;

function rotRect(x0, z0, x1, z1, w, d, rot) {
  // rotate rect [x0,x1)x[z0,z1) inside a w x d footprint by rot*90deg
  const pts = [[x0, z0], [x1, z1]].map(([x, z]) => {
    if (rot === 1) return [d - z, x];
    if (rot === 2) return [w - x, d - z];
    if (rot === 3) return [z, w - x];
    return [x, z];
  });
  return [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
}

export class BuildingSystem {
  constructor(scene) {
    this.scene = scene;
    this.list = []; this.nextId = 1;
    this.farm = new Farm();
    this.barrier = new Map();
    G.world.contacts = new Set();
    this.ghost = null;
    this.power = { prod: 0, cons: 0, stored: 0, cap: 0, ratio: 1, startup: 0 };
    this.bubbleMat = new THREE.ShaderMaterial({ uniforms: { uCurve: curveU.uCurve, uTime: { value: 0 }, uPilot: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color(0.35, 0.95, 1.0) }, uAlpha: { value: 1 } },
      vertexShader: bubbleVert, fragmentShader: bubbleFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.bubbleMat.forceSinglePass = true;
    this.bubbleGeo = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    this.ship = { hull: false, tanks: false, engines: false, shield: false, nav: false, fuel: 0 };
    this.population = 0;
  }
  def(type) { return type === 'wreck' ? WRECK : BUILDINGS[type]; }
  count(type) { return this.list.filter((b) => b.type === type).length; }
  get(type) { return this.list.find((b) => b.type === type); }
  housing() {
    // Count beds, not lights. A temporary outage needn't evict residents.
    let homes = 0, bunks = 0;
    for (const b of this.list) {
      if (b.damaged || b.build < 1) continue;
      homes += b.def.housing || 0;
      if (b.type === 'hab') bunks = 2;
    }
    return homes + bunks;
  }

  dims(type, rot) { const d = this.def(type); return rot % 2 ? [d.size[1], d.size[0]] : [d.size[0], d.size[1]]; }

  // check placement for footprint with min corner (x0,z0)
  check(type, x0, z0, rot) {
    const def = this.def(type); const [w, d] = this.dims(type, rot);
    const world = G.world;
    const overlap = '다른 구조물과 겹칩니다. 부지를 옮기세요';
    let sum = 0, n = 0, mn = 99, mx = -1;
    let trunk, peak;
    for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) {
      const x = x0 + dx, z = z0 + dz;
      const g = world.groundY(x, z);
      for (let y = g - 1; y <= g + 2; y++) if (world.get(x, y, z) === B.BARRIER) return { ok: false, reason: overlap };
      // Preview the ground under a rooted stem, never the top of the tree.
      const tree = treeAt(world, x, z);
      trunk ??= tree;
      const height = tree?.top === g ? tree.base : g + 1;
      if (height > mx) peak = world.get(x, height - 1, z);
      sum += height; n++; mn = Math.min(mn, height); mx = Math.max(mx, height);
    }
    const y = Math.round(sum / n);
    const tooSteep = mx - mn > 5;
    // overlap with existing footprints
    for (const b of this.list) {
      const ox = Math.abs(wdelta(b.x0 + b.w / 2, x0 + w / 2)) < (b.w + w) / 2;
      const oz = Math.abs(wdelta(b.z0 + b.d / 2, z0 + d / 2)) < (b.d + d) / 2;
      if (ox && oz) return { ok: false, y, reason: overlap };
    }
    // The foundation replaces the surface and cuts high columns down to y-1.
    // Protect timber and other placed blocks even under a natural overhang.
    if (!trunk) for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) {
      const x = x0 + dx, z = z0 + dz, g = world.groundY(x, z);
      const bottom = tooSteep ? g : Math.min(g, y - 1);
      for (let k = g; k >= bottom; k--) {
        const id = world.get(x, k, z);
        // A player-levelled terrace is a valid support. Only raised fill
        // that would be dug out to make space needs to be picked up first.
        if (id !== B.SCRAP && !masonry.has(id) && !(k>=y && isFill(world,x,k,z,id))) continue;
        const reason = id === B.SCRAP ? '우주선 잔해를 드릴로 회수하세요'
          : id === B.LOG ? '설치한 목재를 드릴로 회수하세요' : '설치한 블록을 드릴로 회수하세요';
        return { ok: false, y, reason, blocker: { x: wrapi(x), y: k, z: wrapi(z), id } };
      }
    }
    if (tooSteep) return { ok: false, y, reason: peak === B.BASALT
      ? '현무암을 깎아 높이 차를 5m 이내로 줄이세요' : '지형이 가파릅니다. 높이 차를 5m 이내로 줄이세요' };
    if (y <= WATER_FINAL && type !== 'wreck') return { ok: false, y, reason: `침수 위험이 있습니다. 높이 ${WATER_FINAL + 1}m 이상에 지으세요` };
    const blockedByTree = (tree, reason) => ({ ok: false, y, reason, blocker: { x: tree.x, y: tree.base, z: tree.z, id: B.LOG } });
    if (trunk) return blockedByTree(trunk, trunk.leaf ? '별나무 밑동을 드릴로 자르세요' : '남은 그루터기를 드릴로 제거하세요');
    // Leaves are not drill targets. Only a live crown inside an occupied
    // volume matters, and the player needs the stem to clear it.
    if (world.trees?.size) for (const [x1, z1, x2, z2, h] of def.boxes || [[0, 0, ...def.size, def.h]]) {
      const [left, back, right, front] = rotRect(x1, z1, x2, z2, ...def.size, rot);
      for (let dz = back - 2; dz < front + 2; dz++) for (let dx = left - 2; dx < right + 2; dx++) {
        const tree = treeAt(world, x0 + dx, z0 + dz);
        if (!tree?.leaf) continue;
        const x = clamp(dx, left, right - 1), z = clamp(dz, back, front - 1);
        for (let k = Math.max(y, tree.top - 1); k <= Math.min(y + h - 1, tree.top + 1); k++) {
          // Match the crown in trees.js, including shared leaves across seams.
          if ((dx - x) ** 2 + (dz - z) ** 2 + 1.6 * (k - tree.top) ** 2 > 6) continue;
          if (isLeaf(world.get(x0 + x, k, z0 + z)))
            return blockedByTree(tree, '나뭇가지가 걸립니다. 옆 나무 밑동을 드릴로 자르세요');
        }
      }
    }
    if(G.expedition?.intersects(x0+w/2,z0+d/2,w,d,y,def.h)) return {ok:false,y,reason:'로버를 부지 밖으로 이동하세요'};
    if (G.entities?.colonistAt?.(x0 + w / 2, y, z0 + d / 2, w, d, def.h)) return { ok: false, y, reason: '이주민이 부지를 벗어날 때까지 기다리세요' };
    // player inside?
    const p = G.player.p;
    if (Math.abs(wdelta(p.x, x0 + w / 2)) < w / 2 + 0.4 && Math.abs(wdelta(p.z, z0 + d / 2)) < d / 2 + 0.4 && p.y < y + def.h + 1) return { ok: false, y, reason: '부지 밖으로 비켜 주세요' };
    if (def.cost && !G.inv.has(def.cost)) return { ok: false, y, reason: '자원 부족', missing: true };
    const reason = repairReserveWarning(def.cost);
    if (reason) return { ok: false, y, reason };
    return { ok: true, y };
  }

  place(type, x0, z0, rot = 0, opts = {}) {
    const def = this.def(type); const [w, d] = this.dims(type, rot);
    x0 = wrapi(x0); z0 = wrapi(z0);
    let y = opts.y;
    if (y == null) { const c = this.check(type, x0, z0, rot); y = c.y; }
    const b = {
      id: this.nextId++, type, def, x0, z0, y, rot, w, d, cx: x0 + w / 2, cz: z0 + d / 2,
      hp: def.hp, maxHp: def.hp, damaged: false, eff: 1, timers: {}, build: opts.instant ? 1 : 0, used: false, charge: 0, aimYaw: 0, aimPitch: 0, fire: 0, cool: 0, status: '',
    };
    // terrain: flatten + foundation + barriers
    const world = G.world;
    if (!opts.restore) {
      if (!opts.noFlatten) {
        for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) {
          const x = x0 + dx, z = z0 + dz;
          const g = world.groundY(x, z);
          for (let yy = y; yy <= y + def.h + 3 && yy < 63; yy++) world.setRaw(x, yy, z, B.AIR);
          for (let yy = Math.min(g, y - 1); yy <= y - 1; yy++) {
            const id=world.get(x,yy,z);
            if (id!==B.BEDROCK && !isFill(world,x,yy,z,id)) world.setRaw(x,yy,z,B.FOUNDATION);
          }
        }
      }
      const boxes = def.boxes || [[0, 0, def.size[0], def.size[1], def.h]];
      for (const bx of boxes) {
        const [rx0, rz0, rx1, rz1] = rotRect(bx[0], bx[1], bx[2], bx[3], def.size[0], def.size[1], rot);
        for (let dz = rz0; dz < rz1; dz++) for (let dx = rx0; dx < rx1; dx++) for (let yy = y; yy < y + bx[4] && yy < 63; yy++) {
          world.setRaw(x0 + dx, yy, z0 + dz, B.BARRIER);
        }
      }
      if (!opts.deferLight) world.relightArea(x0, z0, x0 + w, z0 + d);
    }
    // register barrier cells
    for (let dz = -1; dz <= d; dz++) for (let dx = -1; dx <= w; dx++) for (let yy = y; yy < y + Math.max(def.h, 2) + 18 && yy < 64; yy++) {
      const bi = world.idx(x0 + dx, yy, z0 + dz);
      if (world.get(x0 + dx, yy, z0 + dz) === B.BARRIER && (dx >= 0 && dx < w && dz >= 0 && dz < d || !this.barrier.has(bi))) this.barrier.set(bi, b);
    }
    // model
    let model;
    if (type === 'wreck') model = groundedShip();
    else model = createBuildingModel(type);
    if (type !== 'wreck' && !opts.noFlatten) {
      model.group.add(foundation(def.size));
    }
    curveObject(model.group);
    model.group.rotation.y = -rot * Math.PI / 2;
    this.scene.add(model.group);
    b.model = model;
    if (type === 'launchpad') {
      const wr = this.get('wreck');
      if (wr) this.remove(wr);
      const r = launchShip(); curveObject(r.group); r.group.position.set(0, 1.0, 0); model.group.add(r.group); b.rocket = r;
      r.setParts(this.ship);
    }
    if (def.ls) {
      const bub = new THREE.Mesh(this.bubbleGeo, this.bubbleMat); bub.frustumCulled = false; bub.renderOrder = 3;
      bub.scale.setScalar(def.ls); this.scene.add(bub); b.bubble = bub;
    }
    if (type === 'solar' && model.parts?.panel) {
      const angles = opts.restore && opts.panel;
      if (Array.isArray(angles) && angles.length === 2 && angles.every(Number.isFinite) &&
          angles[0] >= 0 && angles[0] <= Math.PI/2 && Math.abs(angles[1]) <= Math.PI)
        model.parts.panel.rotation.set(angles[0], angles[1], 0);
      b.contactPose = model.parts.panel.quaternion.clone();
    }
    b.contact = new ContactGrid(w+3,d+3).sample(model.group,model.clip);
    if (opts.restore && opts.build !== undefined) b.build = opts.build;
    if (b.build < 1) {
      b.eff = 0;
      model.group.scale.y = buildHeight(b.build);
      if (type === 'hab') deployHabitat(model.group, b.build);
    }
    world.contacts.add(b);
    this.list.push(b);
    if (!opts.silent && type !== 'wreck') {
      G.stats.built++;
      G.audio.play('build', { volume: 0.8 });
      const px = near(b.cx, G.player.p.x), pz = near(b.cz, G.player.p.z);
      G.fx.ring(px, y + 0.2, pz, 1, Math.max(w, d) * 0.9, 0x5ff3ff, 0.9);
      G.fx.burst(px, y + 1, pz, { n: 40, speed: 5, life: 1.2, size: 0.3, size1: 0.02, color: [0.8, 2.4, 3], gravity: 3, up: true, spread: w / 3 });
    }
    if(G.rally && (type==='atmos' || type==='heater' || type==='comet' || type==='seeder')) flag('tf_ui');
    if (type !== 'wreck') { flag('built_' + type); if (G.quests) G.quests.event('build', type); }
    return b;
  }

  remove(b, refund = false) {
    const world = G.world;
    for (const [k, v] of [...this.barrier]) if (v === b) { this.barrier.delete(k); world.setRaw(k % W, Math.floor(k / (W * W)), Math.floor(k / W) % W, B.AIR); }
    world.relightArea(b.x0, b.z0, b.x0 + b.w, b.z0 + b.d);
    for (let dz = 0; dz < b.d; dz++) for (let dx = 0; dx < b.w; dx++) world.markDirty(b.x0 + dx, b.z0 + dz);
    world.contacts.delete(b);
    if (b.type === 'hab' && b.build < 1) deployHabitat(b.model.group, 1);
    this.scene.remove(b.model.group); if (b.bubble) this.scene.remove(b.bubble);
    this.list.splice(this.list.indexOf(b), 1);
    if (refund) for (const k in b.def.cost) { const n = Math.floor(b.def.cost[k] / 2); if (n > 0) G.inv.add(k, n, { silent: true }); }
  }

  findAt(x, y, z) { return this.barrier.get(G.world.idx(x, y, z)) || null; }

  // The construction flag survives damage and old saves. Before the first
  // Rally repair, hand off emergency air only to a completed, intact habitat.
  wreckSuppliesAir() {
    if (!has('built_hab')) return true;
    return G.rally?.repaired === false && !this.list.some(b => b.type === 'hab' && b.build >= 1 && !b.damaged);
  }
  lifeSupportAt(x, z) {
    for (const b of this.list) {
      const ls = b.def.ls; if (!ls) continue;
      if (b.type === 'wreck' && !this.wreckSuppliesAir()) continue;
      if (b.damaged || b.build < 1 || (b.type === 'oxygen' && b.eff < MIN_POWER)) continue;
      if (wdist(x, z, b.cx, b.cz) < ls) return true;
    }
    return false;
  }
  shieldAt(x, z) {
    for (const b of this.list) if (b.type === 'shield' && !b.damaged && b.eff >= MIN_POWER && wdist(x, z, b.cx, b.cz) < 26) return b;
    return null;
  }
  nearest(x, z, maxD, filter = () => true) {
    let best = null, bd = maxD;
    for (const b of this.list) { if (b.type === 'wreck' || b.damaged || !filter(b)) continue; const d = wdist(x, z, b.cx, b.cz) - Math.max(b.w, b.d) / 2; if (d < bd) { bd = d; best = b; } }
    return best;
  }
  damage(b, n) {
    if (b.type === 'wreck' || b.damaged) return;
    b.hp -= n;
    if (n > 0 && G.events?.raid) b.raidHitAt = G.t;
    if (b.hp <= 0) {
      b.hp = 0; b.damaged = true;
      G.ui.toast(`⚠ ${b.def.name} 파손 · 가까이서 조준 후 F로 수리`, 'warn', b);
      G.audio.play('power_down', { distance: wdist(b.cx, b.cz, G.player.p.x, G.player.p.z) });
    }
  }
  damageRadius(x, z, r, dmg) {
    for (const b of this.list) { const d = wdist(x, z, b.cx, b.cz) - Math.max(b.w, b.d) / 2; if (d < r) this.damage(b, dmg * (1 - Math.max(0, d) / r)); }
  }
  repair(b) {
    if (b.hp >= b.maxHp) return false;
    if (!G.inv.take(REPAIR_COST)) {
      G.ui.toast(`철판 ${REPAIR_COST.iron - G.inv.available('iron')}장 부족`, 'warn');
      return false;
    }
    b.hp = b.maxHp; b.damaged = false;
    G.audio.play('build');
    G.ui.toast(`${b.def.name} 수리 완료`, '', b);
    return true;
  }

  // ghost placement
  startGhost(type) {
    this.cancelGhost();
    const model = createBuildingModel(type);
    const okMat = new THREE.MeshBasicMaterial({ color: 0x5ff3ff, transparent: true, opacity: 0.35, depthWrite: false });
    const badMat = new THREE.MeshBasicMaterial({ color: 0xf47051, transparent: true, opacity: 0.22, depthWrite: false });
    curveMaterial(badMat);
    model.group.traverse((o) => { if (o.isMesh) { o.material = okMat; o.castShadow = false; } });
    curveObject(model.group);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1), new THREE.MeshBasicMaterial({ color: 0x5ff3ff, transparent: true, opacity: 0.5, depthWrite: false }));
    curveObject(frame);
    model.group.visible = frame.visible = false;
    this.scene.add(model.group, frame);
    this.ghost = { type, rot: 0, model, frame, okMat, badMat, x0: 0, z0: 0, y: 0, res: { ok: false } };
    G.ui.ghostHint(type);
  }
  cancelGhost() {
    if (!this.ghost) return;
    const { model, frame, marker, okMat, badMat } = this.ghost;
    this.scene.remove(model.group, frame);
    // The building meshes share cached geometry with completed structures.
    // Only these preview resources belong to this placement.
    frame.geometry.dispose(); frame.material.dispose();
    okMat.dispose(); badMat.dispose();
    if (marker) {
      this.scene.remove(marker);
      marker.geometry.dispose(); marker.material.dispose();
    }
    this.ghost = null;
    G.ui.ghostHint(null);
  }
  updateGhost(dt, player) {
    const g = this.ghost; const inp = G.input;
    const rotate = inp.hit('KeyR');
    if (rotate) { g.rot = (g.rot + 1) % 4; G.audio.play('ui_click'); }
    if (inp.mouse.rightDown) { this.cancelGhost(); return; }
    // Commit the footprint the player saw on mouse-down. A falling suit or
    // camera easing toward the shoulder may change the ray by the next tick.
    const submit = inp.mouse.leftDown && g.hit !== undefined && !rotate;
    if (!submit) {
      // A reservation can include open space around the pilot or over a deck.
      // Use the same structure surfaces as the drill for line of sight.
      const o = G.camera.position, f = player.forward();
      const hit = G.world.raycast(o.x, o.y, o.z, f.x, f.y, f.z, 34, id => id !== B.BARRIER && G.world.isSolidId(id));
      const blocker = traceStructure(G.world, o, f, hit?.dist ?? 34);
      g.hit = blocker ? null : hit;
      g.model.group.visible = g.frame.visible = !!g.hit;
      if (!g.hit) {
        g.res = { ok: false, reason: blocker
          ? `${blocker.def?.name ?? '로버'}에 가려졌습니다. 옆으로 이동해 지면을 조준하세요`
          : '지면을 조준하세요' };
      }
    }
    if (g.hit) {
      const [w, d] = this.dims(g.type, g.rot);
      g.x0 = g.hit.x - Math.floor(w / 2); g.z0 = g.hit.z - Math.floor(d / 2);
      // Recheck the whole reserved footprint, cost and occupants on click.
      g.res = this.check(g.type, wrapi(g.x0), wrapi(g.z0), g.rot);
      const y = g.res.y ?? g.hit.y + 1;
      const cx = g.x0 + w / 2, cz = g.z0 + d / 2;
      g.model.group.position.set(cx, y, cz); g.model.group.rotation.y = -g.rot * Math.PI / 2;
      g.frame.position.set(cx, y - 0.02, cz); g.frame.scale.set(w, 1, d);
      if (g.valid !== g.res.ok) {
        g.valid = g.res.ok;
        const mat = g.valid ? g.okMat : g.badMat;
        g.model.group.traverse((o) => { if (o.isMesh) o.material = mat; });
        g.frame.material.color.copy(mat.color);
      }
      g.model.update && g.model.update(dt, { t: G.t, power: 1, active: true, sunDir: G.sky.sunDir });
    }
    const block = g.res.blocker;
    if (block && !G.filmMode && !G.photoCam) {
      if (!g.marker) { g.marker = blockerCorners(); this.scene.add(g.marker); }
      g.marker.position.set(near(block.x+.5, g.hit.x), block.y+.5, near(block.z+.5, g.hit.z));
      g.marker.visible = true;
    } else if (g.marker) g.marker.visible = false;
    G.ui.ghostStatus(g.res);
    if (inp.mouse.leftDown) {
      if (!g.res.ok) {
        G.audio.play('ui_error');
        if (g.res.missing) G.ui.toast('자원 부족: ' + G.inv.missing(this.def(g.type).cost).map(([k, n]) => `${ITEMS[k].name} ${n}`).join(', '), 'warn');
        else G.ui.toast(g.res.reason || '건설 불가', 'warn');
        return;
      }
      const type = g.type;
      const cost = this.def(type).cost;
      if (!G.inv.take(cost)) return;
      this.place(type, wrapi(g.x0), wrapi(g.z0), g.rot, { y: g.res.y });
      if (!inp.down('ShiftLeft') || !G.inv.has(cost) || repairReserveWarning(cost)) this.cancelGhost();
    }
  }

  // Reserve the shared input for exactly one active preview. Nothing is
  // withdrawn until placement, so a cancelled preview cannot lose stock.
  feedBlock(use) {
    if (!use) return '';
    if (!G.inv.has(use)) return '원료(물) 부족';
    const water = this.ghost && this.def(this.ghost.type)?.cost?.water;
    return water && G.inv.available('water') < water + use.water ? '건설용 물 확보 중' : '';
  }

  // simulation
  update(dt) {
    const sky = G.sky; const P = this.power;
    // F can open during Player.update, after the frame chose a live dt.
    // In cutscenes the ground clock is frozen. Models and exhaust still
    // animate, but stored power and materials belong to the ground clock.
    const frozen = G.mode === 'cinematic' || G.mode === 'ending' ||
      (G.mode === 'play' && (G.menu || G.paused));
    const workDt = frozen ? 0 : dt;
    const solarF = clamp(sky.sunDir.y * 1.8 + 0.1, 0, 1) * (1 - G.env.storm * 0.75);
    let prod = 0, cons = 0, cap = 0;
    const pop = G.entities ? G.entities.colonists.length : 0;
    const inbound = G.entities?.pods?.find(p => p.state === 'fall' || p.state === 'land' || p.state === 'wait');
    const guide = inbound || (G.entities?.podQueue > 0 && pop < Math.min(16, this.housing()));
    let oxygen, greenhouse, beacon, pad, wreckBubble;
    for (const b of this.list) {
      if (b.damaged || b.build < 1) continue;
      const p = b.def.power || 0;
      if (b.def.solar) prod += p * solarF; else if (p > 0) prod += p; else cons -= p;
      if (b.def.store) cap += b.def.store;
      // Reserve one working unit of each type. Extra greenhouses must
      // not pull the entire emergency circuit below its starting load.
      if (b.type === 'oxygen') oxygen ??= b;
      if (b.type === 'greenhouse') greenhouse ??= b;
      if (b.type === 'comet' && !b.used) beacon ??= b;
      if (guide && b.type === 'pad' && !b.hidden && (!pad || b === inbound?.pad)) pad = b;
    }
    P.prod = prod; P.cons = cons; P.cap = cap;
    P.stored = Number.isFinite(P.stored) ? clamp(P.stored, 0, cap) : 0;
    // A load or repair can change the grid while the clock is stopped.
    if (workDt <= 0) P.ratio = prod >= cons || P.stored > 0 ? 1 : prod / cons;
    else if (prod >= cons) { P.ratio = 1; P.stored = Math.min(cap, P.stored + (prod - cons) * workDt * 0.6); }
    else {
      const deficit = (cons - prod) * workDt * 0.6;
      const draw = Math.min(P.stored, deficit);
      P.stored -= draw;
      P.ratio = draw === deficit ? 1 : (prod + draw / (workDt * .6)) / cons;
    }
    // A battery bank can also shed load when there is too little current
    // to run any machine. Give essential equipment just its startup load.
    // Keep the grid meter on total demand and never generate extra power.
    const essentials = -((oxygen?.def.power || 0) + (greenhouse?.def.power || 0) + (beacon?.def.power || 0));
    P.startup = essentials * MIN_POWER;
    const priority = cap ? essentials : 0;
    // Route spare current to one approach beacon while passengers are
    // expected. Even a lone habitat can guide the night convoy in chapter 4.
    const approach = -(pad?.def.power || 0);
    let essential = P.ratio, landing = P.ratio, other = P.ratio;
    if ((priority || approach) && P.ratio < MIN_POWER) {
      const available = cons * P.ratio;
      if (priority) essential = Math.min(MIN_POWER, available / priority);
      const spare = Math.max(0, available - essential * priority);
      if (approach) landing = Math.min(MIN_POWER, spare / approach);
      const rest = cons - priority - approach;
      other = rest > 0 ? Math.max(0, spare - landing * approach) / rest : 0;
    }
    this.population = pop;
    const tf = { pressure: 0, temp: 0, bio: 0 };
    const px = G.player.p.x, pz = G.player.p.z;
    this.bubbleMat.uniforms.uTime.value = G.t;
    this.bubbleMat.uniforms.uPilot.value.set(px, pz);
    this.bubbleMat.uniforms.uAlpha.value = has('breathable') ? 0 : 0.55 + 0.45 * G.sky.night;
    for (const b of this.list) {
      const first = cap && (b === oxygen || b === greenhouse || b === beacon);
      const powered = (b.def.power || 0) >= 0 ? 1 : first ? essential : b === pad ? landing : other;
      b.eff = b.damaged || b.build < 1 ? 0 : powered;
      const active = b.eff >= MIN_POWER;
      if (b.type === 'pad') b.status = b.build < 1 ? '건설 중' : !active ? '전력 부족' :
        b === pad && P.ratio < MIN_POWER ? '비상 전력으로 착륙 유도 중' : '착륙 가능';
      // construction animation
      if (workDt > 0 && b.build < 1) {
        b.build = Math.min(1, b.build + dt / 1.6);
        const e = b.build;
        b.model.group.scale.set(1, buildHeight(e), 1);
        if (b.type === 'hab') deployHabitat(b.model.group, e);
        if (Math.random() < 0.5) {
          const a = Math.random() * Math.PI * 2;
          G.fx.sparks(near(b.cx, px) + Math.cos(a) * b.w / 2, b.y + Math.random() * b.def.h * e, near(b.cz, pz) + Math.sin(a) * b.d / 2, [1, 2.6, 3], 3, 3);
        }
      }
      // render position near the player
      const rx = near(b.cx, px), rz = near(b.cz, pz);
      b.model.group.position.set(rx, b.y, rz);
      const dist = Math.hypot(rx - px, rz - pz);
      b.model.group.visible = dist < 130 && !b.hidden;
      if (b.bubble) {
        b.bubble.position.set(rx, b.y - 1, rz);
        b.bubble.visible = !b.hidden && !has('breathable') && b.build >= 1 && !b.damaged && (b.type !== 'oxygen' || active);
        if (b.type === 'wreck') wreckBubble = b.bubble;
      }
      // A repaired Rally ship carries one starter tray for the first seeder.
      // Only one intact greenhouse receives it. Insulation sustains the
      // first two crops at half speed without supplying power to the grid.
      const nursery = b === greenhouse && b.eff < .5 && G.rally?.repaired &&
        !G.rally.flying && !has('built_seeder') &&
        (G.inv.collected?.food || 0) < BUILDINGS.seeder.cost.food;
      if (b.type === 'greenhouse') b.nursery = !!nursery;
      if (b.def.prod) {
        const rate = productionRate(b, pop);
        b.status = b.damaged ? '파손됨' : b.build < 1 ? '건설 중' : nursery ? '보온 재배 중' :
          !active ? '전력 부족' : !rate ? `이주민 ${b.def.needPop}명 필요` : '가동 중';
        let hasRoom = false;
        if (rate) for (const k in b.def.prod) {
          const [n, every] = b.def.prod[k];
          // Inventory.add rejects a full output counter. Keep that clock and
          // its inputs intact, while other factory lines can keep running.
          if (G.inv.room(k) < n) continue;
          hasRoom = true;
          if (workDt <= 0) {
            if (b.def.use && b.timers[k] >= every) b.status = this.feedBlock(b.def.use) || b.status;
            continue;
          }
          const elapsed = (b.timers[k] || 0) + workDt * rate;
          if (elapsed < every) { b.timers[k] = elapsed; continue; }
          if (b.def.use) {
            const blocked = this.feedBlock(b.def.use);
            if (blocked || !G.inv.take(b.def.use)) {
              b.status = blocked || '원료(물) 부족';
              b.timers[k] = every;
              continue;
            }
          }
          b.timers[k] = elapsed - every;
          G.inv.add(k, n, { silent: true });
          if (dist < 30) G.ui.floatText(rx, b.y + b.def.h + 0.8, rz, `+${n} ${ITEMS[k].name}`, '#9ff8ff');
        }
        if (rate && !hasRoom) b.status = '저장 한도 도달';
      }
      if (b.def.tf && !b.damaged && b.build >= 1) for (const k in b.def.tf) tf[k] += b.def.tf[k] * (0.5 + 0.5 * (active ? b.eff : 0));
      // turret AI
      let ctxFire = 0;
      if (b.type === 'turret') {
        b.cool -= workDt; b.fire = Math.max(0, b.fire - workDt * 6);
        // Scan at 8 Hz and when the gun is ready. Follow the chosen
        // target between scans without tracing every wall on every frame.
        b.scanIn = (b.scanIn || 0) - workDt;
        if (!active) { b.tracking = null; b.scanIn = 0; }
        else if (workDt > 0 && (b.scanIn <= 0 || b.tracking?.hp <= 0 ||
            (b.tracking && b.cool <= 0 && b.cool > -workDt))) {
          b.tracking = G.entities.nearestAlien(b.cx, b.cz, 24, b);
          b.scanIn = .125;
        }
        const tgt = workDt > 0 && b.tracking;
        if (tgt) {
          const tx = near(tgt.p.x, rx), tz = near(tgt.p.z, rz);
          const dx = tx - rx, dz = tz - rz, dy = (tgt.p.y + tgt.h * 0.5) - (b.y + 1.6);
          const worldYaw = Math.atan2(dx, dz);
          const localYaw = worldYaw + b.rot * Math.PI / 2;
          let dyaw = localYaw - b.aimYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
          b.aimYaw += dyaw * Math.min(1, workDt * 8);
          b.aimPitch += (Math.atan2(dy, Math.hypot(dx, dz)) - b.aimPitch) * Math.min(1, workDt * 8);
          if (b.cool <= 0 && Math.abs(dyaw) < 0.25) {
            b.cool = 0.32; b.fire = 1;
            const m = new THREE.Vector3();
            if (b.model.parts.muzzle) b.model.parts.muzzle.getWorldPosition(m); else m.set(rx, b.y + 1.8, rz);
            const dir = new THREE.Vector3(tx + tgt.v.x * 0.15 - m.x, tgt.p.y + tgt.h * 0.5 - m.y, tz + tgt.v.z * 0.15 - m.z).normalize();
            G.entities.spawnBolt(m.x, m.y, m.z, dir, { dmg: 9, from: 'turret', ownerId: b.id, color: [3, 1.2, 0.5], speed: 75 });
            G.audio.play('laser_turret', { volume: 0.5, distance: dist });
          }
        } else b.aimYaw += workDt * 0.3 * (active ? 1 : 0);
        ctxFire = b.fire;
      }
      if (b.type === 'battery') b.charge = active && P.cap ? P.stored / P.cap : 0;
      // damaged smoke
      if (b.damaged && dist < 60 && Math.random() < dt * 8) G.fx.puff(rx + rand(-1, 1), b.y + b.def.h * 0.7, rz + rand(-1, 1), [0.15, 0.13, 0.13], 1, 1.2);
      if (b.model.group.visible && b.model.update) b.model.update(dt, { t: G.t, dt, power: b.eff, active, damaged: b.damaged, sunDir: sky.sunDir, night: sky.night, charge: b.charge, aimYaw: b.aimYaw, aimPitch: b.aimPitch, fire: ctxFire,
        foodProgress: b.type === 'greenhouse' ? (b.timers.food ?? 0) / b.def.prod.food[1] : undefined });
      if (b.type === 'seeder' && active && !b.hidden && dist < 22 && dt > 0) releaseSpores(b, dt, G);
      if (b.rocket) { b.rocket.setParts(this.ship); b.rocket.update(dt, { t: G.t, dt, fire: b.rocketFire || 0 }); }
      if (b.contactPose && b.model.group.visible) this.trackPanel(b, dist);
      // wreck fires
      if (b.type === 'wreck' && !b.hidden && !has('field_repair') && dist < 80 && b.model.parts.fireAnchors) {
        for (const a of b.model.parts.fireAnchors) {
          if (Math.random() > dt * 14) continue;
          const v = new THREE.Vector3(); a.getWorldPosition(v);
          G.particles.emit({ x: v.x + rand(-0.3, 0.3), y: v.y, z: v.z + rand(-0.3, 0.3), vx: rand(-0.3, 0.3), vy: rand(1.5, 3), vz: rand(-0.3, 0.3), life: 0.8, size: 0.9, size1: 0.2, color: [3, 1.3, 0.35], color1: [1.2, 0.2, 0.05], drag: 1 });
          if (Math.random() < 0.5) G.particles.emit({ x: v.x, y: v.y + 0.8, z: v.z, vx: rand(-0.4, 0.4) + 0.4, vy: rand(1.2, 2.2), vz: rand(-0.4, 0.4), life: 4, size: 1.2, size1: 4, color: [0.12, 0.1, 0.1], color1: [0.3, 0.26, 0.24], drag: 0.6, additive: false, alpha: 0.5 });
        }
      }
    }
    // F may open before another tick after the last insulated harvest.
    if (greenhouse?.nursery && G.inv.collected?.food >= BUILDINGS.seeder.cost.food) {
      greenhouse.nursery = false;
      greenhouse.status = greenhouse.eff >= MIN_POWER ? '가동 중' : '전력 부족';
    }
    // A habitat later in the list may have finished construction this tick.
    if (wreckBubble?.visible) wreckBubble.visible = this.wreckSuppliesAir();
    if (G.terraform) G.terraform.rates = tf;
    this.farm?.update(workDt,this);
  }

  trackPanel(b, distance) {
    const rover = G.expedition?.body;
    if (distance >= 18 && !nearPanel(b, rover?.p)) return;
    const q = b.model.parts.panel.quaternion;
    if (Math.abs(q.dot(b.contactPose)) >= .99998) return;
    // Try the new pose in a spare grid shared by the arrays. If the panel
    // would trap a body, keep both the mesh and contacts at the last safe pose.
    const previous = b.contact;
    this.panelTrial ??= new ContactGrid(b.w+3,b.d+3);
    b.contact = this.panelTrial.sample(b.model.group);
    if (panelOverlap(b, rover) || (!G.expedition?.riding && panelOverlap(b, G.player.body))) {
      q.copy(b.contactPose);
      b.contact = previous;
    } else {
      b.contactPose.copy(q);
      this.panelTrial = previous;
    }
  }

  // Older slots lack tracking angles. Try edge-on orientations before
  // movement starts if a default wing would overlap the pilot or rover.
  restoreSolarClearance(saved) {
    const rover = saved?.pos && { p:new THREE.Vector3(...saved.pos), hw:1.28, h:2.04 };
    const pilot = !saved?.riding && G.player.body;
    for (const b of this.list) {
      if (!b.contactPose) continue;
      const panel = b.model.parts.panel, steps = 72; // 2.5° gaps around a shared mast
      for (let i = 0; i < steps && (panelOverlap(b, pilot) || panelOverlap(b, rover)); i++) {
        panel.rotation.set(Math.PI/2, i*Math.PI/steps, 0);
        b.contact.sample(b.model.group);
        b.contactPose.copy(panel.quaternion);
      }
    }
  }

  interact(b) {
    if (b.type === 'wreck') { G.ui.openBuilding(b); return; }
    G.ui.openBuilding(b);
  }

  serialize() {
    const list = this.list.filter(b => b.type !== 'wreck').map(b => ({
      type: b.type, x0: b.x0, z0: b.z0, y: b.y, rot: b.rot, hp: b.hp,
      damaged: b.damaged && !b.fateOff, used: b.used,
      ...(b.build === 1 ? {} : { build: b.build }),
      ...(b.contactPose && (nearPanel(b, G.player?.p) || nearPanel(b, G.expedition?.p))
        ? { panel: panelAngles(b) } : {}),
      ...(b.def.prod ? { timers: b.timers } : {}),
    }));
    return { list, ship: this.ship, stored: this.power.stored };
  }
}
export { WRECK, W };
