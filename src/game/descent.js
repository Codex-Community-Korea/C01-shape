// Impact and re-entry share one ship-local roll, damage direction and velocity.
// Integrate backwards to a fixed landing footprint, then brake on the ground.
import * as T from 'three';
import { PHYSICS_STEP as STEP, CURVE, clamp, lerp, near, rand, smooth } from '../core/constants.js';
import { G } from '../core/state.js';
import { curveU, curveMaterial } from '../render/curve.js';
import { glowSprite } from '../render/characters.js';
import { callsign, damageNames, resampleHull } from './recovery.js';

import { cutLine } from '../orbit/damage.mjs';
import jets from '../orbit/engines.json';
import { Egress } from './egress.js';
import { cut } from '../cuts.js';
import { Cuttings } from '../render/cuttings.js';
import { HIT,STOP,touchdown,landingTelemetry } from './touchdown.js';
import { groundContact } from './ground-contact.js';
const ease=(t,a,b)=>smooth(clamp((t-a)/(b-a),0,1));
const vec=(...p)=>new T.Vector3(...p);
export function descentPath(f,data=landingTelemetry(f)){
  const {x,z,dx,dz}=touchdown(f,data);
  const entry=vec(x,-28-Math.min(data.shipSpeed*.025,6),z);
  const path=[vec(dx,0,dz)];
  for(let i=0;i<Math.round(HIT/STEP);i++){
    const prev=path[i], next=prev.clone().addScaledVector(entry,-STEP);
    // Emergency braking flares the nose and arrests some vertical speed.
    next.y=prev.y-entry.y*STEP*(.44+.56*ease(i*STEP,0,.86));
    path.push(next);
    entry.y+=STEP*(3.71-.09*Math.abs(entry.y));
    entry.x*=1+.022*STEP;
  }
  return path.reverse();
}

// The orbit renderer uses a flat metric world. The surface scales the rig
// and bends its vertices by distance from the eye. Match every projected
// hull point on frame zero, then introduce curvature during the pullback.
class Arrival {
  constructor(pose,ship,start,repeat){
    this.start=start;
    this.duration=repeat?1.08:2.15;
    this.offset=pose.offset.clone().multiply(ship.scale);
    this.radius=Math.hypot(this.offset.x,this.offset.z);
    this.yaw=Math.atan2(this.offset.x,this.offset.z);
    this.attitude=pose.attitude;
    this.rotation=pose.rotation;
    this.fov=pose.fov;
  }
  align(ship,t){
    this.mix=ease(t,this.start,this.start+this.duration);
    // Interpolate a fixed change of basis, never the continuously spinning
    // ship quaternion, whose shortest arc can change sign mid-turn.
    this.correction??=ship.quaternion.clone().invert().premultiply(this.attitude);
    ship.quaternion.premultiply(this.correction.clone().slerp(identity,this.mix));
  }
  frame(cam,pos,curve){
    const k=this.mix,end=vec().subVectors(cam.position,pos);
    const turn=Math.atan2(end.x,end.z)-this.yaw;
    const yaw=this.yaw+k*Math.atan2(Math.sin(turn),Math.cos(turn));
    const r=lerp(this.radius,Math.hypot(end.x,end.z),k);
    const height=lerp(this.offset.y,end.y,k);
    // Carry the original off-centre aim and roll around the arc. Match the
    // moving chase camera's exact target at the far end, including shake.
    const out=cam.quaternion.clone();
    cam.lookAt(pos.x,pos.y-curve*(end.x**2+end.z**2),pos.z);
    out.premultiply(cam.quaternion.clone().invert());
    if(!this.aim){
      cam.position.copy(pos).add(this.offset);cam.lookAt(pos);
      this.aim=cam.quaternion.clone().invert().multiply(this.rotation);
    }
    cam.position.set(pos.x+r*Math.sin(yaw),pos.y+height,pos.z+r*Math.cos(yaw));
    cam.lookAt(pos.x,pos.y-curve*r*r,pos.z);
    cam.quaternion.multiply(this.aim.clone().slerp(out,k));
    cam.fov=lerp(this.fov,cam.fov,k);
  }
}
const identity=new T.Quaternion();

