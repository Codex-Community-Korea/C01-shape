import {Vector3,Mesh,CylinderGeometry,MeshBasicMaterial,AdditiveBlending,MathUtils} from 'three'
import {makeFlyer} from './escape-creatures.js'
import {strike} from './damage.mjs'
import {chargeBarrier} from './kite-barrier.mjs'

import {createSupply} from './escape-supply.js'
import {createGun} from './escape-gun.js'
import {createSalvo} from './escape-salvo.js'

const {sin,cos,max}=Math
const idle=new Set()
const {clamp,smoothstep}=MathUtils
// Reference poses measure 2.01493 and 1.81511 model units across. Scale
// the artwork once and leave the moving wings out of the K targeting radius.
const kiteWidth=3.328
const bosses={
 sky:{scale:32*kiteWidth/2.01493,range:212,height:36,dip:15},
 space:{scale:64*kiteWidth/1.81511,range:286,height:59,dip:30}
}
// Each pair peels away after one pass. Bosses can attack again, but no
// encounter can stop an unarmed pilot passing the end of its sector.
const waves=[
 {kind:'dart',name:'침날개',from:260,to:1490,rad:12,hp:1,windup:1.15,radius:14,power:31,color:0xff662e},
 {kind:'sky',name:'폭풍날개',from:1640,to:3210,rad:35,hp:3,windup:1.55,radius:26,power:72,color:0x77eaff},
 {kind:'mantis',name:'낫날개',from:3320,to:4010,rad:15,hp:1,windup:1.05,radius:18,power:35,color:0x57ffb5},
 {kind:'space',name:'성운포식자',from:4020,to:5110,rad:39,hp:4,windup:1.45,radius:31,power:85,color:0xdf85ff}
]
// Three-ship schools flank a non-firing leader. The two wingmates take
// turns firing so the extra bodies do not add a third simultaneous salvo.
const escorts=[
 {kind:'bell',name:'별해파리',rad:14,hp:1,windup:1.22,radius:14,power:31,color:0xffbc38},
 {kind:'ray',name:'은하가오리',rad:16,hp:1,windup:1.14,radius:12,power:31,color:0x34e9ff}
]
const routes={dart:['dart','bell','mantis','ray'],sky:['ray','bell','dart'],
 mantis:['mantis','ray','bell'],space:['bell','ray','mantis']}
const hurtTime=.19,flashTime=.15
const flightRate=.89,shotRate=.75

