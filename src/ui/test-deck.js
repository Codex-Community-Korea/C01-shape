import './test-deck.css';
import { demoId, demoStages, demoURL, demoBoundary } from '../campaign/field-demo.mjs';
import { collides } from '../game/physics.js';
import { navigatePicker } from './menu-navigation.js';
import { G } from '../core/state.js';
import { terrainU } from '../render/terrainmat.js';
import { checkpoints, resolveCheckpoint, campView, canRewind, startCheckpoint } from '../game/test-checkpoints.js';
import { ships, nameOf } from '../orbit/fleet.js';
import { data as art } from '../orbit/binary.js';
import { startStage } from '../orbit/stage/index.js';
import { returnStage } from '../core/test-stages.js';

const stageById = id => checkpoints.find(stage => stage.id === id);
const terraLabels = ['온실 수확', '첫 파종', '혜성 착수', '첫 호흡', '이주 도시'];
const terraStage = n => ({ ...stageById('upgrade'), terra:n, label:'T' + n + ' · ' + terraLabels[n-1] });

// Called before settings, campaign data or the flight profile can be read.
export function readTestStart() {
  const params = new URLSearchParams(location.search);
  const demo = demoId(params);
  if (demo) {
    const sourceId = demoStages[demo];
    G.testMode = G.noSave = true;
    G.unlimitedResources = G.filmMode = false;
    return { demo, stage:resolveCheckpoint(sourceId), sourceId, ship:0 };
  }
  const sourceId = params.get('test');
  let stage = resolveCheckpoint(sourceId);
  if (stage?.id === 'upgrade' && /^[1-5]$/.test(params.get('terra')) &&
      !params.has('demo') && params.get('film') !== '1' && params.get('lab') !== '1' && !globalThis.__sfLab) {
    const terra = Number(params.get('terra'));
    stage = terraStage(terra);
  }
  const shooting = params.has('stage') && returnStage(params.get('stage'));
  if (!stage && !shooting) return null;
  const index = params.get('ship') ?? (shooting ? '0' : null);
  const ship = /^[0-5]$/.test(index) ? Number(index) : 1;
  G.testMode = G.noSave = true;
  if (shooting) return { shooting, ship };
  G.unlimitedResources = params.get('resources') === '1';
  G.filmMode = params.get('film') === '1';
  if (G.filmMode) document.body.classList.add('testFilm');
  const shot = G.filmMode ? campView(stage, params.get('shot')) : null;
  return { stage, ship, sourceId, shot };
}

function testURL(target, free, film) {
  const url = new URL(location.href);
  if (url.searchParams.has('stage')) url.searchParams.delete('manual');
  for (const key of ['test', 'ship', 'resources', 'film', 'stage', 'demo', 'terra']) url.searchParams.delete(key);
  if (target?.shot && film) url.searchParams.set('shot', target.shot);
  else url.searchParams.delete('shot');
  if (target) {
    // Preserve a shared shot's exact entry time through reloads and toggles.
    url.searchParams.set('test', target.sourceId ?? target.stage.id);
    url.searchParams.set('ship', target.ship);
    url.searchParams.set('resources', free ? '1' : '0');
    if (film) url.searchParams.set('film', '1');
    else if (target.stage.terra) url.searchParams.set('terra', target.stage.terra);
  }
  return url;
}

// Only suppress helpers for the draw. Mining, targeting and the scanner keep
// their state, including when a browser switches back to normal view mid-scan.
function renderFilm(dt) {
  const hidden = [];
  const hide = object => {
    if (!object?.visible) return;
    object.visible = false;
    hidden.push(object);
  };
  const target = terrainU.uTgt.value;
  const weight = target.w;
  // A recording lens must never alter shoulder-camera collision or aiming.
  const lens = G.testSettlement?.shot?.fov;
  const cam = G.camera, normal = cam.fov;
  try {
    target.w = 0;
    hide(G.player.outline);
    hide(G.scene.children.find(o => o.name === 'Lumi survey'));
    for (const mark of G.entities.scanMarks) hide(mark.s);
    for (const marker of G.fx.markers) hide(marker.g);
    for (const shard of G.play.shards || []) hide(shard.m);
    if (lens) { cam.fov = lens; cam.updateProjectionMatrix(); }
    G.post.render(dt);
  } finally {
    if (lens) { cam.fov = normal; cam.updateProjectionMatrix(); }
    target.w = weight;
    for (const object of hidden) object.visible = true;
  }
}

