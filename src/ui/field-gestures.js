const control = '[data-key],[data-mouse]';
const direct = e => e.pointerType === 'touch' || e.pointerType === 'pen';

export function bindFieldGestures({ input, stick, pad, canvas, active }) {
  const knob = stick.querySelector('.knob');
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
      if (dy < -p.radius * .84 && Math.abs(dx) <= edge) p.codes.push('ShiftLeft');
    }
    sync();
  }

  function start(e) {
    if (!direct(e) || e.button !== 0 || pointers.has(e.pointerId)) return;
    const el = e.currentTarget === pad ? e.target.closest(control) : e.currentTarget;
    if (!el || el.disabled || !active()) return;
    e.preventDefault();
    if (el === stick || el === canvas) {
      for (const p of pointers.values()) if (p.el === el) return;
    }
    const p = { el, x: e.clientX, y: e.clientY, codes: [] };
    pointers.set(e.pointerId, p);
    el.setPointerCapture(e.pointerId);
    if (el === canvas) return;
    el.classList.add('held');
    if (el === stick) {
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
    if (p.el === stick) steer(p, e);
    if (p.el === canvas) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      input.touchAim(dx * 2.6, dy * 2.6);
    }
  }

  function reset(el, id) {
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    for (const other of pointers.values()) if (other.el === el) return;
    if (el === stick) knob.style.translate = '';
    if (el !== canvas) el.classList.remove('held');
  }

  function end(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    reset(p.el, e.pointerId);
    sync();
  }

  function release() {
    const previous = [...pointers];
    pointers.clear();
    held = new Set();
    for (const [id, p] of previous) reset(p.el, id);
    input.clearTouch();
  }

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
