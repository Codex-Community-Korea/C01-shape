import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Object3D } from 'three';
import { makeEarthEntry } from '../src/orbit/earth-entry.js';
import { ARRIVAL_TIME, approachTime } from '../src/orbit/earth-arrival-time.js';

test('arrival loads terrain only for orbit and releases it after the crossfade', async t => {
  const saved = { Image:globalThis.Image, document:globalThis.document };
  t.after(() => {
    for (const [name,value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  });
  const sheets = [];
  let decodes = 0, draws = 0;
  globalThis.Image = class { async decode() { decodes++; } };
  globalThis.document = { createElement() {
    const canvas = { getContext:() => ({fillRect(){}, drawImage(){ draws++; }}) };
    sheets.push(canvas);
    return canvas;
  }};
  const scene = new Scene(), ship = new Object3D(), camera = new Object3D();
  const entry = makeEarthEntry(scene);
  const frame = s => entry.update(approachTime(s),ship,camera,s);
  frame(ARRIVAL_TIME);
  assert.equal(sheets.length,0);
  assert.equal(decodes,0);

  entry.prepareAtlas();
  assert.equal(decodes,2);
  await Promise.resolve();
  frame(0);
  frame(12.38);
  assert.equal(draws,2);
  assert.deepEqual(sheets.map(c => c.width*c.height),[2048**2,2048**2]);
  frame(12.39);
  frame(ARRIVAL_TIME);
  assert.deepEqual(sheets.map(c => c.width*c.height),[1,1]);
  assert.equal(decodes,2);

  // Restart without a prologue, then skip while both decodes are pending.
  frame(0);
  assert.equal(decodes,4);
  frame(ARRIVAL_TIME);
  await Promise.resolve();
  assert.equal(draws,2);
  entry.dispose();
});
