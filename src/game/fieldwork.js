import { planet } from '../core/world-size.js';
// Side stories live in the campaign's flag set. Only committed measurements
// persist. An unfinished key hold, wind phase or drive is deliberately transient.
import { G, has, flag } from '../core/state.js';
import { W, wrapi, wdelta, wdist, clamp } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';
import { roadAt } from '../world/trails.js';
import { FieldDisplay } from '../ui/fieldwork.js';

const jobs = {
  polar: {
    title:'얼음 속의 기포', reward:'o2can', count:2,
    steps:['빙원에서 드릴로 얼음 채굴', '빙원 기준점에서 시료 해동'],
    record:'빙하에 갇힌 공기에서 산소를 분리했어요.'
  },
  sea: {
    title:'사라진 수위선', reward:'water', count:4,
    steps:['해안 기준점에서 수위 측정','분지로 내려가 바닥 깊이 측정'],
    record:'분지 벽의 물결 자국이 옛 수위선과 일치해요.'
  },
  volcano: {
    title:'분화구의 발신기', reward:'iron', count:3,
    steps:['첫 관측점에서 분화구 쪽으로 수신','두 번째 관측점에서 교차 수신'],
    record:'두 전파가 만나는 곳에 불길을 피해 묻은 송신기가 있어요.'
  },
  basalt: {
    title:'능선 위의 도약', reward:'fuel', count:2,
    steps:['높은 현무암 능선에 착지해 교정','능선 위로 뛰어올라 부유 신호 전송'],
    record:'산맥에 막힌 조난 신호가 능선 너머로 넘어갔어요.'
  },
  lava: {
    title:'바람이 지나는 굴', reward:'lamp', count:3,
    steps:['서쪽 입구에서 음파 송신','동굴 안쪽 갈림길에서 반향 수집','남쪽 출구에서 생존 경로 기록'],
    record:'바람 소리를 따라가면 화산 아래를 안전하게 건널 수 있어요.'
  },
  red: {
    title:'바퀴가 쓴 지도', reward:'panel', count:4,
    steps:planet.pioneer?['기준점에서 주행계와 탐사로 기록 시작','서쪽 골짜기로 28m 이상 기록','제동 후 탐사 궤적 저장']:['보급소에서 로버 주행계 켜기','도로를 따라 28m 이상 멀어지기','도로에서 제동 후 궤적 저장'],
    record:'바퀴가 지나간 길을 지도에 옮겼어요.'
  },
  storm: {
    title:'폭풍의 세 박자', reward:'medkit', count:2,
    steps:['첫 돌풍 채집','두 번째 돌풍 채집','세 번째 돌풍 채집'],
    record:'돌풍 사이에 바람이 잦아드는 구간을 찾았어요.'
  }
};

const key = (s,n) => 'field:'+s.id+':'+n;
const at = (s,u=0,v=0) => ({x:wrapi(s.x+u),z:wrapi(s.z+v)});
const range = (a,b) => wdist(a.x,a.z,b.x,b.z);
const floor = p => G.world.floorY(p.x,p.z)+1;
const firstOpen = s => {
  let n=0;
  while(n < jobs[s.id].steps.length && has(key(s,n+1))) n++;
  return n;
};

// The exact shoreline, summit and exposed ice depend on the planet size.
// Pick from the generated terrain, never a hard-coded landing altitude.
const cache = new WeakMap();
function sample(s) {
  const w=G.world;
  const cached=cache.get(s);
  if(cached?.map===w.heightmap) return cached.point;
  let best=Infinity, point;
  for(let u=-39;u<=39;u++) for(let v=-39;v<=39;v++) {
    const d=Math.hypot(u,v);
    if(d<9 || d>39) continue;
    const p=at(s,u,v);
    const h=w.heightmap[p.z*W+p.x];
    if(s.id==='polar' && w.get(p.x,w.groundY(p.x,p.z),p.z)!==B.ICE) continue;
    const score = s.id==='sea' ? d+8*Math.max(0,h-23) :
      s.id==='basalt' ? d+7*Math.max(0,41-h) : d+.7*Math.abs(h-31);
    if(score<best) { best=score; point=p; }
  }
  const hit=point||at(s);
  cache.set(s,{map:w.heightmap,point:hit});
  return hit;
}

