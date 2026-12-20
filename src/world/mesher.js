// Chunk mesher: face culling, smooth lighting + ambient occlusion, cross-shaped plants.
import { lightField } from './light-field.js';
import { W, H, CS } from '../core/constants.js';
import { BLOCKS, B } from '../data/blocks.js';
import { OPAQUE } from './world.js';
import { TERRAIN } from './smooth.js';
import { PROPS } from '../render/props.js';

class Buf {
  constructor(cap = 4096) { this.alloc(cap); this.n = 0; this.ni = 0; }
  alloc(cap) {
    const o = this;
    const grow = (a, k) => { const b = new (a ? a.constructor : Float32Array)(cap * k); if (a) b.set(a); return b; };
    this.pos = grow(this.pos, 3); this.nor = grow(this.nor, 3); this.uv = grow(this.uv, 2);
    this.col = grow(this.col, 3); this.lit = grow(this.lit, 2);
    const ni = new Uint32Array(cap * 1.5); if (o.idx) ni.set(o.idx); this.idx = ni;
    this.cap = cap;
  }
  ensure(nv) { if (this.n + nv > this.cap) this.alloc(Math.max(this.cap * 2, this.n + nv)); }
  vert(x, y, z, nx, ny, nz, u, v, ao, sky, blk) {
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nor[i * 3] = nx; this.nor[i * 3 + 1] = ny; this.nor[i * 3 + 2] = nz;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.col[i * 3] = ao; this.col[i * 3 + 1] = ao; this.col[i * 3 + 2] = ao;
    this.lit[i * 2] = sky; this.lit[i * 2 + 1] = blk;
  }
  quad(flip) {
    const b = this.n - 4; const I = this.idx; let k = this.ni;
    if (!flip) { I[k++] = b; I[k++] = b + 1; I[k++] = b + 2; I[k++] = b; I[k++] = b + 2; I[k++] = b + 3; }
    else { I[k++] = b + 1; I[k++] = b + 2; I[k++] = b + 3; I[k++] = b + 1; I[k++] = b + 3; I[k++] = b; }
    this.ni = k;
  }
  out() {
    return {
      pos: this.pos.slice(0, this.n * 3), nor: this.nor.slice(0, this.n * 3), uv: this.uv.slice(0, this.n * 2),
      col: this.col.slice(0, this.n * 3), lit: this.lit.slice(0, this.n * 2), idx: this.idx.slice(0, this.ni),
    };
  }
}

const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], t: [1, 2] },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], t: [1, 2] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], t: [0, 2] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], t: [0, 2] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], t: [0, 1] },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], t: [0, 1] },
];
// Index the six signed axis steps in FACES order. Tangents never
// share an axis with the face normal, so the three offsets are additive
// even across both seams.
for (const face of FACES) {
  const [a, b] = face.t;
  face.sideA = face.c.map(c => 2 * a + (c[a] ? 0 : 1));
  face.sideB = face.c.map(c => 2 * b + (c[b] ? 0 : 1));
}
const drawable = new Uint8Array(256);
for (const def of BLOCKS) {
  if (def && def.render !== 'none' && !TERRAIN[def.id] && !PROPS[def.id]) drawable[def.id] = 1;
}
const plane = W * W, volume = H * plane;
const AO_F = [0.42, 0.62, 0.81, 1.0];

const shared = { opaque: new Buf(8192), cutout: new Buf(1024), glass: new Buf(512) };

