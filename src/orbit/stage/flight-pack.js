import { MathUtils, Vector3 } from 'three';
import { makeFlyer } from '../escape-creatures.js';

const { sin, cos, PI } = Math;
const { smoothstep } = MathUtils;
// span scales the art. Only the central core (r) can take a hit. The
// return-flight arena is 24 m wide, so the outer wings may cross its edges.
const species = {
  dart:   { name: '침날개', hp: 4, r: 1.45, span: 2.1, color: 0xff7332, points: 100 },
  mantis: { name: '낫날개', hp: 7, r: 1.8, span: 2.55, color: 0x65ffd9, points: 150 },
  bell:   { name: '별해파리', hp: 4, r: 1.5, span: 2.4, color: 0xffbc38, points: 110 },
  ray:    { name: '은하가오리', hp: 5, r: 1.65, span: 3.05, color: 0x34e9ff, points: 130 },
  sky:    { name: '폭풍날개', hp: 62, r: 3.9, span: 12.5, hover: 1.1, range: 34, color: 0x6edfff, points: 480,
    hint: '부채꼴 사격 · 경고선과 직각으로 회피하세요' },
  space:  { name: '성운포식자', hp: 82, r: 4.35, span: 17.5, hover: 1.8, range: 38, color: 0xff69bd, points: 620,
    hint: '회전하는 십자 사격 · 경고선 사이로 빠져나가세요' },
};

function aim(p, kind, wave, enraged) {
  const targets = [p.clone()];
  if (kind === 'dart' || kind === 'bell') return targets;
  if (kind === 'ray') return [-1,1].map(s => new Vector3(p.x+s*3.3,p.y,0));
  const cross = kind === 'space';
  const angle = wave * PI / (cross ? 4 : 2);
  const radius = enraged ? 2 : 1;
  for (let axis = 0; axis < (cross ? 2 : 1); axis++) {
    const a = angle + axis * PI / 2;
    for (let k = -radius; k <= radius; k++) {
      if (k) targets.push(new Vector3(p.x + k * 3.65 * cos(a), p.y + k * 3.65 * sin(a), 0));
    }
  }
  return targets;
}

export function spawnFlyers(g, { at, kind, duration }) {
  const def = species[kind];
  const boss = !!def.hint;
  const pace = boss ? 1 : .89;
  const warning = boss ? .6 : .75;
  if (!boss) {
    const tip = kind === 'bell' ? '황금 고리 · 곡선 끝을 피하세요'
      : kind === 'ray' ? '교차 쌍탄 · 두 궤적 사이로 통과하세요' : '경고선에서 벗어나세요';
    g.warn(def.name + ' 편대 · ' + tip, 1.8);
  }
  for (const side of boss ? [0] : [-1, 1]) {
    const { root: model, animate } = makeFlyer(kind);
    // The run disposes every mesh on removal. Keep the factory's shared
    // geometries alive for the other wingman and later escape attempts.
    model.traverse(mesh => {
      if (mesh.geometry) mesh.geometry = mesh.geometry.clone();
    });
    model.scale.setScalar(def.span);
    const p = model.position.set(side * 10, 0, -76);
    let wave = 0, next = boss ? 2 : side < 0 ? 1.1 : 2.4;
    let lastHp = def.hp, hurt = 0, glowUntil = -1;
    const obj = g.add({
      ...def, model, kind, role: boss ? 'miniboss' : 'flyer',
      onKill() {
        if (g.boss === obj) {
          g.boss = null;
          g.warn(def.name + ' 격파', 1.5);
        }
      },
      step(dt) {
        const age = g.t - at, left = duration - age;
        if (left <= 0) {
          if (g.boss === obj) {
            g.boss = null;
            g.warn(def.name + ' 이탈', 1.2);
          }
          g.remove(obj);
          return;
        }
        const entry = smoothstep(age * pace, 0, boss ? 1.85 : 1.15);
        const exit = 1 - smoothstep(left * pace, 0, 1.2);
        const approach = entry * (1 - exit);
        const sway = age * pace * (kind === 'space' ? .58 : .86);
        let x = boss ? 6.5 * sin(sway) : side * (5.4 + 2.6 * cos(sway * 1.75));
        let y = boss ? def.hover + 2.55 * sin(sway * 1.65) : side * 2.7 * sin(sway * 1.5);
        if (kind === 'bell') {
          x = side * (4.6 + 1.2 * cos(sway));
          y = 1.1 + 2.5 * sin(1.6 * sway + side);
        } else if (kind === 'ray') {
          x = side * 8.5 * cos(sway);
          y = side * (2.8 + .9 * sin(sway * 2));
        }
        const range = boss ? def.range : 32;
        p.set(x, y + exit * 14, -76 + approach * (76 - range + 4 * sin(sway)));
        model.rotation.set(-.5 * exit, -.015 * x, -.22 * cos(sway) * (side || 1));

        // One staggered salvo per wingman. The bosses speed up at half HP.
        // The existing volley freezes aim at the tell and cancels on death.
        if (age >= next && left > 2.2) {
          const enraged = boss && obj.hp <= def.hp / 2;
          g.volley(p, aim(g.p, kind, wave, enraged), warning, boss ? 34 : 30, obj);
          glowUntil = age + warning;
          next = boss ? age + (enraged ? 2 : 2.85) : Infinity;
          wave++;
        }
        hurt = obj.hp < lastHp ? 1 : Math.max(0, hurt - 7 * dt);
        lastHp = obj.hp;
        animate(age + (side + 1) * .21, Math.max(0, (glowUntil - age) / warning), hurt);
      },
    });
    if (boss) g.boss = obj;
  }
}
