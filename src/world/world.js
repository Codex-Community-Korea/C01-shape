// Voxel world: storage, light, raycast. X/Z wrap around (torus planet).
import { LightField } from './light-field.js';
import { W, H, CS, NC, wrapi } from '../core/constants.js';
import { BLOCKS, B, isOpaque } from '../data/blocks.js';
import { loseSupport } from './trees.js';
import { finishSteps, phase, runSteps } from './terrain-work.js';

const SIZE = W * W * H;
// Each row contains a whole number of four-byte groups. These are views of
// the original voxel buffers, so save indices and per-block reads don't move.
const REPEAT = 0x01010101;
const WORD_BATCH = 16384; // 64 KiB of adjacent voxels
const QUEUE_BATCH = 4096;
const words = bytes => new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const LIGHT_PASS = new Uint8Array(256);  // 1 if light passes through block id
const OPAQUE = new Uint8Array(256);
const SOLID = new Uint8Array(256);
const EMIT = new Uint8Array(256);
for (let i = 0; i < BLOCKS.length; i++) {
  const d = BLOCKS[i]; if (!d) continue;
  OPAQUE[i] = isOpaque(i) ? 1 : 0;
  LIGHT_PASS[i] = OPAQUE[i] ? 0 : 1;
  SOLID[i] = d.solid ? 1 : 0;
  EMIT[i] = d.light || 0;
}
export { OPAQUE, SOLID };

// The common rock, sand, ice and ore mixtures use IDs 1..7. Check the
// palette first, then require all four bytes to be nonzero and below 8.
const darkBase = [1, 2, 3, 4, 5, 6, 7].every(id => OPAQUE[id] && !EMIT[id]);
const darkWord = row => darkBase && !(row & 0xf8f8f8f8) && !((row - REPEAT) & ~row & 0x80808080);

