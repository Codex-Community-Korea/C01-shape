import test from 'node:test';
import assert from 'node:assert/strict';
import { Farm,harvest,advanceBed,validFarm,crops } from '../src/game/farming.js';
import { W } from '../src/core/constants.js';
import { G } from '../src/core/state.js';

const bed=()=>({x:2,y:31,z:100,crop:'potato',wet:false,progress:0});
const storage=()=>({food:0,room(){return 100-this.food;},add(k,n){assert.equal(k,'food');this.food+=n;}});
const service=type=>({type,cx:W-2,cz:100,eff:1,build:1});

test('마른 감자는 자라지 않고 물을 준 뒤 수동으로 한 번만 수확한다',()=>{
  const p=bed(),inv=storage();
  advanceBed(p,10,[],inv);
  assert.equal(p.progress,0);
  p.wet=true;
  advanceBed(p,8,[],inv);
  assert.equal(inv.food,0);
  assert.equal(harvest(p,inv),1);
  assert.equal(harvest(p,inv),0);
  assert.equal(inv.food,1);
});

test('온실과 물 추출기가 가동되면 행성 경계에서도 세 작물이 각자 익고 다시 심긴다',()=>{
  const list=[service('greenhouse'),service('extractor')],inv=storage();
  const plots=Object.keys(crops).map(crop=>({...bed(),crop}));
  for(const p of plots) advanceBed(p,8,list,inv);
  assert.equal(inv.food,1);
  assert.ok(plots[1].progress>plots[2].progress);
  for(const p of plots) advanceBed(p,6,list,inv);
  assert.equal(inv.food,3);
  for(const p of plots) advanceBed(p,6,list,inv);
  assert.equal(inv.food,7);
  assert.ok(plots.every(b=>b.auto && b.wet));
});

test('밤 전력 부족, 급수 중단, 일시 정지와 가득 찬 창고에서 자동 수확량이 사라지지 않는다',()=>{
  const g=service('greenhouse'),pump=service('extractor'),list=[g,pump],p=bed(),inv=storage();
  pump.damaged=true;
  advanceBed(p,8,list,inv);
  assert.ok(!p.auto && p.power);
  pump.damaged=false;
  g.eff=0;
  advanceBed(p,8,list,inv);
  assert.ok(!p.power && !p.progress);
  g.eff=1;
  inv.food=100;
  advanceBed(p,8,list,inv);
  assert.equal(p.progress,1);
  inv.food=0;
  advanceBed(p,0,list,inv);
  assert.equal(inv.food,0);
  advanceBed(p,.1,list,inv);
  assert.equal(inv.food,1);
});

test('기존 저장, 물을 준 밭, 잘못된 작물이나 좌표 및 중복 재배대 구분',()=>{
  const farm=new Farm();
  assert.ok(validFarm(undefined));
  farm.load(undefined);
  assert.equal(farm.save(),undefined);
  const p={...bed(),wet:true,progress:.62};
  farm.load({starter:false,plots:[p]});
  assert.deepEqual(farm.save(),{starter:false,plots:[p]});
  for(const plots of [[p,p],[{...p,x:W}],[{...p,crop:'unknown'}],[{...p,progress:1.01}]])
    assert.equal(validFarm({starter:false,plots}),false);
});

test('터치 질주와 회수 버튼이 같은 프레임에 놓여도 구분한다',t=>{
  const ui=G.ui;
  t.after(()=>G.ui=ui);
  G.ui={toast(){}};
  const farm=new Farm();
  farm.enabled=true;
  const tile=bed();
  farm.aim=()=>tile;
  const input={keys:new Set(),hit:k=>k==='KeyF',touch:{pressed:new Set(['ShiftRight'])}};
  farm.action({},input);
  assert.equal(farm.plots.length,0);
  let remove;
  farm.tend=(_,pressed)=>{remove=pressed;};
  farm.action({},input);
  assert.equal(remove,true);
  input.touch.pressed=new Set(['ShiftLeft']);
  farm.action({},input);
  assert.equal(remove,false);
});

test('재배대 자리는 자동 녹화·호숫가 개화·도로 조명으로 덮지 않는다',async t=>{
  const {Terraform}=await import('../src/game/terraform.js');
  const {dockHeight}=await import('../src/game/blue-mars.js');
  const level=dockHeight(122,90);
  const {pave,bloom}=await import('../src/game/climate-engine.js');
  const {B}=await import('../src/data/blocks.js');
  const {hash2}=await import('../src/core/noise.js');
  const original={world:G.world,buildings:G.buildings,water:G.water,player:G.player};
  t.after(()=>Object.assign(G,original));
  const cells=new Map(), idx=(x,y,z)=>[x,y,z].join(',');
  const set=(x,y,z,id)=>cells.set(idx(x,y,z),id);
  const world=G.world={get:(...p)=>cells.get(idx(...p))??B.AIR,groundY:()=>27,idx,set,setRaw:set,edits:new Map(),relightArea(){}};
  G.water={level:25,target:25};
  G.player={p:{x:124,z:72}};
  const farm=new Farm();
  farm.view={draw(){},flow(){}};
  G.buildings={farm,list:[]};
  let x=1;
  while(hash2(x,40,77)>=.22)x++;
  for(const [a,y,z,id] of [[x,27,40,B.REGOLITH],[110,27,72,B.GRASS],[122,level,90,B.BRICK]]) {
    set(a,y,z,id);
    farm.plots.push({...bed(),x:a,y,z});
  }
  new Terraform().patch(x,40,0,1,25,false);
  bloom(world);
  pave(world,[],123,level,90,true);
  farm.update(0,G.buildings);
  assert.equal(farm.plots.length,3);
});
