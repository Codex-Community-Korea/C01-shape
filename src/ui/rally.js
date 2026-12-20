import { guide as guideWithLumi } from './lumi.js';
import { G } from '../core/state.js';
import { equipment, equipped, connectKit, mixedLabel } from './kite-workshop.js';
import { kitePreview } from './kite-preview.js';
import { itemIcon } from '../render/atlas.js';
import { ITEMS } from '../data/content.js';
import { callsign, diagnosis } from '../game/recovery.js';
import { loadHull, ships } from '../orbit/fleet.js';
import { data as fleetArt } from '../orbit/binary.js';
import { MODULES, departureStats } from '../orbit/breakout.mjs';
import { gunStats } from '../orbit/escape-gun.js';

const glyphs={
  drive:'M9 3h6l2 4v6l-5 2-5-2V7zM7 8l-4 4v6l4-2m10-8 4 4v6l-4-2M10 18l2 4 2-4M9 7h6',
  trim:'M2 12a10 4.5 0 1 0 20 0 10 4.5 0 1 0-20 0M12 2a4.5 10 0 1 0 0 20 4.5 10 0 1 0 0-20M11 12h2',
  guard:'M12 2 3 6v6c0 4 4 8 9 10 5-2 9-6 9-10V6zM12 6l-5 2v4q0 3 5 6z',
  salvo:'M8 11l6-6 7-2-2 7-6 6zM8 11l-4 1 1-4 8-2m0 10-1 4 4-1 2-8M8 16l-5 5m3-7-3 3m7 1-3 3'
};
function costLine(cost){
  return Object.entries(cost).map(([k,n])=>{
    const num=G.inv.available(k),amount=num===Infinity?'×'+n:num+'/'+n;
    return `<span class="partCost ${num>=n?'enough':''}"><img alt="" src="${itemIcon(k)}">
      ${ITEMS[k].name} <b>${amount}</b>${num<n?'<span>'+(n-num)+'개 부족</span>':''}</span>`;
  }).join('');
}
const capacity=MODULES.reduce((n,m)=>n+m.cost.length,0);
function progression(r,customize){
  const mix=customize?mixedLabel(r.levels):'';
  const materials=G.inv.unlimited?'재료 무제한 · 소모 없음':'광물 보유량 / 필요량';
  const hint=mix?(G.inv.unlimited?'소모 없음':'보유/필요'):materials;
  return `<div class="kitProgress"><strong>${mix||'부품 강화'}</strong><span title="부품 강화">${r.total} / ${capacity}</span>
    <progress aria-label="기체 강화" value="${r.total}" max="${capacity}"></progress>
    <small title="${materials}">${hint}</small></div>`;
}
function readings(ix,levels){
  const {stats,shields,ammo}=departureStats(ships[ix][5],levels,ix===0?G.rally.kit:null);
  const power='+'+Math.round((gunStats(levels.salvo).power-1)*100)+'%';
  return [...stats.map(Math.round),shields,ammo,power];
}
function skill(m,level,r,ix){
  const current=readings(ix,r.levels);
  const done=level===m.cost.length;
  const next=done?current:readings(ix,{...r.levels,[m.id]:level+1});
  const value=i=>current[i]===next[i]?next[i]:current[i]+' → '+next[i];
  const detail={
    drive:'최고 속도 '+value(0)+' m/s　가속 '+value(1),
    trim:'선회 '+value(2)+'　안정성 '+value(3),
    guard:'충돌 '+value(4)+'회 흡수',
    salvo:'J 화력 '+value(6)+' · F '+value(5)+'발'
  }[m.id];
  const nodes=m.cost.map((_,i)=>`<i class="${i<level?'fitted':i===level?'next':''}">${i+1}</i>`).join('');
  return `<div class="kitBranch"><b>${moduleName(m,ix)}</b><span aria-label="${m.cost.length}단계 중 ${level}단계 장착">${nodes}</span>
      ${!done&&r.last?.recommend===m.id?'<em>추천</em>':''}</div>
    <small>${detail}</small>`;
}
function moduleName(m,ix){
  if(m.id==='salvo')return '무기 시스템';
  return ix===0&&m.id==='guard'?'방어막':m.name;
}
const fittings={
  drive:['철광석 노즐','티타늄 노즐'],
  trim:['규사 안정판','오로라이트 안정판'],
  guard:['빙결 방어막','이리듐 고정부'],
  salvo:['유도탄 발사대','이리듐 발사대']
};
function upgrade(m){
  const r=G.rally, level=r.levels[m.id],cost=m.cost[level];
  const ready=cost && G.inv.has(cost), tracking=r.track===m.id;
  const needsDrill=cost?.ti_ore>G.inv.available('ti_ore') && !G.flags.has('drill3');
  const label=!cost?'최대 강화':needsDrill?'드릴 III 필요':ready?(r.near?'장착':'기체 찾기'):tracking?'추적 중':'광물 찾기';
  const done=G.recovery.ix===0?fittings[m.id][level-1]:'장착 완료';
  return `<article class="${tracking?'tracked':''} ${cost&&r.last?.recommend===m.id?'advised':''}">
    <svg class="modIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[m.id]}"/></svg>
    ${skill(m,level,r,G.recovery.ix)}
    <div class="parts">${cost?costLine(cost):done}</div>
    <button class="btn ${ready?'gold':''}" data-module="${m.id}"
      aria-label="${moduleName(m,G.recovery.ix)} ${cost?(level+1)+'단계 ':''}${label}" ${!cost||needsDrill?'disabled':''}>${label}</button>
  </article>`;
}
function instruments(ix,r){
  const [speed,accel,turn,stability,shields,ammo]=readings(ix,r.levels);
  const {scatter,laser}=gunStats(r.levels.salvo);
  const values=[['최고 속도',speed+' m/s'],['가속',accel],['선회',turn],['안정성',stability],['방어막',shields+'회'],['F 탄약',ammo+'발']];
  return '<dl>'+values.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'+
    `<div class="kiteTip">우클릭 / J 발사 · R 교체　펄스 ∞ · 산탄 ${scatter}발 · 레이저 ${laser}발</div>`;
}

