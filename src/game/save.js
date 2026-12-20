// localStorage save / load. World is stored as a compact list of edits over the deterministic generator.
import { saveTrees, restoreTrees } from '../world/trees.js';
import { G, flag, has } from '../core/state.js';
import { W, H, wrapf, clamp } from '../core/constants.js';
import { encodeTerrain, decodeTerrainSteps } from './planet-edits.js';
import { finishSteps, phase, runSteps } from '../world/terrain-work.js';
import { ships } from '../orbit/ships.js';
import { SHIP_FUEL, ITEMS, BUILDINGS } from '../data/content.js';
import { MODULES } from '../orbit/breakout.mjs';
import { Rally } from './rally.js';
import { validFarm } from './farming.js';
import { restoreBoard } from './water-board.js';
import { CHAPTERS } from './quests.js';
import { planet, planetKey, DEFAULT_WIDTH } from '../core/world-size.js';
import { underWater, waterDepth } from './immersion.js';
import { WATER_FINAL } from '../world/worldgen.js';
import { COMET_DURATION, FLARE } from './events.js';

import { PREFIX, hasSlot, readSlots, unchanged, writeSlot, clearSlots } from '../campaign/slots.mjs';

const KEY = planet.key;
const SKEY = PREFIX + 'settings';

// A paused tab can outlive another tab's entire campaign. Only overwrite
// the exact slot loaded or last written by this world, even on beforeunload.
const snapshots = new WeakMap();
const triple = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const finite = (obj, keys) => keys.every(k => Number.isFinite(obj?.[k]));
// The serializer wraps horizontal coordinates. Leave room for airborne saves
// while keeping the collision grid's integer increments representable.
const position = (x,y,z) => x >= 0 && x < W && z >= 0 && z < W && Math.abs(y) < Number.MAX_SAFE_INTEGER - H;
const counts = bag => bag && typeof bag === 'object' && !Array.isArray(bag) &&
  Object.values(bag).every(n => Number.isSafeInteger(n) && n >= 0);

const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
function validClimate({ terra, weather }) {
  if (!Array.isArray(terra?.m) || !['pressure','temp','water','bio'].every(k => within(terra.s?.[k], 0, 100))) return false;
  if (terra.level !== undefined && !within(terra.level, -10, WATER_FINAL)) return false;
  if (terra.visual !== undefined && !within(terra.visual, 0, 1)) return false;
  if (terra.greenT !== undefined && !within(terra.greenT, 0, .45)) return false;
  if (terra.pulse !== undefined && (!Number.isSafeInteger(terra.pulse) || terra.pulse < 0)) return false;
  if (weather === undefined) return true; // Older slots have no weather clocks.
  if (!weather || Object.getPrototypeOf(weather) !== Object.prototype) return false;
  const { stormDelay, storm, rain, steam, flare, flareAurora } = weather;
  // Older weather records predate the one-time flare and its afterglow.
  if (flare != null && (Object.getPrototypeOf(flare) !== Object.prototype ||
    flare.warn !== FLARE.warn || flare.dur !== FLARE.dur ||
    !Number.isFinite(flare.t) || flare.t < 0 || flare.t >= flare.warn + flare.dur)) return false;
  if (flareAurora !== undefined && !within(flareAurora, 0, flare ? 0 : 1)) return false;
  const active = (s, max) => s === null || (within(s?.dur, 0, max) && within(s.t, 0, s.dur) && s.t < s.dur);
  if (!active(rain, 55) || !active(storm, 70)) return false;
  if (storm ? stormDelay !== 0 : stormDelay !== null && !within(stormDelay, 0, 14)) return false;
  return steam === null || (finite(steam, ['x','y','z','t']) && position(steam.x, steam.y, steam.z) &&
    within(steam.y, 0, H) && steam.t >= 0 && steam.t < 40);
}

function cometBeacon(c, list) {
  return c.beacon && list.find(b => b.type === 'comet' && !b.used && b.x0 === c.beacon.x0 && b.z0 === c.beacon.z0);
}

