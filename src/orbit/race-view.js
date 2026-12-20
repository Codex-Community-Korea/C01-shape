import * as T from 'three';
import { showControls } from './navigation.js';
import { PATCH_OUTPUT } from './powertrain.mjs';
import { TEST_SECONDS } from './approach.js';
import { WINDOW, targetRock, departureStats } from './breakout.mjs';
import { cut } from '../cuts.js';
import { raceKit } from './race-kit.js';
import { distress, damageReadout } from './race-distress.js';
import { hullReinforcement } from './damage.mjs';
import { kiteReadout, kiteBeams, kiteMissile, barrierContact, canopyBarrier } from './kite-effects.js';

// Both arming a new run and restoring a checkpoint replace the shot list.
// Retire the old HUD flashes with it. No transient visual state is saved.
const feedback=new WeakMap();
const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
function equipmentState(g){
  let fx=feedback.get(g.shots);
  if(!fx){
    const {shields}=departureStats(g.stats,g.trial.levels,g.shipIndex===0?g.trial.kit:null);
    fx={shields,side:0,window:0,launch:-Infinity,hit:-Infinity,hits:0};
    feedback.set(g.shots,fx);
  }
  return fx;
}

function escapeBrief(g,name,paused){
  const kit=kiteReadout(g);
  const gear=[];
  const fitted=hullReinforcement(g.trial.levels);
  if(fitted<2)gear.push(fitted?'선체 보강 1/2 · 부품을 한 번 더 강화하세요':'응급 수리 상태 · 부품을 두 번 강화하면 선체 내구도가 회복됩니다.');
  if(g.shields)gear.push((kit?.barrier.name??'방어막')+' '+g.shields+'회');
  if(g.ammo)gear.push('K　'+(kit?.weapon.name??'유도탄')+' '+g.ammo+'발');
  const record=paused?'　·　기록 '+(g.time+g.penalty).toFixed(2)+'초':'';
  return '<h2>'+(paused?'비행 일시정지':'화성 궤도 탈출')+'</h2><div><strong>'+name+
    '　·　'+(g.sectorLabel||'붉은 협곡')+record+'</strong><br>항로를 따라 폐위성 너머로 올라가세요. 위험하면 속도를 줄이세요. 시간은 기록에만 반영됩니다.'+
    '<div class="guide">W　가속　　S　제동　　Shift　부스트<br>드래그　기수 조절　　A / D　선회　　C　시점'+
    (gear.length?'<br>'+gear.join('　·　'):'')+'</div></div><button>'+(paused?'계속 비행':'이륙 준비')+'</button>';
}

export function raceBrief(g,name){
  const stock=g.story, paused=g.state==='pause';
  if(g.mission==='escape')return escapeBrief(g,name,paused);
  const title=paused?'비행 일시정지':stock?'수리 후 시험 비행':'궤도 탈출 레이스';
  const details=stock?'응급 수리만으로는 폭풍을 벗어날 수 없습니다. '+TEST_SECONDS+'초간 방어막이 버티는 동안 게이트를 통과해 응급 키트를 확보하세요.':
    '게이트 20개를 따라가세요. G로 항로를 맞추고, 충돌 경고가 뜨면 A나 D로 피하세요. 게이트를 135m 넘게 지나치면 비행이 끝납니다.';
  const kit=kiteReadout(g);
  const equipment=kit?kit.frame+'　·　<span style="color:'+kit.barrier.color+'">'+kit.barrier.name+' '+g.shields+'회</span>　·　<span style="color:'+kit.weapon.color+'">'+kit.weapon.name+' '+g.ammo+'발</span>':
    '방어막 '+g.shields+'　·　미사일 '+g.ammo;
  const gear=stock?'출력 '+Math.round(PATCH_OUTPUT*100)+'% · 복귀 후 광물로 엔진을 복구하세요.':'최고 '+Math.round(g.stats[0])+' m/s　·　'+equipment;
  const fireKey=g.ammo?'K　'+(kit?.weapon.name??'유도 미사일')+'　　':'';
  return '<h2>'+title+'</h2><div><strong>'+name+'　/　TROJAN　·　'+(stock?'소행성 폭풍':WINDOW+'초')+'</strong><br>'+details+
  '<div class="guide">'+gear+'<br>W　가속　　S　제동　　A / D　선회<br>자동 높이 보정　　Shift　부스트　　G　조준 보조<br>'+
  fireKey+'C　시점　　Esc　일시정지</div></div><button>'+(paused?'계속 비행':stock?'시험 비행 시작':'탈출 도전')+'</button>';
}

