import { clamp, damp } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { TERRAIN } from '../world/smooth.js';
import { groundContact } from './ground-contact.js';
import { collides, moveBody, support } from './physics.js';
import { buildingContact } from './contact-grid.js';

const radius=.46,droop=.28;
const tread=.24,arc=radius-Math.sqrt(radius*radius-tread*tread);
const belly=[-.73,0,.73].flatMap(x=>[-1.44,0,1.44].map(z=>[x,z]));

// Measure the support a tyre radius inside the contact cylinder. A narrow
// rib can touch the nose while the wheels still stand on the lower floor.
function treadFloor(world,body,x,y,z){
  return support(world,x,y,z,body.hw-radius,body.h,body.ignore);
}

// Restrict the extra wheel reach to bare voxel steps. Keep the original
// sweep around machines, decks and props, including their fractional faces.
function bareStep(world,body,x,y,z,travel){
  if(!Number.isInteger(y) || travel>body.hw || !world.get)return false;
  const r=body.hw+travel;
  if(world.contacts)for(const b of world.contacts){
    if(b===body.ignore || b.hidden || !b.contact)continue;
    if(Number.isFinite(buildingContact(b,x,z,r,y-.002,y+body.h+body.stepHeight,true)))return false;
  }
  for(let iz=Math.floor(z-r);iz<=z+r;iz++)for(let ix=Math.floor(x-r);ix<=x+r;ix++){
    for(let iy=y-1;iy<=y;iy++){
      const id=world.get(ix,iy,iz);
      if(id!==B.AIR && (!TERRAIN[id] || id===B.FOUNDATION))return false;
    }
  }
  return true;
}

export function moveRover(world,body,dt){
  const {p,v,hw,h,grounded,stepHeight,ignore}=body;
  const {x,y,z}=p,vx=v.x,vy=v.y,vz=v.z;
  const hit=moveBody(world,body,dt);
  // Along a diagonal ridge a tyre can lose support for a fraction of a
  // step. Sweep only the blocked remainder with the tyres extended to the
  // lower floor. Keep the full headroom and charge gravity only once.
  // Keep hard landings on the regular impact path (see Expedition.drive).
  if(hit.blocked && body.step && vy<=0 && vy>=-7 &&
    (!grounded || !body.grounded) && hit.blockedHeight<=stepHeight){
    const base=support(world,p.x,p.y,p.z,hw,stepHeight,ignore);
    if(base<=p.y && p.y<base+1 && bareStep(world,body,x,base,z,Math.hypot(vx,vz)*dt)){
      const dx=v.x===0?x+vx*dt-p.x:0,dz=v.z===0?z+vz*dt-p.z:0;
      const retry={...body,p:{x:p.x,y:base,z:p.z},v:{x:dx/dt,y:0,z:dz/dt},
        h:h+p.y-base,grounded:true,gravity:0};
      const roll=moveBody(world,retry,dt);
      const landed=retry.grounded && retry.p.y===base+1 && retry.p.y<=y+stepHeight;
      if(!roll.blocked && (!roll.stepped || landed)){
        p.x=retry.p.x;p.z=retry.p.z;v.x=vx;v.z=vz;
        hit.blocked=false;hit.blockedHeight=Infinity;
        if(roll.stepped){
          if(!grounded && !hit.landed){hit.landed=true;hit.landV=v.y;}
          hit.stepped=true;p.y=retry.p.y;v.y=0;body.grounded=true;
        }else if(!retry.grounded)body.grounded=false;
      }
    }
  }
  // The X sweep alone can clip a corner while braking. Stay on the old
  // floor when moving along Z first would clear both parts of a short slide.
  if(hit.stepped && !hit.blocked && grounded && !body.grounded && p.y>y &&
    Math.hypot(p.x-x,p.z-z)<=tread && bareStep(world,body,x,y,z,tread) &&
    support(world,p.x,y,p.z,hw,.06,ignore)===y &&
    !collides(world,x,y,p.z,hw,h,ignore) && !collides(world,p.x,y,p.z,hw,h,ignore)){
    p.y=y;body.grounded=true;hit.stepped=false;
  }
  if(!hit.stepped || p.y<=y || !world.contacts?.size)return hit;
  const floor=treadFloor(world,body,x,y,z);
  if(p.y<=floor+stepHeight)return hit;
  for(const b of world.contacts){
    if(b===ignore || b.hidden || !b.contact || p.y<=b.y+stepHeight)continue;
    // Several small fittings can form a staircase up a machine in one
    // tyre diameter. Only veto a step onto that same tall structure.
    // At speed the body may step onto a rib and leave it within one
    // frame. Check the middle of that crossing with the same footprint.
    const face=buildingContact(b,p.x,p.z,hw,p.y-.002,p.y+.002,true);
    if(!Number.isFinite(face)){
      if(body.grounded || Math.hypot(p.x-x,p.z-z)<=tread)continue;
      const mid=buildingContact(b,(x+p.x)/2,(z+p.z)/2,hw,p.y-.002,p.y+.002,true);
      if(!Number.isFinite(mid))continue;
    }
    const base=Math.max(floor,b.y);
    const top=buildingContact(b,p.x,p.z,hw+radius,base+stepHeight,y+h,true);
    if(top<=base+h)continue;
    // Reuse the sweep to find the exact stop and slide along the wall.
    // Keep any reachable step beside the machine for a diagonal slide.
    const side=support(world,p.x,base+stepHeight,p.z,hw,stepHeight,b);
    p.set(x,y,z);v.set(vx,vy,vz);body.grounded=grounded;
    const retry={...body,step:side>y && side<=base+stepHeight,stepHeight:side-y};
    let stop=moveBody(world,retry,dt);
    if(retry.step && p.y>base+stepHeight){
      p.set(x,y,z);v.set(vx,vy,vz);retry.grounded=grounded;retry.step=false;
      stop=moveBody(world,retry,dt);
    }
    body.grounded=retry.grounded;
    return stop;
  }
  return hit;
}

