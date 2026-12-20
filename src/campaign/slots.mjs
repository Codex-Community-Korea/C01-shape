// Adapted from C01 openai_game/src/campaign/save.mjs. Keep its alternating
// generations, corruption checks and stale-tab guard, with STARFALL payloads
// validated by game/save.js. Neither predecessor's slots are read or changed.
export const PREFIX = 'shape.c01.';
const savePrefix = PREFIX + 'save.';
export const SAVE_KEY = savePrefix + 'v1';
export const atlasKey = width => savePrefix + 'planet.' + width;

function names(key) {
  if (!key.startsWith(savePrefix)) throw new Error('Unexpected save namespace');
  return [key + '.0', key + '.1'];
}

// Include damaged slots so the title asks before starting a new journey.
export function hasSlot(key) {
  try { return names(key).some(name => localStorage.getItem(name) != null); }
  catch { return false; }
}

// Bind the checksum to the layout as well as to the whole saved state.
function checksum(key, {sequence, revision, state}) {
  const text = JSON.stringify([key, sequence, revision, state]);
  let value = 0;
  for (let i = 0; i < text.length; i++) value = (Math.imul(value, 31) + text.charCodeAt(i)) >>> 0;
  return value;
}

export function readSlots(key) {
  const raw = names(key).map(name => localStorage.getItem(name));
  const records = [];
  raw.forEach((text, slot) => {
    if (text == null) return;
    try {
      const record = JSON.parse(text);
      if (record?.version !== 1 || !Number.isSafeInteger(record.sequence) || record.sequence < 1 ||
          typeof record.revision !== 'string' || !record.revision || !record.state ||
          record.check !== checksum(key, record)) return;
      records.push({ slot, sequence: record.sequence, state: record.state });
    } catch { /* The other generation can still be playable. */ }
  });
  records.sort((a, b) => b.sequence - a.sequence);
  // Only keep the raw pair in the long-lived snapshot, not decoded world data.
  const snapshot = { key, raw, sequence: records[0]?.sequence ?? 0, selected: records[0]?.slot ?? 1 };
  return { snapshot, records };
}

export function unchanged(snapshot) {
  return names(snapshot.key).every((name, i) => localStorage.getItem(name) === snapshot.raw[i]);
}

export function writeSlot(snapshot, state) {
  const {key, selected} = snapshot;
  const sequence = snapshot.sequence + 1;
  if (!Number.isSafeInteger(sequence)) return false;
  const revision = globalThis.crypto?.randomUUID?.() ?? (Date.now() + '-' + Math.random());
  const record = { version: 1, sequence, revision, state };
  record.check = checksum(key, record);
  const raw = JSON.stringify(record);
  // Finish the large serialization before checking the observed pair.
  const slot = 1 - selected, name = names(key)[slot];
  if (!unchanged(snapshot)) return false;
  localStorage.setItem(name, raw);
  if (localStorage.getItem(name) !== raw) return false;
  snapshot.raw[slot] = raw;
  snapshot.sequence = sequence;
  snapshot.selected = slot;
  return true;
}

export function clearSlots(snapshot) {
  const keys = names(snapshot.key);
  // Keep the last playable save if storage denies a deletion mid-way.
  for (const slot of [1 - snapshot.selected, snapshot.selected]) {
    if (!unchanged(snapshot)) return false;
    localStorage.removeItem(keys[slot]);
    if (localStorage.getItem(keys[slot]) != null) return false;
    snapshot.raw[slot] = null;
  }
  snapshot.sequence = 0;
  snapshot.selected = 1;
  return true;
}
