import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { Scene, Vector3 } from 'three';
import { G } from '../src/core/state.js';
import { W } from '../src/core/constants.js';
import { B } from '../src/data/blocks.js';
import { Inventory } from '../src/game/inventory.js';
import { observed } from '../src/game/wildlife-notes.js';

// Only replace mesh sampling and drawing. Use the real inventory, physics,
// ground placement, threat state machine, input dispatch and replay API.
const options = {skip:!module.registerHooks && 'Node 22.15+ for native import hooks'};
let Wildlife, separatePilot, Entities;
if (module.registerHooks) {
  const hooks = module.registerHooks({load(url,context,next) {
    if (url.endsWith('/orbit/binary.js'))
      return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{}'};
    if (url.endsWith('.json')) return next(url,{...context,importAttributes:{type:'json'}});
    if (url.endsWith('/game/ground-contact.js'))
      return {format:'module',shortCircuit:true,source:'export function groundContact(){return null}'};
    if (url.endsWith('/render/fauna/view.js'))
      return {format:'module',shortCircuit:true,source:'export function wildlifeView(){return {show(){},hide(){}}}'};
    return next(url,context);
  }});
  try {
    ({Entities} = await import('../src/game/entities.js'));
    ({Wildlife} = await import('../src/game/wildlife.js'));
    ({separatePilot} = await import('../src/game/wildlife-walk.js'));
  } finally { hooks.deregister(); }
}

function field(key) {
  const p = {x:40,y:20,z:44};
  Object.assign(G,{
    mode:'play', t:1, flags:new Set(), menu:null, photoCam:null, expedition:null,
    testMode:false, unlimitedResources:false, inv:new Inventory(), buildings:{ghost:null},
    ui:{toast(){},damageNumber(){}}, audio:{play(){}}, fx:{sparks(){}},
    input:{fieldKeys:true,down:()=>false,hit:()=>false},
    player:{p, v:{x:0,y:0,z:0}, speed:0, body:{h:1.8,hw:.3,grounded:true},
      damage(){assert.fail('unexpected attack');}},
    world:{groundY:()=>19, get:(x,y,z)=>y<=19 ? B.REGOLITH : B.AIR,
      isSolidId:id=>id!==B.AIR, raycast:()=>null}, water:{level:-1}
  });
  const wildlife = new Wildlife();
  const animal = wildlife.animals.find(a => a.site.key === key);
  Object.assign(animal.site,{id:'field',x:40,z:40});
  wildlife.animals = [animal];
  wildlife.sites = [animal.site];
  function step(dt=.05, ...keys) {
    G.t += dt;
    G.input.hit = key => keys.includes(key);
    wildlife.update(dt);
  }
  return {wildlife,animal,p,step};
}

test('observation, giving ice, greeting and adoption share controls without extra cost', options, () => {
  const {wildlife,animal,p,step} = field('red');
  G.inv.add('ice',2,{silent:true});
  step(.81,'KeyG');
  assert.ok(observed('red'));
  assert.equal(G.inv.count('ice'),2);
  step();
  assert.match(wildlife.hint,/얼음.*P/);
  G.buildings.ghost = {};
  step(.05,'KeyG');
  assert.equal(G.inv.count('ice'),2);
  G.buildings.ghost = null;
  step(.05,'KeyG');
  assert.equal(G.inv.count('ice'),1);
  assert.equal(animal.calmUntil,G.t+35);
  step(.05,'KeyG');
  assert.match(wildlife.hint,/안심/);
  assert.equal(G.inv.count('ice'),1);
  p.z = 48;
  step();
  p.z = 44;
  step(.81,'KeyG');
  assert.match(wildlife.hint,/인사/);
  assert.equal(G.inv.count('ice'),1);
  assert.ok(animal.calmUntil > G.t+30);
  step(.05,'KeyP');
  assert.equal(wildlife.pet,animal);
  assert.equal(wildlife.targets().length,0);
  wildlife.hit(animal,100,p);
  assert.equal(wildlife.pet,animal);
  step(.05,'ShiftLeft','KeyP');
  assert.equal(wildlife.pet,null);
  assert.ok(observed('red'));
});

