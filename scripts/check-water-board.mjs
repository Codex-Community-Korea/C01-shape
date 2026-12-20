import test from 'node:test';
import assert from 'node:assert/strict';
import { canLaunchBoard, toggleBoard, rideBoard } from '../src/game/water-board.js';
import { waterDepth, isSwimming, suitAir } from '../src/game/immersion.js';
import { makeBoard } from '../src/render/water-board.js';

const lake = { solidAt: (x,y) => y < 15 };
const level = 25;
function swimmer() {
  const p = {x:0, y:23.62, z:0}, v = {x:0,y:0,z:0};
  return {p,v,body:{p,v,hw:.31,h:1.82,step:true},yaw:0,jet:20,swimming:true};
}
function drive(p,keys,time,world=lake,dt=1/60) {
  const input={down:key=>keys.includes(key)};
  for(let i=0;i<Math.round(time/dt) && p.boarding;i++)
    rideBoard(p,world,input,true,dt,level);
}

test('수상 보드 · 잠수, 마른 땅, 물 없는 월드, 낮은 천장에서 탑승을 막는다',()=>{
  const p=swimmer();
  assert.ok(canLaunchBoard(p,level));
  for(const l of [-10,23,26]) assert.equal(canLaunchBoard(p,l),false);
  toggleBoard(p,{solidAt:(x,y)=>y===26},level);
  assert.ok(!p.boarding);
  assert.equal(p.p.y,23.62);
});

test('수상 보드 · 대각선 가속과 제동, 하차, 추진팩·산소 분리',()=>{
  const p=swimmer();
  toggleBoard(p,lake,level);
  drive(p,['KeyW','KeyD','ShiftLeft'],1.5);
  assert.ok(p.p.x>10 && Math.abs(p.p.x+p.p.z)<1e-6);
  assert.ok(Math.abs(Math.hypot(p.v.x,p.v.z)-15)<.05);
  assert.equal(isSwimming(waterDepth(p.p.y,level)),false);
  assert.equal(suitAir(false,false,false,false),'outside');
  drive(p,['KeyW','Space'],.5);
  assert.ok(Math.hypot(p.v.x,p.v.z)<.03);
  assert.equal(p.jet,20);
  toggleBoard(p,lake,level);
  assert.equal(p.boarding,false);
  assert.equal(p.body.gravity,1);
});

test('수상 보드 · 저속 프레임에서도 뭍에서 자동 회수하고 벽을 통과하지 않는다',()=>{
  for(const dt of [1/15,1/60]) {
    for(const bank of [25,30]){
      const p=swimmer();
      toggleBoard(p,lake,level);
      drive(p,['KeyD','ShiftRight'],1,{solidAt:(x,y)=>x>=4&&y<bank},dt);
      assert.ok(p.p.x>3 && p.p.x<4);
      if(bank===25)assert.equal(p.boarding,false);
      else assert.ok(p.p.x<=4-p.body.hw+.0001);
    }
  }
});

test('수상 보드 · 완만한 수위 변화를 따라가며 물이 사라지면 회수한다',()=>{
  const p=swimmer();
  toggleBoard(p,lake,level);
  const start=p.p.y;
  rideBoard(p,lake,{},false,.02,level+.03);
  assert.ok(Math.abs(p.p.y-start-.03)<1e-6);
  assert.equal(rideBoard(p,lake,{},false,.02,-10),false);
  assert.equal(p.boarding,false);
});

test('수상 보드 · 단일 메시의 위치와 색상 및 법선 값 검사',()=>{
  const mesh=makeBoard();
  for(const name of ['position','normal','color']){
    const a=mesh.geometry.getAttribute(name);
    assert.ok(a.count>0 && a.array.every(Number.isFinite));
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});