function refreshCosts() {
  const ui = G.ui;
  if (G.menu === 'craft') ui.openCraft(ui.craftTab);
  if (G.menu === 'build') ui.openBuild(ui.buildCat);
  if (G.menu === 'lumi') ui.openLumi();
  if (G.menu === 'expedition') ui.openExpedition();
  if (G.menu === 'building') {
    if (ui.overlay.querySelector('.raceWindow')) ui.openRally();
    else ui.closeAll(false);
  }
}

function picker() {
  const dialog = document.createElement('dialog');
  dialog.id = 'testDeck';
  dialog.setAttribute('aria-labelledby', 'testHeading');
  dialog.innerHTML = `
    <header><h2 id="testHeading">테스트 모드</h2><button data-close>Esc 닫기</button></header>
    <p data-note></p>
    <fieldset><legend>기체 선택</legend><div class="testShips">
      ${ships.map((s, i) => `<label>
        <input type="radio" name="testShip" value="${i}">
        <img alt="" src="${art['portraits/' + 'ABCDEF'[i] + '.jpg']}">
        <span>${nameOf(i)}</span>
      </label>`).join('')}
    </div></fieldset>
    <div class="testOptions"><h3>기지 발전 단계</h3>
      <button data-film aria-label="촬영 모드">촬영 모드 <b></b></button>
      <button data-resources aria-label="자원 무제한">자원 무제한 <b></b></button></div>
    <div class="testStages">
      ${checkpoints.map(({ id, label, detail }, i) => `
        <button data-stage="${id}"><i>0${i + 1}</i><span>${label}<small>${detail}</small></span></button>
      `).join('')}
      <label class="testShot" hidden>${resolveCheckpoint('escape').label} 촬영 장면
        <select data-camp-shot>
          <option value="">기본 전경</option>
          <option value="dawn">기지의 새벽</option>
          <option value="rain">비 오는 기지</option>
          <option value="window">주거 돔 창가</option>
          <option value="garden">온실 정원</option>
          <option value="harvest">온실 수확</option>
          <option value="aurora">오로라</option>
        </select>
      </label>
    </div>
    <section class="showcase" aria-label="시연 구간">
      <div><h3>테라포밍</h3><div class="destinations">
        ${terraLabels.map((label,i)=>`<button data-terra="${i+1}"><b>T${i+1}</b> ${label}</button>`).join('')}
      </div></div>
      <div><h3>현장 데모 <small>반경 24m</small></h3><div class="destinations">
        <button data-demo="1">첫 하선</button><button data-demo="repair">기체 수리</button><button data-demo="launch">화성 탈출</button>
      </div></div>
    </section>
    <footer><span><kbd>₩</kbd> 또는 <kbd>\`</kbd> 열기 · 닫기　 <kbd>Shift</kbd> + <kbd>₩</kbd> 다시 시작　 <kbd>F8</kbd> 촬영 모드</span>
      <button data-exit>테스트 종료</button></footer>`;
  if (globalThis.__sfLab) dialog.querySelector('.showcase').remove();
  // Keep W paired with the launch base even when a narrow grid reflows.
  const shot = dialog.querySelector('[data-camp-shot]');
  shot.onkeydown = e => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) dialog.querySelector('[data-stage=escape]').focus();
      return;
    }
    const step = { KeyA:-1, ArrowLeft:-1, ArrowUp:-1, KeyD:1, ArrowRight:1, ArrowDown:1 }[e.code];
    if (!step) return;
    e.preventDefault();
    const next = shot.selectedIndex + step;
    if (!e.repeat && shot.options[next]) shot.selectedIndex = next;
  };
  document.body.append(dialog);
  return dialog;
}

