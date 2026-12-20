// Mars transfer. The hazards fly on ballistic paths, without tracking after release.
import * as T from 'three';
import { pilot, axis, impact, rocks, crossGate } from './flight.mjs';
import { approachSpec, ENTRY_OUTPUT } from './powertrain.mjs';
import { environment } from './circuits.mjs';
import { cascadeFailure, fragmentStrike } from './damage.mjs';

export const ENTRY_SECONDS=20, TEST_SECONDS=12;
export const SURVEY_SECONDS=30;
export const FALL_SECONDS=3.4;

export function beginApproach(g, scene, tex) {
  if (g.mission==='survey') {
    for (const {obj} of g.shower||[]) obj.visible=false;
    g.impact=g.contactEvent=null;
    g.lastGate=g.surveyStarted=false;
    g.cockpit=true; g.shot=0;
    g.shieldTime=g.protection=SURVEY_SECONDS;
    g.v.set(0,0,0); g.speed=0;
    return;
  }
  if (!g.shower) {
    const geo = new T.IcosahedronGeometry(1, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i);
      const k = 1 + .065 * Math.cos(7*v.x + 3*v.y) + .04 * Math.sin(9*v.z - 4*v.y);
      p.setXYZ(i, v.x*k, v.y*k, v.z*k);
    }
    geo.computeVertexNormals();
    const mat = new T.MeshStandardMaterial({ map:tex('diff.jpg'), normalMap:tex('nor_gl.jpg',false), roughness:.92, color:0xb69f90 });
    g.shower = Array.from({length:12}, () => {
      const obj = new T.Mesh(geo,mat);
      scene.add(obj);
      return { obj, v:new T.Vector3() };
    });
  }
  for (const {obj} of g.shower) obj.visible = false;
  g.shieldTime=g.trial?.stock ? TEST_SECONDS : ENTRY_SECONDS;
  g.protection=g.shieldTime;
  g.lastGate=false; g.wave = 0; g.release = g.protection-.8; g.impact = g.contactEvent = null;
  g.v.copy(axis(g,0,0,-82)); g.speed = 82;
}

function release(g) {
  const i = g.wave++, n = Math.min(5, 1 + Math.floor(i/2));
  const nose = g.v.lengthSq()>400 ? g.v.clone().normalize() : axis(g,0,0,-1), right = axis(g,1,0,0), up = axis(g,0,1,0);
  const eta = Math.max(.48, 1.9 - .14*i);
  for (let j=0; j<n; j++) {
    const m = g.shower.find(m => !m.obj.visible);
    if (!m) break;
    const side = (i+j)%2 ? 1 : -1;
    const a = 1.7*i + j*Math.PI/2;
    m.radius = j === 0 ? 10 + i*2 + Math.max(0,i-8)**2*3 : 13+i;
    m.obj.scale.setScalar(m.radius);
    m.obj.visible = true;
    m.v.copy(nose).multiplyScalar(-110-12*i).addScaledVector(right,side*(45+6*i)).addScaledVector(up,30*Math.sin(a));
    m.obj.position.copy(g.p).addScaledVector(g.v,eta).addScaledVector(m.v,-eta);
    const offset = j===0 ? Math.max(0,16-i*3) : 28 + 6*i;
    m.obj.position.addScaledVector(up,offset*Math.sin(a)).addScaledVector(right,offset*Math.cos(a));
    m.expires = g.time+eta+.75;
  }
  g.release += Math.max(.85, 2.85 - .23*i);
}

function shower(g,dt) {
  if (g.time >= g.release) release(g);
  for (const m of g.shower) {
    if (!m.obj.visible) continue;
    if (g.time > m.expires) { m.obj.visible=false; continue; }
    m.obj.position.addScaledVector(m.v,dt);
    m.obj.rotation.x += dt*.33;
    const d = g.p.clone().sub(m.obj.position), depth = m.radius + 1.8 - d.length();
    if (depth <= 0) continue;
    g.v.sub(m.v);
    impact(g,d.normalize(),depth,'rock',m.v);
    g.v.add(m.v);
    g.speed=g.v.length();
    if (g.contactEvent) break;
  }
}

