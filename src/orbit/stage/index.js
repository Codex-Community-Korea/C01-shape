import { G } from '../../core/state.js';
import { createRun } from './run.js';
import { loadRoster } from './roster.js';
import { createView } from './view.js';
import { createHUD } from './hud.js';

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
  let run, view, hud, frame, disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    listeners.abort();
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
    const roster = await loadRoster();
    if (disposed) return;
    run = createRun(options, roster, sound);
    const { g } = run;
    view = await createView(root, g, G);
    if (disposed) { view.dispose(); return; }
    g.scene = view.scene;
    g.burst = view.burst;
    g.resetFX = view.resetFX;
    hud = createHUD(root, g, view);
    function draw(dt = 0) {
      if (disposed) return;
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
    function input(e) {
      if (!controls.has(e.code)) return;
      // Releasing W while holding a shortcut modifier still ends thrust.
      if (e.type === 'keyup') keys.delete(e.code);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === 'keyup' || e.repeat || disposed) return;
      if (e.code === 'Escape' || (e.code === 'Enter' && g.phase === 'complete')) return finish();
      keys.add(e.code);
      G.audio?.init();
      G.audio?.resume();
      run.press(e.code);
    }
    handleKey = input;
    bind(window, 'keyup', input);
    bind(root, 'pointerdown', e => {
      if (!e.button) {
        keys.add('Mouse0');
        G.audio?.init();
        G.audio?.resume();
      }
    });
    bind(window, 'pointerup', () => keys.delete('Mouse0'));
    bind(window, 'pointercancel', () => keys.delete('Mouse0'));
    bind(window, 'blur', () => {
      keys.clear();
      if (!manual && g.phase === 'play') g.paused = true;
    });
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
    let lastIdleDraw = -Infinity;
    bind(window, 'resize', () => { lastIdleDraw = -Infinity; });
    function loop(now) {
      if (disposed) return;
      const dt = Math.min(.12, Math.max(0, (now - last) / 1000));
      last = now;
      if (!document.hidden) {
        accumulator += dt;
        while (accumulator >= step) {
          run.tick(step, keys);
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