function deckKeydown(e) {
  const action = ['Enter','NumpadEnter','Space'].includes(e.code);
  // Holding Enter to open the picker must not activate its newly focused stage.
  if (action && e.repeat && e.target.matches('button')) e.preventDefault();
  if (e.currentTarget.matches('dialog')) {
    e.stopPropagation();
    navigatePicker(e.currentTarget, e);
    return;
  }
  if (!action && e.target.matches('[data-flight-tools]')) return;
  // Native Tab and button activation stay on the toolbar. Move focus back
  // to the field on a gameplay key so the next Space jumps as well.
  if (!action && e.code !== 'Tab' && G.mode === 'play' && !e.target.closest('dialog')) {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.code.startsWith('Shift')) e.target.blur();
    return;
  }
  e.stopPropagation();
}

function toolbar() {
  const bar = document.createElement('nav');
  bar.id = 'testBar';
  bar.setAttribute('aria-label', '테스트 관리');
  bar.innerHTML = `
    <button data-change aria-label="시작 지점 변경" title="시작 지점 변경 (₩)">
      <em>TEST</em><span></span><kbd>₩</kbd>
    </button>
    <button data-replay title="다시 시작 (Shift + ₩)" aria-label="다시 시작">↻ <span>다시</span></button>
    <button data-resources aria-label="자원 무제한">자원 <b></b></button>
    <button data-film aria-label="촬영 모드" title="화면 표시 숨기기 · F8 또는 ₩로 복원">촬영 <kbd>F8</kbd></button>
    <button data-exit aria-label="테스트 종료" title="테스트 종료 · 첫 화면으로">종료</button>
    <button data-flight-tools aria-haspopup="dialog" aria-expanded="false" aria-label="테스트 도구"><em>TEST</em>⌄</button>`;
  document.body.append(bar);
  return bar;
}

function exit() {
  // Keep both guards set through beforeunload, including on the offline page.
  location.replace(testURL(null));
}

// Stage links have no settlement to return to. Avoid allocating the terrain,
// player, ground renderer and their animation loop only to suspend them.
export async function startTestStage({ shooting, ship }) {
  G.mode = 'landing';
  await startStage({ stage: shooting, shipIndex: ship, test: true, onFinish: exit });
}

