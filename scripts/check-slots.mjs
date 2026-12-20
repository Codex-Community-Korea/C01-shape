import test from 'node:test';
import assert from 'node:assert/strict';
import {memory} from './storage-fixture.mjs';
import { atlasKey, hasSlot, readSlots, writeSlot, clearSlots } from '../src/campaign/slots.mjs';

const key = atlasKey(288);
test('round robin keeps the previous generation and rejects a changed payload', t => {
  const data = memory(t);
  const {snapshot} = readSlots(key);
  assert.equal(hasSlot(key), false);
  for (const n of [1,2,3]) assert.equal(writeSlot(snapshot,{n}),true);
  assert.deepEqual(readSlots(key).records.map(r=>r.state.n),[3,2]);
  data.set(key+'.0',data.get(key+'.0').replace('"n":3','"n":4'));
  const restored = readSlots(key);
  assert.equal(restored.records.length,1);
  assert.equal(restored.records[0].state.n,2);
  assert.equal(writeSlot(restored.snapshot,{n:5}),true);
  assert.deepEqual(readSlots(key).records.map(r=>r.state.n),[5,2]);
  assert.equal(clearSlots(restored.snapshot),true);
  assert.equal(hasSlot(key),false);
});

test('a stale tab cannot overwrite or clear a new campaign even with identical content', t => {
  memory(t);
  const first = readSlots(key).snapshot;
  writeSlot(first,{n:1});
  const other = readSlots(key).snapshot;
  clearSlots(other);
  writeSlot(other,{n:1});
  assert.equal(writeSlot(first,{n:2}),false);
  assert.equal(clearSlots(first),false);
  assert.equal(readSlots(key).records[0].state.n,1);
});

test('quota and blocked storage never discard the previous valid slot', t => {
  const data = memory(t);
  const {snapshot} = readSlots(key);
  writeSlot(snapshot,{n:1});
  const before = new Map(data);
  localStorage.setItem = () => { throw new DOMException('Quota','QuotaExceededError'); };
  assert.throws(()=>writeSlot(snapshot,{n:2}),{name:'QuotaExceededError'});
  assert.deepEqual(data,before);
  localStorage.getItem = () => { throw new Error('Blocked'); };
  assert.equal(hasSlot(key),false);
});

// Node lacks Vite's asset imports. Load the real save module and its terrain
// decoder, skipping only the renderer's binary assets in this CPU-only test.