function preview(photo){
  return `<div class="kiteDock" data-preview>
    <div class="kiteStage">${photo}<canvas tabindex="0" aria-label="KITE 01 · 드래그하거나 방향키로 기체 회전"></canvas>
      <i class="kiteMarker" aria-hidden="true"></i></div>
    <div class="kiteTools">
      <span aria-live="polite">드래그로 회전</span>
      <button type="button" data-view="front">앞쪽</button>
      <button type="button" data-view="rear">뒤쪽</button>
      <button type="button" data-view="salvo" hidden>무장</button>
      <button type="button" data-view="guard" hidden>방어막</button>
      <button type="button" data-view="spin">자동 회전</button>
    </div>
  </div>`;
}

const result={miss:'항로 이탈',drift:'항로 이탈',timeout:'시간 초과',wreck:'선체 파손',clear:'탈출 성공'};
// Older flight summaries store the name shown during the initial repair.
function flightPart(name){
  if(name==='좌현 날개')return '왼쪽 날개';
  if(name==='우현 날개')return '오른쪽 날개';
  if(name==='추진 엔진')return '엔진';
  return name==='압력 선체'?'선체':name||'선체';
}
function flightReport(footer,r){
  const l=r.last,heading=footer.querySelector('h3'),tip=footer.querySelector('p'),record=footer.querySelector('small');
  if(!r.near){
    heading.textContent='기체에 접근하세요';
    tip.textContent='기체에서 10m 안쪽으로 다가가 하차하면 장착과 출격이 가능합니다.';
    return;
  }
  if(!l||l.reason==='stock'){
    heading.textContent='출격 준비 완료';
    tip.textContent=r.total?'다음 출격에도 장착한 부품이 유지됩니다.':'강화 없이도 출격할 수 있습니다.';
    return;
  }
  heading.textContent=l.reason==='wreck'?'직전 비행 · '+flightPart(l.damage)+' 손상':result[l.reason]||'직전 비행';
  const distance=Number.isFinite(l.distance)?Math.round(l.distance)+' m':'';
  let time=Number.isFinite(l.score)?'기록 '+l.score.toFixed(2)+'초':'';
  if(time&&Number.isFinite(l.time)&&l.time>=0&&l.time<=l.score){
    const penalty=l.score-l.time;
    time='실제 비행 '+l.time.toFixed(2)+'초 + 페널티 '+penalty.toFixed(2)+'초 = '+time;
  }
  const best=Number.isFinite(r.record)?'최고 '+r.record.toFixed(2)+'초':'';
  record.textContent=[l.sectorLabel,l.hazard,distance,time,best].filter(Boolean).join(' · ');
  tip.textContent=l.reason==='clear'?'기록을 단축하려면 같은 항로에 다시 도전하세요.':
    l.tip||'현재 장비로 바로 다시 출격할 수 있습니다.';
}

