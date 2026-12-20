import {SIZE, wrap, distance} from './terrain.mjs'

// Probe the turning envelope of the parked rover, including its wheels.
// Half-metre spacing also catches the small supply posts between the axles.
const footprint=[]
for(let x=-2;x<=2;x+=.5)for(let z=-2;z<=2;z+=.5){
  if((x||z)&&x*x+z*z<=4)footprint.push({x,z})
}

function point(x,z){
  // Very small negative offsets can round to SIZE at the seam.
  return {x:wrap(x)%SIZE,z:wrap(z)%SIZE}
}

function level(ground,site,blocked){
  if(blocked(site)||!(ground.slope(site.x,site.z)<.28))return false
  // The centre follows the station grade limit. Allow local bumps at the
  // edge only if the whole footprint stays within 55 cm of the centre.
  const y=ground.height(site.x,site.z)
  for(const offset of footprint){
    const p=point(site.x+offset.x,site.z+offset.z)
    if(blocked(p)||!(ground.slope(p.x,p.z)<.4))return false
    if(!(Math.abs(ground.height(p.x,p.z)-y)<=.55))return false
  }
  return true
}

// A flat shelf across a cliff is a poor recovery point. Follow the short
// direction across map seams, checking the terrain every half metre.
function connected(ground,origin,dx,dz,r){
  let y=ground.height(origin.x,origin.z)
  for(let step=.5;step<=r;step+=.5){
    const p=point(origin.x+dx*step,origin.z+dz*step)
    const h=ground.height(p.x,p.z)
    if(!(Math.abs(h-y)<=.5))return false
    y=h
  }
  return true
}

// blocked is a point test, e.g. p => !free(p,board,e). No rover margin needed.
export function findTowSite(ground,player,blocked=()=>false){
  if(!Number.isFinite(player?.x)||!Number.isFinite(player.z))return null
  const origin=point(player.x,player.z)
  const heading=Number.isFinite(player.heading)?player.heading:0
  // Search boarding range (<=4 m) first, starting in the player's view.
  for(let r=3;r<=8;r+=.5){
    const count=8*r
    // Keep diagonals within the strict 3, 4 (boarding) and 8 m bounds.
    const radius=r===3?r+1e-9:r===4||r===8?r-1e-9:r
    for(let i=0;i<count;i++){
      const a=heading+i*2*Math.PI/count
      const dx=Math.sin(a),dz=-Math.cos(a)
      const site=point(origin.x+radius*dx,origin.z+radius*dz)
      const d=distance(origin,site)
      if(d<3||d>8)continue
      if(Number.isFinite(player.y)&&Math.abs(ground.height(site.x,site.z)-player.y)>5)continue
      if(level(ground,site,blocked)&&connected(ground,origin,dx,dz,r))return site
    }
  }
  return null
}

// Signed target in m/s. Use emergencySpeed(charge,input.z) ?? normalThrust
// before the existing brake and acceleration limits.
export function emergencySpeed(charge,throttle){
  if(!Number.isFinite(charge)||!Number.isFinite(throttle))return 0
  // Low-charge curve from the field driving spec. A flat battery must
  // still let the driver reverse off an obstruction without a boost.
  if(charge>=3)return null
  const limit=3.2+2.6*Math.max(0,charge)
  const input=Math.max(-1,Math.min(1,throttle))
  return input*limit*(input<0?.6:1)
}
