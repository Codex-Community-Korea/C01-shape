import { MathUtils, Vector3 } from 'three';
import * as shapes from './belt-models.js';
import { spawnFlyers } from './flight-pack.js';
import { supply, spawnSupply } from './supply.js';
import { ENERGY_CAP } from './capacity.js';

const { abs, cos, hypot, PI, sin } = Math;
const V = (...p) => new Vector3(...p);
const sections = [
  { at: 0, name: '암석 회랑', hint: '큰 암석은 두 번 갈라집니다 · 초록 고리 안으로 통과해 배율을 올리세요' },
  { at: 42, name: '중력의 가장자리', hint: '왜소행성의 테두리를 스쳐 가속하고 충돌 경로를 피하세요' },
  { at: 84, name: '운석 소나기', hint: '화면 양옆의 경고를 따라 낙하 방향을 읽으세요 · 방어막 확인' },
  { at: 125, name: '저공 통과', hint: '분화구가 밝아지면 불기둥 옆으로 빠져나가세요' },
  { at: 165, name: '붕괴하는 소행성', hint: '45초 안에 중심 암괴를 파괴하고 마지막 틈으로 탈출하세요' },
];

const rock = (at, x, y, r) => ({ at, type: 'rock', x, y, z: -88, r });
const ring = (at, x, y, spin) => ({ at, type: 'ring', x, y, z: -100, spin });
const comet = (at, side, y) => ({ at, type: 'comet', x: side * 14, y, z: -91 });
const well = (at, x, y) => ({ at, type: 'well', x, y, z: -100 });
const crash = (at, x, y) => ({ at, type: 'crash', x, y, z: -43 });
const rain = (at, side) => ({ at, type: 'rain', side });
const vent = (at, x, height) => ({ at, type: 'vent', x, y: -9, z: -87, height });

// Keep the flying encounters clear of the rocks and the collapse timer.
const events = [
  rock(.3, -8, 1, 3.4), rock(.3, 8, -1, 3.4),
  { at: 3, role: 'swarm', count: 4, x: 0, y: 0, z: -78 },
  rock(8, 1, 2, 2.7), rock(9, -6, -3, 2), ring(12, -3, 0, .58),
  { at: 12.5, type: 'flyer', kind: 'bell', duration: 5.5 },
  comet(17, 1, 2), rock(20, 7, 0, 2.8), supply(21, -1, 1, true), ring(23, 4, 1, -.75),
  { at: 27, type: 'flyer', kind: 'mantis', duration: 5.5 },
  ring(33, -4, 2, .9), ring(37, 4, -1, -.73),

  well(42, -9, 2), ring(47, 3, 1, -.8), crash(51, -2, 2),
  comet(56, -1, 1), well(61, 9, -1), rock(63, -5, 3, 2.3),
  crash(66, 3, -1), { at: 68.7, type: 'flyer', kind: 'ray', duration: 5.6 },
  ring(71, -4, 0, .8), well(75, -9, -2), crash(79, 0, 0),

  rain(84, -1), comet(88, 1, -2), rain(93, 1), supply(95.5, 1, -1), ring(98, 2, -2, .89),
  crash(102, -3, 3), rain(107, -1), comet(111, -1, 0), rain(116, 1),
  ring(120, 0, 0, .7),

  vent(125, -9, 15), vent(128, 5, 17), vent(131, 0, 12),
  vent(134, -7, 16), vent(134, 7, 16), supply(136.6, -1, 2.5), ring(137, 1, 3, .68),
  vent(140, 0, 18),
  { at: 144, type: 'flyer', kind: 'space', duration: 16 },
  ring(160, -2, 1, -.85),

  { at: 165, type: 'collapse', x: 0, y: 0, z: -87, limit: 45 },
];

function impact(g, p, speed, material = 'rock') {
  const n = V(g.p.x - p.x, g.p.y - p.y, 1).normalize();
  g.hurt(n, speed, material);
}

