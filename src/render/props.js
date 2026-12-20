// Chunk props that replace cube rendering for everything that is not natural ground:
// placed blocks (bevelled modules), wreck scrap (metal debris), trees, plants, crystal clusters, boulders.
// Solid props are merged into the chunk's terrain mesh (same triplanar PBR material, layers 13-15);
// glowing / swaying ones go into one "deco" mesh per chunk.
import * as THREE from 'three';
import { moduleShape } from './construction.js';
import { G } from '../core/state.js';
import { ContactGrid } from '../game/contact-grid.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { W, H, CS, wrapi } from '../core/constants.js';
import { B, BLOCKS } from '../data/blocks.js';
import { TERRAIN } from '../world/smooth.js';
import { lightField } from '../world/light-field.js';
import { surfaceBins, surfaceY } from './scatter.js';
import { fieldPlant } from './wildflowers.js';
import { sproutsFor, ShootBatch } from './germination.js';
import { treeAt, isLeaf } from '../world/trees.js';
import { starwood, timber } from './starwood.js';
import { rockGeometry } from './sky.js';
import { curveMaterial } from './curve.js';
import { salvageParts } from './scrap-metal.js';
import { terrainU } from './terrainmat.js';
import { prismShader } from './prism.js';
import { crystalGrowth } from './crystals.js';
import { OUTCROP, collectOutcrop } from './outcrops.js';

export const PROPS = new Uint8Array(256);
for (const id of [B.BRICK, B.PANEL, B.LAMP, B.CRYSTAL_LAMP, B.SCRAP, B.LOG, B.LEAVES, B.LEAVES2, B.TALLGRASS, B.ROSE, B.FLOWER, B.MUSHROOM]) PROPS[id] = 1;

// Skip ordinary terrain and air in one lookup. Each tree already emits
// its entire crown at the base of the trunk.
const DECORATED = PROPS.map((prop, id) => !isLeaf(id) && (prop || OUTCROP[id] || id === B.CRYSTAL));
const L_METAL = 14, L_ROCK = 15;
// Most neighbouring cells stay on the same side of the world seam.
const wrap = (v) => v >= 0 && v < W ? v : wrapi(v);
const hash = (x, y, z, s = 0) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// These template geometries are built for this cache alone. Keep their
// attributes directly, with no decoration arrays for solid terrain props.
function flat(geo, sway = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const { position, normal, color, aGlow } = g.attributes;
  const pos = position.array, n = position.count;
  const sw = color ? new Float32Array(n) : null;
  if (sway) {
    let minY = Infinity, maxY = -Infinity;
    for (let j = 1; j < pos.length; j += 3) {
      minY = Math.min(minY, pos[j]);
      maxY = Math.max(maxY, pos[j]);
    }
    const height = Math.max(1e-3, maxY - minY);
    for (let i = 0; i < n; i++) sw[i] = sway * Math.max(0, (pos[3*i+1] - minY) / height);
  }
  return { pos, nor: normal.array, col: color?.array, gl: aGlow?.array, sw, n };
}
// paint a geometry with a colour and glow so differently coloured parts can be merged
function paint(geo, color, glow = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const n = g.attributes.position.count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
  g.deleteAttribute('uv');
  return g;
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  return g;
};

let T = null;
function templates() {
  if (T) return T;
  T = {};
  T.boulder = [0, 1, 2, 3].map((i) => flat(rockGeometry(101 + i * 13, 2)));
  T.pebble = [0, 1].map((i) => flat(rockGeometry(301 + i * 7, 1)));
  T.debris = salvageParts().map(g=>flat(g));
  // Build each flowering form only once, when a seeder first creates it.
  T.plants = [];
  // Round work lights with a flared foot, ceramic shoulder and diffuser.
  T.lamp = flat(mergeGeometries([
    paint(at(new THREE.CylinderGeometry(.34,.47,.20,16),0,-.40,0),'#263947'),
    paint(at(new THREE.CylinderGeometry(.31,.345,.60,16),0,0,0),'#ffcd85',1.9),
    paint(at(new THREE.CylinderGeometry(.405,.335,.10,16),0,.33,0),'#203847'),
    paint(at(new THREE.CylinderGeometry(.26,.405,.10,16),0,.43,0),'#e4dfd0'),
    paint(at(new THREE.CylinderGeometry(.22,.23,.02,16),0,.49,0),'#ffdca8',2)
  ]));
  T.clamp = flat(mergeGeometries([paint(at(new THREE.CylinderGeometry(0.2, 0.26, 0.7, 6), 0, -0.05, 0), '#7a48d8', 1.4), paint(at(new THREE.ConeGeometry(0.2, 0.4, 6), 0, 0.5, 0), '#e2ccff', 3)]));
  T.tree = new Array(6);
  T.stump = timber(true);
  T.log = timber(false);
  return T;
}

