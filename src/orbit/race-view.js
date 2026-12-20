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
import { gunStats } from './escape-gun.js';
import guideStyle from './escape-guide.css?inline';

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
  const touch=globalThis.matchMedia?.('(pointer:coarse)').matches;
  const kit=kiteReadout(g);
  const record=paused?' · '+(g.time+g.penalty).toFixed(2)+'초':'';
  const fitted=hullReinforcement(g.trial.levels);
  const hull=fitted>=2?'':fitted?'선체 보강 1/2 · 부품을 한 번 더 강화하세요.':'응급 수리 상태 · 부품을 두 번 강화하면 선체 내구도가 회복됩니다.';
  const level=g.gun?.level??g.trial?.levels?.salvo??0;
  const ammo=g.gun?.ammo??gunStats(level);
  const gear=g.ammo?(kit?.weapon.name??'유도탄')+' '+g.ammo+'발':level?'탄약 소진':'미장착';
  const tip=paused
    ? (touch?'‘계속 비행’을 누르면 다시 날 수 있어요.':'잠시 쉬어 가요. P를 다시 누르면 이어서 날 수 있어요.')
    : '선장님, 스타 코어 신호를 우리 배에 실었어요. 도시로 몰려드는 군락을 폐위성 너머로 유인해요.'+
      (touch?' ‘이륙 준비’를 누른 뒤 ‘가속’으로 출발해요.':'');
  const strip=touch?['드래그로 조종','가속 / 제동','J 연사 길게']:['왼쪽 드래그 조향','W / S 가속·제동','우클릭 연사'];
  // Keep the launch button as the only button in the prompt. The flight
  // shell binds it after each pause, without installing guide listeners.
  return `<style>${guideStyle}</style><section class="escapeBrief">
    <h2>${paused?'비행 일시정지':'화성 궤도 탈출'}</h2>
    <small>${name} · ${g.sectorLabel||'붉은 협곡'}${record}</small>
    <p><b>루미</b> ${tip}</p>
    <div class="pilotStrip">${strip.map(item=>'<span>'+item+'</span>').join('')}</div>
    ${hull?'<small>'+hull+'</small>':''}
    <details>
      <summary data-lumi-guide>
        <svg viewBox="0 0 30 24" aria-hidden="true"><path d="M15 2V6M3 12H1v5h2m24-5h2v5h-2" stroke="currentColor" stroke-width="2"/>
          <rect x="3" y="5" width="24" height="17" rx="8" fill="#f5e9d5"/><rect x="6" y="9" width="18" height="10" rx="5" fill="#172831"/>
          <path d="M12 12v4m6-4v4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="15" cy="2" r="2" fill="#ffb45e"/></svg>
        루미 조종 안내 <span>${paused?'':touch?'일시정지로 다시 보기':'비행 중 P로 다시 보기'}</span>
      </summary>
      <dl>
        ${touch?`
        <dt>조종</dt><dd>화면을 드래그하거나 <kbd>◀ ▶</kbd>로 선회해요. <kbd>가속</kbd>으로 출발하고 커브 전에는 <kbd>제동</kbd>을 눌러요.</dd>
        <dt>회피</dt><dd><kbd>▲</kbd>로 올라가거나 <kbd>▼</kbd>로 내려가 경고 원을 벗어나요.</dd>
        <dt>보조</dt><dd>조향을 멈추고 <kbd>조준</kbd>을 길게 눌러 항로에 맞춰요. <kbd>부스트</kbd>는 손을 떼면 충전돼요. <kbd>시점</kbd>으로 화면을 바꿔요.</dd>
        <dt>사격</dt><dd>조준원이 뜨면 <kbd>J 연사</kbd>를 길게 눌러요. 보스의 금색 ◇를 맞혀 공격을 끊어요.</dd>
        <dt>반격</dt><dd>경고 원을 아슬아슬하게 피한 뒤 2.5초 안에 <kbd>J 연사</kbd>를 누르면 탄약을 쓰지 않고 반격해요.</dd>
        <dt>탄약</dt><dd><kbd>R 전환</kbd>으로 탄이 남은 무기를 골라요.<br>펄스 ∞ · 산탄 ${ammo.scatter}발 · 레이저 ${ammo.laser}발<br>
          과열되면 잠시 사격을 쉬어요. 편대를 격파하면 산탄 2발과 레이저 1발을 보충해요.</dd>`:`
        <dt>조종</dt><dd>마우스 왼쪽 버튼을 누른 채 가고 싶은 쪽으로 살짝 끌어 보세요. <kbd>W</kbd>로 가속해요. 급커브 전에는 <kbd>S</kbd>로 속도를 줄여요.</dd>
        <dt>회피</dt><dd>경고 원 밖으로 빠져나가요. <kbd>A/D</kbd>로 선회하고 <kbd>Space</kbd>로 상승, <kbd>Z</kbd>로 하강해요.</dd>
        <dt>보조</dt><dd>조향을 놓고 <kbd>G</kbd>를 누르면 항로에 기수를 맞춰요. <kbd>Shift</kbd>로 부스트를 쓰고 키를 놓아 충전해요. <kbd>Y</kbd>로 180° 반전하고 <kbd>C</kbd>로 시점을 바꿔요.</dd>
        <dt>사격</dt><dd>마우스로 직접 겨누고 오른쪽 버튼이나 <kbd>J</kbd>를 길게 눌러요. 보스의 금색 ◇ 약점을 쏴서 공격을 끊어 봐요.</dd>
        <dt>반격</dt><dd>공격이 닿을 때 경고 원 바로 바깥에 있으면 무기가 식어요. 2.5초 안에 우클릭하면 탄약 소모 없이 금빛 광선이 나가요.</dd>
        <dt><kbd>1</kbd> 펄스</dt><dd>탄약은 무제한이에요. 작은 적을 빠르게 연사하고 열이 오르면 잠시 쉬어요.</dd>
        <dt><kbd>2</kbd> 산탄</dt><dd>${ammo.scatter}발 남았어요. 한 발이 좌우 일곱 갈래로 퍼지니 넓게 펼친 편대에 써요.</dd>
        <dt><kbd>3</kbd> 레이저</dt><dd>${ammo.laser}발 남았어요. 직선으로 관통하니 적이 겹칠 때나 보스 약점이 열릴 때 쏴요.</dd>
        <dt>전환</dt><dd><kbd>R</kbd>로 탄이 남은 무기만 순환해요. 편대를 격파하면 산탄 2발과 레이저 1발을 보충해요.</dd>`}
        <dt>보급</dt><dd>민트색 십자 캡슐에 다가가면 산탄 3발과 레이저 2발을 받아요. 보조 무장을 장착했다면 탄약 2발도 보충돼요.</dd>
        <dt>장비</dt><dd>${touch?'<kbd>F 무장</kbd> 보조 무장 발사':'<kbd>F</kbd> 보조 무장'} · ${gear}<br>
          ${kit?.barrier.name??'방어막'} ${g.shields??0}회 · ${!g.spares?'수리 키트 소진':touch?'선체나 엔진이 손상되면 <kbd>수리</kbd>를 1.5초 눌러요.':'선체나 엔진이 손상되면 <kbd>B</kbd>를 1.5초 눌러 수리해요.'}</dd>
        <dt>강화</dt><dd>무기 시스템 ${level}/2 · 정비창에서 광물로 강화하면 단계마다 주무장 위력이 15%씩 오르고 산탄 4발과 레이저 2발이 늘어요.</dd>
      </dl>
    </details>
  </section><button>${paused?'계속 비행':'이륙 준비'}</button>`;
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
  const inset=(w<620&&!g.cockpit?102:30)+(touch?Math.min(h*.3,w<610?113:80):0);
  // Keep the takeoff hint focused on piloting until the trigger is needed.
  if(g.gun&&!g.surveyStarted&&!touch)
    text('왼쪽 드래그 조향　·　W 가속　·　S 제동',w/2,h-inset-22,w<620?12:14,'#9af5ec','center','sans-serif');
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
  // The cockpit keeps the shield count beside its permanent hull meter.
  const showGuard=guard&&!(g.cockpit&&g.escapeEnemies?.length);
  if(showGuard){
    const remaining=g.shields+'/'+fx.shields;
    const protection=active?'  '+(Math.ceil(g.protection*10)/10).toFixed(1)+'초':g.shields?'':'  소진';
    status.push((kit?.barrier.name??'방어막')+' '+remaining+protection);
  }
  if(salvo){
    const cue=launching?'발사':struck?'명중'+(fx.hits>1?' ×'+fx.hits:''):g.shots.length?'추적 중':g.launchCd?'재장전':'';
    status.push((g.ammo?'F　':'')+(kit?.weapon.name??'유도탄')+' '+g.ammo+'발'+(cue?'  '+cue:''));
  }
  if(!status.length)return;
  const recoil=quiet?0:launching?3*(1-fired/.12):struck?-3*(1-hit/.52):0;
  const tone=struck?'#baffdd':launching?'#ffd497':active?kit?.barrier.color??'#a6e3e4':'#f4eddc';
  const size=w<620?12:14;
  if(!showGuard||!salvo||w<620){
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
    // When both weapons track one flyer, keep its lead marker unobstructed.
    if(m&&!(escape&&m.isFlyer&&g.gun?.target===m)){
      const p=m.pos.clone().project(cam);
      if(p.z<1 && p.z>0 && Math.abs(p.x)<.96 && Math.abs(p.y)<.91){
        const x=(p.x+1)*w/2, y=(1-p.y)*h/2;
        ctx.save();ctx.strokeStyle=kit?.weapon.color??'#ff9859';ctx.lineWidth=2;
        ctx.strokeRect(x-15,y-15,30,30);ctx.restore();
        const cue=g.launchCd?'재장전':(escape?'F ':'K ')+(kit?.weapon.name??'요격');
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
