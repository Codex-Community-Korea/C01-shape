// Procedural generation of the little red planet. Deterministic from SEED.
import { W as width, H, SEED, wrapi as worldWrap, wdelta as worldDelta, clamp, lerp, smooth } from '../core/constants.js';
import { surveyNoise2, volumeNoise3, hash2, hash3, mulberry32 } from '../core/noise.js';
import { SURVEY_WIDTH as SURVEY, PLANET_WIDTH } from '../core/world-size.js';
import { B } from '../data/blocks.js';
import { expandSurveyRows, frontierHeight, surveyBand } from './frontier.js';
import { finishSteps, phase, runSteps } from './terrain-work.js';

// Keep the old generator on its own torus, including the 3-D noise periods,
// random crater rejection and wrapped hive. Its result seeds the larger map.
const W = Math.min(width, PLANET_WIDTH);
const wrapi = v => ((v % W) + W) % W;
function wdelta(a,b) {
  const d = (a-b)%W;
  return d>W/2 ? d-W : d< -W/2 ? d+W : d;
}
function wdist(x,z,a,b) {
  const dx = wdelta(x,a), dz = wdelta(z,b);
  return Math.sqrt(dx*dx + dz*dz);
}

// Landmarks (wrapped block coords)
export const SITES = {
  crash: { x: 96, z: 96 },          // the wreck of SOLACE
  base: { x: 106, z: 83 },          // a good flat spot for the hab
  ice: { x: 108, z: 102 },          // guaranteed shallow ice lens
  crater: { x: 124, z: 72, r: 15, depth: 13 },  // big crater (iron on walls, lake later)
  dunes: { x: 76, z: 120 },         // sand + silica field
  mesa: { x: 70, z: 74, r: 7 },     // tall mesa with a supply capsule on top
  cave: { x: 130, z: 116 },         // glowing crystal cave entrance
  canyon: { x: 150 },               // canyon runs along z near this x (titanium walls)
  hive: { x: 8, z: 8 },             // alien hive on the far side
  probe: { x: 150, z: 40 },         // old probe easter egg
  oldMeteors: [{ x: 60, z: 150 }, { x: 140, z: 160 }, { x: 30, z: 60 }],
};
export const WATER_FINAL = 25;

// The surveyed 192 m square contains the landing pass, canyon, caches and
// scripted routes. Extend the far side without stretching those features.
const beyondSurvey = v => Math.max(0, Math.min(v - SURVEY, W - v));
const CRATERS = [];
{
  const r = mulberry32(SEED + 5);
  CRATERS.push({ x: SITES.crater.x, z: SITES.crater.z, r: SITES.crater.r, depth: SITES.crater.depth });
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * SURVEY), z = Math.floor(r() * SURVEY);
    if (wdist(x, z, SITES.crash.x, SITES.crash.z) < 34) continue;
    if (wdist(x, z, SITES.hive.x, SITES.hive.z) < 30) continue;
    CRATERS.push({ x, z, r: 5 + r() * 9, depth: 4 + r() * 7 });
  }
  // Only add craters whose rims fit entirely inside the new country.
  const extra = Math.round(9 * ((W / SURVEY) ** 2 - 1));
  for (let i = 0, tries = 0; i < extra && tries < 200; tries++) {
    const x = Math.floor(r() * W), z = Math.floor(r() * W);
    if (Math.max(beyondSurvey(x), beyondSurvey(z)) < 24) continue;
    if (CRATERS.some(c => wdist(x, z, c.x, c.z) < c.r + 16)) continue;
    CRATERS.push({ x, z, r: 5 + r() * 9, depth: 4 + r() * 7 });
    i++;
  }
  for (const m of SITES.oldMeteors) CRATERS.push({ x: m.x, z: m.z, r: 4, depth: 3 });
}

// Keep all the original bends. Finish each harmonic in whole turns
// across the extra strip so the channel and its slope close at the seam.
export function canyonCenter(z) {
  // The canyon terminates in the foothills beyond the survey. Project its
  // wrapped northern end back onto the old coordinates for the colour field.
  return surveyCanyon(width === W ? z : SITES.crash.z + worldDelta(z, SITES.crash.z));
}

