import {queenAttack} from './barrage.mjs'
// The event clock belongs to one checkpoint. All coordinates are rail-local metres.
export const route = [
  ['화성 이륙',12,'편대 사이로 이동하며 Space 연사'],
  ['적색 협곡',14,'포대가 빛나면 사선을 벗어나세요'],
  ['대기권 돌파',12,'정예기의 궤적을 따라 K 유도탄'],
  ['성운의 여왕',Infinity,'날개에 달린 네 개의 동력핵을 파괴하세요'],
  ['얼음 회랑',14,'초록 고리로 통과하면 방어막과 유도탄 충전'],
  ['운석 소나기',12,'붉은 진입선을 피하거나 운석을 격추하세요'],
  ['붕괴하는 소행성',45,'중심핵을 부수고 초록 틈으로 탈출하세요'],
  ['지구 재진입',16,'고리 4개 중 3개를 통과하세요 · 대시하면 열이 오릅니다']
]
const ship = (kind,x,y,z,radius,hp,vz=0) => ({kind,x,y,z,radius,hp,vz})
export function schedule(chapter) {
  const events=[]
  const add=(time,o)=>events.push({time,...o})
  const flock=(time,x,y,n=5)=> {
    for(let i=0;i<n;i++) {
      const wing=(i%2 ? -1 : 1)*Math.ceil(i/2)
      add(time+.13*Math.abs(wing),{...ship('drone',x+wing*3.75,y+Math.abs(wing)*.8,-94,1.45,i===0?5:i<3?.9:2.8,22),wing,armored:i===0})
    }
  }
  const turret=(time,x,y)=>add(time,ship('sentry',x,y,-92,2.15,14,10))
  const ace=(time,x,y)=>add(time,ship('ace',x,y,-98,2,21,14))
  const rock=(time,x,y,size=2.6,vx=0)=>add(time,{...ship('rock',x,y,-99,size,size>=3?9:size>2.2?4:.9,25),vx,split:size>2.2,armored:size>=3})
  const comet=(time,side,y)=>add(time,{...ship('ice',side*18,y,-105,1.65,4,32),vx:-side*7})
  const gate=(time,x,y)=>add(time,ship('gate',x,y,-104,4.4,0,26))
  if(chapter===0) {
    flock(0,0,0)
    flock(3.45,-4,-2)
    flock(7,3,1)
    flock(8.12,-5,-3,3)
  } else if(chapter===1) {
    turret(0,-8,1)
    turret(1.6,8,-1)
    flock(4,0,-3,3)
    turret(6,-6,-2)
    ace(7.7,3,1)
    flock(9,2,0,3)
  } else if(chapter===2) {
    ace(0,-4,-1)
    rock(1,6,2,3,-1)
    rock(2.4,-7,-2)
    ace(3.6,3,0)
    rock(5,-2,2,2.6,1.4)
    flock(7,0,-2)
  } else if(chapter===4) {
    rock(0,0,0,3.7)
    rock(0,-10,3)
    rock(.8,8,0,3)
    gate(1,-5,1)
    comet(2.7,1,2)
    rock(4,-6,-2)
    gate(5.3,5,-2)
    comet(6,-1,-2)
    rock(7.3,7,0,3.4,-1.6)
    rock(8,-4,2,2)
    gate(9.4,-4,2)
    rock(1.9,11,-3,2.7,-2.9)
    rock(3.2,-11,2,3.2,2.6)
    rock(4.6,10,2,1.7,-1.4)
    rock(5.6,2,-4,2.4,-1)
    comet(7.6,1,1)
    rock(8.6,7,-2,3.1,-2)
    rock(9.6,-10,1,2.6,1.2)
  } else if(chapter===5) {
    for(let wave=0;wave<4;wave++) {
      const s=wave%2?1:-1
      for(let i=0;i<6;i++) {
        const x=(i-2.5)*4.4
        const y=((i*3+wave*2)%5-2)*2.3
        add(.35+wave*2.45+i*.085,{...ship('ice',x+s*27,y+18,-90,1.24,i%3===1?4:.9,40),vx:-s*12,vy:-8,rain:true,armored:i%3===1})
      }
    }
    gate(5,0,0)
    rock(.5,-7,1,3,2)
    rock(2.5,8,3,2.5,-1.7)
    rock(4.6,9,-3,3.3,-2.25)
    rock(6.1,-9,-2,3.3,2)
    rock(7.7,3,2,2.6,-1.25)
  }
  return events.sort((a,b)=>a.time-b.time)
}

export function moveEnemy(o,g,dt,volley) {
  const {kind,age:a}=o
  const {sin,cos,min}=Math
  if(kind==='drone'){
    o.x=o.ox+sin(2*a+o.wing)*1.65
    o.y=o.oy+sin(2.6*a+o.wing)*.9-7*Math.max(0,1-a/.94)**2
  }
  if(kind==='sentry'){
    o.y=o.oy+sin(a*1.9)
    o.vz=a<2.2?22:a<5.3?0:24
  }
  if(kind==='ace'){
    o.vz=a<1.85?32:a<4.5?0:26
    o.x=o.ox+sin(a*2.15)*6.5
    o.y=o.oy+cos(a*3.45)*3
  }
  if((kind==='sentry'||kind==='ace') && a>=o.fireAt && a<5.1){
    const angle=kind==='ace'?a*1.5:0
    const width=kind==='ace'?2:1
    const aim={x:g.ship.x,y:g.ship.y}
    for(let i=-width;i<=width;i++)
      volley(o,aim.x+i*3.3*cos(angle),aim.y+i*3.3*sin(angle),.62,32)
    o.fireAt+=kind==='ace'?1.57:1.85
  }
  if(kind==='queen'){
    o.x=sin(a*.63)*(g.phase===1?2.25:4.7)
    o.y=sin(a*.96)*1.65
    o.z=-36-40*(1-min(1,a/1.48))**3
    o.rotation=a*1.42
    // Two apertures pass the firing line each revolution. Hits are tested
    // on arrival, so the lit core, target indicator and damage agree.
    o.blocked=g.phase===1 || (g.phase===2 && Math.abs(sin(o.rotation))>.76)
    if(a>=o.fireAt)queenAttack(o,g,volley)
  }
  if(kind==='pod'){
    o.x=g.boss.x+o.ox
    o.y=g.boss.y+o.oy
    o.z=g.boss.z+3
  }
  if(kind==='heart'){
    o.x=sin(a*.82)*5.6
    o.y=sin(a*1.34)*2.65
    o.z=-49-36*(1-min(1,a/1.4))**2
  }
  o.x+=(o.vx||0)*dt
  o.y+=(o.vy||0)*dt
  o.z+=o.vz*dt
}