export function raceEffects(scene,g,rig,beep){
  const cyan=new T.MeshBasicMaterial({color:0x67efff});
  const orange=new T.MeshBasicMaterial({color:0xff872c});
  const glow=new T.MeshBasicMaterial({color:new T.Color(4,1.6,.32),transparent:true,blending:T.AdditiveBlending,depthWrite:false});
  const add=(parent,geo,mat,x,y,z)=>{
    const o=new T.Mesh(geo,mat);parent.add(o);o.position.set(x,y,z);return o;
  };
  const levels=g.trial.levels;
  const kit=kiteReadout(g);
  const escape=g.mission==='escape';
  const beamWeapon=kit&&levels.salvo>=2&&['laser','scatter'].includes(g.trial.kit.weapon);
  if(beamWeapon)kiteBeams(scene,g,rig);
  // Reflection also calls onBurst. Only a beam or a guided round is a
  // weapon hit, even if the reflecting shield happens to destroy a rock.
  let beamTarget=null;
  if(escape&&g.onBeam){
    const beam=g.onBeam;
    g.onBeam=(m,type)=>{beamTarget=m;beam(m,type);};
  }
  const rounds=[];
  if(cut(9))distress(g,rig,beep);
  if(cut(8)){
    const update=raceKit(rig,g.shipIndex,levels,false,g.trial?.kit);
    if(update)g.animate.push(()=>update(g.damage));
  }else for(const side of [-1,1]){
    if(levels.salvo){
      const rack=add(rig,new T.CylinderGeometry(.13,.18,1.5,12),orange,side*1.53,-.22,.58);
      rack.rotation.x=Math.PI/2;
      add(rig,new T.SphereGeometry(.12,9,6),cyan,side*1.53,-.22,-.16);
    }
    if(levels.drive){
      const collar=add(rig,new T.TorusGeometry(.22,.038,8,18),cyan,side*.82,-.05,2.4);
      collar.scale.setScalar(1+.18*levels.drive);
    }
  }
  // Only the standalone lab can also launch guided rounds with a beam fitted.
  const guided=levels.salvo&&!(escape&&beamWeapon);
  const rocket=escape&&kit&&guided?kiteMissile():null;
  if(guided) for(let i=0;i<5;i++){
    const obj=rocket?rocket.clone():new T.Group();scene.add(obj);
    if(!rocket){
      add(obj,new T.ConeGeometry(.47,2.6,10),cyan,0,0,0).rotation.x=Math.PI/2;
      add(obj,new T.ConeGeometry(.33,7,10),glow,0,0,-3.6).rotation.x=-Math.PI/2;
    }
    obj.visible=false;rounds.push({obj,jet:obj.getObjectByName('KITE jet')});
  }
  const shieldShape=g.trial.kit?.barrier==='reflect'&&kit?new T.IcosahedronGeometry(4.3,1):new T.SphereGeometry(4.1,18,12);
  const shell=add(rig,shieldShape,new T.MeshBasicMaterial({color:kit?.barrier.color??0x62efff,transparent:true,wireframe:true,depthWrite:false}),0,0,0);
  shell.visible=false;
  const bursts=Array.from({length:4},()=>{
    const m=add(scene,new T.IcosahedronGeometry(1,1),glow.clone(),0,0,0);m.visible=false;
    return m;
  });
  g.onLaunch=()=>{
    if(escape)equipmentState(g).launch=g.time;
    beep(1030,.12,.04);
  };
  g.onGate=()=>beep(g.msg==='ROLL BOOST'?1240:770,.09,.04);
  const contact=g.mission==='escape'&&levels.guard?
    barrierContact(scene,g,kit?g.trial.kit.barrier:'ice'):null;
  g.onShield=normal=>{
    if(contact){
      contact(normal);
      const fx=equipmentState(g);
      // A reflected target can still have an incoming missile. A real
      // interception removes that round before the contact pass begins.
      if(fx.hit===g.time&&fx.round&&g.shots.includes(fx.round))fx.hit=-Infinity;
      fx.window=g.protection;
      fx.side=-normal.dot(new T.Vector3(1,0,0).applyQuaternion(g.attitude));
    }
    beep(274,.35,.07);
  };
  g.onBurst=m=>{
    const round=escape&&g.shots.find(s=>s.m===m);
    if(escape&&(beamTarget===m||round)){
      const fx=equipmentState(g);
      fx.hits=fx.hit===g.time?fx.hits+1:1;
      fx.hit=g.time;fx.round=round;beamTarget=null;
    }
    const o=bursts[g.kills%bursts.length];o.position.copy(m.pos);
    o.userData.at=g.time;o.visible=true;beep(91,.19,.065);
  };
  g.animate.push(()=>{
    shell.visible=g.protection>0&&!g.result;shell.material.opacity=.32*Math.min(g.protection,1.05);
    if(shell.visible&&kit&&g.trial.kit.barrier==='pulse')shell.scale.setScalar(1+.16*(1-g.protection/2));
    rounds.forEach(({obj:o,jet},i)=>{
      const s=g.shots[i];o.visible=!!s&&!g.result;
      if(s){
        o.position.copy(s.p);o.lookAt(s.m.pos);
        // Keep the plume clear of the wing until the missile pulls away.
        if(jet)jet.scale.z=Math.min(25,s.p.distanceTo(g.p)*.76);
      }
    });
    for(const o of bursts) if(o.visible){
      const a=(g.time+(g.reentry||0)-o.userData.at)/.42;
      o.visible=a>=0&&a<1;
      if(o.visible){o.scale.setScalar(3+17*a);o.material.opacity=.94*(1-a);}
    }
  });
}