function surveyCanyon(z) {
  z = wrapi(z);
  const a = (z / SURVEY) * Math.PI * 2;
  const t = z > SURVEY ? smooth((z - SURVEY) / (W - SURVEY)) : 0;
  const turn = n => a * n + t * (Math.round(n * W / SURVEY) - n * W / SURVEY) * 2 * Math.PI;
  return SITES.canyon.x + Math.sin(turn(2)) * 9 + Math.sin(turn(5)) * 3;
}

// Blend out of the surveyed terrain on both sides of the new strip.
// The outer field uses a different seed and retains metre-scale detail.
function field(cells, octaves, seed) {
  const inner = surveyNoise2(SURVEY, cells, octaves, seed);
  if (W === SURVEY) return inner;
  const outer = surveyNoise2(W, Math.round(cells * W / SURVEY), octaves, seed + 8192);
  return (x,z) => {
    if (x <= SURVEY && z <= SURVEY) return inner(x,z);
    const d = Math.max(beyondSurvey(x), beyondSurvey(z));
    const value = outer(x,z);
    if (d >= 24) return value;
    const edge = inner(x > W - 24 ? x - W : x, z > W - 24 ? z - W : z);
    return lerp(edge,value,smooth(d / 24));
  };
}
const hills = field(3, 4, SEED), ridges = field(2, 3, SEED + 50);
const sand = field(4, 3, SEED + 77), shade = field(6, 2, SEED + 88), ice = field(8, 2, SEED + 99);

export function heightAt(x, z, pass=true) {
  if (width === W) return surveyHeight(x,z,pass);
  return frontierHeight(worldWrap(x),worldWrap(z),(a,b) => surveyHeight(a,b,pass));
}

function surveyHeight(x, z, pass) {
  x = wrapi(x); z = wrapi(z);
  let h = 31 + hills(x, z) * 7;
  // hills / ridges
  const m = ridges(x, z);
  h += Math.max(0, m - 0.15) * 30;
  // craters
  for (const c of CRATERS) {
    const d = wdist(x, z, c.x, c.z);
    if (d < c.r) { const t = d / c.r; h -= c.depth * (1 - t * t); }
    else if (d < c.r * 1.5) { const t = (d - c.r) / (c.r * 0.5); h += (c.depth * 0.28) * Math.sin(t * Math.PI) * (1 - t * 0.3); }
  }
  // canyon
  const cd = Math.abs(wdelta(x, surveyCanyon(z)));
  if (cd < 12) { const t = clamp((cd - 4) / 8, 0, 1); h = h * (t * t * (3 - 2 * t)) + 14 * (1 - t * t * (3 - 2 * t)); }
  // mesa
  const md = wdist(x, z, SITES.mesa.x, SITES.mesa.z);
  if (md < SITES.mesa.r + 3) { const top = 49; const t = clamp((md - SITES.mesa.r) / 3, 0, 1); h = Math.max(h, top - t * t * (top - h)); }
  // flatten crash/base area
  const bd = wdist(x, z, 101, 92);
  if (bd < 30) { const t = clamp((bd - 16) / 14, 0, 1); const f = t * t * (3 - 2 * t); h = 31 * (1 - f) + h * f; }
  // A saddle splits the eastern wall of the mesa from an outlying spur.
  // Keep the base pad and the survey cache flat. The floor is walkable.
  if(pass && x>=60 && x<=103 && z>=45 && z<=94){
    const ramp=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
    const lane=88+(z-80)*.28+1.8*Math.sin(z*.29);
    const weight=ramp((z-45)/9)*ramp((94-z)/11);
    const cut=weight*ramp((8-Math.abs(x-lane))/5);
    h=lerp(h,29+1.5*Math.cos((z-56)*.15),cut);
    const shelf=(cx,cz,rx,rz,top)=>{
      const dx=(x-cx)/rx,dz=(z-cz)/rz;
      const edge=Math.hypot(dx,dz)+.065*Math.sin(z*1.4)+.04*Math.sin(x*.84);
      h=Math.max(h,top-(top-24)*ramp((edge-.57)/.57));
    };
    shelf(77,83,5,7,40);
    shelf(73,88,3.9,4,37);
    shelf(97,66,6,8,41);
    shelf(91,55,5,8,37);
    // Break the plain round rim without lowering the supply landing pad.
    if(md>4 && md<9 && x>70) h-=ramp((md-4)/2)*ramp((9-md)/2)*(1+3*ramp(1-Math.abs(z-72)/3));
  }
  // hive arena basin
  const hd = wdist(x, z, SITES.hive.x, SITES.hive.z);
  if (hd < 20) { const t = clamp((hd - 12) / 8, 0, 1); h = 27 * (1 - t) + h * t; }
  return Math.round(clamp(h, 6, 58));
}

