// Smooth terrain: constrained elastic Surface Nets over the voxel grid.
import { lightField } from './light-field.js';
import { W, H, CS } from '../core/constants.js';
import { erodedWall } from './strata.js';
import { B } from '../data/blocks.js';

export const TERRAIN = new Uint8Array(256);
for (const id of [
  B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT, B.BEDROCK, B.ICE, B.IRON_ORE,
  B.TI_ORE, B.SILICA, B.CRYSTAL, B.METEORITE, B.FOUNDATION, B.GRASS, B.HIVE,
]) TERRAIN[id] = 1;

export const LAYER = new Uint8Array(256);
LAYER[B.REGOLITH] = 0;
LAYER[B.SAND] = 1;
LAYER[B.DARKSAND] = 2;
LAYER[B.BASALT] = 3;
LAYER[B.BEDROCK] = 3;
LAYER[B.ICE] = 4;
LAYER[B.IRON_ORE] = 5;
LAYER[B.TI_ORE] = 6;
LAYER[B.SILICA] = 7;
LAYER[B.CRYSTAL] = 8;
LAYER[B.METEORITE] = 9;
LAYER[B.GRASS] = 10;
LAYER[B.HIVE] = 11;
LAYER[B.FOUNDATION] = 12;

// A chunk uses 17 × 17 surface cells (indices 3..19). Three relaxation
// steps need three neighbours on either side, hence 23 cells, 24 corners.
const XN = CS + 7;
const ZN = CS + 7;
const YN = H + 1; // minY >= -1, maxY <= H - 1
const stride = XN * ZN;
const CELL_CAP = stride * (YN + 2); // empty plane above and below
const cellMask = new Uint8Array(CELL_CAP);
const activeCells = new Uint16Array(CELL_CAP); // 23 × 23 × 67 cells
const initialPos = new Float32Array(CELL_CAP * 3);
const cellPos = new Float32Array(CELL_CAP * 3);
const cellNor = new Float32Array(CELL_CAP * 3);
const cellLayer = new Uint8Array(CELL_CAP);
const cellSky = new Float32Array(CELL_CAP);
const cellBlock = new Float32Array(CELL_CAP);
const cellAO = new Float32Array(CELL_CAP);

// Only the final 17 × 17 cells need normals. Their 18 × 18 voxel
// corners need one gradient sample beyond each side.
const denX = CS + 4;
const denZ = CS + 4;
const denY = YN + 3;
const density = new Float32Array(denX * denZ * denY);
// Three one-dimensional sums produce the exact same 3×3×3 density as
// counting the 27 neighbours again at every lattice point.
const rowStride = ZN + 1;
const solidRows = new Uint32Array(rowStride * (denY + 2));
// Horizontal sums fit in one byte. Pack four consecutive samples into
// each word so adding adjacent rows and planes cannot carry between lanes.
const words = denX / 4;
const rowSums = new Uint32Array(words * rowStride);
const planeSums = new Uint32Array(words * denZ * (denY + 2));
const sum4 = new Uint32Array(64);
for (let bits = 0; bits < 64; bits++) {
  for (let j = 0; j < 4; j++) {
    const n = ((bits >> j) & 1) + ((bits >> (j + 1)) & 1) + ((bits >> (j + 2)) & 1);
    sum4[bits] |= n << (j * 8);
  }
}
const normalized = Float32Array.from({length:28}, (_, n) => n / 27);
const cellWX = new Uint16Array(XN + 1);
const cellWZ = new Uint16Array(ZN + 1);