// A demo exposes only its three destinations. Do not construct the full
// test picker or install film, unlimited-resource or stage-launch shortcuts.
function installDemo(initial, placeWreck) {
  const go = id => location.replace(demoURL(location.href,id));
  const replay = () => go(initial.demo);
  const bar = document.createElement('nav');
  bar.id = 'testBar';
  bar.setAttribute('data-demo-bar','');
  bar.setAttribute('aria-label', '데모 조작');
  bar.innerHTML = `
    <button data-change aria-label="데모 구간 선택 · 24m"><em>DEMO</em>구간 <span>선택 · 24m</span></button>
    <button data-replay aria-label="다시 시작">↻<span>다시</span></button>
    <button disabled>저장 안 함</button>`;
  const dialog = document.createElement('dialog');
  dialog.id = 'testDeck';
  dialog.setAttribute('aria-labelledby','demoHeading');
  dialog.innerHTML = `
    <header><h2 id="demoHeading">데모 구간 선택</h2><button data-close>Esc 닫기</button></header>
    <p>기체 반경 24m에서 체험합니다. 구간을 바꾸면 처음부터 시작하며 진행 상황은 저장되지 않습니다.</p>
    <div class="testStages">${Object.entries(demoStages).map(([id,stage], i) => {
      const entry = resolveCheckpoint(stage);
      return `<button data-stage="${id}" ${initial.demo === id ? 'data-current' : ''}><i>0${i+1}</i><span>${entry.label}<small>${entry.detail}</small></span></button>`;
    }).join('')}</div>`;
  document.body.append(bar,dialog);
  let busy = true, restoreLock = false;
  const open = () => {
    if (busy || dialog.open) return;
    restoreLock = G.input.locked;
    dialog.showModal();
    G.input.keys.clear();
    G.input.endFrame();
    G.input.unlock();
    dialog.querySelector('[data-current]').focus();
  };
  dialog.onclose = () => {
    if (restoreLock && G.mode === 'play' && !G.menu) G.input.lock();
    restoreLock = false;
  };
  dialog.onkeydown = deckKeydown;
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  for (const button of dialog.querySelectorAll('[data-stage]')) button.onclick = () => go(button.dataset.stage);
  bar.onkeydown = e => { if (G.mode === 'play') deckKeydown(e); };
  bar.querySelector('[data-change]').onclick = event => {
    if (event.detail) event.currentTarget.blur();
    open();
  };
  bar.querySelector('[data-replay]').onclick = replay;
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code !== 'Backquote' && e.key !== '₩' && e.key !== '`') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || busy) return;
    if (dialog.open) dialog.close();
    else if (e.shiftKey) replay();
    else open();
  },true);
  G.input.allowKeys = () => !busy && !dialog.open && !G.paused && !document.hidden;
  G.startStage = ({onFinish}) => onFinish(null);
  return {
    demo:true, open, replay, exit:() => go('1'), limit:demoBoundary(G,collides),
    get paused() { return busy || dialog.open; },
    async start() {
      bar.inert = true;
      try {
        G.audio.init();
        G.audio.resume();
        G.audio.setVolumes({master:G.settings.volume,music:G.settings.music,sfx:G.settings.sfx});
        await startCheckpoint(initial, placeWreck);
      } finally { bar.inert = false; busy = false; }
    },
  };
}

