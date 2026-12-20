// These fields follow landmarks on the wrapped surface. Match physics, the
// map and the edge particles to one radius, including across the world seam.
import { wdist, rand, near, clamp } from '../core/constants.js';
import { SITES } from '../world/worldgen.js';

export const REGIONS = [
  {id:'basin', x:SITES.crater.x,z:SITES.crater.z,r:16, name:'철의 분화구', tint:'#ffab80',
   effect:'중력 1.4배 · 채굴 속도 2배', gravity:1.4, drill:2,
   dust:{color:[1,.32,.12],vy:-2.6,gravity:6,size:.13,size1:.04}},
  {id:'mesa', x:SITES.mesa.x,z:SITES.mesa.z,r:16, name:'부유 대지', tint:'#cbaaff',
   effect:'중력 절반 · 더 높이 점프', gravity:.5,
   dust:{color:[1.5,.72,2.2],vy:2.2,gravity:-.8,size:.1,size1:.03}},
  {id:'dunes', x:SITES.dunes.x,z:SITES.dunes.z,r:15, name:'바람 사구', tint:'#ffdb82',
   effect:'달리기 · 로버 속도 +40%', speed:1.4,
   dust:{color:[1,.68,.3],vx:6,vy:.15,gravity:.2,size:.52,size1:1.6,additive:false,alpha:.28}},
  {id:'aurora',x:138,z:45,r:14, name:'북극 오로라', tint:'#74f1d8',
   effect:'추진팩 · 로버 자동 충전', jet:26, charge:11,
   dust:{color:[.31,2,1.5],vy:.65,gravity:-1.6,size:.07,size1:.19}}
];

export function fieldAt({x,z}){
  for(const field of REGIONS){
    const d=wdist(x,z,field.x,field.z);
    if(d>=field.r)continue;
    // Feather the outer three metres to avoid abrupt changes in acceleration.
    const gain=clamp((field.r-d)/3,0,1);
    return {field,gain,gravity:1+gain*((field.gravity??1)-1),
      speed:1+gain*((field.speed??1)-1),drill:1+gain*((field.drill??1)-1),
      jet:gain*(field.jet||0),charge:gain*(field.charge||0)};
  }
  return null;
}

export function fieldParticles(dt,world,particles,p){
  if(dt<=0)return;
  for(const f of REGIONS){
    if(wdist(p.x,p.z,f.x,f.z)>f.r+20)continue;
    const cx=near(f.x,p.x),cz=near(f.z,p.z);
    const count=Math.floor(dt*48+Math.random());
    for(let i=0;i<count;i++){
      const x=rand(Math.max(p.x-16,cx-f.r),Math.min(p.x+16,cx+f.r));
      const z=rand(Math.max(p.z-16,cz-f.r),Math.min(p.z+16,cz+f.r));
      if(Math.hypot(x-cx,z-cz)>f.r)continue;
      const y=world.groundY(Math.floor(x),Math.floor(z))+1.25;
      particles.emit({x,y:y+(f.id==='basin'?rand(3,7):rand(0,2)),z,
        vx:rand(-.7,.7),vz:rand(-.7,.7),alpha:.74,life:rand(1.1,2.1),...f.dust});
    }
  }
}