function repairPanel(ui,r,photo){
  const body=document.createElement('div'),need=r.need,cost=r.patch;
  body.className='repair';
  const guide=G.inv.unlimited?'재료를 소모하지 않고 수리할 수 있습니다.':
    need==='scrap'?'부서진 외판에서 고철을 떼어 내세요.':
    need==='regolith'?'발밑의 붉은 흙을 캐세요. 루미가 내열층을 만듭니다.':
    need?'루미를 따라가서 '+ITEMS[need].name+'을 채굴하세요.':'수리 재료를 모두 모았습니다. 수리 후 바로 출격할 수 있습니다.';
  body.innerHTML=`<header>
    <div class="hull-photo">${photo}</div>
    <section><small>충돌 속도　${Math.round(G.flight.speed||0)} m/s</small>
      <h3>${flightPart(diagnosis().label)} 손상</h3><p>${guide}</p><div class="parts">${costLine(cost)}</div></section>
    </header><footer>
      <span>${r.near?'':'기체에서 10m 안쪽으로 다가가 하차하세요.'}</span>
      ${need||!r.near?'<button class="btn" data-track>'+(need?ITEMS[need].name:'기체')+' 찾기</button>':''}
      <button class="btn big gold" data-launch ${r.near&&G.inv.has(cost)?'':'disabled'}>응급 수리</button>
    </footer>`;
  const track=body.querySelector('[data-track]');
  if(track)track.onclick=()=>guideWithLumi(ui,r.waypoint());
  body.querySelector('[data-launch]').onclick=()=>r.repair();
  ui.open('building',ui.panel(callsign()+'　·　응급 수리',body,'raceWindow'));
}

