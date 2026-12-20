// Cosmetic service runs only. The simulation's shared power budget, contacts,
// terrain and save data are independent of which runs are visible.
import { Mesh } from 'three';
import { CS, NC, near, wdelta, wdist2, wrapi } from '../core/constants.js';
import { G } from '../core/state.js';
import { B } from '../data/blocks.js';
import { roadAt } from '../world/trails.js';
import { curveMaterial } from './curve.js';
import { servicePanels } from './foundation.js';
import { pbr } from './pbr.js';
import { surfaceY } from './scatter.js';
import { trailDistance } from './talus.js';

const earth = new Set([B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT, B.GRASS]);
const access = { hab: 2.34, house: 1.36, greenhouse: 1.3, factory: 3, refinery: 1.95 };
const ready = b => !b.hidden && b.build >= 1;
const terminal = b => ready(b) && b.type !== 'pad' && b.type !== 'launchpad' &&
  (b.def.power || b.def.store);
const source = b => b.def.power > 0 || b.def.store;
const close = (r, p) => wdist2(p.x, p.z, r.cx, r.cz) <= 32**2;

function entrance(b, dx, dz, x, z) {
  // The pressure hatches and loading doors face local +Z.
  const front = [dz, -dx, -dz, dx][b.rot];
  return front > 0 && Math.abs(dx ? wdelta(z, b.cz) : wdelta(x, b.cx)) < access[b.type];
}

// Use only opposing sides with a full cell of overlap. Stay a half metre
// from corners and use one fixed lane so mining cannot slide a cable sideways.
function route(a, b) {
  const u = wdelta(b.cx, a.cx), v = wdelta(b.cz, a.cz);
  const gx = Math.abs(u) - (a.w + b.w) / 2, gz = Math.abs(v) - (a.d + b.d) / 2;
  const length = Math.max(gx, gz);
  if (length < 1 || length > 4 || Math.min(gx, gz) > -1) return;
  const dx = gx > 0 ? Math.sign(u) : 0, dz = gz > 0 ? Math.sign(v) : 0;
  const lo = dx ? Math.max(a.cz-a.d/2, a.cz+v-b.d/2) : Math.max(a.cx-a.w/2, a.cx+u-b.w/2);
  const hi = dx ? Math.min(a.cz+a.d/2, a.cz+v+b.d/2) : Math.min(a.cx+a.w/2, a.cx+u+b.w/2);
  let best = Infinity, run;
  for (let s = lo + .5; s < hi; ++s) {
    const x = dx ? a.cx + dx*a.w/2 : s, z = dz ? a.cz + dz*a.d/2 : s;
    if (entrance(a, dx, dz, x, z) || entrance(b, -dx, -dz, x, z)) continue;
    // Break centre ties towards the body of the wider neighbour.
    const cost = Math.abs(2*s-lo-hi) + .01*Math.abs(2*s-(dx ? 2*a.cz+v : 2*a.cx+u));
    if (cost >= best) continue;
    best = cost;
    run = { a, b, x, y: a.y, z, dx, dz, length, cx: x+dx*length/2, cz: z+dz*length/2 };
  }
  return run;
}

// The road mask and survey trail are fixed for the lifetime of the world.
// Resolve each lane once, keeping only the cells that can change under it.
function laneCells({ x, z, dx, dz, length }) {
  const cells = [];
  for (let s = .5; s < length; s++) {
    const i = Math.floor(x + s*dx), j = Math.floor(z + s*dz);
    if (roadAt(i,j) > .1 || trailDistance(wrapi(i)+.5, wrapi(j)+.5) < 3) return;
    cells.push(i, j);
  }
  return cells;
}

function laneChunks(r) {
  const origins = [];
  for (let j = Math.floor((r.cz-4)/CS); j <= Math.floor((r.cz+4)/CS); ++j) {
    for (let i = Math.floor((r.cx-4)/CS); i <= Math.floor((r.cx+4)/CS); ++i) {
      const x = i*CS, z = j*CS;
      origins.push({ x, z, key: wrapi(z)/CS * NC + wrapi(x)/CS });
    }
  }
  return origins;
}

