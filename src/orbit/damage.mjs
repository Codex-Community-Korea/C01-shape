// Damage fractions are ship-local. Intact = 0. A failed wing cannot be
// reattached in flight, even by the single emergency service pack.
import {hullLoad} from './kite-barrier.mjs'
const {min,max,abs,sin}=Math
const clamp=x=>min(1,max(0,x))
export const cutLine=[.6,1.5,1.6,2.1,1.75,2.3]
export function lostMotor(g,x){
 return abs(x)>=cutLine[g.shipIndex] && (x<0?g.damage.left:g.damage.right)>=.75
}
export function initSystems(g){
 g.scar=null
 g.damage={left:0,right:0,engine:0,hull:0}
 Object.assign(g,{engineOutput:1,repair:0,spares:1,wreck:0,protection:0,lastStrike:-5,alarm:'',noticeUntil:0,losses:0})
}
function notice(g,label,seconds=1.7){
 g.alarm=label;g.noticeUntil=g.time+seconds
}
// A small fast fragment penetrates the aft assembly. Unlike a boulder it
// doesn't bounce the whole ship back or rip off the spar on first contact.
export function fragmentStrike(g,direction,speed){
 const side=direction.x<0?'left':'right',d=g.damage
 const load=clamp((speed/185)**2)
 g.scar={direction,severity:load}
 g.lastStrike=g.time
 d.hull=load*(.36+.12*abs(direction.y))
 d.engine=load*(.22+.52*direction.z)
 d[side]=min(.74,load*(.14+1.06*abs(direction.x)))
 d[side==='left'?'right':'left']=load*.08
 return d[side]>d.engine?side:'engine'
}
// First the struck feed line fails, then the remaining engine cuts out.
// Sample from impact time so a dropped frame cannot skip either failure.
export function cascadeFailure(g){
 const {elapsed:t,initial,report}=g.impact
 const ramp=(start,end)=>{
  const x=clamp((t-start)/(end-start))
  return x*x*(3-2*x)
 }
 const leak=ramp(.5,.9),cutoff=ramp(1.42,2.2)
 const d=g.damage
 d.engine=initial.engine+(1-initial.engine)*(.48*leak+.52*cutoff)
 d.hull=initial.hull+(.08+.08*initial.engine)*ramp(.74,2.17)
 g.engineOutput=1-d.engine
 g.power=initial.power*(1-cutoff)
 Object.assign(report.damage,d)
 report.engineOutput=g.engineOutput
}
export function hullReinforcement(levels={}){
 let fitted=0
 for(const key of ['drive','trim','guard','salvo']){
  const n=levels[key]
  if(Number.isInteger(n)&&n>0)fitted+=n
 }
 return min(fitted,2)
}
function hullImpact(g,raw,speed){
 if(g.mission!=='escape'||!g.trial)return raw
 const fitted=hullReinforcement(g.trial.levels)
 if(fitted===2)return raw
 const floor=min(.34,.10+(speed-12)*.006)
 const exposed=min(.95,max(raw*1.38,floor))
 return fitted===1?(raw+exposed)/2:exposed
}
export function strike(g,normal,speed,material){
 if(!g.damage||g.wreck||g.protection>0||g.time-g.lastStrike<.32||speed<12)return
 const local=normal.clone().applyQuaternion(g.attitude.clone().invert())
 const d=g.damage,side=local.x>0?'left':'right'
 // Normal points away from the contact. A stern-first strike loads the drive.
 const lateral=abs(local.x),stern=max(0,-local.z),head=max(0,local.z)
 const blast=material==='lava'
 const severity=min(1.23,((speed-10)/157)**1.18)*(material==='ice'?.91:1)
 g.scar={direction:local.clone().negate(),severity}
 const old=d[side],engine=d.engine
 const raw=severity*(.46+.29*head+.08*abs(local.y))
 d.hull=clamp(d.hull+hullImpact(g,raw,speed)*hullLoad(g))
 d.engine=clamp(d.engine+severity*(blast?1.22:.22+.87*stern+.49*head))
 d[side]=clamp(d[side]+severity*(.11+1.09*lateral))
 const other=side==='left'?'right':'left'
 d[other]=clamp(d[other]+severity*.11)
 if(d.left>=.75)d.left=1
 if(d.right>=.75)d.right=1
 g.lastStrike=g.time;g.repair=0
 if(d.hull>=1){
  g.wreck=1.8;g.losses++;g.returnView=g.cockpit;g.cockpit=false;g.shot=0
  d.left=d.right=d.engine=1
  g.v.multiplyScalar(.16);g.power=g.engineOutput=g.speed=g.thrust=0
  g.sling=0;g.boost=false;g.flip=null
  return
 }
 if(old<.75&&d[side]>=.75)notice(g,(side==='left'?'왼쪽':'오른쪽')+' 날개 이탈 · 롤 보정 필요')
 else if(engine<.75&&d.engine>=.75)notice(g,'엔진 고장 · 부스트 차단')
 else if(d.hull>.65)notice(g,'선체 위험 · 추가 충돌 주의')
 else notice(g,blast?'분출열 · 엔진 손상':lateral>.48?(side==='left'?'왼쪽':'오른쪽')+' 날개 손상':'충격 감지 · 선체 손상',1.2)
}
export function updateSystems(g,keys,dt){
 const d=g.damage
 if(!d)return
 g.protection=max(0,g.protection-dt)
 if(g.spares&&keys.has('KeyB')&&(d.hull>0||d.engine>0)){
  g.repair=min(1,g.repair+dt/1.5)
  if(g.repair>=1-1e-9){
   d.hull=max(0,d.hull-.48);d.engine=max(0,d.engine-.68)
   for(const k of ['left','right'])if(d[k]<.75)d[k]=max(0,d[k]-.36)
   g.spares--;g.repair=0;notice(g,'응급 수리 완료')
  }
 }else g.repair=0
 const stalled=d.engine>=.75&&sin(g.time*12.8+.67*sin(g.time*28))>.58
 const lost=Number(d.left>=.75)+Number(d.right>=.75)
 g.engineOutput=(1-.50*d.engine)*(1-.13*lost)*(stalled?.17:1)*(g.overheat?.34:1)*(g.repair?.28:1)
}
export function restoreCheckpoint(g){
 const previous=g.next?g.gates[g.next-1].position:null
 const cp=g.returnView,losses=g.losses,spares=g.spares
 initSystems(g)
 g.losses=losses;g.spares=spares;g.protection=2
 g.p.set(0,0,0);if(previous)g.p.copy(previous)
 g.v.set(0,0,0);g.speed=g.hit=g.power=g.thrust=g.heat=g.flash=0
 g.overheat=false;g.cockpit=cp;g.fuel=max(.35,g.fuel)
 g.penalty+=g.free?0:4
 notice(g,g.free?'출발 지점 복귀':'체크포인트 복귀　+4.0 s')
}