// Use the crossing of the pilot's plane for a single hit, even on slow
// frames. Briefly flashing fragments born on top of the ship are harmless.
export function spawnRock(g, event) {
  const { x, y, z = -84, r = 2.5, vx = 0, vy = 0, speed = 23, depth = 0 } = event;
  const model = shapes.stone(r, x + y);
  const p = model.position.set(x, y, z);
  const born = g.t, flight = -z / speed;
  const obj = g.add({
    model, r, hp: 1, points: 15, depth,
    step(dt) {
      const age = g.t - born;
      p.set(x + vx * age, y + vy * age, z + speed * age);
      model.rotation.x += dt * (.55 + depth);
      model.rotation.y += dt * .72;
      if (flight - age <= .6) model.material.emissive.setHex(0xb64a12);
      if (p.z < 0) return;
      if (flight >= .5 && hypot(g.p.x - x - vx * flight, g.p.y - y - vy * flight) < r + .8) {
        impact(g, p, 52 + r * 9);
        g.burst(p, 0xffbf70, r);
      }
      g.remove(obj);
    },
    onKill() {
      if (depth === 2) return;
      const count = r > 2.4 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const angle = (i / count + depth * .2) * 2 * PI + .46;
        const dx = cos(angle), dy = sin(angle);
        spawnRock(g, {
          x: p.x + dx * r * .6, y: p.y + dy * r * .6, z: p.z,
          vx: vx + 3 * dx, vy: vy + 3 * dy, speed, depth: depth + 1, r: r * .54,
        });
      }
    },
  });
  return obj;
}

function rotatingRing(g, e) {
  const a = 5.3, b = 3.1;
  const model = shapes.gate(a, b, false);
  const p = model.position.set(e.x, e.y, e.z);
  let passed = false;
  const obj = g.add({
    model, r: a + 3,
    step() {
      const t = g.t - e.at, angle = e.spin * t;
      model.rotation.z = angle;
      p.set(e.x + 1.7 * cos(angle), e.y + 1.4 * sin(angle), e.z + t * 23);
      if (!passed && p.z >= 0) {
        passed = true;
        // Rotate the pilot back into the ellipse instead of testing a disc.
        const dx = g.p.x - p.x, dy = g.p.y - p.y;
        const u = dx * cos(angle) + dy * sin(angle);
        const v = dy * cos(angle) - dx * sin(angle);
        if (hypot(u / a, v / b) < 1) {
          g.award(150, true);
          g.warn('정밀 통과 · 배율 상승', 1);
        } else if (hypot(u / (a + 3), v / (b + 3)) < 1) impact(g, p, 74);
      }
      if (p.z > 6) g.remove(obj);
    },
  });
}

function iceComet(g, e) {
  const tail = V(Math.sign(e.x) * 12, 1.2, -19);
  const { model, body } = shapes.comet(tail);
  const p = model.position.set(e.x, e.y, e.z);
  let slowed = false, passed = false;
  g.warn('얼음 혜성 · 본체 파괴 시 에너지 회복', 1.55);
  const obj = g.add({
    model, r: 1.9, hp: 3, points: 80,
    onKill() {
      g.energy = Math.min(ENERGY_CAP, g.energy + 40);
      g.warn('혜성 핵 파괴 · 에너지 회복', 1.25);
    },
    step(dt) {
      const t = g.t - e.at;
      p.set(e.x * (1 - t * .34), e.y, e.z + t * 23);
      body.rotation.y += dt;
      if (!passed && p.z >= 0) {
        passed = true;
        if (hypot(p.x - g.p.x, p.y - g.p.y) < 2.7) {
          impact(g, p, 69, 'ice');
          g.remove(obj);
          return;
        }
      }
      const u = -p.z / tail.z;
      if (u > 1) return g.remove(obj);
      if (u > 0 && !slowed && hypot(g.p.x - p.x - tail.x * u, g.p.y - p.y - tail.y * u) < .8 + 2.7 * u) {
        slowed = true;
        g.slow = 2.3;
        g.warn('얼음 꼬리 접촉 · 감속', 1.2);
      }
    },
  });
}