function plan(list) {
  const nodes = list.filter(terminal), runs = [];
  for (let i = 0; i < nodes.length; ++i) for (let j = i + 1; j < nodes.length; ++j) {
    const a = nodes[i], b = nodes[j];
    const water = (a.type === 'extractor' && b.type === 'refinery') ||
      (b.type === 'extractor' && a.type === 'refinery');
    if (a.y !== b.y || (!water && !source(a) && !source(b))) continue;
    const r = route(a, b);
    if (!r) continue;
    r.water = water;
    // Other foundations, even unoccupied apron cells, are off limits.
    if (list.some(c => c !== a && c !== b &&
      Math.abs(wdelta(r.cx, c.cx)) < (c.w + Math.abs(r.dx)*r.length)/2 + (c.type === 'wreck' ? 2 : .24) &&
      Math.abs(wdelta(r.cz, c.cz)) < (c.d + Math.abs(r.dz)*r.length)/2 + (c.type === 'wreck' ? 2 : .24))) continue;
    r.cells = laneCells(r);
    if (r.cells) runs.push(r);
  }
  return runs.sort((a, b) => a.length - b.length);
}

function clear(world, { cells, y }) {
  for (let k = 0; k < cells.length; k += 2) {
    const i = cells[k], j = cells[k+1];
    if (!earth.has(world.get(i, y-1, j)) || world.get(i, y, j) !== B.AIR ||
        world.get(i, y+1, j) !== B.AIR) return false;
  }
  return true;
}

function touches(r, x, z, radius) {
  const u = wdelta(x, r.cx), v = wdelta(z, r.cz);
  const end = Math.max(0, Math.abs(u*r.dx + v*r.dz) - r.length/2);
  return end*end + (u*r.dz - v*r.dx)**2 < radius*radius;
}

function seated(r, scatter, chunks, tiles, sources) {
  // These entries include dormant seeds. Do not sprout through the cable
  // when the greenhouse brings the biosphere back.
  for (const tile of scatter.tiles.values()) {
    if (!touches(r, tile.x+4, tile.z+4, 7)) continue;
    tiles.set(tile, tile.entries);
    for (const e of tile.entries) {
      if (touches(r, e.x, e.z, .19 + e.size*(e.kind < 4 ? .8 : .26))) return false;
    }
  }
  // Loose shavings and larger broken panels are not voxel obstacles.
  for (const mesh of G.skid?.batches ?? []) {
    if (!mesh.visible) continue;
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count*16; i += 16) {
      const radius = .22 + Math.hypot(m[i], m[i+1], m[i+2]);
      if (touches(r, mesh.position.x+m[i+12], mesh.position.z+m[i+14], radius)) return false;
    }
  }
  // Crossing a scatter tile rechecks obstacles, but does not change the
  // sampled floor. Track each lane's mesh replacements and in-place edits.
  const origins = r.origins ??= laneChunks(r);
  let changed = r.fits === undefined;
  for (const origin of origins) {
    const c = chunks[origin.key], g = c.meshes.terrain?.geometry;
    const id = g?.id, version = g?.attributes.position.version;
    if (origin.id !== id || origin.version !== version) {
      origin.id = id;
      origin.version = version;
      changed = true;
    }
    sources.set(c, origin);
  }
  if (changed) r.fits = floorFits(r, scatter, chunks);
  return r.fits;
}

const offsets = [-.15, -.075, 0, .075, .15];
function floorFits(r, scatter, chunks) {
  const nearby = [];
  for (const { key, x, z } of r.origins) {
    const g = chunks[key].meshes.terrain?.geometry;
    if (g) nearby.push(scatter.surfaceChunk(g, x, z));
  }
  // Sample the final, deformed terrain including merged boulders. A rigid
  // raceway has a 45 mm buried skirt and a 15 mm top edge at its lowest point.
  for (let step = 0; step <= r.length*10; step++) for (const w of offsets) {
    const s = step/10;
    const x = r.x + s*r.dx + w*r.dz, z = r.z + s*r.dz - w*r.dx;
    const h = surfaceY(nearby, x, z, r.y) - r.y;
    if (!(h >= -.021 && h <= .012)) return false;
  }
  return true;
}

