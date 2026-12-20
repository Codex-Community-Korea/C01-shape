const control = '[data-key],[data-mouse]';
const direct = e => e.pointerType === 'touch' || e.pointerType === 'pen';

export function bindFieldGestures({ input, stick, pad, bar, canvas, active }) {
  const knob = stick.querySelector('.knob');
  const aux = pad.querySelector('.fieldAux');
  const pointers = new Map();
  let held = new Set();
  stick.style.touchAction = canvas.style.touchAction = 'none';

  // Two fingers can own the same action. Emit only its first press and last release.
  function sync() {
    const next = new Set();
    for (const p of pointers.values()) for (const code of p.codes) next.add(code);
    const before = held;
    held = next;
    for (const code of new Set([...before, ...next])) {
      if (held !== next) break; // A key handler opened a menu and called release().
      const down = next.has(code);
      if (before.has(code) === down) continue;
      if (typeof code === 'number') input.touchButton(code, down);
      else input.touchKey(code, down);
    }
  }

  function steer(p, e) {
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    const distance = Math.hypot(dx, dy);
    const scale = p.travel / Math.max(distance, p.radius);
    knob.style.translate = `${dx * scale}px ${dy * scale}px`;
    p.codes.length = 0;
    if (distance > p.radius * .18) {
      const edge = distance * .383; // Eight directions.
      if (Math.abs(dx) > edge) p.codes.push(dx < 0 ? 'KeyA' : 'KeyD');
      if (Math.abs(dy) > edge) p.codes.push(dy < 0 ? 'KeyW' : 'KeyS');
      // In placement mode only the explicit repeat button should keep building.
      if (dy < -p.radius * .84 && Math.abs(dx) <= edge && aux?.dataset.key !== 'ShiftLeft') p.codes.push('ShiftLeft');
    }
    sync();
  }

  function start(e) {
    // A mouse on the canvas requests pointer lock. On a visible control
    // it acts like a finger, including on hybrid laptops and tablets.
    if (e.currentTarget === canvas && !direct(e)) return;
    if (e.button !== 0 || pointers.has(e.pointerId)) return;
    // Browsers may skip click for a second finger while the first holds the stick or dives.
    const secondary = e.pointerType === 'touch' && !e.isPrimary;
    const tap = secondary && (e.currentTarget === bar ? e.target.closest('.slot') :
      e.currentTarget === pad && e.target.closest('.fieldMore,.fieldPause'));
    const el = e.currentTarget === pad ? tap || e.target.closest(control) :
      e.currentTarget === bar ? tap : e.currentTarget;
    if (!el || el.disabled || !active()) return;
    e.preventDefault();
    if (el === stick) {
      for (const p of pointers.values()) if (p.el === el) return;
    }
    const p = { el, x: e.clientX, y: e.clientY, codes: [] };
    pointers.set(e.pointerId, p);
    el.setPointerCapture(e.pointerId);
    if (el === canvas) return;
    el.classList.add('held');
    if (tap) p.tap = true;
    else if (el === stick) {
      const rect = stick.getBoundingClientRect();
      p.x = rect.left + rect.width / 2;
      p.y = rect.top + rect.height / 2;
      p.radius = Math.max(1, Math.min(rect.width, rect.height) / 2);
      p.travel = Math.max(0, p.radius - knob.offsetWidth / 2);
      steer(p, e);
    } else {
      p.codes.push(el.dataset.key || Number(el.dataset.mouse));
      sync();
    }
  }

  function move(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (!active()) return release();
    e.preventDefault();
    if (p.tap && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) p.tap = false;
    if (p.el === stick) steer(p, e);
    if (p.el === canvas) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      // Track overlapping swipes but aim with the oldest finger only. The next
      // finger can take over at its current position without a camera jump.
      for (const first of pointers.values()) {
        if (first.el !== canvas) continue;
        if (first === p) input.touchAim(dx * 2.6, dy * 2.6);
        break;
      }
    }
  }

  function reset(el, id) {
    if (typeof id === 'number' && el.hasPointerCapture(id)) el.releasePointerCapture(id);
    for (const other of pointers.values()) if (other.el === el) return;
    if (el === stick) knob.style.translate = '';
    if (el !== canvas) el.classList.remove('held');
  }

  function finish(id) {
    const p = pointers.get(id);
    if (!p) return;
    pointers.delete(id);
    reset(p.el, id);
    sync();
  }
  function end(e) {
    const p = pointers.get(e.pointerId);
    finish(e.pointerId);
    if (p?.tap && e.type === 'pointerup' && p.el.contains(document.elementFromPoint(e.clientX, e.clientY))) {
      p.el.click();
    }
  }

  function release() {
    const previous = [...pointers];
    pointers.clear();
    held = new Set();
    for (const [id, p] of previous) reset(p.el, id);
    input.clearTouch();
  }

  // Mix keyboard activation with pointer holds in the same set. Releasing
  // one source must not stop another finger still holding the same action.
  const activators = new Set(['Space', 'Enter', 'NumpadEnter']);
  function press(id, el) {
    if (el.disabled || pointers.has(id) || !active()) return;
    pointers.set(id, {el, codes:[el.dataset.key || Number(el.dataset.mouse)]});
    el.classList.add('held');
    sync();
  }
  pad.addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return;
    if (!activators.has(e.code)) {
      // Resume field shortcuts after navigating the pad with Tab.
      if (e.code !== 'Tab' && !e.code.startsWith('Shift')) e.target.blur();
      return;
    }
    const el = e.target.closest(control);
    if (!el) return; // Pause and More use the browser's button activation.
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) press(e.code, el);
  });
  window.addEventListener('keyup', e => {
    if (activators.has(e.code)) finish(e.code);
  });
  pad.addEventListener('focusout', e => {
    for (const id of activators) if (pointers.get(id)?.el === e.target) finish(id);
  });
  pad.addEventListener('click', e => {
    const el = e.target.closest(control);
    if (!el || e.detail !== 0) return;
    // Assistive activation may arrive as a click without pointer or key events.
    press('click', el);
    finish('click');
  });

  // Native taps and horizontal scrolling still own primary belt gestures.
  bar.addEventListener('pointerdown', start);
  for (const el of [stick, pad, canvas]) {
    el.addEventListener('pointerdown', start);
    el.addEventListener('click', e => {
      if (!direct(e) && !e.sourceCapabilities?.firesTouchEvents) return;
      if (el === pad && !e.target.closest(control)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }
  window.addEventListener('pointermove', move, { passive: false });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, end);
  for (const type of ['blur', 'resize', 'orientationchange']) window.addEventListener(type, release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  return release;
}