function equipmentHUD(g,ctx,text,w,h,kit,touch){
  const {guard,salvo}=g.trial.levels;
  if(!guard&&!salvo)return;
  const fx=equipmentState(g),active=guard&&g.protection>0;
  const fired=g.time-fx.launch,hit=g.time-fx.hit;
  const launching=fired>=0&&fired<.12;
  const struck=hit>=0&&hit<.52&&!launching;
  const quiet=reducedMotion?.matches;
  if(active&&g.cockpit){
    const age=fx.window?Math.max(0,1-g.protection/fx.window):0;
    canopyBarrier(ctx,w,h,kit?g.trial.kit.barrier:'ice',age,fx.side,quiet);
  }
  const status=[];
  if(guard){
    const remaining=g.shields+'/'+fx.shields;
    const protection=active?'  '+(Math.ceil(g.protection*10)/10).toFixed(1)+'초':g.shields?'':'  소진';
    status.push((kit?.barrier.name??'방어막')+' '+remaining+protection);
    if(active||g.time-g.lastStrike<.9)status.push('선체 '+Math.round(100*(1-g.damage.hull))+'%');
  }
  if(salvo){
    const cue=launching?'발사':struck?'명중'+(fx.hits>1?' ×'+fx.hits:''):g.shots.length?'추적 중':'';
    status.push((g.ammo?'K　':'')+(kit?.weapon.name??'유도탄')+' '+g.ammo+'발'+(cue?'  '+cue:''));
  }
  const inset=(w<620&&!g.cockpit?102:30)+(touch?Math.min(h*.3,w<610?113:80):0);
  const recoil=quiet?0:launching?3*(1-fired/.12):struck?-3*(1-hit/.52):0;
  const tone=struck?'#baffdd':launching?'#ffd497':active?kit?.barrier.color??'#a6e3e4':'#f4eddc';
  const size=w<620?12:14;
  if(!guard||!salvo||w<620){
    text(status.join(' · '),w/2,h-inset+recoil,size,tone,'center','sans-serif');
  }else{
    // Keep the charge count still while the launcher kicks back.
    text(status.slice(0,-1).join(' · '),w/2-8,h-inset,size,active?kit?.barrier.color??'#a6e3e4':'#f4eddc','right','sans-serif');
    text(status.at(-1),w/2+8,h-inset+recoil,size,tone,'left','sans-serif');
  }
}

