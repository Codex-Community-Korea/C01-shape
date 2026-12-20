// Field repair and vertical take-off use the recovered flight mesh. The
// contact grid stays anchored at the landing site while the ship is airborne.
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
    this.endTime=kind==='repair'?2.9:4.25;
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
      onDone?.();
      if(!p.updateCamera)return;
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
      this.endTime+=2.6;
    }
    this.lights=borrowLights(p,kind);
    this.lights?.aim(this.ship.position);
  }
  beginRepair(scene){
    const part=G.flight.part;
    const side=part==='left'?-1:part==='right'?1:0;
    this.side=side;
    const local=vec(side*.92,.4,part==='engine'?2.5:side ? .6 : -.3);
    this.seam=this.ship.localToWorld(local);
    // Find the top skin of the actual spacecraft, including low-profile wings.
    const cast=new T.Raycaster(this.seam.clone().addScaledVector(up,6),vec(0,-1,0));
    this.ship.updateMatrixWorld(true);
    const hit=cast.intersectObject(G.recovery.rig,true)[0];
    if(hit)this.seam.copy(hit.point);
    if(cut(5)){
      // Keep the molten bead on the same tangent as the sampled hull.
      const normal=hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld)??up.clone();
      if(normal.y<0)normal.negate();
      this.jig=new T.Group();
      this.jig.position.copy(this.seam).addScaledVector(normal,.04);
      this.jig.quaternion.setFromUnitVectors(up,normal);
      scene.add(this.jig);
      const ring=new T.RingGeometry(.59,.625,64).rotateX(-Math.PI/2);
      this.gauge=new T.Mesh(ring,new T.MeshBasicMaterial({color:0x70e2ff,side:T.DoubleSide,
        transparent:true,opacity:.86,depthWrite:false}));
      this.jig.add(this.gauge);
      this.bead=[];
      for(let i=0;i<19;i++){
        const spot=new T.Mesh(new T.SphereGeometry(.05,8,6),new T.MeshBasicMaterial());
        spot.position.set((i/18-.5)*.92,.016,.048*Math.sin(i*1.5));
        spot.scale.set(1.1,.44,1);
        this.jig.add(spot);this.bead.push(spot);
      }
    }
    this.arc=glowSprite('#d8f2ff',1.65);
    this.beam=new T.Mesh(new T.CylinderGeometry(.009,.026,1,6),
      curveMaterial(new T.MeshBasicMaterial({color:0x8cdfff,transparent:true,opacity:.77,depthWrite:false})));
    scene.add(this.arc,this.beam);
    this.loop=G.audio.loop('drill',{volume:0,pitch:1.25});
    this.spark=0;
    const task=side?'규사로 날개 단열재 복구':part==='engine'?'철광석을 녹여 노즐 용접':'레골리스로 내열층 복구';
    G.ui.cineText(diagnosis().label+' 수리','LUMI　/　'+task);
  }
  weld(dt){
    const t=this.t,cam=G.camera,p=G.player;
    const k=ease(t,.32,2.1),out=ease(t,1.8,2.9);
    const sign=this.side===1?-1:1;
    const tip=this.seam.clone().add(vec(.64*(k-.5),.05,.12*Math.sin(8*k)));
    if(this.jig){
      const progress=ease(t,.32,1.83);
      const done=ease(t,1.78,2.28);
      tip.set((progress-.5)*.92,.022,.048*Math.sin(27*progress)).applyQuaternion(this.jig.quaternion).add(this.jig.position);
      this.gauge.geometry.setDrawRange(0,Math.ceil(64*progress)*6);
      this.gauge.scale.setScalar(1+.9*done);
      this.gauge.material.opacity=.87*(1-done);
      this.gauge.material.color.set(t<1.79?0x83ecff:0x54ffb9);
      this.bead.forEach((spot,i)=>{
        const age=progress-i/18;
        spot.visible=age>=0;
        const heat=(1-ease(age,0,.35))*(1-done);
        spot.material.color.setRGB(.24+heat*4,.29+heat*1.4,.32+heat*.18);
      });
    }
    const drone=p.drone.group;
    drone.visible=true;
    drone.position.copy(tip).add(vec(-.83-out*1.4,1.18+.17*Math.sin(5*t)+out,sign*(.68+out)));
    drone.lookAt(tip);p.drone.anim(dt,{t,talking:false,alert:false});
    this.beam.position.lerpVectors(tip,drone.position,.5);
    this.beam.scale.y=tip.distanceTo(drone.position);
    this.beam.quaternion.setFromUnitVectors(up,drone.position.clone().sub(tip).normalize());
    const hot=ease(t,.3,.5)*(1-ease(t,1.92,2.14))*(.84+.16*Math.sin(t*68));
    this.arc.position.copy(tip);this.arc.material.opacity=hot;
    this.beam.visible=hot>.08;
    if(this.lights){
      this.lights.hot.position.copy(tip).y+=.26;
      this.lights.hot.intensity=hot*6;
    }
    this.loop.setVolume(hot*.26);
    this.spark+=dt*hot*48;
    while(this.spark>=1){
      G.fx.sparks(tip.x,tip.y,tip.z,[4,1.6,.35],2,3.4);
      this.spark--;
    }
    if(t>=1.79&&!this.patched){
      this.patched=true;
      this.wreck.model.parts.service();
      G.audio.play('build',{volume:.7});
      if(this.jig){
        G.fx.sparks(tip.x,tip.y,tip.z,[1,3,2.2],14,2.5);
        G.ui.cineText(diagnosis().label+' 복구 완료','LUMI　/　추진기 정상 · 출격 준비 완료');
      }
    }
    cam.position.copy(this.seam).add(vec(3.7+out*3,2.95+out*1.1,sign*(4.5+t*.44+out*2.2)));
    cam.lookAt(this.seam.clone().lerp(this.base,.26+out*.6).addScaledVector(up,.27));
    cam.fov=46+out*5;
    if(this.jig){
      const close=ease(t,0,.5)*(1-ease(t,1.76,2.73));
      cam.position.lerp(this.seam.clone().add(vec(1.95-.6*k,2.38,sign*(2.25+.45*k))),close);
      cam.lookAt(this.seam.clone().lerp(this.base,out*.7).addScaledVector(up,.31));
      cam.fov=44+out*7;
    }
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
      const glow=glowSprite('#9bddff',r*5);
      root.add(glow);
      return root;
    });
    this.loop=G.audio.loop('rocket',{volume:0,pitch:.68});
    this.dust=0;
    G.ui.cineText(callsign()+' 수직 이륙','궤도 탈출　/　붉은 협곡');
  }
  climb(dt){
    const t=this.t-(this.boarding?2.6:0),cam=G.camera,pos=this.ship.position;
    const lift=Math.max(0,t-.48),climb=Math.max(0,t-2.26);
    const rise=ease(t,1.02,2.63),follow=ease(t,1.8,3.85);
    // Lift the tail clear of the ground before rotating -Z onto world +Y.
    // The chase camera stays above the pad until the full plume fits below.
    const burn=ease(t,.12,1.18)*(.28+.72*rise);
    pos.copy(this.base);
    pos.y+=3.8*lift**2+4.1*climb**3;
    this.ship.rotation.set(Math.PI/2*rise,Math.PI/2,0,'YXZ');
    this.ship.quaternion.slerp(this.body.quaternion,1-ease(t,.18,1.02));
    this.loop.setPitch(.62+.53*burn+.48*rise);
    this.loop.setVolume(.12+.66*burn);
    for(const tail of this.tails){
      tail.visible=burn>.04;
      tail.scale.z=tail.scale.x*(.05+burn*(.45+.86*rise+.033*Math.sin(t*61)));
      tail.userData.drive.power.value=burn;
      tail.userData.drive.clock.value=t;
    }
    if(this.lights){
      this.ship.localToWorld(this.lights.hot.position.set(0,0,4.8));
      this.lights.hot.intensity=burn*60;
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
    if(!this.lifted&&lift>0){this.lifted=true;G.audio.play('whoosh',{pitch:.68});}
    const rear=vec(0,3.4,14.2).applyQuaternion(this.ship.quaternion);
    cam.position.copy(pos).add(vec(6+t*1.42,5.35-lift*1.65,-12.4).lerp(rear,follow));
    cam.position.y+=.028*burn*Math.sin(t*47);
    cam.lookAt(pos.clone().add(vec(-.7,1.06*rise,0)));
    cam.fov=48+14*rise;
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
    else if(this.boarding&&this.t<2.6)this.boarding.update(this.t,dt,G.camera);
    else {this.boarding?.dispose();this.climb(dt);}
    this.collars.update(this.kind!=='repair' || this.patched);
    this.lights?.aim(this.ship.position);
    G.camera.updateProjectionMatrix();
    G.post.u.uFade.value=Math.max(1-ease(this.t,0,.24),ease(this.t,this.endTime-.34,this.endTime));
    return false;
  }
  finish(){
    this.lights?.restore();
    this.lights=null;
    this.boarding?.dispose();
    G.recovery.seat(false);
    this.loop.stop(.12);
    this.body.add(G.recovery.rig,this.collars.mounts);
    this.collars.update(true);
    this.wreck.hidden=false;this.wreck.model.group.visible=true;
    if(this.kind==='repair')resampleHull(this.wreck,true);
    for(const obj of [this.ship,this.arc,this.beam,this.jig]){
      if(!obj)continue;
      obj.removeFromParent();
      obj.traverse(o=>{if(o.isMesh)o.geometry.dispose();o.material?.dispose();o.dispose?.();});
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
