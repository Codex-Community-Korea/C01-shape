import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { makeEarthCrew } from '../src/orbit/earth-crew.js';
import { orbitSize } from '../src/orbit/render-budget.mjs';
import { kitePreview, previewRatio } from '../src/ui/kite-preview.js';

test('귀환 승무원은 화면 밖이나 정지 중에 행렬을 다시 쓰지 않고 되감기를 지원한다', () => {
  const root=new T.Group(), update=makeEarthCrew(root);
  const crew=root.children.find(o=>o.isGroup);
  const camera=new T.PerspectiveCamera(60,1,.1,100);
  const versions=()=>crew.children.map(m=>m.instanceMatrix.version);
  const matrices=()=>crew.children.map(m=>m.instanceMatrix.array);
  camera.rotation.y=Math.PI;
  camera.updateMatrixWorld();
  const initial=versions();
  update(20,camera);
  assert.equal(crew.visible,false);
  assert.deepEqual(versions(),initial);
  assert.ok(root.children.some(o=>o.isPointLight && o.visible && o.intensity>0));

  camera.rotation.y=0;
  camera.updateMatrixWorld();
  update(20,camera);
  assert.equal(crew.visible,true);
  const end=versions(), pose=matrices().map(a=>a.slice());
  assert.notDeepEqual(end,initial);
  update(20,camera);
  assert.deepEqual(versions(),end);
  update(17,camera);
  assert.notDeepEqual(matrices(),pose);
  update(11,camera);
  assert.equal(crew.visible,false);
  update(20,camera);
  assert.deepEqual(matrices(),pose);
});

test('KITE scales only the 3D preview and keeps regular screens sharp', () => {
  assert.equal(previewRatio(480,320,2,true),1);
  assert.equal(previewRatio(480,320,1,true),1);
  assert.equal(previewRatio(1280,720,3,true),.5);
  assert.equal(previewRatio(480,320,2,false),2);
  assert.equal(previewRatio(480,320,1,false),1.5);
  assert.equal(previewRatio(4096,256,3,false,2048),.5);
});

test('정비창 복귀 시 남아 있는 기체를 재사용하고 메모리가 회수되면 다시 조립한다', async t => {
  class Observer { observe(){} disconnect(){} }
  let frame,loads=0,releases=0,losses=0;
  const mocks={
    window:{matchMedia:()=>({matches:true})},
    MutationObserver:Observer,ResizeObserver:Observer,IntersectionObserver:Observer,
    requestAnimationFrame(fn){frame=fn;return 1;},cancelAnimationFrame(){}
  };
  for(const [key,value] of Object.entries(mocks)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else delete globalThis[key];});
    globalThis[key]=value;
  }
  const paint=new T.Texture();
  const loadHull=async()=>{
    loads++;
    const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({map:paint}));
    mesh.geometry.addEventListener('dispose',()=>releases++);
    return mesh;
  };
  const studioLight=()=>new T.CompressedCubeTexture([{width:1,height:1}]);
  async function visit(view){
    const canvas=Object.assign(new EventTarget(),{clientWidth:320,clientHeight:180});
    const host={isConnected:true,dataset:{},closest:()=>({}),querySelectorAll:()=>[],
      querySelector:key=>key==='canvas'?canvas:null};
    const createRenderer=()=>({setSize(){},render(){},dispose(){},forceContextLoss(){losses++;}});
    frame=null;
    const update=kitePreview(host,{levels:{}},{loadHull,studioLight,createRenderer,view});
    await Promise.resolve();
    frame(100);
    assert.equal(host.dataset.ready,'true');
    return update.suspend();
  }
  const pose={yaw:-.87,pitch:.44,spinning:false,manual:true};
  const first=await visit(pose);
  assert.ok(first.hullRef instanceof WeakRef);
  const hull=first.hullRef.deref();
  assert.equal(hull.parent,null);
  assert.notEqual(hull.material.map,paint);
  const second=await visit(first);
  assert.equal(second.hullRef.deref(),hull);
  assert.deepEqual([loads,releases,losses],[1,2,2]);
  const rebuilt=await visit({...second,hullRef:{deref:()=>undefined}});
  for (const view of [first,second,rebuilt]) {
    for (const [key,value] of Object.entries(pose)) assert.equal(view[key],value,key);
  }
  assert.deepEqual([loads,releases,losses],[2,3,3]);
});

test('cockpit flight scales its render buffers independently of the aiming HUD', () => {
  const fixed = orbitSize(1280,720,2,'medium',1);
  const reduced = orbitSize(1280,720,2,'medium',.5);
  assert.deepEqual([fixed.w,fixed.h],[1920,1080]);
  assert.deepEqual([reduced.w,reduced.h],[960,540]);
  assert.deepEqual([reduced.hudWidth,reduced.hudHeight],[fixed.hudWidth,fixed.hudHeight]);
  const low = orbitSize(3840,2160,2,'low',.5);
  assert.deepEqual([low.w,low.h],[640,360]);
});
