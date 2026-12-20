// Story: five chapters with sequential objectives, LUMI's lines, waypoints, rewards and chapter setup.
import { G, has, flag } from '../core/state.js';
import { W, wrapi, wdist, wdelta, near, rand } from '../core/constants.js';
import { diagnosis, callsign } from './recovery.js';
import { BUILDINGS, SHIP_PARTS, SHIP_FUEL, TITANIUM_GOAL } from '../data/content.js';
import { B } from '../data/blocks.js';
import { blueMars, settleBlueMars } from './blue-mars.js';
import { ClimateEngine } from './climate-engine.js';
import { stageSettlement } from './chapter-settlement.js';
import { SITES, canyonCenter } from '../world/worldgen.js';

const inv = () => G.inv;
const nearestGeyser = () => {
  const P = G.player.p; let best = null, bd = 1e9;
  for (const m of (G.play ? G.play.markers() : [])) { if (m.kind !== 'geyser') continue; const d = wdist(m.x, m.z, P.x, P.z); if (d < bd) { bd = d; best = m; } }
  return best ? { x: best.x, z: best.z, label: '간헐천' } : null;
};
const got = (k) => inv().collected[k] || 0;
const cnt = (t) => G.buildings.count(t);
const L = (who, text, dur) => ({ who, text, dur });

// The delayed hint, map and live distance should all point at the same blockage.
// Return the damaged facility, or a hint string when there is no repair target.
const guidance = issue => typeof issue === 'string' ? issue :
  `${issue.def.name} 파손! 철판 2장을 들고 옆에서 F를 눌러 수리해요.`;
const repairPin = issue => typeof issue === 'string' ? null :
  { x: issue.cx, z: issue.cz, label: `${issue.def.name} 수리 · 철판 2` };

// A crate can contain finished alloy. Count the metal currently available or
// already installed. A plate refined from ore is one unit, never two.
function titaniumProgress() {
  const base = G.buildings;
  let stock = inv().count('ti_ore') + inv().count('alloy');
  if (base.get('launchpad')) stock += BUILDINGS.launchpad.cost.alloy;
  for (const part of SHIP_PARTS) if (base.ship[part.id]) stock += part.cost.alloy || 0;
  // Keep the original mining route and previously earned quest credit.
  return [Math.min(TITANIUM_GOAL, Math.max(stock, got('ti_ore'))), TITANIUM_GOAL];
}

const machines = [['bio', 'seeder'], ['pressure', 'atmos'], ['temp', 'heater']];
function terraformBlocker() {
  for (const [metric, type] of machines) {
    if (G.terraform.s[metric] >= 100 || G.buildings.list.some(b => b.type === type && !b.damaged)) continue;
    return G.buildings.get(type) || `B → 테라포밍에서 ${BUILDINGS[type].name} 하나를 지어 봐요.`;
  }
  return '전력이 모자라면 테라포밍 기계가 절반 속도로 돌아요. 태양광 패널·배터리를 더 짓고, 처리기·공장·파종기를 늘리면 빨라져요.';
}

function cometBlocker() {
  const base = G.buildings, beacon = base.get('comet');
  if (G.events?.comet || beacon?.used) return '';
  if (!beacon) return 'B → 테라포밍에서 혜성 유도 비콘을 지어요.';
  if (beacon.damaged) return beacon;
  if (beacon.build < 1) return '';
  if (beacon.eff >= .3) return '비콘 앞에서 F → 혜성 호출.';
  // A habitat or reactor works at night. A bank only routes existing
  // generation, so never suggest buying a second one during a blackout.
  const { prod, cap } = base.power;
  let backup, panel, bank, solar = false, best = Infinity;
  for (const b of base.list) {
    if (b.build < 1) continue;
    if (b.type === 'solar') {
      if (!b.damaged) { solar = true; continue; }
      const d = wdist(G.player.p.x, G.player.p.z, b.cx, b.cz);
      if (d < best) { best = d; panel = b; }
    } else if (b.damaged && b.type === 'battery') bank ??= b;
    else if (b.damaged && b.def.power > (backup?.def.power || 0)) backup = b;
  }
  if (!cap && prod > 0 && prod >= base.power.startup)
    return bank || '배터리 뱅크를 지으면 비콘에 먼저 전력을 보내요. 비콘 전력이 30% 이상이면 F로 호출해요.';
  if (backup) return backup;
  if (solar && !prod) return '해가 뜨면 태양광 패널이 작동해요. 비콘 전력이 30% 이상이면 F로 호출해요.';
  if (panel) return panel;
  return solar ? '태양광 발전량이 부족해요. 비콘 전력이 30% 이상이면 F로 호출해요.' :
    'B → 에너지에서 태양광 패널을 지어 비콘에 전력을 공급해요.';
}

function settlementBlocker() {
  const base = G.buildings;
  let pad, working = false, powered = false;
  for (const b of base.list) {
    if (b.type !== 'pad') continue;
    pad ||= b;
    if (b.damaged) continue;
    working = true;
    if (b.eff >= .3) powered = true;
  }
  if (!pad) return 'B → 도시에서 이주민 착륙장을 다시 지어요.';
  if (!working) return pad;
  if (base.housing() < 10) {
    const broken = base.list.find(b => b.type === 'house' && b.damaged) ||
      (!base.list.some(b => b.type === 'hab' && !b.damaged) && base.get('hab'));
    return broken || '집이 부족해요. B → 도시에서 주거 돔을 지으면 네 명이 더 살 수 있어요.';
  }
  if (!powered) {
    const source = base.list.find(b => b.damaged && (b.type === 'hab' || b.type === 'reactor'));
    return source || '착륙장에 전력이 부족해요. 낮에는 태양광 패널, 밤에는 핵융합로가 도움이 돼요.';
  }
  return '거주 모듈에 두 명, 주거 돔마다 네 명씩 살 수 있어요. 빈자리가 있으면 캡슐이 또 와요.';
}

