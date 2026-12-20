// Portable sealed trays work before Mars has an atmosphere. A powered
// greenhouse recirculates its own water and tends nearby trays independently.
import { G } from '../core/state.js';
import { W,H,MIN_POWER,wrapi,wdist,near } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { repairReserveWarning } from './placement-cost.js';
import { CropBeds } from '../render/crops.js';

export const crops={
  potato:{name:'감자',seconds:8,food:1},
  tomato:{name:'토마토',seconds:14,food:2},
  corn:{name:'옥수수',seconds:20,food:3},
};
const types=Object.keys(crops);
const capacity=24;
const floors=new Set([B.GRASS,B.BRICK,B.REGOLITH,B.SAND,B.DARKSAND,B.BASALT,B.PANEL]);
const cell=(x,z)=>wrapi(z)*W+wrapi(x);
const bed=(x,y,z,crop,progress=0)=>({x,y,z,crop,progress,wet:progress>0});

export function validFarm(data) {
  if(data===undefined) return true;
  if(typeof data?.starter!=='boolean' || !Array.isArray(data.plots) || data.plots.length>capacity) return false;
  const seen=new Set();
  for(const b of data.plots) {
    if(!b || ![b.x,b.y,b.z].every(Number.isInteger) || b.x<0 || b.x>=W || b.z<0 || b.z>=W ||
       b.y<0 || b.y>=H-2 || !types.includes(b.crop) || typeof b.wet!=='boolean' ||
       !Number.isFinite(b.progress) || b.progress<0 || b.progress>1 || (!b.wet && b.progress!==0)) return false;
    const id=cell(b.x,b.z);
    if(seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

const active=g=>g.build>=1 && !g.damaged && !g.hidden && g.eff>=MIN_POWER;
export function supply(b,list) {
  let greenhouse,pump;
  for(const g of list) {
    if(g.type==='extractor' && active(g)) pump=g;
    if(g.type!=='greenhouse' || wdist(b.x+.5,b.z+.5,g.cx,g.cz)>32) continue;
    if(!greenhouse || active(g) && !active(greenhouse)) greenhouse=g;
  }
  b.linked=!!greenhouse;
  b.power=!!greenhouse && active(greenhouse);
  b.auto=b.power && !!pump;
  return greenhouse;
}

export function harvest(b,inv) {
  const n=crops[b.crop].food;
  if(b.progress<1 || inv.room('food')<n) return 0;
  inv.add('food',n,{silent:true});
  b.progress=0;
  b.wet=!!b.auto;
  return n;
}

export function advanceBed(b,dt,list,inv) {
  supply(b,list);
  if(dt<=0) return 0;
  if(b.auto) b.wet=true;
  if(!b.wet) return 0;
  b.progress=Math.min(1,b.progress+dt/crops[b.crop].seconds);
  return b.auto ? harvest(b,inv) : 0;
}

function usable({x,y,z}) {
  const w=G.world;
  return y+1>=G.water.level && y<H-2 && floors.has(w.get(x,y,z)) &&
    w.get(x,y+1,z)===B.AIR && w.get(x,y+2,z)===B.AIR;
}

export class Farm {
  constructor() {
    this.starter=true;
    this.plots=[];
    this.seed=0;
    this.enabled=false;
  }
  occupies(x,y,z) {
    if(!this.plots.length) return false;
    const a=wrapi(x), b=wrapi(z);
    return this.plots.some(plot=>plot.x===a && plot.y===y && plot.z===b);
  }
  save() {
    if(!this.plots.length && this.starter) return undefined;
    return {starter:this.starter,plots:this.plots.map(({x,y,z,crop,progress,wet})=>({x,y,z,crop,progress,wet}))};
  }
  load(data) {
    this.starter=data?.starter??true;
    this.plots=data ? data.plots.map(b=>({...b})) : [];
  }
  // Reuse the shoulders of the existing walkways, leaving the centre open.
  preset(n) {
    if(n<3) return;
    const lake=n===6;
    const sides=lake?[122,126]:n===3?[105]:[105,108];
    const length=[0,0,0,2,3,5,7][n];
    for(const [side,x] of sides.entries()) for(let i=0;i<length;i++) {
      const z=(lake?90:99)-i;
      const crop=types[(side+Math.floor(i/2))%Math.min(3,n-2)];
      const b=bed(x,G.world.floorY(x,z),z,crop,.34+.1*((i+side*3)%7));
      if(usable(b)) this.plots.push(b);
    }
  }
  aim(p) {
    const hit=p.target;
    const top=hit && hit.ny===1 && wdist(p.p.x,p.p.z,hit.x+.5,hit.z+.5)<5;
    // Keep the first sprouts visible past the astronaut's right shoulder.
    const side=p.camMode===2 ? 0 : 1.25;
    const x=wrapi(top?hit.x:Math.floor(p.p.x-2.3*Math.sin(p.yaw)+side*Math.cos(p.yaw)));
    const z=wrapi(top?hit.z:Math.floor(p.p.z-2.3*Math.cos(p.yaw)-side*Math.sin(p.yaw)));
    const y=top?hit.y:G.world.floorY(x,z);
    const plot=this.plots.find(b=>b.x===x && b.z===z);
    const target=plot || bed(x,y,z,types[this.seed]);
    return Math.abs(target.y+1-p.p.y)<=2 && usable(target) ? target : null;
  }
  action(p,input) {
    if(input.hit('Comma')) {
      this.enabled=!this.enabled;
      G.ui.toast(!this.enabled?'농사 도구 보관':input.touchMode
        ?'농사 · 빈 땅을 가리키고 작물 변경 → 심기 → 물 주기'
        :'농사 · F 심기와 물 주기 · / 작물 변경 · 쉼표로 닫기');
    }
    if(!this.enabled) return false;
    if(input.hit('Slash')) this.seed=(this.seed+1)%types.length;
    const b=this.target=this.aim(p);
    if(input.hit('KeyF') || input.mouse.leftDown) {
      // Touch sprint holds left shift continuously. Only the dedicated
      // reclaim action sends the right-shift edge together with F.
      const shift=input.keys ? input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') :
        input.down('ShiftLeft') || input.down('ShiftRight');
      this.tend(b,shift || input.touch?.pressed?.has('ShiftRight'));
    }
    return true;
  }
  tend(b,remove) {
    const {audio,ui,inv}=G;
    if(!b) return ui.toast('가까운 평지나 포장 도로의 빈 칸을 가리키세요.','warn');
    const i=this.plots.indexOf(b);
    if(remove) {
      if(i===-1) return ui.toast('이곳에 회수할 재배대가 없습니다.');
      this.plots.splice(i,1);
      this.target=null;
      audio.play('pickup');
      return ui.toast('재배대 회수');
    }
    if(i===-1) {
      if(this.plots.length>=capacity) return ui.toast('재배대 24개 사용 중 · '+(G.input?.touchMode?'더보기에서 회수':'Shift+F로 회수'),'warn');
      this.plots.push(b);
      audio.play('place');
      supply(b,G.buildings.list);
      return ui.toast(crops[b.crop].name+' 심기 완료 · '+(b.auto?'온실 연결됨':G.input?.touchMode?'물 주기를 누르세요':'F로 물을 주세요'));
    }
    if(b.progress>=1) {
      const n=harvest(b,inv);
      if(!n) return ui.toast('식량 저장 공간이 부족합니다.','warn');
      this.plots.splice(i,1);
      this.target=null;
      this.collect(b,n);
      audio.play('quest_complete');
      return;
    }
    if(b.auto || b.wet) return ui.toast(this.label(b));
    if(!this.starter) {
      const reason=repairReserveWarning({water:1});
      if(reason || !inv.remove('water',1)) return ui.toast(reason || '물 1개 필요 · 제작에서 얼음을 녹이세요.','warn');
    }
    this.starter=false;
    b.wet=true;
    audio.play('build');
    G.fx.burst(near(b.x+.5,G.player.p.x),b.y+1.4,near(b.z+.5,G.player.p.z),
      {n:16,speed:1.5,life:.47,gravity:4,size:.11,size1:.02,color:[.2,1.4,3],up:true});
  }
  label(b) {
    const c=crops[b.crop];
    const key=G.input?.touchMode?'':'F ';
    const status=b.progress>=1?key+'수확 · 식량 +'+c.food:!b.wet?key+'물 주기 · '+(this.starter?'첫 급수 무료':'물 1개'):
      (b.auto?'자동 재배':'성장 중')+' · '+Math.ceil((1-b.progress)*c.seconds)+'초';
    const supply=b.linked && !b.auto ? (b.power?' · 급수 중단':' · 온실 정지') : '';
    return c.name+' · '+status+supply;
  }
  get prompt() {
    const b=this.target;
    const touch=G.input?.touchMode, close=touch?'　농사 종료':'　<b>,</b>닫기';
    if(!b) return '농사 · 빈 땅을 향하세요'+close;
    if(this.plots.includes(b)) return this.label(b)+(touch?'　더보기 → 재배대 회수':'　<b>Shift+F</b>회수')+close;
    return (touch?'':'<b>F</b>')+crops[b.crop].name+' 심기　'+(touch?'':'<b>/</b>')+'작물 변경'+close;
  }
  collect(b,n) {
    const x=near(b.x+.5,G.player.p.x),z=near(b.z+.5,G.player.p.z);
    if(Math.hypot(x-G.player.p.x,z-G.player.p.z)<25) {
      G.ui.floatText(x,b.y+2.7,z,crops[b.crop].name+' '+(b.auto?'자동 ':'')+'수확 · 식량 +'+n,'#beff79');
      G.fx.burst(x,b.y+1.7,z,{n:9,speed:1.8,life:.6,size:.12,size1:.01,color:[1.2,2,.3],up:true});
    }
  }
  update(dt,buildings) {
    if(G.player.dead || G.player.swimming || G.player.boarding || G.expedition?.riding || buildings.ghost) this.enabled=false;
    if(!this.enabled) this.target=null;
    if(!this.plots.length && !this.target && !this.view) return;
    for(let i=this.plots.length-1;i>=0;i--) {
      const b=this.plots[i];
      if(!usable(b)) {this.plots.splice(i,1);continue;}
      const food=advanceBed(b,dt,buildings.list,G.inv);
      if(food) this.collect(b,food);
    }
    this.view??=new CropBeds(buildings.scene,capacity);
    this.view.draw(this.plots,this.target,G.player.p,G.t);
    const selected=this.target && this.plots.includes(this.target) ? this.target :
      this.plots.find(b=>b.linked && wdist(b.x,b.z,G.player.p.x,G.player.p.z)<30);
    const focus=this.enabled && selected;
    this.view.flow(focus,focus && supply(focus,buildings.list),buildings,G.player.p,G.t);
  }
}
