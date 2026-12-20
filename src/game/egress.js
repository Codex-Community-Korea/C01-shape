// A single live astronaut exits the selected wreck. Attach the moving canopy
// to the actual aft edge, then restore its parent and local pose on skip too.
import * as T from 'three';
import { curveObject } from '../render/curve.js';
import { glowSprite } from '../render/characters.js';
import { G } from '../core/state.js';
import { lerp, clamp, near } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { buildingContact } from './contact-grid.js';
import { sweepCamera } from './physics.js';
import { groundContact } from './ground-contact.js';
import { findDeposit, scrapView } from './deposits.js';
import { climbPose, airPose, groundPose, ease } from './egress-motion.js';

const v=(...p)=>new T.Vector3(...p);
const GRAVITY=3.71;
const SIDE_X=-5.29, SIDE_Z=2.61, SIDE_YAW=Math.atan2(SIDE_X,SIDE_Z);
const lerpAngle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

function canopy(rig) {
  rig.updateWorldMatrix(true,true);
  const inverse=rig.matrixWorld.clone().invert();
  let lid,box,eye;
  rig.traverse(o=>{
    if(!o.isMesh||!['visor','canopy','amber'].includes(o.material?.name))return;
    const bounds=o.geometry.boundingBox||new T.Box3().setFromBufferAttribute(o.geometry.attributes.position);
    if(o.material.name==='visor'){
      eye=bounds.getCenter(v()).applyMatrix4(o.matrixWorld);
      return;
    }
    lid=o;
    box=bounds.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld));
  });
  if(!lid)return {exit:eye||rig.localToWorld(v(0,1,-.6))};
  const center=box.getCenter(v());
  const exit=eye||rig.localToWorld(v(center.x,box.max.y-.12,center.z-.45));
  const parent=lid.parent, local=lid.matrix.clone();
  const hinge=new T.Group();
  hinge.position.set(center.x,center.y+.14,box.max.z-.22);
  rig.add(hinge);
  hinge.attach(lid);
  return {lid,exit,hinge,parent,local};
}

// A translating tread with recessed grip strips, kick plates and a rail at
// each end of the sill. Retracts completely under the rim before the lid seals.
function makeStep(edge,deck) {
  const group=new T.Group();
  const metal=new T.MeshStandardMaterial({color:0x525864,roughness:.61,metalness:.58});
  const rubber=new T.MeshStandardMaterial({color:0x20252b,roughness:.88});
  const paint=new T.MeshStandardMaterial({color:0xe99241,roughness:.47,metalness:.22});
  const geometry=new T.BoxGeometry();
  function part(x,y,z,w,h,d,mat){
    const m=new T.Mesh(geometry,mat);
    m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=m.receiveShadow=true;
    group.add(m);
  }
  const len=deck.z-edge.z+.51;
  part(0,-.052,len/2-.14,1.02,.09,len,metal);
  part(0,-.002,len/2-.14,.88,.014,len-.08,rubber);
  for(let z=.03;z<len-.17;z+=.134)part(0,.006,z,.78,.014,.026,metal);
  part(0,-.041,len-.133,1.02,.076,.022,paint);
  for(const x of [-.344,.344]){
    part(x,-.116,len/2-.26,.10,.11,len+.36,rubber);
    part(x,.024,.015,.066,.049,.405,paint);
    for(const z of [-.15,.18])part(x,-.002,z,.089,.088,.059,metal);
  }
  group.position.set(edge.x,deck.y,edge.z);
  G.scene.add(curveObject(group));
  return {group,dispose(){
    group.removeFromParent();geometry.dispose();metal.dispose();rubber.dispose();paint.dispose();
  }};
}

