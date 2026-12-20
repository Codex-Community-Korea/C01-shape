// Upright bodies. Voxel floors have exact one-metre faces. Structures and
// loose salvage have sub-block faces, including space below raised panels.
import { GRAVITY, wdelta } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { buildingContact } from './contact-grid.js';

const EPS=1e-5;
function contact(world,x,y,z,r,h,above=true,ignore=null) {
  const base=y+EPS, cap=y+h-EPS;
  const x0=Math.floor(x-r+EPS), x1=Math.floor(x+r-EPS);
  const z0=Math.floor(z-r+EPS), z1=Math.floor(z+r-EPS);
  // Tilted pieces may extend above or below their source voxel.
  const bottom=Math.floor(base),top=Math.floor(cap),pad=world.propContacts?.size?1:0;
  let face=above?-Infinity:Infinity;
  for(let iz=z0;iz<=z1;iz++) for(let ix=x0;ix<=x1;ix++){
    const dx=Math.max(0,Math.abs(x-ix-.5)-.5), dz=Math.max(0,Math.abs(z-iz-.5)-.5);
    if(dx*dx+dz*dz>=r*r) continue;
    for(let iy=bottom-pad;iy<=top+pad;iy++){
      // Integer voxel coordinates are already known. Reuse the same read for
      // both solidity and the special contact shapes on a full voxel world.
      let id;
      if(world.isSolidId){
        id=world.get(ix,iy,iz);
        if(id===B.AIR || !world.isSolidId(id)) continue;
      } else if(!world.solidAt(ix,iy,iz)) continue;
      if(world.contacts){
        id??=world.get(ix,iy,iz);
        if(id===B.BARRIER) continue;
        if(id===B.SCRAP || id===B.LAMP || id===B.CRYSTAL_LAMP) {
          const data=world.propContacts?.get(world.idx(ix,iy,iz));
          if(data?.id===id) {
            const yy=iy+data.grid.overlap(x-ix-.5,z-iz-.5,r,base-iy,cap-iy,above);
            face=above?Math.max(face,yy):Math.min(face,yy);
            continue;
          }
        }
      }
      if(iy>=bottom && iy<=top) face=above?Math.max(face,iy+1):Math.min(face,iy);
    }
  }
  if(world.contacts) for(const b of world.contacts){
    if(b===ignore || b.hidden || !b.contact || Math.abs(wdelta(x,b.cx))>b.w/2+2+r || Math.abs(wdelta(z,b.cz))>b.d/2+2+r) continue;
    const yy=buildingContact(b,x,z,r,base,cap,above);
    face=above?Math.max(face,yy):Math.min(face,yy);
  }
  return face;
}

export function collides(world,x,y,z,hw,h,ignore=null) {
  return Number.isFinite(contact(world,x,y,z,hw,h,true,ignore));
}
export function support(world,x,y,z,r,depth=.06,ignore=null) {
  return contact(world,x,y-depth,z,r,depth+.002,true,ignore);
}
export function ceiling(world,{p,h,hw,ignore},height) {
  return contact(world,p.x,p.y+h,p.z,hw,height,false,ignore);
}

