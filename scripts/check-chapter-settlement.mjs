import test from 'node:test';
import assert from 'node:assert/strict';

process.env.STARFALL_WIDTH='288';
const {World}=await import('../src/world/world.js');
const {growTree}=await import('../src/world/trees.js');
const {B}=await import('../src/data/blocks.js');
const {BUILDINGS}=await import('../src/data/content.js');
const {stageSettlement}=await import('../src/game/chapter-settlement.js');
const {blueMars,landscapeLake}=await import('../src/game/blue-mars.js');
const {collides}=await import('../src/game/physics.js');

function plain() {
  const world=new World();
  for(let x=80;x<165;x++) for(let z=39;z<115;z++)
    for(let y=15;y<=31;y++) world.setRaw(x,y,z,B.REGOLITH);
  return world;
}

test('아치와 정착지 조명은 작은 버퍼를 재사용하고 전체 재계산과 일치한다',()=>{
  for(let n=1;n<=5;n++) {
    const w=plain();
    const x=n===1 ? 91 : n>=4 ? 94 : 104, z=n===1 ? 102 : 90;
    w.setRaw(x,31,z,B.GRASS);
    assert.ok(growTree(w,x,32,z,B.LEAVES));
    w.lightAll();
    stageSettlement(w,[],n);
    assert.ok(w.patchLight.byteLength<200*1024);
    const local=w.light.slice();
    w.lightAll();
    const full=w.light;
    assert.equal(local.findIndex((v,i)=>v!==full[i]),-1, `chapter ${n}`);
  }
});

test('1~5장에는 사각 장식 탑, 화물 창고, 공중 조명 블록을 쌓지 않는다',()=>{
  for(let n=1;n<=5;n++) {
    const w=plain();
    stageSettlement(w,[],n);
    for(let x=82;x<=122;x++) for(let z=63;z<=94;z++) for(let y=35;y<=58;y++)
      assert.ok(![B.GLASS,B.PANEL,B.BRICK,B.LAMP,B.CRYSTAL_LAMP].includes(w.get(x,y,z)));
  }
});

test('불시착 흔적은 로버의 주차 공간과 하선 경로를 비워 둔다',()=>{
  const w=plain();
  stageSettlement(w,[],1);
  for(let x=91;x<=94;x++) for(let z=106;z<=110;z++) assert.equal(w.floorY(x,z),31);
  for(let z=101;z<110;z++) assert.ok(!collides(w,98,32,z,.31,1.82));
  assert.equal(w.floorY(93,100),30);
});

test('거주지로 이어지는 계단은 한 칸씩 오르며 기지와 광맥을 보존한다',()=>{
  for(let n=2;n<=5;n++) {
    const w=plain();
    const hab={x0:103,z0:83,w:7,d:7};
    w.setRaw(109,32,86,B.BARRIER);
    w.setRaw(104,31,90,B.IRON_ORE);
    stageSettlement(w,[hab],n);
    assert.equal(w.get(109,32,86),B.BARRIER);
    assert.equal(w.get(104,31,90),B.IRON_ORE);
    let prev=31;
    for(let z=90;z<=101;z++){
      const y=w.floorY(107,z);
      assert.ok(y>=prev && y<=prev+1);
      assert.ok(!collides(w,107.5,y+1,z+.5,.31,1.82));
      prev=y;
    }
    assert.equal(prev,31+n-2);
    assert.equal(w.get(106,31+n-2,100),B.BRICK);
    if(n>=4) assert.ok(w.trees.size>=1);
  }
});

test('푸른 화성 부두에서 호수로 내려가고 맞은편은 건물과 연결 다리 없이 열린다',()=>{
  const w=plain();
  landscapeLake(w,{dims:key=>BUILDINGS[key].size});
  assert.equal(blueMars.key,'blue_mars');
  assert.equal(w.floorY(124,89),27);
  assert.ok(w.floorY(124,72)<22);
  let last=27;
  for(let z=89;z>=79;z--) {
    const floor=w.floorY(124,z);
    assert.ok(last>=floor && last-floor<=1);
    assert.ok(!collides(w,124.5,floor+1,z+.5,.31,1.82));
    last=floor;
  }
  assert.equal(last,25);
  // Sample the complete loop and the flat farm approach.
  for(let i=0;i<360;i++) {
    const a=i*Math.PI/180;
    const x=124+Math.round(Math.cos(a)*11.2),z=72+Math.round(Math.sin(a)*11.2);
    if(z>=79 && Math.abs(x-124)<=3) continue;
    assert.equal(w.get(x,27,z),B.PANEL);
  }
  for(let z=83;z<=92;z++) assert.equal(w.floorY(124,z),27);
  for(let x=111;x<=138;x++) for(let z=49;z<=56;z++) {
    assert.equal(w.floorY(x,z),27);
    assert.ok([B.GRASS,B.BRICK,B.CRYSTAL_LAMP].includes(w.get(x,27,z)));
  }
  assert.ok(w.trees.size>5);
});

