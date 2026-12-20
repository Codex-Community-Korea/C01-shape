import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { Scene, Vector3 } from 'three';

test('C01 workshop progression and blaster collisions', {
  skip: !module.registerHooks && 'Node 22.15+ for loading Vite resources'
}, async t => {
  process.env.STARFALL_WIDTH = '288';
  const hooks = module.registerHooks({ load(url, context, next) {
    if (url.endsWith('/orbit/binary.js')) return {format:'module', shortCircuit:true, source:'export const data={},bin=()=>{};'};
    if (url.endsWith('.json')) return next(url, {...context, importAttributes:{type:'json'}});
    return next(url, context);
  }});
  t.after(() => hooks.deregister());
  const { G } = await import('../src/core/state.js');
  const { W } = await import('../src/core/constants.js');
  const { B } = await import('../src/data/blocks.js');
  const { World } = await import('../src/world/world.js');
  const { installSettlement } = await import('../src/game/test-settlement.js');
  const { Entities } = await import('../src/game/entities.js');
  const { Critters } = await import('../src/game/critters.js');
  const noop = () => {};
  Object.assign(G, { player:{p:new Vector3()}, chunks:{flush:noop, place:noop, seatScrap:noop},
    terraform:{set:noop}, particles:{emit:noop}, audio:{play:noop}, fx:{burst:noop, sparks:noop} });
  for (const stage of ['campaign','egress','repair','upgrade','escape']) {
    G.testMode = G.noSave = stage !== 'campaign';
    G.buildings = {list:[], check:()=>({ok:true,y:32}), place:type=>({type,def:{}}), update:noop, power:{}};
    G.entities = {colonists:[], spawnColonist:noop};
    const world = G.world = new World();
    installSettlement(G.testMode ? stage : 'escape');
    const advanced = stage === 'upgrade' || stage === 'escape';
    assert.equal(world.get(102,32,86), stage === 'repair' || advanced ? B.BRICK : B.AIR);
    assert.equal(world.get(102,33,87), advanced ? B.GLASS : B.AIR);
    assert.equal(world.get(102,33,86), advanced ? B.LOG : B.AIR);
    assert.equal(world.get(104,35,89), stage === 'escape' ? B.GLASS : B.AIR);
    assert.equal(world.get(104,31,97), advanced ? B.BRICK : B.AIR);
    for (let z=86; z<=98; z++) for (const x of [104,105]) for (const y of [32,33])
      assert.equal(world.get(x,y,z), B.AIR);
  }
  for (const mode of ['clear','wall','turret','seam','alien','wildlife','jellyFirst']) {
    const scene = new Scene(), e = G.entities = new Entities(scene);
    e.updateAliens = e.updateColonists = e.updatePods = noop;
    e.hurtAlien = a => { a.hit = true; };
    const critters = G.critters = new Critters(scene);
    critters.natural = () => 39;
    const x = mode === 'seam' ? W-2 : 12;
    const first = critters.spawnAt(x+3,12), second = critters.spawnAt(x+6,12);
    const alien = {p:new Vector3((x+(mode==='alien'?1.5:8))%W,39.83,12), hw:.45, h:1};
    e.aliens.push(alien);
    const animal = {p:new Vector3(x+(mode==='wildlife' ? 1.5 : 5),39.83,12), animal:{}, r:.45, h:1};
    let hits=0;
    G.wildlife = {
      targets: () => ['wildlife','turret','jellyFirst'].includes(mode) ? [animal] : [],
      hit(target) { assert.equal(target,animal.animal); hits++; },
    };
    G.world.setRaw(x+1,40,12,mode === 'wall' ? B.BASALT : B.AIR);
    e.spawnBolt(x,40.33,12,new Vector3(1,0,0),{from:mode==='turret'?'turret':'player',color:[1,1,1]});
    for (let i=0; i<5; i++) e.update(.04);
    const popped = ['clear','seam','jellyFirst'].includes(mode);
    assert.equal(hits,mode === 'wildlife' ? 1 : 0,mode);
    assert.equal(critters.list.includes(first), !popped, mode);
    assert.equal(first.m.group.parent === scene, !popped, mode);
    assert.ok(critters.list.includes(second), mode);
    assert.equal(!!alien.hit, mode === 'turret' || mode === 'alien', mode);
    assert.equal(e.bolts.length, 0, mode);
  }
});
