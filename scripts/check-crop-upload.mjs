import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene } from 'three';
import { W } from '../src/core/constants.js';
import { G } from '../src/core/state.js';
import { CropBeds } from '../src/render/crops.js';
import { curveU } from '../src/render/curve.js';
import { Post } from '../src/render/post.js';

function checkRange(mesh,count) {
  assert.equal(mesh.count,count);
  assert.equal(mesh.visible,true);
  for(const attr of [mesh.instanceMatrix,mesh.instanceColor]) {
    assert.ok(count<=attr.count);
    assert.deepEqual(attr.updateRanges,[{start:0,count:count*attr.itemSize}]);
  }
}

test('재배대 24개와 조준선을 모두 담고 화면에서 사라진 부분은 갱신하지 않는다',()=>{
  const view=new CropBeds(new Scene(),24), player={x:0,z:0};
  const plots=Array.from({length:24},(_,x)=>({
    x,y:1,z:1,crop:'corn',progress:1,wet:true,linked:true,power:true,auto:true
  }));
  view.draw(plots,plots[0],player,0);
  checkRange(view.mesh,316);
  checkRange(view.stems,48);
  checkRange(view.leaves,288);
  checkRange(view.round,216);
  assert.equal(view.round.geometry.type,'SphereGeometry');
  assert.equal(view.stems.geometry.type,'CylinderGeometry');
  assert.ok(view.leaves.geometry.getAttribute('position').count>18);
  view.draw([],plots[0],player,1);
  checkRange(view.mesh,4);
  const {instanceMatrix,instanceColor}=view.mesh;
  const versions=()=>[instanceMatrix.version,instanceColor.version];
  const before=versions();
  view.draw(plots,null,{x:90,z:0},2);
  assert.equal(view.mesh.visible,false);
  assert.deepEqual(versions(),before);
  view.draw(plots,null,player,3);
  checkRange(view.mesh,312);
});

test('최종 카메라로 재배대만 선별하고 행성 경계, 곡률, 조준선과 그림자 경로를 보존한다',t=>{
  const saved={buildings:G.buildings,player:G.player,sky:G.sky};
  const quality=G.settings.quality, curve=curveU.uCurve.value;
  t.after(()=>{Object.assign(G,saved); G.settings.quality=quality; curveU.uCurve.value=curve;});
  G.settings.quality='low';
  G.sky={sun:{castShadow:false}};
  G.player={p:{x:0,z:0}};
  const scene=new Scene(), view=new CropBeds(scene,24);
  const back={x:0,y:10,z:40,crop:'corn',progress:1,wet:true,linked:true,power:true,auto:true};
  const front={...back,z:W-41};
  const farm={view,plots:[back,front],target:null};
  G.buildings={list:[],farm};
  // The flat bed is above this narrow shot. The curved bed is in the frame.
  curveU.uCurve.value=.0042;
  const cam=new PerspectiveCamera(6,1,.1,100);
  cam.position.set(0,5,0);
  const post=new Post({getSize:v=>v.set(480,480),getRenderTarget(){},setRenderTarget(){}},scene,cam);
  for(const pass of [post.scenePass,post.output,post.grade]) pass.render=()=>{};
  post.runPasses(0);
  assert.deepEqual(view.batches.map(m=>m.count),[13,2,12,9]);
  assert.equal(view.mesh.instanceMatrix.getComponent(0,14),-40.5);
  const versions=()=>view.batches.map(m=>[m.instanceMatrix.version,m.instanceColor.version]);
  const before=versions();
  cam.rotation.y=Math.PI/2;
  post.runPasses(0);
  assert.ok(view.batches.every(m=>!m.visible && !m.count));
  assert.deepEqual(versions(),before);
  farm.target=front;
  post.runPasses(0);
  checkRange(view.mesh,4);
  cam.rotation.y=Math.PI;
  post.runPasses(0);
  checkRange(view.mesh,17);
  G.sky.sun.castShadow=true;
  post.runPasses(0);
  checkRange(view.mesh,30);
});

test('급수 중단 시 공급선의 행렬과 색상 갱신 범위가 함께 줄어든다',()=>{
  const scene=new Scene(), view=new CropBeds(scene,24), player={x:0,z:0};
  const g={type:'greenhouse',cx:29,cz:0,y:1,def:{h:3},build:1,eff:1};
  const buildings={scene,list:[g,{...g,type:'reactor',cz:30},{...g,type:'extractor',cx:0}]};
  const bed={x:0,y:1,z:1,power:true,auto:true};
  view.flow(bed,g,buildings,player,0);
  checkRange(view.lines,200);
  bed.auto=false;
  view.flow(bed,g,buildings,player,1);
  checkRange(view.lines,100);
});

test('태양광 전원은 낮에만 온실로 연결되고 밤에는 공급선이 사라진다',t=>{
  const previous=G.sky;
  t.after(()=>G.sky=previous);
  G.sky={sunDir:{y:1}};
  const scene=new Scene(), view=new CropBeds(scene,24), player={x:0,z:0};
  const greenhouse={type:'greenhouse',cx:29,cz:0,y:1,def:{h:3},build:1,eff:1};
  const solar={...greenhouse,type:'solar',cz:30};
  const buildings={scene,list:[greenhouse,solar]};
  const bed={x:0,y:1,z:1,power:true,auto:false};
  view.flow(bed,greenhouse,buildings,player,0);
  checkRange(view.lines,100);
  G.sky.sunDir.y=-1;
  view.flow(bed,greenhouse,buildings,player,1);
  checkRange(view.lines,50);
});