function findBlockNear(x, z, ids, r = 24, yr = [4, 50]) {
  let best = null, bd = 1e9;
  for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) {
    const d2 = dx * dx + dz * dz; if (d2 >= bd) continue;
    for (let y = yr[0]; y <= yr[1]; y++) {
      if (ids.includes(G.world.get(x + dx, y, z + dz))) { best = { x: wrapi(x + dx) + 0.5, z: wrapi(z + dz) + 0.5, y: y + 1 }; bd = d2; break; }
    }
  }
  return best;
}
function canyonPointNear(z) { return { x: wrapi(Math.round(canyonCenter(z))), z }; }

export const CHAPTERS = [
  {
    key: 'ch1', name: '불시착', sub: '화성의 붉은 평원', mood: 'explore',
    intro: [L('LUMI', '선장님, 무사하시군요! 화성에 불시착했어요.'), L('LUMI', '운석인 줄 알았는데… 우리 배에 부딪힌 파편에서 생체 신호를 기록했어요.'), L('LUMI', '산소부터 확보해요. WASD로 걷고 마우스로 주변을 둘러보세요.')],
    steps: [
      { text: '튜토리얼 · 이동 — WASD로 걸어 보기 (마우스로 시점)', keys: ['W', 'A', 'S', 'D'], start: (q) => { q.c.sx = G.player.p.x; q.c.sz = G.player.p.z; }, check: (q) => Math.hypot(G.player.p.x - q.c.sx, G.player.p.z - q.c.sz) > 6 },
      { text: '튜토리얼 · 점프 — Space', keys: ['Space'], start: (q) => { q.c.j0 = G.player.jumps || 0; }, check: (q) => (G.player.jumps || 0) > q.c.j0,
        say: [L('LUMI', '중력이 지구의 3분의 1이에요. 한번 뛰어 봐요!')] },
      { text: '튜토리얼 · 부스트 — 점프한 뒤 공중에서 Space를 길게', keys: ['Space', '→', 'Space 길게'], start: (q) => { flag('thrusters'); q.c.b0 = G.player.boostTime || 0; },
        prog: (q) => [Math.min(10, Math.floor(((G.player.boostTime || 0) - (q.c.b0 || 0)) * 10)), 10],
        say: [L('LUMI', '선장님 등에 달린 비상 추진팩이 아직 살아 있어요! 점프한 다음 공중에서 Space를 꾹 누르면 잠깐 떠올라요.'), L('LUMI', '왼쪽 위 JET 막대가 추진 연료예요. 땅에 닿아 있으면 저절로 다시 차요.')],
        hint: '먼저 Space로 점프하고, 몸이 뜬 상태에서 Space를 다시 꾹 누르고 있으세요.' },
      { text: '추락한 우주선 잔해에서 고철 수집', keys: ['마우스 왼쪽 꾹'], prog: () => [got('scrap'), 8], say: [L('LUMI', '쓸 만한 잔해를 회수해요. 조준하고 왼쪽 클릭을 꾹 누르면 드릴이 돌아가요.'), L('LUMI', '이 별이 앞으로 어떻게 바뀔지 궁금하면 J를 눌러 봐요. 기지가 도시가 되는 모습까지 보여 줄게요.')],
        wp: (q) => q.cached('scrap', () => findBlockNear(Math.floor(G.player.p.x), Math.floor(G.player.p.z), [B.SCRAP], 20)), hint: '잔해 주변에 흩어진 찢어진 외판과 휘어진 배관을 조준하고 왼쪽 버튼을 길게 누르세요.',
      },
      { text: '튜토리얼 · 첫 제작 — E를 열고 고철로 임시 조명 만들기', keys: ['E', '→', '제작 클릭'], craftHint: 'lamp0', check: () => got('lamp') >= 1, start: () => { const n = G.inv.count('scrap'); if (n < 2) { G.inv.add('scrap', 2 - n); G.ui.toast('LUMI가 잔해 밑에서 고철을 더 찾아왔어요', 'ok'); } },
        say: [L('LUMI', '모은 재료로 물건을 만들 수 있어요. E를 눌러 제작 창을 열어 봐요.'), L('LUMI', '반짝이는 카드가 지금 만들 수 있는 조합이에요. 고철 2개면 임시 조명이 돼요!')],
        hint: 'E → 블록 탭 → 빛나는 \'조명 블록\' 카드의 제작 버튼. 재료 칩이 초록색이면 만들 수 있어요.' },
      { text: '튜토리얼 · 설치 — 숫자 키로 조명을 고르고 우클릭으로 놓기', keys: ['1–9', '→', '마우스 오른쪽'], start: (q) => { q.c.p0 = G.stats.placed; }, check: (q) => G.stats.placed > q.c.p0,
        say: [L('LUMI', '아래 단축바에 조명이 들어왔어요. 숫자 키나 마우스 휠로 고른 다음, 땅을 조준하고 오른쪽 클릭!')] },
      { text: '간헐천을 타고 날아오르기 — 공중에서 부스트까지', check: () => has('geyser_ride'), wp: () => nearestGeyser(), start: () => { if (G.play) G.play.rideArmed = true; },
        say: [L('LUMI', '잘했어요! 이제 진짜 연습이에요. 저기 하얀 김을 뿜는 간헐천 보여요? 올라타면 하늘 높이 튕겨 줘요.'), L('LUMI', '튕겨 오를 때 Space를 꾹 누르면 더 높이! 공중에 뜬 금빛 별조각도 찾아봐요.')],
        hint: '나침반의 노란 마름모를 따라 간헐천 위에 올라서세요. 튕겨 오르는 동안 Space를 길게 누르면 더 오래 떠 있어요.' },
      { text: '땅을 파서 지하 얼음 채취', prog: () => [got('ice'), 6], say: [L('LUMI', '비상 산소가 떨어지기 전에 얼음을 구해요. 물이 있으면 산소도, 집도 만들 수 있어요.'), L('LUMI', '스캐너 반응! 표식 아래 3~5미터에 얼음층이 있어요. Q를 누르면 주변 광물을 스캔해요.')],
        wp: () => ({ x: SITES.ice.x, z: SITES.ice.z, label: '얼음층' }), hint: '지도에 표시된 얼음층까지 가서 땅을 파세요. 푸르게 빛나는 블록이 얼음이에요. Q 스캔이 위치를 알려줘요.' },
      { text: '레골리스(붉은 흙) 채취', prog: () => [got('regolith'), 6], hint: '지표면의 붉은 흙 블록을 채굴하세요.' },
      { text: '얼음을 녹여 물 만들기 (E → 가공)', prog: () => [got('water'), 8], say: [L('LUMI', 'E를 눌러 제작 창을 열어요. 얼음 하나면 물 두 개!')], hint: 'E 키 → 가공 → 물. 클릭으로 제작해요.' },
      { text: '레골리스 벽돌 만들기 (E → 가공)', prog: () => [got('brick'), 12], say: [L('LUMI', '붉은 흙에 물을 섞어 구우면 화성 벽돌이 돼요. 이걸로 집을 지을 거예요.')] },
      { text: '거주 모듈 건설 (B → 생존)', check: () => cnt('hab') >= 1, say: [L('LUMI', 'B를 눌러 건설 메뉴를 열고 거주 모듈을 골라요. 평평한 곳을 조준하고 클릭!')],
        wp: () => ({ x: SITES.base.x, z: SITES.base.z, label: '건설 부지' }), hint: '지도에 표시된 평지에 거주 모듈을 놓으세요. 자원: 벽돌 12 · 고철 6 · 물 4' },
    ],
    outro: [L('LUMI', '...집이에요, 선장님. 이 별에서의 첫 번째 집.'), L('LUMI', '거주 모듈 주변 반경 16미터는 이제 숨 쉴 수 있어요. 산소가 바닥나면 언제든 돌아와요.')],
  },
  {
    key: 'ch2', name: '생존', sub: '살아남는 것에서, 살아가는 것으로', mood: 'explore',
    intro: [L('LUMI', '살아남았어요. 이제는 이 별에서 "살아가야" 해요.'), L('LUMI', '전기를 만들고, 물과 산소를 자동으로 얻는 시설이 필요해요. 먼저 철과 유리가 필요해요.')],
    steps: [
      { text: '크레이터 벽면에서 철광석 채굴', prog: () => [got('iron_ore'), 6], say: [L('LUMI', '동쪽 큰 크레이터 벽에 녹슨 철광석이 드러나 있어요.')],
        wp: () => { const c = SITES.crater; const dx = SITES.base.x - c.x, dz = SITES.base.z - c.z, l = Math.hypot(dx, dz); return { x: c.x + dx / l * (c.r - 2), z: c.z + dz / l * (c.r - 2), label: '철광석' }; }, hint: '주황색 얼룩이 박힌 바위가 철광석이에요. 크레이터 안쪽 벽면을 보세요.' },
      { text: '붉은 사구에서 규사 결정 채취', prog: () => [got('silica'), 4], say: [L('LUMI', '서쪽 모래 언덕에 하얀 규사 결정이 반짝여요. 녹이면 유리가 돼요.')],
        wp: () => ({ x: SITES.dunes.x, z: SITES.dunes.z, label: '규사' }), hint: '모래 언덕 표면의 하얀 결정 블록을 찾으세요. Q 스캔을 써보세요.' },
      { text: '태양광 패널 2기 건설', prog: () => [cnt('solar'), 2], say: [L('LUMI', '철광석은 철판으로, 규사는 유리로 제작해요. 태양광 패널부터!')], hint: 'E에서 철판·유리를 만들고 B → 에너지 → 태양광 패널.' },
      { text: '생존 설비 건설 — 물 추출기 · 산소 발생기 · 연료 정제기 (순서 자유)', prog: () => [Math.min(1, cnt('extractor')) + Math.min(1, cnt('oxygen')) + Math.min(1, cnt('refinery')), 3], start: () => G.events.scheduleStorm(),
        say: [L('LUMI', '세 가지 설비가 필요해요. 어느 것부터 지어도 괜찮아요. 회로 기판은 잔해 고철과 유리로 만들 수 있어요.'), L('LUMI', '물을 전기분해하면 수소 연료가 나와요. 연료가 있으면... 제대로 날 수 있어요!')] },
      { text: '정식 제트팩 제작 (E → 장비) — 추진팩보다 훨씬 오래 날아요', check: () => has('jetpack'), hint: '연료 정제기가 수소 연료를 만들 때까지 잠시 기다리거나, 물 3개로 직접 연료를 만들 수 있어요.' },
      { text: '제트팩으로 메사 꼭대기의 보급 캡슐 회수', start: (q) => q.mesaCrate(), check: (q) => q.c.crate, say: [L('LUMI', '저 높은 메사 위에서 신호가 잡혀요! 우리 배의 보급 캡슐이에요.'), L('LUMI', '점프한 뒤 Space를 꾹 누르면 제트팩이 켜져요. 날아올라요!')],
        wp: () => ({ x: SITES.mesa.x, z: SITES.mesa.z, label: '보급 캡슐' }) },
      { text: '운석우에서 살아남기', start: () => G.events.startShower(40, { near: 0.25 }), check: (q) => q.c.showerEnd, say: [L('LUMI', '잠깐... 하늘에서 뭔가 떨어지고 있어요! 붉은 표식을 피하세요!')] },
      { text: '드릴 Mk II 제작 (E → 장비) — 운석과 결정은 단단해요', check: () => has('drill2'), craftHint: 'drill2', keys: ['E'],
        say: [L('LUMI', '운석 조각이 너무 단단해요. 지금 드릴로는 흠집도 안 나요!'), L('LUMI', '철판·회로 기판·유리로 드릴 Mk II를 만들어요. 그러면 운석의 이리듐도, 동굴의 결정도 캘 수 있어요.')],
        hint: '드릴 Mk II = 철판 6 + 회로 기판 2 + 유리 2. 회로 기판은 고철 + 유리로 만들어요.' },
      { text: '운석 파편에서 이리듐 채취', prog: () => [got('iridium'), 3], wp: (q) => q.cached('met', () => findBlockNear(Math.floor(G.player.p.x), Math.floor(G.player.p.z), [B.METEORITE], 40) || { x: SITES.oldMeteors[0].x, z: SITES.oldMeteors[0].z }), say: [L('LUMI', '운석 파편이 주황빛으로 빛나요. 저건 이리듐이에요!')], hint: '운석이 떨어진 구덩이에 빛나는 검은 돌이 있어요.' },
      { get text() { return callsign()+' · '+diagnosis().label+' 응급 수리 (불시착 지점에서 F)'; },
        wp: () => ({...SITES.crash, label:callsign()}), check: () => !G.flight || has('field_repair'),
        start: () => { if (G.flight && !has('field_repair')) G.ui.say('LUMI', '충격으로 '+diagnosis().label+' 쪽이 망가졌어요. 기체 옆에서 F를 눌러 수리해요.'); },
        hint: '기체 바로 옆에서 F를 눌러 필요한 재료를 확인하세요. E로 재료를 가공할 수 있어요.' },
    ],
    outro: [L('LUMI', '이리듐... 아주 특별한 금속이에요. 언젠가 큰일에 쓰일 거예요.'), L('LUMI', '선장님, 우리 이제 꽤 그럴듯한 기지가 생겼어요!')],
  },
  {
    key: 'ch3', name: '테라포밍', sub: '붉은 별을 푸르게', mood: 'night',
    intro: [L('LUMI', '선장님, 우리가 언제까지나 산소 돔 안에서만 살 순 없어요.'), L('LUMI', '이 별을... 바꿔볼까요? 대기를 만들고, 데우고, 물과 생명을 불어넣는 거예요.'), L('LUMI', '그러려면 엄청난 에너지가 필요해요. 동굴 쪽에서 강한 에너지 반응이 있어요.')],
    steps: [
      { text: '빛나는 동굴에서 오로라이트 결정 채굴', prog: () => [got('crystal'), 4], wp: () => ({ x: SITES.cave.x - 16, z: SITES.cave.z, label: '결정 동굴' }), hint: '동굴 입구로 내려가 보랏빛으로 빛나는 결정을 채굴하세요.' },
      { text: '플라즈마 블래스터 제작 (E → 장비)', check: () => has('blaster'), say: [L('LUMI', '결정을 캐자 땅속에서 신호가 잡혔어요. 불시착 때 그 파편과 똑같아요.'), L('LUMI', '결정 에너지로 무기를 만들어 둬요. 혹시 모르니까요.')] },
      { text: '외계 생명체 격퇴', start: (q) => q.scouts(), prog: (q) => [q.c.kills || 0, 4], say: [L('LUMI', '결정으로 된 생명체가 덤벼요! 2번 키로 블래스터를 들어요!')], kill: true },
      { text: '방어 포탑 2기 건설 (B → 방어)', prog: () => [cnt('turret'), 2], say: [L('LUMI', '지하의 결정 군락이 깨어났어요. 밤엔 더 몰려올 거예요. 포탑을 세워요.')] },
      { text: '대기 처리기 · 온실가스 공장 건설', prog: () => [Math.min(1, cnt('atmos')) + Math.min(1, cnt('heater')), 2], start: () => flag('tf_ui'), say: [L('LUMI', '이제 진짜 테라포밍이에요! 대기압과 온도를 끌어올려야 해요.'), L('LUMI', '밤에 전력이 부족하면 B → 에너지에서 배터리 뱅크를 지어 보세요. 산소 발생기와 온실, 혜성 비콘을 각각 한 대씩 먼저 돌려 줘요.')], hint: 'B → 테라포밍 탭. 오른쪽 위 테라포밍 지표가 오르기 시작해요.' },
      { text: '온실 건설', check: () => cnt('greenhouse') >= 1, say: [L('LUMI', '생명 파종기를 돌리려면 씨앗과 식량이 필요해요. 온실부터 지어요.')] },
      { get text() {
          if (G.quests?.c?.comet) return '얼음 혜성 도착';
          return G.events?.comet ? '얼음 혜성 유도 중' : '혜성 유도 비콘 건설 → F로 혜성 호출';
        }, check: (q) => q.c.comet, say: [L('LUMI', '바다를 만들 물이 부족해요. 이리듐으로 혜성 유도 비콘을 만들면...'), L('LUMI', '얼음 혜성을 이 별로 끌어올 수 있어요!')], wp: () => repairPin(cometBlocker()), get hint() { return guidance(cometBlocker()); } },
      { text: '생명 파종기 건설', check: () => cnt('seeder') >= 1, say: [L('LUMI', '이제 생명을 심을 차례예요. 이끼와 별꽃 포자를 퍼뜨려요.')] },
      { text: '테라포밍 완료 — 숨 쉴 수 있는 별', prog: () => [Math.floor(G.terraform.overall), 100], check: () => has('breathable'), say: [L('LUMI', '이제 지켜봐요. 하늘의 색이 바뀌고 있어요. 시설을 더 지으면 더 빨라져요!'), L('LUMI', 'M으로 지도를 열면 간헐천이 보여요. 분출하는 가스를 타고 올라가면 별조각을 주울 수 있어요.')], wp: () => repairPin(terraformBlocker()), get hint() { return guidance(terraformBlocker()); } },
    ],
    outro: [L('LUMI', '대기 분석 완료... 산소 21%, 기압 0.9 기압.'), L('LUMI', '선장님. 헬멧을... 벗어도 돼요.')],
  },
  {
    key: 'ch4', name: '도시', sub: '혼자가 아닌 별', mood: 'city',
    intro: [L('LUMI', '숨 쉴 수 있는 별이 됐어요. 이제 혼자가 아니어도 돼요.'), L('LUMI', '통신 안테나를 세워서 지구에 알려요. 우리가 살아 있다고!')],
    steps: [
      { text: '통신 안테나 건설 (B → 도시)', check: () => cnt('comms') >= 1 },
      { text: '지구와 교신 (안테나에서 F)', check: () => has('earth_contact'), wp: () => { const b = G.buildings.get('comms'); return b ? { x: b.cx, z: b.cz, label: '통신 안테나' } : null; } },
      { text: '주거 돔 2동 건설', prog: () => [cnt('house'), 2] },
      { text: '이주민 착륙장 건설', check: () => cnt('pad') >= 1, done: () => { G.entities.podQueue += 4; G.entities.podTimer = 5; } },
      { text: '연구소 · 자동화 공장 건설 (순서 자유)', prog: () => [Math.min(1, cnt('lab')) + Math.min(1, cnt('factory')), 2], start: () => { if (flag('supply1')) { G.events.supplyDrop({ alloy: 3, cell: 3, circuit: 6, iron: 10, medkit: 2 }); setTimeout(() => G.events.startQuake(), 40000); } }, say: [L('EARTH', '지구 관제입니다. 첫 보급품을 투하했습니다. 표식 위치를 확인하세요.')] },
      { text: '밤의 습격으로부터 도시 방어', start: (q) => { q.c.raidEnd = false; G.dayTime = 0.56; G.events.startRaid([{ shardling: 5, spitter: 1 }, { shardling: 4, spitter: 2, brute: 1 }], '외계 생명체 습격'); }, check: (q) => q.c.raidEnd, say: [L('LUMI', '또 그 신호예요! 결정 무리가 도시로 몰려와요. 이주민들을 지켜요!')] },
      { text: '이주민 10명 정착시키기', prog: () => [G.entities.colonists.length, 10], wp: () => repairPin(settlementBlocker()), get hint() { return guidance(settlementBlocker()); } },
    ],
    outro: [L('LUMI', '작은 도시가 생겼어요. 들려요? 사람들이 웃는 소리.'), L('EARTH', '귀환 항로를 계산했습니다. 먼저 도시 주변의 무리를 유인해야 합니다.')],
  },
  {
    key: 'ch5', name: '탈출', sub: '화성을 떠날 시간', mood: 'explore',
    intro: [L('EARTH', '운석대가 지나가는 틈에 발사해야 합니다. 기체를 발사대로 옮겨 수리를 마치세요.'), L('LUMI', '선체엔 티타늄 합금이 필요해요. 협곡 절벽에 은빛 티타늄 광맥이 있어요!')],
    steps: [
      { text: '드릴 Mk III 제작 (E → 장비) — 티타늄은 가장 단단한 광석', check: () => has('drill3'), craftHint: 'drill3', keys: ['E'],
        say: [L('LUMI', '협곡의 티타늄은 이 별에서 가장 단단한 광석이에요. 드릴을 한 단계 더 올려야 해요.'), L('LUMI', '오로라이트 결정과 이리듐, 에너지 셀로 드릴 Mk III를 만들어요.')],
        hint: '드릴 Mk III = 오로라이트 2 + 이리듐 1 + 에너지 셀 1 (연구소 필요).' },
      { text: '발사대와 기체용 티타늄 확보 · 광석 또는 합금', prog: titaniumProgress, wp: () => { const p = canyonPointNear(SITES.base.z); return { x: p.x - 6, z: p.z, label: '티타늄 협곡' }; }, hint: '보급품에 든 합금도 쓸 수 있어요. 부족한 만큼만 협곡에서 은백색 광석을 캐세요.' },
      { text: '우주 발사대 건설 (B → 우주선)', check: () => cnt('launchpad') >= 1 },
      { text: '기체 수리 · 선체 · 연료 탱크 · 엔진 · 열 차폐막 (발사대에서 F)', prog: () => { const s = G.buildings.ship; return [['hull', 'tanks', 'engines', 'shield'].filter((k) => s[k]).length, 4]; }, wp: (q) => q.padWp() },
      { text: '결정 여왕의 둥지에서 스타 코어 확보', start: () => flag('quest_queen'), prog: () => [got('starcore'), 1], wp: () => ({ x: SITES.hive.x, z: SITES.hive.z, label: '외계 군락' }),
        say: [L('LUMI', '신호의 근원을 찾았어요. 결정 여왕의 스타 코어가 무리를 부르는 신호기예요.'), L('LUMI', '이걸로 항법 코어도 고칠 수 있어요. 행성 반대편에 여왕의 둥지가 있어요.')] },
      { text: '항법 코어 복구 (발사대에서 F)', check: () => G.buildings.ship.nav, start: () => G.ui.say('LUMI', '스타 코어를 배에 달면 무리가 우릴 따라올 거예요. 도시에서 멀리 유인해요.'), wp: (q) => q.padWp() },
      { text: `연료 주입 — 수소 연료 ${SHIP_FUEL} (발사대에서 F)`, prog: () => [G.buildings.ship.fuel, SHIP_FUEL], wp: (q) => q.padWp(), hint: '연료 정제기를 더 지으면 빨리 모여요. 물 3개로 연료 1개를 직접 만들 수도 있어요.' },
      { text: '발사 카운트다운 — 발사대를 지켜라!', start: () => { G.dayTime = 0.6; G.events.startSiege(90); }, check: (q) => q.c.siege, say: [L('EARTH', '무리가 발사대로 방향을 틀었습니다. 90초만 버텨 주십시오!')] },
      { text: '수리한 기체에 탑승 (발사대에서 F)', check: () => has('launched'), wp: (q) => q.padWp(), say: [L('LUMI', '무리가 도시에서 멀어졌어요. 연료 충전 완료! 선장님, 집에 가요.')] },
    ],
    outro: [],
  },
];

