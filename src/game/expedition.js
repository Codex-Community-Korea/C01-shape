// A recoverable survey rover and a chain of portable oxygen stations.
import { OuterSurvey, outerEnabled, reading } from './outer-survey.js';
import { toggleBoard } from './water-board.js';
import { fieldAt } from './regions.js';
import { waterDepth } from './immersion.js';
import { Group, SpotLight, Vector3 } from 'three';
import { B } from '../data/blocks.js';
import { G } from '../core/state.js';
import { W, wrapf, near, wdelta, wdist, clamp, damp } from '../core/constants.js';
import { roverModel, expeditionBeacon, recoveryLight } from '../render/rover.js';
import { ContactGrid } from './contact-grid.js';
import { moveBody, collides, support } from './physics.js';
import { ChaseCamera } from './rover-camera.js';
import { surfaceY } from './rigid.js';
import { moveRover, poseSuspension } from './rover-suspension.js';
import { cut } from '../cuts.js';
import { RoverRide } from '../render/rover-ride.js';
import { SettlementBatches } from '../render/settlement-batches.js';

const HOME={x:102,z:102,name:'회수 기지'};
const ROUTE=[
  {x:126,z:115,name:'결정 동굴 입구',sample:'석영',reward:{glass:4,iron:2}},
  {x:75,z:122,name:'서쪽 사구',sample:'자철석',reward:{iron:6,circuit:1}},
  {x:138,z:45,name:'북부 관측소',sample:'극지 얼음',reward:{fuel:3,circuit:2}},
];
const dist=(a,b)=>wdist(a.x,a.z,b.x,b.z);
// Adding W during a redundant wrap can round a stopped wheel across a
// contact boundary. Keep the solver's exact coordinates through saves too.
const roverCoord=v=>v>=0 && v<W?v:wrapf(v);
const warn=msg=>G.ui.toast(msg,'warn');
const popcount=n=>(n&1)+((n>>1)&1)+((n>>2)&1);
const roverLights=new WeakMap();
const preparedModels=new WeakMap();

// Only render objects belong here. Resolve terrain, contacts, cargo and
// mission rewards at the actual handoff, even when the flight was restarted.
function buildRover(root){
  const model=roverModel();
  model.beam.removeFromParent();
  root.add(model.group);
  const rideFx=cut(6)?new RoverRide(root,model):undefined;
  const sites=ROUTE.map(()=>expeditionBeacon(0x57e5ff));
  const dock=recoveryLight();
  root.add(...sites,dock);
  return {model,rideFx,sites,dock};
}

