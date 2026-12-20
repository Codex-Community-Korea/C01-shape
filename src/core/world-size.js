import { demoId } from '../campaign/field-demo.mjs';
import { resolveCheckpoint, returnStage } from './test-stages.js';
import { PREFIX, SAVE_KEY, atlasKey, hasSlot, readSlots } from '../campaign/slots.mjs';
export { SAVE_KEY, atlasKey };

// Width is fixed before allocating world buffers and compiling shaders.
export const SURVEY_WIDTH = 192;
export const PLANET_WIDTH = 288;
export const LARGE_WIDTHS = [384, 768, 1536];
export const DEFAULT_WIDTH = 1536;
const WIDTHS = [SURVEY_WIDTH, PLANET_WIDTH, ...LARGE_WIDTHS];
const NEXT = PREFIX + 'new-world';

export const planetKey = width => atlasKey(width) + (width > PLANET_WIDTH ? '.pioneer' : '');
export const wildKey = width => atlasKey(width) + (width > PLANET_WIDTH ? '.wild' : '');

export function savedWidth(save) {
  if (save?.v === 1 && (save.worldSize === undefined || save.worldSize === SURVEY_WIDTH))
    return SURVEY_WIDTH;
  if (save?.v === 2 && save.worldSize === PLANET_WIDTH) return PLANET_WIDTH;
  if (save?.v === 3 && LARGE_WIDTHS.includes(save.worldSize)) return save.worldSize;
  return null;
}

function chooseWorld() {
  const browser = typeof window !== 'undefined';
  const params = browser ? new URLSearchParams(location.search) : null;
  // Demo links never inspect, switch or replace a campaign slot.
  if (browser && demoId(params)) return {
    width: PLANET_WIDTH, key: planetKey(PLANET_WIDTH), explicit: true, readOnly: true,
  };
  const requested = browser ? params.get('planet') : globalThis.process?.env?.STARFALL_WIDTH;
  const layout = browser ? params.get('layout') : globalThis.process?.env?.STARFALL_LAYOUT;
  const explicit = WIDTHS.find(width => String(width) === requested);
  // A comparison URL never overwrites an official campaign, even on 192/288.
  if (explicit) return { width: explicit, key: (layout==='atlas'?atlasKey:layout==='wild'?wildKey:planetKey)(explicit), explicit: true };
  const fresh = { width: DEFAULT_WIDTH, key: planetKey(DEFAULT_WIDTH) };
  if (!browser || resolveCheckpoint(params.get('test')) || returnStage(params.get('stage'))) return fresh;
  let pending;
  try {
    pending = sessionStorage.getItem(NEXT);
    if (pending != null) sessionStorage.removeItem(NEXT);
  } catch { /* private windows may disallow session storage */ }
  if (pending === 'new' || pending === 'classic') return { ...fresh, pending };
  try {
    if (requested !== 'legacy') {
      if (layout==='pioneer' || (!layout && hasSlot(fresh.key))) return fresh;
      const prior=wildKey(DEFAULT_WIDTH);
      if(layout==='wild'||(!layout&&hasSlot(prior)))return {width:DEFAULT_WIDTH,key:prior};
      const key=atlasKey(DEFAULT_WIDTH);
      if (layout==='atlas' || hasSlot(key)) return {width:DEFAULT_WIDTH,key};
    }
    for (const {state} of readSlots(SAVE_KEY).records) {
      const width = savedWidth(state);
      if (width === SURVEY_WIDTH || width === PLANET_WIDTH) return { width, key: SAVE_KEY };
    }
  } catch { /* no usable campaign */ }
  return fresh;
}

export const planet = chooseWorld();
// Keep the original deterministic terrain beneath existing edits and bases.
planet.pioneer = planet.width > PLANET_WIDTH && planet.key === planetKey(planet.width);
planet.wild = planet.pioneer || (planet.width > PLANET_WIDTH && planet.key === wildKey(planet.width));
planet.protectedSlot = !planet.explicit && !planet.pioneer;
planet.layout = planet.pioneer ? 'pioneer-1' : planet.wild ? 'wild-1' : undefined;

// A new campaign from the official slot needs larger buffers. Reloading
// without a pending action returns to the original title on hangar cancel.
export function restartOnLargerPlanet(mode) {
  if (!planet.protectedSlot || (mode !== 'new' && mode !== 'classic')) return false;
  try {
    sessionStorage.setItem(NEXT, mode);
    location.reload();
    return true;
  } catch {
    // If private browsing blocks session storage, keep the official slot read-only.
    planet.readOnly = true;
    return false;
  }
}
