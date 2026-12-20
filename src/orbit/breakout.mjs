// The return flight shares the race integrator and equipment. Its beacons
// mark progress along -Z. Only the standalone race enforces a gate window.
import { Vector3 } from 'three';
import { normalizeKit, specialize } from './kite-config.mjs';
import { pilot, crossGate, rocks, axis } from './flight.mjs';
import { environment, line } from './circuits.mjs';

export const WINDOW=36;
const FINISH=5160;
export const MODULES=[
  {id:'drive',name:'플라스마 엔진',effect:'최고 속도 +18% · 가속 +30%',cost:[{iron_ore:2},{ti_ore:3,iron_ore:2}]},
  {id:'trim',name:'항법 자이로',effect:'선회 +24% · 횡미끄럼 보정',cost:[{silica:2},{crystal:3,silica:2}]},
  {id:'guard',name:'빙결 방어막',effect:'매 출격 충돌 2회 흡수',cost:[{ice:3},{iridium:2,ice:3}]},
  {id:'salvo',name:'유도 미사일',effect:'F로 적과 이동 암석 요격 · 탄약 +5',cost:[{iron_ore:2,silica:2},{crystal:2,iridium:2}]}
];
export function performanceFor(base,levels){
  const [v,a,t,s]=base, drive=levels.drive||0, trim=levels.trim||0;
  return [v*(1+.18*drive),a*(1+.30*drive),t*(1+.24*trim),s*(1+.40*trim)];
}
export function departureStats(base,levels,kit){
  const output={stats:performanceFor(base,levels),shields:2*(levels.guard||0),ammo:5*(levels.salvo||0)};
  return kit?specialize(output,normalizeKit(kit,levels).frame):output;
}
export function armRace(g,base){
  if(g.shipIndex===0&&g.trial.kit)g.trial.kit=normalizeKit(g.trial.kit,g.trial.levels);
  Object.assign(g,departureStats(base,g.trial.levels,g.shipIndex===0?g.trial.kit:null));
  g.shots=[];g.launchCd=0;g.result=null;g.reentry=0;g.kills=0;
  for(const m of g.movers) m.destroyed=false;
  if(g.mission==='escape'){
    g.v.set(0,0,0);g.speed=0;g.offCourse=false;
  }else{
    g.v.copy(axis(g,0,0,-72));g.speed=72;
  }
}
function weaponFor(g){
  const type=g.trial?.kit?.weapon;
  return g.shipIndex===0 && !g.story && !g.free && !g.trial?.stock &&
    (type==='laser'||type==='scatter') ? type : 'missile';
}
export function targetRock(g){
  return selectRock(g,weaponFor(g));
}
// The HUD uses the same firing envelope as the launcher. Only a beam shot
// needs a list of additional targets, so aim checks stay allocation-light.
function selectRock(g,weapon,hits){
  const nose=axis(g,0,0,-1);
  let chosen=null,score=Infinity;
  const zones=g.mission==='escape'?g.zoneTargets:null;
  const count=g.movers.length+(zones?.length||0);
  const d=new Vector3();
  for(let i=0;i<count;i++){
    const m=i<g.movers.length?g.movers[i]:zones[i-g.movers.length];
    if(m.active===false || m.destroyed || m.hurt>0 || g.shots.some(s=>s.m===m)) continue;
    if(i<g.movers.length && m.i>=19 && g.threat?.m!==m)continue;
    const z=d.subVectors(m.pos,g.p).dot(nose);
    if(z<0 || z>720)continue;
    const offset=d.addScaledVector(nose,-z).length();
    if(weapon==='laser'){
      if(offset>m.rad+2)continue;
    }else if(weapon==='scatter'){
      if(z>420 || offset>m.rad+16+z*.38)continue;
    }else if(offset>32+z*.19)continue;
    const weight=offset*3+z-(g.threat?.m===m?1000:0);
    if(hits)hits.push({m,weight});
    if(weight<score){chosen=m;score=weight;}
  }
  return chosen;
}
// Only offer a shot at the rock the targeting computer would actually fire at.
// If a missile is already in flight, the pilot still has time to steer clear.
export function threatAction(g) {
  const rock = g.threat?.m;
  if (!rock || rock.destroyed || rock.active===false) return '';
  if (g.trial && !g.story) {
    if (g.shots.some(shot => shot.m === rock)) return '요격 중';
    if (g.ammo > 0 && !g.launchCd && targetRock(g) === rock) return g.mission==='escape'?'F 요격':'K 요격';
  }
  return 'A / D 회피';
}
function destroyRock(g,m){
  if(m.destroyed||m.active===false)return;
  if(m.isFlyer)return g.flock.hit(m);
  m.destroyed=true;g.kills++;g.onBurst?.(m);
  g.msg='요격 성공';g.flash=.72;
}
const noLock='F 표적 없음 · 적이나 암석을 조준하세요';
export function weaponNotice(g){
  if(g.mission!=='escape'||g.noticeUntil>g.time)return;
  g.alarm=g.ammo ? (g.surveyStarted===false?'W 이륙 후 F로 표적 요격':noLock)
    : g.trial?.levels?.salvo ? 'F 특수 탄약 소진 · J 연사' : 'F 특수 무장 미장착 · 정비창에서 유도 미사일 장착';
  g.noticeUntil=g.time+1.6;
}
export function intercept(g,keys,dt){
  g.launchCd=Math.max(0,g.launchCd-dt);
  if(!g.ammo && !g.launchCd && keys.has('KeyK'))weaponNotice(g);
  if(keys.has('KeyK') && !g.launchCd && g.ammo){
    const weapon=weaponFor(g);
    const hits=weapon==='missile'?null:[];
    const m=selectRock(g,weapon,hits);
    if(!m)weaponNotice(g);
    else if(g.alarm===noLock)g.noticeUntil=0;
    if(m && hits){
      const scatter=weapon==='scatter';
      if(scatter){
        hits.sort((a,b)=>a.weight-b.weight);
        hits.length=Math.min(hits.length,3);
      }
      g.ammo=Math.max(0,g.ammo-(scatter?2:1));
      g.launchCd=scatter?.58:.42;
      g.onLaunch?.();
      for(const hit of hits){
        g.onBeam?.(hit.m,weapon);
        destroyRock(g,hit.m);
      }
    }else if(m){
      g.shots.push({m,p:g.p.clone().add(axis(g,g.ammo%2?2:-2,-.6,-2)),v:new Vector3(),life:1.7});
      g.ammo--;g.launchCd=.32;g.onLaunch?.();
    }
  }
  for(let i=g.shots.length-1;i>=0;i--){
    const s=g.shots[i];
    if(s.m.active===false || s.m.destroyed){g.shots.splice(i,1);continue;}
    const d=s.m.pos.clone().sub(s.p);
    s.life-=dt;
    // Each round is consumed even when a large target survives the hit.
    if(d.length()<s.m.rad+8){destroyRock(g,s.m);s.life=0;}
    if(s.m.destroyed || s.life<=0){g.shots.splice(i,1);continue;}
    s.v.copy(d).normalize().multiplyScalar(790);
    s.p.addScaledVector(s.v,dt);
  }
}
function end(g,reason){
  g.result={reason,win:reason==='clear',gates:g.pass,time:g.time,score:g.time+g.penalty,kills:g.kills,aligned:g.bonus||0};
  const escape=g.mission==='escape';
  if(escape)Object.assign(g.result,{sector:g.sector,sectorLabel:g.sectorLabel,
    distance:Math.max(0,Math.min(FINISH,-g.p.z)),signalCount:g.signalCount||0,
    damage:{...g.damage},shipIndex:g.shipIndex});
  if(reason==='wreck'){
    const hit=g.contactEvent;
    // At hull failure all damage fractions may already be saturated. The
    // ship-local scar still records the side that took the final impact.
    const dir=g.scar?.direction;
    const part=dir&&Math.abs(dir.x)>.48?(dir.x<0?'left':'right'):dir?.z>.48?'engine':'hull';
    if(escape)g.result.hazard=hit?.enemy||{rock:'암석',ice:'얼음',metal:'금속 잔해'}[hit?.kind]||'잔해';
    Object.assign(g.result,{shipIndex:g.shipIndex,damage:{...g.damage},part:escape?part:'hull',roll:g.roll,
      direction:g.scar?.direction.toArray()||[0,0,1],speed:hit?.speed??g.speed,
      velocity:hit?.velocity??g.v.toArray(),normal:hit?.normal??[0,1,0]});
  }
  if(escape)g.flock?.stop();
  if(!escape||!g.result.win)g.cockpit=false;
  g.shot=0;g.boost=false;
}