// A strip of ionized air left behind the impact point. Sample in seconds,
// not frames, so a 30 Hz camera sees the same wake as a 120 Hz camera.
class PlasmaWake {
  constructor(scene){
    this.history=[];
    const geo=new T.PlaneGeometry(1,1,4,32);
    const attr=geo.attributes.position;
    attr.setUsage(T.DynamicDrawUsage);
    const tint=new T.BufferAttribute(new Float32Array(attr.count*3),3);
    for(let row=0;row<=32;row++) for(let j=0;j<5;j++){
      const age=row/32;
      const power=(1-age)**1.8*[0,.23,1,.23,0][j];
      tint.setXYZ(row*5+j,4*power,(1.55-1.35*age)*power,.39*power*(1-age));
    }
    geo.setAttribute('color',tint);
    const mat=curveMaterial(new T.MeshBasicMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,
      depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
    mat.forceSinglePass=true;
    this.mesh=new T.Mesh(geo,mat);
    this.mesh.frustumCulled=false;this.mesh.visible=false;
    scene.add(this.mesh);
  }
  update(t,tip,heat){
    const a=this.history;
    a.unshift({t,tip});
    while(a.length>2 && a.at(-2).t<t-.54)a.pop();
    if(a.length<2)return;
    const attr=this.mesh.geometry.attributes.position;
    const center=vec(),edge=vec(),view=vec(),delta=vec();
    let k=1;
    for(let row=0;row<=32;row++){
      const age=row/32,when=t-.54*age;
      while(k+1<a.length && a[k].t>when)k++;
      const p=a[k-1],q=a[k];
      center.copy(p.tip).lerp(q.tip,clamp((p.t-when)/Math.max(.0001,p.t-q.t),0,1));
      center.y+=age*.85;
      center.z+=.18*age*Math.sin(17*t-8*age);
      view.subVectors(center,G.camera.position);
      delta.subVectors(p.tip,q.tip);
      edge.crossVectors(view,delta).normalize().multiplyScalar(.13+.26*Math.sin(age*3.4)**2+.13*heat);
      for(let j=0;j<5;j++){
        const side=j-2;
        attr.setXYZ(row*5+j,center.x+edge.x*side,center.y+edge.y*side,center.z+edge.z*side);
      }
    }
    attr.needsUpdate=true;
    this.mesh.visible=true;
    this.mesh.material.opacity=heat;
  }
  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();this.mesh.material.dispose();
  }
}

