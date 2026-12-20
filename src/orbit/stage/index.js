import { G } from '../../core/state.js';
import { createRun } from './run.js';
import { createStageEnemy } from './roster.js';
import { createView } from './view.js';
import { createHUD } from './hud.js';
import { attachTouch } from './touch.js';

const controls = new Set([
  'KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight',
  'KeyQ','KeyE','KeyK','Space','Digit1','Digit2','Digit3','ShiftLeft','ShiftRight',
  'KeyP','Enter','Escape',
]);
const step = 1 / 60;

export async function startStage(options) {
  const manual = options.test && new URLSearchParams(location.search).get('manual') === '1';
  const sound = (name, volume) => {
    if (!manual) G.audio?.play(name, { volume });
  };
  const root = document.createElement('div');
  root.id = 'shooting-stage';
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#050b15;cursor:crosshair;touch-action:none';
  document.body.append(root);
  const listeners = new AbortController();
  const keys = new Set();
  let run, view, hud, frame, touch, mouseId, disposed = false;
  function clearInput() {
    keys.clear();
    mouseId = null;
    if (run) run.g.pointer = null;
    touch?.clear();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    listeners.abort();
    clearInput();
    if (options.test) delete window.__stage;
    run?.dispose();
    hud?.dispose();
    view?.dispose();
    root.remove();
  }
  // Allow a slow model load to be cancelled without bringing the stage
  // back on top of the resumed settlement when the request resolves.
  const cancelLoading = e => {
    if (e.code !== 'Escape' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dispose();
    options.onFinish(null);
  };
  let handleKey = cancelLoading;
  window.addEventListener('keydown', e => handleKey(e), { capture: true, signal: listeners.signal });
  try {
    run = createRun(options, createStageEnemy, sound);
    const { g } = run;
    view = await createView(root, g, G);
    if (disposed) { view.dispose(); return; }
    g.scene = view.scene;
    g.aimCamera = view.camera;
    g.burst = view.burst;
    g.resetFX = view.resetFX;
    hud = createHUD(root, g, view);
    let lastIdleDraw = -Infinity, phase = g.phase;
    function syncControls() {
      const next = g.paused ? 'paused' : g.phase;
      if (next !== phase) {
        clearInput();
        phase = next;
        lastIdleDraw = -Infinity;
      }
      touch?.update();
    }
    function draw(dt = 0) {
      if (disposed) return;
      syncControls();
      view.render(dt);
      hud.render();
    }
    function finish() {
      // Once the pilot clears the last obstacle, Esc only skips the landing.
      const cleared = g.stage === 2 && ['victory', 'ending', 'complete'].includes(g.phase);
      const result = cleared ? {
        win: true, time: g.elapsed, kills: g.kills, score: g.score, shipIndex: g.shipIndex,
      } : null;
      dispose();
      options.onFinish(result);
    }
    function bind(target, type, fn) {
      target.addEventListener(type, fn, { capture: true, signal: listeners.signal });
    }
    function press(code) {
      if (code === 'Escape' || (code === 'Enter' && g.phase === 'complete')) return finish();
      G.audio?.init();
      G.audio?.resume();
      run.press(code);
      syncControls();
    }
    function input(e) {
      if (!controls.has(e.code)) return;
      // Releasing W while holding a shortcut modifier still ends thrust.
      if (e.type === 'keyup') keys.delete(e.code);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('[data-stage-touch] button') && ['Enter', 'Space'].includes(e.code)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === 'keyup' || e.repeat || disposed) return;
      if (!g.paused && g.phase === 'play') keys.add(e.code);
      press(e.code);
    }
    handleKey = input;
    bind(window, 'keyup', input);
    if (!manual) touch = attachTouch(root, g, bind, press);
    const held = { has: code => keys.has(code) || touch?.has(code) };
    function point(e) {
      if (e.pointerType !== 'mouse' || g.paused || g.phase !== 'play') return;
      const rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      g.pointer = { x: 2*(e.clientX-rect.left)/rect.width-1, y: 1-2*(e.clientY-rect.top)/rect.height };
    }
    bind(root, 'pointermove', point);
    bind(root, 'pointerleave', e => {
      if (e.target === root && e.pointerType === 'mouse') { g.pointer = null; releaseMouse(e); }
    });
    bind(root, 'pointerdown', e => {
      if (e.pointerType !== 'mouse') return;
      point(e);
      if (!e.button && !g.paused && g.phase === 'play') {
        mouseId = e.pointerId;
        keys.add('Mouse0');
        G.audio?.init();
        G.audio?.resume();
      }
    });
    function releaseMouse(e) {
      if (mouseId === e.pointerId) {
        keys.delete('Mouse0');
        mouseId = null;
      }
    }
    bind(window, 'pointerup', releaseMouse);
    bind(window, 'pointercancel', releaseMouse);
    function suspend() {
      clearInput();
      if (!manual && g.phase === 'play') g.paused = true;
      syncControls();
    }
    bind(window, 'blur', e => { if (e.target === window) suspend(); });
    bind(document, 'visibilitychange', () => { if (document.hidden) suspend(); });
    if (options.test) {
      window.__stage = {
        g, draw, seek: run.seek,
        advance(seconds, codes = ['Space']) {
          const held = new Set(codes);
          for (let i = 0; i < Math.round(seconds / step); i++) run.tick(step, held);
        },
      };
    }
    draw();
    let last = performance.now(), accumulator = 0;
    bind(window, 'resize', () => { lastIdleDraw = -Infinity; });
    function loop(now) {
      if (disposed) return;
      const dt = Math.min(.12, Math.max(0, (now - last) / 1000));
      last = now;
      if (!document.hidden) {
        accumulator += dt;
        while (accumulator >= step) {
          run.tick(step, held);
          touch?.afterTick();
          accumulator -= step;
        }
        // Keep the simulation clock intact. Refresh still frames occasionally
        // for late textures, and immediately on pause, resize or resume.
        const idle = g.paused || g.phase === 'complete';
        if (!idle || now - lastIdleDraw >= 500) {
          draw(g.paused ? 0 : dt);
          lastIdleDraw = idle ? now : -Infinity;
        }
      }
      frame = requestAnimationFrame(loop);
    }
    if (!manual) frame = requestAnimationFrame(loop);
  } catch (error) {
    if (disposed) return;
    dispose();
    throw error;
  }
}