function courseOffset(g){
  const center=line(1,Math.max(0,Math.min(FINISH,-g.p.z)));
  return Math.max(Math.abs(g.p.x-center.x),Math.abs(g.p.y-center.y));
}
function limitEscape(g,prev){
  // Outside the flight corridor, keep lateral controls and braking available
  // but do not let a distant straight flight skip the whole debris field.
  const offset=courseOffset(g);
  g.offCourse=offset>200 || (g.offCourse&&offset>185);
  if(offset>200&&g.p.z<prev.z){
    g.p.z=prev.z;g.v.z=Math.max(0,g.v.z);g.speed=g.v.length();
  }
}
function advanceEscape(g,prev){
  const s=-g.p.z;
  // Keep the last target live for pilots steering back from the side.
  const clear=s>=FINISH&&courseOffset(g)<=200;
  while(g.next<g.gates.length && (g.next===g.gates.length-1?clear:s>=-g.gates[g.next].position.z)){
    const gate=g.gates[g.next++];
    gate.visible=false;g.pass=g.next;
    const dz=prev.z-g.p.z;
    if(dz>0&&prev.z>=gate.position.z){
      const cross=prev.clone().lerp(g.p,(prev.z-gate.position.z)/dz);
      if(cross.distanceTo(gate.position)<g.radius){
        g.bonus++;
        g.onGate?.();
      }
    }
  }
  if(clear){g.offCourse=false;return end(g,'clear');}
}
export function raceTick(g,keys,dt,lastStep=true){
  if(g.result){
    g.reentry+=dt;
    g.p.addScaledVector(g.v,dt);g.v.multiplyScalar(Math.exp(-dt*1.8));
    return;
  }
  const prev=g.p.clone();
  pilot(g,g.stats,keys,dt);
  const escape=g.mission==='escape';
  if(escape)limitEscape(g,prev);
  intercept(g,keys,dt);
  environment(g,dt);
  if(escape&&!g.wreck)g.tickZones?.(dt);
  if(escape&&!g.wreck)g.flock?.step(dt,keys,lastStep);
  if(!g.wreck) rocks(g);
  if(!g.wreck) g.structureContact?.();
  if(g.wreck) return end(g,'wreck');
  if(escape)return advanceEscape(g,prev);
  if(g.time+g.penalty>WINDOW) return end(g,'timeout');
  if(crossGate(g,prev)){
    g.gates[g.next-1].visible=false;
    g.onGate?.();
    if(g.pass===g.gates.length) return end(g,'clear');
  }
  if(g.wreck)return end(g,'wreck');
  if(g.p.z<g.gates[g.next].position.z-135) return end(g,'miss');
  if(Math.hypot(g.p.x,g.p.y)>1300 || g.p.z>520) return end(g,'drift');
}