function gravityWell(g, e) {
  const model = shapes.dwarf();
  const p = model.position.set(e.x, e.y, e.z);
  g.warn('중력 우물 · 보라색 궤도를 스치면 가속', 1.8);
  let passed = false;
  const obj = g.add({
    model, r: 4.1,
    step(dt) {
      p.z = e.z + (g.t - e.at) * 23;
      model.rotation.y += dt * .22;
      const dx = p.x - g.p.x, dy = p.y - g.p.y, d = hypot(dx, dy);
      // A softened inverse-square pull near the body. The benefit only
      // applies on departure from a close pass, never on direct impact.
      if (!passed) {
        const pull = 64 * dt / (d * d + p.z * p.z + 24);
        g.p.x = MathUtils.clamp(g.p.x + dx * pull, -12, 12);
        g.p.y = MathUtils.clamp(g.p.y + dy * pull, -6.4, 6.4);
        if (p.z >= 0) {
          passed = true;
          if (d < 4.9) impact(g, p, 95);
          else if (d <= 10) {
            g.sling = 3.6;
            g.warn('스윙바이 · 가속', 1.25);
          }
        }
      }
      if (p.z > 10) g.remove(obj);
    },
  });
}

function collision(g, e) {
  const { model, left, right, path, target } = shapes.collisionPath();
  const p = model.position.set(e.x, e.y, e.z);
  model.rotation.z = e.x < 0 ? .26 : -.26;
  const obj = g.add({
    model, r: 6,
    step(dt) {
      const age = g.t - e.at;
      const separation = Math.max(6, 32 - age * 12);
      left.position.x = -separation;
      right.position.x = separation;
      left.rotation.x += dt;
      right.rotation.y -= dt;
      path.scale.y = 1.25 + .7 * sin(age * 15);
      target.scale.setScalar(separation / 7);
      if (separation > 6) return;
      g.burst(p, 0xff9341, 7);
      g.warn('충돌 · 파편 폭풍', 1.25);
      for (let i = 0; i < 14; i++) {
        const a = i * 2 * PI / 14;
        const velocity = 2.2 + (i % 4) * 1.42;
        spawnRock(g, { x: e.x, y: e.y, z: e.z, r: .62 + i % 3 * .27,
          vx: velocity * cos(a), vy: velocity * sin(a), depth: 2, speed: 21 + (i % 3) * 4 });
      }
      g.remove(obj);
    },
  });
}

function meteorShower(g, e) {
  g.warn('미세 운석 소나기 · 방어막 확인', 2.6, e.side < 0 ? 'left' : 'right');
  // All streaks enter from the announced upper edge. Offset the gaps in
  // successive rows so a pilot without shield charges can still dodge.
  const velocity = V(-e.side * 16, -11, 30);
  for (let i = 0; i < 24; i++) {
    const row = Math.floor(i / 8);
    const delay = .6 + row * .76 + (i % 3) * .06;
    const x = ((i % 8) - 3.5) * 3.55 + (row % 2) * 1.75;
    const y = ((i * 5 + row) % 7 - 3) * 1.78;
    const model = shapes.meteor();
    model.quaternion.setFromUnitVectors(V(0, 0, 1), velocity.clone().normalize());
    model.visible = false;
    const obj = g.add({
      model, r: .63,
      step() {
        const t = g.t - e.at - delay;
        if (t < 0) return;
        model.visible = true;
        model.position.set(x, y, 0).addScaledVector(velocity, t - 1.35);
        if (t < 1.35) return;
        if (hypot(g.p.x - x, g.p.y - y) < 1.5) impact(g, model.position, 62);
        g.remove(obj);
      },
    });
  }
}

