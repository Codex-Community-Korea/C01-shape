// Fate: the planet keeps score of how it is treated. Four hidden pressures rise with the player's choices
// (digging deep, hunting the hive, crowding the colony, draining the core's heat). Each one warns,
// then shakes things up, then becomes a crisis with a deadline. Fix it and the game goes on;
// miss it and the story ends another way. A bunker turns most bad endings into a survivable one.
import { PREFIX } from '../campaign/slots.mjs';
import * as THREE from 'three';
import { G, has, flag } from '../core/state.js';
import { near, rand, clamp, MIN_POWER } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { SHIP_PARTS, SHIP_FUEL } from '../data/content.js';
import { IC } from '../ui/icons.js';

export const ENDINGS = {
  escape: { title: '귀환', tag: 'GOOD', epi: '작은 붉은 별은 이제 푸른 숨을 쉽니다.<br>당신이 피워낸 초록 위에서, {pop}명의 이주민이 오늘도 하루를 시작합니다.<br>지구에 내린 LUMI는 "중력 3배 실화예요?"라며 바닥에 붙어 사흘을 보냈습니다.' },
  stay: { title: '이 별의 첫 주민', tag: 'GOOD', epi: '지구행 티켓을 환불했습니다. 환불 수수료는 감자 세 알이었습니다.<br>당신은 이 별의 첫 시장이 되었고, 첫 공약은 "모든 돔에 와이파이"였습니다.<br>지구에서 언제 오냐고 물을 때마다 답장은 같습니다. "여기 노을이 더 예뻐요."' },
  peace: { title: '말랑한 공존', tag: 'SECRET', epi: '젤리들이 당신을 "큰 말랑이"라고 부르기 시작했습니다.<br>외계 군락과 맺은 평화 조약의 유일한 조항은 "서로 쓰다듬기"입니다.<br>노벨 평화상 위원회가 수상자에게 연락하려 애쓰고 있지만, 젤리는 전화를 받지 않습니다.' },
  collapse: { title: '부서진 별', tag: 'BAD', epi: '당신은 이 별을 너무 사랑해서 속까지 다 파냈습니다.<br>작은 붉은 별은 바삭한 과자처럼 부서졌고, 그 조각들은 지금도 고리가 되어 돌고 있습니다.<br>은하 지질학회는 당신에게 "최단기간 행성 해체상"을 수여했습니다. 수상 소감은 받지 못했습니다.' },
  collapse_escape: { title: '붕괴 직전의 탈출', tag: 'GOOD?', epi: '발사 버튼을 누른 순간, 발밑의 행성이 두 동강 났습니다.<br>백미러로 본 마지막 장면은 반으로 갈라진 별과, 손을(?) 흔드는 젤리들이었습니다.<br>귀환 보고서 첫 줄: "그 행성은… 이제 두 개입니다."' },
  invasion: { title: '군락의 밤', tag: 'BAD', epi: '사냥은 즐거웠습니다. 군락은 그렇게 생각하지 않았습니다.<br>그날 밤 하늘을 덮은 것은 별이 아니라 화난 결정체 군단이었습니다.<br>기지는 지금 외계 군락의 "인간 전시관"이 되었습니다. 입장료는 무료. 전시품은 당신입니다.' },
  plague: { title: '조용한 돔', tag: 'BAD', epi: '돔 하나에 이주민 열여섯 명, 환기구 하나, 의료동 없음.<br>"화성 감기"는 사흘 만에 콜로니를 눕혔고, 모두가 동시에 한 재채기는 운석 충돌로 기록되었습니다.<br>교훈: 우주에서도 손은 30초 동안 씻읍시다.' },
  radiation: { title: '벌거벗은 별', tag: 'BAD', epi: '자기장이 사라지자 태양풍이 콜로니를 정면으로 때렸습니다.<br>이주민들은 밤에도 은은하게 빛나게 되었고, 덕분에 가로등 예산이 0원이 되었습니다.<br>LUMI의 마지막 기록: "선장님 머리카락이… 아, 원래 헬멧이었죠."' },
  meteor: { title: '억까', tag: 'UNLUCKY', epi: '당신은 모든 걸 잘했습니다. 정말로요.<br>그런데 지름 3km짜리 운석이 하필 오늘, 하필 여기에 떨어졌습니다.<br>우주 보험사는 이를 "천재지변(억까)"으로 분류하고 보험금 지급을 거절했습니다.' },
  bunker: { title: '벙커의 겨울', tag: 'SURVIVE', epi: '재앙이 지나가는 동안 당신은 지하 벙커에서 버텼습니다.<br>비축 식량: 레골리스 비스킷 412개. 맛: 흙. 식감: 흙. 뒷맛: 약간의 희망.<br>2년 뒤 해치를 열자, 젤리들이 벙커 지붕에서 일광욕을 하고 있었습니다.' },
};
export const ENDING_ORDER = ['escape', 'stay', 'peace', 'collapse_escape', 'bunker', 'collapse', 'invasion', 'plague', 'radiation', 'meteor'];
const SEEN_KEY = PREFIX + 'endings';
// Chapter previews can reach the same endings as a saved campaign.
export function endingsSeen() {
  if (G.testMode || G.noSave) return [];
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function markSeen(k) {
  if (G.testMode || G.noSave) return;
  try {
    const seen = new Set(endingsSeen());
    seen.add(k);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch { /* private mode */ }
}

export const TANK_MIN_POWER = .5;
const TANK_LIMIT = 90;
const P_INFO = {
  crust: { name: '지각 불안정', icon: IC.crust, color: '#ffb27a' },
  wrath: { name: '군락의 분노', icon: IC.eye, color: '#ff5d8f' },
  plague: { name: '전염병 위험', icon: IC.germ, color: '#9dff7a' },
  magnet: { name: '자기장 약화', icon: IC.magnet, color: '#9fa8ff' },
};

// warnings at 35/40 and 65/70, crisis at 100; LUMI keeps a straight face as best she can
const LINES = {
  crust: [
    [35, '선장님… 땅에서 "꾸르륵" 소리가 나요. 배고픈 건 아닌 것 같고요. 너무 많이 파서 지각이 불안정해졌어요. B 메뉴에 지각 안정기가 생겼어요.'],
    [65, '방금 흔들린 거 느꼈어요? 이 별이 "그만 파"라고 말하는 것 같아요. 진짜로요. 깊이 팔수록 더 심해져요.'],
    [85, '지각 붕괴 임박! 선장님, 이 별은 치즈가 아니에요! 지각 안정기를 돌려요!'],
  ],
  wrath: [
    [40, '외계 군락이 선장님을 "그 드릴 든 녀석"이라고 부르기 시작했어요. 좋은 뜻은 아닌 것 같아요.'],
    [70, '군락에서 보복대가 출발했어요. 사과 편지라도 써 볼까요? …받아 줄 것 같진 않지만요.'],
    [88, '군락 전체가 깨어나고 있어요. 조금만 더 사냥하면 진짜 큰일 나요!'],
  ],
  plague: [
    [40, '이주민들 사이에 기침 소리가 늘었어요. 돔이 너무 북적여요. B 메뉴에서 의료동을 지을 수 있어요.'],
    [70, '누가 "화성 감기"라고 이름 붙였어요. 이름이 귀여울수록 위험한 법이에요.'],
  ],
  magnet: [
    [40, '나침반이 빙글빙글 돌아요. 제가 어지러운 게 아니라 자기장이 약해진 거예요. 온실가스 공장이 핵의 열을 빼앗고 있어요. 자기장 발생기를 지을 수 있어요.'],
    [70, '낮인데 오로라가 보여요. 예쁘죠? 예쁜 게 문제예요.'],
  ],
};

const CRISES = {
  crust: { name: '행성 붕괴', goal: '지각 안정기 2기 가동', dur: 150, need: () => G.fate.active('stabilizer') >= 2, unlock: 'fate_crust',
    start: '행성이 무너지고 있어요!! 지각 안정기 두 대를 당장 가동해요! 아니면… 벙커라도!', ok: '휴… 땅이 조용해졌어요. 다시는 그렇게 깊이 파지 마요. 약속해요.' },
  wrath: { name: '대침공', goal: '거주 모듈을 지켜내기', dur: 0, need: () => !G.events.raid, unlock: 'fate_wrath',
    start: '대침공이에요!!! 하늘이 결정체로 새까매요! 거주 모듈을 지켜요!', ok: '버텼어요! 군락이 물러가요. 당분간은… 사냥은 좀 쉬어요.' },
  plague: { name: '전염병', goal: '의료동 가동', dur: 150, need: () => G.fate.active('medbay') >= 1, unlock: 'fate_plague',
    start: '전염병이 번지고 있어요! 의료동을 가동하지 않으면 콜로니가 위험해요!', ok: '의료동이 돌아가요. 다들 콧물만 좀 흘리고 무사해요.' },
  magnet: { name: '자기장 소실', goal: '자기장 발생기 가동', dur: 150, need: () => G.fate.active('magnet') >= 1, unlock: 'fate_magnet',
    start: '자기장이 꺼지고 있어요! 방사선이 쏟아져요! 밖에 오래 있지 말고 자기장 발생기를 가동해요!', ok: '자기장 복구! 이제 오로라는 밤에만 봐요.' },
  rock: { name: '거대 운석 접근', goal: '혜성 유도 비콘이나 방어막 발생기 가동 — 아니면 벙커로', dur: 120, need: () => G.fate.active('comet') + G.fate.active('shield') >= 1, unlock: 'fate_rock',
    start: '음… 선장님. 지름 3킬로미터짜리 운석이 이쪽으로 와요. 이건 우리 잘못이 아니에요. 그냥… 운이 나쁜 거예요. 혜성 유도 비콘이나 방어막으로 궤도를 틀어 봐요!',
    ok: '빗나갔어요!! 옆 행성에 떨어졌대요. 거긴 아무도 안 살아요. …아마도요.' },
};

export class Fate {
  constructor(scene) {
    this.scene = scene;
    this.p = { crust: 0, wrath: 0, plague: 0, magnet: 0 };
    this.peak = { crust: 0, wrath: 0, plague: 0, magnet: 0 };
    this.crisis = null; this.doom = null;
    this.tremorT = 40; this.raidT = 0; this.overT = 0; this.tankChimed = false; this.shieldT = 0;
    this.el = null;
  }

  active(type) { return G.buildings ? G.buildings.list.filter((b) => b.type === type && b.eff >= 0.3 && !b.damaged).length : 0; }
  add(k, v) {
    if (this.doom || (this.crisis && this.crisis.kind === k && v > 0)) return;
    this.p[k] = clamp(this.p[k] + v, 0, 100);
    this.peak[k] = Math.max(this.peak[k], this.p[k]);
  }
  markSeen(k) { markSeen(k); }
  peaceful() { return this.peak.wrath < 30 && (G.stats.pets || 0) >= 3; }

  // hooks
  onMine(x, y, z, id) {
    const deep = y < 14 ? 0.22 : 0;
    const core = y < 6 ? 0.55 : 0;
    const damp = this.active('stabilizer') ? 0.4 : 1;
    this.add('crust', (0.035 + deep + core) * damp);
    if (core) this.add('magnet', 0.25);
    if (id === B.HIVE) this.add('wrath', 2.5);
  }
  onKill(a) {
    const E = G.events;
    const defending = E && (E.raid || E.siege || E.boss || a.boss);
    this.add('wrath', defending ? 0.3 : a.kind === 'brute' ? 7 : 4.5);
  }

  serialize() { return { p: this.p, peak: this.peak, crisis: this.crisis ? { kind: this.crisis.kind, t: this.crisis.t } : null }; }
  load(d) {
    if (!d) return;
    Object.assign(this.p, d.p || {}); Object.assign(this.peak, d.peak || {});
    if (d.crisis && CRISES[d.crisis.kind]) { this.crisis = null; this.p[d.crisis.kind] = 100; this.resume = d.crisis; }
  }

  update(dt) {
    if (this.doom) return;
    if (G.mode !== 'play' || !G.buildings || dt <= 0) return;
    if (this.resume) { this.startCrisis(this.resume.kind, this.resume.t); this.resume = null; }
    const m = dt / 60;
    this.latch = this.latch || {};
    // Loading sets the resumed pressure to 100. Only queue other crises.
    for (const k of Object.keys(this.p)) if (this.p[k] >= 100 && this.crisis?.kind !== k) this.latch[k] = true;
    // Events ends the last defense before this tick. Keep its surviving
    // enemies and wrath score, but never queue a new assault at boarding.
    const boarding = has('siege_done');
    if (boarding) this.latch.wrath = false;
    if (!this.crisis && this.calm()) {
      for (const k of Object.keys(CRISES)) {
        if (k === 'rock' || !this.latch[k]) continue;
        this.latch[k] = false;
        this.startCrisis(k);
        break;
      }
    }
    // passive drift
    this.add('crust', (-1.0 - this.active('stabilizer') * 4) * m);
    this.add('wrath', -1.6 * m);
    const pop = G.entities ? G.entities.colonists.length : 0;
    if (pop >= 4) {
      // Count the same beds as the airlock, even after a dome is hit.
      // Temporary power cuts do not erase sleeping space or stored crops.
      const room = G.buildings.housing();
      const foodShortage = pop > 8 && !G.buildings.list.some(
        b => b.type === 'greenhouse' && b.build >= 1 && !b.damaged);
      const crowd = Math.max(0, pop - room);
      const thirst = G.inv.count('water') < 2 ? 1 : 0;
      this.add('plague', (crowd * 2.2 + (foodShortage ? 1 : 0) + thirst - 0.6 - this.active('medbay') * 6) * m);
    } else this.add('plague', -1 * m);
    this.add('magnet', (this.active('heater') * 2.2 + this.active('reactor') * 0.6 - this.active('magnet') * 7) * m);
    // warnings, unlocking the counter-building the first time
    for (const k of Object.keys(LINES)) {
      if (boarding && k === 'wrath') continue;
      for (const [lv, text] of LINES[k]) {
        if (this.p[k] >= lv && flag(`fate_${k}_${lv}`)) {
          flag('fate_' + k);
          G.ui.say('LUMI', text, 7);
          G.ui.toast(`${P_INFO[k].icon} ${P_INFO[k].name} ${Math.round(this.p[k])}% — 행성 상태가 화면 왼쪽에 표시돼요`, 'warn');
        }
      }
    }
    // side effects of high pressure
    if (this.p.crust >= 65) {
      this.tremorT -= dt * (this.p.crust >= 85 ? 2.2 : 1);
      if (this.tremorT <= 0) { this.tremorT = rand(45, 75); this.tremor(this.p.crust >= 85 ? 2 : 1); }
    }
    this.raidT -= dt;
    // Events clears the last wave before updateCrisis can settle the invasion.
    if (!boarding && this.p.wrath >= 70 && this.raidT <= 0 && this.crisis?.kind !== 'wrath' &&
        !G.events.raid && !G.events.siege && G.quests.ci >= 1) {
      this.raidT = 240;
      G.events.startRaid([{ shardling: 3, spitter: 1 }, { shardling: 3, spitter: 1, brute: 1 }], '군락의 보복');
    }
    this.updateTanks(dt);
    // shields fail when the field is weak
    if (this.p.magnet >= 70 && G.buildings.count('shield') && Math.random() < dt / 120 && this.shieldT <= 0) this.shieldFail();
    if (this.shieldT > 0) { this.shieldT -= dt; if (this.shieldT <= 0) for (const b of G.buildings.list) if (b.type === 'shield' && b.fateOff) { b.fateOff = false; b.damaged = false; } }
    // pure bad luck (억까): once per game, rare, from chapter 3 on
    if (!this.crisis && G.quests.ci >= 2 && !has('fate_rock_rolled') && this.calm()) {
      this.rockT = (this.rockT || 0) + dt;
      if (this.rockT > 60) { this.rockT = 0; if (Math.random() < 0.006) { flag('fate_rock_rolled'); this.startCrisis('rock'); } }
    }
    // crises
    if (!this.crisis) {
      for (const k of Object.keys(CRISES)) {
        if (boarding && k === 'wrath') continue;
        if (this.p[k] >= 100 && this.calm()) { this.startCrisis(k); break; }
      }
    } else this.updateCrisis(dt);
    this.hud();
  }

  calm() {
    const E = G.events;
    return !(E.raid || E.siege || E.boss || (G.cine && G.cine.cur));
  }

  tremor(level) {
    G.fx.shake = Math.max(G.fx.shake || 0, 0.5 * level);
    G.audio.play('thunder', { pitch: 0.45, volume: 0.7 + 0.2 * level });
    G.ui.alert(level > 1 ? '강한 지진' : '지진', level > 1 ? '지각이 비명을 지릅니다' : '땅이 흔들립니다 — 너무 깊이 파지 마세요', 'quake');
    // a sinkhole opens near the player
    const P = G.player.p;
    const a = rand(0, Math.PI * 2), d = rand(6, 14);
    const cx = Math.floor(P.x + Math.cos(a) * d), cz = Math.floor(P.z + Math.sin(a) * d);
    const r = 1.6 + level;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dz * dz > r * r) continue;
      const gy = G.world.groundY(cx + dx, cz + dz);
      const depth = Math.round((r - Math.hypot(dx, dz)) * 1.5) + 1;
      for (let k = 0; k < depth; k++) {
        const id = G.world.get(cx + dx, gy - k, cz + dz);
        if (id === B.BEDROCK || id === B.BARRIER || id === B.FOUNDATION) break;
        G.world.setRaw(cx + dx, gy - k, cz + dz, B.AIR);
      }
    }
    G.world.relightArea(cx - 4, cz - 4, cx + 4, cz + 4);
    G.fx.puff(near(cx, P.x), G.world.groundY(cx, cz) + 1, near(cz, P.z), [0.6, 0.38, 0.27], 24, 2.4);
  }

  updateTanks(dt) {
    // Even a stalled refinery is connected during a blackout. A wreck or
    // an unfinished plant draws no power and cannot overload the tanks.
    const pw = G.buildings.power, hab = G.buildings.get('hab');
    const online = hab && hab.build >= 1 && !hab.damaged;
    const overload = online && pw?.ratio < TANK_MIN_POWER && G.buildings.list.some(
      b => b.type === 'refinery' && b.build >= 1 && !b.damaged);
    if (!online) this.overT = 0;
    else if (overload) {
      this.overT += dt;
      if (this.overT > TANK_LIMIT) { this.overT = 0; this.habBlast(hab); }
    } else this.overT = Math.max(0, this.overT - dt * 2);
    // Ignore short dips and clear both warnings as soon as cooling starts.
    const blastIn = overload && this.overT >= 30 ? Math.max(1, Math.ceil(TANK_LIMIT - this.overT)) : 0;
    if (!this.overT) this.tankChimed = false;
    if (hab && hab.blastIn !== blastIn) {
      hab.blastIn = blastIn;
      if (hab.model) hab.model.group.userData.blastIn = blastIn;
      if (blastIn && !this.tankChimed) {
        this.tankChimed = true;
        G.audio.play('warning', { volume: .55 });
      }
    }
  }

  habBlast(h = G.buildings.get('hab')) {
    if (!h || h.damaged) return;
    const P = G.player.p;
    G.fx.explosion(near(h.cx, P.x), h.y + 2, near(h.cz, P.z), 2.2, {});
    G.audio.play('explosion', { volume: 1 });
    G.buildings.damage(h, h.maxHp * 0.7);
    G.ui.alert('거주 모듈 폭발!', '전력 과부하로 산소 탱크가 터졌습니다', 'raid');
    G.ui.say('LUMI', '펑! 전력이 모자란 채로 너무 오래 버텼어요. 다친 사람은 없어요… 화분 하나 빼고요. F로 수리해요!', 7);
  }

  shieldFail() {
    this.shieldT = 35;
    for (const b of G.buildings.list) if (b.type === 'shield' && !b.damaged) { b.damaged = true; b.fateOff = true; }
    G.ui.alert('방어막 소실', '약해진 자기장 때문에 방어막이 꺼졌습니다', 'raid');
    G.ui.say('LUMI', '방어막이 꺼졌어요! 하필 지금 운석이… 네, 오고 있어요.', 6);
    if (!G.events.shower) G.events.startShower(25, { near: 0.2 });
  }

  startCrisis(kind, t0 = 0) {
    const C = CRISES[kind];
    flag(C.unlock);
    const hab = G.buildings.get('hab');
    this.crisis = { kind, t: t0, dur: C.dur, hab0: !!hab && !hab.damaged, deaths0: G.stats.deaths };
    G.ui.alert('위기 · ' + C.name, C.goal, kind === 'rock' ? 'raid rock' : 'raid planet');
    G.ui.say('LUMI', C.start, 8);
    G.audio.play('warning', { volume: 1 });
    if (kind === 'wrath') G.events.startRaid([{ shardling: 6, spitter: 2 }, { shardling: 6, spitter: 3, brute: 1 }, { shardling: 8, spitter: 3, brute: 2 }], '대침공');
  }

  updateCrisis(dt) {
    const c = this.crisis, C = CRISES[c.kind];
    c.t += dt;
    const P = G.player;
    // ambience of the crisis
    if (c.kind === 'crust') { if (Math.random() < dt / 9) this.tremor(1); G.fx.shake = Math.max(G.fx.shake || 0, 0.12); }
    if (c.kind === 'magnet') {
      G.env.aurora = Math.max(G.env.aurora || 0, 0.8);
      const sheltered = P.inLS || P.p.y < G.world.groundY(Math.floor(P.p.x), Math.floor(P.p.z)) - 3;
      this.radT = (this.radT || 0) + dt;
      if (!sheltered && this.radT > 2) { this.radT = 0; P.damage(3); G.ui.toast('☢ 방사선 피폭 — 거주지 안이나 지하로!', 'bad'); }
    }
    if (c.kind === 'rock') { // the rock grows in the sky
      if (!this.rockM) { this.rockM = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffc48a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.scene.add(this.rockM); }
      const k = c.t / C.dur;
      this.rockM.position.set(P.p.x + 60, P.p.y + 90, P.p.z - 120); this.rockM.scale.setScalar(4 + k * k * 70);
      if (Math.random() < dt / 10) G.fx.shake = Math.max(G.fx.shake || 0, 0.2 + k * 0.4);
    } else if (this.rockM) { this.scene.remove(this.rockM); this.rockM = null; }
    if (c.kind === 'plague' && Math.random() < dt / 6) G.audio.play('hurt', { volume: 0.25, pitch: 1.6 });
    // success
    const solved = C.need() && (c.kind !== 'wrath' || c.t > 5);
    const habLost = c.kind === 'wrath' && c.hab0 && (!G.buildings.get('hab') || G.buildings.get('hab').damaged);
    const tooManyDeaths = c.kind === 'wrath' && G.stats.deaths - c.deaths0 >= 2;
    if (solved && !habLost && !tooManyDeaths) {
      this.p[c.kind] = 40; this.crisis = null;
      flag('crisis_survived');
      G.ui.say('LUMI', C.ok, 6); G.audio.play('quest_complete');
      G.ui.toast(`✔ 위기 극복 · ${C.name}`, 'ok');
      return;
    }
    if (habLost || tooManyDeaths || (C.dur && c.t >= C.dur)) this.fail(c.kind);
  }

  shipReady() {
    const s = G.buildings.ship; if (!s) return false;
    return SHIP_PARTS.every((p) => s[p.id]) && s.fuel >= SHIP_FUEL;
  }

  fail(kind) {
    let end = { crust: 'collapse', wrath: 'invasion', plague: 'plague', magnet: 'radiation', rock: 'meteor' }[kind];
    if ((kind === 'crust' || kind === 'rock') && this.shipReady()) end = 'collapse_escape';
    else if (kind !== 'plague' && G.buildings.count('bunker') >= 1) end = 'bunker';
    this.crisis = null;
    this.finish(end);
  }

  // play a short closing sequence, then show the ending screen
  finish(end) {
    if (this.doom) return;
    this.doom = { end, t: 0, a: G.player.yaw };
    if(G.expedition?.riding) G.expedition.park();
    markSeen(end);
    G.ui.closeAll(false); G.menu = null; G.ui.hud(false);
    for (const el of [this.el, this.cel, G.progress && G.progress.el, document.getElementById('keyhint')]) if (el) el.style.display = 'none';
    G.mode = 'ending'; G.input.unlock();
    G.player.stopDrill && G.player.stopDrill();
    const T = {
      collapse: ['작은 별이 부서진다', '…너무 깊이 판 대가'], collapse_escape: ['발사!', '발밑에서 별이 갈라진다'],
      invasion: ['군락의 밤', '하늘이 결정체로 뒤덮였다'], plague: ['조용한 돔', '재채기 소리가 멎었다'],
      radiation: ['벌거벗은 별', '하늘이 하얗게 타오른다'], bunker: ['지하 벙커 · 412일째', '비스킷이 아직 남아 있다'],
      stay: ['이 별에 남기로 했다', '노을이 예쁘니까'], meteor: ['억까', '이건 진짜 아무도 잘못 안 했다'], peace: ['말랑한 공존', '젤리들이 모여든다'],
    }[end] || ['STARFALL', ''];
    G.ui.cineText(T[0], T[1], 0.6);
    G.audio.play(end === 'stay' || end === 'peace' ? 'chapter_complete' : 'boss_roar', { volume: 0.8 });
  }

  // runs in the 'ending' branch of the main loop
  outro(dt) {
    const d = this.doom; if (!d || d.shown) return;
    d.t += dt;
    const P = G.player.p;
    const k = d.end, bad = ['collapse', 'invasion', 'plague', 'radiation', 'collapse_escape', 'meteor'].includes(k);
    if (this.rockM) { this.scene.remove(this.rockM); this.rockM = null; }
    const a = d.a + d.t * 0.18, R = 12 + d.t * 1.6, hgt = 5 + d.t * 1.2;
    if (!G.photoCam) G.photoCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    G.photoCam.pos.set(P.x + Math.sin(a) * R, P.y + hgt, P.z + Math.cos(a) * R);
    G.photoCam.look.set(P.x, P.y + 1.2, P.z);
    if (k === 'meteor') {
      G.fx.shake = Math.min(1.4, d.t * 0.3);
      if (G.post) G.post.u.uFlash.value = d.t > 6 ? 1 : Math.max(G.post.u.uFlash.value, d.t / 8);
    } else if (k === 'collapse' || k === 'collapse_escape') {
      G.fx.shake = 0.9;
      if (Math.random() < dt * 6) G.fx.explosion(P.x + rand(-25, 25), P.y + rand(-4, 2), P.z + rand(-25, 25), rand(1, 2.2), { dust: [0.6, 0.35, 0.22] });
      if (G.post) G.post.u.uDamage.value = 0.35 + 0.2 * Math.sin(d.t * 6);
    } else if (k === 'invasion') {
      if (Math.random() < dt * 3) G.audio.play('alien_screech', { pitch: rand(0.5, 0.9), volume: 0.5 });
      if (G.post) G.post.u.uDamage.value = 0.25;
      if (Math.random() < dt * 20) G.particles.emit({ x: P.x + rand(-30, 30), y: P.y + rand(10, 30), z: P.z + rand(-30, 30), vx: rand(-2, 2), vy: rand(-6, -2), vz: rand(-2, 2), life: 3, size: 0.8, size1: 0.4, color: [2.4, 0.4, 1.6] });
    } else if (k === 'radiation') {
      G.env.aurora = 1;
      if (G.post && Math.random() < dt * 1.2) G.post.u.uFlash.value = 0.7;
    } else if (k === 'plague') {
      if (Math.random() < dt * 30) G.particles.emit({ x: P.x + rand(-14, 14), y: P.y + rand(0, 4), z: P.z + rand(-14, 14), vx: rand(-0.3, 0.3), vy: rand(0.1, 0.5), vz: rand(-0.3, 0.3), life: 4, size: 1.2, size1: 3, color: [0.5, 0.9, 0.35], alpha: 0.35, additive: false });
    } else if (k === 'bunker') {
      if (G.post) G.post.u.uFade.value = Math.min(0.85, d.t * 0.12);
    } else if ((k === 'stay' || k === 'peace') && G.critters && d.t > 1 && G.critters.list.length < 10 && Math.random() < dt * 3) {
      G.critters.spawnAt(P.x + rand(-9, 9), P.z + rand(-9, 9));
    }
    if (k === 'peace' || k === 'stay') G.critters && G.critters.update(dt);
    if (d.t > (bad ? 8.5 : 9.5) && !d.shown) {
      d.shown = true;
      G.photoCam = null; G.ui.cineText(null);
      if (G.post) { G.post.u.uDamage.value = 0; G.post.u.uFade.value = 0; }
      G.ui.ending(k);
    }
  }

  // HUD: planet status (only pressures that have warned at least once) and the crisis bar
  hud() {
    const root = G.ui && G.ui.root; if (!root) return;
    if (!this.el) {
      this.el = document.createElement('div'); this.el.id = 'fate'; this.el.className = 'fate'; root.appendChild(this.el);
      this.cel = document.createElement('div'); this.cel.id = 'crisis'; this.cel.className = 'crisis hidden'; root.appendChild(this.cel);
    }
    const shown = Object.keys(P_INFO).filter((k) => has('fate_' + k));
    const html = shown.map((k) => { const v = Math.round(this.p[k]); const I = P_INFO[k]; return `<div class="fr${v >= 85 ? ' hot' : ''}"><span>${I.icon} ${I.name}</span><div class="fb"><i style="width:${v}%;background:${I.color}"></i></div><b>${v}%</b></div>`; }).join('');
    this.el.style.display = shown.length && !G.ui.overlay ? 'block' : 'none';
    if (this.el.dataset.h !== html) { this.el.dataset.h = html; this.el.innerHTML = `<div class="fh">행성 상태</div>${html}`; }
    const c = this.crisis;
    if (c) {
      const C = CRISES[c.kind];
      const left = C.dur ? Math.max(0, C.dur - c.t) : null;
      const t = left != null ? ` · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : '';
      const txt = c.kind === 'rock'
        ? `⚠ ${C.name}${t}\n비콘 또는 방어막 전력 ${MIN_POWER * 100}% 이상 · 벙커${G.input?.touchMode ? '' : '(B)'}`
        : `⚠ 위기 · ${C.name}${t}\n${C.goal}`;
      this.cel.classList.remove('hidden');
      if (this.cel.textContent !== txt) {
        this.cel.textContent = txt;
        this.cel.dataset.kind = c.kind;
      }
    } else if (!this.cel.classList.contains('hidden')) {
      this.cel.classList.add('hidden');
      // An early repair can beat the initial alert's fade.
      const alert = G.ui.alertEl;
      if (alert?.classList.contains('rock') || alert?.classList.contains('planet')) alert.classList.add('hidden');
    }
  }
}