test('푸른 화성 시연은 완전한 대기·도시·기체를 갖추며 시설 부지가 겹치지 않는다',async t=>{
  const {G}=await import('../src/core/state.js');
  const {settleBlueMars}=await import('../src/game/blue-mars.js');
  const {Terraform}=await import('../src/game/terraform.js');
  const {SHIP_FUEL,SHIP_PARTS}=await import('../src/data/content.js');
  const initial=Object.getOwnPropertyDescriptors(G);
  t.after(()=>Object.defineProperties(G,initial));
  const list=[];
  const buildings={
    list,ship:{},power:{},get:type=>list.find(b=>b.type===type),
    dims:type=>BUILDINGS[type].size,
    place(type,x,z,rot,opts){
      const def=BUILDINGS[type], [w,d]=def.size;
      assert.ok(opts.instant && opts.silent && opts.deferLight);
      for(const b of list) assert.ok(x+w<=b.x || b.x+b.w<=x || z+d<=b.z || b.z+b.d<=z, type+' / '+b.type);
      list.push({type,x,z,w,d,def});
    }
  };
  let people=0,climate;
  const world=plain(), relights=[];
  t.mock.method(world,'lightAll',()=>relights.push(list.length));
  Object.assign(G,{buildings,world,flags:new Set(),noSave:true,
    terraform:{set(...values){climate=values;},greenAll:Terraform.prototype.greenAll,patch(){}},
    inv:{add(){},onUpgrade(){}},entities:{populateBase(n){
      assert.deepEqual(relights,[list.length]);
      people=n;
    }}});
  settleBlueMars();
  assert.deepEqual(climate,[100,100,100,100]);
  assert.equal(people,16);
  assert.ok(list.reduce((n,b)=>n+(b.def.housing||0),0)>=people);
  assert.ok(list.reduce((n,b)=>n+(b.def.solar?0:b.def.power||0),0)>0);
  assert.ok(G.flags.has('breathable') && buildings.get('launchpad'));
  assert.ok(SHIP_PARTS.every(p=>buildings.ship[p.id]));
  assert.equal(buildings.ship.fuel,SHIP_FUEL);
});

test('도보 포장은 광맥·건물·화단·경사면을 보존하고 부두 끝에서 멈춘다',async()=>{
  const {pave}=await import('../src/game/climate-engine.js');
  const {dockHeight}=await import('../src/game/blue-mars.js');
  const w=plain();
  w.setRaw(100,31,100,B.IRON_ORE);
  w.setRaw(102,32,100,B.ROSE);
  assert.equal(pave(w,[{cx:101.5,cz:100.5,w:1,d:1}],101,31,100,true),0);
  w.setRaw(101,31,101,B.AIR);
  assert.equal(pave(w,[],101,31,101,false),2);
  assert.equal(w.get(101,31,101),B.AIR);
  landscapeLake(w,{dims:key=>BUILDINGS[key].size});
  for(let z=89;z>=79;z--){
    const y=dockHeight(124,z);
    assert.equal(pave(w,[],124,y,z,true),3);
    assert.equal(w.floorY(124,z),y);
    assert.equal(w.get(124,y,z),B.PANEL);
    assert.equal(w.get(123,y,z),z%3===0 ? B.CRYSTAL_LAMP : B.PANEL);
    assert.equal(pave(w,[],124,y,z,true),0);
  }
  assert.equal(pave(w,[],124,25,78,true),0);
});

test('기후 코어의 개화는 빈 잔디에서만 일어나고 직접 바꾼 곳은 보존한다',async()=>{
  const {bloom}=await import('../src/game/climate-engine.js');
  const w=plain();
  landscapeLake(w,{dims:key=>BUILDINGS[key].size});
  w.setRaw(111,27,72,B.GRASS);
  w.setRaw(111,28,72,B.GLASS);
  assert.ok(bloom(w)>0);
  assert.equal(w.get(111,28,72),B.GLASS);
  assert.equal(bloom(w),0);
});
