import * as T from 'three';
import { G } from '../core/state.js';
import { waterDepth } from '../game/immersion.js';
import { clamp, damp, near, wdelta, wrapf } from '../core/constants.js';
import { curveMaterial } from './curve.js';

const up=new T.Vector3(0,1,0);
const capacity=144;

// The six stock ground probes remain the source of wheel height. Everything
// here follows their result, never the collision grid or saved rover pose.
export class RoverRide {
  constructor(scene,model){
    this.speed=0;this.bob=0;this.lean=0;this.marks=[];this.cursor=0;
    this.joint=new T.Vector3();this.axis=new T.Vector3();
    const cylinder=new T.CylinderGeometry(.057,.057,1,8);
    const metal=curveMaterial(new T.MeshStandardMaterial({color:0xff9b39,metalness:.54,roughness:.32}));
    for(const wheel of model.wheels){
      const piston=new T.Mesh(cylinder,metal);
      piston.userData.noContact=true;
      model.group.add(piston);wheel.piston=piston;
    }
    const tread=new T.Shape();
    tread.moveTo(-.21,-.11);tread.lineTo(0,-.035);tread.lineTo(.21,-.11);
    tread.lineTo(.21,.048);tread.lineTo(0,.125);tread.lineTo(-.21,.048);tread.closePath();
    this.tracks=new T.InstancedMesh(new T.ShapeGeometry(tread).rotateX(-Math.PI/2),
      curveMaterial(new T.MeshBasicMaterial({color:0x301e18,transparent:true,opacity:.63,
        depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),capacity);
    this.tracks.name='Rover treads';this.tracks.count=0;this.tracks.frustumCulled=false;
    this.tracks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(this.tracks);
    this.pose=new T.Object3D();
  }
  update(rover,dt){
    const {body,wheels,group}=rover.model;
    const running=rover.riding&&rover.body.grounded;
    const speed=Math.abs(rover.speed),sign=rover.speed>=0?1:-1;
    const acceleration=clamp((rover.speed-this.speed)/Math.max(dt,.001),-25,25);
    this.speed=rover.speed;
    this.bob=damp(this.bob,running?acceleration*.003:0,9,dt);
    this.lean=damp(this.lean,running?clamp(-rover.steer*rover.speed*.011,-.13,.13):0,7,dt);
    if(rover.riding){body.rotation.x+=this.bob;body.rotation.z+=this.lean;}
    const c=Math.cos(rover.yaw),s=Math.sin(rover.yaw);
    for(const w of wheels){
      const v=w.mount.position;
      const anchor=this.joint.set(Math.sign(v.x)*.77,.97,v.z+.13).applyQuaternion(body.quaternion).add(body.position);
      this.axis.subVectors(anchor,v);
      w.piston.position.lerpVectors(anchor,v,.5);
      w.piston.scale.y=this.axis.length();
      w.piston.quaternion.setFromUnitVectors(up,this.axis.normalize());
      if(!running||v.z*sign<.8||w.contact==null){
        w.lastPrint=null;continue;
      }
      const x=group.position.x+c*v.x+s*v.z,z=group.position.z-s*v.x+c*v.z;
      const old=w.lastPrint;
      const dx=old?wdelta(x,old.x):0,dz=old?wdelta(z,old.z):0;
      const d=Math.hypot(dx,dz);
      if(!old||d>2){w.lastPrint={x:wrapf(x),y:w.contact,z:wrapf(z)};continue;}
      if(d<.27||speed<.4)continue;
      const steps=Math.max(1,Math.round(d/.29)),slope=Math.atan2((w.contact-old.y)*sign,d);
      for(let j=1;j<=steps;j++){
        const f=j/steps;
        this.marks[this.cursor]={x:wrapf(old.x+dx*f),z:wrapf(old.z+dz*f),y:old.y+(w.contact-old.y)*f+.034,
          pitch:slope,yaw:rover.yaw,age:0};
        this.cursor=(this.cursor+1)%capacity;
      }
      old.x=wrapf(x);old.y=w.contact;old.z=wrapf(z);
      if(speed>2.1 && waterDepth(w.contact,G.water?.level)<=0){
        const power=Math.min(1,speed/13);
        const side=Math.sign(v.x)*(.38+Math.abs(rover.steer));
        G.particles.emit({x,y:w.contact+.13,z,vx:sign*s*power*2+c*side,vy:.62+power*1.6,vz:sign*c*power*2-s*side,
          life:.55+power*.48,size:.24+power*.18,size1:.8+power*1.32,
          color:[.78,.39,.18],color1:[.62,.4,.25],gravity:1.25,drag:1.3,alpha:.36,additive:false});
      }
    }
    let count=0,changed=false;
    for(const mark of this.marks){
      if(mark.age>=8)continue;
      mark.age+=dt;
      const index=count++,scale=clamp(8-mark.age,0,1);
      const x=near(mark.x,G.player.p.x),z=near(mark.z,G.player.p.z);
      // A planted tread stays still until it fades, changes draw slot or
      // moves to the opposite copy of the planet across a wrap seam.
      if(mark.index===index && mark.scale===scale && Math.abs(x-mark.px)<.001 && Math.abs(z-mark.pz)<.001)continue;
      mark.index=index;mark.scale=scale;mark.px=x;mark.pz=z;changed=true;
      this.pose.position.set(x,mark.y,z);
      this.pose.rotation.set(mark.pitch,mark.yaw,0,'YXZ');
      this.pose.scale.setScalar(scale);
      this.pose.updateMatrix();this.tracks.setMatrixAt(index,this.pose.matrix);
    }
    this.tracks.count=count;
    if(changed)this.tracks.instanceMatrix.needsUpdate=true;
  }
}
