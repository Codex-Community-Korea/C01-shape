import { G } from '../core/state.js';
import { ITEMS } from '../data/content.js';
import { canLaunchBoard } from '../game/water-board.js';
import { bindFieldGestures } from './field-gestures.js';
import { openFieldActions, walkingFarm } from './field-actions.js';
import './field-hud.css';
import './field-controls.css';

// Adapt short HUD cues only when a new objective appears. The quest data and
// the full keyboard guide remain available to players using a physical keyboard.
export function touchObjective(text) {
  if (typeof text !== 'string') return text;
  return text.replace('F를 누르세요','이용을 누르세요')
    .replace('기체 옆에서 F로 출격　　J 정비','기체 옆에서 ‘이용’으로 출격 · 더보기에서 정비')
    .replace('기체 옆에서 F로 부품 장착 또는 출격','기체 옆에서 ‘이용’을 눌러 장착 또는 출격')
    .replace('WASD로 걸어 보기 (마우스로 시점)','왼쪽 스틱으로 걷기 · 화면을 밀어 시점 조절')
    .replace('점프 — Space','점프 버튼 누르기')
    .replace('공중에서 Space를 길게','공중에서 점프를 길게 누르기')
    .replace('숫자 키로 조명을 고르고 우클릭으로 놓기','단축바에서 조명을 고르고 설치 누르기')
    .replace('E를 열고 고철로 임시 조명 만들기','가방 → 블록에서 고철로 조명 만들기')
    .replace('(E → 제작)','(가방 → 가공)').replace('(E →','(가방 →').replace('(B →','(더보기 → 건설 →')
    .replace('F로 혜성 호출','이용 → 혜성 호출')
    .replace('F를 눌러','‘이용’을 눌러').replace('에서 F)','에서 이용)')
    .replace('J 정비','더보기 → 정비').replace('좌클릭 길게','채광 길게').replace('1 드릴 선택','단축바에서 드릴 선택');
}

// Match the field lessons and their delayed hints, leaving unrelated messages
// (including control names in other modes) untouched.
export function touchAdvice(text) {
  if (typeof text !== 'string') return text;
  if (text.startsWith('✔ ')) return touchObjective(text);
  return text
    .replace('WASD로 걷고 마우스로 주변을 둘러보세요','왼쪽 스틱으로 걷고 화면을 밀어 둘러보세요')
    .replace('왼쪽 위 JET 막대','화면 위 추진팩 막대')
    .replace('먼저 Space로 점프하고, 몸이 뜬 상태에서 Space를 다시 꾹 누르고 있으세요','점프 버튼을 누른 뒤 공중에서 다시 길게 누르세요')
    .replace(/Space를 (?:꾹|길게) 누르면/,'점프 버튼을 길게 누르면')
    .replace('꼭대기에서 Space로 부스트하면','꼭대기에서 점프를 길게 누르면')
    .replace('공중에서 Space를 길게 눌러 추진팩','공중에서 점프를 길게 눌러 추진팩')
    .replace('왼쪽 클릭을 꾹 누르면 드릴','채광을 길게 누르면 드릴')
    .replace('조준하고 왼쪽 버튼을 길게 누르세요','조준하고 채광을 길게 누르세요')
    .replace('궁금하면 J를 눌러 봐요','궁금하면 더보기에서 여정 사진을 열어 봐요')
    .replace('E를 눌러 제작 창을 열','가방을 열')
    .replace('E → 블록 탭','가방 → 블록 탭')
    .replace('숫자 키나 마우스 휠로 고른 다음, 땅을 조준하고 오른쪽 클릭!','조명을 고르고 땅을 조준한 뒤 설치를 누르세요.')
    .replace('나침반의 노란 마름모를 따라 간헐천 위에','목표 화살표를 따라 간헐천 위에')
    .replace('Q를 누르면 주변 광물을 스캔해요','스캔을 누르면 주변 광물이 보여요')
    .replace(/Q 스캔(?=이|을)/,'스캔')
    .replace('E 키 → 가공 → 물. 클릭으로 제작해요','가방 → 가공 → 물에서 제작을 누르세요')
    .replace('E에서 철판·유리를','가방에서 철판·유리를')
    .replace('E로 재료를 가공','가방에서 재료를 가공')
    .replace('B 메뉴에', '더보기 → 건설에')
    .replace('B를 눌러 건설 메뉴를 열고','더보기에서 건설을 눌러')
    .replace('평평한 곳을 조준하고 클릭!','평평한 곳을 조준하고 건설을 누르세요.')
    .replace(/B → (테라포밍|에너지|도시)/g,'더보기 → 건설 → $1')
    .replace('옆에서 F를 눌러','옆에서 이용을 눌러')
    .replace('F로 수리','이용을 눌러 수리')
    .replace('가서 F를 누르면 쓰다듬을','가서 이용을 누르면 쓰다듬을')
    .replace('먼저 G로 관찰하세요','먼저 더보기 → 생물 관찰을 누르세요')
    .replace('안테나 앞에서 F를 누르세요','안테나 앞에서 이용을 누르세요')
    .replace('비콘 앞에서 F → 혜성 호출','비콘 앞에서 이용 → 혜성 호출')
    .replace('전력이 30% 이상이면 F로 호출해요','전력이 30% 이상이면 이용 → 혜성 호출을 누르세요')
    .replace('M으로 지도를 열면 간헐천이','더보기에서 지도를 열면 간헐천이')
    .replace('보급 캡슐 투하 중 · M으로 위치 확인','보급 캡슐 투하 중 · 더보기에서 지도 확인')
    .replace('수상 보드 탑승 · WASD 이동','수상 보드 탑승 · 왼쪽 스틱으로 이동')
    .replace('Space로 정차한 후 Q를 누르세요','제동으로 멈춘 뒤 시추를 누르세요')
    .replace('A·D로 협곡을','왼쪽 스틱으로 협곡을')
    .replace('Q로 시추','시추 버튼 누르기')
    .replace(/Q로 (측량|회수)/,'시추 버튼으로 $1')
    .replace('마지막 중계기에서 X로 회수하세요','마지막 중계기에서 더보기 → 중계기 회수를 누르세요')
    .replace('탐사로 기록 시작 · Y로 종료','탐사로 기록 시작 · 더보기 → 경로 기록 중지')
    .replace('평지에서 정지한 뒤 U를 누르세요','평지에 멈춘 뒤 더보기에서 보급소를 선택하세요')
    .replace('U로 회수','더보기에서 보급소를 회수')
    .replace('T로 차량 회수','더보기 → 로버 탐사에서 회수')
    .replace('R로 로버에 타세요. T에서','로버 옆에서 탑승을 누르세요. 탐사에서')
    .replace('R로 로버에 탑승하거나 T로 회수하세요','로버 옆에서 탑승하거나 더보기 → 로버 탐사에서 회수하세요');
}