export class Expedition {
  static prepareModel(scene){
    let prepared=preparedModels.get(scene);
    if(!prepared){
      const root=new Group(),assets=buildRover(root);
      // The colour pass draws the six wheels, guards and pistons as
      // instances. Include those exact variants in the detached traversal.
      const batches=new SettlementBatches();
      assets.model.group.traverseVisible(o=>{if(o.isMesh)batches.collect(o);});
      batches.begin(root);
      prepared={root,assets,batches};
      preparedModels.set(scene,prepared);
    }
    return prepared.root;
  }
  // Three compiles terrain for each visible light count, even at zero intensity.
  // Reserve the headlight before descent, without building the parked rover.
  static prepareLight(scene){
    let light=roverLights.get(scene);
    if(!light){
      light=new SpotLight(0xffffff,0);
      scene.add(light);
      roverLights.set(scene,light);
    }
    return light;
  }
  constructor(scene,save) {
    this.scene=scene;
    this.home=HOME;
    // Local samples occupy the low three bits. Never pay twice for delivered cargo.
    this.delivered=Number.isInteger(save?.delivered)?save.delivered&7:0;
    this.cargo=Number.isInteger(save?.cargo)?save.cargo&7&~this.delivered:0;
    this.battery=Number.isFinite(save?.battery)?clamp(save.battery,0,100):100;
    this.upgraded=save?.upgraded===true;
    this.upgradeCost={iron:4,circuit:1};
    const prepared=preparedModels.get(scene);
    if(prepared){
      preparedModels.delete(scene);
      prepared.batches.end();
      scene.add(...prepared.root.children);
    }
    const assets=prepared?.assets??buildRover(scene);
    this.model=assets.model;
    this.rideFx=assets.rideFx;
    // Keep the light outside the hideable chassis. Its target stays on the
    // suspension, and the lamp follows the original mount in pose().
    const mount=this.model.beam;
    this.beamOffset=mount.position;
    this.model.beam=Expedition.prepareLight(scene).copy(mount,false);
    this.model.beam.target=mount.target;
    this.chase=new ChaseCamera();
    this.obstacle={model:this.model,contact:new ContactGrid(4.6,4.6),w:4.6,d:4.6};
    this.p=new Vector3(); this.v=new Vector3();
    this.body={p:this.p,v:this.v,hw:1.28,h:2.04,step:true,stepHeight:1.18,ignore:this.obstacle};
    this.speed=0;this.scan=0;this.steer=0;this.look=0;
    this.sites=ROUTE.map((s,i)=>({...s,bit:1<<i,mesh:assets.sites[i]}));
    if(G.rally){
      // Samples are an alternative source for the first flight modules.
      const rewards=[{silica:2,crystal:1},{iron_ore:2,iron:2},{ice:3,iridium:1}];
      this.sites.forEach((site,i)=>site.reward=rewards[i]);
    }
    this.dock={...HOME,mesh:assets.dock};
    this.relays=[];this.spareRelays=[];
    for(const r of save?.relays??[]) this.addRelay(r.x,r.z);
    const spot=save?.pos || this.parking({x:95,z:111}) || [102,45,106];
    this.p.fromArray(spot);
    this.yaw=Number.isFinite(save?.yaw)?save.yaw:Math.atan2(wdelta(this.p.x,ROUTE[0].x),wdelta(this.p.z,ROUTE[0].z));
    this.riding=false;
    this.goal=Number.isInteger(save?.goal)?save.goal:0;
    if(outerEnabled(W,G.rally)) this.surveyLog=new OuterSurvey(save?.outer);
    if(![-1,0,1,2,4].includes(this.goal) && !this.outer?.current(this.goal)) this.goal=0;
    this.pose(1);this.park();
    if(save?.riding===true) this.board();
  }
  get outer(){
    // The rover is already parked on Mars when the first reflight unlocks surveys.
    if(outerEnabled(W,G.rally)) return this.surveyLog??=new OuterSurvey();
  }
  serialize(){
    const {delivered,cargo,battery,upgraded,yaw,riding,p}=this;
    const outer=this.outer;
    return {...(outer&&{outer:{...outer.steps}}),goal:this.goal,pos:[roverCoord(p.x),p.y,roverCoord(p.z)],yaw,riding,delivered,cargo,battery,upgraded,
      relays:this.relays.map(({x,z})=>({x,z}))};
  }
  marker(color,relay=false){
    const m=expeditionBeacon(color,relay);
    this.scene.add(m);return m;
  }
  get count(){return popcount(this.cargo);}
  get progress(){return popcount(this.delivered);}
  get target(){
    if(this.goal===-1) return HOME;
    const point=this.outer?.current(this.goal);
    if(point) return point;
    const selected=this.sites.find(s=>s.bit===this.goal && !((this.cargo|this.delivered)&s.bit));
    if(selected) return selected;
    if(this.cargo) return HOME;
    return this.sites.filter(s=>!(this.delivered&s.bit)).sort((a,b)=>dist(this.p,a)-dist(this.p,b))[0];
  }
  get nearby(){return dist(G.player.p,this.p)<5.3 && Math.abs(G.player.p.y-this.p.y)<3.3;}
  supplies(p){
    return (dist(p,this.p)<7 && Math.abs(p.y-this.p.y)<6) ||
      this.relays.some(r=>dist(p,r)<10 && Math.abs(p.y-r.mesh.position.y)<10);
  }
  intersects(x,z,w,d,y,h) {
    return Math.abs(wdelta(x,this.p.x))<w/2+1.9 && Math.abs(wdelta(z,this.p.z))<d/2+1.9 &&
      y<this.p.y+2.5 && y+h>this.p.y;
  }
  // Find actual flat ground for the whole footprint. Keep the pilot and moving residents clear.
  parking(center){
    const W=G.world,P=G.player;
    for(let r=0;r<=14;r++) for(let i=-r;i<=r;i++) for(let j=-r;j<=r;j++){
      if(Math.max(Math.abs(i),Math.abs(j))!==r) continue;
      const x=wrapf(Math.round(center.x)+i),z=wrapf(Math.round(center.z)+j);
      if(wdist(x,z,P.p.x,P.p.z)<3) continue;
      const y=W.floorY(x,z)+1;
      if(Math.abs(y-P.p.y)>5 || W.get(x,y-1,z)===B.BARRIER) continue;
      if(support(W,x,y,z,1.28,.12,this.obstacle)!==y) continue;
      if(collides(W,x,y,z,1.85,2.45,this.obstacle)) continue;
      if(G.entities?.colonistAt?.(x,y,z,this.obstacle.w,this.obstacle.d,2.45)) continue;
      if(![-1,1].every(a=>[-1,1].every(b=>W.floorY(x+a,z+b)+1===y))) continue;
      return [x,y,z];
    }
  }
  recall(){
    if(this.riding) return false;
    const pos=this.parking(G.player.p);
    if(!pos){warn('주변에 평지가 없습니다. 넓은 지면으로 이동하세요.');return false;}
    this.p.fromArray(pos);this.v.setScalar(0);this.speed=0;
    this.pose(1);this.park();G.audio.play('build');
    G.ui.toast('로버를 가까운 평지로 회수했습니다.');return true;
  }
  service(upgrade){
    if(!this.nearby) return warn('로버 가까이에서 정비하세요.');
    if(upgrade?this.upgraded:this.battery>=99.9) return;
    if(!G.inv.take(upgrade?this.upgradeCost:{fuel:1})) return warn('정비 자원이 부족합니다.');
    if(upgrade) this.upgraded=true;
    this.battery=100;G.audio.play('build');
  }
  park(){
    this.riding=false;this.scan=0;this.speed=0;this.atSite=null;this.surveyHint=null;
    if(this.surveyBeacon)this.surveyBeacon.visible=false;
    this.model.group.visible=true;
    this.engine?.stop(.15);this.engine=null;
    this.model.beam.intensity=0;
    Object.assign(this.obstacle,{cx:this.p.x,cz:this.p.z,y:this.p.y});
    this.obstacle.contact.sample(this.model.group);
    G.world.contacts.add(this.obstacle);
  }
  board(){
    const P=G.player;
    G.world.contacts.delete(this.obstacle);
    this.riding=true;this.look=0;this.camD=7.8;
    this.chase.reset();
    this.rideHeight=this.lastFloor=null;
    P.pitch=-.32;P.stopDrill();P.jetLoop?.stop(.12);P.jetLoop=null;
    P.jetting=false;P.lamp.intensity=P.fill.intensity=0;
    P.body.grounded=false;P.lookBuilding=P.target=null;
    P.model.group.visible=P.drone.group.visible=P.jetGlow.visible=P.outline.visible=false;
    this.engine=G.audio.loop('engine_hum',{volume:.18});
    this.sync();
  }
  exit(){
    const P=G.player;
    for(const r of [2.55,3.5]) for(let i=0;i<12;i++){
      const a=this.yaw+i*Math.PI/6;
      const x=near(this.p.x,P.p.x)+Math.cos(a)*r, z=near(this.p.z,P.p.z)-Math.sin(a)*r;
      const y=support(G.world,x,this.p.y+1.45,z,.31,3.1);
      if(!Number.isFinite(y)||y>this.p.y+1.45||collides(G.world,x,y,z,.31,1.82)) continue;
      this.park();P.spawnAt(x,y,z);P.pitch=-.18;P.bodyYaw=P.yaw;return;
    }
    // A steep ravine can block every door. The roof is a last safe exit.
    const y=this.p.y+2.7;
    if(collides(G.world,this.p.x,y,this.p.z,.31,1.82)) return warn('내릴 공간이 없습니다. 평지로 이동하세요.');
    this.park();P.spawnAt(P.p.x,y,P.p.z);
  }
  addRelay(x,z){
    let mesh=this.spareRelays.pop();
    if(mesh) this.scene.add(mesh);else mesh=this.marker(0x67ffbc,true);
    this.relays.push({x:wrapf(x),z:wrapf(z),mesh});
  }
  relay(){
    const p=G.player.p, last=this.relays.at(-1);
    if(last && dist(p,last)<3){
      const m=this.relays.pop().mesh;this.scene.remove(m);this.spareRelays.push(m);G.audio.play('ui_click');G.ui.toast('마지막 중계기를 회수했습니다.');return;
    }
    if(this.relays.length>=8) return warn('중계기 8개를 모두 사용했습니다. 마지막 중계기에서 X로 회수하세요.');
    const d=dist(p,last??HOME);
    if(d>19) return warn('연결 거리 초과 · '+(last?'마지막 중계기':'회수 기지')+'까지 '+Math.round(d)+'m / 최대 19m');
    if(d<4) return warn('4m 이상 떨어진 곳에 설치하세요.');
    if(!(this.riding?this.body:G.player.body).grounded) return warn('착지한 뒤 설치하세요.');
    this.addRelay(p.x,p.z);G.audio.play('build');G.ui.toast('산소 중계기 '+this.relays.length+'/8 연결 · 반경 10m');
  }
  fieldPoint(){
    const point=this.outer?.current(this.goal);
    const d=point?dist(this.p,point):Infinity;
    if(this.surveyBeacon) this.surveyBeacon.visible=false;
    if(d>60) return;
    const m=this.surveyBeacon??=this.marker(0xc477ff);
    const y=G.world.floorY(point.x,point.z)+1;
    m.visible=true;
    m.position.set(near(point.x,G.player.p.x),surfaceY(G.world,point.x,y+1,point.z)??y,near(point.z,G.player.p.z));
    if(d<6 && Math.abs(m.position.y-this.p.y)<5) return point;
  }
  collectReading(point){
    const route=this.outer?.advance(point);
    if(!route)return;
    this.scan=0;this.atSite=null;this.surveyHint=null;
    const m=this.surveyBeacon;
    m.visible=false;
    G.fx.burst(m.position.x,m.position.y+1.8,m.position.z,{n:14,speed:3,life:.7,size:.18,size1:.02,color:[2,.8,3],gravity:2});
    G.audio.play('build');
    const next=this.outer.current(route.id);
    if(next){
      const tip=next.depth?'깊이 '+next.depth+'m 이내의 빙맥을 찾으세요.':
        next.pass?'다음 능선을 통과하세요.':point.pass?'마지막 표지에서 정차하세요.':'다음 절벽에서 반대편 단층을 측량하세요.';
      G.ui.toast(point.name+' 기록 · '+tip);
      return;
    }
    this.goal=0;
    for(const [k,n] of Object.entries(route.reward)) G.inv.add(k,n,{silent:true});
    if(!G.noSave) G.rally.save();
    G.ui.lootPopup(route.name+' 완료 · 현장 회수',route.reward);
  }
  survey(dt){
    const point=this.fieldPoint();
    const s=point??this.sites.find(s=>!((this.cargo|this.delivered)&s.bit) && dist(s,this.p)<6 && Math.abs(s.mesh.position.y-this.p.y)<5);
    if(s!==this.atSite) this.scan=0;
    this.atSite=s;
    const signal=point&&reading(G.world,point,this);
    this.surveyHint=signal?.hint;
    if(signal?.pass)return this.collectReading(point);
    if(!s || Math.abs(this.speed)>1 || !this.body.grounded || (point&&!signal.ready)) this.scan=0;
    if(G.input.hit('KeyQ') && G.input.fieldKeys){
      if(!s) return warn(this.outer?.current(this.goal)?'보라색 표지 6m 안으로 이동하세요.':'청록색 표지 6m 안에서 시추하세요.');
      if(point&&!signal.ready) return; // The live gauge already shows the steering or depth correction.
      if(Math.abs(this.speed)>1 || !this.body.grounded) return warn('Space로 정차한 후 Q를 누르세요.');
      this.scan=.001;G.audio.play('ui_click');
    }
    if(this.scan>0 && (this.scan+=dt)>=1.5){
      if(point) return this.collectReading(point);
      this.scan=0;this.cargo|=s.bit;this.atSite=null;
      if(!this.outer?.current(this.goal))this.goal=0;
      G.audio.play('build');G.ui.toast(s.sample+' 적재 · 기지로 귀환하거나 다른 표본을 수집하세요.');
    }
    if(this.cargo && dist(this.p,HOME)<8 && Math.abs(this.p.y-this.dock.mesh.position.y)<5){
      for(const site of this.sites) if(this.cargo&site.bit){
        for(const [k,n] of Object.entries(site.reward)) G.inv.add(k,n);
      }
      this.delivered|=this.cargo;this.cargo=0;
      if(!this.outer?.current(this.goal))this.goal=0;
      G.audio.play('build');G.ui.toast(this.progress===3?'탐사 완료 · 태양광 충전 효율 3배 해금':'표본 인계 완료 · '+this.progress+' / 3');
    }
  }
  sync(){
    const P=G.player;
    P.p.set(near(this.p.x,P.p.x),this.p.y+.53,near(this.p.z,P.p.z));
    P.v.copy(this.v);P.speed=Math.abs(this.speed);P.yaw=this.yaw+this.look;
  }
  drive(dt,area){
    const I=G.input, down=k=>I.fieldKeys && I.down(k);
    const direction=k=>down(k)?1:(I.tapFraction?.(k,dt)||0);
    const gas=direction('KeyW')-direction('KeyS');
    const boost=gas>0 && (down('ShiftLeft')||down('ShiftRight')) && this.battery>1;
    const brake=down('Space');
    const limit=this.battery<3?3.2+this.battery*2.6:
      (boost?(this.upgraded?22:18):(this.upgraded?15:11))*(area?.speed??1);
    this.steer=damp(this.steer,direction('KeyA')-direction('KeyD'),10,dt);
    this.yaw+=this.steer*dt*(this.speed<-.6?-1:1)*(this.body.grounded?1.86:.55);
    this.speed=damp(this.speed,brake?0:gas*(gas<0?limit*.6:limit),brake?13:gas?2.8:4,dt);
    const fx=-Math.sin(this.yaw),fz=-Math.cos(this.yaw);
    this.v.x=this.speed*fx;this.v.z=this.speed*fz;
    const hit=moveRover(G.world,this.body,dt);
    this.p.x=roverCoord(this.p.x);this.p.z=roverCoord(this.p.z);
    if(hit.blocked) this.speed=this.v.x*fx+this.v.z*fz;
    if(hit.landed && hit.landV< -7) G.fx.shake=.2;
    this.battery=Math.max(0,this.battery-Math.abs(this.speed)*dt*(boost ? .39 : .16)*(this.upgraded ? .65 : 1));
    this.engine?.setVolume(.14+Math.abs(this.speed)*.016);
    this.engine?.setPitch(.7+Math.abs(this.speed)*.05);
    const P=G.player, m=I.mouse, sens=.0022*G.settings.sens;
    const lookActive=I.locked || I.touchMode && I.fieldKeys;
    this.look=lookActive && m.dx?this.look-m.dx*sens:damp(this.look,0,gas?3:0,dt);
    P.pitch=clamp(P.pitch-(lookActive?m.dy*sens*(G.settings.invertY?-1:1):0),-1.06,.22);
    this.sync();
    if(this.body.grounded && Math.abs(this.speed)>4 && Math.random()<dt*24 && waterDepth(this.p.y,G.water?.level)<=0) {
      G.particles.emit({x:P.p.x-fx*1.35,y:this.p.y+.32,z:P.p.z-fz*1.35,vx:-fx,vy:1,vz:-fz,life:.65,size:.4,size1:1.55,color:[.78,.42,.25],gravity:.5,alpha:.32});
    }
  }
  pose(dt){
    const {group,cargo,body,beam}=this.model;
    group.position.set(near(this.p.x,G.player.p.x),this.p.y,near(this.p.z,G.player.p.z));
    group.rotation.y=this.yaw;
    if(!this.riding) group.visible=true;
    cargo.forEach((m,i)=>m.visible=i<this.count);
    poseSuspension(G.world,this,dt);
    body.localToWorld(beam.position.copy(this.beamOffset));
    if(this.riding){
      this.camD=this.chase.update(G.world,G.camera,G.player,this,dt);
      group.visible=this.camD>1.8;
      beam.intensity=group.visible && G.sky.night>.15?115:0;
    }
  }
  update(dt){
    if(!dt){this.engine?.setVolume(0);return;}
    const P=G.player,I=G.input;
    const act=I.fieldKeys && !P.dead && !G.buildings.ghost;
    if(act && I.hit('KeyR')){
      if(this.riding) this.exit();
      else if(!P.boarding && this.nearby) this.board();
      else {
        const message = toggleBoard(P, G.world, G.water?.level);
        if (message) G.ui.toast(message);
        else warn('로버까지 '+Math.round(dist(P.p,this.p))+'m · T로 차량 회수');
      }
    }
    const area=fieldAt(this.p);
    this.body.gravity=area?.gravity??1;
    if(this.riding) this.drive(dt,area);
    else {
      this.v.x=this.v.z=0;
      moveBody(G.world,this.body,dt);
    }
    if(act && I.hit('KeyX')) this.relay();
    const light=G.world.skyAt(Math.floor(this.p.x),Math.floor(this.p.y+2),Math.floor(this.p.z))/15;
    const charge=dist(this.p,HOME)<8?14:Math.max(0,1-G.sky.night*3)*light*(this.progress===3?1.8:.6);
    this.battery=Math.min(100,this.battery+(charge+(area?.charge||0))*dt);
    for(const s of [...this.sites,this.dock,...this.relays]){
      const m=s.mesh;
      m.visible=!(s.bit&this.delivered || s.bit&this.cargo);
      if(!m.visible) continue;
      const y=G.world.floorY(s.x,s.z)+1;
      m.position.set(near(s.x,P.p.x),surfaceY(G.world,s.x,y+1,s.z)??y,near(s.z,P.p.z));
    }
    if(this.riding) this.survey(dt);
    this.pose(dt);
    if(!this.riding && this.p.y!==this.obstacle.y) this.park();
  }
}
