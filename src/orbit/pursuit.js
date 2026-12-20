import * as T from 'three'
import {impact} from './flight.mjs'
import {plume} from './exhaust.js'
import jets from './engines.json'

// The course is defined in the carrier's own frame. The leader follows its
// own throttle profile, so coasting, braking and overtaking change separation.
function sample(p,s){
 const x=s*.0078
 p.set(11*Math.sin(x)+3.4*Math.sin(2*x+.3),
       4+7*Math.cos(.84*x+.4)+3*Math.sin(1.33*x),950-s)
 return p
}

export function pursuit(scene,g,lead,id,stats,glow){
 const dock=g.kepler
 const ship=new T.Group()
 ship.name='KEPLER / PACE'
 ship.add(lead);scene.add(ship)
 const trails=[]
 for(const [x,y,z,r] of jets[id]){
  const tail=new T.Group()
  tail.position.set(x,y,z);ship.add(tail)
  glow(tail,0,0,.05,0xff8137,8*r,1.4)
  plume(tail,r,0xff6625)
  trails.push(tail)
 }
 const local=new T.Vector3(),a=local.clone(),b=a.clone(),axis=a.clone(),relative=a.clone()
 const down=new T.Vector3(0,0,-1)
 const rotation=new T.Quaternion(),bank=new T.Quaternion()
 const [vmax,acc]=stats
 const p=g.pursuit={active:false,position:ship.position,velocity:new T.Vector3(),range:0}
 const point=s=>sample(local,s).applyQuaternion(dock.quaternion).add(dock.position)
 function pose(){
  const s=p.travel
  a.copy(point(s-1));b.copy(point(s+1))
  axis.subVectors(b,a).normalize()
  rotation.setFromUnitVectors(down,axis)
  bank.setFromAxisAngle(down,-.48*Math.sin(s*.0078)-.14*Math.sin(s*.0156))
  ship.quaternion.copy(rotation).multiply(bank)
  ship.position.copy(point(s))
  p.velocity.subVectors(b,a).multiplyScalar(.5*p.speed)
  relative.subVectors(p.position,g.p)
  p.range=relative.length()
 }
 p.reset=()=>{
  p.active=false;ship.visible=false;p.result='';p.running=false
  p.timer=0;p.tracked=0;p.travel=20;p.speed=0;p.lock=false
 }
 p.start=()=>{
  p.reset();ship.scale.setScalar(1);g.startSlip();p.active=ship.visible=true;pose()
  g.msg='W 가속 · G 조준 · 12~65 m 유지';g.flash=2.5
 }
 p.tick=dt=>{
  if(!p.active)return
  if(g.wreck||g.docked){p.reset();return}
  if(!p.running&&g.speed<.1){pose();return}
  p.running=true
  p.timer+=dt
  p.speed=Math.min(vmax*.76,p.speed+(.72*acc+23)*dt)
  p.travel+=p.speed*dt
  pose()
  const ahead=relative.dot(axis)
  const aim=relative.dot(a.set(0,0,-1).applyQuaternion(g.attitude))/Math.max(.001,p.range)
  p.lock=p.range>=12&&p.range<=65&&ahead>7&&aim>.979
  if(p.range<6){
   // Surface velocity matters when the pilot tries to boost past the leader.
   const n=relative.multiplyScalar(-1/Math.max(.001,p.range))
   if(p.range<.001)n.copy(axis).negate()
   g.v.sub(p.velocity)
   impact(g,n,6-p.range,'metal',p.velocity)
   if(g.wreck){p.reset();return}
   g.v.add(p.velocity);g.speed=g.v.length()
  }
  if(p.lock&&p.travel>330&&p.travel<1580)p.tracked+=dt
  if(p.travel>1580||p.range>230||p.timer>22){
   const complete=p.travel>1580&&p.range<=65&&ahead>0&&p.tracked>=2
   p.result=complete?'통과':'이탈'
   g.msg='추격 '+p.result+' · 포착 '+p.tracked.toFixed(1)+'초 · J 재시작'
   g.flash=4;p.active=false;p.ended=g.time
  }
 }
 g.animate.push(()=>{
  if(!ship.visible)return
  if(!p.active){
   const elapsed=g.time-p.ended
   if(elapsed>4||g.wreck){ship.visible=false;return}
   ship.position.copy(point(p.travel+p.speed*elapsed))
   ship.scale.setScalar(1-T.MathUtils.smoothstep(elapsed,3,4))
  }
  for(const tail of trails){
   tail.visible=p.running
   tail.userData.drive.clock.value=g.time
   tail.userData.drive.power.value=.4+.59*p.speed/vmax
   tail.scale.z=.34+.91*p.speed/vmax
  }
 })
 p.reset()
}
