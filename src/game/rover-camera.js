import { Vector3 } from 'three';
import { clamp, damp } from '../core/constants.js';
import { collides, support, sweepCamera } from './physics.js';

const boom=7.8,maxTilt=1.32;
const up=new Vector3(0,1,0);

// Overlapping height probes catch a roof, mast or rock face between
// the current and predicted rays. The sweep still sets the boom length.
function clearance(world,pivot,x,z,pitch,speed) {
  // Don't push the camera into a low overhang while driving underneath.
  if(collides(world,pivot.x,pivot.y+.14,pivot.z,.2,boom))return 0;
  // In reverse the camera gets to the obstacle ahead of the wheels.
  const radius=1.4+clamp(-speed*.045,0,.45);
  const slope=Math.max(0,-Math.tan(pitch));
  let tilt=-pitch;
  for(let d=1;d<=7;d+=1.5){
    const px=pivot.x+x*d,pz=pivot.z+z*d;
    // Test the driver's sight line first so an open canopy stays open.
    // If it meets a wall, probe higher to clear the top of a voxel stack.
    const high=Math.min(5,(d+radius)*slope+.3);
    let floor=support(world,px,pivot.y+high,pz,radius,high+.2);
    if(!Number.isFinite(floor))continue;
    if(floor>pivot.y+high && floor<pivot.y+5)
      floor=support(world,px,pivot.y+5,pz,radius,5.2);
    // A lamp head can project into the turning circle. Check above the
    // pivot so a crest below the camera cannot look like an overhang.
    const close=d===1 && collides(world,pivot.x,pivot.y+.14,pivot.z,.84,3);
    const angle=Math.atan2(floor+.25-pivot.y,close ? .3 : Math.max(.64,d-1.15));
    tilt=Math.max(tilt,angle);
  }
  return Math.min(maxTilt,tilt)+pitch;
}

// The contact body moves from voxel top to voxel top. Only the camera and
// suspension lag behind. Movement, parking, oxygen and sites use the raw pose.
export class ChaseCamera {
  constructor() {
    this.pivot = new Vector3();
    this.back = new Vector3();
    this.look = new Vector3();
    this.next = new Vector3();
    this.reset();
  }
  reset() {
    this.y = this.yaw = null;
    this.distance = boom;
    this.lift = 0;
  }
  update(world,camera,pilot,rover,dt) {
    const { pivot, back, next, look } = this;
    const y=pilot.p.y+1.65;
    const targetY=y+(rover.rideHeight??rover.p.y)-rover.p.y;
    // Keep a level horizon on steps and washboard terrain. A hard ceiling
    // still has priority over smoothing, as it does for the pilot on foot.
    if(this.y==null || Math.abs(targetY-this.y)>3)this.y=targetY;
    this.y = clamp(damp(this.y,targetY,10,dt),targetY-1.08,targetY+1.3);
    pivot.copy(pilot.p);pivot.y=this.y;
    const blocked = () => collides(world,pivot.x,pivot.y-.14,pivot.z,.14,.28);
    if(blocked()){
      pivot.y=y;
      if(blocked())pivot.y=rover.p.y+1.83;
      this.y=pivot.y;
    }
    const {yaw,pitch}=pilot, x=Math.sin(yaw),z=Math.cos(yaw);
    const lift=clearance(world,pivot,x,z,pitch,rover.speed);
    if(this.yaw==null)this.lift=lift;
    const eased=damp(this.lift,lift,lift>this.lift?17:4,dt);
    this.lift=clamp(eased,this.lift-1.35*dt,this.lift+3.2*dt);
    const angle=Math.max(-maxTilt,pitch-this.lift),pitchCos=Math.cos(angle);
    back.set(x*pitchCos,-Math.sin(angle),z*pitchCos);
    const safe=sweepCamera(world,pivot,back,boom);
    const yawRate=this.yaw==null ? 0 : clamp((yaw-this.yaw)/Math.max(dt,.001),-2,2);
    this.yaw=yaw;
    let target=safe;
    if(Math.abs(rover.speed)>1 || Math.abs(yawRate)>.12) {
      // Give the outside of a turn extra time to clear a wall.
      const lead=.12+.03*Math.abs(yawRate);
      next.copy(pivot).addScaledVector(rover.v,lead);
      next.y=pivot.y+clamp(rover.v.y*lead,-.3,.3);
      look.copy(back).applyAxisAngle(up,yawRate*lead);
      const future=sweepCamera(world,next,look,boom);
      if(future>1)target=Math.min(target,future+.12);
    }
    const approach=damp(this.distance,target,target<this.distance?17:5,dt);
    this.distance=Math.min(safe,Math.max(this.distance-16*dt,approach));
    camera.position.copy(pivot).addScaledVector(back,this.distance);
    // A smoothed distance can land between the boom's discrete samples.
    const p=camera.position;
    if(collides(world,p.x,p.y-.14,p.z,.14,.28)){
      this.distance=sweepCamera(world,pivot,back,this.distance);
      p.copy(pivot).addScaledVector(back,this.distance);
    }
    camera.lookAt(look.copy(pivot).addScaledVector(back,-2));
    return this.distance;
  }
}
