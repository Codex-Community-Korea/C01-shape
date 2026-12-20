import {resolveContact} from '../core/physics.js'
import {strike,updateSystems} from './damage.mjs'
import {chargeBarrier,hullRadius} from './kite-barrier.mjs'
import {missionBoost} from './powertrain.mjs'
import {Vector3,Quaternion,MathUtils,Euler} from 'three'
const {sin,cos,exp,abs,max,min,hypot,atan2,PI}=Math
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion(),Y=V(0,1,0),forward=V(0,0,-1)
const clamp=MathUtils.clamp
export const axis=(g,x,y,z)=>V(x,y,z).applyQuaternion(g.attitude)
export const spin=t=>.48+t*.235
export function initPilot(g){
 Object.assign(g,{attitude:Q(),rates:V(),joystick:null,flip:null,power:0,brake:false,reverse:false,assist:true,
   strafe:0,lift:0,roll:0,turnHold:0,turnKey:0,manualBearing:false,align:false,thrust:0,boostLock:false,precision:false,docked:false,stopDist:0,deltaV:0})
 if(g.mission){
  g.boostBurn=g.boostCooldown=0
  g.alignHeld=false
  g.alignLeft=g.alignYaw=g.alignPitch=0
  return
 }
 if(!g.free)g.attitude.setFromUnitVectors(forward,g.gates[0].position.clone().normalize())
}
export function flip(g){
 if(g.flip)return
 g.manualBearing=true
 g.flip={start:g.attitude.clone(),t:0}
 g.rates.set(0,0,0)
}
export function rollError(g,angle){
 const wing=axis(g,1,0,0)
 let a=angle-atan2(wing.y,wing.x)
 return atan2(sin(2*a),cos(2*a))/2
}
// Physical codes work with a Korean or Latin keyboard layout. Some embedded
// browsers only report the character for an external keyboard.
const flightKeys={
 w:'KeyW',a:'KeyA',s:'KeyS',d:'KeyD','ㅈ':'KeyW','ㅉ':'KeyW','ㅁ':'KeyA','ㄴ':'KeyS','ㅇ':'KeyD',
 j:'KeyJ',k:'KeyK',r:'KeyR','ㅓ':'KeyJ','ㅏ':'KeyK','ㄱ':'KeyR','ㄲ':'KeyR',
 f:'KeyF',y:'KeyY','ㄹ':'KeyF','ㅛ':'KeyY',
 '1':'Digit1','2':'Digit2','3':'Digit3','!':'Digit1','@':'Digit2','#':'Digit3'
}
export function flightCode({code,key},mission){
 const physical=code&&code!=='Unidentified'?code:flightKeys[key?.toLowerCase()]||code
 // Only translate live inputs. Tapes already store KeyK for the launcher
 // and KeyF for the instant turn, including recordings from older flights.
 if(mission==='escape'){
  if(physical==='KeyF')return 'KeyK'
  if(physical==='KeyY')return 'KeyF'
  if(physical==='KeyK')return null
 }
 return physical
}
// A tap that starts and ends between draws still has a short impulse on the
// simulation clock. Reversing direction cancels the previous impulse.
const opposite={KeyA:'KeyD',KeyD:'KeyA',KeyS:'KeyW',KeyW:'KeyS'}
export function pilotInput(){
 const held=new Set(), pulses=new Map()
 return {
  held,
  has:code=>held.has(code)||pulses.has(code),
  press(code){
   if(held.has(code))return
   held.add(code)
   const other=opposite[code]
   if(other)pulses.delete(other)
   pulses.set(code,other && !held.has(other) ? .065 : 0)
  },
  release(code){held.delete(code)},
  // A cancelled gesture must not leave a tap queued for the next physics tick.
  cancel(code){held.delete(code);pulses.delete(code)},
  advance(dt){
   for(const [code,left] of pulses){
    if(left<=dt+1e-6)pulses.delete(code)
    else pulses.set(code,left-dt)
   }
  },
  clear(){held.clear();pulses.clear()}
 }
}

