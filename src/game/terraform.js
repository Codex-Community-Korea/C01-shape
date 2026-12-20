import { growTree } from '../world/trees.js';
// Terraforming: pressure / temperature / water / biomass drive the sky, the seas, rain and the spreading green.
import { G, flag } from '../core/state.js';
import { W, CS, NC, wrapi, clamp, lerp, rand, wdist, wdelta } from '../core/constants.js';
import { SURVEY_WIDTH } from '../core/world-size.js';
import { B } from '../data/blocks.js';
import { WATER_FINAL } from '../world/worldgen.js';
import { hash2, pnoise2 } from '../core/noise.js';
import { advanceSprouts, seedBed } from '../render/germination.js';

// The breathing threshold, final milestone and displayed percent coincide.
// Keep pressure, temperature, water and biomass precise for save and physics.
function completion(p, t, w, b) {
  const value = (p + t + w + b) / 4;
  return value >= 99.9 ? 100 : value;
}

export class Terraform {
  constructor() {
    this.s = { pressure: 0, temp: 0, water: 0, bio: 0 };
    this.rates = { pressure: 0, temp: 0, bio: 0 };
    this.overall = 0;
    this.greenT = 0;
    this.pulse = 0;
    this.milestones = new Set();
    this.boost = 1;
  }
  get T() { return clamp(this.overall / 90, 0, 1); }

  update(dt) {
    if (dt > 0) advanceSprouts(G.world, dt);
    const s = this.s, r = this.rates;
    s.pressure = Math.min(100, s.pressure + r.pressure * this.boost * dt);
    s.temp = Math.min(100, s.temp + r.temp * this.boost * dt);
    // warm planet melts subsurface ice slowly
    if (s.temp > 25) s.water = Math.min(100, s.water + (s.temp / 100) * 0.34 * this.boost * dt);
    if (G.env.rain > 0.1) s.water = Math.min(100, s.water + 0.3 * G.env.rain * dt);
    const bioOk = s.temp >= 30 && s.water >= 20;
    s.bio = Math.min(100, s.bio + r.bio * (bioOk ? 1 : 0.15) * this.boost * dt);
    this.overall = completion(s.pressure, s.temp, s.water, s.bio);
    // visuals
    G.env.terra += (this.T - G.env.terra) * Math.min(1, dt * 0.5);
    G.water.target = s.water > 3 ? lerp(9, WATER_FINAL, s.water / 100) : -10;
    // aurora at night once pressure builds (magnetosphere generator lore)
    G.env.aurora = Math.max(G.env.flareAurora || 0, clamp((s.pressure - 40) / 60, 0, 0.7));
    // milestones
    const ms = [[25, 'tf25'], [50, 'tf50'], [75, 'tf75'], [100, 'tf100']];
    for (const [v, k] of ms) if (this.overall >= v - 0.01 && !this.milestones.has(k)) { this.milestones.add(k); G.quests.event('terraform', k); }
    if (this.overall >= 100 && flag('breathable')) {
      G.quests.event('breathable');
      // The classic campaign cues the helmet through the chapter 3 outro.
      if (G.rally) G.cine.helmetOff();
    }
    // greening around seeders
    if (dt > 0 && s.bio > 1) {
      this.greenT -= dt;
      if (this.greenT <= 0) { this.greenT = 0.45; this.greenChunk(); }
    }
  }

  // A new cloche seeds its own bed first. As the field expands, revisit it
  // every sixth pulse so early moss can still mature into a canopy.
  greenChunk(force = null, density = .55) {
    if (force) return this.patch(force.x, force.z, 9, density, 100);
    const seeders = G.buildings.list.filter(b => b.type === 'seeder' && !b.damaged && b.build >= 1);
    if (!seeders.length) return;
    const sd = seeders[this.pulse % seeders.length];
    const visit = Math.floor(this.pulse++ / seeders.length);
    const bio = this.s.bio;
    const radius = Math.min(10 + bio * .95, W * .49);
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
    const home = visit % 6 === 0;
    const cx = wrapi(Math.floor(sd.cx + (home ? 0 : Math.cos(a) * d)));
    const cz = wrapi(Math.floor(sd.cz + (home ? 0 : Math.sin(a) * d)));
    // A live bed can ripple out over several frames. The preset, a
    // restored save and explicit planting still rebuild synchronously.
    const world = G.world;
    const sow = G.mode === 'play' && !G.paused && !G.menu && !sd.hidden && sd.eff >= .3
      ? seedBed(world, G.camera?.position, G.renderTier === 'low') : null;
    world.seeding = true;
    try { return this.patch(cx, cz, 9, density, bio, true, sow); }
    finally { world.seeding = false; }
  }

