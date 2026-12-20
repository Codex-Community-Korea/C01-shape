import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { Scene, Fog } from 'three';

test('low stream preserves the horizon opening, contacts and edits across seams and tier changes', {
  skip: !module.registerHooks && 'Node 22.15+ for loading Vite resources',
}, async t => {
  process.env.STARFALL_WIDTH = '384';
  const hooks = module.registerHooks({load(url, context, next) {
    if (url.endsWith('/orbit/binary.js')) return { format:'module', shortCircuit:true, source:'export const data={}, bin=()=>{};' };
    return next(url, context);
  }});
  t.after(() => hooks.deregister());
  const { G } = await import('../src/core/state.js');
  const { W, CS, wdelta } = await import('../src/core/constants.js');
  const { B } = await import('../src/data/blocks.js');
  const { ChunkRenderer } = await import('../src/world/chunks.js');
  const { World } = await import('../src/world/world.js');
  const scene = new Scene();
  scene.fog = new Fog(0xffffff,40,95);
  const world = new World();
  world.blocks.fill(B.REGOLITH,0,3*W*W);
  world.top.fill(2);
  const lamp = world.idx(0,3,0);
  world.blocks[lamp] = B.LAMP;
  world.top[0] = 3;
  world.recordEdits = true;
  const r = new ChunkRenderer(scene,world,{uv:{},map:null,emissiveMap:null},{});
  G.mode = 'play';
  G.settings.quality = 'low';
  const settle = (x,z) => {
    let count = 0;
    do {
      r.place(x,z);
      assert.ok(++count < 300);
    } while (r.stream.todo.length);
    for (const c of r.chunks) {
      const dx = Math.max(0,Math.abs(wdelta((c.cx+.5)*CS,x))-CS/2);
      const dz = Math.max(0,Math.abs(wdelta((c.cz+.5)*CS,z))-CS/2);
      if (Math.hypot(dx,dz) <= 54) assert.ok(c.group?.visible);
    }
    return [...r.stream.live].filter(c => c.group.visible).length;
  };
  const visible = settle(0,0);
  assert.equal(r.stream.live.size,113);
  const compact = r.chunks[0].meshes.terrain.geometry.attributes;
  const bytes = attrs => Object.values(attrs).reduce((n,a) => n + a.array.byteLength,0);
  assert.equal(bytes(compact), compact.position.count*24);
  assert.ok(world.propContacts.has(lamp));
  G.settings.quality = 'high';
  assert.ok(settle(0,0)>visible);
  assert.equal(r.stream.live.size,197);
  r.rebuild(0);
  const full = r.chunks[0].meshes.terrain.geometry.attributes;
  assert.deepEqual(compact.position.array,full.position.array);
  assert.deepEqual(compact.aMat.array,full.aMat.array);
  for (const [key,scale] of [['normal',32767],['aLit',255]]) {
    assert.ok(compact[key].normalized);
    assert.ok(compact[key].array.every((v,i)=>Math.abs(v/scale-full[key].array[i])<=.501/scale));
  }
  G.settings.quality = 'low';
  assert.equal(settle(0,0),visible);
  assert.ok(r.stream.live.size <= 149);
  settle(W-.01,W-.01);
  assert.ok(world.propContacts.has(lamp));
  settle(W/2,W/2);
  assert.ok(!world.propContacts.has(lamp));
  world.set(0,3,0,B.AIR);
  r.flush(W/2,W/2);
  settle(-.01,-.01);
  assert.equal(world.edits.get(lamp), B.AIR);
  assert.equal(world.get(0,3,0), B.AIR);
  assert.ok(!world.propContacts.has(lamp));
});
