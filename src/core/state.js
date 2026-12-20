// Global game context shared by all systems (filled in by main.js).
export const G = {
  t: 0,               // seconds since game start (unpaused)
  dayTime: 0.3,       // 0..1 day cycle (0.25 = noon)
  mode: 'loading',    // loading | title | play | cinematic | dead | ending
  paused: false,
  menu: null,         // open UI panel name or null
  flags: new Set(),
  stats: { mined: 0, placed: 0, built: 0, kills: 0, deaths: 0, crafted: 0, startTime: 0, playTime: 0 },
  env: { terra: 0, storm: 0, flare: 0, aurora: 0, rain: 0 },
  settings: { sens: 1, volume: 0.8, music: 0.6, sfx: 0.9, quality: 'auto', invertY: false },
  // A render profile is session state. Never persist its temporary fallback.
  renderBudget: null,
  get renderTier() {
    // Keep a saved high setting intact when running on a less capable device.
    if (this.renderBudget?.hdr === false) return 'low';
    return this.settings.quality==='auto' ? this.renderBudget?.tier??'medium' : this.settings.quality;
  },
  get renderScale() { return this.settings.quality==='auto' ? this.renderBudget?.scale??1 : 1; },
  // systems (assigned in main.js)
  world: null, chunks: null, scene: null, camera: null, renderer: null, post: null, sky: null, water: null,
  particles: null, fx: null, player: null, inv: null, buildings: null, entities: null, events: null,
  terraform: null, quests: null, ui: null, audio: null, input: null, atlas: null, cine: null,
};
export const has = (f) => G.flags.has(f);
export function flag(f) { if (!G.flags.has(f)) { G.flags.add(f); return true; } return false; }
