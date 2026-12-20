import { G } from '../core/state.js';

const controls = 'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]';
const wasd = { KeyW:'ArrowUp', KeyS:'ArrowDown', KeyA:'ArrowLeft', KeyD:'ArrowRight' };
const shortcuts = new Set(['KeyE', 'KeyB', 'KeyM', 'KeyJ', 'KeyH', 'KeyT', 'KeyN', 'KeyF', 'F1']);

function choices(panel) {
  return [...panel.querySelectorAll(controls)].filter(el =>
    el.tabIndex >= 0 && !el.matches(':disabled') &&
    !el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
}

function advance(items, active, step) {
  const i = items.indexOf(active);
  return i < 0 ? (step < 0 ? items.at(-1) : items[0]) : items[(i + step + items.length) % items.length];
}

// Read geometry only on a navigation key, so responsive grids need no stored
// column count. Prefer a neighbour in the same row or column.
function neighbour(items, active, axis, step) {
  if (!items.includes(active)) return;
  const from = active.getBoundingClientRect();
  const horizontal = axis === 'ArrowLeft' || axis === 'ArrowRight';
  let best, score = Infinity;
  for (const item of items) {
    if (item === active) continue;
    const box = item.getBoundingClientRect();
    const dx = (box.left + box.right - from.left - from.right) / 2;
    const dy = (box.top + box.bottom - from.top - from.bottom) / 2;
    const ahead = step * (horizontal ? dx : dy);
    const offset = Math.abs(horizontal ? dy : dx);
    const span = horizontal ? from.height + box.height : from.width + box.width;
    if (ahead < 1 || (offset > span / 2 && offset > ahead)) continue;
    const distance = ahead + offset * 2;
    if (distance < score) { best = item; score = distance; }
  }
  return best;
}

// The checkpoint picker is a native dialog above both ground and flight
// controls. Only handle WASD here, leaving Tab, Esc and radio arrows native.
export function navigatePicker(dialog, e) {
  const code = wasd[e.code];
  if (!code || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (e.repeat) return;
  const active = document.activeElement;
  const ships = active.type === 'radio' && (code === 'ArrowLeft' || code === 'ArrowRight');
  const items = choices(dialog).filter(el => ships ? el.type === 'radio' : el.type !== 'radio' || el.checked);
  const step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1;
  const next = neighbour(items, active, code, step) || advance(items, active, step);
  next?.focus();
  if (ships) next?.click();
}

// Keep native arrows, text entry, and open select popups untouched. Physical
// A/D also adjust the game's non-text settings using their normal handlers.
function adjust(el, step) {
  if (el.matches('input[type=range]')) {
    const before = el.value;
    if (step > 0) el.stepUp(); else el.stepDown();
    if (el.value !== before) el.dispatchEvent(new Event('input', {bubbles:true}));
  } else if (el.matches('select')) {
    const index = el.selectedIndex + step;
    if (!el.options[index]) return;
    el.selectedIndex = index;
    el.dispatchEvent(new Event('change', {bubbles:true}));
  } else if (el.matches('input[type=checkbox]') && el.checked !== (step > 0)) el.click();
}

// Panel refreshes replace their controls. Restore the same action when it survives.
function actionKey(el) {
  if (el.id) return el.id;
  for (const key of ['item', 'pick', 'batch', 'build', 'module', 'route', 'lumi', 'dose']) {
    if (key in el.dataset) return key + ':' + el.dataset[key];
  }
  if (el.matches('.tab')) return 'tab:' + el.textContent;
  if (el.matches('.pinButton')) return 'pin';
}

export class MenuNavigation {
  constructor(ui) {
    this.ui = ui;
  }

  title(e) {
    const title = this.ui.titleEl;
    if (!title || title.inert || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const code = wasd[e.code] || e.code;
    if (!code.startsWith('Arrow')) return;
    const horizontal = code === 'ArrowLeft' || code === 'ArrowRight';
    const selector = horizontal ? '.utilities button, .creditsLink, .editionLink' : '.menu button';
    const items = choices(title).filter(el => el.matches(selector));
    e.preventDefault();
    advance(items, document.activeElement, code === 'ArrowLeft' || code === 'ArrowUp' ? -1 : 1)?.focus();
  }

  get pausePage() {
    const name = this.ui.overlayName;
    return G.mode === 'play' && G.paused && (name === 'help' || name === 'journey' || name === 'settings');
  }

  remember(name) {
    const active = document.activeElement;
    if (G.mode === 'title' && this.ui.titleEl?.contains(active)) this.opener = active;
    if (name === 'pause' && this.pausePage) return 'pause-' + this.ui.overlayName;
    if (name === this.ui.overlayName && this.ui.overlay?.contains(active)) return actionKey(active);
  }

  open(panel, restore, focus) {
    this.panel = panel;
    this.lastDirection = null;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    const heading = panel.querySelector('.ph h2');
    if (heading) {
      if (!heading.id) heading.id = 'menu-heading';
      panel.setAttribute('aria-labelledby', heading.id);
    }

    // A held movement key or pending single-frame action must not carry
    // through a menu, including a fast open/close between simulation frames.
    G.input.keys.clear();
    G.input.endFrame();
    G.input.menuKey = e => this.route(e);

    // Do not focus a different bag item first, which cancels a pending slot choice.
    if (focus && panel.contains(focus)) {
      focus.focus({preventScroll:true});
      if (document.activeElement === focus) return;
    }
    const items = choices(panel);
    const body = panel.querySelector('.pb');
    const first = items.find(el => body?.contains(el));
    if (!first && body) body.tabIndex = 0; // keyboard scrolling in help and credits
    const selected = items.find(el => el.matches('[data-pick][aria-pressed="true"], .tab.on, .surveyWindow [data-route].gold, .surveyWindow .surveyTrips [aria-pressed="true"]'));
    const prior = restore && items.find(el => actionKey(el) === restore);
    let initial = prior || selected || first || body || items[0];
    // The first destination can be below the chart on small screens. Keep
    // the chart visible and let Tab scroll to the first action from there.
    if (!prior && initial && body?.contains(initial) && panel.matches('.mapWindow,.surveyWindow,.routeMap,.raceWindow,.journeyWindow,.launchWindow,.labWindow,.repair-window')) {
      const box = body.getBoundingClientRect(), target = initial.getBoundingClientRect();
      const footer = panel.querySelector('.refit footer');
      const bottom = footer && !footer.contains(initial) ? Math.min(box.bottom, footer.getBoundingClientRect().top) : box.bottom;
      if (target.top < box.top - 1 || target.bottom > bottom + 1) {
        body.tabIndex = 0;
        initial = body;
      }
    }
    initial?.focus({preventScroll:!prior || this.ui.overlayName !== 'pause'});
  }

  close() {
    this.panel = null;
    G.input.menuKey = null;
    if (G.mode === 'title' && this.opener?.isConnected) this.opener.focus({preventScroll:true});
    this.opener = null;
  }

  back(escape = false) {
    if (this.panel?.returnFromHelp) return this.panel.returnFromHelp();
    if (this.pausePage) this.ui.openPause();
    else this.ui.closeAll(G.mode === 'play', escape);
  }

  // Return true only for a shortcut which should reach the UI handlers.
  // Native controls keep their default keyboard behaviour in either case.
  route(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
    const active = document.activeElement;
    const direction = wasd[e.code];
    const code = direction || e.code;
    if (active?.matches('select') && globalThis.CSS?.supports('selector(select:open)') && active.matches(':open')) return false;
    if (code === 'Escape') {
      e.preventDefault();
      return !e.repeat;
    }
    // A held movement key from the field must not select a different action
    // as a panel opens. Repeats that began inside this panel still work.
    if (direction) {
      if (e.repeat && this.lastDirection !== direction) return false;
      this.lastDirection = direction;
    }
    // The closed hotbar picker has numbered options. Keep the bag's close
    // and help keys available here, and keep F1 out of browser help in settings.
    const bagKey = (code === 'KeyE' || code === 'KeyH' || code === 'F1') && active?.matches('.bagHand select');
    if (code === 'F1' || bagKey) e.preventDefault();
    if (code !== 'Tab' && !bagKey && (active?.isContentEditable || active?.matches('input, select, textarea'))) {
      if (!direction || !active.matches('input[type=range], input[type=checkbox], select')) return false;
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        e.preventDefault();
        adjust(active, code === 'ArrowLeft' ? -1 : 1);
        return false;
      }
    }
    if (this.ui.overlayName === 'journey' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      e.preventDefault();
      this.panel.querySelector(code === 'ArrowLeft' ? '.jnav.l' : '.jnav.r').click();
      return false;
    }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      // Let the browser fire the one native click (Space fires on keyup).
      if (e.repeat || !this.panel.contains(active)) e.preventDefault();
      return false;
    }
    if (code === 'Tab' || code.startsWith('Arrow') || code === 'Home' || code === 'End') {
      if (code !== 'Tab' && active?.matches('.pb')) {
        if (direction) {
          e.preventDefault();
          if (e.code === 'KeyW' || e.code === 'KeyS') active.scrollBy(0, e.code === 'KeyW' ? -64 : 64);
        }
        return false;
      }
      const items = choices(this.panel);
      const body = this.panel.querySelector('.pb');
      const list = code === 'Tab' || !body?.contains(active) ? items : items.filter(el => body.contains(el));
      e.preventDefault();
      if (!list.length) return false;
      const backward = code === 'Tab' ? e.shiftKey : code === 'ArrowLeft' || code === 'ArrowUp';
      const step = backward ? -1 : 1;
      const target = code === 'Home' ? list[0] : code === 'End' ? list.at(-1) :
        code !== 'Tab' && !['pause','settings'].includes(this.ui.overlayName) && neighbour(list, active, code, step);
      (target || advance(list, active, step)).focus();
      return false;
    }
    if (this.pausePage && this.ui.overlayName !== 'settings') {
      // J normally opens the workshop in rally mode. While viewing photos
      // from pause it closes the gallery without dispatching a field action.
      const close = this.ui.overlayName === 'journey' ? code === 'KeyJ' : code === 'KeyH' || code === 'F1';
      if (!e.repeat && (close || code === 'KeyE')) this.back();
      return false;
    }
    return G.mode === 'play' && !['pause', 'settings'].includes(this.ui.overlayName) && shortcuts.has(code);
  }
}
