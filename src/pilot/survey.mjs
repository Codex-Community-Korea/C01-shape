import {Euler, Quaternion, Vector3} from 'three'
import {flightTick as tick, launch} from './flight.mjs'
import {stepKiteBoost} from './kite-drive.mjs'

const duration=30, warningAt=27.65, radius=66
const legEnd={x:0,y:0,z:-4650}
const bound=(v,m=1)=>Math.max(-m,Math.min(v,m))
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v))
const smooth=v=>{const u=Math.max(0,Math.min(v,1));return u*u*(3-2*u)}
const ease=(v,target,k)=>v+(target-v)*(-Math.expm1(-tick*k))
const axis=v=>Number.isFinite(v)?bound(v):0

function initial(){
  const ship=launch({phase:'entry',index:0})
  // The survey tug uses a worn engine. The controls and brakes are intact.
  Object.assign(ship,{maxSpeed:151,acceleration:42,turn:79*Math.PI/180,stability:98,
    vx:0,vy:0,vz:0,pitch:0,roll:0,assist:true,align:false,flip:null,
    protection:duration,damage:{hull:0,left:0,right:0,engine:0}})
  const signals=[[32,11,-650],[-46,-22,-1640],[52,26,-2750]]
    .map(([x,y,z])=>({x,y,z,taken:false}))
  return {ship,signals,radius,signalIndex:0,lastSignalIndex:-1,lastSignalTime:-1,
    count:0,mask:0,reward:0,scanProgress:0,started:false,elapsed:0,remaining:duration,
    warning:false,zoneWarning:null,incoming:null,hit:false,impact:null}
}

function scan(state) {
  const {ship,signals,elapsed}=state
  let index=-1,alert=null
  for(const [i,p] of signals.entries()){
    const dz=ship.z-p.z
    const distance=Math.hypot(ship.x-p.x,ship.y-p.y,dz)
    if(!p.taken && distance<=radius){
      p.taken=true
      state.mask|=1<<i
      state.count++
      state.lastSignalIndex=i
      state.lastSignalTime=elapsed
    }
    // Missing a flyby only retires its cue. Reversing brings it back into range.
    if(index<0 && !p.taken && dz>-74) index=i
    const dx=p.x+(i===1?-64:64)-ship.x
    const eta=dz/Math.max(1,-ship.vz)
    if(eta>0 && eta<2.5 && Math.abs(dx)<58 && (!alert||eta<alert.eta))
      alert={text:'관측 위성',side:Math.sign(dx)||1,eta}
  }
  state.signalIndex=index
  const p=signals[index]
  state.scanProgress=p?smooth((240-Math.hypot(ship.x-p.x,ship.y-p.y,ship.z-p.z))/(240-radius)):0
  state.zoneWarning=alert
}

// Transform the rear debris front into local hull axes, including the pilot's
// current momentum. The host can draw this preview before the single hit.
function fragments(state,rotation,v){
  const {ship,remaining}=state
  state.warning=true
  const eta=Math.max(.01,remaining)
  if(!state.zoneWarning || eta<=state.zoneWarning.eta)
    state.zoneWarning={text:'후방 파편 접근',eta,side:0}
  const local=new Vector3(67,-33,115).addScaledVector(v,.55).applyQuaternion(rotation.clone().invert())
  local.z=Math.max(92,115+local.z*.36)
  const speed=local.length(),dir=local.normalize()
  const normal=dir.clone().negate().applyQuaternion(rotation).toArray()
  const side=dir.x<0?-1:1
  state.incoming={normal,direction:dir.toArray(),side}
  if(remaining>0)return
  const load=Math.min(1,(speed/185)**2)
  const wing=side<0?'left':'right'
  const damage=ship.damage
  damage.left=damage.right=.08*load
  damage[wing]=Math.min(.74,load*(.14+1.06*Math.abs(dir.x)))
  damage.hull=load*(.36+.12*Math.abs(dir.y))
  damage.engine=load*(.22+.52*dir.z)
  ship.flip=null
  ship.boosting=ship.align=false
  state.hit=true
  state.reward=state.count
  state.impact={...state.incoming,at:duration,velocity:v.toArray(),speed,
    part:damage.engine>damage[wing]?'engine':wing,spin:side*(.48+1.33*Math.abs(dir.x)),
    damage:{...damage},signalCount:state.count}
}

