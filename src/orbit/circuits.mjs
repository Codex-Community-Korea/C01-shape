import {Vector3,MathUtils} from 'three'
import {strike} from './damage.mjs'
import {impact} from './flight.mjs'
import {hullRadius} from './kite-barrier.mjs'
const {abs,sin,cos,hypot,max,min,exp,PI}=Math
const V=(...a)=>new Vector3(...a),clamp=MathUtils.clamp, smooth=MathUtils.smoothstep
// Stable numeric IDs keep the original four environments in the save format.
export const routes=[
 ['토성의 고리','CASSINI',0,0x92ecff,4,28,'고리 면을 가로지르는 얼음 떼를 피하세요. 고속으로 통과하면 부스트가 충전됩니다.'],
 ['소행성 지대','TROJAN',1,0xffb565,3,32,'공전하는 암석의 이동 방향을 보고 빈틈을 찾으세요. 주황색 경보는 예상 충돌 시간입니다.'],
 ['화성 협곡','VALLES',2,0x89ffe0,2,36,'협곡을 따라 저공비행하세요. 바닥의 높이가 계속 바뀌므로 지상고를 확인하세요.'],
 ['태양 근접 코스','PERIHELION',3,0x84eaff,5,29,'강한 추력은 열을 쌓습니다. 게이트를 통과해 냉각하고 과열 시 엔진을 쉬게 하세요.'],
 ['미래 우주도시','LUMEN',4,0x23f4ff,2,37,'타워 사이를 선회하며 연결교 아래로 통과하세요. 기체가 옆으로 흐를 때 보조 추력을 쓰세요.'],
 ['얼음 위성','RIME',5,0xffb046,3,26,'빙하 속 통로가 좁아집니다. 천장과 바닥을 번갈아 확인하세요.'],
 ['우주 폐기물 지대','SALVAGE',6,0xafff63,4,31,'회전하는 폐위성의 양쪽 패널도 위험합니다. 접근 경보가 뜨면 미리 옆으로 이동하세요.'],
 ['화산 행성','CALDERA',7,0x8affeb,4,33,'주황색으로 빛나는 분화구가 곧 폭발합니다. 상승하거나 옆으로 피하세요.'],
 ['목성 대기권','TEMPEST',8,0xffe880,5,35,'번개가 비치는 폭풍 벽에서는 횡풍과 롤이 강해집니다. 표시된 바람의 반대쪽으로 보정하세요.'],
 ['블랙홀 주변','UMBRA',9,0xddaeff,5,34,'중력이 비행 경로를 휘게 합니다. 가속 방향을 미리 보정하고 포획 경계에서 벗어나세요.']
]
export const order=[4,2,5,1,6,0,7,8,3,9]
export const hole=V(528,210,-2470)
export function line(k,z,free=false){
 const q=z*.001,t=q*1.47,s=[1,1.32,0,1.45][k]
 let x,y
 switch(k){
 case 2:x=126*sin(q*2.84)+40*sin(q*5.1);y=31*sin(q*4.1)+15*sin(q*1.87);break
 case 4:x=125*sin(q*2.72)-41*sin(q*5.44);y=72*sin(q*2.3)-26*sin(q*4.6);break
 case 5:x=94*sin(q*3.79);y=67*sin(q*4.23)-18*sin(q*1.5);break
 case 6:x=155*sin(q*2.18)-55*sin(q*4.71);y=110*sin(q*3.25);break
 case 7:x=131*sin(q*2.89);y=43*sin(q*4.46)+22*sin(q*2);break
 case 8:x=152*sin(q*2.06);y=98*sin(q*2.97)-36*sin(q*4.69);break
 case 9:x=170*sin(q*2.11)+216*Math.exp(-((q-2.8)**2)/.7);y=-98*sin(q*2.67);break
 default:x=(97*sin(1.62*t+k)-97*sin(k)+43*sin(t*2.63))*s;y=(95*sin(t*1.86)-44*sin(t*3.44+k)+44*sin(k))*s
 }
 const a=free?smooth(z,735,1430):1
 return V(x*a,y*a,-z)
}
export const passWidth=(g,z)=>g.free?1-smooth(abs(z-548),180,420):0
export function section(g,z){
 const k=g.route,p=line(k,z,g.free),extra=passWidth(g,z)*157
 let w=78+9*sin(z*.013)+extra,h=57+extra
 if(k===5){w=56+11*sin(z*.011)+extra;h=51+9*cos(z*.014)+extra}
 if(k===7)w=129+21*sin(z*.007)+extra
 if(k===4){w=84+extra;h=155+extra}
 return {x:p.x,y:p.y,w,h}
}
export const storm=(z,t)=>Math.pow(.5+.5*cos((z-335)*.0114+t*.43),3)
export const vents=[238,614,1055,1420,1910,2230,2670,3110,3560,3880,4320,4610,5000]
export function eruption(i,t){
 const phase=(t*.29+i*.436+.04)%1
 return {warning:phase<.30,fire:smooth(phase,.295,.39)*(1-smooth(phase,.64,.85)),phase}
}
export function resetConditions(g){
 Object.assign(g,{heat:0,overheat:false,threat:null,wind:V(),turbulence:0,gravity:0,alt:0,plume:0,eruptionWarning:'',flares:0,fast:0,respawns:0})
}
// Initial angles in radians for the five crossings after gates 3, 7, 11, 15 and 19.
// The same orbits run for every ship, regardless of player input or equipment.
const escapePhases=[11.1,6.2,1.5,3.65,0]
export function makeHazards(g){
 g.movers=[]
 const k=g.route
 if(![0,1,6].includes(k))return
 const count=k===6?38:k===1?62:90
 for(let i=0;i<count;i++){
  const core=i<19
  const z=core?256+i*265:88+((i*577)%5240)
  const hub=line(k,z,g.free)
  const side=(i%2?1:-1)
  const lane=g.free&&z<820?200:core?0:55+i*11%135
  const rad=k===6?5.5+(i%3):k===0?2+i%4:7+i%9
  const origin=hub.clone()
  origin.x+=lane*side;origin.y+=core?side*5:cos(i*12)*53
  const a={i,z,origin,rad,omega:(.34+.064*(i%6))*(k===0?1.63:1),phase:i*5.47+.55,
    amplitude:core?(k===0?70:56):33,pos:V(),velocity:V(),axis:V()}
  if(g.trial && !g.story && core){
   if(i%4===2){
    // Let the existing collision warning flag each crossing. A pilot can
    // sidestep, use a shield charge or intercept the approaching rock.
    a.amplitude=12;a.rad=14;a.origin.y=hub.y
    a.phase=escapePhases[(i-2)/4]
   }
   // An early boost reaches the bend at gate 9 before it clears.
   if(i===8)a.phase=5.2
   if(i===15)a.phase+=PI/2
  }
  g.movers.push(a);moveHazard(a,0)
 }
}
export function moveHazard(m,t){
 const a=m.phase+t*m.omega,b=t*(.7+m.i%3*.1)+m.phase
 m.pos.copy(m.origin).add(V(m.amplitude*sin(a),18*sin(1.5*a),17*cos(a)))
 m.velocity.set(m.amplitude*cos(a),27*cos(1.5*a),-17*sin(a)).multiplyScalar(m.omega)
 m.axis.set(cos(b),sin(b),.31*sin(b*.73)).normalize()
}
function recover(g){
 const pos=g.next?g.gates[g.next-1].position:V()
 g.p.copy(pos);g.v.set(0,0,0);g.speed=0;g.hit=.55;g.flash=1.5;g.respawns++
 g.penalty+=g.free?0:3;g.msg='중력 포획 · 안전 지점 복귀'
}
// A tunnel bends along world -Z. Include that slope in the normal, otherwise
// a straight run into an approaching wall would slide silently along it.
function slopeContact(g,z,field,dx,dy,kind){
 const gap=field(section(g,z))
 const dz=field(section(g,z-.5))-field(section(g,z+.5))
 const n=V(dx,dy,dz),magnitude=max(1e-5,n.length())
 impact(g,n.divideScalar(magnitude),-gap/magnitude,kind)
}
function surface(g){
 const p=g.p,k=g.route,z=-p.z
 const {x,y,w,h}=section(g,z),dx=p.x-x,dy=p.y-y
 g.alt=dy+h
 g.ceiling=h-dy
 if(z<-250||z>5630){g.alt=g.ceiling=Infinity;return}
 if(k===5){
  const r=hypot(dx/w,dy/h),bound=1-3/min(w,h)
  const span=h*Math.sqrt(max(0,1-(dx/w)**2))
  g.alt=max(0,span+dy);g.ceiling=max(0,span-dy)
  if(r>bound&&r<1.6){
   slopeContact(g,z,s=>1-3/min(s.w,s.h)-hypot((p.x-s.x)/s.w,(p.y-s.y)/s.h),
    -dx/(r*w*w),-dy/(r*h*h),'ice')
  }
  return
 }
 if(g.alt<3)slopeContact(g,z,s=>p.y-s.y+s.h-3,0,1,k===4?'metal':k===7?'lava':'rock')
 if(k===2||k===7){
  const wall=w+max(0,dy)*.12
  if(dy<204&&abs(dx)>wall-4&&abs(dx)<wall+48){
   slopeContact(g,z,s=>s.w+max(0,p.y-s.y)*.12-abs(p.x-s.x)-4,-Math.sign(dx),dy>0?.12:0,'rock')
  }
 }
 if(k===4){
  for(const b of g.blocks){
   if(abs(p.z-b.z)>b.d+2||abs(p.x-b.x)>b.w+2||abs(p.y-b.y)>b.h+2)continue
   let ox=p.x-b.x,oy=p.y-b.y,oz=p.z-b.z
   const X=b.w+2-abs(ox),Y=b.h+2-abs(oy),Z=b.d+2-abs(oz)
   const l=min(X,Y,Z)
   impact(g,l===X?V(Math.sign(ox)||1,0,0):l===Y?V(0,Math.sign(oy)||1,0):V(0,0,Math.sign(oz)||1),l)
  }
 }
}
function moving(g){
 let closest=2.8
 g.threat=null
 for(const m of g.movers){
  if(m.destroyed)continue
  moveHazard(m,g.time)
  if(abs(g.p.z-m.pos.z)>1100)continue
  const v=g.v.clone().sub(m.velocity),d=g.p.clone().sub(m.pos)
  const junk=g.route===6
  const eta=-d.dot(v)/max(1,v.lengthSq())
  if(eta>0&&eta<closest&&d.clone().addScaledVector(v,eta).length()<m.rad+(junk?23:12)){
   closest=eta;g.threat={m,eta}
  }
  if(d.lengthSq()>1500)continue
  let r=m.rad+hullRadius(g)
  if(junk){
   // The two spinning arrays have separate contact volumes from the central bus.
   const arm=clamp(d.dot(m.axis),-19,19)
   if(d.length()>=r){d.addScaledVector(m.axis,-arm);r=5.7}
  }
  const dist=d.length()
  if(dist<r){
   g.v.sub(m.velocity)
   impact(g,dist?d.divideScalar(dist):V(0,1,0),r-dist,junk?'metal':g.route===0?'ice':'rock',m.velocity,junk?null:m)
   g.v.add(m.velocity);g.speed=g.v.length()
  }
 }
}
export function environment(g,dt){
 const k=g.route,t=g.time,z=-g.p.z
 // Keep the training dock and the launch point sheltered.
 const f=smooth(z,g.free?760:15,g.free?1050:115)
 if(g.movers.length)moving(g)
 if([2,4,5,7].includes(k))surface(g)
 if(k===9){
  const dir=hole.clone().sub(g.p),d=dir.length()
  g.gravity=f*min(96,14500000/(d*d+90000))
  if(d<177){recover(g);return}
  g.v.addScaledVector(dir.normalize(),dt*g.gravity)
 }
 if(k===8){
  const a=storm(z,t)
  const gust=f*(.14+.86*a)
  g.turbulence=gust
  g.wind.set(44*sin(t*1.4+z*.008)+16,43*cos(z*.012+t*2.3),9*cos(t*3)).multiplyScalar(gust)
  g.v.addScaledVector(g.wind,dt)
  g.attitude.multiply(g.tempQ.setFromAxisAngle(g.rollAxis,dt*gust*(.58*sin(t*3.2)+.21*cos(z*.021)))).normalize()
 }
 if(k===3){
  g.flares=f*(.5+.5*sin(.007*z+.58*t))**3
  g.heat=clamp(g.heat+dt*(f*(g.boost?46:g.thrust>0?14:0)+19*g.flares-11),0,100)
  if(g.heat>=100&&!g.overheat){g.overheat=true;g.msg='과열 · 추진력 제한';g.flash=1.5}
  if(g.heat<55)g.overheat=false
 }
 if(k===7){
  g.plume=0;g.eruptionWarning=''
  for(const [i,s] of vents.entries()){
   if(abs(z-s)>285||g.free&&s<820)continue
   const p=line(k,s,g.free),v=eruption(i,t)
   const x=p.x+sin(i*31)*16,d=hypot(g.p.x-x,z-s)
   if(d<235&&(v.warning||v.fire>.1)&&z<s+20)g.eruptionWarning=v.fire>.1?'용암 기둥 · 회피':'분출 임박'
   if(d<20&&g.p.y<p.y-57+v.fire*177&&v.fire>.05){
    g.plume=v.fire;g.v.y+=dt*244*v.fire
    if(!g.hit){
     strike(g,V(0,1,0),65*v.fire,'lava')
     g.contact?.hit(g.p.clone().add(V(0,-1.7,0)),V(0,1,0),65*v.fire,'lava',g.v)
     g.hit=.65;g.penalty+=g.free?0:1;g.msg='분화구 상승류';g.flash=.8}
   }
  }
 }
 g.speed=g.v.length()
}
export function reward(g){
 if(g.route===3){g.heat=max(0,g.heat-8);if(g.heat<55)g.overheat=false}
 if(g.route===0&&g.speed>195){g.fast++;g.fuel=min(1,g.fuel+.25);if(g.msg!=='ROLL BOOST')g.msg='ICE RUSH　+25%'}
}