function fall(g,dt) {
  const hit=g.impact;
  g.time+=dt; hit.elapsed+=dt;
  const drag=Math.exp(-dt*1.45);
  g.p.addScaledVector(g.v,g.mission==='survey'?(1-drag)/1.45:dt);
  g.v.multiplyScalar(drag);
  g.attitude.multiply(g.tempQ.setFromAxisAngle(g.rollAxis,dt*hit.spin));
  g.speed=g.v.length();
  hit.report.roll=g.roll+hit.elapsed*hit.spin;
  hit.report.spin=hit.spin;
  if (g.mission==='survey') {
    cascadeFailure(g);
    g.hit=Math.max(0,g.hit-dt);
    g.flash=Math.max(0,g.flash-dt);
  }
}

// The first survey crosses a broad debris front. Sample one aft strike at
// contact, independent of the objects the pilot has already dodged. The
// relative flow projected into the airframe selects the nozzle or wing.
function fragment(g) {
  const source=new T.Vector3(67,-33,115).addScaledVector(g.v,.55)
    .applyQuaternion(g.attitude.clone().invert());
  source.z=Math.max(92,115+.36*source.z);
  const speed=source.length(), direction=source.normalize();
  const normal=direction.clone().negate().applyQuaternion(g.attitude);
  const part=fragmentStrike(g,direction,speed);
  const signalCount=Math.min(3,g.signalCount||0);
  const spin=(direction.x<0?-1:1)*(.48+1.33*Math.abs(direction.x));
  const hit=g.contactEvent={kind:'metal',speed,shipSpeed:g.v.length(),
    angle:Math.acos(Math.min(1,direction.z))*T.MathUtils.RAD2DEG,
    normal:normal.toArray(),velocity:g.v.toArray()};
  const report={...hit,mission:g.mission,time:g.time,shipIndex:g.shipIndex,signalCount,
    gates:signalCount,part,direction:direction.toArray(),damage:{...g.damage},roll:g.roll,spin};
  g.impact={elapsed:0,report,orientation:g.attitude.clone(),spin,initial:{...g.damage,power:g.power},
    exterior:g.cockpit===false?{}:null};
  g.shot=0; g.boost=g.brake=g.reverse=false; g.thrust=g.sling=0; g.flip=null;
  g.hit=.7; g.flash=1;
  cascadeFailure(g);
  const point=g.p.clone().addScaledVector(normal,-2.8);
  // A glancing shield contact on the preceding tick must not debounce the strike.
  g.contact?.reset?.();
  g.contact?.hit(point,normal,speed,hit.kind,g.v.clone());
  g.v.addScaledVector(normal,speed*.072);
  g.speed=g.v.length();
}

function survey(g,stats,keys,dt) {
  if (!g.surveyStarted) return;
  const step=Math.min(dt,Math.max(0,SURVEY_SECONDS-g.time));
  g.protection=SURVEY_SECONDS-g.time;
  g.entryStats=approachSpec(stats);
  if (step>0) pilot(g,g.entryStats,keys,step);
  if (g.time+1e-9<SURVEY_SECONDS) {
    environment(g,step);
    rocks(g);
    return;
  }
  g.time=SURVEY_SECONDS; g.protection=0;
  fragment(g);
  if (dt-step>1e-9) fall(g,dt-step);
}

