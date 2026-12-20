import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { demoBoundary, demoId, demoURL } from '../src/campaign/field-demo.mjs';

const stages = [['1','egress'],['repair','repair'],['launch','escape']];
const link = id => new URL('file:///STARFALL.html?demo='+id+'&resources=1&film=1&test=upgrade&terra=5&stage=2&planet=1536&ship=5');

function temporary(t, name, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
  t.after(() => {
    if (old) Object.defineProperty(globalThis,name,old);
    else delete globalThis[name];
  });
}

test('C01 demo destinations force a read-only 288 m world without probing either store', async t => {
  let accesses = 0;
  const storage = {getItem(){accesses++;},removeItem(){accesses++;},setItem(){accesses++;}};
  temporary(t,'window',{});
  temporary(t,'localStorage',storage);
  temporary(t,'sessionStorage',storage);
  temporary(t,'location',null);
  for (const [id] of stages) {
    globalThis.location = link(id);
    assert.equal(demoId(location.searchParams),id);
    assert.equal(demoURL(location.href,id).search,'?demo='+id);
    const {planet} = await import('../src/core/world-size.js?demo='+id);
    assert.equal(planet.width,288);
    assert.equal(planet.readOnly,true);
  }
  assert.equal(accesses,0);
  assert.equal(demoId(new URLSearchParams('lab=1&demo=1')),null);
  assert.equal(demoId(new URLSearchParams('demo=constructor')),null);
  assert.throws(()=>demoURL(link('1'),'upgrade'));
});

test('legacy flight links keep campaign slots and pending starts untouched', async t => {
  let accesses = 0;
  const storage = {getItem(){accesses++;},removeItem(){accesses++;},setItem(){accesses++;}};
  temporary(t,'window',{});
  temporary(t,'localStorage',storage);
  temporary(t,'sessionStorage',storage);
  temporary(t,'location',null);
  for (const query of ['stage=1','stage=2&ship=4','test=low']) {
    globalThis.location = new URL('file:///STARFALL.html?'+query);
    const {planet,DEFAULT_WIDTH} = await import('../src/core/world-size.js?'+query);
    assert.equal(planet.width,DEFAULT_WIDTH);
    assert.equal(planet.pending,undefined);
  }
  assert.equal(accesses,0);
});

test('walkers can slide along the edge and the rover leaves room for dismount', () => {
  const actor = () => ({ p:new Vector3(96,2,96),v:new Vector3(3,1,4),
    body:{},model:{group:{position:new Vector3()}} });
  let alerts = 0;
  const game = { mode:'play',t:0,player:actor(),buildings:{get:()=>({cx:96,cz:96})},
    ui:{toast(){alerts++;}},camera:{position:new Vector3()} };
  let blocked = false;
  const limit = demoBoundary(game,()=>blocked);
  const {p,v} = game.player;
  limit();
  p.x += 25;
  limit();
  assert.equal(p.x,120);
  assert.deepEqual(v.toArray(),[0,1,4]);
  limit();
  blocked = true;
  p.z += 140;
  limit();
  assert.deepEqual(p.toArray(),[120,2,96]);
  blocked = false;
  const rover = game.expedition = Object.assign(actor(),{riding:true,speed:5,sync(){p.copy(this.p);}});
  rover.p.set(60,2,60);
  limit();
  assert.ok(Math.hypot(p.x-96,p.z-96)+3.5<=24.0000001);
  assert.equal(rover.speed,0);
  assert.equal(alerts,1);
});

test('the actual test-deck reader isolates demo destinations, filming, lab and terra links',
  {skip: !module.registerHooks && 'Node 22.15+ for native import hooks'}, async t => {
  const hook = module.registerHooks({load(url,context,next) {
    if (url.endsWith('/orbit/binary.js')) return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{};'};
    if (url.endsWith('.json')) return {format:'module',shortCircuit:true,source:'export default '+readFileSync(new URL(url),'utf8')};
    if (url.endsWith('.css')) return {format:'module',shortCircuit:true,source:''};
    return next(url,context);
  }});
  t.after(()=>hook.deregister());
  const {readTestStart} = await import('../src/ui/test-deck.js');
  const {G} = await import('../src/core/state.js');
  temporary(t,'location',null);
  temporary(t,'document',{body:{classList:{add(){}}}});
  for (const [id,stage] of stages) {
    globalThis.location = link(id);
    Object.assign(G,{testMode:false,noSave:false,unlimitedResources:true,filmMode:true});
    const target = readTestStart();
    assert.equal(target.stage.id,stage);
    assert.equal(target.ship,0);
    assert.equal(target.sourceId,stage);
    assert.equal(target.stage.terra,undefined);
    assert.ok(G.testMode && G.noSave && !G.unlimitedResources && !G.filmMode);
  }
  const read = query => {
    globalThis.location = new URL('file:///STARFALL.html?'+query);
    return readTestStart();
  };
  assert.equal(read(''),null);
  assert.equal(read('lab=1'),null);
  assert.equal(read('test=escape&ship=5&film=1&shot=garden').shot,'garden');
  for (const query of ['stage=1','stage=2','test=low']) {
    Object.assign(G,{testMode:false,noSave:false});
    const target = read(query);
    assert.equal(target.sourceId,'low');
    assert.equal(target.stage.id,'repair');
    assert.equal(target.stage.patched,true);
    assert.equal(target.ship,0);
    assert.ok(G.testMode && G.noSave);
    assert.equal(read(query+'&ship=5').ship,5);
  }
  assert.equal(read('stage=3'),null);
  assert.equal(read('stage=1&test=upgrade&ship=4').sourceId,'low');
  for (let n=1;n<=5;n++) assert.equal(read('test=upgrade&terra='+n).stage.terra,n);
  for (const extra of ['&film=1','&lab=1','&demo=invalid']) {
    assert.equal(read('test=upgrade&terra=1'+extra).stage.terra,undefined);
  }
  assert.equal(read('test=upgrade').stage.terra,undefined);
});