function validComet({ comet: c, buildings }) {
  if (c === undefined) return true;
  if (!Number.isFinite(c?.t) || c.t < 0 || c.t >= COMET_DURATION || !Number.isInteger(c.ty) || c.ty < 1 || c.ty > H) return false;
  return c.beacon === null || (finite(c.beacon, ['x0','z0']) && position(c.beacon.x0, c.ty, c.beacon.z0) &&
    !!cometBeacon(c, buildings.list));
}

function validBuilding(b) {
  if (typeof b?.type !== 'string' || !Object.hasOwn(BUILDINGS, b.type) || !finite(b, ['x0','z0','y'])) return false;
  if ('build' in b && (!Object.hasOwn(b, 'build') || !within(b.build, 0, 1))) return false;
  if (!('timers' in b)) return true; // Older slots have no production progress.
  const { prod, use } = BUILDINGS[b.type], timers = b.timers;
  if (!prod || !Object.hasOwn(b, 'timers') || !timers || Object.getPrototypeOf(timers) !== Object.prototype) return false;
  return Object.entries(timers).every(([key, elapsed]) => {
    if (!Object.hasOwn(prod, key) || !Number.isFinite(elapsed) || elapsed < 0) return false;
    const interval = prod[key][1];
    // A refinery can reach the exact interval while waiting for water.
    return elapsed < interval || (!!use && elapsed === interval);
  });
}

// Check before preparing a ship or mutating the generated world. Leave incompatible saves on disk.
function canResume(d) {
  if (!finite(d, ['t','dayTime'])) return false;
  if (!finite(d.player, ['x','y','z','yaw','hp','o2']) || !Array.isArray(d.flags)) return false;
  if (!position(d.player.x,d.player.y,d.player.z)) return false;
  if (d.player.boarding !== undefined && typeof d.player.boarding !== 'boolean') return false;
  if (!validFarm(d.farm) || !validClimate(d)) return false;
  if (!Array.isArray(d.buildings?.list) || !d.buildings.list.every(validBuilding)) return false;
  if (!validComet(d)) return false;
  if (!counts(d.inv?.items) || (d.inv.collected != null && !counts(d.inv.collected))) return false;
  const bar = d.inv.hotbar;
  if (bar && (!Array.isArray(bar) || bar.length !== 9 || bar.some(k => k != null && !Object.hasOwn(ITEMS,k)))) return false;
  if (d.play && !Array.isArray(d.play.got)) return false;
  if (d.crates != null && (!Array.isArray(d.crates) || d.crates.some(c =>
    !finite(c,['x','z']) || !counts(c.loot)))) return false;
  // Housing admits 16 residents plus the chapter's one-off four-person pod.
  if (d.colonists != null && (!Number.isInteger(d.colonists) || d.colonists < 0 || d.colonists > 20)) return false;
  const f = d.flight, rover = d.expedition;
  if (f && (!Number.isInteger(f.shipIndex) || !ships[f.shipIndex] ||
    !finite(f,['time','speed','gates']) || (f.direction != null && !triple(f.direction)))) return false;
  if (rover?.pos != null && (!triple(rover.pos) || !position(...rover.pos))) return false;
  if (rover?.relays != null && (!Array.isArray(rover.relays) || rover.relays.length > 8 ||
    rover.relays.some(r => !finite(r,['x','z'])))) return false;
  if (d.rally) {
    const r=d.rally;
    if(!f || !Number.isSafeInteger(r.tries) || r.tries<0 || typeof r.repaired!=='boolean' ||
      (r.tries>0&&!r.repaired) || !r.levels || typeof r.levels!=='object')return false;
    if(Object.keys(r.levels).some(k=>!MODULES.some(m=>m.id===k)))return false;
    for(const m of MODULES){
      const level=r.levels[m.id]??0;
      if(!Number.isInteger(level)||level<0||level>m.cost.length||(!r.repaired&&level))return false;
    }
    if(r.track!=null&&!MODULES.some(m=>m.id===r.track))return false;
    if(r.record!=null&&(!Number.isFinite(r.record)||r.record<=0))return false;
    if(r.last?.aligned!=null && (!Number.isInteger(r.last.aligned)||r.last.aligned<0||r.last.aligned>r.last.gates))return false;
    return !r.last || finite(r.last,['gates','score']);
  }
  return Number.isInteger(d.quests?.si) && Number.isInteger(d.quests.ci) && !!CHAPTERS[d.quests.ci];
}