export function approachTick(g,stats,keys,dt) {
  if (g.impact) return fall(g,dt);
  if (g.mission==='survey') return survey(g,stats,keys,dt);
  const prev=g.p.clone();
  g.entryStats=approachSpec(stats,g.trial?.stock);
  pilot(g,g.entryStats,keys,dt);
  // The entry shield absorbs damage. Keep physical deflection and steering,
  // then release the speed governor as the last charge drains.
  const gust=Math.min(1,g.time/14)*(g.protection>0 ? .3 : 1);
  // Airflow can nudge a coasting ship, but cannot undo the pilot's brake
  // or force a turn back onto the world Z axis. Start gently after a stop.
  const air=Math.min(1,g.speed/40);
  if(!g.brake&&!g.reverse&&!g.flip&&g.speed<72)
    g.v.addScaledVector(axis(g,0,0,-1),Math.min(72-g.speed,dt*9));
  g.v.x += dt*gust*air*(25*Math.sin(g.time*1.7)+12*Math.sin(g.time*5.4));
  g.v.y -= dt*air*(3.71+gust*23*Math.cos(g.time*2.7));
  if(g.protection>0)g.v.clampLength(0,202+100*Math.max(0,1-g.protection/3));
  g.speed=g.v.length();
  environment(g,dt);
  if (!g.contactEvent) rocks(g);
  if (!g.contactEvent) shower(g,dt);
  if (!g.contactEvent && !g.lastGate) {
    const gate=g.gates[g.next];
    if (crossGate(g,prev)) {
      gate.visible=false; g.msg='통과  /  비상 물자 '+Math.min(3,g.pass);
    } else if (g.p.z<gate.position.z && !g.contactEvent) {
      g.next++; g.msg='궤도 이탈  /  다음 신호로 이동';
    }
    if (g.next===g.gates.length) { g.next--; g.lastGate=true; }
  }
  if (!g.contactEvent) return;
  const hit=g.contactEvent, direction=g.scar.direction.toArray();
  const part=Object.keys(g.damage).reduce((a,b)=>g.damage[a]>=g.damage[b]?a:b);
  const report={ ...hit, time:g.time, shipIndex:g.shipIndex, gates:g.pass, damage:{...g.damage}, part, direction };
  g.impact={elapsed:0,report,orientation:g.attitude.clone(),spin:(direction[0]<0?-1:1)*Math.min(3,hit.speed*.012)};
  g.cockpit=false; g.shot=0; g.boost=false; g.thrust=g.power=g.engineOutput=0;
}

export function flightPlan(g,name,trained) {
  if(g.state==='pause')return `<h2>일시정지</h2><div class="guide">W　가속　　 S　제동　　 Shift　부스트<br>
    A / D　선회　　 M　관성 비행 전환<br>드래그　기수 조종　　 G　항로 정렬<br>
    Q / E　회전　　 C　시점　　 Esc　일시정지</div><button>계속 비행</button>`;
  const practice='<button id="practice">모의 조종 시작</button>';
  const launch='<button id="launchNow">바로 출격</button>';
  return `<strong>${name}　 /　 화성 진입</strong><h2>소행성 지대 통과</h2>
    <p>노후 엔진의 출력은 ${Math.round(ENTRY_OUTPUT*100)}%입니다. 방어막이 버티는 ${ENTRY_SECONDS}초 동안 파란 항로를 따라 응급 키트를 확보하세요.</p>
    <div class="guide">W 가속　 S 제동　 A / D 선회<br>W를 계속 누른 채 A나 D를 길게 눌러 피하세요. 손을 떼면 기수가 항로 방향으로 돌아옵니다.</div>
    <div class="launchButtons">${trained?launch+practice:practice+launch}</div>`;
}
export function drawApproach(g,text,w,h,ctx,reduced=false) {
  if (g.mission==='survey' && g.impact) {
    const age=g.impact.elapsed;
    if (age<=2.4) return;
    ctx.save();
    if (!reduced && age<3.1) {
      const glow=ctx.createRadialGradient(w/2,h/2,h*.16,w/2,h/2,Math.hypot(w,h)*.52);
      glow.addColorStop(0,'#ffdaa100');
      glow.addColorStop(.7,'#ff782329');
      glow.addColorStop(1,'#ffbd69c4');
      ctx.fillStyle=glow;
      ctx.globalAlpha=T.MathUtils.smoothstep(age,2.4,2.79)*(1-T.MathUtils.smoothstep(age,2.79,3.1));
      ctx.fillRect(0,0,w,h);
      ctx.globalAlpha=1;
    }
    const bar=.11*h*T.MathUtils.smoothstep(age,2.79,3.22);
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,w,bar); ctx.fillRect(0,h-bar,w,bar);
    ctx.restore();
    return;
  }
  if (g.impact) {
    const age=g.impact.elapsed;
    const bar=Math.min(1,age/.75)*h*.11;
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,w,bar);ctx.fillRect(0,h-bar,w,bar);
    if(age>.45)text('추진력 상실　 /　 충돌 속도 '+Math.round(g.impact.report.speed)+' m/s',
      w/2,h*.952,Math.min(19,h*.027),'#ffe0b6','center','sans-serif');
  }
}
