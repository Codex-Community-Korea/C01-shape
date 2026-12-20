// Field repair and vertical take-off use the recovered flight mesh. The
// contact grid stays anchored at the landing site while the ship is airborne.
import { RepairJig } from './repair-jig.js';
import * as T from 'three';
import { G } from '../core/state.js';
import { CURVE, near, rand } from '../core/constants.js';
import { curveU, curveMaterial } from '../render/curve.js';
import { glowSprite } from '../render/characters.js';
import { plume, jetColors } from '../orbit/exhaust.js';
import jets from '../orbit/engines.json';
import { callsign, diagnosis, resampleHull } from './recovery.js';
import { studyOn } from '../study.js';
import { cut } from '../cuts.js';
import { Boarding } from './egress.js';
import { boardingLights, ionTrails } from './boarding-lights.js';
import { launchEngine } from '../audio/launch-engine.js';
import { sweepCamera } from './physics.js';

const ease=T.MathUtils.smoothstep;
const vec=(...a)=>new T.Vector3(...a);
const up=vec(0,1,0);
const keyOffset=vec(3,6,4);

// holdPilot suspends the normal headlamp update. Use those two lights in
// place so the surface shaders keep their point/spot counts during the cut.
function borrowLights({lamp,fill},kind){
  if(!lamp?.isSpotLight || !fill?.isPointLight)return null;
  const saved=[lamp,fill].map(l=>({light:l,color:l.color.clone(),position:l.position.clone(),
    intensity:l.intensity,distance:l.distance,decay:l.decay}));
  const target=lamp.target.position.clone(),angle=lamp.angle,penumbra=lamp.penumbra;
  lamp.color.setHex(0xffe0b8);
  lamp.intensity=110;lamp.distance=22;lamp.decay=2;
  lamp.angle=1.23;lamp.penumbra=.34;
  fill.color.setHex(kind==='repair'?0xffd1a4:0x7fcaff);
  fill.intensity=0;fill.distance=10;fill.decay=2;
  return {
    hot:fill,
    aim(pos){
      lamp.position.copy(pos).add(keyOffset);
      lamp.target.position.copy(pos);
    },
    restore(){
      for(const {light,color,position,intensity,distance,decay} of saved){
        light.color.copy(color);light.position.copy(position);
        light.intensity=intensity;light.distance=distance;light.decay=decay;
      }
      lamp.target.position.copy(target);lamp.angle=angle;lamp.penumbra=penumbra;
    }
  };
}

// The workshop pauses the next player update. Put the live suit and LUMI
// back in their field poses before a repair or launch hands off control.
function fieldView(p,cam){
  const origin=p.p.clone(),bot=p.dronePos.clone(),lamp=p.lamp.intensity;
  const eye=cam.position.clone(),rotation=cam.quaternion.clone(),fov=cam.fov;
  const pose=[];
  const keep=o=>pose.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.visible]);
  p.model.group.traverse(keep);
  p.drone.group.traverse(keep);
  return ()=>{
    for(const [o,pos,rot,scale,visible] of pose){
      o.position.copy(pos);o.quaternion.copy(rot);o.scale.copy(scale);o.visible=visible;
    }
    // Servicing a broken wing can raise the capsule onto the new deck.
    const shift=p.p.clone().sub(origin);
    p.model.group.position.add(shift);
    p.dronePos.copy(bot).add(shift);
    p.drone.group.position.copy(p.dronePos);
    p.lamp.intensity=lamp;
    cam.position.copy(eye).add(shift);
    cam.quaternion.copy(rotation);
    cam.fov=fov;cam.updateProjectionMatrix();
  };
}