export class Descent {
  constructor(scene,onDone,report,repeat){
    this.kind='intro';this.t=repeat?8:0;this.onDone=onDone;
    this.holdPilot=true;
    this.endTime=repeat?18.75:22.55;
    G.player.model.group.visible=false;
    G.player.drone.group.visible=false;
    const data=this.telemetry=landingTelemetry(report);
    this.report=report;this.path=descentPath(report,data);
    this.survey=report.mission==='survey'&&!repeat;
    this.axis=touchdown(report,data);
    this.side=this.axis.side;
    this.wreck=G.buildings.get('wreck');
    this.wreck.hidden=true;G.player.hidden=true;
    this.body=this.wreck.model.parts.body;
    this.wreck.model.parts.align(data.direction===report.direction?report:{...report,direction:data.direction});
    this.ship=new T.Group();this.ship.scale.copy(this.body.scale);
    this.ship.add(G.recovery.rig);
    G.recovery.seat(true);
    this.wake=new PlasmaWake(scene);
    this.fire=glowSprite('#ff882c',5.4);
    // An extra PointLight would change every lit program key when the
    // flight rig is removed. Keep the heat on the damaged spar itself.
    this.ship.add(this.fire);
    scene.add(this.ship);
    // Keep the leak and the later blowout on the same surviving spar or nozzle.
    const ix=G.recovery.ix??report.shipIndex??1,wing=report.part==='left'?-1:report.part==='right'?1:0;
    if(report.part==='engine'){
      const offset=this.survey?data.direction[0]:0;
      const [x,y,z,r]=jets[ix].reduce((a,b)=>Math.abs(a[0]-offset)<=Math.abs(b[0]-offset)?a:b);
      this.fire.position.set(x,y+.85*r,z);
    }else this.fire.position.set(wing*cutLine[ix],wing ? .12 : .68,1.13);
    this.failureSide=this.survey?-this.side:wing||Math.sign(this.fire.position.x)||Math.sign(data.direction[0])||1;
    this.ruptureAt=repeat?9.18:5.42;
    this.motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.spin=Number.isFinite(report.spin)?report.spin:0;
    this.roll=Number.isFinite(report.roll)?report.roll:data.direction[0]*.66;
    this.startFov=G.camera.fov;
    this.continuous=this.survey||cut(11);
    const pose=this.continuous&&!repeat?G.entryCamera:null;
    this.incoming=pose?new Arrival(pose,this.ship,this.t,repeat):null;
    G.entryCamera=null;
    G.walkCamera=null;
    G.post.u.uFlash.value=0;
    this.emit=0;this.dust=0;this.puff=0;
    this.brake=0;
    if(cut(2)){
      this.scrape=new Cuttings(scene,168);
      this.contacts=0;
    }
    this.warned=repeat;this.low=false;this.repeat=repeat;
    this.wind=G.audio.loop('reentry',{volume:.12});
    G.audio.setMusic('danger');
    G.post.u.uLetter.value=1;
    G.post.u.uFade.value=0;
    G.ui.cineEl.classList.add('departure');
    G.ui.cineText(repeat?'비상 재진입':callsign()+'　/　화성 대기권',
      damageNames[report.part]+' 손상　·　충돌 속도 '+Math.round(data.speed)+' m/s');
  }
  trail(dt,heat){
    const tip=this.fire.getWorldPosition(vec());
    const reduced=this.motion?.matches,low=(G.renderTier??G.settings.quality)==='low';
    const rate=low||reduced ? .56 : 1;
    this.fire.material.color.setRGB(1.2+.52*heat,.26+.15*heat,.042);
    this.fire.material.opacity=heat*.65;
    this.emit+=dt*(42+82*heat)*rate;
    this.puff+=dt*55*rate;
    // Interpolate between emitters so a slow frame does not leave isolated clumps.
    const from=this.lastFire??tip;
    while(this.emit>=1){
      const p=from.clone().lerp(tip,Math.random());
      G.particles.emit({x:p.x+rand(-.4,.4),y:p.y+rand(-.28,.28),z:p.z+rand(-.4,.4),
        vx:rand(1,7),vy:rand(1,4),vz:rand(-1,1),life:rand(.33,.68),size:rand(.2,1.6)*heat,size1:.07,
        color:[3,1.45,.36],color1:[1,.12,.02],drag:1.2});
      this.emit--;
    }
    while(this.puff>=1){
      const p=from.clone().lerp(tip,Math.random());
      G.particles.emit({x:p.x+.3,y:p.y+.35,z:p.z,vx:rand(2,6),vy:rand(1,3),vz:rand(-2.3,2.3),
        life:3.1,size:2.1,size1:8.9,color:[.053,.034,.035],color1:[.37,.25,.19],additive:false,alpha:.82,drag:.7});
      this.puff--;
    }
    this.lastFire=tip;
    // The escaping fuel pulses at the failed pod. Hot chips separate from
    // it carrying some of the ship's velocity and fall into the slipstream.
    const wing=this.report.part==='left'?-1:this.report.part==='right'?1:0;
    const beat=wing?1.73:this.report.part==='engine'?.82:2.18;
    const pulse=(this.t+.003*this.telemetry.speed)%beat;
    if(pulse<.19&&!reduced){
      const count=dt*195*rate;
      this.chips=(this.chips||0)+count;
      while(this.chips>=1){
        this.chips--;
        const flare=!wing&&this.report.part==='engine';
        G.particles.emit({x:tip.x,y:tip.y,z:tip.z,
          vx:rand(-13,3),vy:rand(-16,0),vz:rand(-5,5)-wing*5,
          gravity:3.71,drag:1.3,life:rand(.7,1.7),size:rand(.12,.38),size1:.026,
          color:flare?[1.6,2.5,4.5]:[4,2.4,.68],color1:[1.4,.23,.08]});
      }
    }
  }
  rupture(){
    const p=this.lastFire,quiet=this.motion?.matches,low=(G.renderTier??G.settings.quality)==='low';
    // The exhaust ignites at the leak. Hot metal keeps part of the inbound
    // velocity while the slower cloud opens up behind the falling ship.
    const k=Math.floor(this.t/STEP);
    const drift=vec().subVectors(this.path[k+1],this.path[k]).multiplyScalar(.66/STEP);
    const normal=vec(.68*this.failureSide,.56,.63).normalize().applyQuaternion(this.ship.quaternion);
    this.releaseWing(drift,normal);
    this.scrape?.eject(p,normal,drift,quiet?6:low?15:33);
    G.fx.burst(p.x,p.y,p.z,{n:quiet?4:low?9:18,speed:10,life:.32,size:1.38,size1:3.2,
      color:[2.8,1.1,.23],color1:[.85,.14,.03],drag:2,alpha:quiet ? .28 : .63});
    G.fx.burst(p.x,p.y,p.z,{n:low||quiet?7:14,speed:6.7,life:1.7,size:1.15,size1:6.3,
      color:[.046,.029,.028],color1:[.36,.24,.19],gravity:-.8,drag:1.4,alpha:.68,additive:false});
    G.audio.play('explosion',{volume:.72,pitch:1.16});
    G.audio.play('block_break',{volume:.34,pitch:.8,pan:.26*this.failureSide});
    if(!this.repeat)G.ui.cineText(damageNames[this.report.part]+' 파열','자세 복구 실패　/　비상 착륙 준비');
  }
  releaseWing(drift,normal){
    if(!this.survey||this.shed)return;
    this.shed=true;
    const wing=G.recovery.damage.detachWing(this.failureSide);
    if(!wing)return;
    // A seek still needs the missing wing and the resulting contact grid,
    // without a free-flying duplicate or a second explosion.
    if(!drift){wing.dispose();return;}
    this.ship.parent.add(wing);
    this.fragment={wing,start:this.t,origin:wing.position.clone(),scale:wing.scale.clone(),
      rotation:wing.quaternion.clone(),v:drift.clone().addScaledVector(normal,8.5)};
  }
  tumble(){
    const {wing,start,origin,rotation,v,scale}=this.fragment;
    const t=this.t-start;
    if(t>=2.1||this.skipped){
      wing.dispose();this.fragment=null;return;
    }
    wing.position.copy(origin).addScaledVector(v,(1-Math.exp(-.42*t))/.42);
    wing.position.y-=.5*3.71*t*t;
    wing.quaternion.copy(rotation);
    wing.rotateZ(-this.failureSide*3.1*t);
    wing.rotateX(1.59*t);
    wing.scale.copy(scale).multiplyScalar(1-ease(t,1.76,2.1));
  }
  retro(dt){
    const thrust=ease(this.t,HIT-1.12,HIT-.85)*(1-ease(this.t,HIT-.24,HIT));
    if(!thrust)return;
    // The intact belly thruster fires down and forward during the flare.
    const p=this.ship.localToWorld(vec(-this.failureSide*.6,-.44,-1.54));
    const low=this.motion?.matches||(G.renderTier??G.settings.quality)==='low';
    this.brake+=dt*thrust*(low?44:91);
    while(this.brake>=1){
      this.brake--;
      G.particles.emit({x:p.x,y:p.y,z:p.z,vx:this.axis.x-13+rand(-2,2),vy:-23-rand(4,10),
        vz:this.axis.z+rand(-1,1),life:.14,size:.35,size1:.8,drag:.7,
        color:[1.3,2.4,3.1],color1:[.28,.46,.57],alpha:.68});
    }
  }
  stopReentry(){
    this.hit=true;
    this.wake.dispose();
    this.wind.stop(.14);
    this.fire.visible=false;
  }
  // Called on a fresh sequence only. A cut after touchdown must not replay
  // the explosion, impulse, damage flash or the entire chain of skid sparks.
  startAt(time){
    this.t=time;
    if(time>=this.ruptureAt){
      this.releaseWing();
      this.ruptureAt=Infinity;
    }
    if(time>0)this.warned=true;
    if(time>=8.7){
      this.low=true;
      if(time<HIT)G.ui.cineText('비상 착륙','충격에 대비하세요');
      else G.ui.cineText(null);
    }
    if(time<=HIT)return;
    this.stopReentry();
    if(time<STOP){
      const u=(time-HIT)/(STOP-HIT);
      this.contacts=Math.ceil((1-(1-u)**2)*19);
      return;
    }
    this.scrape?.dispose();
    this.scrape=null;
    G.post.u.uFlash.value=0;
    G.fx.shake=0;
  }
  strike(x,y,z){
    this.stopReentry();
    const force=Math.min(12,3+this.telemetry.speed/28);
    G.rigid.chunks(x,y+1,z,[.24,.14,.1],23,{speed:force,hot:true});
    G.rigid.impulse(x,y,z-this.telemetry.normalX,7,force);
    if(this.survey){
      // Ground contact shoves regolith out of the trench. The fuel already
      // ignited in flight, so there is no second fireball or screen flash.
      G.fx.burst(x,y+.2,z,{n:this.motion?.matches?12:35,speed:9,life:1.5,size:.74,size1:4.2,
        color:[.66,.31,.15],color1:[.4,.22,.16],gravity:3.71,drag:1.25,alpha:.62,additive:false,up:true});
    }else{
      G.fx.explosion(x,y+.95,z,1.55,{ring:false,dust:[.59,.32,.19]});
      G.post.u.uFlash.value=.78;
      G.fx.shake=1.5;
    }
    G.audio.play('meteor_impact',{volume:.92});
    G.audio.play('land',{volume:.9,pitch:.53});
    G.ui.cineText(null);
  }
  skid(dt,u,y){
    const side=this.side,pos=this.ship.position;
    // The skid crosses from the raised plain into the wreck's lower trench.
    const contactY=(x,z)=>(groundContact(G.world,x,y+1.6,z)??y)+.18;
    // Space the contacts along the braking path, even on a slow frame.
    const travel=1-(1-u)**2;
    while(this.contacts<=travel*19){
      const i=this.contacts++,s=i/19;
      const wing=i%4!==1,sign=wing?side:-side;
      const x=pos.x+2.8+(s-travel)*-this.path.at(-1).x;
      const z=pos.z+(travel-s)*this.path.at(-1).z+sign*(wing?1.58:.78);
      const point=vec(x,contactY(x,z),z);
      const speed=1-.69*s;
      this.scrape.spray(point,vec(.46,.29,sign*.66),i===0?31:9,14*speed,true);
      for(let j=0;j<6;j++){
        const width=1+.35*Math.sin(i*3.1+j*2.55);
        const dustX=x-.27*j;
        G.particles.emit({x:dustX,y:j===0?point.y:contactY(dustX,z),z,
          vx:(j-2)*1.55,vy:(1.2+j*.85)*speed*width,vz:sign*(2+7*speed)*width,
          gravity:2.5,drag:1.24,life:1.15+.19*j,size:.48,size1:width*(2.6+2.8*speed),
          color:[.77,.321,.12],color1:[.4,.213,.146],alpha:.54,additive:false});
      }
    }
    this.scrape.update(dt,pos);
  }
  settle(){
    this.body.add(G.recovery.rig);
    this.ship.removeFromParent();
    this.fire.material.dispose();
    this.wreck.hidden=false;
    this.wreck.model.group.visible=true;
    if(resampleHull(this.wreck) && G.rally)G.rally.save();
    this.settled=true;
    // The hatch motor is already audible as the last sparks die away.
    if(!this.survey&&!this.skipped)G.audio.play('power_down',{volume:.65});
  }
  inspect(elapsed){
    // The pilot's lamp is idle until control returns. Let LUMI aim it at
    // the actual failed spar or nozzle while the pilot clears the hatch.
    const {lamp,drone}=G.player;
    const power=ease(elapsed,1.2,1.78)*(1-ease(elapsed,this.exit.off,this.exit.touch));
    if(!power)return;
    this.lampState??={angle:lamp.angle,intensity:lamp.intensity,
      origin:lamp.position.clone(),target:lamp.target.position.clone()};
    lamp.position.copy(drone.group.position);
    this.body.localToWorld(lamp.target.position.copy(this.fire.position));
    const distance=lamp.position.distanceTo(lamp.target.position);
    lamp.angle=Math.atan2(1.28,Math.max(distance,2));
    lamp.intensity=power*12*distance;
  }
  restoreLamp(){
    if(!this.lampState)return;
    const {angle,intensity,origin,target}=this.lampState,lamp=G.player.lamp;
    lamp.angle=angle;lamp.intensity=intensity;
    lamp.position.copy(origin);lamp.target.position.copy(target);
    this.lampState=null;
  }
  shiftOrigin(dy){
    // Spawn clearance belongs to the physics capsule. Moving the root by
    // itself would lift both planted boots and the torso off the terrain.
    const {group,joints,parts}=G.player.model;
    group.position.y+=dy;
    joints.hips.position.y-=dy;
    parts.torso.position.y-=dy;
  }
  update(dt){
    const t=this.t,cam=G.camera,P=G.post.u,f=this.report;
    if(this.skipped&&!this.hit)this.startAt(t);
    if(this.fragment)this.tumble();
    const w=this.wreck,p=G.player.p;
    const x=near(w.cx,p.x),z=near(w.cz,p.z),y=w.y;
    const u=clamp((t-HIT)/(STOP-HIT),0,1);
    const pos=this.ship.position;
    const heading=this.survey?Math.atan2(this.axis.z,-this.axis.x):Math.atan2(this.telemetry.velocityX*.042,20);
    if(t<HIT){
      const k=t/STEP,i=Math.floor(k);
      pos.copy(this.path[i]).lerp(this.path[i+1],k-i);
    }else{
      pos.copy(this.path.at(-1)).multiplyScalar((1-u)**2);
      pos.y=Math.abs(Math.sin(u*Math.PI*2))*.55*(1-u)**2;
    }
    pos.add(this.body.position);pos.x+=x;pos.y+=y;pos.z+=z;
    const bank=this.roll+this.spin*(1-Math.exp(-t*.93))/.93;
    const upright=Math.round((this.roll+this.spin/.93)/(2*Math.PI))*2*Math.PI;
    const roll=lerp(bank,upright,ease(t,.45,8));
    const pitch=.27+.47*ease(t,3,9)-.71*ease(t,HIT-1,HIT);
    const list=roll+.21*Math.sin(t*2.8)+this.telemetry.direction[0]*.42;
    const lean=this.survey?lerp(list,upright+this.side*.28,ease(t,HIT-1.4,HIT)):list;
    this.ship.rotation.set(-pitch,Math.PI/2+heading,lean,'YXZ');
    this.ship.quaternion.slerp(this.body.quaternion,ease(t,HIT-.4,STOP));
    if(this.incoming){
      this.incoming.align(this.ship,t);
      if(this.incoming.mix===1)this.incoming=null;
    }
    if(this.scrape&&t>=HIT&&t<STOP){
      const slip=this.side*Math.sin(Math.PI*u)*(1-u);
      this.ship.rotateY(-.33*slip);
      this.ship.rotateZ(.21*slip*Math.sin(3.2*Math.PI*u));
    }
    const ground=this.continuous?ease(t,7.4,10.38):Number(t>=8.58);
    const entry=ease(t,0,5);
    curveU.uCurve.value=lerp(.010,CURVE,ease(t,3,10));
    if(this.incoming)curveU.uCurve.value*=this.incoming.mix;
    G.sky.u.uEntry.value=1-ease(t,6.6,10.4);
    G.sky.u.uDrop.value=t;
    P.uFade.value=this.continuous||this.repeat?0:.94*(1-ease(Math.abs(t-8.58),.02,.17));
    if(t<HIT){
      const heat=.52+.46*Math.sin(Math.PI*t/HIT);
      const age=t-this.ruptureAt;
      // Rotate the hull around its centre, never shift its trajectory or the
      // viewer. Dampen the recoil completely before the ground camera settles.
      if(!this.motion?.matches&&age>0&&age<1.18){
        const kick=Math.exp(-2.9*age)*Math.sin(11*age)*(1-ease(age,.72,1.18));
        this.ship.rotateZ(this.failureSide*.23*kick);
        this.ship.rotateX(-.104*kick);
      }
      this.trail(dt,heat);
      if(this.survey)this.retro(dt);
      if(age>=0&&age<1.18){
        if(!this.ruptured){this.ruptured=true;this.rupture();}
        // A single pulse at the torn spar.
        const flare=this.motion?.matches?0:ease(age,0,.065)*(1-ease(age,.065,.34));
        this.fire.scale.setScalar(5.4+5.8*flare);
        this.fire.material.opacity+=.3*flare;
        this.fire.material.color.multiplyScalar(1+.74*flare);
      }
      this.scrape?.update(dt,pos);
      this.wind.setVolume(.18+.68*heat);
      this.wind.setPitch(.72+heat*.5+t*.04);
      if(!this.warned && t>3.4){
        this.warned=true;G.audio.play('warning');
        G.ui.cineText('추진력 상실','보조 추진기 점화　/　자세 복구 중');
        G.fx.sparks(this.lastFire.x,this.lastFire.y,this.lastFire.z,[4,1.9,.54],40,13);
      }
      if(!this.low && t>8.7){
        this.low=true;G.audio.play('warning');G.audio.play('whoosh',{pitch:.72});
        G.ui.cineText('비상 착륙','충격에 대비하세요');
      }
    }else{
      if(!this.hit)this.strike(x+this.axis.dx+(this.survey?2.8:0),y,z+this.axis.dz+(this.survey?1.58*this.side:0));
      if(!this.settled && t>=STOP)this.settle();
      if(!this.settled){
        this.fire.visible=true;
        this.fire.scale.setScalar(2.4);
        this.fire.material.opacity=.52*(1-u);
      }
      P.uFlash.value=Math.max(0,P.uFlash.value-3.4*dt);
      if(this.scrape){
        if(t>=12.55){this.scrape.dispose();this.scrape=null;}
        else this.skid(dt,u,y);
      }else this.dust+=dt*(1-u)*160;
      while(this.dust>=1){
        const side=Math.random()>.5?1:-1;
        G.particles.emit({x:pos.x+rand(-3,2),y:y+.32,z:pos.z+side*rand(.3,1.4),
          vx:rand(-8,3),vy:rand(1,5),vz:side*rand(3,12),life:rand(1,2.1),gravity:3.71,drag:1.1,
          size:.8,size1:3.3,color:[.64,.31,.16],color1:[.45,.29,.21],alpha:.68,additive:false});
        this.dust--;
      }
    }
    // Start near the failing wing. Pull out to a fixed ground camera as the
    // ship skids, so its displacement stays legible relative to the rocks.
    const side=this.survey?this.side:f.part==='left'?-1:1;
    const shake=this.motion?.matches?0:(t<HIT?.045+.07*entry:(this.survey?.115:.32)*Math.exp(-(t-HIT)*6));
    const overlook=ease(t,5.4,9.6);
    // Stay clear of the nearby hull plate throughout the skid.
    cam.position.set(lerp(pos.x+6-14*entry,x-7.7,ground),
      lerp(pos.y+7+2.1*entry+6*overlook,y+3.3,ground),
      lerp(pos.z+side*(14+1.8*entry-2*overlook),z+11.4,ground));
    cam.position.x+=shake*Math.sin(t*41);
    cam.position.y+=shake*Math.sin(t*55);
    const drop=((cam.position.x-pos.x)**2+(cam.position.z-pos.z)**2)*curveU.uCurve.value;
    cam.lookAt(pos.x-1+ground*1.3,pos.y-drop+lerp(-.72,.54,ground),pos.z);
    if(t<HIT)this.wake.update(t,this.lastFire,this.fire.material.opacity/.65);
    cam.rotateZ(.1*Math.sin(t*1.6)*(1-ground));
    cam.fov=lerp(52,lerp(35,60,ease(t,8.65,11.64)),ground);
    this.incoming?.frame(cam,pos,curveU.uCurve.value);
    cam.updateProjectionMatrix();
    const hatch=this.hatch??(this.survey?STOP+.06:12.55);
    if(t>=hatch && t<this.endTime){
      this.hatch=hatch;
      this.exit??=new Egress(this.repeat);
      const speed=this.repeat?1.48:1;
      this.endTime=hatch+this.exit.duration/speed;
      const elapsed=(t-hatch)*speed;
      const mix=this.continuous?ease(elapsed,0,hatch<12.55?1.45:1.04):1;
      const prior=mix<1?cam.position.clone():null;
      const turn=mix<1?cam.quaternion.clone():null;
      const lens=cam.fov;
      if(this.clearance)this.shiftOrigin(-this.clearance);
      this.exit.update(elapsed,dt*speed,cam);
      if(this.survey){
        if(elapsed<this.exit.touch)this.inspect(elapsed);
        else this.restoreLamp();
      }
      if(prior){
        cam.position.lerp(prior,1-mix);
        cam.quaternion.slerp(turn,1-mix);
        cam.fov=lerp(lens,cam.fov,mix);
        cam.updateProjectionMatrix();
      }
      if(this.continuous){
        const match=ease(elapsed,this.exit.duration-.53,this.exit.duration-.05);
        this.clearance=(this.exit.goal.y-G.player.model.group.position.y)*match;
        if(this.clearance)this.shiftOrigin(this.clearance);
        const settle=ease(elapsed,this.exit.touch+.34,this.exit.duration-.11);
        P.uLetter.value=1-settle;
        cam.fov=lerp(cam.fov,this.startFov,settle);cam.updateProjectionMatrix();
        if(settle>0)G.walkCamera={pos:cam.position.clone(),rot:cam.quaternion.clone(),time:0};
      }
      this.onFoot=elapsed>1.05;
      if(elapsed>this.exit.touch+.32&&!this.radio){
        this.radio=true;
        G.ui.cineText('루미',this.repeat?'비행 기록을 복구했어요. 기체를 점검할게요.':'충돌한 파편에서 생체 신호가 잡혀요. 제가 수리를 도울게요.');
      }
    }
    if(t<this.endTime)return false;
    if(this.skipped){
      // A skip can bypass the hatch entirely or interrupt the final camera turn.
      G.walkCamera=null;
      G.fx.shake=0;
      if(!this.exit)Egress.skip(this.repeat);
    }
    this.restoreLamp();
    this.exit?.dispose();
    G.recovery.seat(false);
    G.player.model.group.visible=G.player.camMode!==2;
    G.player.drone.group.visible=true;
    cam.fov=this.startFov;cam.updateProjectionMatrix();
    P.uLetter.value=0;P.uFlash.value=0;P.uFade.value=0;
    G.ui.cineText(null);
    G.ui.cineEl.classList.remove('departure');
    G.ui.cineEl.classList.add('hidden');
    curveU.uCurve.value=CURVE;
    G.player.hidden=false;
    return true;
  }
}
