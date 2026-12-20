import {Vector3,Mesh,CylinderGeometry,MeshBasicMaterial,AdditiveBlending,MathUtils} from 'three'
import {makeFlyer} from './escape-creatures.js'
import {strike} from './damage.mjs'
import {chargeBarrier} from './kite-barrier.mjs'

const {sin,cos,max,hypot}=Math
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
 {kind:'dart',name:'침날개',from:260,to:1490,rad:12,hp:1,windup:1.15,radius:14,power:45,color:0xff662e},
 {kind:'sky',name:'폭풍날개',from:1640,to:3210,rad:35,hp:3,windup:1.55,radius:26,power:72,color:0x77eaff},
 {kind:'mantis',name:'낫날개',from:3320,to:4010,rad:15,hp:1,windup:1.05,radius:18,power:52,color:0x57ffb5},
 {kind:'space',name:'성운포식자',from:4020,to:5110,rad:39,hp:4,windup:1.45,radius:31,power:85,color:0xdf85ff}
]
const hurtTime=.19,flashTime=.15

export function createEscapeEnemies(scene,g){
 const enemies=g.escapeEnemies=[]
 const bolt=new CylinderGeometry(1,1,1,8).rotateX(Math.PI/2)
 for(const wave of waves){
  for(const side of wave.hp===1?[-1,1]:[0]){
   const {root,animate}=makeFlyer(wave.kind)
   const beam=new Mesh(bolt,new MeshBasicMaterial({
    color:wave.color,transparent:true,blending:AdditiveBlending,depthWrite:false
   }))
   root.visible=beam.visible=false
   root.scale.setScalar(bosses[wave.kind]?.scale??wave.rad)
   scene.add(root,beam)
   // A stable slot in the existing target list lets K, lasers, scatter fire
   // and in-flight missile replay all use the same target identity.
   const m={...wave,maxHp:wave.hp,side,isFlyer:true,i:g.zoneTargets.length,root,animate,beam,
    pos:root.position,velocity:new Vector3(),mark:new Vector3(),aim:null}
   enemies.push(m)
   g.zoneTargets.push(m)
  }
 }
 function retire(m){
  m.active=m.root.visible=m.beam.visible=false
  if(m.aim)m.delay=.34
  m.flash=0
  m.aim=null
  m.warning=0
  if(g.escapeTarget===m)g.escapeTarget=null
 }
 function stop(){
  g.escapeTarget=null
  for(const m of enemies)retire(m)
 }
 function reset(){
  stop()
  for(const m of enemies){
   Object.assign(m,{hp:m.maxHp,age:0,hurt:0,destroyed:false,attacks:0,flash:0,
    delay:m.side>0?1.12:.34,lockX:0,lockY:0})
   m.pos.set(0,0,0)
   m.velocity.set(0,0,0)
  }
 }
 function hit(m){
  if(!m.active||m.destroyed||m.hurt>0)return
  m.hurt=1
  if(--m.hp===0){
   m.destroyed=true
   g.kills++
   retire(m)
  }
  g.onBurst?.(m)
  g.msg=m.name+(m.destroyed?' 격추':' 명중')
  g.flash=.72
 }
 function fire(m){
  m.attacks++
  m.flash=flashTime
  m.delay=1.05
  m.warning=0
  m.aim=null
  if(g.protection>0||hypot(m.lockX-g.p.x,m.lockY-g.p.y)>m.radius)return
  const normal=new Vector3().subVectors(g.p,m.pos).normalize()
  if(g.shields>0){
   // A reflected pulse hits its source once. The hull never collides
   // with a solid surface, so skip the barrier's scenery rebound.
   const incoming=g.shipIndex===0&&g.trial.kit?.barrier==='reflect'?g.v.clone():null
   chargeBarrier(g,normal)
   if(incoming){
    g.v.copy(incoming)
    g.speed=g.v.length()
    hit(m)
   }
   g.msg=m.name+(incoming?' 공격 반사':' 공격 방어')
   g.flash=.8
   return
  }
  const before=g.lastStrike,velocity=g.v.toArray()
  strike(g,normal,m.power,m.kind)
  if(g.lastStrike===before)return
  g.contactEvent={kind:m.kind,enemy:m.name,normal:normal.toArray(),velocity,speed:m.power}
  g.hit=.65;g.flash=1;g.msg=m.name+' 피격'
 }
 function render(m){
  m.root.visible=m.active&&!m.destroyed
  m.beam.visible=m.root.visible&&m.flash>0
  if(!m.root.visible)return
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
 function step(dt){
  const s=-g.p.z
  for(const m of enemies){
   if(m.destroyed||s<m.from||s>=m.to){
    if(m.active)retire(m)
    continue
   }
   m.active=true
   m.age+=dt
   m.hurt=max(0,m.hurt-dt/hurtTime)
   m.flash=max(0,m.flash-dt)
   // Commit to the current flight vector once. Changing course during the
   // warning moves the ship out of the blast without needing ammunition.
   m.delay-=dt
   if(m.attacks<(m.side?1:3)&&m.delay<=0){
    if(!m.aim){
     m.lockX=g.p.x+g.v.x*m.windup
     m.lockY=g.p.y+g.v.y*m.windup
     m.aim=m.mark
    }
    m.warning=clamp(-m.delay/m.windup,0,1)
    m.aim.set(m.lockX,m.lockY,g.p.z-85)
    if(m.warning===1)fire(m)
   }
   const sweep=sin(m.age*(m.side?2.3:1.45))
   const flyby=smoothstep(s,m.to-120,m.to)
   const approach=1-smoothstep(m.age,0,.86)
   const dive=m.attacks&&m.delay>0?smoothstep(m.delay,.44,1.05):m.warning
   // Keep the route visible below the bosses. During a charge the core
   // dips towards the flight vector, inside the forward weapon envelope.
   const boss=bosses[m.kind]
   const lead=boss?boss.range+100*approach-38*dive:
    152+135*approach-dive*(m.kind==='mantis'?84:38)
   // A lab start may be nearly stationary and already pointed along
   // a turn. Follow the velocity direction even at low forward speed.
   const ahead=lead/max(1,-g.v.z)
   const x=boss?sweep*22:m.side*(39+13*sweep+115*flyby)
   const y=boss?boss.height+7*cos(m.age*1.6)-boss.dip*dive:m.side*14+9*cos(m.age*2.4)
   const maxX=boss?lead*.62:108,maxY=boss?lead*.53:95
   m.pos.set(g.p.x+clamp(g.v.x*ahead,-maxX,maxX)+x,
    g.p.y+clamp(g.v.y*ahead,-maxY,maxY)+y+130*flyby,g.p.z-lead)
   m.velocity.copy(g.v)
   render(m)
   if(g.wreck)return
  }
 }
 // The recorder already stores position, velocity, destruction, and shots
 // through zoneTargets. Store the state that drives only this encounter.
 function snapshot(){
  return enemies.map(({age,hurt,hp,attacks,flash,delay,lockX,lockY,warning})=>
   ({age,hurt,hp,attacks,flash,delay,lockX,lockY,warning}))
 }
 function restore(data){
  g.escapeTarget=null
  enemies.forEach((m,i)=>{
   Object.assign(m,data[i])
   m.aim=m.warning>0?m.mark.set(m.lockX,m.lockY,g.p.z-85):null
   render(m)
  })
 }
 return {step,reset,stop,hit,snapshot,restore}
}