// growing output buffers
class Out {
  constructor(deco) { this.deco = deco; this.n = 0; this.cap = 0; this.grow(4096); }
  grow(cap) {
    const g = (a, k, C = Float32Array) => { const b = new C(cap * k); if (a) b.set(a.subarray(0, this.n * k)); return b; };
    this.pos = g(this.pos, 3); this.nor = g(this.nor, 3); this.lit = g(this.lit, 3);
    if (this.deco) { this.col = g(this.col, 3); this.gl = g(this.gl, 1); this.sw = g(this.sw, 1); }
    else this.mat = g(this.mat, 3, Uint8Array);
    this.cap = cap;
  }
  ensure(k) { if (this.n + k > this.cap) this.grow(Math.max(this.cap * 2, this.n + k)); }
}
const M = new THREE.Matrix4(), NM = new THREE.Matrix3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
function emit(out, t, x, y, z, ry, sx, sy, sz, opt) {
  E.set(opt.rx || 0, ry, opt.rz || 0, 'XZY'); Q.setFromEuler(E); V.set(x, y, z); S.set(sx, sy, sz);
  M.compose(V, Q, S); NM.getNormalMatrix(M);
  const e = M.elements, ne = NM.elements;
  out.ensure(t.n);
  // Rotation and scale affect positions and normals only. Copy the cached
  // material attributes in bulk, including the bark and leaf sway tags.
  if (out.deco) {
    out.col.set(t.col, out.n * 3);
    out.gl.set(t.gl, out.n);
    out.sw.set(t.sw, out.n);
  } else out.mat.fill(opt.layer, out.n * 3, (out.n + t.n) * 3);
  const { sky, blk, occlusion = 1 } = opt, { pos, nor, lit } = out;
  const { pos: points, nor: normals, vein } = t;
  for (let i = 0, j = 0, o = out.n * 3; i < t.n; i++, j += 3, o += 3) {
    const px = points[j], py = points[j + 1], pz = points[j + 2];
    pos[o] = e[0] * px + e[4] * py + e[8] * pz + e[12];
    pos[o + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
    pos[o + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
    const nx = normals[j], ny = normals[j + 1], nz = normals[j + 2];
    const a = ne[0] * nx + ne[3] * ny + ne[6] * nz;
    const b = ne[1] * nx + ne[4] * ny + ne[7] * nz;
    const c = ne[2] * nx + ne[5] * ny + ne[8] * nz;
    const inv = 1 / (Math.sqrt(a*a + b*b + c*c) || 1);
    nor[o] = a * inv; nor[o + 1] = b * inv; nor[o + 2] = c * inv;
    lit[o] = sky; lit[o + 1] = blk; lit[o + 2] = vein ? vein[i] : occlusion;
  }
  out.n += t.n;
}

// Keep the contact reader outside the voxel loop. Capturing the loop's
// coordinates there creates a scope for every layer, even in bare rock.
const ca = new THREE.Vector3(), cb = new THREE.Vector3(), cc = new THREE.Vector3();
function contactGrid(shape, first, x, y, z) {
  const grid = new ContactGrid(1, 1, 9);
  const read = (v, i) => v.set(shape.pos[3*i]-x-.5, shape.pos[3*i+1]-y, shape.pos[3*i+2]-z-.5);
  for (let i = first; i < shape.n; i += 3) grid.triangle(read(ca,i), read(cb,i+1), read(cc,i+2));
  return grid;
}

const ROOT_OFFSETS = [[0, 0], [.16, 0], [-.16, 0], [0, .16], [0, -.16],
  [.19, .19], [-.19, .19], [.19, -.19], [-.19, -.19]];
const LIGHT_STEPS = [[0, 0, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
const SOLID = new Out(false), DECO = new Out(true);

// Module templates already have face normals and only translate.
function emitModule(t, x, y, z, { sky, blk }) {
  DECO.ensure(t.n);
  const { n, pos, nor, col, gl, sw, lit } = DECO;
  nor.set(t.nor, n * 3);
  col.set(t.col, n * 3);
  gl.set(t.gl, n);
  sw.set(t.sw, n);
  for (let i = 0, j = n * 3; i < t.pos.length; i += 3, j += 3) {
    pos[j] = t.pos[i] + x;
    pos[j+1] = t.pos[i+1] + y;
    pos[j+2] = t.pos[i+2] + z;
    lit[j] = sky; lit[j+1] = blk; lit[j+2] = 1;
  }
  DECO.n += t.n;
}

const BOULDER_ON = new Uint8Array(256); for (const id of [B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT]) BOULDER_ON[id] = 1;

// Read adjacent voxels together instead of jumping W² bytes at each level.
// Remember only occupied prop heights, preserving the column and Y order
// used for cascaded contacts, salvage offsets and transparent decorations.
const levels = new Uint8Array(CS * CS * H);
const lengths = new Uint8Array(CS * CS);
function findProps(blocks, top, ox, oz) {
  lengths.fill(0);
  for (let z = 0; z < CS; z++) {
    const start = (oz + z) * W + ox;
    let height = -1;
    for (let x = 0; x < CS; x++) height = Math.max(height, top[start + x]);
    for (let y = 0, row = start; y <= height; y++, row += W * W) {
      for (let x = 0; x < CS; x++) {
        if (!DECORATED[blocks[row + x]] || y > top[start + x]) continue;
        const i = z * CS + x;
        levels[i * H + lengths[i]++] = y;
      }
    }
  }
}

export function buildProps(world, cx, cz, ground = null, merge = false) {
  let soil, shoots;
  let moduleVertices = 0;
  const sprouts = sproutsFor(world);
  const t = templates();
  const contacts = new Map();
  const scrap = [];
  const outcrops = new Map();
  const blocks = world.blocks, light = lightField(world), top = world.top;
  const ox = cx * CS, oz = cz * CS;
  findProps(blocks, top, ox, oz);
  SOLID.n = 0; DECO.n = 0;
  const id = (x, y, z) => (y < 0 ? B.BEDROCK : y >= H ? B.AIR : blocks[(y * W + wrap(z)) * W + wrap(x)]);
  const raw = (x, y, z) => (y >= H ? 0xf0 : y < 0 ? 0 : light.get((y * W + wrap(z)) * W + wrap(x)));
  // light lives in air cells: take the brightest of the cell and its open neighbours
  const lt = (x, y, z) => {
    let s = 0, b = 0;
    for (const [dx, dy, dz] of LIGHT_STEPS) {
      const l = raw(x + dx, y + dy, z + dz); s = Math.max(s, l >> 4); b = Math.max(b, l & 15);
    }
    return { sky: s / 15, blk: b / 15 };
  };
  let growCrystal;
  const stride = W * W;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = ox + x, wz = oz + z;
    // boulders and pebbles on open natural ground
    const column = wz * W + wx, ty = top[column];
    let cliff = false;
    if (ty >= 0 && BOULDER_ON[blocks[ty * stride + column]]) {
      const h = hash(wx, 0, wz, 3);
      // seat on the lowest neighbour: the smoothed surface sags below the cell top on bumps and edges
      const tmin = Math.min(ty, top[wz * W + wrap(wx + 1)], top[wz * W + wrap(wx - 1)], top[wrap(wz + 1) * W + wx], top[wrap(wz - 1) * W + wx]);
      if (tmin < ty - 1) cliff = true;
      else if (h < 0.011) { const s = 0.45 + hash(wx, 1, wz) * 0.9; emit(SOLID, t.boulder[(h * 1000 | 0) % 4], x + 0.5, (ty + tmin) / 2 + 1 - s * 0.45, z + 0.5, hash(wx, 2, wz) * 6.3, s, s, s, { layer: L_ROCK, ...lt(wx, ty + 1, wz) }); }
      else if (h < 0.06) { const s = 0.1 + hash(wx, 4, wz) * 0.16; emit(SOLID, t.pebble[(h * 1000 | 0) % 2], x + 0.3 + hash(wx, 5, wz) * 0.4, (ty + tmin) / 2 + 1 - s * 0.45, z + 0.3 + hash(wx, 6, wz) * 0.4, hash(wx, 7, wz) * 6.3, s, s, s, { layer: L_ROCK, ...lt(wx, ty + 1, wz) }); }
    }
    // top includes non-solid plants and leaves. Only a column's own
    // occupied levels can contribute props, even under a taller canopy.
    const i = z * CS + x;
    for (let j = 0; j < lengths[i]; j++) {
      const y = levels[i * H + j], k = column + y * stride, b = blocks[k];
      if (OUTCROP[b]) {
        collectOutcrop(outcrops, b, x, y, z, wx, wz, id, hash, blocks);
        continue;
      }
      // A player can build a rock overhang above loose wreckage. Keep
      // the cliff exclusion for decoration without hiding the metal or
      // a lamp or panel supporting it.
      if (cliff && b !== B.SCRAP && b !== B.LOG && !(PROPS[b] && id(wx, y + 1, wz) === B.SCRAP)) continue;
      if (b === B.CRYSTAL) {
        growCrystal ??= crystalGrowth(DECO, ox, oz, id, lt, hash);
        growCrystal(wx, y, wz);
        continue;
      }
      if (BLOCKS[b].render === 'cross') {
        const support = id(wx, y - 1, wz);
        if (!BLOCKS[support].solid) continue;
        // Reuse the scatter bins once per planted chunk. On a steep cut
        // the lip can retreat past the voxel centre, so probe just inside it.
        let px = x + .5, base = y, pz = z + .5;
        if (ground && TERRAIN[support]) {
          soil ??= [{ x: 0, z: 0, data: surfaceBins(ground.pos) }];
          for (const [dx, dz] of ROOT_OFFSETS) {
            px = x + .5 + dx;
            pz = z + .5 + dz;
            base = surfaceY(soil, px, pz, y);
            if (Number.isFinite(base)) break;
          }
          if (!Number.isFinite(base)) continue;
        }
        const variant = b === B.TALLGRASS && hash(wx, y, wz, 17) < .32
          ? 1 + Math.floor(hash(Math.floor(wx / 6), 0, Math.floor(wz / 6), 19) * 3) : 0;
        const forms = t.plants[b] ??= [];
        const sway = b === B.MUSHROOM ? .06 : b === B.TALLGRASS ? .59 : .39;
        const model = forms[variant] ??= flat(fieldPlant(b, variant), sway);
        const size = .84 + hash(wx, y, wz) * .28;
        emit(DECO, model, px, base, pz, hash(wx, y, wz, 2) * Math.PI * 2,
          size, size, size, lt(wx, y, wz));
        const sprout = sprouts?.get(k);
        if (sprout?.id === b)
          (shoots ??= new ShootBatch()).add(sprout, DECO.n - model.n, model.n, px, base, pz);
        continue;
      }
      const L = b === B.LOG ? null : lt(wx, y + 1, wz);
      const shape = b===B.SCRAP ? SOLID : b===B.LAMP || b===B.CRYSTAL_LAMP ? DECO : null;
      const first = shape?.n;
      switch (b) {
        case B.BRICK:
        case B.PANEL:
        case B.LAMP:
        case B.CRYSTAL_LAMP: {
          const skin=moduleShape(id,wx,y,wz,b);
          const start = DECO.n;
          if(skin) emitModule(skin,x+.5,y+.5,z+.5,L);
          else if(b===B.LAMP) emit(DECO,t.lamp,x+.5,y+.5,z+.5,0,1,1,1,L);
          else emit(DECO,t.clamp,x+.5,y+.4,z+.5,hash(wx,y,wz)*6,1,1,1,L);
          moduleVertices += DECO.n - start;
          break;
        }
        case B.SCRAP: {
          const cell = { x: wx, y, z: wz, key: world.idx(wx, y, wz) };
          const fragment = (...args) => {
            const start = SOLID.n;
            args[args.length - 1].occlusion = .76;
            emit(SOLID, ...args);
            scrap.push({ ...cell, start, end: SOLID.n });
          };
          if (id(wx, y + 1, wz) === B.SCRAP) { // buried in a pile: a crumpled hull chunk filling the cell
            fragment(t.debris[3], x + 0.5, y + 0.45, z + 0.5, hash(wx, y, wz, 26) * 6.3, 0.86, 0.93, 0.86, { layer: L_METAL, rx: (hash(wx, y, wz, 27) - 0.5) * 0.3, rz: (hash(wx, y, wz, 28) - 0.5) * 0.3, ...L });
            break;
          }
          const k = (hash(wx, y, wz, 21) * 3) | 0;
          fragment(t.debris[k], x + 0.5, y + 0.35, z + 0.5, hash(wx, y, wz, 22) * 6.3, 0.9, 0.9, 0.9, { layer: L_METAL, rx: (hash(wx, y, wz, 23) - 0.5) * 0.8, rz: (hash(wx, y, wz, 24) - 0.5) * 0.8, ...L });
          fragment(t.debris[(k + 1) % 3], x + 0.3, y + 0.15, z + 0.7, hash(wx, y, wz, 25) * 6.3, 0.55, 0.55, 0.55, { layer: L_METAL, rx: 0.4, ...L });
          break;
        }
        case B.LOG: {
          const tree = treeAt(world,wx,wz);
          if (!tree || y < tree.base || y > tree.top) {
            emit(DECO, t.log, x+.5, y, z+.5, 0, 1, 1, 1, lt(wx,y+1,wz));
            break;
          }
          if (y !== tree.base) break;
          const h = tree.top-y+1, angle = hash(wx,y,wz,32)*Math.PI*2;
          const sky = lt(wx,tree.top+1,wz);
          if (!tree.leaf) {
            emit(DECO, t.stump, x+.5, y, z+.5, angle, 1, h, 1, sky);
            break;
          }
          const type = tree.leaf === B.LEAVES2 ? 1 : 0;
          const form = Math.min(2,Math.floor(hash(wx,y,wz,31)*3));
          const model = t.tree[type*3+form] ??= starwood(type,form);
          const width = .74+h*.045+hash(wx,y,wz,33)*.12;
          emit(DECO, model, x+.5, y, z+.5, angle, width, h/5, width, sky);
          break;
        }
        default: break;
      }
      if (shape) contacts.set(world.idx(wx,y,wz), { id: b, grid: contactGrid(shape, first, x, y, z) });
    }
  }
  const pack = (o) => {
    if (!o.n) return null;
    const r = { pos: o.pos.slice(0, o.n * 3), nor: o.nor.slice(0, o.n * 3), count: o.n };
    // Module lighting is two 4-bit levels and a constant one. Each step is
    // exactly 17/255. Mixed batches need the full prism and foliage tags.
    if (merge && o.deco && moduleVertices === o.n && G.renderTier === 'low') {
      const lit = new Uint8Array(o.n * 3);
      for (let i = 0; i < lit.length; i += 3) {
        lit[i] = Math.round(o.lit[i] * 255);
        lit[i+1] = Math.round(o.lit[i+1] * 255);
        lit[i+2] = 255;
      }
      r.lit = lit;
    } else r.lit = o.lit.slice(0, o.n * 3);
    if (o.deco) { r.col = o.col.slice(0, o.n * 3); r.gl = o.gl.slice(0, o.n); r.sw = o.sw.slice(0, o.n); } else r.mat = o.mat.slice(0, o.n * 3);
    return r;
  };
  const deco = pack(DECO);
  if (shoots) deco.shoots = shoots;
  // A rendered chunk owns the joined mesh. Copy straight from the scratch
  // buffers to that mesh, skipping a second set of solid vertex arrays.
  if (merge) {
    const terrain = ground ? appendSolid(ground, SOLID.n ? SOLID : null) : pack(SOLID);
    return { terrain, deco, contacts, outcrops, scrap };
  }
  return { solid: pack(SOLID), deco, contacts, outcrops, scrap };
}

// join solid props onto the terrain triangle list (same layout as meshSmooth output)
export function appendSolid(terrain, solid) {
  if (!solid) return terrain;
  if (!terrain) return solid;
  const count = solid.count ?? solid.n;
  const cat = (a, b, C) => {
    const r = new C(a.length + count * 3);
    r.set(a);
    r.set(b.subarray(0, count * 3), a.length);
    return r;
  };
  return { pos: cat(terrain.pos, solid.pos, Float32Array), nor: cat(terrain.nor, solid.nor, Float32Array), mat: cat(terrain.mat, solid.mat, Uint8Array), lit: cat(terrain.lit, solid.lit, Float32Array), count: terrain.count + count };
}

export function makeDecoMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const canopy = new THREE.Vector3();
  // Keep the opaque depth queue. Only aurorite emits alpha below one.
  mat.blending = THREE.CustomBlending;
  mat.blendSrcAlpha = THREE.OneFactor;
  return curveMaterial(mat, (shader) => {
    Object.assign(shader.uniforms, terrainU);
    // Gusts track the weather. The blades stay damp as the soil dries.
    shader.uniforms.uCanopy = { get value() {
      // Share the weather uniform with the shoulder camera's current reach.
      const p = G.player;
      const reach = G.mode === 'play' && !G.photoCam && !G.filmMode && !G.expedition?.riding &&
        p && !p.hidden && !p.vista?.clean && p.camMode !== 2 ? p.camD || 0 : 0;
      if (still?.matches) return canopy.set(0, 0, reach);
      return canopy.set(Math.max(G.env.storm, .35 * G.env.rain), terrainU.uSoilRain.value, reach);
    } };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; attribute float aSway; attribute vec3 aLit;\nvarying float vGlow; varying vec3 vLit; uniform float uTime; uniform vec3 uCanopy;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vGlow = aGlow; vLit = aLit;
if (aLit.z >= 0. && aSway > 0.)
{ vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float w = sin(uTime * 1.6 + wp.x * 0.45 + wp.z * 0.3) + 0.5 * sin(uTime * 2.7 + wp.z * 0.8);
  float bend = aLit.z > 1.5 ? aSway*aSway*.76 : aSway;
  vec2 offset = w * bend * vec2(.07, .05);
  if (aLit.z > 1.5) {
    // Lean with the dust and rain. Stay within the existing chunk wind bounds.
    vec2 weather = uCanopy.xy * smoothstep(.48, .96, aLit.x);
    offset = mix(offset, (.055 + .032*w) * bend * vec2(1., .22), weather.x);
    // Wet tips absorb more light than the sheltered bases of the blades.
    vColor.rgb *= 1. - vec3(.20, .17, .14) * (weather.y * aSway);
  }
  transformed.xz += offset; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow; varying vec3 vLit; uniform vec3 uBlockLight; uniform float uSkyMin; uniform vec3 uCanopy;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow + diffuseColor.rgb * uBlockLight * pow(clamp(vLit.y, 0.0, 1.0), 1.7) * 1.2;')
      .replace('#include <lights_fragment_end>', `{ float caveK = mix(uSkyMin, 1.0, sqrt(clamp(vLit.x, 0.0, 1.0))); irradiance *= caveK;
  #if defined( RE_IndirectSpecular )
  iblIrradiance *= caveK; radiance *= caveK;
  #endif
}
#include <lights_fragment_end>`);
    prismShader(shader);
    // A negative sway tag is stationary bark. Use the prism pass's existing
    // unbent coordinates, so the grain stays attached as the planet curves.
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
if (vLit.z > 1.5) {
  float across = abs(vLit.z-3.);
  float along = vPrism.w;
  float rib = along - across*(.15+.08*along);
  float detail = 1.-smoothstep(.014,.065,fwidth(rib));
  float spine = 1.-smoothstep(.008,.052,across);
  float strands = 1.-smoothstep(.005,.095,abs(fract(rib*11.)-.5));
  float rim = smoothstep(.83,.98,across);
  diffuseColor.rgb *= .84+detail*(.32*spine+.16*strands+.18*rim);
  // Only thin near leaves between the suit and camera. Feather the edge
  // in screen space without making the whole chunk transparent.
  float z = vViewPosition.z;
  if (z < uCanopy.z) {
    float edge = smoothstep(.16*z*z, .23*z*z, dot(vViewPosition.xy, vViewPosition.xy));
    edge *= smoothstep(2.,2.25,z);
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
    if (noise < (1.-edge)*min(1., (uCanopy.z-z)*3.)) discard;
  }
} else if (vLit.z >= 0. && vPrism.w < -.5) {
  vec3 p = vPrism.xyz;
  float phase = p.y*3.1 + (p.x-p.z)*11.;
  float flow = dot(p.xz,vec2(44.,37.)) + sin(phase)*1.7 + sin(phase*.36)*2.;
  float grain = sin(flow)*.14 + sin(2.7*flow+p.y*18.)*.078;
  diffuseColor.rgb *= 1.+grain*(1.-smoothstep(.35,2.7,fwidth(flow)));
}`);
  }, 'deco-prism-starwood-sight');
}
