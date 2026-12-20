// The progression line: eight tech stages that run under the chapters, the way a block-survival game moves
// from wood to stone to iron to diamond. Each stage names what it opens up and what reaches the next one.
// Stages are sticky (flags tier1..tier8) so a stage, once reached, stays reached.
import { G, has, flag } from '../core/state.js';
import { ITEMS } from '../data/content.js';
import { itemIcon } from '../render/atlas.js';

const inv = () => G.inv || G.inventory;
const got = (k) => { const i = inv(); return i && i.collected ? i.collected[k] || 0 : 0; };
const cnt = (t) => (G.buildings ? G.buildings.count(t) : 0);
const ci = () => (G.quests ? G.quests.ci || 0 : 0);

export const TIERS = [
  { name: '불시착', tool: '드릴 Mk I', opens: '고철 · 얼음 · 레골리스 · 현무암', icons: ['scrap', 'ice', 'regolith'], next: '물과 벽돌로 거주 모듈 짓기', check: () => true },
  { name: '첫 거주지', tool: '거주 모듈', opens: '물 · 화성 벽돌 · 산소 안전지대', icons: ['water', 'brick'], next: '철광석을 제련해 철판 만들기', check: () => cnt('hab') >= 1 || ci() >= 1 },
  { name: '철기 시대', tool: '휴대용 제련', opens: '철판 · 유리 · 태양광 · 생명 유지 설비 · 제트팩', icons: ['iron', 'glass', 'silica'], next: '드릴 Mk II 제작', check: () => got('iron') >= 1 || has('drill2') },
  { name: '단단한 광물', tool: '드릴 Mk II', opens: '운석 이리듐 · 오로라이트 결정', icons: ['iridium', 'crystal'], next: '테라포밍 시작', check: () => has('drill2') },
  { name: '테라포밍', tool: '대기 · 온도 · 생명 설비', opens: '숨 쉴 수 있는 별 · 블래스터 · 방어 시설', icons: ['crystal', 'cell'], next: '대기 완성 후 도시 건설', check: () => ci() >= 2 },
  { name: '콜로니', tool: '연구소 · 자동화 공장', opens: '이주민 · 에너지 셀 · 고급 장비', icons: ['circuit', 'cell'], next: '드릴 Mk III 제작', check: () => cnt('lab') >= 1 || has('lab') },
  { name: '티타늄', tool: '드릴 Mk III', opens: '티타늄 광석 · 합금 · 우주선 선체', icons: ['ti_ore', 'alloy'], next: '기체 수리', check: () => has('drill3') },
  { name: '귀환', tool: '귀환선', opens: '발사 — 작은 별에게 작별을', icons: ['fuel', 'alloy'], next: '', check: () => cnt('launchpad') >= 1 },
];

const LUMI = [
  null,
  '첫 단계 돌파! 이제 이 별에 우리 집이 생겼어요. 다음은 철이에요 — 철광석을 E 메뉴에서 녹이면 돼요.',
  '철기 시대예요! 철판과 유리로 할 수 있는 게 확 늘었어요. 단단한 운석을 캐려면 드릴 Mk II가 필요해요.',
  '드릴 Mk II! 이제 운석의 이리듐도, 동굴의 오로라이트 결정도 캘 수 있어요.',
  '테라포밍 단계예요. 이 별이 숨을 쉬게 만들어 봐요.',
  '콜로니 단계! 연구소에서 드릴 Mk III를 만들 수 있어요. 협곡의 티타늄이 기다려요.',
  '드릴 Mk III! 가장 단단한 티타늄까지 캘 수 있어요. 충돌로 손상된 선체를 고칠 차례예요.',
  '발사대가 섰어요. 마지막 단계, 집으로 돌아갈 시간이에요.',
];

export class Progress {
  constructor() { this.tier = 0; this.el = null; this.quiet = true; }

  level() { let t = 0; for (let i = 0; i < TIERS.length; i++) if (has('tier' + (i + 1))) t = i; return t; }

  build() {
    const root = G.ui && G.ui.root; if (!root || this.el) return;
    const el = document.createElement('div'); el.id = 'tierbar'; el.className = 'tierbar';
    el.innerHTML = `<div class="tpips"></div><div class="tname"></div>`;
    root.appendChild(el); this.el = el;
    const ban = document.createElement('div'); ban.id = 'tierban'; ban.className = 'tierban hidden'; root.appendChild(ban); this.ban = ban;
  }

  update(dt) {
    if (!G.quests || !G.ui) return;
    this.build();
    // reach every stage whose condition holds, in order (stages never skip ahead of the one before)
    for (let i = 0; i < TIERS.length; i++) {
      if (has('tier' + (i + 1))) continue;
      if (i > 0 && !has('tier' + i)) break;
      if (!TIERS[i].check()) break;
      flag('tier' + (i + 1));
      if (i > 0 && G.mode === 'play' && !this.quiet) this.announce(i);
    }
    this.quiet = G.mode !== 'play';
    const t = this.level();
    const show = G.mode === 'play' && !G.ui.overlay;
    this.el.style.display = show ? 'flex' : 'none';
    if (this.tier !== t || !this.el.dataset.t) {
      this.tier = t; this.el.dataset.t = String(t);
      this.el.querySelector('.tpips').innerHTML = TIERS.map((_, i) => `<i class="${i < t ? 'done' : i === t ? 'now' : ''}"></i>`).join('');
      this.el.querySelector('.tname').innerHTML = `<b>단계 ${t + 1}/${TIERS.length}</b> ${TIERS[t].name}${TIERS[t].next ? `<span>다음 · ${TIERS[t].next}</span>` : ''}`;
    }
    if (this.banT > 0) { this.banT -= dt; if (this.banT <= 0) this.ban.classList.add('hidden'); }
  }

  announce(i) {
    const T = TIERS[i];
    const icons = T.icons.filter((k) => ITEMS[k]).map((k) => `<img src="${itemIcon(k, 48)}" alt="">`).join('');
    this.ban.innerHTML = `<div class="tk">NEW STAGE · ${i + 1} / ${TIERS.length}</div><div class="tn">${T.name}</div><div class="ti">${icons}</div><div class="to">${T.tool} — ${T.opens}</div>`;
    this.ban.classList.remove('hidden'); this.ban.style.animation = 'none'; void this.ban.offsetWidth; this.ban.style.animation = '';
    this.banT = 5;
    G.audio.play('levelup', { volume: 0.8 });
    if (LUMI[i]) setTimeout(() => { if (G.mode === 'play') G.ui.say('LUMI', LUMI[i]); }, 1800);
  }

  // rows for the journey panel
  ladderHTML() {
    const t = this.level();
    return `<div class="ladder"><div class="lh">진행 라인 — 도구가 좋아질수록 캘 수 있는 것이 늘어나요</div><div class="lrow">${TIERS.map((T, i) => {
      const icons = T.icons.filter((k) => ITEMS[k]).map((k) => `<img src="${itemIcon(k, 32)}" alt="">`).join('');
      return `<div class="lstep ${i < t ? 'done' : i === t ? 'now' : 'future'}"><div class="ln">${i + 1}</div><div class="lt">${T.name}</div><div class="li">${icons}</div><div class="lo">${T.tool}</div><div class="lx">${T.opens}</div></div>`;
    }).join('<div class="larr">›</div>')}</div></div>`;
  }
}