const CX = [0, 1, 0, 1, 0, 1, 0, 1];
const CY = [0, 0, 1, 1, 0, 0, 1, 1];
const CZ = [0, 0, 0, 0, 1, 1, 1, 1];
const EDGE_A = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
const EDGE_B = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
// Midpoints of the 12 edges depend only on the eight corner signs.
// Store sums in half-voxel units. Adding the integer origin before dividing
// preserves the original rounding, including on opposite sides of a seam.
const cuts = new Uint8Array(256 * 4);
const faces = new Uint8Array(256); // crossing edges from corner 0
for (let mask = 1; mask < 255; mask++) {
  const k = mask * 4;
  for (let e = 0; e < 12; e++) {
    const a = EDGE_A[e], b = EDGE_B[e];
    if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
    cuts[k] += 1 + CX[a] + CX[b];
    cuts[k + 1] += 1 + CY[a] + CY[b];
    cuts[k + 2] += 1 + CZ[a] + CZ[b];
    cuts[k + 3]++;
    if (a === 0) faces[mask]++;
  }
}
const wrap = (v) => ((v % W) + W) % W;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Wrapped 3D value noise (period W in x/z, so chunks on both sides of the seam agree) used to bulge steep
// walls in and out: dug shafts and cave walls read as carved rock instead of flat slabs with straight seams.
function lattice(hx, hy, hz) {
  let h = hx ^ hy ^ hz;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1;
}
const lerp = (a, b, t) => a + (b - a) * t;
function vnoise(x, y, z, s) {
  const L = W / s; x /= s; y /= s; z /= s;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  // wallNoise already wrapped the low corner. Only its positive
  // neighbours can cross the period, shared by all eight samples.
  const jx = ix + 1 === L ? 0 : ix + 1, jz = iz + 1 === L ? 0 : iz + 1;
  // Each axis coordinate contributes to four corner hashes.
  const x0 = Math.imul(ix, 374761393), x1 = Math.imul(jx, 374761393);
  const y0 = Math.imul(iy, 668265263), y1 = Math.imul(iy + 1, 668265263);
  const z0 = Math.imul(iz, 2147483647), z1 = Math.imul(jz, 2147483647);
  const a = lerp(lattice(x0, y0, z0), lattice(x1, y0, z0), fx);
  const b = lerp(lattice(x0, y1, z0), lattice(x1, y1, z0), fx);
  const c = lerp(lattice(x0, y0, z1), lattice(x1, y0, z1), fx);
  const d = lerp(lattice(x0, y1, z1), lattice(x1, y1, z1), fx);
  return lerp(lerp(a, b, fy), lerp(c, d, fy), fz);
}
function wallNoise(x, y, z) {
  // Interior Float32 positions are already wrapped. Preserve the original
  // modulo rounding in the cell straddling either end of the seam.
  const wx = x >= 1 && x < W ? x : wrap(x);
  const wz = z >= 1 && z < W ? z : wrap(z);
  return vnoise(wx, y, wz, 3) * 0.6 + vnoise(wx, y, wz, 1.5) * 0.4;
}

const ore = new Uint8Array(256);
for (const id of [B.IRON_ORE, B.TI_ORE, B.CRYSTAL, B.METEORITE, B.SILICA, B.ICE]) ore[id] = 1;
// Each 16 m chunk and its four-column apron start on a multiple of four.
// Even across a seam, the two pairs in a group occupy consecutive bytes.
const terrainPair = new Uint8Array(65536);
for (let i = 0; i < terrainPair.length; i++) terrainPair[i] = TERRAIN[i & 255] | (TERRAIN[i >>> 8] << 1);
const worldPlane = W * W;
const corners = new Int32Array(8);
const distanceXY = new Float64Array(4);
const weights = new Float64Array(8);
const denPlane = denX * denZ;
const samples = [0, 1, denX, denX + 1, denPlane, denPlane + 1, denPlane + denX, denPlane + denX + 1];