export function meshChunk(world, uvmap, cx, cz) {
  const blocks = world.blocks, light = lightField(world);
  const ox = cx * CS, oz = cz * CS;
  const op = shared.opaque, cu = shared.cutout, gl = shared.glass;
  op.n = op.ni = 0; cu.n = cu.ni = 0; gl.n = gl.ni = 0;
  // max height in this chunk (+1 neighbours) to bound the loop
  let maxY = 0;
  for (let z = -1; z <= CS; z++) for (let x = -1; x <= CS; x++) {
    const t = world.top[(((oz + z) % W + W) % W) * W + (((ox + x) % W + W) % W)];
    if (t > maxY) maxY = t;
  }
  maxY = Math.min(H - 1, maxY + 1);
  const step = [0, 0, plane, -plane, 0, 0];
  const aos = [0, 0, 0, 0];
  const lAt = k => k < 0 ? 0 : k >= volume ? 0xf0 : light.get(k);
  const opq = k => k < 0 ? OPAQUE[B.BEDROCK] : k >= volume ? 0 : OPAQUE[blocks[k]];

  for (let y = 0; y <= maxY; y++) {
    for (let lz = 0; lz < CS; lz++) {
      const z = oz + lz, row = (y * W + z) * W + ox;
      for (let lx = 0; lx < CS; lx++) {
        const id = blocks[row + lx];
        if (!drawable[id]) continue;
        const def = BLOCKS[id];
        if (def.render === 'cross') {
          const lv = light.get(row + lx); const sky = (lv >> 4) / 15, blk = (lv & 15) / 15;
          const r = uvmap[def.tex[0]];
          cu.ensure(8);
          const hgt = id === B.TALLGRASS ? 0.9 : 0.95;
          const e = 0.12;
          for (const [a0, a1, b0, b1] of [[e, e, 1 - e, 1 - e], [1 - e, e, e, 1 - e]]) {
            cu.vert(lx + a0, y, lz + a1, 0, 1, 0, r[0], r[1], 1, sky, blk);
            cu.vert(lx + b0, y, lz + b1, 0, 1, 0, r[2], r[1], 1, sky, blk);
            cu.vert(lx + b0, y + hgt, lz + b1, 0, 1, 0, r[2], r[3], 1, sky, blk);
            cu.vert(lx + a0, y + hgt, lz + a1, 0, 1, 0, r[0], r[3], 1, sky, blk);
            cu.quad(false);
          }
          continue;
        }
        const x = ox + lx, base = row + lx;
        step[0] = x === W - 1 ? 1 - W : 1;
        step[1] = x === 0 ? W - 1 : -1;
        step[4] = z === W - 1 ? W - plane : W;
        step[5] = z === 0 ? plane - W : -W;
        const isGlass = def.render === 'glass';
        const target = !isGlass ? op : id === B.GLASS ? gl : cu;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f];
          const neighbor = base + step[f];
          if (neighbor < 0) continue;
          const nid = neighbor >= volume ? B.AIR : blocks[neighbor];
          if (OPAQUE[nid]) continue;
          if (isGlass && nid === id) continue;
          const tile = def.tex[f === 2 ? 0 : f === 3 ? 2 : 1];
          const r = uvmap[tile];
          target.ensure(4);
          const l0 = lAt(neighbor);
          for (let k = 0; k < 4; k++) {
            const c = F.c[k];
            const s1 = neighbor + step[F.sideA[k]], s2 = neighbor + step[F.sideB[k]];
            const cc = s1 + step[F.sideB[k]];
            const a1 = opq(s1), a2 = opq(s2), ac = opq(cc);
            const ao = a1 && a2 ? 0 : 3 - (a1 + a2 + ac);
            aos[k] = ao;
            // smooth light: average over non-opaque samples
            let ls = l0 >> 4, lb = l0 & 15, n = 1;
            if (!a1) { const l = lAt(s1); ls += l >> 4; lb += l & 15; n++; }
            if (!a2) { const l = lAt(s2); ls += l >> 4; lb += l & 15; n++; }
            if (!ac && !(a1 && a2)) { const l = lAt(cc); ls += l >> 4; lb += l & 15; n++; }
            const sky = ls / n / 15, blk = Math.max(lb / n / 15, (def.light || 0) / 15 * 0.6);
            let u, v;
            if (f === 0) { u = 1 - c[2]; v = c[1]; } else if (f === 1) { u = c[2]; v = c[1]; }
            else if (f === 2) { u = c[0]; v = 1 - c[2]; } else if (f === 3) { u = c[0]; v = c[2]; }
            else if (f === 4) { u = c[0]; v = c[1]; } else { u = 1 - c[0]; v = c[1]; }
            target.vert(lx + c[0], y + c[1], lz + c[2], F.n[0], F.n[1], F.n[2],
              r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v, AO_F[ao], sky, blk);
          }
          target.quad(aos[0] + aos[2] < aos[1] + aos[3]);
        }
      }
    }
  }
  return { opaque: op.n ? op.out() : null, cutout: cu.n ? cu.out() : null, glass: gl.n ? gl.out() : null };
}
