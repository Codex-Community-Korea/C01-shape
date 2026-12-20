import { launch, stepFlight, flightTick, hitFlight, chargeBoost, finishFlight } from '../pilot/flight.mjs'
import { createCourse } from './course.mjs'
import { createTrack, tracks } from './tracks.mjs'
import { moveCrossings, nextThreat } from './threat.mjs'
import { lockTarget, launchMissile, stepMissiles } from './intercept.mjs'
import { updateCorridor, escapeCrossing } from './escape.mjs'
import { applyFrame, decodeFit, matchesFit } from '../pilot/kite-fit.mjs'
import { equipRace, fireKite, blockKite } from './kite-equipment.mjs'
import { prepareKiteZones, stepKiteZones } from './kite-zones.mjs'
import { stepKiteSystems, impactKite } from './kite-survival.mjs'

export { lockTarget }

const EPS=1e-9
const lerp=(a,b,t) => a+(b-a)*t

export function createRace({kiteFit,index=kiteFit===undefined?1:0,modules={},radius=18,escape=kiteFit!==undefined,distance=escape?5160:2000,startGate=0,practice=false,track=tracks[0].id,progress}={}) {
  if (kiteFit!==undefined && (!escape || index!==0 || !matchesFit(kiteFit,modules)))
    throw new RangeError('KITE equipment must match the installed parts')
  if (typeof escape!=='boolean'||(escape && (practice||distance!==5160||radius!==18)))
    throw new RangeError('Escape requires the full course and standard markers')
  if (!practice) track=tracks[0].id
  const {gates,rocks}=practice ? createTrack(track,distance) : createCourse(distance)
  if (!Number.isInteger(startGate) || startGate<0 || startGate>=gates.length || (startGate && !practice))
    throw new RangeError('Only practice can start at a later gate')
  if (!Number.isFinite(radius) || radius<=0) throw new RangeError('Invalid gate radius')
  const origin=gates[startGate-1] || {x:0,y:0,z:0}
  const crossingOffset=startGate ? -origin.z/320 : 0
  moveCrossings(rocks,crossingOffset)
  const target=gates[startGate]
  const bearing=Math.atan2(target.x-origin.x,origin.z-target.z)
  const ship=launch({index,modules,phase:'escape',x:origin.x,y:origin.y,z:origin.z,bearing})
  const race={
    ship,gates,rocks,next:startGate,startGate,practice,track,radius,distance,elapsed:0,limit:escape?Infinity:36,penalty:0,
    escape,offCourse:false,deviation:0,routeX:origin.x,routeY:origin.y,sector:0,centered:0,
    crossingOffset,missiles:[],lastImpact:null,threat:null,
    roll:0,score:0,hits:0,kills:0,perfect:0,lastGate:null,lastShot:null,remainder:0,result:null
  }
  if (kiteFit!==undefined) {
    const kit=decodeFit(kiteFit)
    applyFrame(ship,kit.frame)
    equipRace(race,kit)
    race.kiteFit=kiteFit
    race.beacons=true
    race.started=false
    race.signalCount=Math.max(0,Math.min(3,Math.trunc(Number(progress?.surveySignals)||0)))
    prepareKiteZones(race)
    stepKiteSystems(race)
  }
  return race
}

function finish(r,outcome,reason) {
  if (!r.result) {
    r.missiles.length=0
    r.threat=null
    r.ship.elapsed=r.elapsed
    const {index,modules,shots}=finishFlight(r.ship,outcome)
    const {elapsed,penalty,score,hits,kills,perfect,practice,startGate}=r
    r.result={outcome,reason,distance:r.distance,track:r.track,passed:r.next,elapsed,penalty,score,hits,kills,perfect,practice,startGate,index,modules,shots}
    if (r.escape) Object.assign(r.result,{escape:true,centered:r.centered})
    if (r.kiteFit) Object.assign(r.result,{kiteFit:r.kiteFit,damage:{...r.ship.damage}},r.wreck)
  }
  return r
}

