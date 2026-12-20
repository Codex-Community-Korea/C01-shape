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

test('field shortcuts ignore browser chords and composition but accept Shift and all releases', t => {
  const input = field(t);
  const keys = [];
  input.handlers.push(e => keys.push(e.code));
  const send = (type, code, opts = {}) => {
    const e = Object.assign(new Event(type, {cancelable:true}), opts, {code});
    window.dispatchEvent(e);
    return e;
  };
  for (const [code, mods] of [
    ['Digit0',{metaKey:true}], ['Digit0',{ctrlKey:true}], ['Comma',{metaKey:true}],
    ['Period',{metaKey:true}], ['Enter',{altKey:true}], ['KeyB',{isComposing:true}],
  ]) {
    assert.equal(send('keydown',code,mods).defaultPrevented,false);
    assert.ok(!input.down(code) && !input.hit(code));
    send('keyup',code);
  }
  send('keydown','ShiftLeft',{shiftKey:true});
  send('keydown','Digit0',{shiftKey:true});
  assert.ok(input.hit('Digit0') && input.down('ShiftLeft'));
  send('keyup','Digit0');
  send('keyup','ShiftLeft');
  send('keydown','KeyW');
  send('keyup','KeyW',{metaKey:true});
  assert.equal(input.down('KeyW'),false);
  assert.deepEqual(keys,['ShiftLeft','Digit0','KeyW']);
});
