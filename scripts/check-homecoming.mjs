import test from 'node:test';
import assert from 'node:assert/strict';
import {Group, Mesh, BoxGeometry} from 'three';
import {ARRIVAL_TIME} from '../src/orbit/earth-arrival-time.js';
import {homecoming} from '../src/orbit/homecoming.js';

test('campaign arrival releases the prologue and refreshes only the frozen shot at 2 Hz', t=>{
  const noop=()=>{};
  const ctx={fillRect:noop,fillText:noop,beginPath:noop,arc:noop,ellipse:noop,stroke:noop,
    createRadialGradient:()=>({addColorStop:noop})};
  const element=()=>({style:{},querySelector:element,remove:noop,getContext:()=>ctx});
  let reduced=false,decodes=0;
  class AtlasImage {
    decode(){decodes++;return Promise.resolve();}
  }
  ctx.drawImage=noop;
  const globals={Image:AtlasImage,innerWidth:1280,innerHeight:720,matchMedia:()=>({matches:reduced}),
    document:{createElement:element}};
  for(const key of Object.keys(globals)){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key]);
  }
  Object.assign(globalThis,globals);
  const rig=new Group(), hull=new Mesh(new BoxGeometry(2,1,4));
  rig.add(hull);
  hull.geometry.addEventListener('dispose',()=>assert.fail('borrowed hull released'));
  hull.material.addEventListener('dispose',()=>assert.fail('borrowed paint released'));
  const result=element();
  const root={append:noop,querySelector:selector=>selector==='.ending'?result:null};
  const start=()=>homecoming({rig,ix:0},null,root,{});
  let draws=0,scene,aspect;
  const renderer={domElement:{width:1280,height:720},setRenderTarget:noop,
    render(s,c){draws++;scene=s;aspect=c.aspect;}};
  const cover=start();
  cover.draw(renderer,1/32);
  let released=0;
  scene.getObjectByName('Earth').geometry.addEventListener('dispose',()=>released++);
  for(let i=1;i<8*32-1;i++)cover.draw(renderer,1/32);
  assert.equal(decodes,0);
  cover.draw(renderer,1/32);
  assert.equal(decodes,2);
  assert.equal(released,0);
  for(let i=8*32;i<10*32;i++)cover.draw(renderer,1/32);
  assert.equal(released,1);
  for(let i=0;i<ARRIVAL_TIME*32;i++)cover.draw(renderer,1/32);
  assert.equal(draws,(10+ARRIVAL_TIME)*32);
  assert.equal(result.style.animation,'none');
  draws=0;
  for(let i=0;i<600;i++)cover.draw(renderer,1/60);
  assert.equal(draws,20);
  renderer.domElement.width=960;
  cover.draw(renderer,1/60);
  globalThis.innerWidth=720;
  cover.draw(renderer,1/60);
  assert.equal(aspect,1);
  cover.draw(renderer,0);
  assert.equal(draws,23);
  cover.dispose();
  assert.equal(released,1);
  for(const motion of [false,true]){
    reduced=motion;
    draws=0;
    result.style.animation='';
    const before=decodes;
    const still=start();
    if(!reduced){
      still.skip();
      assert.equal(result.style.animation,'none');
    }
    still.draw(renderer,1/60);
    assert.ok(scene.getObjectByName('Earth • coastal port 01'));
    still.draw(renderer,1/60);
    assert.equal(draws,1);
    assert.equal(decodes,before);
    still.dispose();
  }
});