// One draw for the whole nearby yard. Give the twin sheaths a faceted section
// seated in a dark channel, with bolted saddle clamps and gasketed end boots.
function geometry(runs) {
  const { face, frame, finish } = servicePanels();
  const seal = 0x29252a, rail = 0x786f61, zinc = 0xb5afa1;
  for (const r of runs) {
    const x = wdelta(r.x, runs[0].x), z = wdelta(r.z, runs[0].z);
    const point = (w, h, s) => [x + s*r.dx + w*r.dz, r.y + h, z + s*r.dz - w*r.dx];
    function strip(a,b,u,v,m,n,paint,edge) {
      face([point(u,m,a),point(u,m,b),point(v,n,b),point(v,n,a)],paint,edge);
    }
    const sheath = r.water ? 0x49898c : 0xbb4f20;
    const crown = r.water ? 0x79aeae : 0xe18c4e;
    // Fade from rust-coloured dust at the buried edge to polished rails
    // and the scuffed crowns of the two jackets.
    const profile = [
      [-.148,-.045], [-.114,.015,0x724e3e,seal], [-.091,.024,rail,zinc], [-.079,.015,rail,seal],
      [-.069,.015,seal], [-.055,.035,seal,sheath], [-.026,.04,sheath,crown],
      [-.009,.015,sheath,seal], [.011,.015,seal], [.027,.032,seal,0x514947], [.051,.032,0x676059],
      [.064,.015,0x514947,seal], [.079,.015,seal], [.091,.024,seal,rail],
      [.114,.015,zinc,rail], [.148,-.045,seal,0x724e3e],
    ];
    for (let i = 1; i < profile.length; i++) {
      const [u,m] = profile[i-1], [v,n,c,edge] = profile[i];
      // A one-metre span loses at most 1.05 mm to the planetary bend.
      for (let s = 0; s < r.length; s++) {
        strip(Math.max(.1,s),Math.min(s+1,r.length-.1),u,v,m,n,c,edge);
      }
    }
    function clamp(s, end) {
      const d = end ? .115 : .044, h = end ? .056 : .047;
      const a = s-d, b = s+d;
      strip(a,b,-.16,-.14,-.045,h-.017,0x714c39,seal);
      strip(a,b,-.14,-.11,h-.017,h,rail,zinc);
      strip(a,b,.11,.14,h,h-.017,zinc,rail);
      strip(a,b,.14,.16,h-.017,-.045,seal,0x714c39);

      // Stamp the sockets and brass insert into the cover so all lips
      // meet the saddle, even when viewed level with the ground.
      const patch = (w,width,length,y) => [point(w-width,y,s-length),point(w-width,y,s+length),
        point(w+width,y,s+length),point(w+width,y,s-length)];
      for (const side of [-1,1]) {
        const t = s + side*d;
        const edge = (w,y) => point(w*side,y,t);
        const left = edge(-.14,h-.017), right = edge(.14,h-.017);
        face([edge(-.16,-.045),edge(.16,-.045),right,left],seal,0x423a35);
        face([left,right,edge(.056,h),edge(-.056,h)],rail);
        face([left,edge(-.056,h),edge(-.11,h)],rail);
        face([right,edge(.11,h),edge(.056,h)],rail);

        const w = .083*side, socket = patch(w,.019,.019,h-.005);
        frame(patch(w,.027,d,h),socket,[0x81786e,0xa39684,0x8c8174,0xb0a28e]);
        if (end) {
          const nut = patch(w,.011,.011,h+.004);
          frame(socket,nut,[seal,0x514c46,seal,0x53463d]);
          face(nut,zinc);
        } else face(socket,seal);
      }
      const cover = patch(0,.056,d,h);
      if (end) {
        const insert = patch(0,.035,.072,h-.004);
        frame(cover,insert,[zinc,0x9a8e7f,0xb1aa9c,0x968775]);
        face(insert,0x9b5c2a,0xe2a657);
      } else face(cover,rail);
    }
    clamp(.05,true);
    clamp(r.length-.05,true);
    const count = Math.ceil(r.length/1.5);
    for (let i = 1; i < count; ++i) clamp(i*r.length/count,false);
  }
  return finish();
}