export class Quests {
  constructor() {
    this.ci = 0; this.si = -1; this.c = {}; this.t = 0; this.cache = {}; this.hinted = false; this.active = false; this.waiting = false;
  }
  get chapter() { return G.noSave && this.ci===CHAPTERS.length ? blueMars : CHAPTERS[this.ci]; }
  get step() { return this.chapter && this.si >= 0 ? this.chapter.steps[this.si] : null; }
  cached(key, fn) {
    const c = this.cache[key];
    if (c && G.t - c.t < 2.5) return c.v;
    const v = fn(); this.cache[key] = { v, t: G.t }; return v;
  }
  padWp() { const b = G.buildings.get('launchpad'); return b ? { x: b.cx, z: b.cz, label: '발사대' } : null; }

  startChapter(i, opts = {}) {
    this.transition = null;
    this.ci = i; this.si = -1; this.c = {}; this.active = true;
    const ch = this.chapter;
    flag(ch.key);
    if (opts.resume) {
      // A chapter preset is already in progress. No blocking intro timer.
      this.waiting = false;
      if (G.showcase===2 && ch.key==='ch4') this.si=1; // antenna and contact complete
      this.next();
      return;
    }
    G.ui.chapterCard(i + 1, ch.name, ch.sub);
    G.audio.play('chapter_complete', { volume: 0.5, pitch: 0.8 });
    this.waiting = true;
    this.transition = { remaining:3.8, run:() => {
      this.waiting = false;
      if (!opts.silent) {
        for (const l of ch.intro) G.ui.say(l.who, l.text, l.dur);
        if(i===1) G.ui.say('LUMI','R로 로버에 타세요. T에서 탐사 경로를 정하고, 회수 기지로 표본을 가져오면 수리 재료를 받을 수 있어요.');
        if (i===0 && G.flight?.gates) G.ui.say('LUMI', '비행 중 확보한 응급 키트 '+Math.min(3,G.flight.gates)+'개를 가방에 넣어 뒀어요.');
      }
      this.next();
    }};
    if (i === 2 && !opts.keepTime) G.dayTime = 0.44;
  }
  next() {
    this.si++; this.t = 0; this.hinted = false; this.c = { ...this.c, kills: 0 };
    const st = this.step;
    if (!st) { this.finishChapter(); return; }
    if (st.say) for (const l of st.say) G.ui.say(l.who, l.text, l.dur);
    if (st.start) st.start(this);
    G.ui.objective();
  }
  finishChapter() {
    const ch = this.chapter;
    this.active = false;
    for (const l of ch.outro) G.ui.say(l.who, l.text, l.dur);
    if (ch.key === 'ch3') G.cine.helmetOff();
    G.ui.chapterDone(this.ci + 1, ch.name);
    G.audio.play('chapter_complete');
    G.save && G.save.save();
    const ci = this.ci;
    if (ci + 1 < CHAPTERS.length) {
      // The helmet shot suspends play for 6.5 s. Keep its title card clear.
      this.transition = { remaining:ch.key === 'ch3' ? 4 : 6, run:() => this.startChapter(ci + 1) };
    }
  }
  update(dt) {
    G.player.vista?.update(dt);
    // Advance only with the simulation. No delayed callback can fire during
    // pause, training, a respawn, a cinematic or after loading another slot.
    if (this.transition) {
      if (dt <= 0 || G.mode !== 'play' || G.player.dead || G.menu || G.paused) return;
      this.transition.remaining -= dt;
      if (this.transition.remaining <= 1e-6) {
        const after = this.transition.run;
        this.transition = null;
        after();
      }
      return;
    }
    if (!this.active || this.waiting || G.player.dead) return;
    const st = this.step; if (!st) return;
    if (this.chapter===blueMars) {
      this.climate ??= new ClimateEngine(G.scene);
      this.climate.update(dt);
      return;
    }
    this.t += dt;
    let done = false;
    if (st.check) done = st.check(this);
    else if (st.prog) { const [a, b] = st.prog(this); done = a >= b; }
    if (done) {
      G.audio.play('quest_complete');
      G.ui.toast('✔ ' + st.text, 'ok');
      if (st.done) st.done(this);
      this.next();
      return;
    }
    if (!this.hinted && this.t > 45 && st.hint) { this.hinted = true; G.ui.say('LUMI', '힌트: ' + st.hint); }
    // Saves keep the roster, not the capsule. Finish the initial group
    // of four first, counting any passengers already on final approach.
    const crew = G.entities;
    if (has('ch4') && has('earth_contact') && crew.podQueue === 0 && G.buildings.get('pad')) {
      const booked = crew.colonists.length + crew.pods.reduce((s, p) => s + (p.state === 'fall' || p.state === 'land' ? p.n : 0), 0);
      const want = Math.min(booked < 4 ? 4 : 16, G.buildings.housing()) - booked;
      if (want > 0) crew.podQueue = Math.min(3, want);
    }
    if (!has('lab') && cnt('lab') >= 1) { flag('lab'); G.ui.toast('연구소 가동 · 이제 고급 장비를 만들 수 있습니다'); }
    // solar flare once terraforming gets going
    if (has('ch3') && !has('flare_done') && G.terraform.overall > 42) { flag('flare_done'); G.events.startFlare(); }
  }
  waypoint() { if(G.rally)return G.rally.waypoint(); const st = this.step; if (!st || !st.wp || this.waiting) return null; return st.wp(this); }
  progress() {
    const st = this.step; if (!st) return null;
    if (st.prog) { const [a, b] = st.prog(this); return [Math.min(a, b), b]; }
    return null;
  }
  // reactive hooks from other systems
  event(type, arg) {
    const st = this.step;
    if (type === 'kill' && st && st.kill) this.c.kills = (this.c.kills || 0) + 1;
    if (type === 'crate' && arg === 'mesa') this.c.crate = true;
    if (type === 'shower_end') this.c.showerEnd = true;
    if (type === 'comet_impact') this.c.comet = true;
    if (type === 'raid_end') this.c.raidEnd = true;
    if (type === 'siege_done') { this.c.siege = true; flag('siege_done'); }
    if (type === 'mine' && arg === B.CRYSTAL && !has('crystal_first')) { flag('crystal_first'); }
    if (type === 'terraform') {
      let msg = { tf25: '대기압이 오르자 더 깊은 군락도 깨어났어요. 같은 신호가 강해져요!', tf50: '얼음이 녹기 시작했어요. 저지대에 물이 고여요!' }[arg];
      // Pressure, warmth and water alone can reach 75%. Greening starts above 1% biomass.
      if (arg === 'tf75') {
        const { s, rates } = G.terraform;
        if (rates.bio > 0) msg = s.bio > 1 ? '초록이 번지고 있어요... 이끼와 꽃이에요!' : '포자가 자리를 잡고 있어요. 곧 첫 이끼가 돋을 거예요!';
        else msg = '테라포밍 75%! ' + guidance(terraformBlocker());
      }
      if (msg) { G.ui.say('LUMI', msg); G.audio.play('levelup', { volume: 0.6 }); }
    }
  }
  mesaCrate() {
    if (this.c.crate || G.entities.crates.some((c) => c.id === 'mesa')) return;
    const x = SITES.mesa.x, z = SITES.mesa.z;
    G.entities.dropCrate(x + 0.5, z + 0.5, { iron: 6, circuit: 4, glass: 4, o2can: 2, medkit: 1, fuel: 4 }, { landed: true, id: 'mesa' });
  }
  scouts() {
    const p = G.player.p;
    for (let i = 0; i < 4; i++) { const a = rand(0, Math.PI * 2), d = rand(18, 24); G.entities.spawnAlien('shardling', p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, { wave: 'scout' }).target = 'player'; }
    G.audio.play('alien_screech', { volume: 1, pitch: 0.8 });
  }
  serialize() { return { ci: this.ci, si: this.si, c: this.c }; }
}