export class Departure {
  constructor(scene,kind,onDone){
    this.kind=kind;this.t=0;this.holdPilot=true;
    this.endTime=kind==='repair'?20:4.25;
    this.wreck=G.buildings.get('wreck');
    this.body=this.wreck.model.parts.body;
    const w=this.wreck,p=G.player;
    this.base=vec(near(w.cx,p.p.x),w.y,near(w.cz,p.p.z)).add(this.body.position);
    this.ship=new T.Group();
    this.ship.position.copy(this.base);
    this.ship.quaternion.copy(this.body.quaternion);
    this.ship.scale.copy(this.body.scale);
    this.ship.add(G.recovery.rig);
    scene.add(this.ship);
    w.hidden=true;
    this.restoreView=fieldView(p,G.camera);
    this.onDone=()=>{
      // The callback leaves cinematic mode and clears its input. Recheck
      // the boom against the serviced hull without advancing the suit.
      onDone?.(!!this.lifted);
      // A repaired retry may have already started the boarding sequence.
      if(G.cine?.active || !p.updateCamera)return;
      p.updateCamera(0);
      p.model.group.visible=p.camMode!==2&&!p.camClose;
      const eye=p.eye,ray=p.dronePos.clone().sub(eye),distance=ray.length();
      if(distance>.001){
        ray.divideScalar(distance);
        const reach=sweepCamera(G.world,eye,ray,distance);
        if(reach<distance)p.dronePos.copy(eye).addScaledVector(ray,Math.max(0,reach-.13));
      }
      p.drone.group.position.copy(p.dronePos);
      p.drone.group.visible=p.dronePos.distanceTo(eye)>.58&&p.dronePos.distanceTo(G.camera.position)>(p.camMode===2?.8:2.2);
    };
    p.hidden=true;p.model.group.visible=p.drone.group.visible=p.outline.visible=false;
    p.stopDrill();p.jetLoop?.stop(.1);p.jetLoop=null;p.jetGlow.visible=false;
    G.post.u.uLetter.value=1;
    G.ui.cineEl.classList.add('departure');
    // Flat local space keeps the projected exhaust and ship on the same axis.
    curveU.uCurve.value=0;
    if(kind==='repair')this.beginRepair(scene);
    else {G.recovery.seat(true);this.ignite();}
    // Move the ground fittings after the weld ray has sampled the real hull.
    this.collars=w.model.parts.collars;
    this.ship.add(this.collars.mounts);
    if(kind!=='repair'&&cut(1)){
      this.boarding=new Boarding();
      this.guides=boardingLights(this.boarding);
      this.endTime+=this.boarding.duration;
    }
    this.lights=borrowLights(p,kind);
    this.lights?.aim(this.ship.position);
  }
  beginRepair(scene){
    const part=G.flight.part;
    const side=part==='left'?-1:part==='right'?1:0;
    const local=vec(side*.92,.4,part==='engine'?2.5:side ? .6 : -.3);
    this.seam=this.ship.localToWorld(local);
    // Find the top skin of the actual spacecraft, including low-profile wings.
    const cast=new T.Raycaster(this.seam.clone().addScaledVector(up,6),vec(0,-1,0));
    this.ship.updateMatrixWorld(true);
    const hit=cast.intersectObject(G.recovery.rig,true)[0];
    if(hit)this.seam.copy(hit.point);
    const normal=hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld)??up.clone();
    if(normal.y<0)normal.negate();
    normal.lerp(up,.42).normalize();
    this.jig=new T.Group();
    this.jig.position.copy(this.seam).addScaledVector(normal,.065);
    this.jig.quaternion.setFromUnitVectors(up,normal);
    scene.add(this.jig);
    this.jigWork=new RepairJig(this.jig,part,diagnosis().label);
    this.arc=glowSprite('#d8f2ff',.24);
    this.beam=new T.Mesh(new T.CylinderGeometry(.009,.026,1,6),
      curveMaterial(new T.MeshBasicMaterial({color:0x8cdfff,transparent:true,opacity:.77,depthWrite:false})));
    scene.add(this.arc,this.beam);
    this.loop=G.audio.loop('drill',{volume:0,pitch:1.25});
    this.spark=0;
    G.ui.cineText(diagnosis().label+' 수리','손상 부위 스캔 중 · 루미가 작업을 도와줍니다');
  }
  weld(dt){
    const t=this.t,cam=G.camera,p=G.player;
    const out=ease(t,17,19.8),close=ease(t,.15,1.96)*(1-out);
    const {tip,heat}=this.jigWork.update(t,dt);
    const drone=p.drone.group;
    drone.visible=true;
    const offset=vec(-1.02-out,1.02+.08*Math.sin(4*t)+out,-.66);
    drone.position.copy(tip).add(offset.applyQuaternion(this.jig.quaternion));
    drone.lookAt(tip);p.drone.anim(dt,{t,talking:false,alert:false});
    this.beam.position.lerpVectors(tip,drone.position,.5);
    this.beam.scale.y=tip.distanceTo(drone.position);
    this.beam.quaternion.setFromUnitVectors(up,drone.position.clone().sub(tip).normalize());
    const hot=heat*ease(t,.16,.4)*(.84+.16*Math.sin(t*68));
    this.arc.position.copy(tip);this.arc.material.opacity=hot*.45;
    this.beam.visible=hot>.08;
    if(this.lights){
      this.lights.hot.position.copy(tip).y+=.26;
      this.lights.hot.intensity=hot*.095;
    }
    this.loop.setVolume(hot*.26);
    this.spark+=dt*(this.jigWork.phase===3?hot*42:0);
    while(this.spark>=1){
      G.fx.sparks(tip.x,tip.y,tip.z,[4,1.6,.35],2,3.4);
      this.spark--;
    }
    if(t>=17&&!this.patched){
      this.patched=true;
      this.wreck.model.parts.service();
      G.audio.play('build',{volume:.7});
      G.fx.sparks(tip.x,tip.y,tip.z,[1,3,2.2],14,2.5);
    }
    this.jig.scale.setScalar(1-ease(t,17.25,18.1));
    this.jig.visible=t<18.1;
    const wide=this.seam.clone().add(vec(3.7+out*3,3.3+out,5+out*2));
    const slide=ease(t,7,8.5)*(1-ease(t,11.4,12.5));
    const focus=this.jig.position.clone().add(vec(.42*slide,.14,0).applyQuaternion(this.jig.quaternion));
    const range=Math.max(1.18,1.46/cam.aspect)*(1+.44*slide);
    const eye=vec(.12,1.61,.86).multiplyScalar(range).applyQuaternion(this.jig.quaternion).add(focus);
    cam.position.copy(wide).lerp(eye,close);
    cam.lookAt(this.base.clone().lerp(focus,close));
    cam.fov=49-6*close;
  }
  ignite(){
    const {ix}=G.recovery;
    // The ending preview can leave the shared rig displaying its old scar.
    this.wreck.model.parts.service();
    this.tails=jets[ix].map(([x,y,z,r])=>{
      const root=new T.Group();
      root.visible=false; // Keep the plume and glow off until climb starts the burn.
      root.scale.copy(G.recovery.rig.scale);
      root.position.set(x,y,z).multiply(root.scale);this.ship.add(root);
      plume(root,r,jetColors[ix],ix===2&&Math.abs(x)>1);
      const glow=root.userData.igniter=glowSprite('#9bddff',r*5);
      root.add(glow);
      return root;
    });
    this.jetTint=new T.Color(jetColors[ix]).lerp(new T.Color(0x9befff),.6);
    this.bells=vec();
    for(const tail of this.tails)this.bells.add(tail.position);
    this.bells.divideScalar(this.tails.length);
    this.bells.z+=.55;
    if(G.renderTier!=='low')this.trails=ionTrails(this.ship,this.tails,jets[ix],jetColors[ix]);
    this.clearance=this.launchClearance();
    this.engine=launchEngine(G);
    this.dust=0;
    G.ui.cineText(callsign()+' 수직 이륙','기지 상공　→　붉은 협곡');
  }
  // The pilot can place a workshop in front of the low, rearward launch
  // shot. Probe once, while grounded, so the camera never hunts mid-lift.
  launchClearance(){
    const aft=this.ship.localToWorld(this.bells.clone());
    aft.y=Math.max(this.wreck.y+.74,aft.y);
    const eye=vec(),ray=vec();
    for(let height=0;height<6;height+=1.5){
      eye.copy(this.base).add(vec(7.1,4.92+height,-12.4));
      const clear=[this.base,aft].every(from=>{
        ray.subVectors(eye,from);
        const distance=ray.length();
        return sweepCamera(G.world,from,ray.normalize(),distance,this.wreck)>=distance;
      });
      if(clear)return height;
    }
    return 6;
  }
  climb(dt){
    const t=this.t-(this.boarding?.duration??0),cam=G.camera,pos=this.ship.position;
    const lift=Math.max(0,t-.48);
    this.lifted=t>3.82;
    const rise=ease(t,1.02,2.63),follow=ease(t,1.8,3.85);
    // Lift the tail clear of the ground before rotating -Z onto world +Y.
    // The chase camera stays above the pad until the full plume fits below.
    const burn=ease(t,.12,1.18)*(.28+.72*rise);
    const flash=ease(t,0,.085)*(1-ease(t,.11,.57));
    const thrust=burn+.16*flash;
    pos.copy(this.base);
    pos.y+=lift**2*(3.8-1.16*ease(t,2.1,4.25));
    this.ship.rotation.set(Math.PI/2*rise,Math.PI/2,0,'YXZ');
    this.ship.quaternion.slerp(this.body.quaternion,1-ease(t,.18,1.02));
    this.engine?.climb(t);
    for(const tail of this.tails){
      tail.visible=thrust>.025;
      tail.scale.z=tail.scale.x*(.05+thrust*(.45+.86*rise+.033*Math.sin(t*61)));
      tail.userData.igniter.material.opacity=.54+.42*flash+.46*rise;
      tail.userData.drive.power.value=thrust;
      tail.userData.drive.clock.value=t;
    }
    this.trails?.(t,thrust);
    if(this.lights){
      // Reuse the pilot's point source. Its reflected light follows the
      // real launch terrain, even when the pad is sloped or excavated.
      const hot=this.lights.hot;
      this.ship.localToWorld(hot.position.copy(this.bells));
      hot.position.y=Math.max(this.wreck.y+1.08,hot.position.y);
      hot.color.copy(this.jetTint);
      hot.intensity=burn*60+flash*39+ease(t,.17,.61)*(1-ease(t,.67,1.55))*24;
    }
    this.dust+=dt*ease(t,.12,.6)*(1-ease(t,1.28,2.32))*130;
    while(this.dust>=1){
      const a=rand(0,2*Math.PI),speed=rand(3,8);
      G.particles.emit({x:pos.x+Math.cos(a)*2,y:this.wreck.y+.24,z:pos.z+Math.sin(a)*2,
        vx:Math.cos(a)*speed,vy:rand(1,3),vz:Math.sin(a)*speed,
        gravity:3.71,drag:1,life:rand(.6,1.45),size:.43,size1:3.4,
        color:[.63,.32,.17],color1:[.46,.29,.21],alpha:.54,additive:false});
      this.dust--;
    }
    const rear=vec(0,3.4,14.2).applyQuaternion(this.ship.quaternion);
    cam.position.copy(pos).add(vec(6+t*1.42,5.35-lift*1.65,-12.4).lerp(rear,follow));
    cam.position.y+=this.clearance*(1-ease(t,.66,2.18));
    cam.position.y+=.028*burn*Math.sin(t*47);
    cam.lookAt(pos.clone().add(vec(-.7,1.06*rise,0)));
    cam.fov=48+14*rise;
    // Follow -X on the surface into the flight scene's -Z axis. Keep the
    // launch circle and the base in the lower part of the last lift shot.
    const handoff=ease(t,2.58,4.23);
    if(handoff>0){
      const fit=Math.max(1,1.28/cam.aspect);
      cam.position.lerp(pos.clone().add(vec(32.4,6,21.6).multiplyScalar(fit)),handoff);
      cam.lookAt(pos.clone().add(vec(-.7*(1-handoff),1.06-12.91*handoff,0)));
      cam.fov+=3*handoff;
    }
    if(studyOn() && t<3.1){
      // Leave the ignition point in view during lift, then catch the chase
      // camera before the transfer to orbit. The flight path stays intact.
      const hold=1-ease(t,1.94,3.1);
      cam.position.lerp(this.base.clone().add(vec(8.8,5.8,-14.8)),hold);
      const aim=pos.clone().add(vec(-.7,1.06*rise,0));
      cam.lookAt(aim.lerp(this.base,.47*hold));
    }
  }
  update(dt){
    if(this.t>=this.endTime){
      this.finish();
      return true;
    }
    if(this.kind==='repair')this.weld(dt);
    else if(this.boarding&&this.t<this.boarding.duration){
      this.boarding.update(this.t,dt,G.camera);
      this.guides.update(this.t,this.lights?.hot);
      this.engine?.board(this.boarding,this.boarding.duration-this.t);
    }
    else {this.stow();this.climb(dt);}
    this.collars.update(this.kind!=='repair' || this.patched);
    this.lights?.aim(this.ship.position);
    G.camera.updateProjectionMatrix();
    G.post.u.uFade.value=Math.max(1-ease(this.t,0,.24),this.kind==='repair'?ease(this.t,this.endTime-.34,this.endTime):0);
    return false;
  }
  stow(){
    if(!this.guides)return;
    this.guides.dispose();
    this.guides=null;
    this.boarding.dispose();
  }
  finish(){
    this.jigWork?.dispose();
    this.lights?.restore();
    this.lights=null;
    this.stow();
    G.recovery.seat(false);
    this.engine?.stop();
    this.loop?.stop(.12);
    this.body.add(G.recovery.rig,this.collars.mounts);
    this.collars.update(true);
    this.wreck.hidden=false;this.wreck.model.group.visible=true;
    if(this.kind==='repair')resampleHull(this.wreck,true);
    for(const obj of [this.ship,this.arc,this.beam,this.jig]){
      if(!obj)continue;
      obj.removeFromParent();
      obj.traverse(o=>{if(o.isMesh||o.isLine)o.geometry.dispose();o.material?.dispose();o.dispose?.();});
    }
    G.player.hidden=false;
    this.restoreView();
    curveU.uCurve.value=CURVE;
    G.ui.cineText(null);
    G.ui.cineEl.classList.add('hidden');
    G.ui.cineEl.classList.remove('departure');
    G.post.u.uLetter.value=G.post.u.uFade.value=0;
  }
}
