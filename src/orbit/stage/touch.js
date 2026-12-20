const rows = {
  play: [['KeyP', '정지'], ['KeyE', '무기'], ['ShiftLeft', '대시'], ['Space', '발사']],
  paused: [['KeyP', '계속하기'], ['Escape', '나가기']],
  lost: [['Enter', '재도전'], ['Escape', '나가기']],
  service: [['Digit1', '수리'], ['Digit2', '강화'], ['Enter', '건너뛰기']],
  complete: [['Enter', '복귀']],
};

export function attachTouch(root, g, bind, press) {
  const bar = document.createElement('div');
  bar.dataset.stageTouch = '';
  bar.style.cssText = 'position:absolute;inset:auto 0 0;box-sizing:border-box;height:50px;padding:4px max(6px,env(safe-area-inset-right)) 4px max(6px,env(safe-area-inset-left));gap:6px;justify-content:center;background:#05101ddd;user-select:none';
  root.append(bar);
  g.touchControls = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;
  const firing = new Set();
  let drag, x, y, swipe, tap, phase, fire, dash, dialogTarget;

  function clear() {
    if (drag && root.hasPointerCapture(drag.id)) root.releasePointerCapture(drag.id);
    for (const id of firing) if (fire.hasPointerCapture(id)) fire.releasePointerCapture(id);
    firing.clear();
    drag = x = y = dialogTarget = null;
    tap = swipe = false;
    fire?.setAttribute('aria-pressed', 'false');
  }
  function update() {
    const next = g.touchControls ? (g.paused ? 'paused' : g.phase) : '';
    if (phase !== next) {
      clear();
      phase = next;
      const row = rows[phase];
      bar.replaceChildren();
      bar.style.display = row ? 'flex' : 'none';
      g.touchHeight = row ? 50 : 0;
      fire = dash = null;
      for (const [code, label] of row || []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.code = code;
        b.textContent = label;
        b.style.cssText = 'flex:1;min-width:0;max-width:150px;margin:0;padding:0;white-space:nowrap;font:700 14px system-ui;border-radius:8px;border:1px solid #61fff199;color:#f5fdff;background:#102d40;cursor:pointer';
        if (code === 'Space') {
          fire = b;
          b.setAttribute('aria-pressed', 'false');
          b.style.cssText += ';color:#261705;background:#ffce78;border-color:#ffce78';
        }
        if (code === 'ShiftLeft') dash = b;
        if (code.startsWith('Digit') && g.score < 300) b.disabled = true;
        bar.append(b);
      }
    }
    if (dash) {
      const blocked = g.dashCd > 0 || g.damage.engine >= .75;
      if (dash.disabled !== blocked) dash.disabled = blocked;
    }
  }
  const style = document.createElement('style');
  style.textContent = '#shooting-stage button:disabled{opacity:.48;cursor:default!important}#shooting-stage button:is(:active,[aria-pressed=true]){filter:brightness(1.3)}';
  root.append(style);
  bind(root, 'pointerdown', e => {
    if (e.button !== 0) return;
    const direct = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!direct && !bar.contains(e.target)) return;
    e.stopImmediatePropagation();
    if (!g.touchControls) { g.touchControls = true; update(); }
    if (phase !== 'play') {
      dialogTarget = e.target;
      return;
    }
    e.preventDefault();
    if (bar.contains(e.target)) {
      const code = e.target.dataset.code;
      if (!code || e.target.disabled) return;
      if (code === 'Space') {
        firing.add(e.pointerId);
        tap = true;
        fire.setAttribute('aria-pressed', 'true');
        fire.setPointerCapture(e.pointerId);
      }
      press(code);
    } else if (!drag) {
      x = y = null;
      swipe = false;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      root.setPointerCapture(e.pointerId);
    }
  });
  bind(bar, 'click', e => {
    const code = e.target.dataset.code;
    // Releasing the pause button must not also activate the new dialog.
    if (!code || e.target.disabled || (e.detail && e.target !== dialogTarget)) return;
    dialogTarget = null;
    if (code === 'Space') tap = true;
    press(code);
  });
  bind(window, 'pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    const length = Math.hypot(dx, dy);
    const dead = Math.max(6, length * .38);
    x = Math.abs(dx) > dead ? (dx > 0 ? 'KeyD' : 'KeyA') : null;
    y = Math.abs(dy) > dead ? (dy > 0 ? 'KeyS' : 'KeyW') : null;
    swipe = true;
    // Keep the origin close so a long swipe can reverse immediately.
    if (length > 34) {
      drag.x = e.clientX - dx * 34 / length;
      drag.y = e.clientY - dy * 34 / length;
    }
  });
  function release(e) {
    if (drag?.id === e.pointerId) {
      drag = null;
      if (!swipe || e.type !== 'pointerup') x = y = null;
    }
    if (firing.delete(e.pointerId) && !firing.size) {
      fire.setAttribute('aria-pressed', 'false');
      if (e.type !== 'pointerup') tap = false;
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bind(window, type, release);
  return {
    update, clear,
    has: code => code === x || code === y || (code === 'Space' && (tap || firing.size > 0)),
    // Even a quick tap or swipe between two frames should register once.
    afterTick() {
      if (!drag) x = y = null;
      tap = swipe = false;
    },
  };
}
