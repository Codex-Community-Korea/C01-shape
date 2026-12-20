// World events: dust storms, meteor showers, solar flares, comet impact, rain, quakes, supply drops,
// alien raids, night spawns, the hive queen and the final siege.
import * as THREE from 'three';
import { G, has } from '../core/state.js';
import { near, wrapf, wrapi, wdist, rand, randi, clamp } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { curveObject } from '../render/curve.js';
import { glowSprite } from '../render/characters.js';
import { blockColor } from '../render/atlas.js';
import { SITES } from '../world/worldgen.js';

export const COMET_DURATION = 24;
export const FLARE = Object.freeze({ warn: 18, dur: 14 });

function flareAdvice() {
  if (has('breathable')) return '대기가 방사선을 막아 줍니다.';
  if (G.player.inLS) return '플레어가 끝날 때까지 산소 공급 구역에 머무세요.';
  const dome = G.buildings.list.some(b => !b.damaged && b.bubble?.visible);
  const shelter = dome ? '하늘색 산소 돔 안' : '산소 공급 구역';
  return `${FLARE.warn}초 내에 ${shelter}${G.expedition ? '이나 로버 곁' : ''}으로 대피하세요.`;
}

// Restore the countdown without replaying the alarm or applying exposure.
function showFlare(f) {
  if (!f) {
    G.env.flare = 0; G.post.u.uAberr.value = 0.0015; G.ui.countdown(null);
  } else if (f.t < f.warn) {
    G.ui.countdown('플레어 도달까지', f.warn - f.t);
    G.env.flare = (f.t / f.warn) * 0.3;
  } else {
    const sheltered = G.player.inLS || has('breathable');
    G.ui.countdown(sheltered ? '방사선 차단 중' : '방사선 노출 중', f.warn + f.dur - f.t);
    G.env.flare = 1; G.post.u.uAberr.value = 0.006;
  }
}

function placeComet(c, px, pz) {
  const f = Math.min(1, c.t / c.T), e = f * f * f;
  const sx = c.tx + 400 * (1 - e), sy = c.ty + 260 * (1 - e), sz = c.tz - 150 * (1 - e);
  c.mesh.position.set(near(sx, px), sy, near(sz, pz));
  c.head.rotation.y = c.t;
  return c.mesh.position;
}

function intensity(event, rise, fall) {
  if (!event) return 0;
  return event.t < rise ? event.t / rise : clamp((event.dur - event.t) / fall, 0, 1);
}

export class Events {
  constructor(scene) {
    this.scene = scene;
    this.meteors = []; this.timers = {}; this.danger = false;
    this.storm = null; this.shower = null; this.flare = null; this.comet = null; this.rain = null; this.quake = null; this.raid = null; this.siege = null;
    this.stormDelay = this.steam = null;
    this.nightT = 10; this.bossStarted = false; this.guardsSpawned = false;
    this.meteorGeo = new THREE.DodecahedronGeometry(0.9, 0);
    this.meteorMat = new THREE.MeshStandardMaterial({ color: 0x2a2224, emissive: 0xff6a20, emissiveIntensity: 1.4, roughness: 0.9, flatShading: true });
  }
  clearAll() {
    if (this.comet) { this.scene.remove(this.comet.mesh); this.comet = null; }
    for (const m of this.meteors) { this.scene.remove(m.m); m.marker.remove(); }
    this.meteors = []; this.storm = this.shower = this.flare = this.rain = this.quake = this.raid = this.siege = null;
    this.stormDelay = 0; this.steam = null;
    G.env.storm = 0; G.env.flare = 0; G.env.flareAurora = 0; G.env.rain = 0; G.ui.countdown(null);
  }
  base() { const h = G.buildings.get('hab'); return h ? { x: h.cx, z: h.cz } : { x: SITES.base.x, z: SITES.base.z }; }

