// Keyboard / mouse / touch / pointer-lock input.
import { PHYSICS_STEP } from './constants.js';

const directions = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
const buttons = () => ({ left: false, right: false, leftDown: false, rightDown: false });
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.taps = new Map();
    this.pressed = new Set();   // keys pressed this frame
    this.touchMode = !!window.matchMedia?.('(pointer: coarse)')?.matches;
    this.touch = { keys: new Set(), taps: new Map(), pressed: new Set(), dx: 0, dy: 0, ...buttons() };
    this.physical = buttons();
    this.mouse = { dx: 0, dy: 0, ...buttons(), wheel: 0 };
    this.locked = false;
    this.menuOwnsPointer = false;
    this.free = false;          // pointer lock refused (sandboxed frame): play with a visible cursor
    this.cx = 0.5; this.cy = 0.5;
    this.handlers = [];
    window.addEventListener('keydown', (e) => {
      if (this.enabled === false) return;
      if (this.menuKey) {
        if (this.menuKey(e)) this.dispatch(e);
        return;
      }
      // Browser/OS shortcuts such as Cmd+0 must not toggle the chapter HUD.
      // Leave keyup unfiltered so a held movement key can still be released.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (!this.locked && (e.target.matches?.('input, select, textarea') || e.target.isContentEditable)) return;
      if (!this.locked && e.target.matches?.('button') && ['Space','Enter','NumpadEnter','Tab'].includes(e.code)) {
        if (e.repeat && e.code !== 'Tab') e.preventDefault();
        return;
      }
      if (this.locked && (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      // Ignore repeats from a key held across a menu or window blur.
      if (e.repeat && !this.keys.has(e.code)) return;
      if (this.free && this.locked && e.code === 'Escape') { this.unlock(); return; }
      this.pressKey(this, e);
    });
    window.addEventListener('keyup', e => this.releaseKey(this, e.code, e.timeStamp));
    window.addEventListener('blur', () => this.releaseInput());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseInput(); });
    document.documentElement.addEventListener('mouseleave', () => { this.cx = this.cy = 0.5; });
    document.addEventListener('mousemove', (e) => {
      this.cx = e.clientX / innerWidth; this.cy = e.clientY / innerHeight;
      if (!this.locked || this.enabled === false || e.sourceCapabilities?.firesTouchEvents) return;
      // ignore absurd spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouse.dx += e.movementX; this.mouse.dy += e.movementY;
    });
    // A real mouse press precedes main's mousedown lock request on hybrid devices.
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') this.setTouchMode(false);
    });
    canvas.addEventListener('mousedown', e => {
      if (this.enabled === false || !this.locked || this.menuKey || e.sourceCapabilities?.firesTouchEvents) return;
      this.setButton(this.physical, e.button, true);
    });
    window.addEventListener('mouseup', e => {
      if (!e.sourceCapabilities?.firesTouchEvents) this.setButton(this.physical, e.button, false);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockerror', () => this.lockFailed());
    document.addEventListener('pointerlockchange', () => {
      if (this.free) return;
      // A menu opened after requestPointerLock but before the browser granted it.
      // Reject the stale grant without reporting gameplay control or requesting it again.
      if ((this.menuOwnsPointer || this.touchMode) && document.pointerLockElement === canvas) {
        this.locked = false;
        if (!this.menuRelease) this.unlock({menu:true});
        return;
      }
      const release = this.menuRelease;
      this.menuRelease = null;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.everLocked = true;
      if (!this.locked) this.releaseInput();
      // A menu may already have closed while its exitPointerLock event was pending.
      // Consume that release once. An expired gesture leaves the click prompt available.
      if (!this.locked && release && this.canRelock?.()) {
        if (release.resume && !document.pointerLockElement && this.hasPointerGesture()) this.lock();
        return;
      }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }
  get enabled() { return this._enabled !== false; }
  set enabled(on) {
    this._enabled = on;
    if (on === false) this.releaseInput();
  }
  dispatch(e) {
    if (!e.repeat) for (const h of this.handlers) h(e);
  }
  pressKey(source, e) {
    if (source.keys.has(e.code)) return;
    const held = this.down(e.code);
    source.keys.add(e.code);
    // A second device joins the hold without replaying an already sampled press.
    if (held && !this.hit(e.code)) return;
    source.pressed.add(e.code);
    if (directions.has(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey && this.canTap())
      source.taps.set(e.code, { start: e.timeStamp, seconds: 0 });
    if (!held) this.dispatch(e);
  }
  releaseKey(source, code, time) {
    if (!source.keys.delete(code)) return;
    const tap = source.taps.get(code);
    if (tap && this.canTap()) {
      const seconds = (time - tap.start) / 1000 || 0;
      tap.seconds = Math.max(1, Math.round(seconds / PHYSICS_STEP)) * PHYSICS_STEP;
    }
  }
  setButton(source, button, down) {
    const key = button === 0 ? 'left' : button === 2 ? 'right' : null;
    if (!key || source[key] === down) return;
    const press = down && (!this.mouse[key] || this.mouse[key + 'Down']);
    source[key] = down;
    this.mouse[key] = this.physical[key] || this.touch[key];
    if (press) this.mouse[key + 'Down'] = source[key + 'Down'] = true;
  }
  setTouchMode(on) {
    this.touchMode = !!on;
    if (!this.touchMode) this.clearTouch();
    else {
      if (this.menuRelease) this.menuRelease.resume = false;
      if (this.retryT) { clearTimeout(this.retryT); this.retryT = null; }
    }
  }
  canTouch() {
    return this.touchMode && this.enabled && !this.menuKey && !document.hidden && !!this.canRelock?.();
  }
  touchKey(code, down) {
    if (!down) return this.releaseKey(this.touch, code, performance.now());
    if (!this.canTouch()) return;
    this.pressKey(this.touch, { code, timeStamp: performance.now(), repeat: false, preventDefault() {} });
  }
  touchButton(button, down) {
    if (!down || this.canTouch()) this.setButton(this.touch, button, down);
  }
  touchAim(dx, dy) {
    if (!this.canTouch() || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.touch.dx += dx; this.touch.dy += dy;
    this.mouse.dx += dx; this.mouse.dy += dy;
  }
  // Gesture cancellation must preserve simultaneous hardware inputs, even on the same button.
  clearTouch() {
    const t = this.touch;
    t.keys.clear(); t.pressed.clear(); t.taps.clear();
    for (const key of ['left', 'right', 'leftDown', 'rightDown']) {
      if (t[key]) this.mouse[key] = this.physical[key];
      t[key] = false;
    }
    this.mouse.dx -= t.dx; this.mouse.dy -= t.dy;
    t.dx = t.dy = 0;
  }
  releaseInput() {
    if (this.menuRelease) this.menuRelease.resume = false;
    if (this.retryT) { clearTimeout(this.retryT); this.retryT = null; }
    this.keys.clear(); this.touch.keys.clear(); this.endFrame();
    for (const source of [this.mouse, this.physical, this.touch]) source.left = source.right = false;
    this.cx = this.cy = .5;
  }
  hasPointerGesture() {
    return this.enabled !== false && !!navigator.userActivation?.isActive && !document.hidden && document.hasFocus();
  }
  lock() {
    if (this.touchMode) return;
    if (this.menuRelease) { this.menuRelease.resume = this.hasPointerGesture(); return; }
    this.menuOwnsPointer = false;
    if (this.locked) return;
    if (this.free) { this.setFree(true); return; }
    try { const p = this.canvas.requestPointerLock({ unadjustedMovement: false }); if (p && p.catch) p.catch((err) => this.lockFailed(err)); } catch (err) { this.lockFailed(err); }
  }
  // A refused lock only means "no pointer lock here" if it has never worked. Once it has, a refusal is the browser's
  // rule about gestures (Esc gives no user activation; re-locking right after the user pressed Esc is blocked):
  // stay in normal mode and let the "click to continue" prompt take the next click.
  lockFailed(err) {
    if (this.touchMode || this.enabled===false || (this.canRelock && !this.canRelock())) return;
    if (this.everLocked || document.pointerLockElement === this.canvas) {
      // Chrome refuses a re-lock for about a second after the user pressed Esc ("cannot be acquired immediately after
      // the user has exited the lock"). The click's user activation outlives that, so ask once more when it has passed.
      if (err && /immediately|exited/i.test(err.message || '') && !this.retryT && this.hasPointerGesture()) {
        this.retryT = setTimeout(() => {
          this.retryT = null;
          if (!this.locked && this.hasPointerGesture() && (!this.canRelock || this.canRelock())) this.lock();
        }, 1150);
      }
      return;
    }
    this.goFree();
  }
  goFree() { if (this.locked) return; this.free = true; this.setFree(true); }
  setFree(on) {
    this.locked = on; document.body.classList.toggle('freecursor', on);
    if (!on) this.releaseInput();
    if (this.onLockChange) this.onLockChange(on);
  }
  unlock({menu = false} = {}) {
    this.releaseInput();
    if (menu) this.menuOwnsPointer = true;
    if (this.free) { if (this.locked) this.setFree(false); return; }
    if (this.menuRelease) { this.menuRelease.resume = false; return; }
    if (document.pointerLockElement) {
      if (menu && document.pointerLockElement === this.canvas) this.menuRelease = { resume: false };
      document.exitPointerLock();
    }
  }
  // free-cursor mode: keep turning while the cursor rests near a screen edge
  edgeTurn(dt) {
    if (this.touchMode || !this.free || !this.locked) return;
    const e = (v) => (v < 0.06 ? -(0.06 - v) / 0.06 : v > 0.94 ? (v - 0.94) / 0.06 : 0);
    this.mouse.dx += e(this.cx) * 900 * dt; this.mouse.dy += e(this.cy) * 500 * dt;
  }
  // Only a press AND release between two frames need compensation. A hold
  // already sampled in a previous frame never adds motion on release.
  // Loading a shared checkpoint URL cannot acquire pointer lock. Keep the
  // toolbar clickable while allowing immediate movement, jump and actions.
  get fieldKeys() {
    return this.locked || this.canTouch() || !!(this.allowKeys?.() && this.enabled && this.canRelock?.());
  }
  canTap() { return this.fieldKeys && this.enabled !== false && (!this.canRelock || this.canRelock()); }
  tapFraction(code, dt) {
    const seconds = Math.max(this.taps.get(code)?.seconds || 0, this.touch.taps.get(code)?.seconds || 0);
    return seconds && this.canTap() ? Math.min(1, seconds / dt) : 0;
  }
  down(code) { return this.keys.has(code) || this.touch.keys.has(code); }
  hit(code) { return this.pressed.has(code) || this.touch.pressed.has(code); }
  endFrame() {
    this.taps.clear(); this.pressed.clear();
    this.touch.taps.clear(); this.touch.pressed.clear();
    this.mouse.dx = this.mouse.dy = this.touch.dx = this.touch.dy = 0;
    this.mouse.leftDown = this.mouse.rightDown = this.physical.leftDown = this.physical.rightDown = false;
    this.touch.leftDown = this.touch.rightDown = false;
    this.mouse.wheel = 0;
  }
}