function* readSlot() {
  if (G.testMode) return null;
  try {
    const {snapshot, records} = readSlots(KEY);
    if (G.world && !snapshots.has(G.world)) snapshots.set(G.world, snapshot);
    for (const {state, slot} of records) {
      try {
        if (!canResume(state)) continue;
        yield* decodeTerrainSteps(state);
        // A checksum alone cannot certify the world. Protect the generation
        // that passed the game and terrain checks on the next autosave.
        snapshot.selected = slot;
        return state;
      } catch { /* Attempt the older generation on invalid terrain. */ }
    }
    return null;
  } catch { return null; }
}

// Validate all the edits before the first write, even when the caller
// supplies a save directly or changes one after read(). Keep insertion order.
function* applyEdits(world, d) {
  const edits = yield* phase(decodeTerrainSteps(d), 0, .65);
  let written = 0;
  for (const [idx, id] of edits) {
    world.blocks[idx] = id;
    world.edits.set(idx, id);
    if (++written % 4096 === 0) yield .65 + .35 * written / edits.size;
  }
}

function* restoreWorld(world, d) {
  yield* phase(applyEdits(world, d), 0, .12);
  yield* phase(world._topRows(), .12, .26);
  restoreTrees(world,d.trees);
  yield* phase(world._finishSteps(), .26, 1);
}

