import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';
import { readSlots, writeSlot } from '../src/campaign/slots.mjs';

import {memory} from './storage-fixture.mjs';

test('campaign rejects invalid gameplay and terrain, then autosaves over the bad slot',
  {skip: !module.registerHooks && 'Node 22.15+ for native import hooks'}, async t => {
  const hook = module.registerHooks({load(url,context,next) {
    if (url.endsWith('/orbit/binary.js')) return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{};'};
    if (url.endsWith('.json')) return {format:'module',shortCircuit:true,source:'export default '+readFileSync(new URL(url),'utf8')};
    return next(url,context);
  }});
  t.after(()=>hook.deregister());
  const data = memory(t);
  const {G} = await import('../src/core/state.js');
  const {Save} = await import('../src/game/save.js');
  const serial = fields => ({serialize:()=>fields});
  Object.assign(G, {
    mode:'play',world:{edits:new Map()},player:{p:{x:3,y:25,z:2},yaw:1,hp:100,o2:98},
    inv:serial({items:{}}),quests:serial({ci:0,si:1}),buildings:serial({list:[]}),
    terraform:serial({m:[],s:{pressure:0,temp:0,water:0,bio:0}}),
    entities:{colonists:[],crates:[],drops:[]},
  });
  assert.equal(Save.read(),null);
  assert.equal(Save.save(),true);
  const valid = Save.read();
  assert.equal(valid.player.o2,98);
  for (const broken of [{inv:null},{edits:null}]) {
    const {snapshot} = readSlots(Save.key);
    writeSlot(snapshot,{...valid,...broken});
    G.world = {edits:new Map()};
    assert.deepEqual(await Save.readAsync(),valid);
    assert.equal(Save.save(),true);
    assert.deepEqual(readSlots(Save.key).records.map(r=>r.state),[valid,valid]);
  }
  const before = new Map(data);
  G.testMode = true;
  assert.equal(Save.read(),null);
  assert.equal(Save.save(),false);
  Save.clear();
  Save.saveSettings();
  assert.deepEqual(data,before);
  G.testMode = false;
  G.noSave = true;
  assert.equal(Save.save(),false);
  Save.clear();
  assert.deepEqual(data,before);
});
