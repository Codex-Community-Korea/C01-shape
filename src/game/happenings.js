// World happenings: small unscripted events between quest beats so the planet keeps doing things.
// Every 70-130 s of calm play the director picks one that suits the current stage and time of day.
import * as THREE from 'three';
import { G, has, flag } from '../core/state.js';
import { near, wdelta, wrapf, rand, pick, clamp } from '../core/constants.js';
import { curveU, CURVE_VERT } from '../render/curve.js';

// A twisting, semi-transparent dust funnel so the whirlwind reads as a shape, not just loose particles.
function makeFunnel() {
  const geo = new THREE.CylinderGeometry(4.6, 0.8, 19, 48, 28, true);
  geo.translate(0, 9.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCurve: curveU.uCurve, uT: { value: 0 }, uFade: { value: 0 }, uLight: { value: 1 }, uLayer: { value: 0 } },
    vertexShader: CURVE_VERT + `
      uniform float uT, uLayer;
      varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv; vec3 p = position; float h = clamp(p.y / 19.0, 0.0, 1.0); vH = h;
        float a = p.y * 0.22 + uT * (2.4 + uLayer * 0.8);
        float c = cos(a), s = sin(a);
        p.xz = mat2(c, -s, s, c) * p.xz * (1.0 - uLayer * 0.28);
        p.x += sin(p.y * 0.26 + uT * 1.3) * h * 1.4; p.z += cos(p.y * 0.21 + uT * 1.1) * h * 1.1;
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * vec3(p.x, 0.0, p.z));
        gl_Position = projectionMatrix * viewMatrix * curveWorld(wp);
      }`,
    fragmentShader: `
      uniform float uT, uFade, uLight, uLayer;
      varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vW;
      float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hsh(i), hsh(i + vec2(1, 0)), f.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 q = vec2(vUv.x * 7.0 + vUv.y * 3.0 - uT * (1.6 + uLayer), vUv.y * 5.0 - uT * 0.9);
        float n = vn(q) * 0.6 + vn(q * 2.3 + 4.1) * 0.4;
        float streak = smoothstep(0.35, 0.85, n);
        vec3 v = normalize(cameraPosition - vW);
        float rim = 1.0 - abs(dot(normalize(vN), v)); rim = clamp(rim, 0.0, 1.0); rim = rim * rim;
        float ends = smoothstep(0.0, 0.12, vH) * (1.0 - smoothstep(0.7, 1.0, vH));
        float a = (0.26 + 0.6 * rim) * (0.3 + 0.7 * streak) * ends * uFade * (0.62 - uLayer * 0.22);
        vec3 col = mix(vec3(0.62, 0.38, 0.26), vec3(0.95, 0.74, 0.56), streak * 0.6 + vH * 0.3) * uLight;
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const m = i ? mat.clone() : mat; m.uniforms.uCurve = curveU.uCurve; m.uniforms.uLayer.value = i;
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 5 + i; g.add(mesh);
  }
  g.visible = false;
  return g;
}

const NAMES = {
  debris: '궤도 잔해 낙하', star: '별똥별', erupt: '간헐천 대분출', devil: '먼지 회오리', herd: '젤리 무리',
};

export class Happenings {
  constructor(scene) {
    this.scene = scene;
    this.timer = 75; // first one after the opening tutorial has had room
    this.cur = null;
    this.count = 0;
    this.funnel = makeFunnel(); scene.add(this.funnel);
  }

  calm() {
    const E = G.events;
    if (!E || E.danger || E.storm || E.shower || E.raid || E.boss || E.siege) return false;
    if (G.mode !== 'play' || !G.quests || G.cine && G.cine.active) return false;
    if (G.quests.ci === 0 && G.quests.si < 6) return false; // finish the tutorial first
    return true;
  }

  marker() { return this.cur && this.cur.x != null ? { x: this.cur.x, z: this.cur.z } : null; }

  pickSpot(min, max) {
    const P = G.player.p;
    for (let k = 0; k < 10; k++) {
      const a = rand(0, Math.PI * 2), d = rand(min, max);
      const x = wrapf(P.x + Math.cos(a) * d), z = wrapf(P.z + Math.sin(a) * d);
      if (G.buildings && G.buildings.list.some((b) => Math.hypot(wdelta(b.cx, x), wdelta(b.cz, z)) < 10)) continue;
      const gy = G.world.groundY(Math.floor(x), Math.floor(z));
      if (gy > 2) return { x, z, gy };
    }
    return null;
  }

  start(kind) {
    const night = G.sky && G.sky.night > 0.5;
    if (!kind) {
      const opts = ['debris', 'erupt', 'devil', 'herd'];
      if (night) opts.push('star', 'star');
      if (has('drill2')) opts.push('star');
      kind = pick(opts.filter((k) => k !== this.last));
    }
    this.last = kind;
    const ok = this['start_' + kind]();
    if (!ok) return false;
    this.count++;
    G.ui.toast(`✶ 이벤트 · ${NAMES[kind]} — 나침반의 ✶ 표식`, 'info');
    G.audio.play('notify', { volume: 0.7 });
    return true;
  }

  // SOLACE debris re-entering: a burning capsule with salvage
  start_debris() {
    const s = this.pickSpot(28, 48); if (!s) return false;
    const late = has('drill2');
    const loot = late ? { circuit: 2, glass: 3, cell: 1, scrap: 4 } : { scrap: 6, circuit: 1, glass: 2 };
    const crate = G.entities.dropCrate(s.x, s.z, loot, { id: 'debris' });
    this.cur = { kind: 'debris', x: s.x, z: s.z, t: 0, dur: 90, crate };
    G.ui.say('LUMI', '하늘을 봐요! 우리 배의 잔해가 궤도에서 떨어지고 있어요. 쓸 만한 부품이 남아 있을지도 몰라요!');
    return true;
  }

  // shooting star: lands as a glowing crater of meteorite with a crystal heart
  start_star() {
    const s = this.pickSpot(32, 55); if (!s) return false;
    G.events.spawnMeteor(s.x, s.z, { big: true, star: true, T: 5.5 });
    this.cur = { kind: 'star', x: s.x, z: s.z, t: 0, dur: 100 };
    G.ui.say('LUMI', has('drill2') ? '별똥별이에요! 떨어진 자리에 이리듐과 결정이 박혀 있을 거예요.' : '별똥별이에요! 운석은 단단해서 드릴 Mk II가 있어야 캘 수 있어요. 위치는 기억해 둬요.');
    return true;
  }

  // a geyser erupts three times higher for a while and throws ice
  start_erupt() {
    if (!G.play || !G.play.geysers) return false;
    const P = G.player.p;
    let best = null, bd = 90;
    for (const g of G.play.geysers) { const d = Math.hypot(wdelta(g.x, P.x), wdelta(g.z, P.z)); if (d < bd && d > 8) { bd = d; best = g; } }
    if (!best) return false;
    best.super = 30;
    this.cur = { kind: 'erupt', x: best.x, z: best.z, t: 0, dur: 32, g: best, spit: 0 };
    G.ui.say('LUMI', '저 간헐천, 압력이 엄청나요! 지금 타면 평소보다 훨씬 높이 날아요. 얼음 덩어리도 뿜어내고 있어요!');
    return true;
  }

  // dust devil: a wandering whirlwind that lifts and spins whoever walks in
  start_devil() {
    const s = this.pickSpot(22, 36); if (!s) return false;
    const P = G.player.p;
    const a = Math.atan2(wdelta(P.z, s.z), wdelta(P.x, s.x)) + rand(-0.8, 0.8);
    this.cur = { kind: 'devil', x: s.x, z: s.z, t: 0, dur: 45, vx: Math.cos(a) * 2.2, vz: Math.sin(a) * 2.2, lifted: false };
    G.ui.say('LUMI', '먼지 회오리예요! 안으로 들어가면 빙글빙글 하늘로 올라가요. 재밌겠다… 아니, 조심해요!');
    return true;
  }

  // a herd of jellies migrates across; pet three of them for a gift
  start_herd() {
    if (!G.critters) return false;
    const s = this.pickSpot(24, 34); if (!s) return false;
    const herd = [];
    for (let i = 0; i < 6; i++) {
      const c = G.critters.spawnAt(s.x + rand(-3, 3), s.z + rand(-3, 3));
      if (c) { c.herd = true; herd.push(c); }
    }
    if (herd.length < 3) return false;
    this.cur = { kind: 'herd', x: s.x, z: s.z, t: 0, dur: 80, herd, petted: new Set(), dir: rand(0, Math.PI * 2) };
    G.ui.say('LUMI', '젤리 무리가 이동하고 있어요! 세 마리를 쓰다듬어 주면 뭔가 줄지도 몰라요.');
    return true;
  }

  petted(c) {
    const e = this.cur;
    if (!e || e.kind !== 'herd' || !e.herd.includes(c)) return;
    e.petted.add(c);
    if (e.petted.size === 3) {
      G.inv.add('crystal', 2); G.inv.add('water', 4);
      G.player.o2 = G.player.maxO2;
      G.audio.play('pickup_rare');
      G.ui.toast('젤리 무리의 선물 — 오로라이트 결정 2 · 물 4 · 산소 가득', 'ok');
      e.t = e.dur;
    }
  }

  update(dt) {
    if (this.funnel && !(this.cur && this.cur.kind === 'devil')) this.funnel.visible = false;
    if (!G.player || !G.world) return;
    const e = this.cur;
    if (!e) {
      if (this.calm()) { this.timer -= dt; if (this.timer <= 0) { this.timer = rand(70, 130); this.start(); } }
      return;
    }
    e.t += dt;
    const P = G.player.p;
    if (e.kind === 'debris' && e.crate && (e.crate.opened || !G.entities.crates.includes(e.crate))) e.t = e.dur;
    if (e.kind === 'erupt') {
      e.spit -= dt;
      if (e.spit <= 0 && e.t < e.dur - 2) {
        e.spit = 3.5;
        const gy = G.world.groundY(Math.floor(e.x), Math.floor(e.z)) + 1;
        const a = rand(0, Math.PI * 2), d = rand(2.5, 5);
        G.entities.spawnDrop && G.entities.spawnDrop('ice', 1, near(e.x, P.x) + Math.cos(a) * d, gy + 6, near(e.z, P.z) + Math.sin(a) * d);
      }
      if (e.t >= e.dur && e.g) e.g.super = 0;
    }
    if (e.kind === 'devil') this.devil(e, dt);
    if (e.kind === 'herd') {
      for (const c of e.herd) { c.heading = e.dir; c.drift = 1; }
      const alive = e.herd.filter((c) => G.critters.list.includes(c));
      if (alive.length) { e.x = wrapf(alive.reduce((s, c) => s + near(c.p.x, alive[0].p.x), 0) / alive.length); e.z = wrapf(alive.reduce((s, c) => s + near(c.p.z, alive[0].p.z), 0) / alive.length); }
    }
    if (e.t >= e.dur) { if (e.kind === 'herd') for (const c of e.herd) { c.herd = false; c.drift = 0; } if (e.kind === 'erupt' && e.g) e.g.super = 0; this.cur = null; }
  }

  devil(e, dt) {
    const P = G.player;
    e.x = wrapf(e.x + e.vx * dt); e.z = wrapf(e.z + e.vz * dt);
    if (this.funnel) {
      const F = this.funnel, gy0 = G.world.groundY(Math.floor(e.x), Math.floor(e.z)) + 0.6;
      F.visible = true; F.position.set(near(e.x, P.p.x), gy0, near(e.z, P.p.z));
      const el = Math.cos((G.dayTime - 0.25) * Math.PI * 2), light = 0.22 + 0.78 * clamp(el * 2 + 0.3, 0, 1);
      const fd = clamp(Math.min(e.t / 3, (e.dur - e.t) / 4), 0, 1);
      for (const m of F.children) { m.material.uniforms.uT.value = G.t; m.material.uniforms.uFade.value = fd; m.material.uniforms.uLight.value = light; }
    }
    if (Math.random() < dt * 0.4) { const a = Math.atan2(e.vz, e.vx) + rand(-0.9, 0.9); e.vx = Math.cos(a) * 2.2; e.vz = Math.sin(a) * 2.2; }
    const gx = Math.floor(e.x), gz = Math.floor(e.z);
    const gy = G.world.groundY(gx, gz) + 1;
    const rx = near(e.x, P.p.x), rz = near(e.z, P.p.z);
    // swirling dust column
    const fade = clamp(Math.min(e.t / 3, (e.dur - e.t) / 4), 0, 1);
    const n = Math.floor(dt * 90 * fade + Math.random());
    for (let i = 0; i < n; i++) {
      const h = rand(0, 16), a = rand(0, Math.PI * 2) + G.t * 4, r = 0.6 + h * 0.22;
      G.particles.emit({ x: rx + Math.cos(a) * r, y: gy + h, z: rz + Math.sin(a) * r, vx: -Math.sin(a) * 5, vy: rand(2, 5), vz: Math.cos(a) * 5, life: rand(0.9, 1.6), size: rand(0.5, 1.1), size1: rand(1.4, 2.4), color: [0.62, 0.38, 0.26], alpha: 0.5 * fade, additive: false, drag: 0.6 });
    }
    // lift whoever stands inside
    const dx = P.p.x - rx, dz = P.p.z - rz, d = Math.hypot(dx, dz);
    if (d < 2.6 && P.p.y < gy + 18 && fade > 0.3) {
      const k = 1 - d / 2.6;
      P.v.y = Math.min(P.v.y + 34 * k * dt, 10);
      P.v.x += (-dz / (d + 0.01)) * 9 * k * dt - dx * 1.5 * dt; P.v.z += (dx / (d + 0.01)) * 9 * k * dt - dz * 1.5 * dt;
      P.yaw += 2.2 * k * dt;
      if (!e.lifted) { e.lifted = true; if (flag('devil_ride')) G.ui.toast('회오리 탑승! 꼭대기에서 Space로 부스트하면 멀리 날아가요', 'ok'); }
    }
  }
}