export function generate(world, onProgress, pass=true) {
  finishSteps(terrainRows(world, onProgress, pass));
  world.computeTops();
}

function* generationSteps(world, pass) {
  yield* terrainRows(world, null, pass);
  yield* phase(world._topRows(), .96, 1);
}

export function generateAsync(world, progress, pass=true) {
  return runSteps(generationSteps(world, pass), progress);
}

// A new campaign can reuse a loaded world's buffers. The owner handles
// detaching/replacing the wreck and suspends edit recording during reset.
export function regenerateAsync(world, progress, pass=true) {
  function* reset() {
    world.blocks.fill(B.AIR);
    world.edits.clear();
    world.trees.clear();
    yield .01;
    yield* phase(generationSteps(world, pass), .01, .86);
    yield* phase(world._finishSteps(), .86, 1);
  }
  return runSteps(reset(), progress);
}

function* terrainRows(world, onProgress, pass) {
  world.hasPass=pass;
  const blocks = width === W ? world.blocks : new Uint8Array(W * W * H);
  // The survey includes expensive 3-D cave and ore noise. As the frontier
  // grows, apportion more of the progress bar to its additional columns.
  const surveyEnd = .96 / (1 + (width * width - W * W) / (12 * W * W));
  const hm = yield* phase(generateSurvey(blocks, onProgress, pass), 0, surveyEnd);
  world.heightmap = width === W ? hm :
    yield* phase(expandSurveyRows(world.blocks,blocks,hm), surveyEnd, .96);
}

// Keep each hot loop in an ordinary function. Only the row boundary
// handles suspension and interpolation of the loading percentage.
function* surveyRows(rows, from, to, build) {
  for (let i = 0; i < rows.length; i++) {
    build(rows[i]);
    yield from + (to - from) * (i + 1) / rows.length;
  }
}

