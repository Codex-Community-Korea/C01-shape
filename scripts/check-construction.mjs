import * as module from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { B } from '../src/data/blocks.js';
import { moduleShape } from '../src/render/construction.js';

const neighbors=mask=>(x,y,z)=>{
  const bit=x>0?1:z>0?2:x<0?4:z<0?8:y>0?16:32;
  return mask&bit ? B.PANEL : B.AIR;
};
const part=(mask,type=B.PANEL)=>moduleShape(neighbors(mask),0,0,0,type);

test('직각으로 꺾인 길의 안쪽 조명이 원호로 이웃 셀에 이어진다',()=>{
  const elbow=moduleShape((x,y,z)=>y===0 && ((x===1&&z===0)||(z===1&&x===0))?B.PANEL:B.AIR,0,0,0,B.PANEL);
  const mid=.5-.196/Math.sqrt(2);
  assert.ok(elbow.gl.some((g,i)=>g>.5 && Math.abs(elbow.pos[i*3]-mid)<1e-4 && Math.abs(elbow.pos[i*3+2]-mid)<1e-4));
});

test('수평·수직 조합 64가지에서 건축 모듈이 셀 안에 있고 법선과 발광 값이 유효하다',()=>{
  for(const id of [B.BRICK,B.PANEL]) for(let i=0;i<64;i++) {
    const t=part(i,id);
    assert.equal(t.pos.length,t.n*3);
    assert.equal(t.col.length,t.pos.length);
    assert.equal(t.gl.length,t.n);
    assert.equal(t.n%3,0);
    assert.ok(t.pos.every(v=>Number.isFinite(v) && Math.abs(v)<=.5001));
    for(let j=0;j<t.n;j++)
      assert.ok(Math.abs(Math.hypot(...t.nor.subarray(j*3,j*3+3))-1)<.00001);
  }
  assert.equal(part(63).n,0);
});

test('이웃을 제거하면 곡면이 돌아오며 닫힌 벽의 내부 면은 그리지 않는다',()=>{
  const alone=part(0);
  const joined=part(1);
  assert.ok(alone.n>joined.n);
  assert.equal(part(0),alone);
  assert.ok(!alone.pos.some((x,i)=>i%3===0 && x>.49 && alone.pos[i+2]>.49));
  assert.ok(joined.pos.some((x,i)=>i%3===0 && x>.49 && joined.pos[i+2]>.49));
  assert.equal(part(15).n,24);
});

test('매입 조명은 두 칸 사이에만 생성되고 독립 조명은 원래 모델을 쓴다',()=>{
  assert.equal(part(0,B.CRYSTAL_LAMP),null);
  assert.equal(part(1,B.LAMP),null);
  for(const id of [B.CRYSTAL_LAMP,B.LAMP]) {
    assert.ok(part(5,id).gl.some(v=>v>1));
    assert.ok(part(10,id).gl.some(v=>v>1));
  }
});

const cpuOptions={
  skip:!module.registerHooks && 'Vite 리소스 확인에는 Node 22.15 이상이 필요합니다'
};
function setupWorld(t) {
  process.env.STARFALL_WIDTH='288';
  const hooks=module.registerHooks({load(url,context,next) {
    if(url.endsWith('/orbit/binary.js')) return {format:'module',shortCircuit:true,source:'export const data={},bin=()=>{};'};
    return next(url,context);
  }});
  t.after(()=>hooks.deregister());
}

test('청크 경계와 행성 경계에서 두 패널이 이어지고 채굴 후 절단면을 복원한다',cpuOptions,async t=>{
  setupWorld(t);
  const {World}=await import('../src/world/world.js');
  const {CS,W}=await import('../src/core/constants.js');
  const {buildProps}=await import('../src/render/props.js');
  for(const x of [CS-1,W-1]) {
    const w=new World(),left=Math.floor(x/CS),right=Math.floor(((x+1)%W)/CS);
    const count=c=>buildProps(w,c,0).deco.count;
    w.setRaw(x,31,8,B.PANEL);
    const free=count(left);
    w.dirty.clear();
    w.setRaw(x+1,31,8,B.BRICK);
    assert.ok(w.dirty.has(left) && w.dirty.has(right));
    assert.equal(count(left),count(right));
    assert.ok(count(left)<free);
    w.set(x+1,31,8,B.AIR);
    assert.equal(count(left),free);
  }
});

test('저사양 건축 청크는 조명 16단계를 보존하고 식물이 섞이면 원래 속성을 쓴다',cpuOptions,async t=>{
  setupWorld(t);
  const {World}=await import('../src/world/world.js');
  const {ChunkRenderer}=await import('../src/world/chunks.js');
  const {buildProps}=await import('../src/render/props.js');
  const {G}=await import('../src/core/state.js');
  const quality=G.settings.quality;
  t.after(()=>G.settings.quality=quality);
  const w=new World(), skin=part(0);
  for(let i=0;i<16;i++) {
    const x=1+4*(i%4), z=1+4*(i>>2);
    w.setRaw(x,31,z,B.PANEL);
    w.lighting.set(w.idx(x,32,z),(i<<4)|(15-i));
  }
  const attrs=quality=>{
    G.settings.quality=quality;
    return ChunkRenderer.prototype.buildDeco(buildProps(w,0,0,null,true).deco).attributes;
  };
  const low=attrs('low'), full=attrs('high');
  assert.equal(low.position.count,16*skin.n);
  const offset=[1.5,31.5,1.5];
  for(let i=0;i<skin.pos.length;i++) {
    assert.equal(low.position.array[i],Math.fround(skin.pos[i]+offset[i%3]));
    assert.ok(low.normal.array[i]===skin.nor[i]);
  }
  assert.ok(low.aLit.normalized && low.aLit.array instanceof Uint8Array);
  assert.ok(full.aLit.array instanceof Float32Array);
  for(let i=0;i<low.aLit.count;i++) {
    const level=Math.floor(i/skin.n);
    assert.equal(low.aLit.getX(i),level/15);
    assert.equal(low.aLit.getY(i),(15-level)/15);
    assert.equal(low.aLit.getZ(i),1);
  }
  w.setRaw(1,32,1,B.ROSE);
  const mixed=attrs('low');
  assert.ok(mixed.position.count>low.position.count);
  assert.ok(!mixed.aLit.normalized && mixed.aLit.array instanceof Float32Array);
});