  // The same soil, reach and light rules are used by the playable chapter
  // and the live simulation. Irregular wet edges leave the red rock exposed.
  patch(cx, cz, radius, density, bio, light = true, sow = null) {
    const world = G.world;
    cx = Math.floor(cx); cz = Math.floor(cz);
    let changes = 0, lightingChanged = false;
    const limit = radius * radius;
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > limit) continue;
      const x = wrapi(cx + dx), z = wrapi(cz + dz);
      const y = world.groundY(x, z);
      if (y <= Math.max(G.water.level, G.water.target) + .5) continue;
      const id = world.get(x, y, z);
      const moss = id === B.GRASS;
      // A growing colony must not erase the player's unmined glass supply.
      if (!moss && id !== B.REGOLITH && id !== B.SAND && id !== B.DARKSAND) continue;
      if (world.get(x, y + 1, z) !== B.AIR) continue;
      if (G.buildings?.farm?.occupies(x,y,z)) continue;
      const h = hash2(x, z, 77);
      const sapling = h > .985 && bio > 45;
      if (moss && !sapling) continue;
      if (!moss) {
        if (density < 1) {
          const wet = pnoise2(x / 8, z / 8, W / 8, 144);
          const edge = Math.max(0, d2 / (limit || 1) - .57);
          const cover = density + wet * .8 - edge * 1.25;
          if (hash2(x, z, 991) > cover) continue;
        }
        world.setRaw(x, y, z, B.GRASS);
        changes++;
        if (h >= .22 && h < .30) lightingChanged = true;
        if (h < .22) world.setRaw(x, y + 1, z, B.TALLGRASS);
        else if (h < .27) world.setRaw(x, y + 1, z, B.FLOWER);
        else if (h < .285) world.setRaw(x, y + 1, z, B.ROSE);
        else if (h < .30) world.setRaw(x, y + 1, z, B.MUSHROOM);
        if (h < .30) sow?.(x, y + 1, z, d2);
      }
      if (!sapling) continue;
      // A stump removed by the player leaves a saved AIR edit. Never undo it,
      // even after a reload. Keep entrances and vehicle lanes clear as well.
      if (world.edits.get(world.idx(x, y + 1, z)) === B.AIR) continue;
      if (G.buildings.list.some(b => {
        // The rally places its crew beyond the hull at the ramp. Classic
        // expeditions have a different approach and retain the original grove.
        if (G.rally && b.type === 'wreck' && !b.hidden &&
            wdist(x+.5, z+.5, b.cx+1, b.cz+8.5) < 3) return true;
        return Math.abs(wdelta(x+.5, b.cx)) < b.w/2+2 &&
          Math.abs(wdelta(z+.5, b.cz)) < b.d/2+2;
      })) continue;
      if (this.tree(x, y + 1, z, hash2(x,z,5) < .55 ? B.LEAVES : B.LEAVES2)) {
        lightingChanged = true;
        changes++;
      }
    }
    // Bare moss and ordinary blades preserve skylight and block light.
    if (lightingChanged && light) world.relightArea(cx-radius-2, cz-radius-2, cx+radius+2, cz+radius+2);
    return changes;
  }
  tree(x, y, z, leaf) {
    // Don't grow a solid trunk through a pilot, a colonist or a parked rover.
    const p = G.player?.p;
    if ((p && wdist(p.x,p.z,x+.5,z+.5) < .95 && p.y+1.8 > y && p.y < y+6) ||
        G.entities?.blockOccupied?.(x,y,z) || G.expedition?.intersects?.(x+.5,z+.5,1,1,y,6)) return false;
    return growTree(G.world,x,y,z,leaf);
  }
  // instant planet-wide greening (chapter select)
  greenAll(cx, cz) {
    // Bound chapter presets to a local biosphere plus scattered colonies.
    // Per-patch relighting or millions of saved leaves overwhelm large slots.
    const count = Math.min(720, Math.round(160 * (W / SURVEY_WIDTH) ** 2));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (W > 288 && i < 160 ? SURVEY_WIDTH/2 : W/2);
      this.patch(wrapi(Math.round(cx + Math.cos(a)*d)), wrapi(Math.round(cz + Math.sin(a)*d)), 9, .5, 100, false);
    }
    G.world.lightAll();
  }
  set(p, t, w, b) { this.s = { pressure: p, temp: t, water: w, bio: b }; this.overall = completion(p, t, w, b); G.env.terra = this.T; for (const [v, k] of [[25, 'tf25'], [50, 'tf50'], [75, 'tf75'], [100, 'tf100']]) if (this.overall >= v - 0.01) this.milestones.add(k); G.water.target = w > 3 ? lerp(9, WATER_FINAL, w / 100) : -10; G.water.level = G.water.target; }
  serialize() {
    return { s: { ...this.s }, m: [...this.milestones], level: G.water.level, visual: G.env.terra,
      greenT: this.greenT, pulse: this.pulse };
  }
  load(d) {
    advanceSprouts(G.world, Infinity);
    this.milestones = new Set(d.m);
    // Recompute the target from the water supply, then restore the actual
    // surface before checking the suit. Older slots only have the target.
    this.set(d.s.pressure, d.s.temp, d.s.water, d.s.bio);
    G.water.level = d.level ?? G.water.target;
    G.env.terra = d.visual ?? this.T;
    this.greenT = d.greenT ?? 0;
    this.pulse = d.pulse ?? 0;
  }
}
export { W, CS, NC, wdist, rand };