test('feeding has a 35 s window, replay restores it and a hit cancels it', options, () => {
  const {wildlife,animal,p,step} = field('horn');
  step(.81,'KeyG');
  step(.05,'KeyG');
  assert.equal(animal.calmUntil,0);
  G.testMode = G.unlimitedResources = true;
  step(.05,'KeyG');
  const expiry = G.t+35;
  assert.equal(animal.calmUntil,expiry);
  assert.equal(G.inv.count('ice'),0);
  p.z = 124;
  step();
  assert.equal(animal.active,false);
  const snap = structuredClone(wildlife.captureReplay()), time = G.t;
  p.z = 42;
  G.t += 34;
  step();
  assert.equal(wildlife.warning,null);
  G.t += 1;
  step();
  assert.match(wildlife.warning,/돌진/);
  step(.05,'KeyG');
  assert.equal(animal.calmUntil,expiry);
  G.t = time;
  wildlife.restoreReplay(snap);
  step();
  assert.equal(wildlife.warning,null);
  assert.equal(animal.calmUntil,expiry);
  assert.equal(wildlife.targets().length,1);
  wildlife.hit(animal,1,p);
  step(.05,'KeyG');
  assert.equal(animal.calmUntil,0);
  for (let i=0; i<13; ++i) step();
  assert.ok(animal.anchor.z < 40);
  const rewind = structuredClone(wildlife.captureReplay());
  step();
  const expected = {...animal.anchor};
  wildlife.restoreReplay(rewind);
  step();
  assert.deepEqual(animal.anchor,expected);
});

test('foot contact slides across a seam and yields at a wall or ledge', options, () => {
  const {animal,p} = field('red');
  const foot = {x:40,y:20,z:40};
  const separate = () => separatePilot(animal.site,foot,[foot]);
  p.x = 40.3 + W;
  p.z = 40;
  Object.assign(G.player.v,{x:-4,z:2});
  separate();
  assert.ok(Math.abs(p.x-W-40.98) < 1e-8);
  assert.deepEqual(G.player.v,{x:0,y:0,z:2});
  p.y = 22;
  p.x = 40.3;
  separate();
  assert.equal(p.x,40.3);
  p.y = 20;
  for (const edge of ['wall','drop']) {
    p.x = 40.3;
    G.world.get = (x,y,z) => x>=41 ? (edge==='wall' ? B.BRICK : B.AIR) :
      y<=19 ? B.REGOLITH : B.AIR;
    if (edge === 'drop') { animal.site.key = 'horn'; foot.x = 40.14; p.x = 40.5; }
    const next = separate();
    assert.ok(p.x <= (edge==='wall' ? 40.7 : 41.3));
    assert.ok(next.x < foot.x);
    assert.ok(p.x-next.x > (edge==='wall' ? .97 : 1.22));
  }
});

test('only shy species flee a close pedestrian, no contact through cover or in a rover', options, () => {
  for (const key of ['whisker','frost','red','tide']) {
    const {animal,p,step} = field(key);
    p.z = 41.35;
    step();
    assert.equal(animal.anchor.z < 40,key==='whisker' || key==='frost');
    p.z = 40.2;
    G.world.raycast = () => ({});
    step();
    assert.equal(p.z,40.2);
    G.world.raycast = () => null;
    G.expedition = {riding:true};
    step();
    assert.equal(p.z,40.2);
  }
});

function range(key='red') {
  const setup = field(key);
  const {wildlife,step} = setup;
  G.wildlife = wildlife;
  G.critters = null;
  G.particles = {emit(){}};
  const e = new Entities(new Scene());
  e.updateAliens = e.updatePods = e.updateColonists = () => {};
  step(.81,'KeyG');
  function fire(from='player',y=20.5,z=40,x=36) {
    e.spawnBolt(x,y,z,new Vector3(1,0,0),{from,dmg:5,color:[1,1,1]});
    return e.bolts.at(-1);
  }
  return {...setup,e,fire};
}