function* generateSurvey(blocks, onProgress, pass) {
  const set = (x, y, z, id) => { if (y >= 0 && y < H) blocks[(y * W + wrapi(z)) * W + wrapi(x)] = id; };
  const get = (x, y, z) => blocks[(y * W + wrapi(z)) * W + wrapi(x)];
  const hm = new Int16Array(W * W);
  const rows = Array.from({ length: W }, (_, i) => i);
  yield* surveyRows(rows, 0, .22, z => {
    for (let x = 0; x < W; x++) hm[z * W + x] = surveyHeight(x, z, pass);
  });

  // The wild border samples surface material as well as height. Keep the
  // complete survey surface, including the silica exposed in sandy patches.
  yield* surveyRows(rows, .22, .37, z => {
    for (let x = 0; x < W; x++) {
      const h = hm[z * W + x];
      const sandN = sand(x, z);
      const dark = shade(x, z) > 0.32;
      const duneD = wdist(x, z, SITES.dunes.x, SITES.dunes.z);
      const sandy = sandN > 0.22 || duneD < 16;
      const hiveD = wdist(x, z, SITES.hive.x, SITES.hive.z);
      const iceN = ice(x, z);
      for (let y = 0; y <= h; y++) {
        let id;
        const depth = h - y;
        if (y === 0 || (y === 1 && hash3(x, y, z, 1) < 0.5)) id = B.BEDROCK;
        else if (depth === 0) id = hiveD < 22 ? B.HIVE : sandy ? (dark ? B.DARKSAND : B.SAND) : B.REGOLITH;
        else if (depth < 3) id = hiveD < 18 ? B.HIVE : sandy && depth < 2 ? B.SAND : B.REGOLITH;
        else id = B.BASALT;
        // ice lens a few blocks under the surface
        if (depth >= 3 && depth <= 6 && iceN > 0.18 && id === B.BASALT) id = B.ICE;
        if (depth >= 2 && depth <= 4 && iceN > 0.3) id = B.ICE;
        set(x, y, z, id);
      }
      const top = get(x, h, z);
      if ((top === B.SAND || top === B.DARKSAND) && hash2(x, z, SEED + 6) < 0.07) set(x, h, z, B.SILICA);
    }
  });
  onProgress && onProgress(0.25);

  // Skip underground noise in the columns replaced by the frontier.
  const band = rows.filter(surveyBand);
  const iron = volumeNoise3(W / 6, H / 6, SEED + 3);
  const titanium = volumeNoise3(W / 8, H / 5, SEED + 4);
  yield* surveyRows(band, .37, .67, z => {
    for (const x of band) {
      const h = hm[z * W + x];
      for (let y = 2; y < h; y++) {
        const id = get(x, y, z);
        if (id !== B.BASALT) continue;
        const n = iron(x / 6, y / 6, z / 6);
        if (n > 0.42 && h - y >= 2) set(x, y, z, B.IRON_ORE);
        else if (y < 20 && titanium(x / 8, y / 5, z / 8) > 0.5) set(x, y, z, B.TI_ORE);
      }
    }
  });
  onProgress && onProgress(0.4);

  // caves (tunnels from two noise surfaces)
  const tunnel = volumeNoise3(W / 16, H / 9, SEED + 10);
  const fault = volumeNoise3(W / 16, H / 9, SEED + 11);
  yield* surveyRows(band, .67, .91, z => {
    for (const x of band) {
      const h = hm[z * W + x];
      const nearBase = wdist(x, z, SITES.base.x, SITES.base.z) < 26;
      for (let y = 5; y < h - 3; y++) {
        const a = tunnel(x / 16, y / 9, z / 16);
        const th = nearBase ? 0.035 : 0.075;
        if (Math.abs(a) >= th) continue;
        const b = fault(x / 16, y / 9, z / 16);
        if (Math.abs(b) < th) {
          set(x, y, z, B.AIR);
        }
      }
    }
  });
  // crystals on cave walls
  yield* surveyRows(band, .91, .97, z => {
    for (const x of band) {
      const h = hm[z * W + x];
      for (let y = 4; y < h - 4; y++) {
        if (get(x, y, z) !== B.BASALT) continue;
        if (get(x, y + 1, z) === B.AIR || get(x, y - 1, z) === B.AIR || get(x + 1, y, z) === B.AIR || get(x - 1, y, z) === B.AIR) {
          if (hash3(x, y, z, SEED + 12) < 0.045) set(x, y, z, B.CRYSTAL);
        }
      }
    }
  });
  onProgress && onProgress(0.55);

  // landmark: guaranteed ice lens near base
  {
    const c = SITES.ice; const h = hm[c.z * W + c.x];
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dz * dz > 18) continue;
      const hh = hm[wrapi(c.z + dz) * W + wrapi(c.x + dx)];
      for (let y = hh - 5; y <= hh - 2; y++) set(c.x + dx, y, c.z + dz, B.ICE);
    }
    void h;
  }
  // crater walls rich in iron
  {
    const c = SITES.crater;
    for (let dz = -c.r - 3; dz <= c.r + 3; dz++) for (let dx = -c.r - 3; dx <= c.r + 3; dx++) {
      const d = Math.hypot(dx, dz); if (d < c.r - 6 || d > c.r + 2) continue;
      const x = c.x + dx, z = c.z + dz, h = hm[wrapi(z) * W + wrapi(x)];
      for (let y = h - 3; y <= h; y++) if (get(x, y, z) === B.BASALT || get(x, y, z) === B.REGOLITH) {
        if (hash3(x, y, z, SEED + 20) < 0.22) set(x, y, z, B.IRON_ORE);
      }
    }
    // ice cap at the bottom of the crater (melts into a lake later)
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (dx * dx + dz * dz > 36) continue;
      const x = c.x + dx, z = c.z + dz, h = hm[wrapi(z) * W + wrapi(x)];
      set(x, h, z, B.ICE); set(x, h - 1, z, B.ICE);
    }
  }
  // canyon walls: titanium veins
  yield* surveyRows(rows, .97, .99, z => {
    const cx = Math.round(surveyCanyon(z));
    for (let dx = -12; dx <= 12; dx++) {
      const x = cx + dx; const h = hm[wrapi(z) * W + wrapi(x)];
      for (let y = 12; y <= Math.min(h, 30); y++) {
        const id = get(x, y, z);
        if (id !== B.BASALT) continue;
        const exposed = get(x + 1, y, z) === B.AIR || get(x - 1, y, z) === B.AIR || get(x, y + 1, z) === B.AIR;
        if (exposed && hash3(x, y, z, SEED + 30) < 0.16) set(x, y, z, B.TI_ORE);
        else if (exposed && hash3(x, y, z, SEED + 31) < 0.06) set(x, y, z, B.IRON_ORE);
      }
    }
  });
  // crystal cave near base: a cavern with an entrance ramp
  {
    const c = SITES.cave; const surf = hm[c.z * W + c.x];
    const cy = surf - 9;
    for (let dz = -8; dz <= 8; dz++) for (let dy = -4; dy <= 5; dy++) for (let dx = -9; dx <= 9; dx++) {
      const e = (dx * dx) / 81 + (dy * dy) / 25 + (dz * dz) / 64;
      if (e < 1) set(c.x + dx, cy + dy, c.z + dz, B.AIR);
      else if (e < 1.35 && cy + dy > 2) {
        const id = get(c.x + dx, cy + dy, c.z + dz);
        if (id !== B.AIR && hash3(c.x + dx, cy + dy, c.z + dz, SEED + 40) < 0.33) set(c.x + dx, cy + dy, c.z + dz, B.CRYSTAL);
      }
    }
    // ramp from surface down into the cavern (towards -x)
    for (let s = 0; s < 16; s++) {
      const x = c.x - 9 - 8 + s, yb = surf - Math.floor(s * 0.62) - 0;
      for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy < 4; dy++) set(x, yb + dy, c.z + dz, B.AIR);
    }
    // crystal pillars in the cavern
    for (const [dx, dz] of [[-4, 3], [3, -3], [5, 4], [-2, -5]]) for (let dy = -4; dy < -4 + 3 + ((dx + dz) & 3); dy++) set(c.x + dx, cy + dy, c.z + dz, B.CRYSTAL);
  }
  // hive: crystal spires on alien crust
  {
    const c = SITES.hive; const r = mulberry32(SEED + 60);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 9 + r() * 12;
      const x = Math.round(c.x + Math.cos(a) * d), z = Math.round(c.z + Math.sin(a) * d);
      const h = hm[wrapi(z) * W + wrapi(x)];
      const len = 5 + Math.floor(r() * 10); const tx = (r() - 0.5) * 0.5, tz = (r() - 0.5) * 0.5;
      for (let k = 0; k < len; k++) {
        const px = Math.round(x + tx * k), pz = Math.round(z + tz * k);
        set(px, h + 1 + k, pz, B.CRYSTAL);
        if (k < len * 0.4) { set(px + 1, h + 1 + k, pz, B.CRYSTAL); set(px, h + 1 + k, pz + 1, B.CRYSTAL); }
      }
    }
  }
  // old meteorite sites (iridium fallback)
  for (const m of SITES.oldMeteors) {
    const h = hm[wrapi(m.z) * W + wrapi(m.x)];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 1; dy++) {
      if (hash3(m.x + dx, dy, m.z + dz, 70) < 0.75) set(m.x + dx, h - dy, m.z + dz, B.METEORITE);
    }
  }
  // crash trench + scattered scrap
  {
    const c = SITES.crash; const r = mulberry32(SEED + 80);
    for (let s = -20; s <= 4; s++) {
      const x = c.x + s; const wd = s < -2 ? 1 : 2;
      for (let dz = -wd; dz <= wd; dz++) {
        const h = hm[wrapi(c.z + dz) * W + wrapi(x)];
        set(x, h, c.z + dz, B.AIR); set(x, h - 1, c.z + dz, B.DARKSAND);
        hm[wrapi(c.z + dz) * W + wrapi(x)] = h - 1;
      }
    }
    let placed = 0;
    for (let i = 0; i < 200 && placed < 46; i++) {
      const a = r() * Math.PI * 2, d = 4 + r() * 13;
      const x = Math.round(c.x + Math.cos(a) * d * 1.3), z = Math.round(c.z + Math.sin(a) * d);
      const h = hm[wrapi(z) * W + wrapi(x)];
      if (get(x, h + 1, z) !== B.AIR) continue;
      set(x, h + 1, z, B.SCRAP); placed++;
      if (r() < 0.35) { set(x, h + 2, z, B.SCRAP); placed++; }
      if (r() < 0.3) { set(x + 1, h + 1, z, B.SCRAP); placed++; }
    }
  }
  onProgress && onProgress(0.7);
  yield 1;
  return hm;
}
