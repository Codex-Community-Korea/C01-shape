import {flightTick} from '../pilot/flight.mjs'

// Attach only at the start of a sortie. Upgrades and the ticket stay immutable.
// A missing attachment leaves ordinary campaign and training collisions intact.
export function equipRace(r,{weapon='guided',barrier='ice'}={}) {
  const {index,modules:{gyro,shield,missile}}=r.ship
  if (r.result || r.elapsed || index!==0 || (!missile && !shield)) return r
  r.equipment={
    weapon:missile===2 && ['laser','scatter'].includes(weapon) ? weapon : 'guided',
    barrier:shield===2 && barrier==='reflect' ? 'reflect' :
      shield && gyro && barrier==='pulse' ? 'pulse' : 'ice',
    shot:null,block:null,protectedUntil:0
  }
  return r
}

const point=({x,y,z})=>({x,y,z})
const along=(p,d,t)=>({x:p.x+d.x*t,y:p.y+d.y*t,z:p.z+d.z*t})
const unit=(x,y,z)=>{
  const length=Math.hypot(x,y,z)
  return {x:x/length,y:y/length,z:z/length}
}
function destroy(r,rock,position,at) {
  if (rock.destroyed || rock.targetable===false) return
  rock.destroyed=true
  r.kills++
  r.score+=50
  r.lastImpact={...position,at,target:rock}
}

// All three sights measure depth along the nose, not range to the centre.
// The reticle and the hit list must use the same window, even on a bank.
export function kiteDepth(kind,from,rock,bearing=0) {
  if (rock.targetable===false) return 0
  const angle=from.bearing??bearing
  const sin=Math.sin(angle), cos=Math.cos(angle)
  const x=rock.x-from.x, z=rock.z-from.z
  const depth=x*sin-z*cos
  if (!(depth>0 && depth<=(kind==='scatter'?420:720))) return 0
  const width=kind==='laser' ? rock.radius+2 :
    kind==='scatter' ? rock.radius+16+depth*.38 : 32+depth*.19
  return Math.hypot(x*cos+z*sin,rock.y-from.y)<=width ? depth : 0
}

// stepFlight has already spent one round and set the guided missile cooldown.
// Return false to use the standard guided missile, including its flight time.
export function fireKite(r,from,target) {
  const kind=r.equipment?.weapon
  if (!kind || kind==='guided') return false
  r.ship.cooldown=kind==='laser' ? .42 : .58
  const p=point(from), at=r.elapsed
  const aim={x:Math.sin(from.bearing),y:0,z:-Math.cos(from.bearing)}
  const impacts=[],to=[]
  const marks=[]
  for (const rock of r.rocks) {
    if (rock.hit || rock.destroyed || !(rock.radius>0)) continue
    const depth=kiteDepth(kind,from,rock)
    if (depth) marks.push({rock,depth})
  }
  function hit(rock,position) {
    destroy(r,rock,position,at)
    impacts.push(position)
  }
  if (kind==='laser') {
    for (const {rock,depth} of marks.sort((a,b)=>a.depth-b.depth)) {
      const centre=along(p,aim,depth)
      const offset2=(rock.x-centre.x)**2+(rock.y-centre.y)**2+(rock.z-centre.z)**2
      const chord=Math.sqrt(Math.max(0,rock.radius**2-offset2))
      hit(rock,along(p,aim,Math.max(0,depth-chord)))
    }
    to.push({...along(p,aim,720),hit:false})
  } else {
    // Reserve the first pellet for the HUD lock, even if the approaching
    // threat is farther than the two secondary targets. A final round can fire.
    r.ship.ammo=Math.max(0,r.ship.ammo-1)
    marks.sort((a,b)=>Number(b.rock===target)-Number(a.rock===target) || a.depth-b.depth)
    for (const {rock} of marks.slice(0,3)) {
      const x=rock.x-p.x,y=rock.y-p.y,z=rock.z-p.z
      const impact=along(p,unit(x,y,z),Math.max(0,Math.hypot(x,y,z)-rock.radius))
      hit(rock,impact)
      to.push({...impact,hit:true})
    }
    while (to.length<3) {
      const side=to.length===1 ? -1 : 1
      const d=unit(aim.x-side*.27*aim.z,0,aim.z+side*.27*aim.x)
      to.push({...along(p,d,420),hit:false})
    }
  }
  r.equipment.shot={kind,at,from:p,to,impacts}
  r.lastShot={...p,at,target}
  return true
}

// Called at a swept contact, after earlier missiles, before the normal hull hit.
export function blockKite(r,rock,p,fraction) {
  const gear=r.equipment, ship=r.ship
  if (!gear || ship.protection>0) return false
  const at=r.elapsed+fraction*flightTick
  if (at+1e-9<gear.protectedUntil) return true
  if (ship.shield<=0) return false
  ship.shield--
  const kind=gear.barrier
  const position=along(p,{x:ship.x-p.x,y:ship.y-p.y,z:ship.z-p.z},fraction)
  gear.block={kind,position,at}
  if (kind==='reflect') {
    gear.protectedUntil=at+.6
    if (rock.targetable!==false && (rock.crossing || rock.vx || rock.vy || rock.vz))
      destroy(r,rock,point(rock),at)
    else {
      // The pilot integrates horizontal speed and course separately from the
      // nose. Keep tangent velocity and direct the normal away from the rock.
      const x=position.x-rock.x,z=position.z-rock.z,length=Math.hypot(x,z)
      const nx=length ? x/length : -Math.sin(ship.course)
      const nz=length ? z/length : Math.cos(ship.course)
      const vx=ship.speed*Math.sin(ship.course),vz=-ship.speed*Math.cos(ship.course)
      const normal=vx*nx+vz*nz
      const impulse=Math.max(24,Math.abs(normal))-normal
      ship.speed=Math.hypot(vx+nx*impulse,vz+nz*impulse)
      ship.course=Math.atan2(vx+nx*impulse,-(vz+nz*impulse))
    }
  } else gear.protectedUntil=at+(kind==='pulse'?2:1.05)
  return true
}