// A skip before the hatch needs the same destination and shoulder view,
// without moving the canopy, allocating a step or replaying the exit sounds.
function endPose(s,p,w) {
  s.goal=p.p.clone();
  if(s.boarding)s.goal.set(near(w.cx+1,p.p.x),w.y+1,near(w.cz+8.5,p.p.z));
  const angles=s.repeat ? {yaw:p.yaw,pitch:p.pitch} :
    (G.raceStory&&scrapView(s.goal,findDeposit('scrap')))||{yaw:.15,pitch:-.08};
  s.facing=angles.yaw+Math.PI;
  s.view=angles;
  const {yaw,pitch}=angles;
  // The same 62 cm shoulder offset and 5.2 m spring arm as normal play.
  const forward=v(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  const shoulder=v(.62*Math.cos(yaw),1.84,-.62*Math.sin(yaw));
  if(s.repeat){
    // A parked rover can leave enough room for the pilot but force the
    // camera into their helmet as soon as normal control resumes.
    const back=forward.clone().negate();
    const framed=spot=>p.nearbyWreck(spot) && sweepCamera(G.world,shoulder.clone().add(spot),back,5.2)>=5.2;
    s.goal.copy(p.crashSpawn(near(w.cx+1,p.p.x),near(w.cz+8.5,p.p.z),framed));
  }
  s.endCam=shoulder.add(s.goal).addScaledVector(forward,-5.2);
  s.endLook=s.endCam.clone().addScaledVector(forward,5.2);
  s.botHome=s.goal.clone().add(v(-1.1*Math.cos(yaw)+.3*Math.sin(yaw),2.3,1.1*Math.sin(yaw)+.3*Math.cos(yaw)));
}

function placePilot(s,p) {
  if(s.repeat)p.spawnAt(s.goal.x,s.goal.y,s.goal.z);
  p.model.group.position.copy(p.p);
  p.bodyYaw=s.facing;
  p.model.group.rotation.set(0,s.facing,0);
  p.dronePos.copy(s.botHome);
  p.drone.group.position.copy(p.dronePos);
  p.drone.group.rotation.set(0,s.view.yaw,0);
  if(!s.boarding){
    G.camera.position.copy(s.endCam);
    G.camera.lookAt(s.endLook);
  }
}

function plan(s,p,w) {
  const exit=s.exit;
  const deckTop=(x,z)=>buildingContact(w,x,z,.21,w.y-1,w.y+6,true);
  const floor=(x,z)=>{
    // The wreck reserves a rectangular build volume. Its top is not the
    // surface of the wing and must not lengthen the astronaut's jump.
    let high=G.world.groundY(x,z)+1;
    const ix=Math.floor(x),iz=Math.floor(z);
    while(high>1){
      const id=G.world.get(ix,high-1,iz);
      if(id!==B.BARRIER&&G.world.isSolidId(id))break;
      high--;
    }
    const visible=groundContact(G.world,x,high+.58,z);
    return visible!=null && Math.abs(visible-high)<.68?visible:high;
  };
  s.floor=floor;
  const startX=exit.x-.38;
  const edgeZ=exit.z+.68;
  let height=exit.y-.21;
  for(let i=0;i<=6;i++){
    height=Math.max(height,deckTop(startX,edgeZ+.18*i)+.03);
  }
  s.edge=v(startX,height,edgeZ);
  s.deck=v(startX,height,edgeZ+.91);
  s.depart=s.deck.clone().add(v(0,0,.15));
  endPose(s,p,w);
  const d=s.goal.clone().sub(s.depart);d.y=0;
  s.yaw=Math.atan2(d.x,d.z);
  const range=Math.min(d.length()-.65,Math.max(3.8,near(w.cz,p.p.z)+7.8-s.depart.z));
  s.land=s.depart.clone().addScaledVector(d.normalize(),range);
  s.land.y=floor(s.land.x,s.land.z);
  // Solve time of flight, including the highest point on this particular
  // wing. A missing wing needs less push than an intact high engine nacelle.
  const drop=s.depart.y-s.land.y;
  let flight=(Math.sqrt(2*GRAVITY*.24)+Math.sqrt(2*GRAVITY*Math.max(.24,.24+drop)))/GRAVITY;
  for(let i=1;i<=22;i++){
    const u=i/24, a=s.depart.clone().lerp(s.land,u);
    const h=Math.max(deckTop(a.x,a.z),floor(a.x,a.z));
    if(h>a.y)flight=Math.max(flight,Math.sqrt(2*(h-a.y+.07)/(GRAVITY*u*(1-u))));
  }
  s.off=3.64;
  s.flight=clamp(flight,1.05,2.18);
  s.touch=s.off+s.flight;
  s.steps=Math.max(3,Math.ceil(s.land.distanceTo(s.goal)/.55)+1);
  s.walkTime=.34*s.steps;
  s.duration=s.touch+.34+s.walkTime+.53;
  s.facing=lerpAngle(s.yaw,s.facing,1);
}

export class Egress {
  static skip(repeat){
    const pose={repeat};
    endPose(pose,G.player,G.buildings.get('wreck'));
    placePilot(pose,G.player);
  }
  constructor(repeat=false,boarding=false){
    this.boarding=boarding;
    Object.assign(this,canopy(G.recovery.rig));
    this.repeat=repeat;
    const p=G.player;
    const wreck=G.buildings.get('wreck');
    plan(this,p,wreck);
    this.parts=wreck.model.parts;
    this.anchors=this.parts.fireAnchors;
    // The fire aft of the crew stays visible. Keep sparks out of the visor.
    this.parts.fireAnchors=this.anchors.slice(0,1);
    this.step=makeStep(this.edge,this.deck);
    this.shadow=p.shadow.visible;
    this.drill=p.model.parts.drill.visible;
    this.previouslyHeld=p.carried?.selected;
    p.carried?.update(null);
    this.toolScale=p.model.parts.drill.scale.clone();
    // Match the warm hatch light without changing the surface light count
    // on either side of the handoff, including reversed boarding.
    this.glow=glowSprite('#ffcf9c',1.65);
    this.glow.position.copy(this.exit).add(v(-.64,.32,.3));
    this.glow.visible=false;
    G.scene.add(this.glow);
    G.audio.play('power_down',{volume:.28,pitch:1.43});
    this.foot=-1;
    this.phase='hatch';
  }
  puff(a,vent){
    for(let i=0;i<10;i++){
      const radius=vent?.74:1.67;
      G.particles.emit({x:a.x,y:a.y+.023,z:a.z,vx:Math.sin(i*2.4)*radius,
        vy:vent?.38+.084*i:.39+(i%3)*.12,vz:Math.cos(i*2.4)*radius,
        color:vent?[.58,.63,.68]:[.54,.28,.14],size:.125,size1:vent?.72:.53,
        life:vent?.49:.67,alpha:vent?.22:.44,gravity:vent?0:1.9,drag:1.62,additive:false});
    }
  }
  update(t,dt,cam){
    const p=G.player,person=p.model.group;
    const lift=ease(t,.05,1.16)*(1-ease(t,3.97,5.14));
    if(this.hinge)this.hinge.rotation.x=lift*1.24;
    this.glow.visible=lift>.001;
    this.glow.material.opacity=lift*.36;
    const extend=ease(t,.59,1.47)*(1-ease(t,3.86,4.68));
    this.step.group.visible=extend>.005;
    this.step.group.scale.z=Math.max(.001,extend);
    if(t>.37&&!this.vented&&!this.boarding){
      this.vented=true;
      G.audio.play('whoosh',{pitch:1.28,volume:.26});
      this.puff(this.exit.clone().add(v(-.85,.06,-.36)),true);
    }
    person.visible=t>.18;
    if(person.visible&&!this.occupied){G.recovery.seat(false);this.occupied=true;}
    if(t<this.off){
      this.phase=t<1.1?'hatch':t<2.55?'climb':'brace';
      climbPose(p,t,dt,this);
      if(t>2.17&&!this.contact&&!this.boarding){this.contact=true; G.audio.play('step',{volume:.32,pitch:.92});}
    }else if(t<this.touch){
      this.phase='air';
      airPose(p,t,dt,this);
      if(!this.released){this.released=true; G.audio.play('whoosh',{volume:.17,pitch:.96});}
    }else{
      this.phase=t<this.touch+.49?'land':'walk';
      if(!this.landed&&!this.boarding){
        this.landed=true;
        G.audio.play('land',{volume:.49,pitch:.91});
        this.puff(this.land,false);
      }
      const index=groundPose(p,t,dt,this);
      if(index!==this.foot && index>0&&!this.boarding)G.audio.play('step',{volume:.26,pitch:1+(index%2)*.11});
      this.foot=index;
    }
    p.shadow.visible=this.landed===true;
    this.flyLumi(t,dt,p);
    this.track(t,cam,person);
  }
  flyLumi(t,dt,p){
    const bot=p.drone.group;
    const lift=ease(t,.34,1.47),clear=ease(t,.88,2.74);
    const lead=ease(t,this.off-.06,this.touch+.2),join=ease(t,this.touch+.2,this.duration-.29);
    bot.visible=t>.44;
    bot.position.copy(this.exit).add(v(-1.12,-.37+1.35*lift,-.06));
    bot.position.add(v(-.85*clear,.55*Math.sin(Math.PI*clear),.77*clear));
    // Wait for the pilot to clear the sill. Follow just behind the jump
    // instead of flying between the camera and the helmet.
    bot.position.lerp(this.depart.clone().add(v(-1.22,1.99,-1.76)),ease(t,2.19,this.off));
    bot.position.lerp(this.land.clone().add(v(-1.54,2.31,-1.58)),lead);
    bot.position.y+=1.12*Math.sin(Math.PI*lead);
    if(join>0){
      // Orbit alongside the boom. Interpolating the two world positions
      // cuts across the pilot's face when the final heading is reversed.
      const from=bot.position.clone().sub(this.land), to=this.botHome.clone().sub(this.goal);
      const radius=lerp(Math.hypot(from.x,from.z),Math.hypot(to.x,to.z),join);
      const yaw=lerpAngle(SIDE_YAW,this.view.yaw,join)
        +lerpAngle(Math.atan2(from.x,from.z)-SIDE_YAW,Math.atan2(to.x,to.z)-this.view.yaw,join);
      bot.position.x=lerp(this.land.x,this.goal.x,join)+Math.sin(yaw)*radius;
      bot.position.z=lerp(this.land.z,this.goal.z,join)+Math.cos(yaw)*radius;
      bot.position.y=lerp(bot.position.y,this.botHome.y,join);
    }
    bot.position.y+=(1-join)*.06*Math.sin(t*3.5);
    const dx=p.model.group.position.x-bot.position.x,dz=p.model.group.position.z-bot.position.z;
    bot.rotation.set(.105*Math.sin(Math.PI*lead),lerpAngle(Math.atan2(dx,dz),this.view.yaw,join),-.12*Math.sin(clear*Math.PI));
    p.drone.anim(dt,{t,talking:t>this.touch+.28,alert:false});
  }
  track(t,cam,person){
    const away=ease(t,1.26,3.49),arc=ease(t,3.3,this.touch);
    const settle=ease(t,this.touch+.34,this.duration-.11);
    const target=this.exit.clone().add(v(-.16,.27,.01));
    const focus=person.position.clone().add(v(0,1.03,0));
    target.lerp(focus,ease(t,1.12,3.13));
    target.y+=.12*Math.sin(arc*Math.PI);
    const delta=v(lerp(-3.56,SIDE_X,away),lerp(2.15,.89,away),lerp(3.09,SIDE_Z,arc));
    if(settle>0){
      // Preserve the boom length while turning into the gameplay view.
      const end=this.endCam.clone().sub(this.endLook);
      const yaw=lerpAngle(SIDE_YAW,this.view.yaw,settle);
      const radius=lerp(Math.hypot(SIDE_X,SIDE_Z),Math.hypot(end.x,end.z),settle);
      delta.set(Math.sin(yaw)*radius,lerp(delta.y,end.y,settle),Math.cos(yaw)*radius);
      target.lerp(this.endLook,settle);
    }
    cam.position.copy(target).add(delta);
    cam.lookAt(target);
    cam.fov=lerp(lerp(41,49,away),68,settle);
    cam.updateProjectionMatrix();
    G.post.u.uLetter.value=1-settle;
  }
  dispose(){
    if(this.done)return;
    this.done=true;
    if(this.lid){
      this.parent.add(this.lid);
      this.local.decompose(this.lid.position,this.lid.quaternion,this.lid.scale);
      this.hinge.removeFromParent();
    }
    this.parts.fireAnchors=this.anchors;
    this.step.dispose();
    this.glow.removeFromParent();this.glow.material.dispose();
    const p=G.player;
    p.model.parts.drill.scale.copy(this.toolScale);
    p.model.parts.drill.visible=this.drill;
    p.carried?.update(this.previouslyHeld);
    p.shadow.visible=this.shadow;
    placePilot(this,p);
  }
}

// Boarding uses the same handholds in reverse. A short pack burn lifts
// the boots to the tread. It never moves the gameplay capsule or consumes fuel.
export class Boarding extends Egress {
  constructor(){
    super(false,true);
    G.recovery.seat(false);
  }
  update(t,dt,cam){
    const clock=(this.touch+.29)*(1-clamp(t/2.6,0,1));
    super.update(clock,dt,cam);
    G.recovery.seat(!G.player.model.group.visible);
  }
  dispose(){
    if(this.done)return;
    const p=G.player,yaw=p.bodyYaw;
    super.dispose();
    p.bodyYaw=yaw;
    p.model.group.visible=p.drone.group.visible=false;
    G.recovery.seat(true);
  }
}
