import {Vector3} from 'three'
import {axis} from './flight.mjs'
import {createTracers} from './escape-tracers.js'

const modes=['pulse','scatter','laser']
const weapons={
 pulse:{color:0x65f6ff,damage:.19,heat:.048,reload:.095},
 scatter:{color:0xffad49,damage:.28,heat:.18,reload:.38},
 laser:{color:0xcb84ff,damage:1.15,heat:.26,reload:.5},
 counter:{color:0xffd557,damage:1.55,heat:0,reload:.16}
}
const vectors=['lead','impact','muzzle','rayFrom','rayTo']
const timers={flash:.084,confirm:.145,interrupt:.8,reward:1.4,ray:.145,counter:1,counterFlash:.68}
const speed=1070
export function gunStats(level=0){
 return {scatter:6+level*4,laser:3+level*2,power:1+level*.15}
}

export function createGun(scene,g,hit){
 const tracers=createTracers(scene,g)
 const gun={bolts:[],...Object.fromEntries(vectors.map(key=>[key,new Vector3()]))}
 const dir=new Vector3(),diff=new Vector3(),start=new Vector3(),delta=new Vector3()
 let stats
 function select(mode){
  gun.mode=gun.ammo[mode]===0?'pulse':mode
  gun.color=weapons[gun.mode].color
 }
 function stop(){
  gun.target=null
  gun.bolts.length=0
  gun.firing=false
  for(const key in timers)gun[key]=0
  tracers.clear()
 }
 function reset(){
  stop()
  const level=g.trial?.levels?.salvo??0
  stats=gunStats(level)
  Object.assign(gun,{level,ammo:{scatter:stats.scatter,laser:stats.laser},
   heat:0,locked:false,cd:0,held:0,side:1,critical:false,hitColor:0xffffff,rayColor:weapons.laser.color})
  select('pulse')
 }
 function supply(){
  gun.ammo.scatter=Math.min(stats.scatter,gun.ammo.scatter+2)
  gun.ammo.laser=Math.min(stats.laser,gun.ammo.laser+1)
  gun.reward=1
 }
 function counter(){
  gun.counter=2.5
  gun.heat=gun.cd=0
  gun.locked=false
  g.combatAudio?.('graze')
 }
 function aim(nose){
  let best=Infinity,target=null
  for(const m of g.escapeEnemies){
   if(!m.active||m.destroyed)continue
   const z=diff.subVectors(m.core,g.p).dot(nose)
   if(z<2||z>620)continue
   const offset=diff.addScaledVector(nose,-z).length()
   if(offset>z*.335+m.rad)continue
   const score=offset*3+z*.38-(m===gun.target?48:0)-(m.weak?140:0)-m.warning*46
   if(score<best){best=score;target=m}
  }
  gun.target=target
  if(!target)return
  gun.lead.copy(target.core)
  if(!gun.counter&&gun.mode!=='laser'){
   // Bolts inherit the ship's velocity. Lead only the flyer's relative drift.
   diff.subVectors(target.velocity,g.v).clampLength(0,90)
   gun.lead.addScaledVector(diff,g.p.distanceTo(target.core)/speed)
  }
 }
 // Swept segment vs. the core. A quick projectile can cross the entire
 // target between frames. A rail beam pierces each body along its path.
 function trace(a,b,mode){
  const laser=mode==='laser'||mode==='counter'
  const length=delta.subVectors(b,a).lengthSq()
  let first=null,near=Infinity
  for(const m of g.escapeEnemies){
   if(!m.active||m.destroyed)continue
   const t=Math.max(0,Math.min(1,diff.subVectors(m.core,a).dot(delta)/length))
   const radius=m.rad+(laser?3:1)
   if(diff.addScaledVector(delta,-t).lengthSq()>radius*radius)continue
   if(laser)hit(m,weapons[mode].damage*stats.power,mode)
   if(t<near){first=m;near=t}
  }
  if(!first)return false
  if(!laser)hit(first,weapons[mode].damage*stats.power,mode)
  gun.impact.lerpVectors(a,b,near)
  gun.hitColor=weapons[mode].color
  gun.confirm=1
  return true
 }
 function fire(nose){
  const mode=gun.counter>0?'counter':gun.mode
  const {muzzle}=gun,weapon=weapons[mode]
  gun.side*=-1
  muzzle.copy(g.p).add(axis(g,gun.side*1.38,-.32,-2.2))
  if(gun.target)dir.subVectors(gun.lead,muzzle).normalize()
  else dir.copy(nose)
  if(mode==='counter'){
   gun.counter=0
   gun.counterFlash=1
  }
  if(mode==='laser'||mode==='counter'){
   gun.rayColor=weapon.color
   gun.ray=1
   gun.rayFrom.copy(muzzle)
   gun.rayTo.copy(muzzle).addScaledVector(dir,680)
   trace(gun.rayFrom,gun.rayTo,mode)
  }else{
   const n=mode==='scatter'?3:0
   const wing=axis(g,1,0,0)
   for(let i=-n;i<=n;i++){
    const v=dir.clone().addScaledVector(wing,i*.054).normalize().multiplyScalar(speed).add(g.v)
    gun.bolts.push({p:muzzle.clone(),v,life:.62,mode,color:gun.color})
   }
  }
  if(mode in gun.ammo)gun.ammo[mode]--
  gun.flash=1
  gun.cd=weapon.reload
  gun.heat=Math.min(1,gun.heat+weapon.heat)
  g.combatAudio?.(mode==='counter'?'surge':'fire')
  if(gun.heat>=1){
   gun.locked=true
   g.combatAudio?.('overheat')
  }
 }
 function step(dt,keys){
  for(const key in timers)gun[key]=Math.max(0,gun[key]-dt/timers[key])
  gun.cd=Math.max(0,gun.cd-dt)
  const mask=+keys.has('Digit1')|keys.has('Digit2')<<1|keys.has('Digit3')<<2|keys.has('KeyR')<<3
  const pressed=mask&~gun.held
  gun.held=mask
  if(pressed&8){
   let i=modes.indexOf(gun.mode)
   do{i=(i+1)%modes.length}while(gun.ammo[modes[i]]===0)
   select(modes[i])
  }
  for(let i=0;i<3;i++)if(pressed&(1<<i))select(modes[i])
  if(!gun.cd&&gun.ammo[gun.mode]===0)select('pulse')
  const down=keys.has('KeyJ')
  if(!down||gun.locked)gun.heat=Math.max(0,gun.heat-dt*(gun.locked ? .85 : .56))
  if(gun.heat<=.23)gun.locked=false
  gun.firing=down&&!gun.locked
  for(let i=gun.bolts.length-1;i>=0;i--){
   const b=gun.bolts[i]
   start.copy(b.p)
   b.p.addScaledVector(b.v,dt)
   b.life-=dt
   if(trace(start,b.p,b.mode)||b.life<=0)gun.bolts.splice(i,1)
  }
  const nose=axis(g,0,0,-1)
  aim(nose)
  if(gun.firing&&!gun.cd)fire(nose)
  tracers.render(gun)
 }
 function snapshot(){
  const data={...gun,target:gun.target?.i??null,ammo:{...gun.ammo},
   bolts:gun.bolts.map(b=>({...b,p:b.p.toArray(),v:b.v.toArray()}))}
  for(const key of vectors)data[key]=gun[key].toArray()
  return data
 }
 function restore(data){
  reset()
  if(!data)return
  const saved={...data,ammo:{...data.ammo},target:g.zoneTargets[data.target]??null,
   bolts:data.bolts.map(b=>({...b,p:new Vector3(...b.p),v:new Vector3(...b.v)}))}
  for(const key of vectors)saved[key]=gun[key].fromArray(data[key])
  Object.assign(gun,saved)
  stats=gunStats(gun.level)
  tracers.render(gun)
 }
 g.gun=gun
 reset()
 return {step,stop,reset,supply,counter,snapshot,restore}
}