export function createEscapeEnemies(scene,g){
 const enemies=g.escapeEnemies=[]
 const bolt=new CylinderGeometry(1,1,1,8).rotateX(Math.PI/2)
 for(const wave of [...waves,...escorts]){
  const sides=escorts.includes(wave)?[-1,1,2]:wave.hp===1?[-1,1]:[0]
  for(const side of sides){
   const {root,animate}=makeFlyer(wave.kind)
   const beam=new Mesh(bolt,new MeshBasicMaterial({
    color:wave.color,transparent:true,blending:AdditiveBlending,depthWrite:false
   }))
   root.visible=beam.visible=false
   root.scale.setScalar(bosses[wave.kind]?.scale??wave.rad)
   scene.add(root,beam)
   // A stable slot in the existing target list lets K, lasers, scatter fire
   // and in-flight missile replay all use the same target identity.
   const m={...wave,windup:wave.windup/shotRate,maxHp:wave.hp,side,isFlyer:true,i:g.zoneTargets.length,root,animate,beam,
    pos:root.position,velocity:new Vector3(),core:new Vector3(),mark:new Vector3(),aim:null}
   m.salvo=createSalvo(scene,g,m)
   enemies.push(m)
   g.zoneTargets.push(m)
  }
 }
 // Keep the existing launch feedback and add the equipped weapon sound.
 const onLaunch=g.onLaunch
 g.onLaunch=()=>{
  onLaunch?.call(g)
  const mode=g.shipIndex===0?g.trial?.kit?.weapon:null
  g.combatAudio?.(mode==='laser'||mode==='scatter'?mode:'missile')
 }
 const gun=createGun(scene,g,hit)
 const supply=createSupply(scene,g,()=>gun.supply(true))
 // Reuse fighter slots to keep missile and replay identities stable.
 // Spawn on elapsed time in a sector even when the pilot stops accelerating.
 const wings=new Map(enemies.filter(m=>m.side).map(({kind})=>[kind,enemies.filter(e=>e.kind===kind)]))
 let sector=null,elapsed=0,number=0,next=0
 function retire(m){
  m.active=m.root.visible=m.beam.visible=m.weak=false
  m.flash=m.warning=0
  m.aim=null
  m.salvo.clear()
  if(g.escapeTarget===m)g.escapeTarget=null
  if(g.gun.target===m)g.gun.target=null
 }
 function prepare(m){
  Object.assign(m,{hp:m.maxHp,age:0,hurt:0,destroyed:false,attacks:0,
   delay:m.side>0?1.01:.34,lockX:0,lockY:0,stagger:0,guard:0,formation:0})
  m.pos.set(0,0,0)
  m.velocity.set(0,0,0)
 }
 function stop(){
  g.escapeTarget=null
  sector=null
  for(const m of enemies)retire(m)
  gun.stop()
  supply.stop()
 }
 function reset(){
  stop()
  number=elapsed=next=0
  for(const m of enemies)prepare(m)
  gun.reset()
  supply.reset()
 }
 function deploy(s,dt){
  const zone=waves.find(w=>s>=w.from&&s<w.to)
  if(sector!==zone){
   for(const m of enemies)if(m.active)retire(m)
   sector=zone
   number=elapsed=0
   next=zone?.hp>1?3.3:0
   if(zone?.hp>1){
    const boss=enemies.find(m=>m.kind===zone.kind)
    if(!boss.destroyed){
     boss.active=true
     boss.delay=.34
    }
   }
  }
  if(!sector)return
  elapsed+=dt
  if(elapsed<next||s>sector.to-70)return
  const order=routes[sector.kind]
  const wing=wings.get(order[number%order.length])
  for(const m of wing){
   prepare(m)
   m.active=true
   m.formation=number%3
  }
  number++
  next=elapsed+(sector.hp>1?2.85:2.05)
 }
 function hit(m,amount=1,mode=null){
  if(!m.active||m.destroyed)return
  const weak=m.weak
  m.hurt=mode ? .46 : 1
  if(mode)g.gun.critical=weak
  if(weak){
   m.guard=max(0,m.guard-(mode==='counter'?4:mode==='laser'||!mode?2:1))
   if(!m.guard){
    m.weak=false
    m.stagger=1.05
    m.delay=1.4
    m.aim=null
    m.warning=0
    m.salvo.clear()
    g.gun.interrupt=1
    g.combatAudio?.('interrupt')
   }
  }
  m.hp=max(0,m.hp-amount*(weak&&mode?1.2:1))
  if(!m.hp){
   m.destroyed=true
   g.kills++
   retire(m)
   if(m.side&&enemies.every(e=>e.kind!==m.kind||e.destroyed))gun.supply()
  }
  g.combatAudio?.(m.destroyed?'kill':weak?'critical':'hit')
  if(!mode||m.destroyed){
   g.onBurst?.(m)
   g.msg=m.name+(m.destroyed?' 격추':' 명중')
   g.flash=.72
  }
 }
 function fire(m){
  g.combatAudio?.(m.kind==='bell'||m.kind==='ray'?'arc':'enemy')
  const gap=m.salvo.clearance()
  m.attacks++
  m.flash=flashTime
  m.delay=m.side?1.05:1.78
  m.warning=0
  m.weak=false
  m.aim=null
  if(g.protection>0)return
  if(gap>0){
   if(gap<=6+m.radius*.23)gun.counter()
   return
  }
  const normal=new Vector3().subVectors(g.p,m.pos).normalize()
  if(g.shields>0){
   // A reflected pulse hits its source once. The hull never collides
   // with a solid surface, so skip the barrier's scenery rebound.
   const incoming=g.shipIndex===0&&g.trial.kit?.barrier==='reflect'?g.v.clone():null
   chargeBarrier(g,normal)
   g.combatAudio?.('shield')
   g.gun.hitEvent={at:g.time,x:m.lockX,y:m.lockY,loss:0,shield:true}
   if(incoming){
    g.v.copy(incoming)
    g.speed=g.v.length()
    hit(m)
   }
   g.msg=m.name+(incoming?' 공격 반사':' 공격 방어')
   g.flash=.8
   return
  }
  const before=g.lastStrike,velocity=g.v.toArray(),hull=g.damage.hull
  strike(g,normal,m.power,m.kind)
  if(g.lastStrike===before)return
  g.combatAudio?.('hull')
  g.gun.hitEvent={at:g.time,x:m.lockX,y:m.lockY,loss:g.damage.hull-hull,shield:false}
  g.contactEvent={kind:m.kind,enemy:m.name,normal:normal.toArray(),velocity,speed:m.power}
  g.hit=.65;g.flash=1;g.msg=m.name+' 피격'
 }
 function render(m,lastStep=true){
  m.root.visible=m.active&&!m.destroyed
  m.beam.visible=m.root.visible&&m.flash>0
  if(!m.root.visible)return
  m.core.copy(m.pos)
  if(!m.side)m.core.lerp(g.p,(m.kind==='space'?.48:.36)*m.root.scale.x/max(1,m.pos.distanceTo(g.p)))
  // Gun targeting needs the core every tick. Only the final pose and
  // salvo buffers are drawn when several ticks share a frame.
  if(!lastStep)return
  m.salvo.render()
  m.root.lookAt(g.p)
  m.root.rotateZ((m.side ? .28 : .14)*sin(m.age*2.1+m.side))
  m.animate(g.time+m.side*.27,m.warning,m.hurt)
  if(m.beam.visible){
   const beam=m.beam
   m.mark.set(m.lockX,m.lockY,g.p.z)
   beam.position.lerpVectors(m.pos,m.mark,.5)
   beam.lookAt(m.mark)
   const r=m.flash/flashTime
   const width=(m.side ? .65 : 1.8)*r
   beam.scale.set(width,width,m.pos.distanceTo(m.mark))
   beam.material.opacity=r
  }
 }
 const prior=new Vector3()
 function step(dt,keys=idle,lastStep=true){
  const s=-g.p.z
  deploy(s,dt)
  for(const m of enemies){
   if(!m.active)continue
   if(m.side&&m.age*flightRate>=2.85){retire(m);continue}
   prior.copy(m.pos)
   m.stagger=max(0,m.stagger-dt)
   m.age+=dt
   m.hurt=max(0,m.hurt-dt/hurtTime)
   m.flash=max(0,m.flash-dt)
   // Commit to the current flight vector once. Changing course during the
   // warning moves the ship out of the blast without needing ammunition.
   m.delay-=dt
   if(m.side!==2&&(!m.side||!m.attacks)&&m.delay<=0){
    if(!m.aim){
     m.lockX=g.p.x+g.v.x*m.windup
     m.lockY=g.p.y+g.v.y*m.windup
     m.aim=m.mark
     m.weak=!m.side
     m.guard=m.side?0:m.maxHp
    }
    m.warning=clamp(-m.delay/m.windup,0,1)
    m.aim.set(m.lockX,m.lockY,g.p.z-85)
    if(m.warning===1)fire(m)
   }
   const age=m.age*flightRate
   const sweep=sin(age*(m.side?2.3:1.45))
   const flyby=m.side?smoothstep(age,2.43,2.85):smoothstep(s,m.to-120,m.to)
   const approach=1-smoothstep(age,0,.86)
   const dive=m.attacks&&m.delay>0?smoothstep(m.delay,.44,1.05):m.warning
   // Keep the route visible below the bosses. During a charge the core
   // dips towards the flight vector, inside the forward weapon envelope.
   const boss=bosses[m.kind]
   const lead=boss?boss.range+100*approach-38*dive:
    152+135*approach-dive*(m.kind==='mantis'?84:38)
   // A lab start may be nearly stationary and already pointed along
   // a turn. Follow the velocity direction even at low forward speed.
   const ahead=lead/max(1,-g.v.z)
   const entry=m.formation===1?1-2*smoothstep(age,.22,1.68):1
   const flank=m.side===2?0:m.side
   const x=boss?sweep*22:flank*((34+10*sweep)*entry+38*approach+115*flyby)
   const y=boss?boss.height+7*cos(age*1.6)-boss.dip*dive:
    m.side===2?37+8*cos(age*2):flank*(m.formation===2?30:14)+9*cos(age*2.4)
   const maxX=boss?lead*.62:108,maxY=boss?lead*.53:95
   m.pos.set(g.p.x+clamp(g.v.x*ahead,-maxX,maxX)+x,
    g.p.y+clamp(g.v.y*ahead,-maxY,maxY)+y+130*flyby,g.p.z-lead)
   if(m.age===dt)m.velocity.copy(g.v)
   else m.velocity.subVectors(m.pos,prior).multiplyScalar(1/dt)
   render(m,lastStep)
   if(g.wreck)return
  }
  supply.step(dt)
  gun.step(dt,keys)
 }
 // The recorder already stores position, velocity, destruction, and shots
 // through zoneTargets. Store the state that drives only this encounter.
 function snapshot(){
  const members=enemies.map(({age,hurt,hp,attacks,flash,delay,lockX,lockY,warning,guard,weak,stagger,formation})=>
   ({age,hurt,hp,attacks,flash,delay,lockX,lockY,warning,guard,weak,stagger,formation}))
  return {members,sector:sector?.kind,elapsed,number,next,gun:gun.snapshot(),supply:supply.snapshot()}
 }
 function restore(data){
  g.escapeTarget=null
  const legacy=Array.isArray(data)
  sector=legacy?waves.find(w=>-g.p.z>=w.from&&-g.p.z<w.to):waves.find(w=>w.kind===data.sector)
  elapsed=data.elapsed??0
  number=data.number??1
  next=data.next??2.8
  enemies.forEach((m,i)=>{
   Object.assign(m,(legacy?data:data.members)[i])
   m.aim=m.warning>0?m.mark.set(m.lockX,m.lockY,g.p.z-85):null
   if(!m.active)m.salvo.clear()
   render(m)
  })
  gun.restore(data.gun)
  supply.restore(data.supply)
 }
 return {step,reset,stop,hit,snapshot,restore}
}