// A course is laid out along -Z. Blend the directions of its neighbouring
// legs across each waypoint, independently of how far off the racing line
// the pilot is. This steers parallel to the route, not at the gate centre.
function courseHeading(g){
 const {gates,next}=g
 const bearing=i=>{
  const a=gates[i-1]?.position, b=gates[i].position
  return atan2(b.x-(a?.x||0),(a?.z||0)-b.z)
 }
 const look=clamp(g.speed*.42,32,112)
 const distance=g.p.z-gates[next].position.z
 const before=next>0?gates[next-1].position.z-g.p.z:Infinity
 const current=bearing(next)
 if(distance<look && next+1<gates.length)
  return current+(bearing(next+1)-current)*MathUtils.smoothstep(-distance,-look,look)
 if(before<look)
  return current+(bearing(next-1)-current)*MathUtils.smoothstep(-before,-look,look)
 return current
}

function steerCourse(g,steer,rate,turn){
 const f=axis(g,0,0,-1)
 const heading=atan2(f.x,-f.z)
 const tangent=courseHeading(g)
 // Sustained steering commands a lateral velocity, not a perpetual spin.
 // Short taps are still useful for trimming the line. A release eases
 // the nose back to the course and leaves the chosen lateral position.
 const offset=clamp(atan2(35+.23*turn,max(1,g.speed)),.21,.46)
 // A bend in the opposite direction must never pull a held right turn
 // to the left (or vice versa).
 const reference=steer*tangent>0?0:tangent
 const target=clamp(reference-steer*offset,-.95,.95)
 const error=heading-target
 const effort=steer?(.68+.32*(1-exp(-g.turnHold*7))):1
 const limit=rate*effort*clamp(1-g.speed*.0009,.74,1)
 return clamp(atan2(sin(error),cos(error))*5.1,-limit,limit)
}

const rotationAxes=['x','y','z']
export function dragStick(j,dx,dy,radius,settings) {
 const distance=hypot(dx,dy)
 if(distance<=4){j.x=j.y=0;return}
 const sensitivity=settings.sens*(j.returnMouse ? .84 : 1)
 const u=min(1,(distance-4)*sensitivity/max(1,radius-4))
 const scale=u*(j.fine ? .21+.79*u : .46+.54*u)/distance
 j.x=dx*scale
 j.y=dy*scale*(settings.invertY?-1:1)
}