function escapeOutcome(r,ctx,text,w,h){
  const part={left:'왼쪽 날개',right:'오른쪽 날개',engine:'엔진',hull:'선체'}[r.part];
  const title=r.win?'지구와 교신 재개':(r.hazard||'기체')+' 충돌 · '+(part||'선체')+' 파손';
  const record=r.win?'비행 기록 '+r.score.toFixed(2)+'초':'비행 거리 '+Math.round(r.distance)+' m';
  // Stay above the returning ship's dashboard and below the wreck's fireball.
  const x=w/2,y=r.win?Math.max(76,h*.24):Math.min(h-48,h*.83),size=w<490||h<420?18:24;
  ctx.save();ctx.textBaseline='middle';
  ctx.font='600 '+size+'px sans-serif';
  const fitted=Math.min(size,Math.floor(size*(w-36)/ctx.measureText(title).width));
  ctx.font='600 '+fitted+'px sans-serif';
  const width=ctx.measureText(title).width;
  ctx.font='600 15px sans-serif';
  const span=Math.ceil(Math.max(width,ctx.measureText(record).width))+28;
  ctx.fillStyle='#08121ded';
  ctx.fillRect(x-span/2,y-fitted/2-10,span,fitted+45);
  text(title,x,y,fitted,r.win?'#a6e3e4':'#ffbd8e','center','sans-serif');
  text(record,x,y+fitted/2+16,15,'#f4eddc','center','sans-serif');
  ctx.restore();
}

export function raceHUD(g,ctx,cam,text,w,h){
  const escape=g.mission==='escape';
  if(g.result){
    const r=g.result;
    if(escape)return escapeOutcome(r,ctx,text,w,h);
    const label={clear:'궤도 돌파 성공',wreck:'선체 파손',miss:'게이트 이탈',timeout:'발사 가능 시간 초과',drift:'항로 이탈'}[r.reason];
    text(label,w*.5,h*.67,28,r.win?'#92fff4':'#ff996c','center','sans-serif');
    text(r.gates+' / 20　·　'+r.score.toFixed(2)+' s　·　'+(r.win?'탈출 항로 진입':'화성으로 복귀'),w*.5,h*.67+33,17,'#fff','center','sans-serif');
    return;
  }
  if(g.minimal || g.impact || g.state!=='run') return;
  const kit=kiteReadout(g);
  if(!escape&&cut(9)&&!g.story)damageReadout(g,ctx,text,w,h);
  // The standalone alarm supplies its own K prompt. Mission alarms only
  // give bearing and time, so keep the firing cue on the actual target.
  if(!g.story && g.ammo && (escape || !g.threat)){
    const m=targetRock(g);
    if(m){
      const p=m.pos.clone().project(cam);
      if(p.z<1 && p.z>0 && Math.abs(p.x)<.96 && Math.abs(p.y)<.91){
        const x=(p.x+1)*w/2, y=(1-p.y)*h/2;
        ctx.save();ctx.strokeStyle=kit?.weapon.color??'#ff9859';ctx.lineWidth=2;
        ctx.strokeRect(x-15,y-15,30,30);ctx.restore();
        const cue=g.launchCd?'재장전':kit?'K '+kit.weapon.name:'K 요격';
        const side=escape?(x>w-112?-1:1):0;
        text(cue,x+side*32,escape?y:y-23,12,kit?.weapon.color??'#ffb66b',
          side===0?'center':side>0?'left':'right');
      }
    }
  }
  const hotkeys=g.ammo?' [K]':'';
  const label=g.story?'시험 비행　/　임시 동력계':('방어막 '+g.shields+'　·　미사일 '+g.ammo+hotkeys);
  const touch=globalThis.matchMedia?.('(pointer:coarse)').matches;
  if(escape)return equipmentHUD(g,ctx,text,w,h,kit,touch);
  const bottom=h-(touch ? 85 : w<490 ? 87 : 27);
  const showKeys=!touch&&!g.cockpit;
  ctx.save();
  const span=w>=716?344:210;
  ctx.fillStyle='#0d1722ba';
  ctx.beginPath();ctx.roundRect((w-span)/2,bottom-(showKeys?42:18),span,showKeys?62:29,13);ctx.fill();
  ctx.restore();
  // The lab layout moves this strip clear of the engine gauges.
  const strip=text=>text(label,w/2,bottom-(showKeys?23:0),w<490?12:14,'#ffca8b','center','sans-serif');
  if(!kit)strip(text);
  else strip((_,x,y,size)=>{
    const wide=span>=330;
    const badge=wide?kit.frame+' · ':'';
    const charge=g.protection>0?Math.ceil(g.protection*10)/10+'초':g.shields+'회';
    text(badge+kit.barrier.name+' '+charge,x-6,y,size,kit.barrier.color,'right','sans-serif');
    text(kit.weapon.name+' '+g.ammo+'발'+(wide?hotkeys:g.ammo?' [K]':''),x+6,y,size,kit.weapon.color,'left','sans-serif');
  });
  if(showKeys)showControls(g,ctx,w/2,bottom,w,false);
}
