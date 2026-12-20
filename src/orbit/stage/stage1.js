import * as T from 'three';
import { spawnFlyers } from './flight-pack.js';
import { flyingQueen } from './mars-queen.js';
import { supply, spawnSupply } from './supply.js';

const sections = [
  { at: 0, name: '유인 비행', hint: '기체에서 스타 코어 신호 송출 중 · Space 또는 좌클릭으로 연사' },
  { at: 40, name: '협곡', hint: '벽의 발광과 기둥의 기울기를 확인하세요 · 2 확산탄' },
  { at: 100, name: '추격전', hint: '파편 사이로 추격하는 중장 개체를 조준하세요 · 3 유도 미사일' },
  { at: 160, name: '여왕 비행 개체', hint: '날개 끝에서 빛나는 부속 4개를 파괴하세요' },
];

const group = (at, x, y, count) => ({ at, role: 'swarm', x, y, z: -76, count });
const wall = (at, side, y) => ({ at, role: 'shooter', x: side * 13.4, y, z: -86, count: 1 });
const pillar = (at, x) => ({ at, type: 'pillar', x, y: -9, z: -84, r: 1.15, height: 16, count: 1 });
const rock = (at, x, y, r, vx = 0) => ({ at, type: 'rock', x, y, z: -84, r, vx, count: 1 });
const heavy = (at, x, y) => ({ at, role: 'heavy', x, y, z: -90, count: 1 });

const events = [
  group(.6, 0, 0, 5), group(6, -5, 2, 6), { at: 12, type: 'flyer', kind: 'dart', duration: 5.5 },
  group(18, 0, 0, 5), { at: 24, type: 'flyer', kind: 'mantis', duration: 6 },
  supply(26.5, -1, 1, true), group(31, 4, 2, 7),
  { at: 34.5, type: 'flyer', kind: 'bell', duration: 5.3 },

  wall(41, -1, 1), wall(45, 1, -1), pillar(49, -10),
  wall(53, 1, 3), pillar(55, 11), wall(59, -1, -3),
  wall(63, 1, 1), wall(64, -1, 3), pillar(67, -11), supply(67.5, 1, -1),
  pillar(70, 10), wall(74, -1, 0), wall(76, 1, 2),
  pillar(79, 11), wall(81, -1, 2), pillar(84, -10),
  wall(87, 1, -1), wall(89, -1, -1), pillar(91, -11), pillar(94, 11),
  { at: 94, type: 'flyer', kind: 'ray', duration: 5.8 },

  rock(101, 0, 0, 2.8), rock(104, -8, 3, 1.7, 1), rock(104, 7, -2, 2),
  heavy(107, 5, 1), rock(111, -5, -2, 2.5), rock(114, 3, 2, 2, -1),
  rock(117, 7, 0, 1.8), rock(118, -6, 3, 2.3, 1.1), rock(121, 1, -3, 2),
  heavy(124, -5, -1), rock(127, 7, 2, 2.6, -1.3), rock(130, -4, 0, 2),
  rock(133, 0, 3, 2.1), rock(134, 7, -4, 2.2), rock(137, -7, -3, 2, .7),
  supply(137, 1, 1.5), { at: 141, type: 'flyer', kind: 'sky', duration: 17 },

  { at: 160, role: 'boss', x: 0, y: 0, z: -37, count: 1 },
];

function fallingPillar(g, event) {
  const { x, y, z, height, r } = event;
  const model = new T.Group();
  const mineral = new T.MeshStandardMaterial({
    color: 0x7e4eac, emissive: 0xc149f4, flatShading: true, roughness: .28,
  });
  const shaft = new T.Mesh(new T.CylinderGeometry(r * .83, r, height - 2, 6), mineral);
  shaft.position.y = -1;
  const tip = new T.Mesh(new T.ConeGeometry(r * .83, 2, 6), mineral);
  tip.position.y = height / 2 - 1;
  model.add(shaft, tip);
  const axis = new T.Vector3(0, 1, 0);
  const normal = new T.Vector3();
  function place(depth, angle) {
    model.rotation.z = angle;
    axis.set(-Math.sin(angle), Math.cos(angle), 0);
    model.position.set(x, y, depth).addScaledVector(axis, height / 2);
  }
  // Use the same tilted segment for shots, the ship and the displayed shard.
  function contains(point, radius) {
    normal.subVectors(point, model.position);
    const along = T.MathUtils.clamp(normal.dot(axis), -height / 2, height / 2);
    return normal.addScaledVector(axis, -along).lengthSq() <= (r + radius) ** 2;
  }
  place(z, 0);
  let warned = false, passed = false;
  const item = g.add({
    model, r, hp: 8, points: 55, contains,
    step() {
      const age = g.t - event.at;
      const depth = z + age * 23;
      if (!warned && age >= 1.1) {
        warned = true;
        g.warn(x > 0 ? '오른쪽 기둥이 쓰러집니다' : '왼쪽 기둥이 쓰러집니다', 1.2);
      }
      mineral.emissiveIntensity = age >= 1.1 && age < 1.7 ? 1.6 + Math.sin(age * 31) : .26;
      const angle = Math.sign(x) * .78 * T.MathUtils.smoothstep(age, 1.7, 3.05);
      place(depth, angle);
      if (!passed && contains(g.p, .85)) {
        passed = true;
        g.hurt(normal.normalize(), 83, 'rock');
      }
      if (depth > 8) g.remove(item);
    },
  });
}

export const stage1 = {
  sections, events,
  spawn(g, event) {
    if (event.type === 'supply') spawnSupply(g, event);
    if (event.type === 'flyer') spawnFlyers(g, event);
    if (event.type === 'pillar') fallingPillar(g, event);
    if (event.role === 'boss') flyingQueen(g, event);
  },
};