// The step solver can reach the next voxel while the trailing axle is still
// two metres below it. Stay on the same triangle through the support change.
function terrain(world,x,y,z){
  const rock=groundContact(world,x,y+1.2,z)??groundContact(world,x,y-.08,z)??-Infinity;
  // The outer tread can reach the rounded lip of an impassable wall.
  // Keep ramps where the mesh slopes into an empty voxel.
  const step=Math.floor(y+1.18);
  return rock>step && TERRAIN[world.get(Math.floor(x),step,Math.floor(z))]?-Infinity:rock;
}

function deck(world,x,y,z,ignore,limit){
  if(!world.contacts?.size && !world.propContacts?.size)return -Infinity;
  // Stay in this column. An adjacent voxel can be a whole step higher
  // even though the rendered surface is a continuous ramp.
  const ix=Math.floor(x),iz=Math.floor(z);
  const face=support(world,clamp(x,ix+.01,ix+.99),y+1.18,clamp(z,iz+.01,iz+.99),.01,2.45,ignore);
  return face<=limit && Number.isFinite(face) && !TERRAIN[world.get(ix,Math.floor(face-.001),iz)]
    ? face : -Infinity;
}

function surface(world,x,y,z,ignore,limit){
  return Math.max(terrain(world,x,y,z),deck(world,x,y,z,ignore,limit));
}