export const Save = {
  key: KEY,
  has({ newCampaign = false } = {}) {
    if (G.testMode) return false;
    // Starting from an old layout switches slots before the hangar opens.
    return hasSlot(KEY) || (newCampaign && planet.protectedSlot && hasSlot(planetKey(DEFAULT_WIDTH)));
  },
  clear() {
    if (G.testMode || G.noSave || planet.readOnly) return;
    try {
      const snapshot = snapshots.get(G.world);
      if (snapshot) clearSlots(snapshot);
    } catch { /* ignore */ }
  },
  get stale() {
    const snapshot = snapshots.get(G.world);
    try { return !!snapshot && !unchanged(snapshot); } catch { return false; }
  },
  save() {
    if (G.mode !== 'play' && G.mode !== 'cinematic') return false;
    if (has('launched') || planet.readOnly || G.testMode || G.noSave || (G.player && G.player.dead)) return false;
    try {
      const P = G.player;
      const d = {
        ...(planet.pioneer ? {survey:G.routeAtlas?.survey?.serialize() ?? G.surveySave} : {}),
        ...encodeTerrain(G.world.edits), hasPass:G.world.hasPass, flight: G.flight, t: G.t, dayTime: G.dayTime, flags: [...G.flags], stats: G.stats,
        trees:saveTrees(G.world), farm:G.buildings.farm?.save(),
        weather: G.events?.serializeWeather?.(),
        comet: G.events?.serializeComet?.(),
        rally:G.rally?.serialize(), expedition:G.expedition?.serialize(), inv: G.inv.serialize(),
        buildings: G.buildings.serialize(), terra: G.terraform.serialize(), play: G.play ? G.play.serialize() : null, fate: G.fate ? G.fate.serialize() : null, quests: G.quests.serialize(), qv: 3, qactive: G.quests.active,
        // Mining removes the block immediately. Save the yield while its
        // pickup animation is still travelling to the backpack.
        pickups: G.entities.drops?.map(({item,n})=>({item,n})),
        colonists: G.entities.colonists.length,
        // Keep the floor beneath a bridge. In-flight drops and older slots
        // still resume on the first surface from above.
        crates: G.entities.crates.map(c => ({
          x: c.x, z: c.z, loot: c.loot, id: c.id, landedY: c.landed ? c.gy : undefined,
        })),
        player: { x: wrapf(P.p.x), y: P.p.y, z: wrapf(P.p.z), yaw: P.yaw, pitch: P.pitch,
          ...(P.boarding && { boarding:true }),
          camMode: P.camMode, bodyYaw: P.bodyYaw, jet: P.jet, hp: P.hp, o2: P.o2 },
      };
      if (!canResume(d)) return false;
      const snapshot = snapshots.get(G.world);
      return !!snapshot && writeSlot(snapshot, d);
    } catch (e) { console.warn('save failed', e); return false; }
  },
  read() { return finishSteps(readSlot()); },
  readAsync(progress) { return runSteps(readSlot(), progress); },
  // apply world-level state; called after generation but before meshing
  applyWorld(d) {
    const w = G.world;
    finishSteps(applyEdits(w, d));
    w.computeTops(); restoreTrees(w,d.trees); w.finishTerrain();
  },
  applyWorldAsync(d, progress) {
    return runSteps(restoreWorld(G.world, d), progress);
  },
  // apply everything else; called once systems exist
  applyGame(d) {
    if (!validFarm(d.farm)) throw new Error('Invalid saved farm');
    if (!validClimate(d)) throw new Error('Invalid saved climate');
    if (!d.buildings.list.every(validBuilding)) throw new Error('Invalid saved building');
    if (!validComet(d)) throw new Error('Invalid saved comet');
    G.t = d.t; G.dayTime = d.dayTime;
    G.flags = new Set(d.flags);
    if(planet.pioneer) G.surveySave=d.survey;
    Object.assign(G.stats, d.stats);
    if(!G.stats.playTime && d.t>0) G.stats.playTime=d.t+(d.flight?.time||0);
    G.quests.active = false;
    const bag = structuredClone(d.inv);
    G.inv.load(bag);
    for (const f of ['jetpack', 'drill2', 'o2tank', 'blaster', 'drill3', 'blaster2', 'armor', 'jet2']) if (has(f)) G.inv.onUpgrade(f);
    if(Array.isArray(d.pickups))for(const drop of d.pickups){
      if(typeof drop?.item==='string' && Object.hasOwn(ITEMS,drop.item) &&
          Number.isSafeInteger(drop.n) && drop.n>0) G.inv.add(drop.item,drop.n,{silent:true});
    }
    G.terraform.load(d.terra);
    G.buildings.farm?.load(d.farm);
    G.events?.loadWeather?.(d.weather);
    if (G.play) G.play.load(d.play);
    if (G.fate) G.fate.load(d.fate);
    for (const b of d.buildings.list) {
      const nb = G.buildings.place(b.type, b.x0, b.z0, b.rot, { y: b.y, restore: true, instant: true, build: b.build, panel: b.panel, silent: true });
      nb.hp = b.hp; nb.damaged = b.damaged; nb.used = b.used;
      if (b.timers) nb.timers = { ...b.timers };
    }
    Object.assign(G.buildings.ship, d.buildings.ship); G.buildings.ship.fuel=Math.min(G.buildings.ship.fuel,SHIP_FUEL); G.buildings.power.stored = d.buildings.stored || 0;
    const hab = G.buildings.get('hab');
    for (const c of d.crates || []) G.entities.dropCrate(c.x, c.z, c.loot, { id: c.id, landed: true, landedY: c.landedY });
    if (d.colonists) G.entities.populateBase(d.colonists,hab);
    const p = d.player, pilot = G.player;
    pilot.spawnAt(p.x, p.y, p.z);
    G.buildings.restoreSolarClearance?.(d.expedition);
    pilot.yaw = p.yaw;
    pilot.bodyYaw = Number.isFinite(p.bodyYaw) ? p.bodyYaw : p.yaw;
    if (Number.isFinite(p.pitch)) pilot.pitch = clamp(p.pitch, -1.35, 1.25);
    if ([0,1,2].includes(p.camMode)) pilot.camMode = p.camMode;
    if (Number.isFinite(p.jet)) pilot.jet = Math.max(0, p.jet);
    pilot.hp = p.hp; pilot.o2 = p.o2;
    if (p.boarding && !d.expedition?.riding) restoreBoard(pilot, G.world, G.water?.level);
    const diving = underWater(waterDepth(pilot.p.y, G.water?.level));
    pilot.checkResume = (d.flight || diving) && !G.testMode && !G.noSave ? 3 : 0;
    G.player.helmetPopped = has('breathable') && !has('first_breath_pending');
    if (d.comet) G.events.spawnComet(cometBeacon(d.comet, G.buildings.list), d.comet);
    if(d.rally){G.rally=new Rally(d.rally);G.rally.start();return;}
    // A kill can be saved before the delayed core pickup. Allow another
    // encounter then, but keep credit for a held or already installed core.
    if (G.inv.count('starcore') || G.buildings.ship.nav) G.inv.collected.starcore ||= 1;
    G.events.bossStarted = G.inv.collected.starcore > 0;
    // quests
    const q = d.quests; const Q = G.quests;
    if (!d.qv && q && q.si >= 0) {
      // Map unnumbered quest saves to the matching construction objectives.
      const remap = { 0: (s) => (s >= 2 ? s + 1 : s), 1: (s) => (s <= 2 ? s : s <= 5 ? 3 : s - 2), 3: (s) => (s <= 3 ? s : s <= 5 ? 4 : s - 1) };
      if (remap[q.ci]) q.si = remap[q.ci](q.si);
      if (q.ci > 0 || q.si >= 3) { flag('thrusters'); flag('geyser_ride'); }
    }
    if ((d.qv || 1) < 3 && q && q.si >= 0) {
      // Account for the scrap tutorial and both drill upgrades.
      const remap = { 0: (s) => (s === 0 ? 0 : s === 1 ? 3 : s + 4), 1: (s) => (s <= 7 ? s : s + 1), 4: (s) => (s === 0 ? 0 : s + 1) };
      if (remap[q.ci]) q.si = remap[q.ci](q.si);
      flag('thrusters');
      if (q.ci >= 2) flag('drill2');
      if (q.ci >= 4 && q.si > 1) flag('drill3');
    }
    const ch = CHAPTERS[q.ci];
    if (!ch) return;
    if (!d.qactive && q.si >= ch.steps.length) { if (q.ci + 1 < CHAPTERS.length) Q.startChapter(q.ci + 1, { keepTime: true }); }
    else if (q.si < 0) Q.startChapter(q.ci, { keepTime: true });
    else { Q.ci = q.ci; Q.si = q.si - 1; Q.c = q.c || {}; Q.active = true; flag(ch.key); Q.next(); }
  },
  loadSettings() {
    if (G.testMode) return;
    try {
      const s = JSON.parse(localStorage.getItem(SKEY));
      if (!s) return;
      if (Number.isFinite(s.sens)) G.settings.sens = clamp(s.sens, 0.3, 2.5);
      for (const k of ['music','sfx','volume']) if (Number.isFinite(s[k])) G.settings[k] = clamp(s[k], 0, 1);
      if (['auto','low','medium','high'].includes(s.quality)) G.settings.quality = s.quality;
      if (typeof s.invertY === 'boolean') G.settings.invertY = s.invertY;
    } catch { /* Local storage may be disabled. */ }
  },
  saveSettings() { if (G.testMode) return; try { localStorage.setItem(SKEY, JSON.stringify(G.settings)); } catch { /* ignore */ } },
};
export { W };