export class World {
  constructor() {
    this.blocks = new Uint8Array(SIZE);
    this.lighting = new LightField(); // high nibble sky, low nibble block
    this.top = new Int16Array(W * W);  // highest non-air y per column (-1 none)
    this.edits = new Map();            // idx -> id (for saving)
    this.dirty = new Set();            // chunk keys needing remesh
    this.growthDirty = new Set();      // subset touched only by natural growth
    this.seeding = false;
    this.editVersion = 0;
    this.queue = new Int32Array(Math.min(SIZE, 262144)); // BFS queue (reused)
    this.listeners = [];
    this.propContacts = new Map();
    this.recordEdits = false;
    this.trees = new Map();
  }
  get light() { return this.lighting.materialize(); }
  idx(x, y, z) { return (y * W + wrapi(z)) * W + wrapi(x); }
  get(x, y, z) {
    if (y < 0) return B.BEDROCK; if (y >= H) return B.AIR;
    return this.blocks[(y * W + wrapi(z)) * W + wrapi(x)];
  }
  solidAt(x, y, z) { return SOLID[this.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1; }
  isSolidId(id) { return SOLID[id] === 1; }
  skyAt(x, y, z) { if (y >= H) return 15; if (y < 0) return 0; return this.lighting.get(this.idx(x, y, z)) >> 4; }
  lightAt(x, y, z) { if (y >= H) return 0xf0; if (y < 0) return 0; return this.lighting.get(this.idx(x, y, z)); }
  surface(x, z) { return this.top[wrapi(z) * W + wrapi(x)]; }
  // highest solid block y in column (skips plants)
  // like groundY, but ignores tree canopies (for walking NPCs)
  floorY(x, z) {
    x = wrapi(Math.floor(x)); z = wrapi(Math.floor(z));
    for (let y = Math.min(H - 1, this.top[z * W + x]); y >= 0; y--) { const id = this.blocks[(y * W + z) * W + x]; if (SOLID[id] && id !== 19 && id !== 20) return y; }
    return 0;
  }
  groundY(x, z) {
    x = wrapi(Math.floor(x)); z = wrapi(Math.floor(z));
    for (let y = Math.min(H - 1, this.top[z * W + x]); y >= 0; y--) if (SOLID[this.blocks[(y * W + z) * W + x]]) return y;
    return 0;
  }

  markDirty(x, z, margin = 5) {
    this.editVersion++;
    // Surface Nets relaxation and normals sample up to five columns away.
    x = wrapi(x); z = wrapi(z);
    const cx1 = Math.floor((x + margin) / CS), cz1 = Math.floor((z + margin) / CS);
    for (let cz = Math.floor((z - margin) / CS); cz <= cz1; cz++)
      for (let cx = Math.floor((x - margin) / CS); cx <= cx1; cx++) {
        const key = ((cz + NC) % NC) * NC + (cx + NC) % NC;
        // A pick or a foundation wins regardless of which edit came first.
        if (!this.seeding) this.growthDirty.delete(key);
        else if (!this.dirty.has(key)) this.growthDirty.add(key);
        this.dirty.add(key);
      }
  }

  // set a block; relight locally and mark chunks dirty
  set(x, y, z, id, opts = {}) {
    if (y < 0 || y >= H) return false;
    x = wrapi(Math.floor(x)); z = wrapi(Math.floor(z)); y = Math.floor(y);
    const i = (y * W + z) * W + x;
    const old = this.blocks[i];
    if (old === id) return false;
    this.blocks[i] = id;
    if (this.recordEdits) this.edits.set(i, id);
    const ci = z * W + x;
    if (id !== B.AIR && y > this.top[ci]) this.top[ci] = y;
    else if (id === B.AIR && y === this.top[ci]) {
      let t = y - 1; while (t >= 0 && this.blocks[(t * W + z) * W + x] === B.AIR) t--; this.top[ci] = t;
    }
    if (this.trees.size) loseSupport(this,ci,y,old,id);
    if (SOLID[old] && !SOLID[id] && BLOCKS[this.blocks[i + W * W]]?.render === 'cross')
      this.setRaw(x, y + 1, z, B.AIR);
    // When a lower piece or its supporting floor is mined, keep every
    // remaining piece in this column and let it settle onto the next floor.
    if (id === B.AIR && this.get(x, y + 1, z) === B.SCRAP) this.dropScrap(x, y + 1, z);
    // An opaque material swap can leave all light values unchanged.
    this.markDirty(x, z);
    if (!opts.noLight) this.relight(x, z, opts.radius || 14);
    for (const l of this.listeners) l(x, y, z, id, old);
    return true;
  }
  // bulk set without per-block relight; call relightArea afterwards
  setRaw(x, y, z, id) {
    if (y < 0 || y >= H) return;
    x = wrapi(Math.floor(x)); z = wrapi(Math.floor(z)); y = Math.floor(y);
    const i = (y * W + z) * W + x;
    const old = this.blocks[i];
    if (old === id) return;
    this.blocks[i] = id;
    if (this.recordEdits) this.edits.set(i, id);
    const ci = z * W + x;
    if (id !== B.AIR && y > this.top[ci]) this.top[ci] = y;
    else if (id === B.AIR && y === this.top[ci]) { let t = y - 1; while (t >= 0 && this.blocks[(t * W + z) * W + x] === B.AIR) t--; this.top[ci] = t; }
    if (this.trees.size) loseSupport(this,ci,y,old,id);
    if (SOLID[old] && !SOLID[id] && BLOCKS[this.blocks[i + W * W]]?.render === 'cross')
      this.setRaw(x, y + 1, z, B.AIR);
    this.markDirty(x, z);
  }

  dropScrap(x, y, z, initial = false) {
    if (this.get(x, y, z) !== B.SCRAP || this.get(x, y - 1, z) === B.SCRAP) return;
    let floor = y, tx = x, tz = z;
    while (floor > 0 && this.get(x, floor - 1, z) === B.AIR) floor--;
    let end = y;
    while (end < H && this.get(x, end, z) === B.SCRAP) end++;
    // The original scatter can place a pile on a one-cell ledge in a
    // cliff. Settle it downhill on an empty patch, never on a saved build
    // or past a wall. Only untouched, generated piles may slide sideways.
    if (initial && floor === y && !this.edits.has(this.idx(x,y,z)) && !this.edits.has(this.idx(x,y-1,z))) {
      const clear = (a,b) => {
        for (let h=y-2; h<end; h++) if (this.get(a,h,b) !== B.AIR) return false;
        return true;
      };
      const land = (a,b) => {
        if (!clear(a,b)) return false;
        let h=y-2;
        while (h>0 && this.get(a,h-1,b) === B.AIR) h--;
        const ground=this.get(a,h-1,b);
        if (h===0 || ground > B.METEORITE || !SOLID[ground]) return false;
        // Leave the entire saved column intact, including mined air in
        // the space an upper piece would occupy.
        for (let i=h-1; i<h+end-y; i++) if (this.edits.has(this.idx(a,i,b))) return false;
        tx=a; tz=b; floor=h;
        return true;
      };
      for (const [dx,dz] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
        const a=wrapi(x+dx), b=wrapi(z+dz);
        if (!clear(a,z) || !clear(x,b)) continue;
        if (land(a,b)) break;
        if (!clear(a,b)) continue;
        // A saved floor can block the base of the cliff. Try one more
        // step along the open edge, with the same wall clearance.
        const ax=wrapi(a+dx), bz=wrapi(b+dz);
        if ((clear(ax,z) && land(ax,b)) || (clear(x,bz) && land(a,bz))) break;
      }
    }
    if (floor === y) return;
    // Move bottom to top. A short fall can overlap the old stack, so always
    // persist both endpoints, including on the first load before play begins.
    for (let from = y, to = floor; from < end; from++, to++) {
      this.setRaw(x, from, z, B.AIR);
      this.setRaw(tx, to, tz, B.SCRAP);
      this.edits.set(this.idx(x, from, z), B.AIR);
      this.edits.set(this.idx(tx, to, tz), B.SCRAP);
      this.propContacts.delete(this.idx(x, from, z));
      this.propContacts.delete(this.idx(tx, to, tz));
    }
  }
  finishTerrain() {
    finishSteps(this._scrapRows());
    this.lightAll();
  }

  finishTerrainAsync(progress) {
    return runSteps(this._finishSteps(), progress);
  }

  *_finishSteps() {
    yield* phase(this._scrapRows(), 0, .16);
    yield* phase(this._lightSteps(0, 0, W, W, true), .16, 1);
  }

  *_scrapRows() {
    // Old impact edits could leave a glowing plant in mid-air. Only saved
    // plants need checking, once the complete column is present and before
    // loose scrap settles or light is propagated.
    for (const [i, id] of this.edits) {
      if (BLOCKS[id]?.render !== 'cross' || this.blocks[i] !== id || i < W * W || SOLID[this.blocks[i - W * W]]) continue;
      this.setRaw(i % W, Math.floor(i / (W * W)), Math.floor(i / W) % W, B.AIR);
      this.edits.set(i, B.AIR);
    }
    // The deterministic generator and old saves use the original coordinates.
    // Apply saved mining edits BEFORE settling debris, or mined scrap respawns.
    // XOR makes each matching byte zero. Check candidate groups in increasing
    // index order so neighbouring piles settle in their original order.
    const ids = words(this.blocks);
    for (let start = 0; start < ids.length; start += WORD_BATCH) {
      const end = Math.min(start + WORD_BATCH, ids.length);
      for (let j = start; j < end; j++) {
        const d = ids[j] ^ (B.SCRAP * REPEAT);
        if (!((d - REPEAT) & ~d & 0x80808080)) continue;
        for (let i = j * 4; i < j * 4 + 4; i++) if (this.blocks[i] === B.SCRAP)
          this.dropScrap(i % W, Math.floor(i / (W * W)), Math.floor(i / W) % W, true);
      }
      yield end / ids.length;
    }
  }

  computeTops() { finishSteps(this._topRows()); }
  computeTopsAsync(progress) { return runSteps(this._topRows(), progress); }

  *_topRows() {
    // Skip the common empty sky above four adjacent columns together.
    const ids = words(this.blocks), stride = W * W;
    for (let z = 0; z < W; z++) {
      for (let j = z * W / 4; j < (z + 1) * W / 4; j++) {
        let upper = H - 1;
        while (upper >= 0 && ids[j + upper * (stride / 4)] === 0) upper--;
        for (let i = j * 4; i < j * 4 + 4; i++) {
          let y = upper;
          while (y >= 0 && this.blocks[i + y * stride] === B.AIR) y--;
          this.top[i] = y;
        }
      }
      yield (z + 1) / W;
    }
  }

  // lighting
  // full relight (after generation)
  lightAll() {
    this._lightRegion(0, 0, W, W, true);
  }
  relight(cx, cz, r) { this._lightRegion(cx - r, cz - r, 2 * r + 1, 2 * r + 1, false); }
  relightArea(x0, z0, x1, z1) { this._lightRegion(x0 - 14, z0 - 14, (x1 - x0) + 29, (z1 - z0) + 29, false); }

  _lightRegion(x0, z0, w, d, full) {
    finishSteps(this._lightSteps(x0, z0, w, d, full));
  }

  *_lightSteps(x0, z0, w, d, full) {
    const blocks = this.blocks, light = this.lighting;
    let q = this.queue;
    const dark = [], lamps = [];
    const stride = W * W;
    const ids = words(blocks), day = 240 * REPEAT;
    // A mixed surface, cave or emitter uses the exact per-voxel rule.
    // Only transparent cells below an obstruction need lateral sky light.
    const resetCell = i => {
      const id = blocks[i];
      const sky = LIGHT_PASS[id] ? (i >= SIZE - stride ? 240 : light.get(i + stride) & 240) : 0;
      light.set(i, sky | EMIT[id]);
      if (!sky && LIGHT_PASS[id]) dark.push(i);
      if (EMIT[id]) lamps.push(i);
    };
    // Each word covers four adjacent X cells, sharing the full-world
    // shortcuts for empty sky and solid, non-emitting rock.
    const resetWord = j => {
      const row = ids[j];
      if (!row && (j >= ids.length - stride / 4 || light.word(j + stride / 4) === day)) {
        light.fillWord(j, day);
        return;
      }
      if (darkWord(row)) {
        light.fillWord(j, 0);
        return;
      }
      for (let i = j * 4 + 3; i >= j * 4; --i) resetCell(i);
    };
    if (w <= 0 || d <= 0) return;
    w = Math.min(w, W); d = Math.min(d, W);
    const first = wrapi(x0), left = first % 4, cols = Math.ceil((left + w) / 4);
    const pitch = cols * 4, plane = pitch * d, bytes = plane * (H + 1);
    // Rebuild into local, word-aligned storage. The current light field
    // remains intact until comparison, so propagation never opens a page.
    if (!full && (this.patchLight?.length ?? 0) < bytes) this.patchLight = new Uint8Array(bytes);
    const patch = full ? null : this.patchLight, packed = full ? null : words(patch);
    const right = left + w - 1, front = wrapi(z0);
    // Local rows start on a four-byte X boundary, including across a seam.
    const blockAt = i => {
      const col = i % plane, x = col % pitch + first - left, z = Math.floor(col / pitch) + front;
      return blocks[Math.floor(i / plane) * stride + (z < W ? z : z - W) * W + (x < W ? x : x - W)];
    };
    const scanPatch = reset => {
      // The spare top plane first supplies open sky, then collects changes
      // across Y. Only the interior of each partial edge word is in bounds.
      packed.fill(reset ? day : 0, plane * H / 4, bytes / 4);
      for (let y = H - 1; y >= 0; --y) for (let a = 0; a < d; ++a) {
        const row = (y * W + wrapi(z0 + a)) * (W / 4);
        let offset = (y * d + a) * cols, x = first >> 2;
        for (let b = 0; b < cols; ++b, ++offset) {
          const j = row + x;
          if (++x === W / 4) x = 0;
          if (reset) {
            const rowIds = ids[j];
            if (!rowIds && packed[offset + plane / 4] === day) { packed[offset] = day; continue; }
            if (darkWord(rowIds)) { packed[offset] = 0; continue; }
            const start = Math.max(0, left - 4 * b), end = Math.min(4, left + w - 4 * b);
            for (let k = start; k < end; k++) {
              const i = offset * 4 + k, id = blocks[j * 4 + k];
              const sky = LIGHT_PASS[id] ? patch[i + plane] & 240 : 0;
              patch[i] = sky | EMIT[id];
              if (!sky && LIGHT_PASS[id]) dark.push(i);
              if (EMIT[id]) lamps.push(i);
            }
          } else {
            const bits = packed[offset] ^ light.word(j, y);
            if (!bits) continue;
            const start = Math.max(0, left - 4 * b), end = Math.min(4, left + w - 4 * b);
            packed[plane * H / 4 + a * cols + b] |= bits;
            for (let k = start; k < end; k++)
              light.set(j * 4 + k, patch[offset * 4 + k]);
          }
        }
      }
    };
    if (full) {
      // First opaque cell from the sky sets the direct sunlight boundary.
      // Only transparent cells below it and emitters need propagation.
      if (!light.flat) light.reset();
      const sun = light.sun, heights = light.heights, layer = stride / 4;
      const scan = (start, end, y) => {
        const base = y * layer, height = y + 1;
        // Raw access, including from a progress callback between batches,
        // keeps a live flat array. Continue resetting it in the same order.
        if (light.flat) {
          for (let k = end - 1; k >= start; --k) resetWord(base + k);
          return;
        }
        for (let k = end - 1; k >= start; --k) {
          const j = base + k, row = ids[j], above = heights[k];
          if (!row && !above) continue;
          if (darkWord(row)) {
            if (!above) heights[k] = height * REPEAT;
            else if ((above - REPEAT) & ~above & 0x80808080)
              for (let col = k * 4; col < k * 4 + 4; col++) if (!sun[col]) sun[col] = height;
            continue;
          }
          for (let a = 3; a >= 0; --a) {
            const i = j * 4 + a, col = k * 4 + a, id = blocks[i];
            if (!LIGHT_PASS[id]) {
              if (!sun[col]) sun[col] = height;
            } else if (sun[col]) dark.push(i);
            if (EMIT[id]) lamps.push(i);
          }
        }
      };
      for (let y = H - 1; y >= 0; y--) for (let end = layer; end > 0; end -= WORD_BATCH) {
        const start = Math.max(0, end - WORD_BATCH);
        scan(start, end, y);
        yield .85 * (ids.length - y * layer - start) / ids.length;
      }
    } else scanPatch(true);
    // Wrap neighbours only along axes that span the entire torus.
    // For shorter axes the exterior contributes through feed() below.
    const xmin = w < W ? left : -1, xmax = w < W ? right : -1;
    const zmin = d < W ? 0 : -1, zmax = d < W ? d - 1 : -1;
    const read = i => full ? light.get(i) : patch[i];
    // Independent queues preserve the opposite nibble of every light byte.
    for (const ch of [4, 0]) {
      let head = 0, tail = 0;
      const push = (i) => {
        q[tail++] = i;
        if (tail === q.length) tail = 0;
        if (tail === head) {
          const bigger = new Int32Array(q.length * 2);
          bigger.set(q.subarray(head));
          bigger.set(q.subarray(0,head), q.length - head);
          head = 0; tail = q.length;
          q = this.queue = bigger;
        }
      };
      const visit = (i, n) => {
        const old = full ? light.get(i) : patch[i];
        if (((old >> ch) & 15) >= n) return;
        // Direct or lateral sky in the freshly reset patch proves this
        // cell passes light. Only dark cells need a world block lookup.
        if (full ? !LIGHT_PASS[blocks[i]] : old < 16 && !LIGHT_PASS[blockAt(i)]) return;
        const v = ch ? (n << 4) | (old & 15) : (old & 240) | n;
        if (full) light.set(i, v); else patch[i] = v;
        if (n > 1) push(i);
      };
      const seeds = ch ? dark : lamps;
      for (let start = 0; start < seeds.length; start += QUEUE_BATCH) {
        const end = Math.min(start + QUEUE_BATCH, seeds.length);
        for (let n = start; n < end; n++) {
          const i = seeds[n];
          if (!ch) {
            // Both channels share one byte. Seed emission only after all
            // sunlight boundaries are known, preserving any lateral sky.
            if (full) light.set(i, light.get(i) | EMIT[blocks[i]]);
            push(i);
            continue;
          }
          const x = i % pitch, z = Math.floor(i / pitch) % d;
          if ((x !== xmin && read(x > left ? i-1 : i+w-1) >= 240) ||
              (x !== xmax && read(x < right ? i+1 : i-w+1) >= 240) ||
              (z !== zmin && read(z ? i-pitch : i+pitch*(d-1)) >= 240) ||
              (z !== zmax && read(z < d-1 ? i+pitch : i-pitch*(d-1)) >= 240)) {
            if (full) light.set(i, light.get(i) | 224); else patch[i] |= 224;
            push(i);
          }
        }
        if (full) yield (ch ? .85 : .93) + .03 * end / seeds.length;
      }
      if (!full) {
        // A fixed exterior can contribute only across the four edges.
        // Start the queue inside, so spreading needs only four comparisons.
        const feed = (i, outside) => {
          for (let y = 0; y < H; ++y, i += plane, outside += stride) {
            if (ch && patch[i] >= 240) continue;
            const level = ch ? light.get(outside) >> 4 : light.block(outside);
            if (level > 1) visit(i, level - 1);
          }
        };
        if (w < W) for (let a = 0; a < d; ++a) {
          const row = wrapi(z0 + a) * W;
          feed(a * pitch + left, row + wrapi(first - 1));
          feed(a * pitch + right, row + wrapi(first + w));
        }
        if (d < W) for (let b = 0; b < w; ++b) {
          const x = wrapi(x0 + b);
          feed(left + b, wrapi(z0 - 1) * W + x);
          feed((d - 1) * pitch + left + b, wrapi(z0 + d) * W + x);
        }
      }
      // Finish each batch before suspending, so a popped light
      // source and all six neighbour updates stay together.
      const spread = (limit = QUEUE_BATCH) => {
        let count = 0;
        while (head !== tail && count < limit) {
          count++;
          const i = q[head++]; if (head >= q.length) head = 0;
          const n = (((full ? light.get(i) : patch[i]) >> ch) & 15) - 1;
          if (n < 1) continue;
          const x = i % pitch, z = Math.floor(i / pitch) % d;
          if (x !== xmax) visit(x < right ? i+1 : i-w+1, n);
          if (x !== xmin) visit(x > left ? i-1 : i+w-1, n);
          if (i < (H - 1) * plane) visit(i + plane, n);
          if (i >= plane) visit(i - plane, n);
          if (z !== zmax) visit(z < d - 1 ? i+pitch : i-pitch*(d-1), n);
          if (z !== zmin) visit(z ? i-pitch : i+pitch*(d-1), n);
        }
        return count;
      };
      if (!full && !ch && tail) {
        // Dim boundary light often overlaps a brighter lamp. Drain one
        // brightness at a time so lower levels never spread ahead of it.
        const sources = [];
        for (let a = 0; a < tail; a++) {
          const i = q[a];
          (sources[patch[i] & 15] ??= []).push(i);
        }
        tail = 0;
        for (let level = 15; level > 1; --level) {
          // A brighter source may already have overtaken this seed.
          if (sources[level]) for (const i of sources[level])
            if ((patch[i] & 15) === level) push(i);
          spread(tail >= head ? tail - head : tail - head + q.length);
        }
        continue;
      }
      // The queue can grow. Its initial size gives a monotone work estimate.
      const initial = tail;
      let visited = 0;
      while (head !== tail) {
        visited += spread();
        if (full) yield (ch ? .88 : .96) + (ch ? .05 : .04) * visited / (visited + initial);
      }
    }
    if (full) {
      this.editVersion++;
      this.growthDirty.clear();
      for (let k = 0; k < NC * NC; k++) this.dirty.add(k);
      return;
    }
    // Most relit columns are identical. A crystal link may sample light
    // one cell beyond its neighbouring stem, including across either seam.
    scanPatch(false);
    light.release();
    for (let a = 0; a < d; ++a) for (let b = 0; b < w; ++b) {
      if (patch[H * plane + a * pitch + left + b]) this.markDirty(wrapi(x0 + b), wrapi(z0 + a), 2);
    }
  }

  // raycast (Amanatides & Woo) in unbounded coordinates
  // filter(id) -> true to stop on that block. Returns {x,y,z,nx,ny,nz,id,dist}
  raycast(ox, oy, oz, dx, dy, dz, maxDist, filter = (id) => id !== B.AIR) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx > 0 ? (x + 1 - ox) * tdx : dx < 0 ? (ox - x) * tdx : Infinity;
    let tmy = dy > 0 ? (y + 1 - oy) * tdy : dy < 0 ? (oy - y) * tdy : Infinity;
    let tmz = dz > 0 ? (z + 1 - oz) * tdz : dz < 0 ? (oz - z) * tdz : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let n = 0; n < 512; n++) {
      if (y >= 0 && y < H) {
        const id = this.get(x, y, z);
        if (filter(id)) return { x, y, z, nx, ny, nz, id, dist: t };
      } else if (y < 0) return { x, y, z, nx, ny, nz, id: B.BEDROCK, dist: t };
      if (tmx < tmy && tmx < tmz) { if (tmx > maxDist) break; x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (tmy < tmz) { if (tmy > maxDist) break; y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
      else { if (tmz > maxDist) break; z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }
}
