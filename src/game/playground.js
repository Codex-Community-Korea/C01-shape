// Surface geysers and expedition logs.
import * as THREE from 'three';
import { fieldParticles } from './regions.js';
import { G, flag } from '../core/state.js';
import { SHIP_FUEL } from '../data/content.js';
import { near, rand } from '../core/constants.js';
import { curveObject, curveMaterial } from '../render/curve.js';
import { glowSprite } from '../render/characters.js';
import { pbr } from '../render/pbr.js';
import { TERRAIN } from '../world/smooth.js';

const GEYSERS = [[78, 104], [81, 72], [142, 74], [66, 128], [152, 98], [136, 121], [146, 36], [24, 26], [58, 146]];
const LAUNCH_V = 19.5;
// [x, z, height above ground]; the first eight hang over geysers and are reached by riding them
const SHARDS = [
  [81, 72, 11], [142, 74, 11], [66, 128, 11], [152, 98, 11], [136, 121, 11], [146, 36, 11], [24, 26, 11], [58, 146, 11],
  [70, 74, 1.4], [124, 72, 1.4], [130, 116, 1.4], [150, 60, 1.4], [140, 160, 1.4], [30, 60, 1.4],
  [90, 108, 1.4], [104, 112, 1.4], [180, 120, 1.4], [110, 170, 1.4], [20, 150, 1.4], [176, 14, 1.4],
];
const LOGS = [
  '탐사 기록 1 — 출항 312일째. 이 작은 별에서 이상한 중력 신호가 잡혔다. 확인만 하고 돌아가자.',
  '탐사 기록 2 — 착륙 성공. 지하 얼음이 생각보다 얕다. 물만 있으면 뭐든 시작할 수 있다.',
  '개인 기록 — 지구의 바다가 그립다. 여기 하늘은 해질녘에만 잠깐 파랗다.',
  '엔지니어 메모 — 간헐천은 쉬지 않고 뿜는다. 올라타면 메사 꼭대기도 닿는다.',
  '지질 기록 — 동쪽 크레이터 벽에 녹슨 철광맥. 언젠가 누군가는 이걸로 도시를 짓겠지.',
  '생물 기록 — 빛나는 결정체가 스스로 움직인다. 공격적이지만, 둥지를 지키려는 것뿐일지도 모른다.',
  '개인 기록 — 별나무 씨앗 한 줌을 챙겨 왔다. 이 붉은 흙에서도 자랄까?',
  '탐사 기록 3 — 고리 행성이 지평선 위로 떠오른다. 지금까지 본 것 중 가장 아름다운 일출.',
  `엔지니어 메모 — 수소 연료 ${SHIP_FUEL}이면 궤도까지 충분하다. 문제는 그걸 담을 선체다.`,
  '과학 기록 — 혜성의 얼음과 메탄을 끌어오면 대기를 훨씬 두껍게 만들 수 있다.',
  '개인 기록 — 오늘은 동반 드론이 처음으로 농담을 했다. 웃기진 않았지만 웃었다.',
  '생물 기록 — 군락 깊은 곳에 거대한 개체가 있다. 우리는 그것을 여왕이라고 부르기로 했다.',
  '탐사 기록 4 — 지구로 구조 신호를 보냈다. 답이 오려면 몇 년이 걸릴지 모른다.',
  '엔지니어 메모 — 티타늄은 협곡 절벽에 있다. 열 차폐막은 그걸로 만들어야 한다.',
  '과학 기록 — 대기압이 40%를 넘으면 밤하늘에 오로라가 생긴다. 꼭 보고 싶었다.',
  '개인 기록 — 누군가 이 기록을 찾는다면, 이 별을 미워하지 말아 줘. 작지만 따뜻한 별이야.',
  '탐사 기록 5 — 연료가 바닥났다. 남은 기억을 결정에 담아 별 곳곳에 흩어 둔다.',
  '개인 기록 — 별조각을 다 모으면 소원을 들어준다는 옛이야기가 있다. 나는 집에 가고 싶다.',
  '탐사 기록 6 — 다음에 올 사람은 우리보다 멀리 가기를. 도시를, 숲을, 바다를 만들기를.',
  '마지막 기록 — 여기까지 모았다면 넌 이미 이 별을 누구보다 잘 알아. 이제 집으로 가.',
];
const MILESTONES = {
  5: { flag: 'shard5', text: '추진팩·제트팩 연료 +35%' },
  10: { flag: 'shard10', text: '드릴 출력 +25%' },
  15: { flag: 'shard15', text: '최대 산소 +30' },
  20: { flag: 'shard20', text: '모든 기억 수집 — 에너지 셀·회로 기판 보급', loot: { cell: 4, circuit: 4 } },
};
export class Playground {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.got = new Set(); this.best = {}; this.cleared = {};
    this.launchCd = 0;
    // Sink the base into the hillside so the lip also meets sloping ground.
    const profile = [[1.48,-1.3],[1.32,-.1],[.84,.24],[.61,.13],[.46,-.2]];
    this.ventGeo = new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)), 15);
    const pos = this.ventGeo.attributes.position;
    for (let i=0; i<pos.count; i++) {
      const a = Math.atan2(pos.getX(i), pos.getZ(i));
      const r = 1 + .09*Math.cos(5*a) + .06*Math.sin(3*a);
      pos.setXYZ(i,pos.getX(i)*r,pos.getY(i)+.105*Math.sin(4*a),pos.getZ(i)*r);
    }
    this.ventGeo.computeVertexNormals();
    this.ventMat = pbr('#3b3330', 'dark');
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.9), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    this.shardGeo = new THREE.OctahedronGeometry(0.3, 0).scale(1, 1.6, 1);
    this.built = false;
  }
  ventHeight(x,z) {
    const world=G.world;
    let y=world.surface(x,z);
    while (y>0 && !TERRAIN[world.get(x,y,z)]) y--;
    return y+1;
  }
  build() {
    const W = G.world;
    const gy = (x, z) => W.groundY(Math.floor(x), Math.floor(z));
    this.geysers = GEYSERS.map(([x, z], i) => {
      const y = this.ventHeight(x,z);
      const g = new THREE.Group();
      const rim = new THREE.Mesh(this.ventGeo, this.ventMat); rim.rotation.y = i*1.7; g.add(rim);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.72, 24).rotateX(-Math.PI / 2), this.coreMat); core.position.y = 0.06; g.add(core);
      const glow = glowSprite('#ffd9a8', 3.2); glow.material.opacity = 0.35; glow.position.y = 0.6; g.add(glow);
      curveObject(g); this.scene.add(g);
      return { x, z, y, g, phase: i * 0.9 };
    });
    this.shards = SHARDS.map(([x, z, h], i) => {
      const y = gy(x, z) + 1 + h;
      const mat = curveMaterial(new THREE.MeshStandardMaterial({ color: '#ffe3a0', emissive: '#ffb84a', emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.3 }));
      const m = new THREE.Mesh(this.shardGeo, mat); m.frustumCulled = false;
      const glow = glowSprite('#ffd27a', 1.35); glow.material.opacity = 0.32; m.add(glow);
      this.scene.add(m);
      return { i, x, z, y, m };
    });
    this.built = true;
  }

  serialize() { return { got: [...this.got], best: this.best, cleared: this.cleared }; }
  load(d) { if (!d) return; this.got = new Set(d.got || []); this.best = d.best || {}; this.cleared = d.cleared || {}; }
  get count() { return this.got.size; }

  update(dt) {
    if (!this.built) { if (G.mode !== 'play' || !G.ui || !G.ui.root) return; this.build(); }
    this.t += dt; this.launchCd -= dt;
    const P = G.player, px = P.p.x, pz = P.p.z, py = P.p.y + 1;
    const play = G.mode === 'play' && !P.dead;
    if(play)fieldParticles(dt,G.world,G.particles,P.p);
    // geysers
    for (const g of this.geysers) {
      const x = near(g.x + 0.5, px), z = near(g.z + 0.5, pz);
      g.y=this.ventHeight(g.x,g.z);
      g.g.position.set(x, g.y, z);
      const d = Math.hypot(x - px, z - pz);
      g.g.visible = d < 120;
      if (d > 90) continue;
      const pulse = (this.t + g.phase) % 4;
      if (g.super > 0) { // super eruption (world happening): a tall roaring column
        g.super -= dt;
        for (let k = 0; k < 3; k++) if (Math.random() < dt * 30) G.particles.emit({ x: x + rand(-0.6, 0.6), y: g.y + 0.4, z: z + rand(-0.6, 0.6), vx: rand(-1, 1), vy: rand(22, 30), vz: rand(-1, 1), life: 1.6, size: 0.9, size1: 3.4, color: [0.95, 0.93, 0.9], alpha: 0.55, additive: false, drag: 0.4 });
      }
      if (Math.random() < dt * 14) G.particles.emit({ x: x + rand(-0.3, 0.3), y: g.y + 0.3, z: z + rand(-0.3, 0.3), vx: rand(-0.4, 0.4), vy: rand(5, 9), vz: rand(-0.4, 0.4), life: 1.5, size: 0.5, size1: 2.4, color: [0.85, 0.82, 0.8], gravity: -0.6, additive: false, alpha: 0.32 });
      if (pulse < 0.9 && Math.random() < dt * 40) G.particles.emit({ x: x + rand(-0.4, 0.4), y: g.y + 0.4, z: z + rand(-0.4, 0.4), vx: rand(-0.8, 0.8), vy: rand(13, 19), vz: rand(-0.8, 0.8), life: 1.4, size: 0.7, size1: 3.2, color: [0.95, 0.93, 0.9], gravity: 2, additive: false, alpha: 0.4 });
      if (play && !G.expedition?.riding && d < 1.35 && P.p.y > g.y - 0.8 && P.p.y < g.y + 2 && P.v.y < 8 && this.launchCd <= 0) {
        P.v.y = LAUNCH_V * (g.super > 0 ? 1.45 : 1); P.jumpT = 0; this.launchCd = 0.8;
        G.audio.play('whoosh', { volume: 0.8, pitch: 0.8 }); G.fx.shake = Math.max(G.fx.shake || 0, 0.35);
        G.fx.puff(x, g.y + 0.5, z, [0.9, 0.88, 0.85], 14, 1.6);
        if ((this.rideArmed || (G.quests && G.quests.ci === 0 && G.quests.si >= 6)) && flag('geyser_ride')) G.ui.toast('공중에서 Space를 길게 눌러 추진팩을 켜세요');
      }
    }
    // star shards
    for (const s of this.shards) {
      if (this.got.has(s.i)) { s.m.visible = false; continue; }
      const x = near(s.x + 0.5, px), z = near(s.z + 0.5, pz);
      const y = s.y + Math.sin(this.t * 2 + s.i) * 0.18;
      s.m.position.set(x, y, z); s.m.rotation.y = this.t * 1.4 + s.i;
      const d = Math.hypot(x - px, z - pz);
      s.m.visible = d < 110;
      if (play && d < 1.6 && Math.abs(y - py) < 1.9) this.collect(s, x, y, z);
    }
  }

  collect(s, x, y, z) {
    this.got.add(s.i); s.m.visible = false;
    const n = this.count;
    G.audio.play('pickup_rare'); G.fx.burst(x, y, z, { n: 30, speed: 6, life: 0.9, size: 0.3, size1: 0.02, color: [3, 2.2, 0.8], gravity: 2, up: true });
    G.inv.add(['scrap', 'iron', 'glass', 'cell'][n % 4], n % 4 === 3 ? 1 : 3, { silent: true });
    G.ui.toast(`✦ 별조각 ${n} / ${SHARDS.length} — 오래전 탐사대의 기억`);
    G.ui.say('기억 결정 · 별조각 ' + n, LOGS[Math.min(LOGS.length - 1, n - 1)]);
    const m = MILESTONES[n];
    if (m && flag(m.flag)) {
      if (m.flag === 'shard15') G.player.o2 += 30;
      if (m.loot) for (const [k, v] of Object.entries(m.loot)) G.inv.add(k, v, { silent: true });
      setTimeout(() => { G.audio.play('levelup'); G.ui.toast(`별조각 ${n}개 보상 — ${m.text}`, 'ok'); }, 900);
    }
  }

  markers() {
    return GEYSERS.map(([x, z]) => ({ x, z, kind: 'geyser' }));
  }
}
export const SHARD_TOTAL = SHARDS.length;
