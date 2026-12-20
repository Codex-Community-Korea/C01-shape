// Only measured ground, deliberately recorded travel and deployed equipment
// belong in the survey. Coordinates are periodic, including a trail's edges.
import { G } from '../core/state.js';
import { W, H, wdist, wrapf, wdelta } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { repairReserveWarning } from './placement-cost.js';

const gap=(a,b)=>wdist(a.x,a.z,b.x,b.z);
const maxPoints=12288, maxPosts=48;
const cost={scrap:2,iron:1};
const toast=(s,type='ok')=>G.ui.toast(s,type);
const validPoint=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)&&
  a[0]>=0&&a[0]<W&&a[1]>0&&a[1]<H&&a[2]>=0&&a[2]<W;
const triple=p=>[p.x,p.y,p.z];
const point=([x,y,z])=>({x,y,z});
const snap=v=>wrapf(Math.round(v*4)/4);
function station(p,id) {
  return {...p,id:'post-'+id,name:'보급소 '+String(id).padStart(2,'0'),tint:'#80e4d0',active:true};
}
function supported(q) {
  const w=G.world;
  if(q.y<=G.water.level || q.y+3>=H || w.floorY(q.x,q.z)+1!==q.y)return false;
  const id=w.get(Math.floor(q.x),q.y-1,Math.floor(q.z));
  return id!==B.BARRIER && w.isSolidId(id);
}