export function meshSmooth(world, cx, cz) {
  const blocks = world.blocks, light = lightField(world), top = world.top;
  const ox = cx * CS, oz = cz * CS;
  const minX = ox - 4, minZ = oz - 4;
  for (let x = 0; x <= XN; x++) cellWX[x] = wrap(minX + x);
  for (let z = 0; z <= ZN; z++) cellWZ[z] = wrap(minZ + z);
  let highest = -1;
  for (let z = 0; z <= ZN; z++) {
    const start = cellWZ[z] * W;
    for (let x = 0; x <= XN; x++) {
      const t = top[start + cellWX[x]];
      if (t > highest) highest = t;
    }
  }
  const maxY = Math.min(H - 1, Math.max(0, highest + 1));

  // Below the first opening every cell has eight solid corners. Scan the
  // full relaxation margin so even a dug shaft or a cave across a seam counts.
  const pairs = new DataView(blocks.buffer, blocks.byteOffset, blocks.byteLength);
  let open = 0;
  layers: for (; open <= maxY; open++) {
    for (let z = 0; z <= ZN; z++) {
      const start = (open * W + cellWZ[z]) * W;
      for (let x = 0; x <= XN; x += 4) {
        const i = start + cellWX[x];
        if ((terrainPair[pairs.getUint16(i, true)] & terrainPair[pairs.getUint16(i+2, true)]) !== 3) break layers;
      }
    }
  }
  const minY = open - 1, ny = maxY - minY + 1;
  // Zero inactive cells, including the two guard planes, so all six
  // neighbours can be summed without testing each mask on every pass.
  const end = (ny + 2) * stride;
  cellMask.fill(0, 0, end);
  initialPos.fill(0, 0, end * 3);
  cellPos.fill(0, 0, end * 3);

  // Density samples cover corner indices 2..21, so each 3-wide filter
  // starts at index 1. Keep the full 24-bit rows for cell extraction.
  const denSize = ny + 3;
  const plane = words * denZ;
  for (let dy = 0; dy < denSize + 2; dy++) {
    const sy = minY + dy - 2;
    if (sy < open || sy >= H) {
      solidRows.fill(sy < open ? 0xffffffff : 0, dy * rowStride, (dy + 1) * rowStride);
      planeSums.fill(sy < open ? 0x09090909 : 0, dy * plane, (dy + 1) * plane);
      continue;
    }
    for (let dz = 0; dz <= ZN; dz++) {
      const start = (sy * W + cellWZ[dz]) * W;
      let bits = 0;
      for (let x = 0; x <= XN; x += 4) {
        const i = start + cellWX[x];
        bits |= (terrainPair[pairs.getUint16(i, true)] | (terrainPair[pairs.getUint16(i+2, true)] << 2)) << x;
      }
      solidRows[dy * rowStride + dz] = bits;
      for (let x = 0; x < words; x++) rowSums[dz * words + x] = sum4[(bits >>> (x * 4 + 1)) & 63];
    }
    for (let i = 0; i < plane; i++) {
      planeSums[dy * plane + i] = rowSums[i + words] + rowSums[i + 2 * words] + rowSums[i + 3 * words];
    }
  }
  for (let i = 0; i < denSize * plane; i++) {
    const k = i * 4;
    const sums = planeSums[i] + planeSums[i + plane] + planeSums[i + 2 * plane];
    density[k] = normalized[sums & 255];
    density[k + 1] = normalized[(sums >>> 8) & 255];
    density[k + 2] = normalized[(sums >>> 16) & 255];
    density[k + 3] = normalized[sums >>> 24];
  }

  // A cell is mixed if at least one of its eight corners is terrain and
  // at least one is air. Classify a whole row, then visit mixed cells in
  // ascending x order so the final triangle order stays stable.
  let active = 0;
  for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < ZN; iz++) {
    const row = (iy + 2) * rowStride + iz;
    const a = solidRows[row], b = solidRows[row + rowStride];
    const c = solidRows[row + 1], d = solidRows[row + rowStride + 1];
    const any = a | b | c | d, all = a & b & c & d;
    let mixed = (any | (any >>> 1)) & ~(all & (all >>> 1)) & ((1 << XN) - 1);
    while (mixed) {
      const ix = 31 - Math.clz32(mixed & -mixed);
      mixed &= mixed - 1;
      const ci = ((iy + 1) * ZN + iz) * XN + ix;
      const mask = ((a >>> ix) & 3) | (((b >>> ix) & 3) << 2)
                 | (((c >>> ix) & 3) << 4) | (((d >>> ix) & 3) << 6);
      const k = mask * 4, n = cuts[k + 3], p = ci * 3;
      initialPos[p] = ((minX + ix) * n + cuts[k] * .5) / n;
      initialPos[p + 1] = ((minY + iy) * n + cuts[k + 1] * .5) / n;
      initialPos[p + 2] = ((minZ + iz) * n + cuts[k + 2] * .5) / n;
      cellMask[ci] = mask;
      activeCells[active++] = ci;
    }
  }
  if (!active) return null;

  // Three synchronous constrained-elastic relaxation steps. Compact the
  // active list in place as each outer ring has served its last neighbour.
  // The third (odd) pass leaves the final positions in cellPos.
  // The set of neighbours stays fixed. Reuse the material buffer until
  // the next stage assigns the actual layers.
  const neighbours = cellLayer;
  let oldPos = initialPos, nextPos = cellPos;
  for (let iteration = 0; iteration < 3; iteration++) {
    const margin = iteration + 1;
    let kept = 0;
    for (let i = 0; i < active; i++) {
      const ci = activeCells[i], ix = ci % XN;
      const iz = Math.floor(ci / XN) % ZN, iy = Math.floor(ci / stride) - 1;
      if (ix >= margin && ix < XN - margin && iz >= margin && iz < ZN - margin) {
        activeCells[kept++] = ci;
        const p = ci * 3;
        if (iteration === 0) {
          // At least one side shares a crossing edge with another mixed
          // cell, even on the lowest and highest planes.
          neighbours[ci] = !!cellMask[ci - 1] + !!cellMask[ci + 1]
            + !!cellMask[ci - XN] + !!cellMask[ci + XN]
            + !!cellMask[ci - stride] + !!cellMask[ci + stride];
        }
        const n = neighbours[ci];
        const a = p - 3, b = p + 3, c = p - XN * 3, d = p + XN * 3;
        const e = p - stride * 3, f = p + stride * 3;
        const ax = oldPos[a] + oldPos[b] + oldPos[c] + oldPos[d] + oldPos[e] + oldPos[f];
        const ay = oldPos[a + 1] + oldPos[b + 1] + oldPos[c + 1] + oldPos[d + 1] + oldPos[e + 1] + oldPos[f + 1];
        const az = oldPos[a + 2] + oldPos[b + 2] + oldPos[c + 2] + oldPos[d + 2] + oldPos[e + 2] + oldPos[f + 2];
        const x = minX + ix, y = minY + iy, z = minZ + iz;
        nextPos[p] = clamp(ax / n, x + 0.52, x + 1.48);
        nextPos[p + 1] = clamp(ay / n, y + 0.52, y + 1.48);
        nextPos[p + 2] = clamp(az / n, z + 0.52, z + 1.48);
      }
    }
    active = kept;
    const swap = oldPos; oldPos = nextPos; nextPos = swap;
  }

  // Keep all 17 × 17 cells for shading. Only the inner 16 × 16 own
  // faces, so compact their indices in emission order as we count.
  let quads = 0, owners = 0;
  for (let i = 0; i < active; i++) {
    const ci = activeCells[i], ix = ci % XN, iz = Math.floor(ci / XN) % ZN;
    const iy = Math.floor(ci / stride) - 1, p = ci * 3;
    const vx = cellPos[p], vy = cellPos[p + 1], vz = cellPos[p + 2];
    const x = minX + ix, y = minY + iy, z = minZ + iz;
    // Relaxation constrains each vertex to the interior of its cell.
    // Its eight gradient samples and eight material corners therefore
    // always lie on these same two planes, including across the seam.
    const gx = vx - .5 - x, gy = vy - .5 - y, gz = vz - .5 - z;
    const x0 = cellWX[ix], x1 = cellWX[ix + 1];
    const row = y * worldPlane + cellWZ[iz] * W, nextRow = y * worldPlane + cellWZ[iz + 1] * W;
    corners[0] = row + x0; corners[1] = row + x1;
    corners[2] = row + x0 + worldPlane; corners[3] = row + x1 + worldPlane;
    corners[4] = nextRow + x0; corners[5] = nextRow + x1;
    corners[6] = nextRow + x0 + worldPlane; corners[7] = nextRow + x1 + worldPlane;
    const mask = cellMask[ci];
    if (ix >= 4 && iz >= 4 && faces[mask]) {
      quads += faces[mask];
      activeCells[owners++] = ci;
    }
    const xLo = (vx - (x + .5)) ** 2, xHi = (vx - (x + 1.5)) ** 2;
    const yLo = (vy - (y + .5)) ** 2, yHi = (vy - (y + 1.5)) ** 2;
    const zLo = (vz - (z + .5)) ** 2, zHi = (vz - (z + 1.5)) ** 2;
    distanceXY[0] = xLo + yLo; distanceXY[1] = xHi + yLo;
    distanceXY[2] = xLo + yHi; distanceXY[3] = xHi + yHi;
    let best = Infinity, layer = 0, sky = 0, block = 0, air = 0, footing = 0;
    for (let solid = mask; solid; solid &= solid - 1) {
      const c = 31 - Math.clz32(solid & -solid), idx = corners[c];
      const id = idx < 0 ? B.BEDROCK : blocks[idx];
      if (id === B.FOUNDATION && !(c & 2) && !TERRAIN[blocks[idx + worldPlane]]) footing |= 1 << c;
      let d2 = distanceXY[c & 3] + (c < 4 ? zLo : zHi);
      if (ore[id]) d2 *= .5625;
      if (d2 < best) { best = d2; layer = LAYER[id]; }
    }
    for (let free = mask ^ 255; free; free &= free - 1) {
      const idx = corners[31 - Math.clz32(free & -free)];
      const lv = idx >= H * worldPlane ? 0xf0 : light.get(idx);
      sky += lv >> 4;
      block += lv & 15;
      air++;
    }
    cellLayer[ci] = layer;
    cellSky[ci] = air ? sky / air / 15 : 0;
    cellBlock[ci] = air ? block / air / 15 : 0;

    // The 27 neighbours around this voxel have already been counted
    // for the normal. Recover that exact integer before applying AO.
    const base = ((iy + 1) * denZ + iz - 2) * denX + ix - 2;
    const center = base + (vx >= x + 1 ? 1 : 0) + (vy >= y + 1 ? denPlane : 0) + (vz >= z + 1 ? denX : 0);
    const occupied = Math.round(27 * density[center]);
    cellAO[ci] = clamp(1 - Math.max(0, occupied - 9) / 14, 0.25, 1);

    const xy00 = (1 - gx) * (1 - gy), xy10 = gx * (1 - gy);
    const xy01 = (1 - gx) * gy, xy11 = gx * gy;
    weights[0] = xy00 * (1 - gz); weights[1] = xy10 * (1 - gz);
    weights[2] = xy00 * gz; weights[3] = xy10 * gz;
    weights[4] = xy01 * (1 - gz); weights[5] = xy11 * (1 - gz);
    weights[6] = xy01 * gz; weights[7] = xy11 * gz;
    let nx = 0, nyv = 0, nzv = 0, occlusion = 0;
    for (let j = 0; j < 8; j++) {
      const weight = weights[j], di = base + samples[j];
      const half = weight * 0.5;
      occlusion += density[di] * weight;
      nx -= (density[di + 1] - density[di - 1]) * half;
      nyv -= (density[di + denPlane] - density[di - denPlane]) * half;
      nzv -= (density[di + denX] - density[di - denX]) * half;
    }
    const len = Math.sqrt(nx * nx + nyv * nyv + nzv * nzv);
    if (len > 1e-8) { nx /= len; nyv /= len; nzv /= len; }
    else { nx = 0; nyv = 1; nzv = 0; }
    cellNor[p] = nx; cellNor[p + 1] = nyv; cellNor[p + 2] = nzv;
    // organic walls: push steep faces along their normal; flat ground (and building pads) stay untouched
    const steep = 1 - Math.abs(nyv);
    if (steep > 0.2) {
      const noise = wallNoise(vx, vy, vz);
      let amp = erodedWall(vx, vy, vz, nyv, layer, noise, cellNor, p);
      if (layer <= 3) {
        // Break a sharp crown into setbacks where the rock above a
        // steep wall is exposed on several sides. Keep a level plateau.
        const rim = clamp((.46 - occlusion) * 8, 0, 1) * clamp(nyv * 3, 0, 1)
                  * clamp((steep - .2) * 6, 0, 1);
        amp = Math.max(-.45, amp - rim * (.235 - .2 * noise));
        // A floored occupancy cell casts square stains up steep faces.
        // Use the true density at this vertex, darkening recessed beds.
        const rock = Math.min(1, (steep - .2) / .34);
        const shade = clamp(1 - (occlusion - .42) * 2 + .5 * amp, .29, 1);
        cellAO[ci] += (shade - cellAO[ci]) * rock;
      }
      cellPos[p] = vx + nx * amp; cellPos[p + 1] = vy + nyv * amp; cellPos[p + 2] = vz + nzv * amp;
    }
    // Uphill soil must stop at the cut terrace. The outer two apron
    // tiles can be clear of the building's reserved cells. Check the
    // saved voxels directly, even before the building models load.
    if (footing && cellPos[p + 1] > y + 1) {
      pad: for (let j = iz - 2; j <= iz + 3; j++) {
        // Aprons can cross chunk and world boundaries beyond the shading halo.
        const row = (y + 1) * worldPlane + wrap(minZ + j) * W;
        for (let i = ix - 2; i <= ix + 3; i++) {
          const k = row + wrap(minX + i);
          if (blocks[k] !== B.BARRIER || blocks[k - worldPlane] !== B.FOUNDATION) continue;
          cellPos[p + 1] = y + 1;
          // Restore only the axes on which the slab stops in this cell.
          if (!(footing & 0x11) || !(footing & 0x22)) cellPos[p] = x + 1;
          if (!(footing & 0x03) || !(footing & 0x30)) cellPos[p + 2] = z + 1;
          break pad;
        }
      }
    }
  }

  if (!quads) return null;
  // A sign change makes all four cells incident to that edge mixed.
  // Each such edge produces exactly six vertices, even across a seam.
  const length = quads * 6 * 3;
  const outPos = new Float32Array(length), outNor = new Float32Array(length);
  const outMat = new Uint8Array(length), outLit = new Float32Array(length);
  let count = 0;
  function triangle(a, b, c) {
    const la = cellLayer[a], lb = cellLayer[b], lc = cellLayer[c];
    for (let k = 0; k < 3; k++) {
      const ci = k === 0 ? a : k === 1 ? b : c;
      const src = ci * 3, dst = (count + k) * 3;
      outPos[dst] = cellPos[src] - ox;
      outPos[dst + 1] = cellPos[src + 1];
      outPos[dst + 2] = cellPos[src + 2] - oz;
      outNor[dst] = cellNor[src];
      outNor[dst + 1] = cellNor[src + 1];
      outNor[dst + 2] = cellNor[src + 2];
      outMat[dst] = la; outMat[dst + 1] = lb; outMat[dst + 2] = lc;
      outLit[dst] = cellSky[ci]; outLit[dst + 1] = cellBlock[ci]; outLit[dst + 2] = cellAO[ci];
    }
    count += 3;
  }
  function quad(a, b, c, d, reverse) {
    if (reverse) { const t = b; b = d; d = t; }
    const pa = a * 3, pb = b * 3, pc = c * 3, pd = d * 3;
    const dx02 = cellPos[pa] - cellPos[pc], dy02 = cellPos[pa + 1] - cellPos[pc + 1], dz02 = cellPos[pa + 2] - cellPos[pc + 2];
    const dx13 = cellPos[pb] - cellPos[pd], dy13 = cellPos[pb + 1] - cellPos[pd + 1], dz13 = cellPos[pb + 2] - cellPos[pd + 2];
    if (dx02 * dx02 + dy02 * dy02 + dz02 * dz02 <= dx13 * dx13 + dy13 * dy13 + dz13 * dz13) {
      triangle(a, b, c); triangle(a, c, d);
    } else {
      triangle(a, b, d); triangle(b, c, d);
    }
  }

  // The three positive edges at corner 0 are exactly the faces tested
  // by the original voxel scan. Keep x, y, z order and the same winding.
  for (let i = 0; i < owners; i++) {
    const ci = activeCells[i];
    const mask = cellMask[ci], reverse = !(mask & 1);
    const changed = reverse ? mask : ~mask;
    if (changed & 2) quad(ci - stride - XN, ci - XN, ci, ci - stride, reverse);
    if (changed & 4) quad(ci - XN - 1, ci - 1, ci, ci - XN, reverse);
    if (changed & 16) quad(ci - stride - 1, ci - stride, ci, ci - 1, reverse);
  }
  return { pos: outPos, nor: outNor, mat: outMat, lit: outLit, count };
}

/*
Self-check from the repository root:

node --input-type=module <<'EOF'
import { W, H } from './src/core/constants.js';
import { B } from './src/data/blocks.js';
import { meshSmooth } from './src/world/smooth.js';
const blocks = new Uint8Array(W * W * H);
const light = new Uint8Array(blocks.length);
const top = new Int16Array(W * W).fill(-1);
const i = (2 * W + 2) * W + 2;
blocks[i] = B.REGOLITH;
top[2 * W + 2] = 2;
const mesh = meshSmooth({ blocks, light, top }, 0, 0);
if (!mesh || mesh.count % 3) throw new Error('smooth mesh self-check failed');
console.log(mesh.count);
EOF
*/