export function abortRace(r) {
  return finish(r,'abort','abort')
}

// Aim ahead along the next segment instead of steering back into a ring
// immediately after crossing it. The pilot module still honours manual steering.
function aim(r) {
  const s=r.ship, g=r.gates[r.next], next=r.gates[r.next+1]
  const ahead=Math.max(24,s.speed*.34)
  if (!next || s.z-g.z>=ahead) return g
  const u=Math.min(1,(ahead-s.z+g.z)/(g.z-next.z))
  return {x:lerp(g.x,next.x,u),y:g.y,z:lerp(g.z,next.z,u)}
}

// Track assist treats held steering as a lateral dodge. In manual mode
// the ship is free to steer across the course but never turns back on itself.
const clamp=(v,edge)=>Math.max(-edge,Math.min(edge,v))
function steer(r,input,goal) {
  const s=r.ship
  const stick=clamp(input.x||0,1)
  const dt=flightTick
  const desired=input.align ?
    Math.atan2(goal.x+stick*Math.min(6,r.radius*.55)-s.x,Math.max(28,s.z-goal.z)) :
    s.bearing+stick*s.turn*dt
  // At over 360 m/s, the short course leaves under 0.3 s between bends.
  const response=r.distance===2000 && s.speed>360 ? 12 : 7
  const gain=input.align?response*dt:1
  return { ...input, align:false, x:clamp((clamp(desired,.65)-s.bearing)*gain/(s.turn*dt),1) }
}

// Return the first contact fraction along the whole swept segment in either direction.
function contact(p,s,rock) {
  const radius=rock.radius+(s.hitRadius??1.4)
  if (Math.abs(rock.z-p.z)>radius+Math.abs(s.z-p.z)) return Infinity
  const x=p.x-rock.x, y=p.y-rock.y, z=p.z-rock.z
  const c=x*x+y*y+z*z-radius*radius
  if (c<=0) return 0
  const dx=s.x-p.x-(rock.vx??0)*flightTick, dy=s.y-p.y-(rock.vy??0)*flightTick, dz=s.z-p.z
  const a=dx*dx+dy*dy+dz*dz, b=x*dx+y*dy+z*dz
  const disc=b*b-a*c
  return b<0 && disc>=0 ? (-b-Math.sqrt(disc))/a : Infinity
}

