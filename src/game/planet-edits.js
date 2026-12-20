// Surface modifications only. The deterministic base terrain is regenerated.
import { W, H, CS, NC, SEED } from '../core/constants.js';
import { SURVEY_WIDTH, PLANET_WIDTH, planet, savedWidth } from '../core/world-size.js';
import { BLOCKS } from '../data/blocks.js';
import { finishSteps } from '../world/terrain-work.js';

const VERSION = W === SURVEY_WIDTH ? 1 : W === PLANET_WIDTH ? 2 : 3;
const CHUNK_VOLUME = CS * CS * H;
const chunkOf = idx => Math.floor((Math.floor(idx / W) % W) / CS) * NC + Math.floor((idx % W) / CS);

function validate(index, block) {
  if (!Number.isInteger(index) || index < 0 || index >= W * W * H ||
      !Number.isInteger(block) || !BLOCKS[block]) throw new Error('Invalid terrain edit');
}

// Official v1/2: uint24 LE + uint8. New v3: uint32 LE + uint8.
// Each chunk can be decoded independently without changing the linear voxel index.
function pack(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  // Limit argument count on older engines. Only the last batch may need
  // padding, so keep every other batch a multiple of three bytes.
  const batch = 3 * 8192;
  let encoded = '';
  for (let k = 0; k < bytes.length; k += batch)
    encoded += btoa(String.fromCharCode.apply(null, bytes.subarray(k, k + batch)));
  return encoded;
}

export function encodeTerrain(edits) {
  const header = { v: VERSION, worldSize: W };
  if (VERSION < 3) {
    const bytes = new Uint8Array(edits.size * 4);
    let pos = 0;
    edits.forEach((id, idx) => {
      validate(idx, id);
      bytes[pos++] = idx;
      bytes[pos++] = idx >>> 8;
      bytes[pos++] = idx >>> 16;
      bytes[pos++] = id;
    });
    return { ...header, edits: pack(bytes) };
  }

  // Count in first-seen order, then write directly to each chunk's final
  // byte buffer. Avoid growing and copying arrays of five numbers per edit.
  const groups = new Map();
  edits.forEach((id, idx) => {
    validate(idx, id);
    const key = chunkOf(idx);
    let group = groups.get(key);
    if (!group) {
      group = { size: 0, pos: 0, bytes: null };
      groups.set(key, group);
    }
    group.size += 5;
  });
  for (const group of groups.values()) group.bytes = new Uint8Array(group.size);
  edits.forEach((id, idx) => {
    const group = groups.get(chunkOf(idx));
    const bytes = group.bytes;
    bytes[group.pos++] = idx;
    bytes[group.pos++] = idx >>> 8;
    bytes[group.pos++] = idx >>> 16;
    bytes[group.pos++] = idx >>> 24;
    bytes[group.pos++] = id;
  });
  return {
    ...header, ...(planet.wild ? {layout:planet.layout} : {}), seed: SEED, worldHeight: H, chunkSize: CS, editCount: edits.size,
    edits: Array.from(groups, ([key, group]) => [key, pack(group.bytes)]),
  };
}

// Decode into scratch storage. A bad final chunk cannot partially change the world.
export function decodeTerrain(save) {
  return finishSteps(decodeTerrainSteps(save));
}

export function* decodeTerrainSteps(save) {
  if (savedWidth(save) !== W) throw new Error('Planet width mismatch');
  const out = new Map();
  function* unpack(str, key, from, to) {
    const stride = key == null ? 4 : 5;
    if (typeof str !== 'string') throw new Error('Invalid terrain payload');
    const s = atob(str);
    if (s.length % stride) throw new Error('Truncated terrain edits');
    if (key != null && (!s.length || s.length > CHUNK_VOLUME * stride)) throw new Error('Invalid chunk size');
    // Legacy saves store a whole planet in one string. Bound the work
    // between yields there as well as within a dense v3 chunk.
    const batch = stride * 4096;
    for (let start = 0; start < s.length; start += batch) {
      const end = Math.min(start + batch, s.length);
      for (let i = start; i < end; i += stride) {
        let idx = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8) | (s.charCodeAt(i + 2) << 16);
        if (stride === 5) idx += s.charCodeAt(i + 3) * 0x1000000;
        const id = s.charCodeAt(i + stride - 1);
        validate(idx, id);
        if (out.has(idx) || (key != null && chunkOf(idx) !== key)) throw new Error('Misplaced terrain edit');
        out.set(idx, id);
      }
      yield from + (to - from) * end / s.length;
    }
  }
  if (save.v < 3) {
    yield* unpack(save.edits, null, 0, 1);
    return out;
  }
  if (save.layout !== planet.layout) throw new Error('Planet layout mismatch');
  if (save.seed !== SEED || save.worldHeight !== H || save.chunkSize !== CS ||
      !Array.isArray(save.edits) || save.edits.length > NC * NC) throw new Error('Incompatible terrain');
  const seen = new Set();
  const count = save.edits.length;
  for (let i = 0; i < count; i++) {
    const group = save.edits[i];
    if (!Array.isArray(group) || group.length !== 2) throw new Error('Invalid terrain chunk');
    const [key, str] = group;
    if (!Number.isInteger(key) || key < 0 || key >= NC * NC || seen.has(key)) throw new Error('Invalid chunk index');
    seen.add(key);
    yield* unpack(str, key, i / count, (i + 1) / count);
  }
  if (out.size !== save.editCount) throw new Error('Terrain edit count mismatch');
  return out;
}
