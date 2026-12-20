import { W, H } from '../core/constants.js';

const PLANE = W * W, SIZE = PLANE * H;
const SHIFT = 9, LENGTH = 1 << SHIFT, MASK = LENGTH - 1;
const DAY = 240, REPEAT = 0x01010101, LAYER = PLANE / 4;

// Outside caves and lamp halos each column is just dark rock below open sky.
// Freeze that boundary during a full relight. Later edits keep the old levels
// until the patch has compared its before/after bytes, even with setRaw().
export class LightField {
  constructor() {
    this.pages = new Array(SIZE / LENGTH).fill(null);
    this.sun = new Uint8Array(PLANE).fill(H);
    this.heights = new Uint32Array(this.sun.buffer);
    this.flat = null;
    this.empty = [];
  }
  reset() {
    this.pages.fill(null);
    this.empty.length = 0;
    this.sun.fill(0);
  }
  get(i) {
    if (this.flat) return this.flat[i];
    const page = this.pages[i >>> SHIFT];
    return page ? page[i & MASK] : i >= this.sun[i % PLANE] * PLANE ? DAY : 0;
  }
  block(i) {
    if (this.flat) return this.flat[i] & 15;
    const page = this.pages[i >>> SHIFT];
    return page ? page[i & MASK] & 15 : 0;
  }
  open(i) {
    // Every supported plane is a multiple of LENGTH. All cells in this
    // page therefore use the same Y and contiguous column indices.
    const start = (i & ~MASK) >>> 2, column = start % LAYER;
    const page = new Uint8Array(LENGTH);
    page.words = new Uint32Array(page.buffer);
    page.changed = 0;
    const h = 0x80808080 + Math.floor(start / LAYER) * REPEAT;
    for (let a = 0; a < page.words.length; a++)
      page.words[a] = (((h - this.heights[column + a]) & 0x80808080) >>> 3) * 15;
    return this.pages[i >>> SHIFT] = page;
  }
  set(i, value) {
    if (this.flat) { this.flat[i] = value; return; }
    const key = i >>> SHIFT, offset = i & MASK;
    let page = this.pages[key];
    if (page && page[offset] === value) return;
    const direct = i >= this.sun[i % PLANE] * PLANE ? DAY : 0;
    if (!page) {
      if (value === direct) return;
      page = this.open(i);
    }
    if (page[offset] === direct) page.changed++;
    else if (value === direct && --page.changed === 0) this.empty.push(key);
    page[offset] = value;
  }
  word(j, y = Math.floor(j / LAYER)) {
    if (this.flat) return this.words[j];
    const i = j * 4, page = this.pages[i >>> SHIFT];
    if (page) return page.words[(i & MASK) >>> 2];
    // Packed height comparisons. The high bit of each byte is set iff
    // y >= cutoff. Neither byte can borrow (H <= 127).
    const h = 0x80808080 + y * REPEAT;
    return ((((h - this.heights[j - y * LAYER]) & 0x80808080) >>> 3) * 15) >>> 0;
  }
  fillWord(j, value) {
    if (this.flat) { this.words[j] = value; return; }
    for (let i = j * 4; i < j * 4 + 4; ++i) this.set(i, value & 255);
  }
  release() {
    // Committing another word can re-use a cleared page. Reclaim it
    // only after the entire patch has been written.
    for (const key of this.empty) if (this.pages[key]?.changed === 0) this.pages[key] = null;
    this.empty.length = 0;
  }
  // A caller requesting the writable Uint8Array keeps it permanently.
  // Its mutations, including through .buffer or .subarray(), stay live.
  materialize() {
    if (!this.flat) {
      const bytes = new Uint8Array(SIZE), words = new Uint32Array(bytes.buffer);
      for (let j = 0; j < words.length; j++) words[j] = this.word(j);
      this.empty.length = 0;
      this.flat = bytes;
      this.words = words;
      this.pages = this.sun = this.heights = null;
    }
    return this.flat;
  }
}

// Mesh tools may pass a plain { blocks, light, top } fixture.
export const lightField = world => world.lighting ?? { get: i => world.light[i] };
