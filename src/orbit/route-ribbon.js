import {line} from './circuits.mjs'
import {axis} from './flight.mjs'

const {min,max,hypot,cos,sin,atan2}=Math
export const usesRibbon=g=>!!(g.mods?.route&&!g.mission&&!g.free&&!g.trial&&(g.story||g.lesson))

// Draw the same path as beacons(), with a short lead-in from the pilot's
// current nose. Pin every crossing to the exact waypoint, including during
// rehearsal. No extra scene objects or changes to the flight simulation.
export function drawRibbon(g,c,cam,w,h){
 const gate=g.gates[g.next],target=gate.position
 const near=-g.p.z, first=-target.z, ahead=first-near
 const nose=axis(g,0,0,-1), up=axis(g,0,1,0)
 const focal=h*.5*cam.projectionMatrix.elements[5]
 function project(point){
  const v=point.clone().applyMatrix4(cam.matrixWorldInverse)
  const depth=-v.z
  if(depth<2)return null
  return {x:w*.5+v.x*focal/depth,y:h*.5-v.y*focal/depth,depth}
 }
 const aim=project(target)
 const outside=!aim||aim.x<28||aim.x>w-28||aim.y<60||aim.y>h-76
 c.save()
 c.lineCap=c.lineJoin='round'
 c.shadowBlur=0
 // Normal flight already supplies its own edge arrow and distance readout.
 if(outside&&(g.lesson||g.minimal)&&ahead>8){
  const rel=target.clone().applyMatrix4(cam.matrixWorldInverse)
  const a=hypot(rel.x,rel.y)<.001?Math.PI:atan2(-rel.y,rel.x)
  const r=min((w*.5-32)/max(.001,Math.abs(cos(a))),(h*.5-66)/max(.001,Math.abs(sin(a))))
  c.save();c.translate(w*.5+r*cos(a),h*.5+r*sin(a));c.rotate(a)
  c.beginPath();c.moveTo(-6,-8);c.lineTo(6,0);c.lineTo(-6,8)
  c.lineWidth=7;c.strokeStyle='#032736';c.stroke()
  c.lineWidth=3.5;c.strokeStyle='#71fff0';c.stroke()
  c.restore()
 }

 if(nose.z<-.08){
  // World-space samples avoid the false bends introduced by fitting a
  // spline in screen space. Fade the offset out before the first crossing.
  const lead=g.cockpit?12:10
  const start=near-lead*nose.z
  const origin=g.p.clone().addScaledVector(nose,lead).addScaledVector(up,g.cockpit?-2.15:-.52)
  const points=[]
  let from=start
  route: for(let i=g.next;i<min(g.next+4,g.gates.length);i++){
   const p=g.gates[i].position,end=-p.z
   if(end<=from)continue
   const steps=Math.ceil((end-from)/10)
   for(let j=0;j<=steps;j++){
    if(j===0&&points.length)continue
    const z=from+(end-from)*j/steps
    const pt=j===steps?p:line(g.route,z)
    if(j!==steps&&z<first&&z-start<96){
     const k=(z-start)/min(96,first-start)
     const entry=origin.clone().addScaledVector(nose,(z-start)/-nose.z)
     pt.lerp(entry,1-k*k*(3-2*k))
    }
    const v=project(pt)
    if(!v||v.x<-.25*w||v.x>1.25*w||v.y<-.25*h||v.y>1.25*h)break route
    // Width is in metres until it reaches either legibility limit.
    v.half=max(1.75,min(h*.024,2.05*focal/v.depth))
    points.push(v)
   }
   from=end
  }
  if(points.length>1)paint(c,points,h)
 }

 // Retain the orange roll reference at banked waypoints only.
 const bank=gate.userData.bank
 if(bank!=null&&!outside&&ahead>12){
  c.strokeStyle='#ffbc62';c.lineWidth=2
  for(const side of [-1,1]){
   const edge=target.clone()
   edge.x+=side*g.radius*cos(bank);edge.y+=side*g.radius*sin(bank)
   const a=project(edge),b=project(edge.lerp(target,.25))
   if(a&&b){c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke()}
  }
 }
 c.restore()
 return 0
}

function paint(c,points,h){
 // Use the projected tangent for the ribbon normal. It remains readable
 // through a full roll, including when the course lies edge-on to the eye.
 const n=points.length
 for(let i=0;i<n;i++){
  const a=points[max(i-1,0)],b=points[min(i+1,n-1)],v=points[i]
  const dx=b.x-a.x,dy=b.y-a.y,len=max(.001,hypot(dx,dy))
  v.nx=-dy/len;v.ny=dx/len
 }
 function path(sign){
  c.beginPath()
  for(const v of points)c.lineTo(v.x+sign*v.half*v.nx,v.y+sign*v.half*v.ny)
 }
 path(1)
 for(let i=n-1;i>=0;i--){
  const v=points[i]
  c.lineTo(v.x-v.half*v.nx,v.y-v.half*v.ny)
 }
 c.closePath()
 c.fillStyle='rgba(0,164,187,.48)';c.fill()
 for(const sign of [-1,1]){
  path(sign)
  c.strokeStyle='rgba(0,28,44,.72)';c.lineWidth=3.4;c.stroke()
  c.strokeStyle='rgba(92,253,238,.92)';c.lineWidth=1.55;c.stroke()
 }
 // Separate chevrons by their apparent distance so they never bunch up
 // near the vanishing point. Their heading follows the next visible bend.
 let spacing=10
 for(let i=1;i<n-1;i++){
  const a=points[i-1],v=points[i]
  spacing+=hypot(v.x-a.x,v.y-a.y)
  if(spacing<max(25,h*.045)||v.half<2.5)continue
  spacing=0
  const r=min(10,v.half*.72),x=v.x+v.ny*r*.6,y=v.y-v.nx*r*.6
  c.beginPath()
  c.moveTo(x-r*(v.nx+v.ny),y-r*(v.ny-v.nx))
  c.lineTo(x,y)
  c.lineTo(x+r*(v.nx-v.ny),y+r*(v.ny+v.nx))
  c.strokeStyle='#d5fff9';c.lineWidth=min(3,max(1.4,r*.34));c.stroke()
 }
}
