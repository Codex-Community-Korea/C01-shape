// Field readings on the expanded Mars map. The original three cargo bits
// stay separate: these samples go into the backpack at the last instrument.
import { wdelta } from '../core/constants.js';
import { B } from '../data/blocks.js';

// These coordinates are surveyed for the 288 map, including its specific
// ice depths. A future planet size needs its own site validation.
export const OUTER_WIDTH = 288;
export const outerEnabled = (width, rally) => width === OUTER_WIDTH && rally?.tries > 0;

export const SURVEYS = [
  { id:8, name:'협곡 단층', guide:'두 절벽에서 A·D로 협곡을 향한 뒤 Q로 측량', reward:{ti_ore:3,iron_ore:2}, points:[
    { x:133,z:241, face:[149,235] }, { x:138,z:196, face:[154,202] }
  ]},
  { id:16, name:'빙맥 추적', guide:'표지 근처의 얕은 얼음 위에 정차하고 Q로 시추', reward:{ice:3,iridium:2}, points:[
    { x:88,z:207, depth:3 }, { x:68,z:234, depth:2 }
  ]},
  { id:32, name:'운석 궤적', guide:'표지 네 곳을 달려 통과하고 마지막 지점에서 정차 후 Q로 회수', reward:{crystal:2,iridium:2}, points:[
    { x:274,z:192, pass:true }, { x:269,z:178, pass:true }, { x:255,z:173, pass:true },
    { x:242,z:178, pass:true }, { x:236,z:192 }
  ]}
];

export class OuterSurvey {
  constructor(saved) {
    this.steps = {};
    this.routes = SURVEYS.map(route=>{
      const n=saved?.[route.id];
      this.steps[route.id]=Number.isInteger(n) && n>=0 && n<=route.points.length ? n : 0;
      return {...route,points:route.points.map((p,i)=>({...p,route:route.id,
        name:route.name+' '+(i+1)+'/'+route.points.length}))};
    });
  }
  current(id) {
    return this.routes.find(r=>r.id===id)?.points[this.steps[id]];
  }
  get available() {
    return this.routes.filter(r=>this.current(r.id));
  }
  advance(point) {
    if(!point || this.current(point.route)!==point) return;
    this.steps[point.route]++;
    return this.routes.find(r=>r.id===point.route);
  }
}

export function reading(world, point, rover) {
  const {p,speed,body,yaw}=rover;
  if(point.pass) return {pass:body.grounded && Math.abs(speed)>1,hint:'W 주행 · 파편 신호 통과'};
  const moving=!body.grounded || Math.abs(speed)>1;
  if(point.depth){
    const x=Math.floor(p.x),z=Math.floor(p.z),y=world.groundY(x,z);
    let d=0;
    while(d<=6 && world.get(x,y-d,z)!==B.ICE) d++;
    if(d<=point.depth) return {ready:!moving,hint:'얼음 깊이 '+d+'m · '+(moving?'Space 제동':'Q 시추')};
    // A previously mined vein still has a core stored at its survey post.
    const range=Math.hypot(wdelta(point.x,p.x),wdelta(point.z,p.z));
    if(range<1.5)return {ready:!moving,hint:moving?'Space 제동 · 시추공':'Q 시추공의 얼음 표본 회수'};
    return {hint:(d<=6?'얼음 '+d+'m · 너무 깊음':'얼음 신호 없음')+' · 표지 '+Math.ceil(range)+'m'};
  }
  if(moving) return {hint:'Space 제동 · '+point.name};
  if(point.face){
    const [x,z]=point.face;
    const a=Math.atan2(-wdelta(x,p.x),-wdelta(z,p.z))-yaw;
    const turn=Math.atan2(Math.sin(a),Math.cos(a));
    if(Math.abs(turn)>.35) return {hint:(turn>0?'A 좌회전 ':'D 우회전 ')+Math.round(Math.abs(turn)*180/Math.PI)+'° · 협곡 조준'};
    const drop=world.groundY(point.x,point.z)-world.groundY(x,z);
    return {ready:true,hint:'Q 단층 측량 · 낙차 '+drop+'m'};
  }
  return {ready:true,hint:'Q 운석 파편 회수'};
}
