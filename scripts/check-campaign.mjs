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
  const {Farm}=await import('../src/game/farming.js');
  const {W}=await import('../src/core/constants.js');
  const {toggleBoard}=await import('../src/game/water-board.js');
  Object.assign(G.inv,{load(){},count:()=>0,collected:{}});
  Object.assign(G.buildings,{farm:new Farm(),ship:{fuel:0},power:{},get:()=>null});
  Object.assign(G.player,{v:{x:0,y:0,z:0},body:{hw:.31,h:1.82},spawnAt(x,y,z){this.p={x,y,z};this.boarding=false;}});
  G.quests.next=()=>{};
  G.water={level:25};
  G.events={};
  G.world.solidAt=(_,y)=>y<15;
  const {Terraform}=await import('../src/game/terraform.js');
  G.terraform=new Terraform();
  Save.applyGame(valid);
  assert.equal(G.buildings.farm.save(),undefined);
  const farm={starter:false,plots:[{crop:'corn',x:W-1,y:27,z:W-1,wet:true,progress:.6}]};
  G.buildings.farm.load(farm);
  G.terraform.set(100,100,100,100);
  G.player.p.y=23.62;
  toggleBoard(G.player,G.world,G.water.level);
  assert.equal(G.player.boarding,true);
  assert.equal(Save.save(),true);
  G.buildings.farm.load(undefined);
  G.water.level=-10;
  Save.applyGame(await Save.readAsync());
  assert.deepEqual(G.buildings.farm.save(),farm);
  assert.equal(G.player.boarding,true);
  const onBoard=Save.read();
  G.world.solidAt=(_,y)=>y<26;
  Save.applyGame(onBoard);
  assert.equal(G.player.boarding,false);
  Save.applyGame(valid);
  assert.equal(G.player.boarding,false);
  assert.equal(G.buildings.farm.save(),undefined);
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

test('chapter and test endings stay separate from campaign discoveries', async t => {
  const data = memory(t);
  const {G} = await import('../src/core/state.js');
  const {Fate, endingsSeen} = await import('../src/game/fate.js');
  const prior = {testMode:G.testMode, noSave:G.noSave};
  t.after(() => Object.assign(G, prior));
  const fate = new Fate();
  G.testMode = G.noSave = false;
  fate.markSeen('stay');
  const before = new Map(data);
  for (const [testMode, noSave] of [[false,true],[true,true],[true,false]]) {
    Object.assign(G, {testMode, noSave});
    fate.markSeen('escape');
    fate.markSeen('collapse');
    assert.deepEqual(data, before);
    assert.deepEqual(endingsSeen(), []);
  }
  G.testMode = G.noSave = false;
  assert.deepEqual(endingsSeen(), ['stay']);
  fate.markSeen('escape');
  fate.markSeen('escape');
  assert.deepEqual(endingsSeen(), ['stay','escape']);
});