const cues = { F:'이용', Shift:'스틱 위', G:'더보기', P:'더보기', 'Shift + P':'더보기', Z:'잠수' };
export function touchPrompt(text) {
  const riding = G.player.boarding;
  // At ankle depth the suit can launch the board before swimming starts.
  // The pad has no ascent or dive button there.
  if (text.startsWith('<b>R</b>수상 보드')) {
    return '<b>더보기</b>수상 보드 타기' + (G.player.swimming ? '　상승·잠수는 길게' : '');
  }
  if (riding && text.startsWith('수상 보드 · ')) {
    return text.split('　')[0] + '　<b>스틱 위</b>가속　<b>더보기</b>이용';
  }
  if (text === '<b>Space</b>수면으로　<b>Z</b>잠수') return '상승 또는 잠수 버튼을 길게 누르세요';
  if (text === '<b>Z</b>길게 눌러 잠수') return '<b>잠수</b>길게 눌러 내려가기';
  return text.replace(/<b>([^<]+)<\/b>/g, (full, key) => {
    let label = cues[key];
    if (key === 'R') label = riding ? '하차' : G.expedition?.nearby && !G.player.swimming ? '탑승' : '더보기';
    if (key === 'Space') label = riding ? '제동' : '상승';
    if (key === 'E') label = G.ui.quickCraft ? '가방' : '루미';
    return label ? '<b>'+label+'</b>' : full;
  });
}