// Mission yaw and pitch are referenced to the horizon, so banking doesn't
// turn a held A/D input into a climb. Keep the quaternion as the only pose
// stored in checkpoints. Stay just clear of the vertical Euler singularity.
const attitude=new Euler(0,0,0,'YXZ')
const maxPitch=PI/2-.04,maxRoll=.65
// The route marker moves with the ship. Capture its bearing once per press,
// never a reference to the marker or a continuously updated intercept.
function alignMission(g,held,override,dt){
 if(!held||override||g.flip)g.alignLeft=0
 else if(!g.alignHeld){
  const target=g.missionTarget??(!g.lastGate&&g.gates?.[g.next]?.position)
  if(target&&target.distanceToSquared(g.p)>.01){
   const dx=target.x-g.p.x,dy=target.y-g.p.y,dz=target.z-g.p.z
   const range=hypot(dx,dz)
   g.alignYaw=range>.001?atan2(-dx,-dz):attitude.setFromQuaternion(g.attitude).y
   g.alignPitch=clamp(atan2(dy,range),-maxPitch,maxPitch)
   g.alignLeft=.6
  }
 }
 g.alignHeld=held
 const active=g.alignLeft>1e-9
 if(g.align&&!active)g.rates.x=g.rates.y=0
 g.align=active
 g.alignLeft=max(0,g.alignLeft-dt)
}
function missionRates(g,omega,rate,roll,trim){
 attitude.setFromQuaternion(g.attitude)
 if(g.align){
  const heading=g.alignYaw-attitude.y
  omega.y=clamp(atan2(sin(heading),cos(heading))*6,-rate,rate)
  omega.x=clamp((g.alignPitch-attitude.x)*6,-rate,rate)
 }
 // Q/E command a finite bank. Rudder alone leans gently into a turn.
 const bank=roll?roll*.62:.16*clamp(omega.y,-1,1)*min(1,g.speed/60)
 omega.z=clamp((bank-attitude.z)*6+.40*trim,-1.34*rate,1.34*rate)
}
function rotateMission(g,dt){
 attitude.y+=dt*g.rates.y
 attitude.x=clamp(attitude.x+dt*g.rates.x,-maxPitch,maxPitch)
 attitude.z=clamp(attitude.z+dt*g.rates.z,-maxRoll,maxRoll)
 if(abs(attitude.x)===maxPitch)g.rates.x=0
 if(abs(attitude.z)===maxRoll)g.rates.z=0
 g.attitude.setFromEuler(attitude)
 g.roll=attitude.z
}
export function pilot(g,stats,keys,dt){
 const [vmax,acc,turn,stability]=stats,down=k=>+keys.has(k)
 const thrust=down('KeyW'),brake=down('KeyS'),rev=down('KeyX')
 const leftKey=down('KeyA'),rightKey=down('KeyD'),steer=leftKey-rightKey
 g.keysDown=thrust|brake<<1|leftKey<<2|rightKey<<3
 const lift=down('Space')-down('KeyZ')
 const yaw=clamp(steer-(g.joystick?.x||0),-1,1)
 const roll=down('KeyQ')-down('KeyE')
 const mission=!!g.mission
 const target=mission?null:g.pursuit?.active?g.pursuit.position:g.gates[g.next].position
 g.time+=dt;g.hit=max(0,g.hit-dt);g.flash=max(0,g.flash-dt);g.sling=max(0,g.sling-dt)
 g.precision=!!down('KeyT')
 updateSystems(g,keys,dt)
 const damage=g.damage, left=damage?.left||0,right=damage?.right||0
 const impaired=left+right, imbalance=left-right
 const authority=1-.19*impaired
 const fine=(g.precision?.28:1)*authority
 const rate=turn*.0172*fine
 // Normal racing uses the horizon as the steering reference. Independent
 // attitude and momentum are still available in the port and with M.
 const course=g.assist&&!g.free&&!mission&&!g.pursuit?.active&&(!g.lesson||g.lesson.complete)
 g.turnHold=steer&&steer===g.turnKey?g.turnHold+dt:0
 g.turnKey=steer
 if(mission){
  const override=steer||lift||roll||g.joystick?.x||g.joystick?.y
  alignMission(g,keys.has('KeyG'),override,dt)
 }else g.align=!!down('KeyG')&&!g.flip&&!g.lastGate&&!(course&&(steer||lift||g.joystick))
 if(g.flip){
  const u=min(1,g.flip.t+=dt/1.12)
  const rotation=Q().setFromAxisAngle(Y,PI*u*u*(3-2*u))
  if(mission)g.attitude.copy(g.flip.start).premultiply(rotation)
  else g.attitude.copy(g.flip.start).multiply(rotation)
  if(u===1)g.flip=null
 }else{
  // A lost outboard thruster produces a moment under thrust. Translational
  // assist trims it, but the pilot must still counter-roll.
  const trim=imbalance*(g.assist?.47:1)*g.power
  // A manual climb or a stick drag takes priority over route height.
  let pitch=g.joystick?.y||0
  if(course&&!g.align&&!g.joystick&&!lift&&!rev){
   const front=axis(g,0,0,-1)
   const dx=target.x-g.p.x, dz=target.z-g.p.z
   // Aim at the route altitude, not a near-vertical line to a missed gate.
   const range=max(22,g.speed*.19,hypot(dx,dz))
   const elevation=atan2(front.y,hypot(front.x,front.z))
   const goal=g.lastGate||front.x*dx+front.z*dz<0?0:clamp(atan2(target.y-g.p.y,range),-.73,.73)
   pitch=clamp((goal-elevation)*4.2,-.8,.8)
  }
  if(g.joystick?.x)g.manualBearing=true
  if(steer||g.align)g.manualBearing=false
  const guided=course&&!g.align&&!g.joystick&&!g.manualBearing&&!rev
  const yawRate=guided?steerCourse(g,steer,rate,turn):yaw*rate
  const omega=V(pitch*rate,yawRate+.102*trim,roll*rate*1.34+.40*trim)
  if(mission)missionRates(g,omega,rate,roll,trim)
  // With assist, arrest a released axis independently of the others. Keep
  // the ship's maximum turn rate, roll trim and unassisted inertia intact.
  for(const axis of rotationAxes){
   const current=g.rates[axis], target=omega[axis]
   // Let assisted turns build over a short roll-in, then settle without a
   // hard snap on release. Opposite steering and precision stay responsive.
   const feather=g.mods?.feel&&g.free&&g.assist&&!g.precision&&axis==='y'
   const response=!g.assist?12:Math.abs(target)<.001?(feather?13:29):current*target<0?34:feather?12:18
   g.rates[axis]+=(target-current)*(1-exp(-dt*response))
  }
  if(g.align&&!mission){
   const dir=target.clone().sub(g.p).normalize()
   if(target.distanceTo(g.p)>.1){
    const to=Q().setFromUnitVectors(axis(g,0,0,-1),dir).multiply(g.attitude)
    g.attitude.rotateTowards(to,dt*turn*.019*authority)
   }
   g.rates.x=g.rates.y=0
  }
  const mag=g.rates.length()
  if(mission)rotateMission(g,dt)
  else if(course&&!g.align&&!g.joystick&&mag>1e-7){
   // Pitch correction must not send A/D into a corkscrew on steep climbs.
   g.attitude.premultiply(Q().setFromAxisAngle(Y,g.rates.y*dt))
   const front=axis(g,0,0,-1)
   const right=V(-front.z,0,front.x)
   if(right.lengthSq()>1e-8)g.attitude.premultiply(Q().setFromAxisAngle(right.normalize(),g.rates.x*dt))
   if(g.rates.z)g.attitude.multiply(Q().setFromAxisAngle(V(0,0,1),g.rates.z*dt))
   g.attitude.normalize()
  }else if(mag>1e-7)g.attitude.multiply(Q().setFromAxisAngle(g.rates.clone().divideScalar(mag),mag*dt)).normalize()
 }
 const wing=axis(g,1,0,0),up=axis(g,0,1,0),nose=axis(g,0,0,-1)
 if(!mission)g.roll=atan2(wing.y,wing.x)
 g.strafe=g.align?-steer:0;g.lift=lift
 g.steer+=(-yaw+.27*g.strafe-g.steer)*(1-exp(-dt*7))
 g.bank=mission?0:-(course ? .205 : .095)*g.steer*min(1,g.speed/60)
 g.brake=!!brake;g.reverse=!!rev&&!brake
 const boostKey=down('ShiftLeft')||down('ShiftRight')
 const canBoost=!g.overheat&&!(damage?.engine>=.75)&&!g.repair&&!brake&&!rev&&!g.precision&&!g.flip
 if(mission)missionBoost(g,boostKey,canBoost,dt)
 else{
  if(!boostKey||g.fuel>.24)g.boostLock=false
  if(g.fuel<=.001)g.boostLock=true
  g.boost=!!(canBoost&&boostKey&&!g.boostLock)
  g.fuel=clamp(g.fuel+dt*(g.boost?-.39:.135),0,1)
 }
 g.thrust=brake||g.flip?0:rev?-.66:thrust||g.boost?1:0
 const burn=g.thrust>0
 const acceleration=(g.engineOutput??(g.overheat?.34:1))*(.72*acc+23)*(g.boost?2.28:1)*(g.sling&&burn?1.4:1)
 const stop=108+stability*.71
 const v=g.v
 const dockSteering=g.free&&g.assist&&!g.precision&&(steer||g.joystick||abs(g.steer)>.015)
 // During a mission, only powered flight can bend momentum toward the nose.
 // Coasting leaves velocity intact even when the pilot turns to look around.
 const following=(mission?g.assist&&burn:(course||dockSteering)&&!rev&&!g.flip&&!g.align)&&v.dot(nose)>0
 if(following){
  // Preserve speed, intentional lift and the initial impact kick.
  const speed=v.length(), vertical=lift?v.dot(up):0
  const response=(mission?2.6+stability*.036:5.6+stability*.06)*authority*(g.hit>.45 ? .28 : 1)
  if(lift)v.addScaledVector(up,-vertical)
  const planar=lift?v.length():speed
  if(planar>1e-6)v.lerp(nose.clone().multiplyScalar(planar),1-exp(-dt*response)).setLength(planar)
  if(lift)v.addScaledVector(up,vertical)
 }
 if(brake){
  const s=v.length()
  if(s<=stop*dt)v.set(0,0,0)
  else v.multiplyScalar(1-stop*dt/s)
 }else{
  if(g.assist&&burn&&!following){
   // A gimballed thruster cancels transverse slip only during a forward burn.
   const slip=v.clone().addScaledVector(nose,-v.dot(nose))
   v.addScaledVector(slip,-min(1-exp(-dt*stability*.061),dt*(175+75*(g.trial?.levels.trim||0))/max(.001,slip.length())))
  }
  v.addScaledVector(nose,dt*g.thrust*acceleration*(g.precision?.1:1))
  const side=dt*acc*authority*(g.precision?.087:.81)
  v.addScaledVector(wing,g.strafe*side).addScaledVector(up,g.lift*side)
  const cap=g.precision?8:vmax*(1-.26*(damage?.engine||0))*(g.sling?1.17:g.boost?1:.76)
  // Let the pilot coast after releasing the throttle or ending a boost.
  v.clampLength(0,max(cap,g.speed))
 }
 g.power+=((burn?1:0)-g.power)*(1-exp(-14*dt))
 g.speed=v.length();g.stopDist=g.speed**2/(2*stop);g.deltaV=v.dot(nose)
 g.p.addScaledVector(v,dt)
}
export function impact(g,normal,depth,kind='metal',surfaceVelocity=null,rock=null){
 const incoming=g.v.dot(normal)
 if(g.trial && !g.story){
  const protectedNow=g.protection>0
  const charge=!protectedNow&&g.shields>0&&incoming<=-12
  if(protectedNow||charge){
   // Escape terrain stays solid throughout a shield pulse. Cancel only
   // inward motion in the surface frame, preserving slide and separation.
   if(g.mission==='escape'){
    g.p.addScaledVector(normal,depth+.025)
    resolveContact(g.v,normal,0)
    g.speed=g.v.length()
   }
   if(charge){
    chargeBarrier(g,normal,rock);g.msg='방어막 충격 흡수';g.flash=1
   }
   return
  }
 }
 g.p.addScaledVector(normal,depth+.025)
 if(incoming>=0)return
 if(g.story&&g.protection>0&&incoming<-12){
  g.msg='방어막 충격 흡수';g.flash=.78
 }
 const prior=g.lastStrike
 // Even a glancing hit can finish a damaged escape hull. Record the event
 // at the same threshold as strike(), before contact changes the velocity.
 const escapeHit=g.mission==='escape'&&incoming<=-12
 const event=escapeHit || (g.story||g.trial) && incoming<=-32 ? {speed:-incoming,normal:normal.toArray(),velocity:g.v.clone().add(surfaceVelocity||V()).toArray(),kind} : null
 if(incoming < -2 && g.contact){
  const point=g.p.clone().addScaledVector(normal,-hullRadius(g))
  const velocity=g.v.clone()
  if(surfaceVelocity)velocity.add(surfaceVelocity)
  g.contact.hit(point,normal,-incoming,kind,velocity)
 }
 resolveContact(g.v, normal, .21, g.story ? .12 : 0)
 g.speed=g.v.length()
 strike(g,normal,-incoming,kind)
 if(event && prior!==g.lastStrike)g.contactEvent=event
 if(!g.hit&&incoming<-2&&!g.protection){
  g.hit=.7;g.penalty+=g.free?0:1;g.msg=g.story?'접촉 · 기체 흔들림':g.free?'충돌 · 기체를 안정시키세요':'충돌　+1.0 s';g.flash=1
 }
}
export function rocks(g){
 const hull=hullRadius(g)
 for(const [p,r] of g.rocks){
  if(abs(g.p.z-p.z)>r+hull)continue
  const d=g.p.distanceToSquared(p)
  if(d<(r+hull)**2)impact(g,g.p.clone().sub(p).normalize(),r+hull-Math.sqrt(d),g.route===0?'ice':'rock')
 }
}
export function dock(g){
 const rel=g.p.clone().sub(g.gates[0].position)
 const range=hypot(rel.x,rel.y),angle=spin(g.time)
 const bank=rollError(g,angle)
 const nose=axis(g,0,0,-1)
 const facing=nose.z<-cos(PI/12)
 const approach=rel.z>=-1&&rel.z<=12&&range<=6
 g.dockInfo={range,bank,facing,approach,depth:rel.z}
 if(approach&&facing&&abs(bank)<.26&&g.speed<=9){
  g.docked=true;g.v.set(0,0,0);g.speed=g.power=g.thrust=0;g.pass=1;g.boost=false
  return
 }
 // Front capture buffer stops an unsafe approach short of the port.
 if(range<20&&rel.z<1&&rel.z>-6){
  impact(g,V(0,0,1),1-rel.z)
  g.flash=.45;g.msg='도킹 조건 확인 · S 제동'
 }
 // Annular collision volumes and the rotating support beams.
 const z=rel.z+27,a=atan2(rel.y,rel.x)-angle
 const spoke=Math.abs(sin(a*3))*range<20
 let depth=range<=31?29:range>=95&&range<131?16:range>=65&&range<=79?8:range<105&&spoke?6:0
 if(depth&&abs(z)<depth){
  if(range<20&&rel.z>=-6)return
  const s=z>=0?1:-1
  impact(g,V(0,0,s),depth-abs(z))
 }
}
export function crossGate(g,prev){
 const gate=g.gates[g.next],p=gate.position
 const a=prev.z-p.z,b=g.p.z-p.z
 if(a===b||a*b>0)return false
 const cross=prev.clone().lerp(g.p,a/(a-b))
 const d=cross.distanceTo(p)
 if(g.mission){
  if(d>=g.radius)return false
  g.next++;g.pass++
  return true
 }
 if(d>=g.radius){
  g.flash=1.1;g.msg='게이트 이탈 · G로 방향 맞추기'
  return false
 }
 g.next++;g.pass++;g.flash=.75
 g.msg=d<g.radius*.35?'PERFECT':'CLEAR';g.fuel=min(1,g.fuel+.09)
 const align=gate.userData.bank
 if(align!=null&&abs(rollError(g,align))<.31){
  g.bonus++;g.fuel=1
  if(g.trial&&!g.story)g.msg='롤 정렬 · 부스트 충전'
  else{g.sling=1.7;g.msg='ROLL BOOST'}
 }
 return true
}
