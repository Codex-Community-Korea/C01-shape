import {near} from '../core/constants.js'
import {collides,support,sweepCamera} from '../game/physics.js'

// Find a supported, unobstructed position looking at an existing colonist.
// Keep the pilot on the current copy of the toroidal map.
export function meetResident(G,c){
 const p=G.player,w=G.world,{hw,h}=p.body
 const cx=near(c.p.x,p.p.x),cz=near(c.p.z,p.p.z)
 const eye=p.p.clone(),dir=p.p.clone()
 let best=null
 for(const radius of [2.8,2.1,3.5]){
  for(let i=0;i<16;i++){
   const angle=i*Math.PI/8,dx=Math.sin(angle),dz=Math.cos(angle)
   const x=cx+radius*dx,z=cz+radius*dz,y=w.floorY(x,z)+1
   if(y<G.water.level||Math.abs(y-c.p.y)>1.6||collides(w,x,y,z,hw,h)||
     !Number.isFinite(support(w,x,y,z,hw))||G.entities.colonistAt(x,y,z,hw*2,hw*2,h))continue
   eye.set(x,y+1.55,z)
   dir.set(-dx*radius,c.p.y-y-.2,-dz*radius)
   const to=dir.length()
   if(sweepCamera(w,eye,dir.normalize(),to)<to-.05)continue
   const score=sweepCamera(w,eye,dir.set(dx,.15,dz).normalize(),5.2)-Math.abs(radius-2.8)
   if(!best||score>best.score)best={x,y,z,angle,score}
   if(score>=5.19)break
  }
  if(best?.score>=5.19)break
 }
 if(!best)return false
 p.stopDrill()
 p.spawnAt(best.x,best.y,best.z)
 p.yaw=best.angle;p.bodyYaw=best.angle+Math.PI;p.pitch=-.12
 p.camMode=0;p.camClose=false
 p.updateCamera(0)
 return true
}
