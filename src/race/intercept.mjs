import { nextThreat } from './threat.mjs'

const range=720, speed=790, lifetime=1.7

function active(rock) {
  return rock && !rock.destroyed && !rock.hit && Number.isFinite(rock.radius) && rock.radius>0
}

// Use the same origin for selecting a lock and launching its missile.
// Exclude targets already claimed by a live missile, even during cooldown.
function candidate(r,from,rock) {
  if (!active(rock) || r.missiles?.some(m=>m.target===rock)) return false
  const dx=rock.x-from.x, dy=rock.y-from.y, dz=rock.z-from.z
  const bearing=from.bearing ?? r.ship.bearing
  return dx*Math.sin(bearing)-dz*Math.cos(bearing)>0 && dx*dx+dy*dy+dz*dz<=range*range
}

export function lockTarget(r,from=r.ship) {
  if (r.result) return null
  const rocks=r.rocks.filter(rock=>candidate(r,from,rock))
  if (!rocks.length) return null
  // A near miss directly ahead must not displace a rock on the collision path.
  const threat=nextThreat({...r,rocks})
  if (threat) return threat.rock
  const bearing=from.bearing ?? r.ship.bearing
  const sin=Math.sin(bearing), cos=Math.cos(bearing)
  let target=null, nearest=Infinity
  for (const rock of rocks) {
    const dx=rock.x-from.x, dy=rock.y-from.y, dz=rock.z-from.z
    const forward=dx*sin-dz*cos
    const across=dx*cos+dz*sin
    if (Math.hypot(across,dy)>rock.radius+forward*.16) continue
    const distance=Math.hypot(dx,dy,dz)
    if (distance<nearest) {
      nearest=distance
      target=rock
    }
  }
  return target
}

function guide(m) {
  const dx=m.target.x-m.x, dy=m.target.y-m.y, dz=m.target.z-m.z
  const distance=Math.hypot(dx,dy,dz)
  const scale=distance>0 ? speed/distance : 0
  m.vx=dx*scale
  m.vy=dy*scale
  m.vz=dz*scale
  return distance-m.target.radius
}

// stepFlight owns ammunition and cooldown. Call once for each new ship.shots.
export function launchMissile(r,from,target) {
  if (r.result || !target || !r.rocks.includes(target) || !candidate(r,from,target)) return null
  const {x,y,z}=from
  const m={x,y,z,age:0,target}
  guide(m)
  r.missiles ??= []
  r.missiles.push(m)
  r.lastShot={x,y,z,at:r.elapsed,target}
  return m
}

export function stepMissiles(r,dt,now=r.elapsed) {
  const missiles=r.missiles ??= []
  if (r.result || !Number.isFinite(dt) || dt<=0) return missiles
  let count=0
  for (const m of missiles) {
    const {target}=m
    if (!active(target) || !r.rocks.includes(target)) continue
    const time=Math.min(dt,lifetime-m.age)
    const remaining=guide(m)
    // Test the swept distance to the surface, not just this frame's endpoint.
    const hit=remaining<=speed*time
    const step=hit ? Math.max(0,remaining/speed) : time
    m.x+=m.vx*step
    m.y+=m.vy*step
    m.z+=m.vz*step
    m.age+=step
    if (hit) {
      target.destroyed=true
      r.kills++
      r.score+=50
      r.lastImpact={x:m.x,y:m.y,z:m.z,at:now+step,target}
    } else if (m.age<lifetime-1e-10) missiles[count++]=m
    else m.age=lifetime
  }
  missiles.length=count
  return missiles
}