function target(s,n) {
  if(s.id==='lava') return [at(s,5,25),{...at(s,19,25),y:29},at(s,19,52)][n];
  if(s.id==='volcano' && n) return at(s,0,-18);
  if((s.id==='polar' && !n) || s.id==='basalt' || (s.id==='sea' && n)) return sample(s);
  if(s.id==='red' && n) return null;
  return at(s);
}

export function brief(site) {
  const job=jobs[site?.id];
  if(!job) return null;
  const n=firstOpen(site), total=job.steps.length, done=n===total;
  return {
    title:job.title, hint:done ? job.record : job.steps[n], done,
    progress:n+'/'+total, point:done ? null : target(site,n),
    reward:ITEMS[job.reward].name+' ×'+job.count
  };
}

function commit(s,n,atlas) {
  if(!flag(key(s,n+1))) return;
  const job=jobs[s.id], done=n+1===job.steps.length;
  G.audio.play(done?'levelup':'build');
  if(!done) {
    G.ui.toast(job.title+'　'+(n+1)+' / '+job.steps.length+'<br>'+job.steps[n+1],'ok');
    return;
  }
  G.inv.add(job.reward,job.count);
  const count=completed(atlas);
  G.ui.toast('<b>'+job.title+' 완료</b>　기록 '+count+' / '+atlas.fields.length+'<br>'+brief(s).reward,'ok');
  G.ui.say('LUMI',job.record);
  awardArchive(atlas,count);
}

function completed(atlas) {
  return atlas.fields.filter(s=>has(key(s,jobs[s.id].steps.length))).length;
}
function awardArchive(atlas,count) {
  if(count===atlas.fields.length && flag('field:archive')) {
    G.inv.add('clamp',8);
    G.ui.say('LUMI','모든 지역의 조사를 마쳤어요. 결정 조명 8개를 만들었어요.',7);
  }
}

// The target can cross a seam while the camera remains in unwrapped space.
function aim(p,goal) {
  const angle=Math.atan2(-wdelta(goal.x,p.x),-wdelta(goal.z,p.z))-G.player.yaw;
  const a=Math.atan2(Math.sin(angle),Math.cos(angle));
  return {angle:Math.abs(a),arrow:Math.abs(a)<.22?'↑':Math.abs(a)>2.9?'↓':a>0?'←':'→'};
}