// Advance in bounded substeps and resolve each contact against its own face.
// All axes share one step budget so diagonal motion can't climb a two-block wall.
export function moveBody(world,b,dt) {
  const {p,v,hw:r,h,ignore}=b;
  const startGround=b.grounded;
  let landed=false, landV=0, blocked=false, blockedHeight=Infinity, stepped=false, headY=null;
  if(!(dt>0)) return {landed,landV,blocked,blockedHeight,stepped,headY};
  const gravity=GRAVITY*(b.gravity??1);
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(v.x),Math.abs(v.y)+gravity*dt,Math.abs(v.z))*dt/Math.min(.22,r*.8)));
  const t=dt/n, stepLimit=b.step ? b.stepHeight??1.001 : 0;
  for(let i=0;i<n;i++){
    const grounded=b.grounded && v.y<=0;
    v.y=Math.max(-40,v.y-gravity*t);
    const dy=v.y*t, oldY=p.y;
    // Sweep the head/sole so even thin decks stop fast falls.
    const face=dy>0 ? ceiling(world,b,dy)
                    : contact(world,p.x,p.y+dy,p.z,r,-dy+.002,true,ignore);
    b.grounded=false;
    if(Number.isFinite(face)){
      if(dy<=0) {
        p.y=face; b.grounded=true;
        if(!grounded && !landed){landed=true;landV=v.y;}
      } else { headY=face; p.y=face-h; }
      v.y=0;
    } else p.y+=dy;
    // The sweep just verified the same floor under a stationary footprint.
    // Keep doing the sweep every step so digging still drops a parked rover.
    if(b.grounded && p.y===oldY && v.x===0 && v.z===0) continue;
    const allowed=(grounded||b.grounded) && v.y<=0;
    const limit=p.y+stepLimit;
    for(const ax of ['x','z']){
      const delta=v[ax]*t;
      if(!delta) continue;
      const prev=p[ax]; p[ax]+=delta;
      const top=contact(world,p.x,p.y,p.z,r,h,true,ignore);
      if(!Number.isFinite(top)) continue;
      if(allowed && top<=limit && !collides(world,p.x,top,p.z,r,h,ignore)){
        p[ax]=prev;
        const room=!collides(world,p.x,p.y+h,p.z,r,top-p.y,ignore);
        if(room){
          p[ax]+=delta; p.y=top; v.y=0; stepped=true; b.grounded=true; continue;
        }
      }
      let lo=0,hi=1;
      for(let j=0;j<8;j++){
        const m=(lo+hi)/2; p[ax]=prev+delta*m;
        if(collides(world,p.x,p.y,p.z,r,h,ignore)) hi=m; else lo=m;
      }
      p[ax]=prev+delta*lo; v[ax]=0; blocked=true;
      // Either blocked axis can offer the lower way out of a corner.
      blockedHeight=Math.min(blockedHeight,top-p.y);
    }
    if(v.y<=0){
      const floor=support(world,p.x,p.y,p.z,r,allowed ? .23 : .002,ignore);
      b.grounded=Number.isFinite(floor);
      if(b.grounded){p.y=floor; v.y=0;}
    }
  }
  return {landed:landed&&!startGround,landV,blocked,blockedHeight,stepped,headY};
}

// Sphere-sized sweep for the shoulder, camera boom and terrain edges.
export function sweepCamera(world,origin,dir,length,ignore) {
  const clear=d=>!collides(world,origin.x+dir.x*d,origin.y+dir.y*d-.14,origin.z+dir.z*d,.14,.28,ignore);
  if(!clear(0)) return 0;
  for(let last=0;last<length;){
    const d=Math.min(length,last+.16);
    if(!clear(d)){
      let a=last,b=d;
      for(let k=0;k<5;k++){const m=(a+b)/2;if(clear(m))a=m;else b=m;}
      return a;
    }
    last=d;
  }
  return length;
}

// A clear boom does not guarantee that the edges of the near plane fit.
// The plane tilts around the camera's horizontal axis as the pilot looks up.
export function cameraPlane(world, camera, forward, right) {
  const {near,aspect,fov}=camera;
  const slope=Math.tan(fov*Math.PI/360), half=near*slope, width=half*aspect;
  const tilt=half*forward.y, height=half*Math.hypot(forward.x,forward.z)+.002;
  const radius=Math.hypot(width,tilt)+.002, strip=Math.hypot(width/3,tilt)+.002;

  function blocked(o,dir=forward,d=0) {
    const x=o.x+dir.x*d+forward.x*near, z=o.z+dir.z*d+forward.z*near;
    const y=o.y+dir.y*d+forward.y*near-height;
    if (!collides(world,x,y,z,radius,height*2)) return false;
    // Refine the broad test in three strips so a wide lens does not
    // retract at a wall parallel to the screen, safely beyond its edges.
    for (let i=-1;i<=1;i++) {
      const shift=i*width*2/3;
      if (collides(world,x+right.x*shift,y,z+right.z*shift,strip,height*2)) return true;
    }
    return false;
  }
  function fit(o,dir,d) {
    if (!blocked(o,dir,d)) return d;
    let a=0,b=d;
    for (let i=0;i<12 && b-a>.002;i++) {
      const m=(a+b)/2;
      if (blocked(o,dir,m)) b=m; else a=m;
    }
    return a;
  }
  return {slope,blocked,fit};
}