export function installTestDeck(initial, placeWreck) {
  if (initial?.demo) return installDemo(initial, placeWreck);
  // Seating loose scrap during generation records edits before the first frame.
  const initialEdits = G.world.edits.size;
  let current = initial, free = initial ? G.unlimitedResources : false;
  let film = initial ? G.filmMode : false;
  let dialog, bar, busy = false, restoreLock = false;
  let flightTools;
  if (initial) G.input.allowKeys = () => !busy && !dialog?.open && !G.paused && !document.hidden;

  // Reuse the live controls and their handlers. A modal keeps outside taps
  // off the stick and pause controls in the flight shadow tree.
  function openFlightTools(toggle) {
    if (!flightTools) {
      flightTools = document.createElement('dialog');
      flightTools.id = 'testFlightTools';
      flightTools.setAttribute('aria-label', '테스트 도구');
      flightTools.innerHTML = '<button data-fold>닫기</button>';
      bar.append(flightTools);
      flightTools.oncancel = e => { e.preventDefault(); closeFlightTools(); };
      flightTools.onclick = e => {
        if (e.target === flightTools || e.target.closest('button')) closeFlightTools();
      };
      matchMedia('(max-width:720px)').addEventListener('change', closeFlightTools);
    }
    flightTools.prepend(...bar.querySelectorAll(':scope > button:not([data-flight-tools])'));
    toggle.setAttribute('aria-expanded', 'true');
    flightTools.showModal();
  }
  function closeFlightTools() {
    if (!flightTools?.open) return;
    flightTools.close();
    bar.prepend(...flightTools.querySelectorAll('button:not([data-fold])'));
    const toggle = bar.querySelector('[data-flight-tools]');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus({preventScroll:true});
  }

  // The stage owns its canvas and animation loop. Suspend both the surface
  // and the checkpoint toolbar while the pilot is away from the settlement.
  G.startStage = async ({ onFinish, ...options }) => {
    G.mode = 'landing';
    G.input.enabled = false;
    G.input.keys.clear();
    G.input.endFrame();
    G.audio.quietField?.();
    if (bar) bar.style.display = 'none';
    const finish = result => {
      if (bar) bar.style.removeProperty('display');
      G.input.enabled = true;
      onFinish(result);
    };
    try {
      await startStage({ ...options, onFinish: finish });
    } catch (error) {
      finish(null);
      console.error(error);
      G.ui.toast('슈팅 스테이지를 열지 못했어요.', 'warn');
    }
  };
  function sync() {
    for (const root of [dialog, bar]) {
      if (!root) continue;
      const camera = root.querySelector('[data-film]');
      camera.setAttribute('aria-pressed', String(film));
      if (root === dialog) {
        camera.querySelector('b').textContent = film ? '켜짐' : '꺼짐';
        const shot = dialog.querySelector('.testShot');
        if (!film && shot.contains(document.activeElement)) camera.focus();
        shot.hidden = !film;
      }
      const button = root.querySelector('[data-resources]');
      button.setAttribute('aria-pressed', String(free));
      button.title = '자원 무제한 ' + (free ? '끄기' : '켜기');
      button.querySelector('b').textContent = root === bar ? (free ? '∞' : '일반') : (free ? '켜짐' : '꺼짐');
    }
    if (bar) {
      G.filmMode = film;
      document.body.classList.toggle('testFilm', film);
      document.getElementById('orbit')?.classList.toggle('testFilm', film);
      bar.querySelector('[data-change] span').textContent = current.stage.label;
      bar.querySelector('[data-change]').title = nameOf(current.ship) + ' · 시작 지점 변경 (₩)';
    }
  }
  function updateURL() {
    // Some file:// hosts forbid changing a query via the History API.
    try { history.replaceState(history.state, '', testURL(current, free, film)); } catch { /* replay in place */ }
  }
  function toggleFilm() {
    film = !film;
    sync();
    if (current) updateURL();
  }
  function toggleResources() {
    free = !free;
    if (G.testMode) {
      G.unlimitedResources = free;
      updateURL();
      refreshCosts();
    }
    sync();
  }
  function close(resume = true) {
    if (!dialog?.open) return;
    dialog.close();
    // Chromium can leave the closed picker's button focused for one frame.
    if (dialog.contains(document.activeElement)) document.activeElement.blur();
    if (resume && restoreLock && G.mode === 'play' && !G.menu) G.input.lock();
    restoreLock = false;
  }
  async function run(target) {
    if (busy) return;
    const url = testURL(target, free, film);
    if (!G.testMode) {
      // Keep the live world and unsaved progress in its own document.
      if (G.mode !== 'title') return window.open(url, '_blank', 'noopener');
      G.testMode = G.noSave = true;
      G.unlimitedResources = free;
      return location.replace(url);
    }
    if (bar && !canRewind(initialEdits)) {
      if (url.href === location.href) return location.reload();
      return location.replace(url);
    }
    busy = true;
    close(false);
    current = target;
    updateURL();
    if (!bar) {
      bar = toolbar();
      bind(bar);
      if (globalThis.matchMedia?.('(any-pointer: coarse)')?.matches) {
        // The normal toolbar is hidden while filming. Reserve only this
        // corner, leaving every other touch to the game or its open menu.
        const stop = document.createElement('button');
        stop.id = 'testFilmExit';
        stop.type = 'button';
        stop.setAttribute('aria-label', '촬영 종료');
        stop.textContent = '×';
        stop.onclick = () => {
          if (film && !busy && !dialog?.open && G.mode !== 'landing') toggleFilm();
        };
        document.body.append(stop);
      }
      // Flight UI lives in a shadow tree. Keep its pause/launch panels usable.
      const orbit = document.getElementById('orbit')?.shadowRoot;
      if (orbit) {
        const style = document.createElement('style');
        style.textContent = `
          :host(.testFilm) #launching { background:#000; color:transparent }
          :host(.testFilm) #flight #hud,
          :host(.testFilm) #flight:has(#prompt[hidden]) :is(#touch,#tools,#lesson) { display:none!important }
        `;
        orbit.append(style);
      }
    }
    sync();
    bar.inert = true;
    try {
      G.audio.init();
      G.audio.resume();
      G.audio.setVolumes({ master: G.settings.volume, music: G.settings.music, sfx: G.settings.sfx });
      await startCheckpoint(target, placeWreck);
    } finally {
      bar.inert = false;
      busy = false;
    }
  }
  function bind(root) {
    root.addEventListener('keydown', deckKeydown);
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (root === bar && event.detail) button.blur();
      const data = button.dataset;
      if ('flightTools' in data) return openFlightTools(button);
      if ('change' in data) open();
      if ('resources' in data) toggleResources();
      if ('film' in data) toggleFilm();
      if ('exit' in data) exit();
      if ('close' in data) close();
      if ('replay' in data) run(current);
      if (data.demo) {
        const dest = demoURL(location.href, data.demo);
        if (!G.testMode && G.mode !== 'title') window.open(dest,'_blank','noopener');
        else location.replace(dest);
        return;
      }
      if (data.terra) {
        film = false;
        sync();
        const ship = Number(dialog.querySelector('input:checked').value);
        run({ stage:terraStage(Number(data.terra)), ship });
        return;
      }
      if (data.stage) {
        const stage = stageById(data.stage);
        const shot = film ? campView(stage, dialog.querySelector('[data-camp-shot]').value) : null;
        run({ stage, shot, ship: Number(dialog.querySelector('input:checked').value) });
      }
    });
  }
  function open() {
    if (busy || dialog?.open) return;
    if (!dialog) {
      dialog = picker();
      bind(dialog);
      dialog.addEventListener('focusin', ({target}) => {
        if (target.matches(':focus-visible') && !target.closest('header'))
          target.scrollIntoView({block:'nearest'});
      });
      dialog.oncancel = e => { e.preventDefault(); close(); };
      dialog.onclick = e => { if (e.target === dialog && !dialog.matches(':hover')) close(); };
    }
    const live = !G.testMode && G.mode !== 'title';
    dialog.querySelector('[data-note]').textContent = live
      ? '새 탭에서 테스트합니다. 이 창의 게임은 그대로 유지됩니다.'
      : '기체와 발전 단계를 고르세요. 테스트 기록은 저장되지 않습니다.';
    dialog.querySelector('[data-exit]').hidden = !G.testMode;
    dialog.querySelector('[data-camp-shot]').value = current?.shot ?? '';
    const selected = current?.ship ?? G.flight?.shipIndex ?? 1;
    dialog.querySelector('input[value="' + selected + '"]').checked = true;
    for (const button of dialog.querySelectorAll('[data-stage]')) {
      button.toggleAttribute('data-current', !current?.stage.terra && button.dataset.stage === current?.stage.id);
    }
    for (const button of dialog.querySelectorAll('[data-terra]')) {
      button.toggleAttribute('data-current', Number(button.dataset.terra) === current?.stage.terra);
    }
    sync();
    restoreLock = G.input.locked;
    dialog.showModal();
    if (G.mode === 'play') G.audio.quietField?.();
    G.input.keys.clear();
    G.input.endFrame();
    G.input.unlock();
    const selectedStage = dialog.querySelector('[data-current]') || dialog.querySelector('[data-stage]');
    dialog.scrollTop = 0;
    selectedStage.focus({ preventScroll: true });
    selectedStage.scrollIntoView({block:'nearest'});
  }
  // Capture before both the keyboard handler and the flight controls. The
  // Korean Mac keyboard labels the physical Backquote key with a won sign.
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const camera = e.code === 'F8' && (current || (dialog?.open && !e.defaultPrevented));
    if (!camera && e.code !== 'Backquote' && e.key !== '₩' && e.key !== '`') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || busy || G.mode === 'loading' || G.mode === 'landing') return;
    closeFlightTools();
    if (camera) toggleFilm();
    else if (e.shiftKey && current) run(current);
    else if (film && current && !dialog?.open) toggleFilm();
    else if (dialog?.open) close();
    else open();
  }, true);
  return { open, exit, renderFilm, replay: () => current && run(current), start: () => run(initial), get paused() { return busy || !!dialog?.open || !!flightTools?.open; } };
}