class SurveySession {
  constructor() {
    this.display=new FieldDisplay();
    this.mined=G.stats.mined;
    G.world.listeners.push((x,y,z,id,old)=>{
      if(id===B.AIR && old===B.ICE && this.site?.id==='polar' &&
         range(this.site,{x,z})<=46 && range(G.player.p,{x,z})<=8) this.ice=true;
    });
  }
  tick(dt,atlas) {
    const player=G.player, p=player.p, r=G.expedition, input=G.input;
    const ice=this.ice && G.stats.mined>this.mined;
    this.ice=false;
    this.mined=G.stats.mined;
    if(G.mode!=='play' || dt<=0 || G.menu || G.paused || player.dead || G.testMode ||
       G.photoCam || G.filmMode || G.ui.hudEl.style.opacity==='0' || !(input.locked || input.touchMode && input.fieldKeys) || G.buildings.ghost) {
      this.hold=0;
      return this.display.hide();
    }
    // Earlier saves can already satisfy every remaining objective.
    if (this.flags!==G.flags) {
      this.flags=G.flags;
      awardArchive(atlas,completed(atlas));
    }
    let site, best=64;
    const tracked=atlas.target;
    for(const f of atlas.fields) {
      if(atlas.survey&&!atlas.seen(f))continue;
      const d=range(f,p);
      if(d>=64 || (d>=best && f!==tracked) || has(key(f,jobs[f.id].steps.length))) continue;
      site=f; best=d;
      if(f===tracked) break;
    }
    if(!site) { this.site=null; return this.display.hide(); }
    const n=firstOpen(site);
    if(this.site!==site || this.n!==n) {
      this.site=site; this.n=n;
      this.hold=this.clock=this.miss=0;
    }
    this.clock+=dt;
    const job=brief(site), t=job.point;
    const distance=t?range(p,t):0;
    const y=t ? t.y??floor(t) : 0;
    const radius=5;
    const inZone=distance<=radius && Math.abs(p.y-y)<4;
    const atRest=r.riding?Math.abs(r.speed)<1:player.speed<.85;
    const hit=input.hit('KeyL');
    const info={...job,site:site.name,detail:'이동',y,meter:0};
    if(inZone && !r.riding && site.id!=='polar') info.point=null;
    if(t) info.detail=aim(p,t).arrow+' '+Math.round(distance)+' m';
    const progress=(message,duration,valid=true)=>{
      this.hold=valid && input.down('KeyL') ? this.hold+dt : 0;
      info.detail=message;
      info.meter=clamp(this.hold/duration,0,1);
      return this.hold>=duration;
    };
    let pass=false;
    if(site.id==='polar' && !n) {
      if(r.riding) info.detail='R 하차';
      else if(distance<7) info.detail='좌클릭 길게';
      pass=!r.riding && ice;
    } else if(site.id==='red') {
      if(!r.riding) info.detail='R 로버 탑승';
      else if(n===0) {
        if(inZone) {
          info.detail=atRest?'L 시작':'Space 제동';
          pass=atRest && hit;
          if(pass&&atlas.survey&&!atlas.survey.recording)atlas.survey.toggle();
        }
      } else if(n===1) {
        const road=atlas.survey?atlas.survey.recording:roadAt(r.p.x,r.p.z)>.87;
        info.detail=road ? Math.floor(best)+' / 28 m' : '도로로 복귀';
        info.meter=clamp(best/28,0,1);
        const measured=!atlas.survey || (atlas.survey.pen?.some(q=>range(q,site)<6)&&atlas.survey.pen.length>=6);
        pass=road && measured && best>=28 && Math.abs(r.speed)*3.6>=15;
        if(road && best>=28) info.detail='속도 15 km/h 이상';
        if(atlas.survey&&!road)info.detail='Y 기록 재개';
        else if(atlas.survey&&!measured&&best>10&&!atlas.survey.pen?.some(q=>range(q,site)<6))info.detail='기준점으로 복귀';
      } else {
        const road=atlas.survey?atlas.survey.recording:roadAt(r.p.x,r.p.z)>.87;
        info.detail=!road?(atlas.survey?'Y 기록 재개':'도로로 복귀'):atRest?'L 저장':'Space 제동';
        pass=road && atRest && hit;
      }
    } else if(r.riding) {
      this.hold=0;
      if(distance<10) info.detail='R 하차';
    } else if(!inZone) {
      this.hold=0;
      if(distance<=radius) info.detail=(y<p.y?'아래 ':'위 ')+Math.round(Math.abs(y-p.y))+' m';
    } else if(site.id==='sea') {
      const ready=atRest && player.body.grounded;
      if(n) info.hint='기준 수위 아래 '+Math.round(floor(site)-p.y)+' m · 바닥 깊이 측정';
      pass=progress(ready?'L 길게 측정':'지면에 정지',1.25,ready);
    } else if(site.id==='storm') {
      // Three brief windows with different centres. A miss never erases a sample.
      const phase=(1-Math.cos(this.clock*(2.15+n*.38)))/2;
      const center=[.24,.72,.47][n];
      info.window=center; info.meter=phase;
      info.detail=this.clock<this.miss?'다시 시도':'밝은 구간에 L';
      pass=hit && Math.abs(phase-center)<=.145;
      if(hit && !pass) this.miss=this.clock+.4;
    } else if(site.id==='volcano') {
      const dir=aim(p,at(site,25,-23));
      const aligned=dir.angle<.22;
      pass=progress(aligned?'L 길게 수신':dir.arrow+' '+Math.round(dir.angle*180/Math.PI)+'° 회전',1.15,aligned);
      info.point=at(site,25,-23);
      info.y=floor(info.point);
    } else if(site.id==='basalt' && n) {
      info.detail='Space 점프 중 L';
      pass=hit && !player.body.grounded && p.y>=y+.75;
    } else if(site.id==='lava') {
      info.detail='L 음파 탐지';
      pass=hit;
    } else {
      const seconds=1.25;
      const ready=atRest && player.body.grounded;
      pass=progress(ready?'L 길게':'지면에 정지',seconds,ready);
    }
    if(pass) {
      this.display.hide();
      commit(site,n,atlas);
    }
    else this.display.show(info);
  }
}

const sessions=new WeakMap();
export function updateFieldwork(dt,atlas) {
  if(!sessions.has(atlas)) sessions.set(atlas,new SurveySession());
  sessions.get(atlas).tick(dt,atlas);
}