export function rallyPanel(ui){
  const r=G.rally, ix=G.recovery.ix, customize=ix===0;
  const photo=`<img alt="${callsign()} 기본형" src="${fleetArt['portraits/'+'ABCDEF'[ix]+'.jpg']}">`;
  if(!r.repaired)return repairPanel(ui,r,photo);

  const body=document.createElement('div');
  body.className=customize?'refit kiteShop':'refit';
  body.innerHTML=`<header>
      ${customize?preview(photo):'<div class="hull-photo">'+photo+'</div>'}
      <section class="loadout" aria-live="polite"></section>
    </header><div class="mods"></div><footer></footer>`;
  const loadout=body.querySelector('.loadout'),mods=body.querySelector('.mods'),footer=body.querySelector('footer');
  let updatePreview;
  function refresh(part,focus,note){
    loadout.innerHTML=(customize?`<strong>${equipped(r)}</strong>${equipment(r,'frame')}`:'')+instruments(ix,r);
    const routes=G.expedition?.outer?.available.length;
    mods.innerHTML=progression(r,customize)+MODULES.map(upgrade).join('')+
      (customize?equipment(r,'weapon')+equipment(r,'barrier'):'')+
      `<p class="drillInfo">${r.total>=2?'드릴 III 장착 · 티타늄 채굴 가능':'드릴 II · '+(2-r.total)+'회 더 강화하면 티타늄 드릴 지급'}
        ${routes?'<button type="button" data-surveys>T 로버 탐사 · '+routes+'곳</button>':''}</p>`;
    const retry=r.last&&(customize||r.total<capacity)&&r.last.reason!=='clear'&&r.last.reason!=='stock'&&!focus;
    const recommend=MODULES.find(m=>m.id===r.last?.recommend&&m.cost[r.levels[m.id]]);
    footer.innerHTML=`<section class="flightReport"><h3></h3><small></small><p></p></section>
      ${r.need||!r.near?'<button class="btn" data-track>'+(r.need?ITEMS[r.need].name:'기체')+' 찾기</button>':''}
      ${retry&&r.near?'<button class="btn" data-service>'+(recommend?'추천 부품 보기':'장비 선택')+'</button>':''}
      <button class="btn big gold" data-launch ${r.near&&r.canFly?'':'disabled'}>${!r.serviced?'수리 후 재출격':retry?'그대로 재출격':'출격 · 궤도 탈출'}</button>`;
    flightReport(footer,r);
    for(const button of mods.querySelectorAll('[data-module]'))button.onclick=()=>{
      const id=button.dataset.module,cost=MODULES.find(m=>m.id===id).cost[r.levels[id]];
      if(!r.near || !G.inv.has(cost)){r.track=id;r.save();guideWithLumi(ui,r.waypoint());return;}
      r.install(id);
      refresh(id,'[data-module="'+id+'"]',fittings[id][r.levels[id]-1]+' 장착');
    };
    if(customize){
      connectKit(body,r,refresh);
      const caption=body.querySelector('.kiteTools span');
      if(note)caption.textContent=note;
      caption.classList.toggle('fitted',!!note);
    }
    const survey=mods.querySelector('[data-surveys]');
    if(survey)survey.onclick=()=>ui.openExpedition();
    const track=footer.querySelector('[data-track]');
    if(track)track.onclick=()=>guideWithLumi(ui,r.waypoint());
    const service=footer.querySelector('[data-service]');
    if(service)service.onclick=()=>{
      const options=[...mods.querySelectorAll('[data-module]:enabled')];
      const recommended=options.find(b=>b.dataset.module===r.last.recommend);
      (recommended||options[0]||body.querySelector('[data-frame]:enabled')||footer.querySelector('[data-launch]')).focus();
    };
    footer.querySelector('[data-launch]').onclick=()=>{
      if(!r.near||!r.canFly||r.flying||G.mode!=='play')return;
      if(r.serviced)return r.launch();
      G.cine.departure('repair',()=>{
        G.mode='play';
        r.launch();
      });
    };
    updatePreview?.(part);
    if(focus){
      const button=body.querySelector(focus);
      // A completed or drill-locked upgrade must not arm a different purchase
      // or the launch button. Keep navigation on the part just fitted.
      const card=button.disabled&&button.closest('article');
      if(card){
        card.tabIndex=0;
        card.setAttribute('aria-label',button.getAttribute('aria-label'));
        card.onblur=()=>card.removeAttribute('tabindex');
        card.focus();
      }else button.focus();
    }
  }
  refresh();
  const panel=ui.panel(callsign()+'　·　정비창',body,'raceWindow');
  ui.open('building',panel);
  if(customize){
    const dock=body.querySelector('[data-preview]');
    const mount=view=>kitePreview(dock,r,{loadHull,studioLight:()=>G.orbit.studioLight(),view});
    updatePreview=mount();
    panel.suspendPreview=()=>{
      const view=updatePreview?.suspend();
      updatePreview=null;
      if(!view)return;
      return focus=>{
        // The old canvas belongs to a released WebGL context.
        const old=dock.querySelector('canvas'),canvas=old.cloneNode(false);
        old.replaceWith(canvas);
        updatePreview=mount(view);
        return focus===old?canvas:focus;
      };
    };
  }
}
