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
  return text.replace('기체 옆에서 F로 출격　　J 정비','기체 옆에서 ‘이용’으로 출격 · 더보기에서 정비')
    .replace('기체 옆에서 F로 부품 장착 또는 출격','기체 옆에서 ‘이용’을 눌러 장착 또는 출격')
    .replace('WASD로 걸어 보기 (마우스로 시점)','왼쪽 스틱으로 걷기 · 화면을 밀어 시점 조절')
    .replace('점프 — Space','점프 버튼 누르기')
    .replace('공중에서 Space를 길게','공중에서 점프를 길게 누르기')
    .replace('숫자 키로 조명을 고르고 우클릭으로 놓기','단축바에서 조명을 고르고 설치 누르기')
    .replace('E를 열고','가방을 열고').replace('(E →','(가방 →').replace('(B →','(더보기 → 건설 →')
    .replace('F를 눌러','‘이용’을 눌러').replace('에서 F)','에서 이용)')
    .replace('J 정비','더보기 → 정비').replace('좌클릭 길게','채광 길게').replace('1 드릴 선택','단축바에서 드릴 선택');
}

const cues = { F:'이용', Shift:'스틱 위', G:'더보기', P:'더보기', 'Shift + P':'더보기', Z:'잠수' };
export function touchPrompt(text) {
  const riding = G.player.boarding;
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
  const ready = () => G.mode === 'play' && !G.menu && !G.paused && !G.player?.dead &&
    !G.filmMode && !G.photoCam && !G.testDeck?.paused && !document.hidden &&
    hud.style.opacity !== '0' && input.enabled !== false;
  const activate = () => {
    if (!ready()) return false;
    if (!input.touchMode) input.setTouchMode(true);
    return true;
  };
  const release = bindFieldGestures({input, stick, pad, canvas:input.canvas, active:activate});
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
    const job = survey && !survey.hidden;
    action(jump,'Space',braking ? '제동' : p.swimming ? '상승' : '점프');
    if (farming) {
      const b = farm.target;
      const label = !b ? '농사' : !farm.plots.includes(b) ? '심기' : b.progress >= 1 ? '수확' :
        b.wet || b.auto ? '상태' : '물 주기';
      action(fire,'KeyF',label);
      action(use,'Slash','작물 변경');
    } else {
      action(fire,riding ? 'KeyQ' : '0',riding ? '시추' : building ? '건설' : primary);
      action(use,building || braking ? 'KeyR' : 'KeyF',building ? '회전' : braking ? '하차' : '이용');
    }
    action(menu,building ? 'KeyB' : riding ? 'KeyT' : 'KeyE',
      building ? '취소' : riding ? '탐사' : ui.quickCraft ? '가방' : '루미');
    if (farming) action(aux, 'Comma', '농사 종료');
    else if (job && !building) action(aux, 'KeyL', '조사');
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
  return {update,hide};
}
