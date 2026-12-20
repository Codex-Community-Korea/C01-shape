// Crystal jellies: small, harmless gel creatures that hop around from the first minutes of the game.
// They never attack. They wander, come closer to look at a calm player, flee from drills, jets and aliens,
// and puff out an oxygen bubble when petted (F).
import * as THREE from 'three';
import { G, has, flag } from '../core/state.js';
import { near, wdelta, wrapf, rand, clamp } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { curveObject } from '../render/curve.js';
import { createFieldJelly as createJelly } from '../render/jelly-shell.js';

const NATURAL = new Set([B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT, B.GRASS].filter((v) => v != null));
const HUES = [0.5, 0.86, 0.13, 0.56, 0.33, 0.76];

// model: translucent gel shell, glowing core, eyes, crystal nubs
export function createClassicJelly(hue) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const gel = new THREE.Color().setHSL(hue, 0.72, 0.5);
  const crystal = new THREE.Color().setHSL(hue, 0.68, 0.75);
  const shellGeo = new THREE.SphereGeometry(0.45, 32, 20);
  const pos = shellGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < 0) pos.setY(i, y * (0.25 / 0.45)); }
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, new THREE.MeshPhysicalMaterial({
    color: gel, emissive: gel, emissiveIntensity: 0.22, roughness: 0.15, transparent: true, opacity: 0.74,
    clearcoat: 0.5, clearcoatRoughness: 0.2, sheen: 0.65, sheenColor: crystal, sheenRoughness: 0.5,
  }));
  shell.position.y = 0.25; shell.renderOrder = 1; shell.castShadow = true;
  body.add(shell);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), new THREE.MeshStandardMaterial({ color: crystal, emissive: gel, emissiveIntensity: 1.6, roughness: 0.35 }));
  core.position.set(0, 0.27, 0.06);
  body.add(core);
  const eyeGeo = new THREE.SphereGeometry(0.05, 20, 12), dotGeo = new THREE.SphereGeometry(0.013, 12, 8);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x090c15, roughness: 0.1 });
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9 });
  const eyes = [-1, 1].map((side) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.145, 0.35, 0.43);
    const dot = new THREE.Mesh(dotGeo, dotMat); dot.position.set(-0.014, 0.018, 0.042); eye.add(dot);
    body.add(eye);
    return eye;
  });
  const nubGeo = new THREE.OctahedronGeometry(1);
  const nubMat = new THREE.MeshStandardMaterial({ color: crystal, emissive: crystal, emissiveIntensity: 0.45, roughness: 0.24 });
  const nubs = [[-0.15, 0.662, 0.015, 0.036, 0.066, 0.28], [0.01, 0.698, -0.04, 0.042, 0.079, -0.12], [0.15, 0.657, 0.055, 0.032, 0.056, -0.36]]
    .map(([x, y, z, w, h, tilt]) => { const n = new THREE.Mesh(nubGeo, nubMat); n.position.set(x, y, z); n.scale.set(w, h, w); n.rotation.z = tilt; body.add(n); return { n, y }; });
  const POSES = [[0, 1, 1], [0.15, 0.75, 1.15], [0.32, 1.2, 0.9], [0.8, 1.2, 0.9], [0.92, 0.7, 1.2], [1, 1, 1]];
  const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
  function update(s) {
    const breath = Math.sin(s.t * 2.1);
    const iy = 1 + 0.04 * breath, ixz = 1 / iy;
    let sy = iy, sxz = ixz;
    if (s.hop >= 0 && s.hop <= 1) {
      const i = Math.max(1, POSES.findIndex(([ph]) => ph >= s.hop && ph > 0));
      const [a, fy, fxz] = POSES[i - 1], [b, ty, txz] = POSES[i];
      const k = ss(s.hop, a, b);
      sy = lerp(a === 0 ? iy : fy, b === 1 ? iy : ty, k); sxz = lerp(a === 0 ? ixz : fxz, b === 1 ? ixz : txz, k);
    }
    if (s.joy > 0) { const j = Math.sin(s.joy * 26) * s.joy * 0.35; sy *= 1 + j; sxz *= 1 - j * 0.5; }
    body.scale.set(sxz, sy, sxz);
    core.scale.setScalar(1 + 0.055 * breath + s.joy * 0.4);
    core.material.emissiveIntensity = 1.4 + 0.15 * breath + 0.7 * s.alert + 1.6 * s.joy + s.night * 1.2;
    shell.material.emissiveIntensity = 0.2 + s.night * 0.35 + s.joy * 0.5;
    const es = 1 + 0.14 * s.alert;
    for (const e of eyes) e.scale.set(es, s.blink ? 0.1 : es, es);
    nubs.forEach(({ n, y }, i) => { n.position.y = y + (0.007 + 0.004 * s.speed) * Math.sin(s.t * 3.1 + i * 1.7); });
  }
  return { group, body, update };
}