// chapter select / presentation setup
export function setupChapter(n) {
  if (n===CHAPTERS.length+1 && G.noSave) return settleBlueMars();
  const I = G.inv, Bs = G.buildings, F = (f) => flag(f);
  const auto = (type, k = 1) => { for (let i = 0; i < k; i++) autoPlace(type); };
  if (n >= 2) { F('ch1'); F('thrusters'); F('geyser_ride'); F('tut_done'); auto('hab'); I.add('iron_ore', 4, { silent: true }); I.add('regolith', 20, { silent: true }); I.add('water', 6, { silent: true }); I.add('scrap', 10, { silent: true }); I.add('brick', 8, { silent: true }); }
  // The opening chapter collects wreckage here. Later snapshots already
  // have that scrap in inventory and a clear path to the habitat.
  const hab = Bs.get('hab');
  if (hab) {
    const front = hab.cz + hab.d/2;
    for (let z=front; z<front+13; z++) for (let x=Math.floor(hab.cx)-2; x<=hab.cx+2; x++)
      for (let y=hab.y+5; y>=hab.y-2; y--)
        if (G.world.get(x,y,z)===B.SCRAP) G.world.set(x,y,z,B.AIR);
  }
  if (n >= 3) {
    F('ch2'); F('jetpack'); F('drill2');
    auto('solar', 3); auto('battery'); auto('extractor'); auto('oxygen'); auto('refinery');
    I.add('iridium', 3, { silent: true }); I.add('iron', 14, { silent: true }); I.add('glass', 10, { silent: true }); I.add('circuit', 6, { silent: true }); I.add('brick', 24, { silent: true }); I.add('fuel', 4, { silent: true });
  }
  if (n >= 4) {
    F('ch3'); F('crystal_seen'); F('blaster'); F('tf_ui'); F('flare_done'); F('breathable'); F('crystal_first');
    I.onUpgrade('blaster');
    auto('turret', 2); auto('atmos'); auto('heater'); auto('greenhouse'); auto('comet'); auto('seeder');
    const cb = Bs.get('comet'); if (cb) cb.used = true;
    G.terraform.set(100, 100, 100, 100);
    const h = Bs.get('hab'); G.terraform.greenAll(h ? h.cx : SITES.base.x, h ? h.cz : SITES.base.z);
    I.add('crystal', 10, { silent: true }); I.add('cell', 4, { silent: true }); I.add('food', 10, { silent: true }); I.add('iron', 20, { silent: true }); I.add('circuit', 10, { silent: true }); I.add('glass', 14, { silent: true }); I.add('brick', 40, { silent: true });
  }
  if (n===4 && G.showcase===2) {
    auto('comms'); auto('reactor');
    F('earth_contact');
  }
  if (n >= 5) {
    F('ch4'); F('earth_contact'); F('lab'); F('ti_seen'); F('drill3');
    auto('comms'); auto('house', 3); auto('pad'); auto('lab');
    // Keep the factory within walking distance of the plaza, off the mesa.
    if (!autoPlace('factory', (hab?.y ?? 32)+3)) auto('factory');
    auto('reactor'); auto('shield');
    I.add('alloy', 6, { silent: true }); I.add('ti_ore', 8, { silent: true }); I.add('cell', 4, { silent: true }); I.add('iron', 20, { silent: true }); I.add('fuel', 10, { silent: true }); I.add('brick', 30, { silent: true });
    F('drill3');
  }
  stageSettlement(G.world, Bs.list, n);
  if (n===5) G.entities.populateBase(12, Bs.get('hab'));
  G.dayTime = [.055, .185, .434, .225, .385][n-1];
}
export function autoPlace(type, ceiling=Infinity) {
  const Bs = G.buildings; const [w, d] = Bs.dims(type, 0);
  const h = Bs.get('hab'); const cx = h ? Math.round(h.cx) : SITES.base.x, cz = h ? Math.round(h.cz) : SITES.base.z;
  const saved = G.inv.items; G.inv.items = new Proxy({}, { get: () => 999 });
  try {
    for (let r = 0; r < 44; r++) {
      for (let a = 0; a < Math.max(1, r * 8); a++) {
        const ang = (a / Math.max(1, r * 8)) * Math.PI * 2;
        const x0 = Math.round(cx + Math.cos(ang) * r - w / 2), z0 = Math.round(cz + Math.sin(ang) * r - d / 2);
        // keep 1-block walkways between buildings
        const c2 = Bs.check(type, wrapi(x0), wrapi(z0), 0);
        if (c2.ok && c2.y<=ceiling && wideOk(x0, z0, w, d)) { G.inv.items = saved; return Bs.place(type, wrapi(x0), wrapi(z0), 0, { y: c2.y, silent: true, instant: true }); }
      }
    }
  } finally { G.inv.items = saved; }
  return null;
}
function wideOk(x0, z0, w, d) {
  // Leave a walkable approach from the habitat, with room for the pilot,
  // LUMI and the full chase camera behind them. Only affects preset bases.
  const hab = G.buildings.get('hab');
  if (hab && Math.abs(wdelta(x0+w/2, hab.cx)) < w/2+2.6 &&
      Math.abs(wdelta(z0+d/2, hab.cz+hab.d/2+6.5)) < d/2+6.5) return false;
  for (const b of G.buildings.list) {
    const ox = Math.abs(((b.x0 + b.w / 2) - (x0 + w / 2) + W * 1.5) % W - W / 2) < (b.w + w) / 2 + 1.5;
    const oz = Math.abs(((b.z0 + b.d / 2) - (z0 + d / 2) + W * 1.5) % W - W / 2) < (b.d + d) / 2 + 1.5;
    if (ox && oz) return false;
  }
  return true;
}
export { near, wdist };
