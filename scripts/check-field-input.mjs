import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/core/input.js';

function field(t) {
  const previous = { window:globalThis.window, document:globalThis.document };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.window = Object.assign(new EventTarget(), {matchMedia:() => ({matches:true})});
  globalThis.document = Object.assign(new EventTarget(), {documentElement:new EventTarget(), hidden:false});
  const input = new Input(new EventTarget());
  input.canRelock = () => true;
  return input;
}

test('touch releases never drop a held physical key or replay a sampled action', t => {
  const input = field(t);
  let dispatched = 0;
  input.handlers.push(() => dispatched++);
  input.touchKey('Space', true);
  assert.ok(input.hit('Space') && input.down('Space'));
  input.endFrame();
  window.dispatchEvent(Object.assign(new Event('keydown'), {code:'Space'}));
  assert.ok(!input.hit('Space'));
  input.clearTouch();
  assert.ok(input.down('Space'));
  assert.equal(dispatched, 1);
  window.dispatchEvent(Object.assign(new Event('keyup'), {code:'Space'}));
  assert.ok(!input.down('Space'));
});

test('touch moves and mines without pointer lock, then stops on pause or visibility loss', t => {
  const input = field(t);
  input.lock();
  assert.ok(!input.locked && input.fieldKeys);
  const hold = () => {
    input.touchKey('KeyW', true);
    input.touchButton(0, true);
    input.touchAim(14, -3);
  };
  const stopped = () => {
    assert.ok(!input.down('KeyW') && !input.hit('KeyW'));
    assert.ok(!input.mouse.left && !input.mouse.leftDown);
    assert.deepEqual([input.mouse.dx,input.mouse.dy],[0,0]);
  };
  hold();
  assert.ok(input.down('KeyW') && input.mouse.left && input.mouse.leftDown);
  assert.deepEqual([input.mouse.dx,input.mouse.dy],[14,-3]);
  input.menuKey = () => false;
  input.unlock({menu:true});
  hold();
  stopped();
  input.menuKey = null;
  hold();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  stopped();
  assert.ok(!input.fieldKeys);
});