// All suspension heights are world-space tyre contact heights. The group
// stays at the physical position so parking, boarding and saves never drift.
export function poseSuspension(world,rover,dt){
  const {p,v,model,body,riding,steer,yaw,rideFx,obstacle}=rover;
  const {wheels,body:hull,shadow}=model;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const reset=!riding || rover.lastFloor==null || dt>.2;
  const previous=reset?p.y:rover.lastFloor;
  const fall=Math.min(0,p.y-previous);
  const last=reset?p.y:rover.rideHeight+fall;
  const turn=reset?0:clamp((yaw-rover.lastYaw)/Math.max(.001,dt),-1.86,1.86);
  const airborne=riding && !body.grounded;
  const pitch0=reset?0:rover.ridePitch,roll0=reset?0:rover.rideRoll;
  const planeX=Math.sin(roll0)*Math.cos(pitch0),planeZ=-Math.sin(pitch0);
  const free=damp(last,p.y,6,dt);
  // The skid and tyres use the same reachable decks through braking,
  // parking and reboarding, even when the springs reset.
  const limit=airborne?p.y:Math.max(p.y,treadFloor(world,body,p.x,p.y,p.z)+body.stepHeight);
  let rise=0,pitch=0,roll=0;
  for(const wheel of wheels){
    const mount=wheel.mount.position;
    const dx=c*mount.x+s*mount.z,dz=c*mount.z-s*mount.x;
    const x=p.x+dx,z=p.z+dz;
    const ground=surface(world,x,p.y,z,obstacle,limit);
    wheel.mount.rotation.y=mount.z<0?steer*.36:0;
    // Sample the rolling arc inside the tread, not just the hub ray.
    const heading=yaw+wheel.mount.rotation.y;
    const hx=Math.sin(heading),hz=Math.cos(heading);
    const tx=tread*hx,tz=tread*hz;
    const front=surface(world,x-tx,p.y,z-tz,obstacle,limit);
    const rear=surface(world,x+tx,p.y,z+tz,obstacle,limit);
    const floor=Math.max(ground,front-arc,rear-arc);
    // Follow actual motion, including reversing and turning against a wall.
    // The leading axle takes the load first. Never dip towards a drop-off.
    const vx=v.x+dz*turn,vz=v.z-dx*turn;
    const lead=clamp(-(vx*s+vz*c)*mount.z/20,-1,1);
    const axle=last+planeX*mount.x+planeZ*mount.z;
    const rest=reset?(Number.isFinite(ground)?ground:p.y):Math.max(p.y-1.8,axle-droop);
    let target=airborne?free:Math.max(floor,rest);
    if(!reset && !airborne && vx*vx+vz*vz>.25){
      const px=x+vx*.065,pz=z+vz*.065;
      const ahead=terrain(world,px,p.y,pz);
      if(ahead>target)target+=Math.min(.6,(ahead-target)*(.55+.12*lead));
      // Turning in place sweeps the tyre ends sideways against the wall.
      if(Math.abs(turn)>.12){
        const rx=tread*Math.sin(heading+turn*.065),rz=tread*Math.cos(heading+turn*.065);
        const rim=Math.max(terrain(world,px-rx,p.y,pz-rz),terrain(world,px+rx,p.y,pz+rz))-arc;
        target=Math.max(target,Math.min(Math.max(floor,rest)+.35,Math.max(rim,ahead)));
      }
      // A deck has a vertical edge. The leading tread reaches it before
      // the hub, so give the strut a full stroke before that contact.
      const preview=.075+tread/Math.hypot(vx,vz);
      target=Math.max(target,deck(world,x+vx*preview,p.y,z+vz*preview,obstacle,limit));
    }
    // Keep the spring state independent of the droop stop applied below.
    const old=(wheel.springY??previous)+fall;
    const next=reset?target:clamp(damp(old,target,airborne?16:30,dt),old-10*dt,old+10*dt);
    const y=Math.max(floor,next);
    wheel.springY=y;
    wheel.contact=y-ground<=.04?ground:null;
    mount.y=radius+y-p.y;
    // Each wheel follows its own path, including a pivot with no throttle.
    wheel.roll.rotation.x+=(vx*hx+vz*hz)*dt/radius;
    const height=y-p.y;
    pitch-=mount.z*height/4.84;
    roll+=mount.x*height/6.28;
    rise+=height*(1+.28*lead)/6;
  }
  pitch=clamp(Math.atan(pitch),-.4,.4);
  roll=clamp(Math.atan(roll),-.29,.29);
  rover.ridePitch=reset?pitch:damp(rover.ridePitch,pitch,20,dt);
  rover.rideRoll=reset?roll:damp(rover.rideRoll,roll,20,dt);
  hull.rotation.set(rover.ridePitch,0,rover.rideRoll);
  // On a steep bank the contact body can take several steps while the
  // rear wheels still hang over the canyon. Start lifting the tub with the
  // suspension before its clearance probes meet the rock in a single frame.
  if(!reset && !airborne)rise=Math.max(rise,-1.1);
  let height=reset?p.y+rise:damp(last,p.y+rise,18,dt);
  // Keep the lower tub (bottom at .42 m) clear, even on a narrow ridge
  // between tyres. Account for the existing drive and steering animation.
  const ax=rover.ridePitch+(riding && rideFx?rideFx.bob:0);
  const az=rover.rideRoll+(riding && rideFx?rideFx.lean:0);
  const cx=Math.cos(ax),sx=Math.sin(ax),cz=Math.cos(az),sz=Math.sin(az);
  for(const [x,z] of belly){
    const tx=x*cz-.42*sz,ty=x*sz+.42*cz,tz=z*cx+ty*sx;
    const dx=c*tx+s*tz,dz=-s*tx+c*tz;
    const ground=surface(world,p.x+dx,p.y,p.z+dz,obstacle,limit);
    const offset=-ty*cx+z*sx+.05;
    height=Math.max(height,ground+offset);
    // A narrow platform can reach the skid between the wheel tracks.
    // Start lifting the loaded end before the hard clearance check.
    if(!reset && !airborne && z!==0){
      const vx=v.x+dz*turn,vz=v.z-dx*turn;
      if(Math.abs(turn)>.12 || v.x*dx+v.z*dz>.1){
        const ahead=deck(world,p.x+dx+vx*.12,p.y,p.z+dz+vz*.12,obstacle,limit);
        height=Math.max(height,Math.min(ahead+offset,last+8*dt));
      }
    }
  }
  // A late belly contact can lift the whole tub after the individual
  // wheel probes. Limit droop against that final pose as well.
  for(const wheel of wheels){
    const m=wheel.mount.position;
    const bottom=height-p.y+radius+sz*cx*m.x-sx*m.z-droop;
    if(m.y<bottom){
      m.y=bottom;
      wheel.contact=null;
    }
  }
  rover.lastFloor=p.y;
  rover.lastYaw=yaw;
  rover.rideHeight=height;
  hull.position.y=height-p.y;
  rideFx?.update(rover,dt);
  shadow.visible=body.grounded;
  shadow.position.y=hull.position.y+.042;
  shadow.rotation.copy(hull.rotation);
}