export class Pioneer {
  constructor(data) {
    this.cell=8;
    this.size=W/this.cell;
    this.grid=new Uint8Array(this.size**2);
    this.explored=0;
    this.posts=[];
    this.paths=[];
    this.recording=false;
    this.meters=0;
    this.kits=3;
    this.samples=0;
    this.serial=0;
    this.hint='주변 지형을 탐사하세요';
    this.revision=0;
    if(data?.v===1)this.restore(data);
  }
  get coverage(){return 100*this.explored/this.grid.length;}
  index(x,z){return Math.floor(wrapf(x)/this.cell)+this.size*Math.floor(wrapf(z)/this.cell);}
  known(x,z){return this.grid[this.index(x,z)]===1;}
  scan(p,radius) {
    const r=Math.ceil(radius/this.cell);
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      const x=(Math.floor(p.x/this.cell)+i+.5)*this.cell;
      const z=(Math.floor(p.z/this.cell)+j+.5)*this.cell;
      const k=this.index(x,z);
      if(!this.grid[k] && (x-p.x)**2+(z-p.z)**2<=radius**2) {
        this.grid[k]=1;
        this.explored++;
      }
    }
  }
  serialize(){
    const bytes=new Uint8Array(this.grid.length/8);
    this.grid.forEach((v,i)=>{bytes[i>>3]|=v<<(i&7);});
    return {v:1,grid:btoa(String.fromCharCode(...bytes)),recording:this.recording,
      posts:this.posts.map(p=>[Number(p.id.slice(5)),triple(p)]),
      kits:this.kits,serial:this.serial,
      paths:this.paths.filter(a=>a.length>1).map(a=>[a[0].rover?1:0,...a.map(triple)])};
  }
  restore(data) {
    if(typeof data.grid==='string' && data.grid.length<=this.grid.length/6+4) {
      try {
        const bytes=atob(data.grid);
        if(bytes.length===this.grid.length/8)for(let i=0;i<this.grid.length;i++){
          this.grid[i]=(bytes.charCodeAt(i>>3)>>(i&7))&1;
          this.explored+=this.grid[i];
        }
      } catch { /* Preserve the campaign if this optional layer is unreadable. */ }
    }
    this.recording=data.recording===true;
    if(Number.isSafeInteger(data.serial)&&data.serial>=0&&data.serial<1e7)this.serial=data.serial;
    if(Array.isArray(data.posts))for(const entry of data.posts.slice(0,maxPosts)){
      if(!Array.isArray(entry))continue;
      const [id,pos]=entry;
      if(!Number.isInteger(id)||id<1||id>this.serial||!validPoint(pos)||!Number.isInteger(pos[1]))continue;
      const s=station(point(pos),id);
      if(!this.posts.some(q=>q.id===s.id||gap(s,q)<15))this.posts.push(s);
    }
    this.kits=Number.isInteger(data.kits)&&data.kits>=0?Math.min(maxPosts-this.posts.length,data.kits):Math.max(0,3-this.posts.length);
    if(!Array.isArray(data.paths))return;
    for(const raw of data.paths.slice(0,maxPoints)){
      if(!Array.isArray(raw)||raw.length<3||raw.length-1+this.samples>maxPoints)continue;
      const path=[];let length=0;
      for(const entry of raw.slice(1)){
        if(!validPoint(entry))break;
        const p={...point(entry),rover:raw[0]===1};
        if(path.length) {
          const d=gap(p,path.at(-1));
          if(d>12)break;
          length+=d;
        }
        path.push(p);
      }
      if(path.length===raw.length-1){
        this.paths.push(path);this.samples+=path.length;this.meters+=length;
      }
    }
  }
  toggle(){
    this.recording=!this.recording;
    this.pen=null;
    toast(this.recording?'탐사로 기록 시작 · Y로 종료':'탐사로 기록 종료 · 총 '+Math.round(this.meters)+' m');
  }
  record(p,rover) {
    const q={x:snap(p.x),z:snap(p.z),y:Math.round(p.y),rover};
    if(q.y<1||q.y>=H)return;
    const prev=this.pen?.at(-1);
    const d=prev?gap(prev,q):Infinity;
    if(d>12 || prev.rover!==rover || Math.abs(q.y-prev.y)>4) {
      this.pen=[q];return;
    }
    if(d<3.5)return;
    if(this.samples+2>maxPoints) {
      this.recording=false;this.pen=null;
      toast('탐사로 저장 공간이 가득 찼습니다. 지형 탐사는 계속됩니다.','warn');return;
    }
    if(this.pen.length===1){this.paths.push(this.pen);this.samples++;}
    this.pen.push(q);this.samples++;this.meters+=d;
    this.revision++;
  }
  // Place just ahead of the pilot or alongside a parked rover. Only consume
  // a kit after the site has passed the terrain, clearance and spacing checks.
  deploy(p,rover) {
    const warn=text=>toast(text,'warn');
    if(rover.riding?Math.abs(rover.speed)>1||!rover.body.grounded:!G.player.body.grounded)
      return warn('평지에서 정지한 뒤 U를 누르세요.');
    const prev=this.posts.find(s=>gap(p,s)<=4&&Math.abs(s.y-p.y)<5);
    if(prev){
      this.posts.splice(this.posts.indexOf(prev),1);
      this.kits++;this.revision++;
      if(G.ui.fieldTarget===prev)G.ui.fieldTarget=null;
      G.audio.play('ui_click');
      return toast(prev.name+' 회수 · 남은 키트 '+this.kits);
    }
    if(this.posts.length>=maxPosts)return warn('설치 한도 도달 · 다른 보급소 가까이에서 U로 회수');
    if(this.posts.some(s=>gap(p,s)<20))return warn('다른 보급소에서 20 m 이상 떨어지세요. 4 m 안에서 U로 회수합니다.');
    const yaw=rover.riding?rover.yaw-Math.PI/2:G.player.yaw;
    let site;
    for(const a of [0,.5,-.5,1,-1,1.6,-1.6,Math.PI]){
      const x=wrapf(Math.floor(p.x-3*Math.sin(yaw+a))+.5);
      const z=wrapf(Math.floor(p.z-3*Math.cos(yaw+a))+.5);
      const y=G.world.floorY(x,z)+1;
      if(!supported({x,y,z})||Math.abs(y-p.y)>1.6||gap(rover.p,{x,z})<2.2)continue;
      if(G.buildings.list.some(b=>Math.abs(wdelta(x,b.cx))<b.w/2+1&&Math.abs(wdelta(z,b.cz))<b.d/2+1))continue;
      if([[1,0],[-1,0],[0,1],[0,-1]].some(([i,j])=>Math.abs(G.world.floorY(x+i,z+j)+1-y)>1))continue;
      site={x,y,z};break;
    }
    if(!site)return warn('설치 공간 부족 · 탁 트인 평지로 이동하세요.');
    if(this.kits>0)this.kits--;
    else {
      const reason=repairReserveWarning(cost);
      if(reason)return warn(reason);
      if(!G.inv.take(cost))return warn('보급소 제작에 고철 2개와 철판 1개가 필요합니다.');
    }
    const s=station(site,++this.serial);
    this.posts.push(s);this.revision++;this.scan(s,100);
    G.audio.play('build');
    toast(s.name+' 설치 · 반경 10 m 산소·전력 충전<br>4 m 안에서 U로 회수 · 키트 '+this.kits);
  }
  update(p,rover,fields,seen){
    for(const post of this.posts)post.active=supported(post);
    const k=this.index(p.x,p.z), radius=rover.riding?64:48;
    if(k!==this.lastScan||radius!==this.range) {
      this.lastScan=k;this.range=radius;
      this.scan(p,radius);
      const other=fields.filter(f=>!seen(f)).sort((a,b)=>gap(a,p)-gap(b,p))[0];
      const bearing=other?Math.round(Math.atan2(wdelta(other.x,p.x),-wdelta(other.z,p.z))*4/Math.PI):0;
      const dir=['북','북동','동','남동','남','남서','서','북서'][(8+bearing)%8];
      this.hint=other?'미확인 신호 · '+dir+'쪽 약 '+Math.max(50,Math.round(gap(other,p)/50)*50)+' m':'모든 탐사지 발견';
    }
    const active=(G.input.locked || G.input.touchMode && G.input.fieldKeys) && !G.buildings.ghost && (!G.testMode || G.noSave===true);
    if(active&&G.input.hit('KeyY'))this.toggle();
    if(active&&G.input.hit('KeyU'))this.deploy(p,rover);
    if(this.recording) {
      const body=rover.riding?rover.body:G.player.body;
      // Suspension can unload over small ledges for several metres. Keep
      // recording close to ground but break on a jump over a real ravine.
      const fix=rover.riding?rover.p:p;
      const rolling=rover.riding&&Math.abs(fix.y-G.world.floorY(fix.x,fix.z)-1)<2.5;
      if(body.grounded||rolling)this.record(fix,rover.riding);
      else if(this.pen&&gap(p,this.pen.at(-1))>8)this.pen=null;
    }
  }
  // A pause, boarding or a new session can split one journey into several
  // strokes. Link crossings in the same elevation band, never across a cliff.
  network(){
    if(this.graph?.version===this.samples)return this.graph;
    // Recording only appends to the latest path or starts another one. Keep
    // the previous bin occupants so a new crossing finds the same neighbour
    // as a complete, chronological rebuild.
    const graph=this.graph??={edges:new Map(),bins:new Map(),path:0,point:0};
    const {edges,bins}=graph;
    const bin=(x,z)=>Math.floor(wrapf(x)/4)+Math.floor(wrapf(z)/4)*(W/4);
    const join=(a,b)=>{edges.get(a).push(b);edges.get(b).push(a);};
    for(let index=graph.path;index<this.paths.length;index++){
      const path=this.paths[index];
      for(let i=index===graph.path?graph.point:0;i<path.length;i++){
        const p=path[i];
        edges.set(p,[]);
        if(i)join(p,path[i-1]);
        let best=4.1,other;
        for(let j=-4;j<=4;j+=4)for(let k=-4;k<=4;k+=4){
          const near=bins.get(bin(p.x+j,p.z+k));
          if(!near || near.path===path || Math.abs(p.y-near.p.y)>2)continue;
          const d=gap(p,near.p);
          if(d<best){best=d;other=near.p;}
        }
        if(other)join(p,other);
        bins.set(bin(p.x,p.z),{p,path});
      }
    }
    graph.version=this.samples;
    graph.path=Math.max(0,this.paths.length-1);
    graph.point=this.paths.at(-1)?.length??0;
    return graph;
  }
  route(p,goal) {
    if(!goal||!this.paths.length)return null;
    const {edges}=this.network();
    const anchor=q=>{
      let best=null,distance=18;
      for(const v of edges.keys()){
        const d=gap(q,v);
        if(d<distance && (q.y==null||Math.abs(q.y-v.y)<6)){best=v;distance=d;}
      }
      return best;
    };
    const a=anchor(p),b=anchor(goal);
    if(!a||!b||a===b)return null;
    const open=new Set([a]),cost=new Map([[a,0]]),prev=new Map();
    while(open.size){
      let u,score=Infinity;
      for(const v of open){
        const estimate=cost.get(v)+gap(v,b);
        if(estimate<score){score=estimate;u=v;}
      }
      open.delete(u);
      if(u===b)break;
      for(const v of edges.get(u)){
        const length=cost.get(u)+gap(u,v);
        if(length>=(cost.get(v)??Infinity))continue;
        cost.set(v,length);prev.set(v,u);open.add(v);
      }
    }
    if(!cost.has(b))return null;
    const path=[];
    for(let v=b;v;v=prev.get(v))path.push(v);
    return {path:path.reverse(),meters:gap(p,a)+cost.get(b)+gap(goal,b)};
  }
}