export class Critters {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.spawnT = 2;
    this.seed = 7;
  }

  cap() {
    if (G.mode !== 'play' || !G.quests) return 0;
    const ci = G.quests.ci || 0, si = G.quests.si || 0;
    if (ci === 0 && si < 1) return 0; // let the very first steps breathe
    const bio = G.terraform && G.terraform.s ? G.terraform.s.bio / 100 : 0;
    return ci === 0 ? 3 : Math.round(4 + clamp(bio, 0, 1) * 5);
  }

  natural(x, z) {
    const gy = G.world.groundY(Math.floor(x), Math.floor(z));
    if (gy < 1) return null;
    const id = G.world.get(Math.floor(x), gy, Math.floor(z));
    return NATURAL.has(id) ? gy : null;
  }

  spawn() {
    const P = G.player.p;
    for (let tries = 0; tries < 8; tries++) {
      const a = rand(0, Math.PI * 2), d = rand(20, 34);
      const c = this.spawnAt(P.x + Math.cos(a) * d, P.z + Math.sin(a) * d);
      if (c) return c;
    }
    return null;
  }

  spawnAt(x, z) {
    {
      const gy = this.natural(x, z);
      if (gy == null) return null;
      if (G.buildings && G.buildings.list.some((b) => Math.hypot(wdelta(b.cx, x), wdelta(b.cz, z)) < 9)) return null;
      const m = createJelly(HUES[this.seed++ % HUES.length]);
      curveObject(m.group);
      this.scene.add(m.group);
      const c = {
        m, p: { x: wrapf(x), y: gy + 1, z: wrapf(z) }, heading: rand(0, Math.PI * 2), yaw: 0,
        state: 'idle', wait: rand(0.5, 2), hop: -1, from: null, to: null, hopDur: 0.55, hopH: 0.6,
        alert: 0, joy: 0, blinkT: rand(1, 4), blink: false, petCd: 0, scale: 0,
      };
      this.list.push(c);
      return c;
    }
  }

  pop(c,point) {
    const i=this.list.indexOf(c);
    if(i<0)return;
    this.list.splice(i,1);
    this.scene.remove(c.m.group);
    // Geometry is shared by all field jellies. Only materials are per animal.
    const materials=new Set();
    c.m.group.traverse(o=>{if(o.material)materials.add(o.material);});
    for(const mat of materials)mat.dispose();
    G.audio.play('hit',{volume:.5,pitch:1.5});
    G.fx.burst(point.x,point.y,point.z,{n:18,speed:3.5,life:.44,size:.15,size1:.01,
      color:[.45,2.3,2.7],gravity:6,up:true});
  }

  // the player can pet a jelly with F; returns true when handled
  tryPet() {
    const P = G.player;
    let best = null, bd = 2.9;
    for (const c of this.list) {
      const d = Math.hypot(wdelta(c.p.x, P.p.x), c.p.y - P.p.y, wdelta(c.p.z, P.p.z));
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return false;
    best.joy = 1; best.state = 'idle'; best.wait = 1.6; best.alert = 0;
    const x = near(best.p.x, P.p.x), z = near(best.p.z, P.p.z);
    G.audio.play('jelly_coo', { volume: 0.6 });
    G.fx.sparks(x, best.p.y + 0.7, z, [1.6, 2.4, 2.6], 10, 2.5);
    if (best.petCd <= 0) {
      best.petCd = 25;
      const add = Math.min(8, P.maxO2 - P.o2);
      P.o2 = Math.min(P.maxO2, P.o2 + 8);
      G.ui.toast(`젤리가 산소 방울을 뿜었어요${add > 0.5 ? ` · O₂ +${Math.round(add)}` : ''}`, 'ok');
      if (G.stats) G.stats.pets = (G.stats.pets || 0) + 1;
    } else G.ui.toast('젤리가 기분 좋게 출렁여요', 'info');
    if (G.happen) G.happen.petted(best);
    if (flag('jelly_pet')) G.ui.say('LUMI', '귀여워라! 이 아이들은 몸속에서 산소를 만들어요. 숨이 모자랄 때 찾아와도 좋겠어요.');
    return true;
  }

  update(dt) {
    if (G.mode !== 'play' && G.mode !== 'paused' && !(G.fate && G.fate.doom)) return;
    if (!G.world || !G.player) return;
    const P = G.player.p;
    const cap = this.cap();
    this.spawnT -= dt;
    if (this.spawnT <= 0) { this.spawnT = rand(5, 9); if (this.list.length < cap) this.spawn(); }
    const night = G.sky ? G.sky.night : 0;
    const drilling = G.player.mine && G.player.mine.prog > 0;
    const loud = G.player.jetting || drilling || G.player.speed > 6.5;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      const dx = wdelta(P.x, c.p.x), dz = wdelta(P.z, c.p.z);
      const dist = Math.hypot(dx, dz);
      if (dist > 75 || (!c.herd && this.list.length > cap + 1 && dist > 40)) { this.scene.remove(c.m.group); this.list.splice(i, 1); continue; }
      c.petCd -= dt; c.joy = Math.max(0, c.joy - dt * 0.9);
      // threats: noisy player close by, or any alien nearby
      let threat = null;
      if (loud && dist < 7.5) threat = { x: dx, z: dz };
      if (!threat && G.entities) for (const a of G.entities.aliens) {
        const ax = wdelta(a.p.x, c.p.x), az = wdelta(a.p.z, c.p.z);
        if (ax * ax + az * az < 64) { threat = { x: ax, z: az }; break; }
      }
      c.alert = threat ? 1 : Math.max(0, c.alert - dt * 0.6);
      if (c.state === 'idle') {
        c.wait -= dt;
        if (dist < 11 && !threat && !c.drift) c.heading = Math.atan2(dx, dz); // look at the visitor
        if (c.wait <= 0 || (threat && c.wait > 0.15)) {
          let dir, len = rand(1.1, 2), dur = 0.55, hh = rand(0.4, 0.65);
          if (threat) { dir = Math.atan2(-threat.x, -threat.z) + rand(-0.5, 0.5); len = rand(2.4, 3.1); dur = 0.42; hh = 0.75; }
          else if (c.drift) { dir = c.heading + rand(-0.35, 0.35); len = rand(1.8, 2.4); }
          else if (dist < 11 && dist > 3.2 && c.joy <= 0) dir = Math.atan2(dx, dz) + rand(-0.4, 0.4);
          else dir = c.heading + rand(-1.2, 1.2);
          const tx = c.p.x + Math.sin(dir) * len, tz = c.p.z + Math.cos(dir) * len;
          const gy = this.natural(tx, tz);
          if (gy != null && Math.abs(gy + 1 - c.p.y) < 1.3) {
            c.state = 'hop'; c.hop = 0; c.hopDur = dur; c.hopH = hh; c.heading = dir;
            c.from = { x: c.p.x, y: c.p.y, z: c.p.z }; c.to = { x: tx, y: gy + 1, z: tz };
            if (dist < 16) G.audio.play('jelly_hop', { volume: threat ? 0.35 : 0.22, pitch: rand(0.9, 1.25) });
          } else { c.heading += rand(1.5, 3); c.wait = 0.3; }
          if (c.state === 'idle') c.wait = Math.max(c.wait, 0.3);
        }
      } else {
        c.hop += dt / c.hopDur;
        const t = Math.min(1, c.hop);
        const air = clamp((t - 0.15) / 0.65, 0, 1);
        c.p.x = c.from.x + wdelta(c.to.x, c.from.x) * air; c.p.z = c.from.z + wdelta(c.to.z, c.from.z) * air;
        c.p.y = c.from.y + (c.to.y - c.from.y) * air + 4 * c.hopH * air * (1 - air);
        if (t >= 1) {
          c.p.x = wrapf(c.to.x); c.p.z = wrapf(c.to.z); c.p.y = c.to.y;
          c.state = 'idle'; c.hop = -1; c.wait = threat ? 0.05 : rand(0.8, 3.2);
          if (G.world.groundY(Math.floor(c.p.x), Math.floor(c.p.z)) + 1 < c.p.y - 1.5) c.p.y = G.world.groundY(Math.floor(c.p.x), Math.floor(c.p.z)) + 1;
        }
      }
      // first sighting
      if (dist < 13 && !has('jelly_seen') && G.mode === 'play' && !(G.ui && G.ui.talking)) {
        flag('jelly_seen');
        G.ui.say('LUMI', '저기요, 말랑한 생명체예요! 공격하지 않는 순한 아이들이에요. 가까이 가서 F를 누르면 쓰다듬을 수 있어요.');
      }
      c.blinkT -= dt; if (c.blinkT <= 0) { c.blink = !c.blink; c.blinkT = c.blink ? 0.12 : rand(1.5, 4.5); }
      const da = Math.atan2(Math.sin(c.heading - c.yaw), Math.cos(c.heading - c.yaw));
      c.yaw += da * Math.min(1, dt * 8);
      c.scale = Math.min(1, c.scale + dt * 1.5);
      const g = c.m.group;
      g.position.set(near(c.p.x, P.x), c.p.y - 0.02, near(c.p.z, P.z));
      g.rotation.y = c.yaw;
      g.scale.setScalar(0.25 + 0.75 * c.scale);
      g.visible = dist < 70;
      c.m.update({ t: G.t + i * 1.3, hop: c.hop, speed: c.state === 'hop' ? 1 : 0, alert: c.alert, blink: c.blink, joy: c.joy, night });
    }
  }

  clear() { for (const c of this.list) this.scene.remove(c.m.group); this.list = []; }
}
