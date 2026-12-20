// Keyboard / mouse / pointer-lock input.
import { PHYSICS_STEP } from './constants.js';

const directions = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.taps = new Map();
    this.pressed = new Set();   // keys pressed this frame
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftDown: false, rightDown: false, wheel: 0 };
    this.locked = false;
    this.menuOwnsPointer = false;
    this.free = false;          // pointer lock refused (sandboxed frame): play with a visible cursor
    this.cx = 0.5; this.cy = 0.5;
    this.handlers = [];
    const dispatch = e => { if (!e.repeat) for (const h of this.handlers) h(e); };
    window.addEventListener('keydown', (e) => {
      if (this.enabled === false) return;
      if (this.menuKey) {
        if (this.menuKey(e)) dispatch(e);
        return;
      }
      if (!this.locked && (e.target.matches?.('input, select, textarea') || e.target.isContentEditable)) return;
      if (!this.locked && e.target.matches?.('button') && ['Space','Enter','NumpadEnter','Tab'].includes(e.code)) {
        if (e.repeat && e.code !== 'Tab') e.preventDefault();
        return;
      }
      if (this.locked && (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      // Ignore repeats from a key held across a menu or window blur.
      if (e.repeat && !this.keys.has(e.code)) return;
      if (this.free && this.locked && e.code === 'Escape') { this.unlock(); return; }
      if (!this.keys.has(e.code)) {
        this.pressed.add(e.code);
        if (directions.has(e.code) && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && this.canTap())
          this.taps.set(e.code, { start: e.timeStamp, seconds: 0 });
      }
      this.keys.add(e.code);
      dispatch(e);
    });
    window.addEventListener('keyup', (e) => {
      if (!this.keys.delete(e.code)) return;
      const tap = this.taps.get(e.code);
      if (tap && this.canTap()) {
        const seconds = (e.timeStamp - tap.start) / 1000 || 0;
        tap.seconds = Math.max(1, Math.round(seconds / PHYSICS_STEP)) * PHYSICS_STEP;
      }
    });
    const releaseInput = () => {
      if (this.menuRelease) this.menuRelease.resume = false;
      if (this.retryT) { clearTimeout(this.retryT); this.retryT = null; }
      this.keys.clear(); this.endFrame();
      this.mouse.left = this.mouse.right = false;
      this.cx = this.cy = .5;
    };
    window.addEventListener('blur', releaseInput);
    document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInput(); });
    document.documentElement.addEventListener('mouseleave', () => { this.cx = this.cy = 0.5; });
    document.addEventListener('mousemove', (e) => {
      this.cx = e.clientX / innerWidth; this.cy = e.clientY / innerHeight;
      if (!this.locked) return;
      // ignore absurd spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouse.dx += e.movementX; this.mouse.dy += e.movementY;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (this.enabled === false || !this.locked) return;
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftDown = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightDown = true; }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockerror', () => this.lockFailed());
    document.addEventListener('pointerlockchange', () => {
      if (this.free) return;
      // A menu opened after requestPointerLock but before the browser granted it.
      // Reject the stale grant without reporting gameplay control or requesting it again.
      if (this.menuOwnsPointer && document.pointerLockElement === canvas) {
        this.locked = false;
        if (!this.menuRelease) this.unlock({menu:true});
        return;
      }
      const release = this.menuRelease;
      this.menuRelease = null;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.everLocked = true;
      if (!this.locked) { this.endFrame(); this.mouse.left = this.mouse.right = false; }
      // A menu may already have closed while its exitPointerLock event was pending.
      // Consume that release once. An expired gesture leaves the click prompt available.
      if (!this.locked && release && this.canRelock?.()) {
        if (release.resume && !document.pointerLockElement && this.hasPointerGesture()) this.lock();
        return;
      }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }
  hasPointerGesture() {
    return this.enabled !== false && !!navigator.userActivation?.isActive && !document.hidden && document.hasFocus();
  }
  lock() {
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
    if (this.enabled===false || (this.canRelock && !this.canRelock())) return;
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
    if (!on) { this.endFrame(); this.mouse.left = this.mouse.right = false; }
    if (this.onLockChange) this.onLockChange(on);
  }
  unlock({menu = false} = {}) {
    this.endFrame(); this.mouse.left = this.mouse.right = false;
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
    if (!this.free || !this.locked) return;
    const e = (v) => (v < 0.06 ? -(0.06 - v) / 0.06 : v > 0.94 ? (v - 0.94) / 0.06 : 0);
    this.mouse.dx += e(this.cx) * 900 * dt; this.mouse.dy += e(this.cy) * 500 * dt;
  }
  // Only a press AND release between two frames need compensation. A hold
  // already sampled in a previous frame never adds motion on release.
  // Loading a shared checkpoint URL cannot acquire pointer lock. Keep the
  // toolbar clickable while allowing immediate movement, jump and actions.
  get fieldKeys() {
    return this.locked || (this.allowKeys?.() && this.enabled !== false && this.canRelock?.());
  }
  canTap() { return this.fieldKeys && this.enabled !== false && (!this.canRelock || this.canRelock()); }
  tapFraction(code, dt) {
    const seconds = this.taps.get(code)?.seconds;
    return seconds && this.canTap() ? Math.min(1, seconds / dt) : 0;
  }
  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  endFrame() { this.taps.clear(); this.pressed.clear(); this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.leftDown = false; this.mouse.rightDown = false; this.mouse.wheel = 0; }
}