function geyser(g, e) {
  const { group, mouth, jet } = shapes.vent();
  const p = group.position.set(e.x, e.y, e.z);
  let warned = false, passed = false;
  const obj = g.add({
    model: group, r: 2.8,
    step() {
      const age = g.t - e.at;
      p.z = e.z + age * 23;
      if (age > 1.9 && !warned) {
        warned = true;
        g.warn('분화구 분출 · 밝은 지면 회피', 1.25, e.x < -3 ? 'left' : e.x > 3 ? 'right' : 'bottom');
      }
      mouth.scale.setScalar(warned ? 1.22 + .19 * sin(age * 26) : 1);
      jet.scale.y = .01 + e.height * MathUtils.smoothstep(age, 2.5, 3.4);
      jet.rotation.y = age * 3;
      if (!passed && p.z >= 0) {
        passed = true;
        if (abs(g.p.x - p.x) < 3 && g.p.y < e.y + jet.scale.y + .65) impact(g, p, 72, 'lava');
      }
      if (p.z > 6) g.remove(obj);
    },
  });
}

// A sequence of splitting boulders surrounds the core. Breaking it reveals
// a final opening. A missed passage costs time, never an automatic victory.
function fissure(g, boss, x, y, final) {
  const model = shapes.gate(5.4, 3.75, true);
  const p = model.position.set(x, y, -47);
  const start = g.t;
  let passed = false;
  const obj = g.add({
    model, r: 12,
    step() {
      const age = g.t - start;
      p.z = -47 + age * 18;
      const open = .36 + .64 * MathUtils.smoothstep(age, 0, 1.4);
      model.scale.set(open, open, 1);
      if (!passed && p.z >= 0) {
        passed = true;
        const through = hypot((g.p.x - x) / 5.4, (g.p.y - y) / 3.75) < 1;
        if (through && final) return g.win();
        if (through) g.award(125, true);
        else impact(g, p, 81);
        if (final) {
          boss.hint = '다음 틈으로 탈출하세요';
          boss.next = g.t + .5;
        }
      }
      if (p.z > 9) g.remove(obj);
    },
  });
}

function collapse(g, e) {
  const { model, core } = shapes.heart();
  const p = model.position.set(e.x, e.y, e.z);
  const boss = g.boss = {
    name: '붕괴하는 소행성', hp: 96, maxHp: 96, remaining: e.limit,
    hint: '주황색 중심 암괴 파괴 · 초록 틈으로 회피', next: e.at + 2, wave: 0,
  };
  const obj = g.add({
    model, r: 3.6, hp: boss.hp, points: 650,
    step(dt) {
      const t = g.t - e.at;
      p.set(4.4 * sin(t * .52), 2.6 * sin(t * .73), e.z + 34 * MathUtils.smoothstep(t, 0, 2));
      model.rotation.z += dt * .24;
      core.rotation.y -= dt;
      core.material.emissiveIntensity = 1.45 + sin(t * 8) * .54;
      boss.hp = obj.hp;
    },
    onKill() {
      boss.hp = 0;
      boss.hint = '통로 개방 · 초록 틈으로 탈출하세요';
      boss.next = Math.max(g.t + .35, boss.next - 1.6);
      g.burst(p, 0xff9938, 8);
    },
  });
  g.data.collapseEnd = e.at + e.limit;
}

const spawners = {
  supply: spawnSupply,
  rock: spawnRock, ring: rotatingRing, comet: iceComet, well: gravityWell,
  crash: collision, rain: meteorShower, vent: geyser, flyer: spawnFlyers, collapse,
};

export const stage2 = {
  sections, events,
  spawn(g, event) {
    spawners[event.type]?.(g, event);
  },
  update(g) {
    const boss = g.boss;
    if (!boss || !g.data.collapseEnd) return;
    boss.remaining = Math.max(0, g.data.collapseEnd - g.t);
    if (boss.remaining <= 0) return g.lose('통로 붕괴 · 제한 시간 초과');
    if (g.t < boss.next) return;
    const final = boss.hp <= 0;
    const x = final ? (boss.wave % 2 ? -6 : 6) : [4, -4, 1, -3, 5][boss.wave % 5];
    const y = boss.wave % 2 ? 1.6 : -1.6;
    fissure(g, boss, x, y, final);
    boss.wave++;
    boss.next = final ? Infinity : g.t + 4.7;
  },
};