export function createSurvey(){
  const state={}
  const attitude=new Euler(0,0,0,'YXZ'),rotation=new Quaternion()
  const nose=new Vector3(),up=new Vector3(),velocity=new Vector3(),basis=new Vector3()
  const rates=new Vector3()
  let ticks,carry,alignHeld,alignTime,heading,pitch
  function reset(){
    Object.assign(state,initial())
    ticks=carry=alignTime=heading=pitch=0
    alignHeld=false
    rates.set(0,0,0)
    velocity.set(0,0,0)
    return state
  }

  function aim(input){
    const s=state.ship
    const x=axis(input.x),lift=axis(input.vertical),roll=axis(input.roll),y=axis(input.pitch)
    const maxTilt=Math.PI/2-.04
    if(!input.align||s.flip||x||lift||roll||y)alignTime=0
    else if(!alignHeld){
      const goal=state.signals[state.signalIndex]??legEnd
      const dx=goal.x-s.x,dz=s.z-goal.z
      heading=Math.atan2(dx,dz)
      pitch=bound(Math.atan2(goal.y-s.y,Math.hypot(dx,dz)),maxTilt)
      alignTime=.6
    }
    alignHeld=!!input.align
    if(s.align && alignTime<=1e-9)rates.x=rates.y=0
    s.align=alignTime>1e-9
    alignTime=Math.max(0,alignTime-tick)
    if(s.flip){
      s.flip.elapsed+=tick
      const progress=s.flip.elapsed/1.12
      s.bearing=wrap(s.flip.from-Math.PI*smooth(progress))
      if(progress>=1)s.flip=null
      return
    }
    const limit=s.turn*(input.precision ? .28 : 1)
    const yaw=s.align?bound(6*wrap(heading-s.bearing),limit):x*limit
    const tilt=s.align?bound(6*(pitch-s.pitch),limit):y*limit
    const bank=roll ? .62*roll : -.16*bound(yaw)*Math.min(1,s.speed/60)
    const response=(rate,value)=>ease(rate,value,!s.assist?12:!value?29:value*rate<0?34:18)
    rates.y=response(rates.y,yaw)
    rates.x=response(rates.x,tilt)
    rates.z=response(rates.z,bound(6*(bank-s.bank),1.34*limit))
    s.bearing=wrap(s.bearing+tick*rates.y)
    s.pitch=bound(s.pitch+tick*rates.x,maxTilt)
    s.roll=s.bank=bound(s.bank+tick*rates.z,.65)
  }

  function move(input){
    const s=state.ship
    const thrust=axis(input.z),lift=axis(input.vertical)
    const brake=thrust<0,reverse=!!input.reverse,precision=!!input.precision
    stepKiteBoost(s,!!input.boost,!brake&&!reverse&&!precision&&!s.flip,tick)
    const power=s.flip||brake?0:reverse?-.66:s.boosting?1:thrust
    rotation.setFromEuler(attitude.set(s.pitch,-s.bearing,s.roll))
    nose.set(0,0,-1).applyQuaternion(rotation)
    up.set(0,1,0).applyQuaternion(rotation)
    velocity.set(s.vx,s.vy,s.vz)
    const speed=velocity.length(),stopping=108+.71*s.stability
    if(brake)velocity.setLength(Math.max(0,speed-stopping*tick))
    else {
      if(power>0 && s.assist && velocity.dot(nose)>0){
        const vertical=lift?velocity.dot(up):0
        velocity.addScaledVector(up,-vertical)
        const planar=velocity.length()
        if(planar>0){
          basis.copy(nose).multiplyScalar(planar)
          velocity.lerp(basis,-Math.expm1(-tick*(2.6+.036*s.stability))).setLength(planar)
        }
        velocity.addScaledVector(up,vertical)
      }
      const accel=(23+.72*s.acceleration)*(precision ? .1 : s.boosting?2.28:1)
      velocity.addScaledVector(nose,tick*power*accel)
      velocity.addScaledVector(up,tick*lift*s.acceleration*(precision ? .087 : .81))
      const limit=precision?8:s.maxSpeed*(s.boosting?1:.76)
      velocity.clampLength(0,Math.max(limit,speed))
    }
    s.vx=velocity.x;s.vy=velocity.y;s.vz=velocity.z
    s.x+=s.vx*tick;s.y+=s.vy*tick;s.z+=s.vz*tick
    s.speed=velocity.length()
    s.stopDist=s.speed*s.speed/(2*stopping)
    if(Math.hypot(s.vx,s.vz)>1e-9)s.course=Math.atan2(s.vx,-s.vz)
  }

  function step(input={},dt=1/60){
    if(state.hit || !Number.isFinite(dt) || dt<=0)return state
    if(!state.started && !(input.z>0 || input.boost))return state
    state.started=true
    const s=state.ship
    if(input.pressed?.has('KeyM'))s.assist=!s.assist
    if(!s.flip && input.pressed?.has('KeyF')){
      rates.set(0,0,0)
      s.flip={from:s.bearing,elapsed:0}
    }
    carry+=Math.min(dt,.25)
    while(carry+1e-10>=tick && !state.hit){
      carry-=tick
      aim(input)
      move(input)
      state.elapsed=s.elapsed=++ticks*tick
      state.remaining=s.protection=duration-state.elapsed
      if(state.remaining>0)scan(state)
      if(state.elapsed>=warningAt)fragments(state,rotation,velocity)
    }
    return state
  }
  reset()
  return {state,step,reset}
}