  serializeWeather() {
    return { stormDelay: this.stormDelay, storm: this.storm, steam: this.steam, rain: this.rain,
      flare: this.flare, flareAurora: G.env.flareAurora };
  }
  loadWeather(d = {}) {
    this.stormDelay = d.stormDelay ?? null;
    for (const key of ['storm', 'steam', 'rain', 'flare']) this[key] = d[key] ? { ...d[key] } : null;
    // Solar output and the suit read these before the first event update.
    G.env.storm = intensity(this.storm, 6, 8);
    G.env.rain = intensity(this.rain, 5, 6);
    // Zero is a finished afterglow. Older slots and pre-flare skies omit it.
    G.env.flareAurora = d.flareAurora;
    if (this.flare || d.flareAurora !== undefined) showFlare(this.flare);
    else G.env.flare = 0;
  }

  // triggers
  // Restoring a quest replays its start hook. Zero means the storm already arrived.
  scheduleStorm() { this.stormDelay ??= 14; }
  startStorm(dur = 70) {
    this.stormDelay = 0;
    this.storm = { t: 0, dur };
    G.ui.alert('모래폭풍 접근', '시야 저하 · 태양광 출력 -75% · 산소 소모 증가', 'storm');
    G.audio.play('warning');
  }
  startShower(dur = 40, opts = {}) {
    this.shower = { t: 0, dur, next: 2, near: opts.near || 0.3, count: 0 };
    G.ui.alert('운석우 감지!', '붉은 표식을 피하세요 — 운석 파편엔 이리듐이 있어요', 'meteor');
    G.audio.play('warning');
  }
  startFlare() {
    this.flare = { t: 0, ...FLARE };
    G.ui.alert('태양 플레어 경보', flareAdvice(), 'flare');
    G.audio.play('warning');
  }
  startComet(b) {
    if (this.comet || b.used) return;
    this.spawnComet(b);
    G.ui.alert('혜성 유도 중', '얼음 혜성이 행성으로 다가옵니다', 'comet');
    G.ui.say('LUMI', '혜성이 궤도를 틀었어요! 하늘을 보세요, 선장님!');
    G.audio.play('levelup');
  }
  serializeComet() {
    if (!this.comet) return;
    const { b, t, ty } = this.comet;
    // A beacon can be dismantled or replaced while its comet is in flight.
    const beacon = b && G.buildings.list.includes(b) ? { x0: b.x0, z0: b.z0 } : null;
    return { t, ty, beacon };
  }
  spawnComet(b, saved) {
    if (this.comet) return;
    const tx = 44, tz = 150;
    const mesh = new THREE.Group();
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 1), new THREE.MeshStandardMaterial({ color: 0xcff6ff, emissive: 0x9feaff, emissiveIntensity: 3, flatShading: true }));
    mesh.add(head); const g = glowSprite('#9feaff', 40); g.material.opacity = 0.9; mesh.add(g);
    curveObject(mesh); this.scene.add(mesh);
    const t = saved?.t ?? 0, ty = saved?.ty ?? G.world.groundY(tx, tz) + 1;
    this.comet = { b, t, T: COMET_DURATION, tx, tz, ty, mesh, head };
    placeComet(this.comet, G.player.p.x, G.player.p.z);
    if (saved) {
      this.danger ||= t > COMET_DURATION / 2;
      const left = Math.ceil(COMET_DURATION - t);
      G.ui.toast(left <= 3 ? '혜성 충돌 임박' : '혜성 접근 중 · 약 ' + left + '초 후 충돌', 'warn');
    }
  }
  startRain(dur = 50) { this.rain = { t: 0, dur }; }
  startQuake() {
    this.quake = { t: 0, dur: 6 };
    G.ui.alert('지진 발생!', '행성 내부가 따뜻해지며 지각이 움직입니다', 'quake');
    G.audio.play('thunder', { pitch: 0.5, volume: 1 });
    // open a fissure with crystal + titanium walls near the base
    const b = this.base(); const a = rand(0, Math.PI * 2);
    const fx = wrapi(Math.round(b.x + Math.cos(a) * 22)), fz = wrapi(Math.round(b.z + Math.sin(a) * 22));
    const dirx = Math.cos(a + 1.3), dirz = Math.sin(a + 1.3);
    for (let s = -8; s <= 8; s++) {
      const x = Math.round(fx + dirx * s), z = Math.round(fz + dirz * s);
      const gy = G.world.groundY(x, z);
      if (G.world.get(x, gy, z) === B.BARRIER || G.world.get(x, gy, z) === B.FOUNDATION) continue;
      const depth = 6 - Math.abs(s) * 0.5;
      for (let d = 0; d < depth; d++) {
        G.world.setRaw(x, gy - d, z, B.AIR);
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const id = G.world.get(x + ox, gy - d, z + oz);
          if (id !== B.AIR && id !== B.BARRIER && id !== B.FOUNDATION && id !== B.BEDROCK && Math.random() < 0.45) G.world.setRaw(x + ox, gy - d, z + oz, Math.random() < 0.55 ? B.CRYSTAL : B.TI_ORE);
        }
      }
    }
    G.world.relightArea(fx - 10, fz - 10, fx + 10, fz + 10);
    this.fissure = { x: fx, z: fz };
  }
  supplyDrop(loot, at = null, id = 'crate') {
    const b = at || this.base();
    const a = rand(0, Math.PI * 2);
    const x = wrapf(b.x + Math.cos(a) * 9), z = wrapf(b.z + Math.sin(a) * 9);
    G.entities.dropCrate(x, z, loot, { id });
    G.ui.toast('보급 캡슐 투하 중 · M으로 위치 확인');
    G.audio.play('whoosh');
  }
  // waves: [{shardling, spitter, brute}]
  startRaid(waves, name = '외계 생명체 습격') {
    if (this.raid) { this.raid.waves.push(...waves); this.raid.total += waves.length; G.ui.alert(name, '습격이 더 거세집니다!', 'raid wave'); return; }
    this.raid = { waves, i: -1, next: 0, name, alive: 0, total: waves.length };
    G.ui.alert(name, '도시를 지켜내세요! 포탑이 도와줄 거예요', 'raid wave');
    G.audio.play('alien_screech', { pitch: 0.6, volume: 1 });
  }
  startBoss() {
    if (this.bossStarted) return;
    this.bossStarted = true;
    const h = SITES.hive;
    const q = G.entities.spawnAlien('queen', h.x, h.z, { guard: { x: h.x, z: h.z } });
    q.target = 'player';
    G.fx.explosion(near(h.x, G.player.p.x), q.p.y + 2, near(h.z, G.player.p.z), 2.5, { ringColor: 0xff4fd8 });
    G.fx.shake = 1.5;
    G.audio.play('boss_roar', { volume: 1 });
    G.ui.bossBar(q);
    G.ui.alert('결정 여왕', '이 별의 오래된 주인이 깨어났습니다', 'boss');
    this.boss = q;
  }
  startSiege(dur = 90) {
    this.siege = { t: 0, dur, met: 1, wave: 6 };
    G.ui.alert('발사 카운트다운', '로켓 연료 주입 중 — 90초 동안 발사대를 지켜내세요!', 'siege');
    G.audio.play('warning');
  }
  onKill(a) { if (a === this.boss) { this.boss = null; G.ui.bossBar(null); G.quests.event('boss_dead'); } }

  // meteors
  spawnMeteor(tx, tz, opts = {}) {
    tx = wrapf(tx); tz = wrapf(tz);
    const ty = G.world.groundY(tx, tz) + 1;
    const a = rand(0, Math.PI * 2);
    const m = new THREE.Mesh(this.meteorGeo, this.meteorMat); m.scale.setScalar(opts.big ? 1.8 : rand(0.8, 1.2));
    const glow = glowSprite('#ff8a3c', 6); glow.material.opacity = 0.8; m.add(glow);
    curveObject(m); this.scene.add(m);
    const px = G.player.p.x, pz = G.player.p.z;
    const marker = G.fx.marker(near(tx, px), ty + 0.05, near(tz, pz), 0xff3b3b, opts.big ? 5 : 3.2, true);
    const T = opts.T || rand(3.0, 3.8);
    this.meteors.push({ tx, tz, ty, sx: Math.cos(a) * 70, sz: Math.sin(a) * 70, sy: 120, t: 0, T, m, marker, big: !!opts.big, star: !!opts.star, shield: G.buildings.shieldAt(tx, tz) });
    G.audio.play('whoosh', { volume: 0.5, distance: wdist(tx, tz, px, pz) * 0.5 });
  }
  impact(m, x, y, z) {
    const P = G.player;
    const rx = near(x, P.p.x), rz = near(z, P.p.z);
    const r = m.big ? 3.6 : 2.4;
    const dust = blockColor(G.world.get(Math.floor(x), Math.floor(y - 1), Math.floor(z)));
    G.fx.explosion(rx, y, rz, m.big ? 2 : 1.3, { dust: [dust[0] * 0.8, dust[1] * 0.7, dust[2] * 0.6] });
    if (G.rigid) { G.rigid.impulse(rx, y, rz, m.big ? 10 : 7, m.big ? 16 : 11); G.rigid.chunks(rx, y + 0.8, rz, [0.32, 0.26, 0.24], m.big ? 7 : 4, { hot: true, speed: 7, up: 8, life: 9 }); }
    // crater
    const cx = Math.floor(x), cy = Math.floor(y - 0.5), cz = Math.floor(z);
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy * 1.6 + dz * dz > r * r) continue;
      const id = G.world.get(cx + dx, cy + dy, cz + dz);
      if (id === B.AIR || id === B.BEDROCK || id === B.BARRIER || id === B.FOUNDATION) continue;
      G.world.setRaw(cx + dx, cy + dy, cz + dz, B.AIR);
    }
    let placed = 0;
    for (let k = 0; k < 14 && placed < (m.big ? 6 : 3); k++) {
      const dx = randi(-1, 1), dz = randi(-1, 1);
      const gy = G.world.groundY(cx + dx, cz + dz);
      const id = G.world.get(cx + dx, gy, cz + dz);
      if (id === B.BARRIER || id === B.FOUNDATION || id === B.BEDROCK) continue;
      G.world.setRaw(cx + dx, gy, cz + dz, B.METEORITE); placed++;
    }
    if (m.star) { // a shooting star leaves a crystal heart in its crater
      const gy = G.world.groundY(cx, cz);
      if (G.world.get(cx, gy, cz) !== B.BARRIER) G.world.setRaw(cx, gy + 1, cz, B.CRYSTAL);
    }
    G.world.relightArea(cx - R, cz - R, cx + R, cz + R);
    // damage
    const d = Math.hypot(rx - P.p.x, (y - P.p.y) * 0.7, rz - P.p.z);
    const dr = m.big ? 8 : 6;
    if (d < dr) P.damage((m.big ? 45 : 32) * (1 - d / dr), { x: rx, z: rz });
    G.fx.shake = Math.max(G.fx.shake, clamp(1.3 * (1 - d / 45), 0, 1.3));
    G.buildings.damageRadius(x, z, m.big ? 7 : 5, m.big ? 90 : 55);
    for (const a of [...G.entities.aliens]) if (wdist(a.p.x, a.p.z, x, z) < dr) G.entities.hurtAlien(a, 60, new THREE.Vector3(near(a.p.x, P.p.x), a.p.y + 1, near(a.p.z, P.p.z)));
    G.audio.play('meteor_impact', { distance: d * 0.6 });
    G.quests.event('meteor_impact');
  }

  // update
  update(dt) {
    const P = G.player; const px = P.p.x, pz = P.p.z;
    let danger = false;
    // storm
    if (this.storm) {
      const s = this.storm; s.t += dt;
      const k = intensity(s, 6, 8);
      G.env.storm = k;
      const n = Math.floor(k * 260 * dt + Math.random());
      for (let i = 0; i < n; i++) {
        const a = rand(-1, 1) * 22, b = rand(-1, 1) * 22;
        G.particles.emit({ x: px + a - 12, y: P.p.y + rand(-1, 8), z: pz + b, vx: rand(16, 24), vy: rand(-1, 1), vz: rand(3, 6), life: 1.6, size: rand(0.4, 1.6), size1: 2.2, color: [0.62, 0.36, 0.22], drag: 0.2, additive: false, alpha: 0.35 });
      }
      if (s.t >= s.dur) { this.storm = null; G.env.storm = 0; G.quests.event('storm_end'); }
    } else if (this.stormDelay > 0 && (this.stormDelay -= dt) <= 0) this.startStorm();
    // meteor shower
    if (this.shower) {
      const s = this.shower; s.t += dt; s.next -= dt; danger = true;
      if (s.next <= 0 && s.t < s.dur) {
        s.next = rand(1.0, 2.2);
        const b = this.base();
        let tx, tz;
        if (Math.random() < s.near) { tx = px + rand(-7, 7); tz = pz + rand(-7, 7); }
        else if (Math.random() < 0.5) { tx = b.x + rand(-28, 28); tz = b.z + rand(-28, 28); }
        else { const a = rand(0, Math.PI * 2), d = rand(8, 36); tx = px + Math.cos(a) * d; tz = pz + Math.sin(a) * d; }
        this.spawnMeteor(tx, tz); s.count++;
      }
      if (s.t >= s.dur + 4) { this.shower = null; G.quests.event('shower_end'); }
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]; m.t += dt;
      const f = Math.min(1, m.t / m.T);
      const e = f * f;
      const x = m.tx + m.sx * (1 - e), y = m.ty + m.sy * (1 - e), z = m.tz + m.sz * (1 - e);
      const rx = near(x, px), rz = near(z, pz);
      m.m.position.set(rx, y, rz); m.m.rotation.x += dt * 3; m.m.rotation.y += dt * 2;
      m.marker.g.position.set(near(m.tx, px), m.ty + 0.05, near(m.tz, pz));
      for (let k = 0; k < 3; k++) G.particles.emit({ x: rx + rand(-0.4, 0.4), y: y + rand(-0.4, 0.4), z: rz + rand(-0.4, 0.4), vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(-1, 1), life: 0.6, size: 1.4, size1: 0.3, color: [3.2, 1.4, 0.35], color1: [1, 0.15, 0.04], drag: 1 });
      if (Math.random() < 0.6) G.particles.emit({ x: rx, y, z: rz, vx: rand(-0.5, 0.5), vy: rand(-0.5, 0.5), vz: rand(-0.5, 0.5), life: 2.5, size: 1.5, size1: 3.5, color: [0.18, 0.14, 0.14], color1: [0.35, 0.3, 0.3], drag: 0.8, additive: false, alpha: 0.45 });
      let done = false;
      if (m.shield && !m.shield.damaged && f > 0.62) {
        G.fx.explosion(rx, y, rz, 1.1, { ringColor: 0x5ff3ff });
        const sb = m.shield; G.fx.ring(near(sb.cx, px), sb.y + 3, near(sb.cz, pz), 2, 26, 0x5ff3ff, 0.8, 0.8);
        G.audio.play('shield_hit', { distance: Math.hypot(rx - px, rz - pz) * 0.5 });
        done = true;
      } else if (f >= 1) { this.impact(m, m.tx, m.ty, m.tz); done = true; }
      if (done) { this.scene.remove(m.m); m.marker.remove(); this.meteors.splice(i, 1); }
    }
    if (this.meteors.length) danger = true;
    // solar flare
    if (this.flare) {
      const f = this.flare; f.t += dt;
      if (f.t >= f.warn + f.dur) {
        this.flare = null; showFlare(null);
        G.env.flareAurora = 1; G.quests.event('flare_end');
        G.ui.say('LUMI', '플레어가 지나갔어요. 저것 보세요... 오로라예요!');
      } else {
        showFlare(f);
        if (f.t >= f.warn && dt > 0) {
          if (!P.inLS && !has('breathable') && !P.dead) { P.hp -= 5 * dt; G.post.u.uDamage.value = Math.max(G.post.u.uDamage.value, 0.35); if (P.hp <= 0) P.die(); }
          if (Math.random() < dt * 3) G.audio.play('o2_low', { volume: 0.3, pitch: 1.5 });
        }
      }
    }
    if (G.env.flareAurora) G.env.flareAurora = Math.max(0, G.env.flareAurora - dt / 90);
    // comet
    if (this.comet) {
      const c = this.comet; c.t += dt;
      const { x: rx, y: sy, z: rz } = placeComet(c, px, pz);
      if (dt > 0) for (let k = 0; k < 6; k++) G.particles.emit({ x: rx + rand(-2, 2), y: sy + rand(-2, 2), z: rz + rand(-2, 2), vx: 30 + rand(-3, 3), vy: 18 + rand(-3, 3), vz: -8 + rand(-3, 3), life: 2.2, size: 7, size1: 1, color: [1.2, 2.4, 3.2], color1: [0.4, 0.6, 1.6], drag: 0.3 });
      if (c.t > c.T * 0.5) danger = true;
      if (c.t >= c.T) {
        this.scene.remove(c.mesh);
        G.post.u.uFlash.value = 1.4; G.fx.shake = 2.0;
        const ix = near(c.tx, px), iz = near(c.tz, pz);
        G.fx.explosion(ix, c.ty, iz, 6, { ringColor: 0x9feaff, dust: [0.8, 0.9, 1] });
        G.fx.ring(ix, c.ty + 2, iz, 5, 160, 0xbff6ff, 3.5, 0.9);
        G.audio.play('comet_impact', { volume: 1 });
        // vapour column
        this.steam = { x: c.tx, z: c.tz, y: c.ty, t: 0 };
        const tf = G.terraform.s; tf.water = Math.min(100, tf.water + 65); tf.pressure = Math.min(100, tf.pressure + 10);
        if (c.b) c.b.used = true;
        this.comet = null;
        G.quests.event('comet_impact');
      }
    }
    if (this.steam && dt > 0) {
      const s = this.steam, previous = s.t; s.t += dt;
      // The vapour column is also the clock for the first rain.
      if (previous < 5 && s.t >= 5) {
        G.ui.say('LUMI', '물이에요... 이 별에 물이 생겼어요! 곧 비가 올 거예요.');
        this.startRain(55);
      }
      if (s.t < 40) for (let k = 0; k < 4; k++) G.particles.emit({ x: near(s.x, px) + rand(-6, 6), y: s.y + rand(0, 6), z: near(s.z, pz) + rand(-6, 6), vx: rand(-1, 1), vy: rand(4, 9), vz: rand(-1, 1), life: 6, size: 6, size1: 16, color: [0.85, 0.9, 0.95], drag: 0.2, additive: false, alpha: 0.35 });
      else this.steam = null;
    }
    // rain
    if (this.rain) {
      const r = this.rain; r.t += dt;
      const k = intensity(r, 5, 6);
      G.env.rain = k;
      // Surface weather draws the drops against the live terrain and waterline.
      if (Math.random() < dt * 0.12 * k) { G.post.u.uFlash.value = 0.5; setTimeout(() => G.audio.play('thunder', { volume: 0.8 }), 600); }
      if (r.t >= r.dur) { this.rain = null; G.env.rain = 0; G.quests.event('rain_end'); }
    }
    // quake
    if (this.quake) {
      const q = this.quake; q.t += dt; G.fx.shake = Math.max(G.fx.shake, 0.5 * (1 - q.t / q.dur));
      if (Math.random() < dt * 20) G.fx.puff(px + rand(-12, 12), P.p.y + rand(0, 4), pz + rand(-12, 12), [0.5, 0.35, 0.28], 3, 0.8);
      if (q.t >= q.dur) { this.quake = null; G.quests.event('quake_end'); }
    }
    // raid
    if (this.raid) {
      const r = this.raid; danger = true;
      const alive = G.entities.aliens.filter((a) => a.wave === 'raid').length;
      r.alive = alive; r.next -= dt;
      if ((alive === 0 || r.next <= 0) && r.i < r.waves.length - 1) {
        r.i++; r.next = 45;
        const w = r.waves[r.i]; const b = this.base(); const a = rand(0, Math.PI * 2);
        for (const kind of ['shardling', 'spitter', 'brute']) for (let k = 0; k < (w[kind] || 0); k++) {
          const d = rand(38, 50), aa = a + rand(-0.5, 0.5);
          G.entities.spawnAlien(kind, b.x + Math.cos(aa) * d, b.z + Math.sin(aa) * d, { wave: 'raid' });
        }
        G.ui.toast(`${r.name} — 웨이브 ${r.i + 1}/${r.total}`, 'warn');
        G.audio.play('alien_screech', { pitch: 0.7, volume: 0.9 });
      } else if (alive === 0 && r.i >= r.waves.length - 1) { this.raid = null; G.quests.event('raid_end'); G.ui.toast('습격을 막아냈습니다!'); G.audio.play('quest_complete'); }
    }
    // final siege
    if (this.siege) {
      const s = this.siege; s.t += dt; s.met -= dt; s.wave -= dt; danger = true;
      G.ui.countdown('발사까지', Math.max(0, s.dur - s.t));
      const pad = G.buildings.get('launchpad');
      if (pad) {
        if (pad.rocket) pad.rocketFire = 0.2 + 0.3 * Math.sin(G.t * 10) ** 2;
        if (s.met <= 0) { s.met = rand(1.4, 2.4); const a = rand(0, Math.PI * 2), d = rand(4, 30); this.spawnMeteor(pad.cx + Math.cos(a) * d, pad.cz + Math.sin(a) * d, { big: Math.random() < 0.15 }); }
        if (s.wave <= 0) {
          s.wave = 24; const a = rand(0, Math.PI * 2);
          for (let k = 0; k < 5; k++) { const kind = k < 3 ? 'shardling' : k === 3 ? 'spitter' : 'brute'; G.entities.spawnAlien(kind, pad.cx + Math.cos(a) * 42 + rand(-4, 4), pad.cz + Math.sin(a) * 42 + rand(-4, 4), { wave: 'siege' }); }
          G.ui.toast('외계 생명체가 발사대로 몰려옵니다!', 'warn');
        }
      }
      if (s.t >= s.dur) {
        const pd = G.buildings.get('launchpad');
        if (pd && pd.damaged) { s.t = s.dur - 45; G.ui.say('LUMI', '발사대가 부서졌어요! 다가가서 F로 수리하고 45초만 더 버텨요!', 5); }
        else { this.siege = null; G.ui.countdown(null); G.quests.event('siege_done'); }
      }
    }
    // hive: guards and the queen
    const hd = wdist(px, pz, SITES.hive.x, SITES.hive.z);
    if (hd < 42 && !this.guardsSpawned && has('ch3')) {
      this.guardsSpawned = true;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; G.entities.spawnAlien(i % 2 ? 'spitter' : 'shardling', SITES.hive.x + Math.cos(a) * 14, SITES.hive.z + Math.sin(a) * 14, { guard: { x: SITES.hive.x + Math.cos(a) * 14, z: SITES.hive.z + Math.sin(a) * 14 } }); }
    }
    if (hd > 80 && this.guardsSpawned && !G.entities.aliens.some((a) => a.guard && a.hp > 0)) this.guardsSpawned = false;
    if (hd < 24 && has('quest_queen') && !this.bossStarted) this.startBoss();
    if (this.boss) danger = true;
    // night spawns
    if (has('ch3') && G.sky.night > 0.55 && !has('siege_done')) {
      this.nightT -= dt;
      const free = G.entities.aliens.filter((a) => !a.wave && !a.guard).length;
      if (this.nightT <= 0 && free < (has('ch4') ? 4 : 3)) {
        this.nightT = rand(9, 15);
        const a = rand(0, Math.PI * 2), d = rand(30, 40);
        G.entities.spawnAlien(has('ch4') && Math.random() < 0.35 ? 'spitter' : 'shardling', px + Math.cos(a) * d, pz + Math.sin(a) * d);
      }
    }
    if (G.entities.aliens.some((a) => wdist(a.p.x, a.p.z, px, pz) < 26)) danger = true;
    this.danger = danger;
  }
}