function tick(r,input) {
  if (r.zoneTargets) stepKiteZones(r)
  const s=r.ship, g=r.gates[r.next]
  const p={x:s.x,y:s.y,z:s.z,bearing:s.bearing}, shots=s.shots
  // Advance missiles up to each contact or finish, never beyond the receipt time.
  let cursor=0
  function advance(fraction) {
    if (fraction<=cursor) return
    moveCrossings(r.rocks,r.crossingOffset+r.elapsed+fraction*flightTick)
    if (r.missiles.length) stepMissiles(r,(fraction-cursor)*flightTick,r.elapsed+cursor*flightTick)
    cursor=fraction
  }
  const deadline=()=>(r.limit-r.penalty-r.elapsed)/flightTick
  function stop(fraction,outcome,reason) {
    advance(fraction)
    r.elapsed+=fraction*flightTick
    if (Math.abs(r.elapsed+r.penalty-r.limit)<1e-10) r.elapsed=r.limit-r.penalty
    for (const k of ['x','y','z']) s[k]=lerp(p[k],s[k],fraction)
    if (r.escape) updateCorridor(r)
    finish(r,outcome,reason)
  }
  if (deadline()<=EPS) return stop(0,'failure','timeout')
  const goal=aim(r)
  r.roll+=clamp(input.roll||0,1)*flightTick*2.4
  const target=input.fire && s.ammo>0 && s.cooldown<=flightTick+EPS ? lockTarget(r,p) : null
  if (r.beacons) stepKiteSystems(r,input,flightTick)
  const controls=r.beacons && input.kiteFree?{...input}:steer(r,input,goal)
  controls.fire=!!target
  stepFlight(s,controls,flightTick,goal)
  if (r.escape && updateCorridor(r,p)) s.z=p.z
  if (s.shots>shots && !fireKite(r,p,target)) launchMissile(r,p,target)
  const events=[]
  if (r.escape) {
    const crossing=escapeCrossing(r,p,g)
    if (crossing) events.push(crossing)
  }
  for (const rock of r.rocks) {
    if (rock.hit || rock.destroyed) continue
    const t=contact(p,s,rock)
    if (t<=1) events.push({t,rock})
  }
  if (!r.escape && p.z>=g.z && s.z<=g.z && p.z>s.z) {
    const t=(p.z-g.z)/(p.z-s.z)
    const offset=Math.hypot(lerp(p.x,s.x,t)-g.x,lerp(p.y,s.y,t)-g.y)
    if (offset<=r.radius) events.push({t,offset})
  }
  if (!r.escape && s.z<=g.z-135) events.push({t:p.z<=g.z-135 ? 0 : (p.z-g.z+135)/(p.z-s.z),miss:true})
  events.sort((a,b)=>a.t-b.t)
  for (const {t,rock,offset,miss} of events) {
    if (t>deadline()+EPS) return stop(Math.max(0,deadline()),'failure','timeout')
    advance(t)
    if (miss) return stop(t,'failure','missed')
    if (rock) {
      if (rock.destroyed) continue
      rock.hit=true
      r.hits++
      const speed=s.speed
      if (!blockKite(r,rock,p,t) && hitFlight(s)==='impact') {
        r.penalty+=2*(s.damageScale??1)
        const dx=rock.x-lerp(p.x,s.x,t), dz=rock.z-lerp(p.z,s.z,t)
        rock.impact={at:r.elapsed+t*flightTick,speed,x:lerp(p.x,s.x,t),y:lerp(p.y,s.y,t),z:lerp(p.z,s.z,t),
          side:Math.sign(dx*Math.cos(s.bearing)+dz*Math.sin(s.bearing))||1}
        if (r.beacons && impactKite(r,rock,rock.impact.side)) return stop(t,'failure','wreck')
      }
      if (deadline()+EPS<t) return stop(t,'failure','timeout')
    } else {
      const centered=offset<=r.radius
      const perfect=centered && (r.beacons || Math.cos(g.bank-s.bank-r.roll)>=Math.cos(.20))
      r.lastGate={index:r.next,at:r.elapsed+t*flightTick,offset,perfect,centered}
      r.next++
      if (centered) {
        r.centered++
        r.score+=100
      }
      if (perfect) {
        r.perfect++
        r.score+=25
        if (!s.kiteFrame) chargeBoost(s,12)
      }
      if (r.next===r.gates.length) return stop(t,'success','landed')
    }
  }
  if (deadline()<=1+EPS) return stop(Math.min(1,Math.max(0,deadline())),'failure','timeout')
  advance(1)
  r.elapsed+=flightTick
  if (r.escape) updateCorridor(r)
  r.threat=nextThreat(r)
}

export function stepRace(r,input={},dt=1/60) {
  if (r.result || !Number.isFinite(dt) || dt<=0) return r
  if (r.beacons && !r.started) {
    if (!(input.z>0 || input.boost)) return r
    r.started=true
  }
  const budget=r.remainder+Math.min(dt,.25)
  const ticks=Math.floor(budget/flightTick+EPS)
  r.remainder=Math.max(0,budget-ticks*flightTick)
  // Consume the flip edge exactly once, even on a frame shorter than a fixed step.
  if(r.beacons && input.flip)r.flipPending=true
  for(let i=0;i<ticks && !r.result;i++){
    if(r.beacons && (r.flipPending || input.flip)){
      tick(r,{...input,flip:!!r.flipPending})
      r.flipPending=false
    }else tick(r,input)
  }
  return r
}
