import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { B } from '../src/data/blocks.js';
import { G } from '../src/core/state.js';
import { ChapterVista, carveSkyline } from '../src/game/chapter-vista.js';

test('협곡은 뚫린 아치가 되며 광석과 시설을 침범하지 않는다',()=>{
  for(let i=1;i<=6;i++) {
    const x=i===6?120:109, z=i===6?43:53;
    const cells=new Map();
    const world={
      groundY:()=>31,
      setRaw:(a,b,c,id)=>cells.set([a,b,c].join(),id),
      get:(a,b,c)=>cells.get([a,b,c].join())??B.AIR,
    };
    world.setRaw(x-11,37,z,B.IRON_ORE);
    carveSkyline(world,i,[{x0:x+11,z0:z,w:1,d:1}]);
    assert.equal(world.get(x-11,37,z),B.IRON_ORE);
    assert.equal(world.get(x+11,37,z),B.AIR);
    assert.equal(world.get(x,40,z),B.AIR);
    assert.equal(world.get(x,51,z),i>=4?B.GRASS:B.REGOLITH);
  }
});

test('체험 전경은 8초 뒤와 이동 시 종료되고 다른 카메라를 해제하지 않는다',()=>{
  const keys=new Set(), hit=k=>keys.has(k);
  Object.assign(G,{mode:'play',noSave:true,menu:null,paused:false,player:{dead:false},
    input:{fieldKeys:true,mouse:{},hit,down:hit},camera:{position:new Vector3()}});
  const v=new ChapterVista(6);
  function start(){
    keys.add('Digit0');keys.add('ShiftLeft');v.update(.01);keys.clear();
    assert.ok(v.sync() && G.photoCam);
  }
  start(); v.update(8); assert.equal(G.photoCam,null);
  start(); keys.add('KeyW');v.update(.02);keys.clear();assert.ok(!v.sync());
  start(); const outro=G.photoCam={};assert.ok(!v.sync());assert.equal(G.photoCam,outro);
  G.photoCam=null;keys.add('Digit0');v.update(.02);assert.ok(v.sync());
  G.menu='pause';assert.ok(!v.sync());
  G.menu=null;G.noSave=false;v.update(.01);assert.ok(!v.sync());
});