export class UtilityLinks {
  constructor(scene) {
    this.scene = scene;
    this.layout = [];
    this.runs = [];
    this.local = [];
    this.live = [];
    this.tiles = new Map();
    this.sources = new Map();
  }

  update() {
    const { world, buildings, chunks, scatter, player } = G;
    if (!world || !player || !scatter || chunks?.world !== world) return;
    // During descent and checkpoint jumps, Scatter publishes a tile set
    // over several frames. Do not route cables through untested obstacles.
    if (this.mesh) this.mesh.visible = !scatter.packPending;
    if (scatter.packPending) return;
    const p = player.p, list = buildings.list;
    let changed = this.world !== world || this.layout.length !== list.length ||
      this.layout.some(({b,on}, i) => b !== list[i] || on !== ready(b));
    if (changed) {
      this.world = world;
      this.layout = list.map(b => ({ b, on: ready(b) }));
      this.runs = plan(list);
    }
    if (!changed && !this.runs.length) return;
    changed ||= this.grid !== scatter.tiles || this.skid !== G.skid?.mesh?.instanceMatrix.version;
    // A teleport by an entire lap preserves every wrapped tile and distance.
    // Always move the batch to the same image as the nearby building models.
    if (this.mesh) this.place(p);
    changed ||= this.runs.some(r => r.near !== close(r,p));
    if (!changed) for (const [t, entries] of this.tiles) if (entries !== t.entries) { changed = true; break; }
    if (!changed) for (const [c, { id, version }] of this.sources) {
      const g = c.meshes.terrain?.geometry;
      if (id !== g?.id || version !== g?.attributes.position.version) { changed = true; break; }
    }
    // setRaw does not notify listeners. Watch blocked lanes too, so a restored
    // floor can bring back a run even when it was the yard's last one.
    if (!changed && this.local.every(r => r.clear === clear(world, r))) return;
    this.skid = G.skid?.mesh?.instanceMatrix.version;
    this.grid = this.runs.length ? scatter.tiles : null;
    this.tiles.clear();
    this.sources.clear();
    this.local.length = 0;
    for (const r of this.runs) {
      r.near = close(r,p);
      if (r.near) this.local.push(r);
    }
    const live = [], uses = new Map();
    for (const r of this.local) {
      r.clear = clear(world,r);
      if (!r.clear || uses.get(r.a) === 2 || uses.get(r.b) === 2 ||
          live.some(t => touches(t, r.cx, r.cz, r.length/2 + .31)) ||
          !seated(r, scatter, chunks.chunks, this.tiles, this.sources)) continue;
      live.push(r);
      for (const b of [r.a,r.b]) uses.set(b,(uses.get(b) || 0)+1);
    }
    if (this.mesh && (live.length !== this.live.length || live.some((r,i) => r !== this.live[i]))) {
      this.mesh.removeFromParent();
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.live = live;
    if (!live.length) return;
    if (!this.mesh) {
      const mat = pbr(0xffffff, 'paint', { vertexColors: true, roughness: .81, metalness: .15 });
      this.mesh = new Mesh(geometry(live), curveMaterial(mat));
      this.mesh.name = 'Buried utility runs';
      this.mesh.frustumCulled = false;
      this.mesh.receiveShadow = true;
      this.mesh.userData.noContact = true;
      this.scene.add(this.mesh);
    }
    this.place(p);
  }

  place(p) {
    const first = this.live[0];
    this.mesh.position.set(near(first.x,p.x), 0, near(first.z,p.z));
  }
}