test('one reaction per player bolt, no damage, no stop, replay restores the escape', options, () => {
  for (const key of ['red','whisker','frost','tide']) {
    const {wildlife,animal,e,step,fire} = range(key);
    const bolt = fire(), time = G.t;
    e.update(.055);
    assert.equal(animal.fleeUntil,time+1.4);
    assert.equal(animal.hurtUntil,0);
    assert.ok(observed(key));
    assert.deepEqual(wildlife.targets(),[]);
    assert.equal(e.bolts[0],bolt);
    G.t += .01;
    e.update(.01);
    assert.equal(animal.fleeUntil,time+1.4);
    assert.ok(Math.abs(bolt.p.x-40.55)<1e-8);
    const rewind = structuredClone(wildlife.captureReplay());
    G.inv.add('ice',1,{silent:true});
    step(.05,'KeyG','KeyP');
    assert.equal(wildlife.pet,null);
    assert.equal(G.inv.count('ice'),1);
    assert.ok(animal.anchor.z < 40);
    const expected = {...animal.anchor};
    G.t = time+.01;
    wildlife.restoreReplay(rewind);
    step();
    assert.deepEqual(animal.anchor,expected);
    G.t = time+1.4;
    step();
    assert.deepEqual(animal.anchor,expected);
    fire();
    e.update(.1);
    assert.equal(animal.fleeUntil,G.t+1.4);
  }
});

test('an intervening wild animal reacts once and the same bolt still hits the enemy', options, () => {
  const {animal,e,wildlife,fire} = range();
  const second = new Wildlife().animals.find(a=>a.site.key==='frost');
  Object.assign(second,{anchor:{x:42,y:20,z:40},range:5,active:true});
  wildlife.animals.unshift(second);
  const alien = {p:new Vector3(45,20,40),hw:.4,h:1};
  let hits = 0;
  e.hurtAlien = (a,dmg) => { assert.equal(a,alien); assert.equal(dmg,5); hits++; };
  e.aliens.push(alien);
  fire();
  e.update(.15);
  assert.ok(animal.fleeUntil > G.t);
  assert.equal(second.fleeUntil,0);
  assert.equal(hits,1);
  assert.equal(e.bolts.length,0);
});

test('no reaction for turret, pet, miss, occlusion, or a bolt stopped by a closer target', options, () => {
  for (const mode of ['turret','pet','miss','wall','coverEdge','alien','horn','titan','jelly','jellyBehind']) {
    const {animal,e,wildlife,fire,step} = range();
    if (mode==='pet') { step(.05,'KeyP'); assert.equal(wildlife.pet,animal); }
    if (mode==='wall') {
      delete G.world.raycast;
      G.world.get = (x,y,z) => x===38 ? B.BRICK : B.AIR;
    }
    if (mode==='coverEdge') {
      // The body's front edge protrudes through a wall. Its centre is hidden.
      delete G.world.raycast;
      G.world.get = (x,y,z) => x===40 ? B.BRICK : B.AIR;
    }
    let hits = 0;
    if (mode==='alien') {
      e.aliens.push({p:new Vector3(38,20,40),hw:.4,h:1});
      e.hurtAlien = () => hits++;
    }
    if (mode==='horn' || mode==='titan') {
      const enemy = new Wildlife().animals.find(a=>a.site.key===mode);
      enemy.anchor = {x:38,y:20,z:40};
      wildlife.animals.push(enemy);
      wildlife.track(enemy);
      G.ui.damageNumber = () => hits++;
    }
    if (mode.startsWith('jelly')) {
      const scale = {x:1,y:1};
      const gel = {p:new Vector3(mode==='jelly'?38:42,20,40),m:{group:{scale,visible:true},body:{scale}}};
      G.critters = {list:[gel], pop:c=>{assert.equal(c,gel); hits++;}};
    }
    fire(mode==='turret'?'turret':'player',mode==='miss'?23:20.5);
    e.update(.1);
    assert.equal(animal.fleeUntil>0,mode==='jellyBehind',mode);
    assert.equal(hits,['alien','horn','titan','jelly','jellyBehind'].includes(mode)?1:0,mode);
    assert.equal(e.bolts.length,['turret','pet','miss'].includes(mode)?1:0,mode);
  }
});