// The canvas remains the look surface. Keep the HUD transparent to touches
// outside the controls so dragging across a label never starts an action.
export function fieldControls(ui) {
  const input = G.input;
  if (!input.touchMode && !navigator.maxTouchPoints && !window.matchMedia?.('(any-pointer: coarse)').matches) return;
  const hud = ui.hudEl, bar = hud.querySelector('#hotbar');
  const pad = document.createElement('div');
  pad.hidden = true;
  pad.id = 'fieldControls';
  pad.innerHTML = `
    <button type="button" class="fieldPause" aria-label="일시정지">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14m8-14v14"/></svg>
    </button>
    <div class="fieldStick" aria-hidden="true"><span class="knob"></span></div>
    <div class="fieldPad">
      <button type="button" class="fieldMenu"></button>
      <button type="button" class="fieldAux"></button>
      <button type="button" class="fieldMore">더보기</button>
      <button type="button" class="fieldUse"></button>
      <button type="button" class="fieldJump"></button>
      <button type="button" class="fieldFire"></button>
    </div>`;
  const find = name => pad.querySelector('.field'+name);
  const stick = find('Stick'), more = find('More'), pause = find('Pause');
  const menu = find('Menu'), aux = find('Aux'), use = find('Use'), jump = find('Jump'), fire = find('Fire');
  hud.append(pad);
  let showing = false, lastSlot = -1, survey = null;
  // A narrower belt can lose the current tool even when the selection did not change.
  window.addEventListener('resize', () => { lastSlot = -1; });
  const ready = () => G.mode === 'play' && !G.menu && !G.paused && !G.player?.dead &&
    !G.filmMode && !G.photoCam && !G.testDeck?.paused && !document.hidden &&
    hud.style.opacity !== '0' && input.enabled !== false;
  const activate = () => {
    if (!ready()) return false;
    if (!input.touchMode) input.setTouchMode(true);
    return true;
  };
  const release = bindFieldGestures({input, stick, pad, bar, canvas:input.canvas, active:activate});
  function hide() {
    if (!showing) return;
    showing = false;
    pad.hidden = true;
    // Maintain the compact gauges through a panel or cinematic fade.
    release();
    lastSlot = -1;
  }
  more.onclick = () => {
    if (!activate() || G.buildings.ghost) return;
    hide();
    openFieldActions(ui);
  };
  pause.onclick = () => {
    if (!activate()) return;
    hide();
    ui.openPause();
  };
  // Let a horizontal swipe scroll the belt. Only a completed tap selects
  // an item, using the same frame-bound input as the keyboard.
  bar.addEventListener('click', e => {
    const i = ui.slots.indexOf(e.target.closest('.slot'));
    if (!showing || i < 0 || !G.inv.hotbar[i] || !activate()) return;
    input.touchKey('Digit'+(i+1),true);
    input.touchKey('Digit'+(i+1),false);
  });
  function action(b, key, label) {
    if (b.textContent !== label) b.textContent = label;
    if (b.dataset.key === key || b.dataset.mouse === key) return;
    delete b.dataset.key;
    delete b.dataset.mouse;
    if (key === '0') b.dataset.mouse = key;
    else b.dataset.key = key;
  }
  function update() {
    if (!input.touchMode) {
      hide();
      hud.classList.remove('touchField');
      return;
    }
    if (!ready()) { hide(); return; }
    if (!showing) {
      pad.hidden = false;
      hud.classList.add('touchField');
      showing = true;
    }
    const p = G.player, rover = G.expedition, riding = rover?.riding;
    const building = !!G.buildings.ghost, board = p.boarding;
    const braking = riding || board;
    const farm = walkingFarm();
    const farming = farm?.enabled;
    const item = G.inv.selected(), kind = ITEMS[item]?.kind;
    const primary = item === 'drill' ? '채광' : item === 'blaster' ? '발사' :
      kind === 'block' ? '설치' : '사용';
    if (G.routeAtlas && !G.testMode) survey ??= hud.querySelector('#surveyJob');
    const job = survey && !survey.hidden && survey.surveyKey;
    // A seabed measurement requires holding both Dive and Survey to stay grounded.
    const diveJob = job && p.swimming && !building && !braking;
    action(jump,'Space',braking ? '제동' : p.swimming ? '상승' : '점프');
    if (farming) {
      const b = farm.target;
      const label = !b ? '농사' : !farm.plots.includes(b) ? '심기' : b.progress >= 1 ? '수확' :
        b.wet || b.auto ? '상태' : '물 주기';
      action(fire,'KeyF',label);
      action(use,'Slash','작물 변경');
    } else {
      action(fire,riding ? 'KeyQ' : '0',riding ? '시추' : building ? '건설' : primary);
      if (diveJob) action(use,'KeyL','조사');
      else action(use,building || braking ? 'KeyR' : 'KeyF',building ? '회전' : braking ? '하차' : '이용');
    }
    action(menu,building ? 'KeyB' : riding ? 'KeyT' : 'KeyE',
      building ? '취소' : riding ? '탐사' : ui.quickCraft ? '가방' : '루미');
    if (farming) action(aux, 'Comma', '농사 종료');
    else if (job && !building && !diveJob) action(aux, 'KeyL', '조사');
    else if (building) action(aux, 'ShiftLeft', '연속');
    else if (riding || board) action(aux, 'KeyM', '지도');
    else if (p.swimming) action(aux, 'KeyZ', '잠수');
    else if (rover?.nearby) action(aux, 'KeyR', '탑승');
    else if (rover && canLaunchBoard(p,G.water?.level)) action(aux, 'KeyR', '보드');
    else action(aux, 'KeyQ', '스캔');
    if (more.disabled !== building) more.disabled = building;
    const disabled = !farming && !building && !riding && !item;
    if (fire.disabled !== disabled) fire.disabled = disabled;
    if (!riding && G.inv.sel !== lastSlot) {
      lastSlot = G.inv.sel;
      ui.slots[lastSlot]?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  return {update,hide,get diveJob(){ return use.dataset.key === 'KeyL'; }};
}
