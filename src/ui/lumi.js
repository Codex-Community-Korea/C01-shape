import { G } from '../core/state.js';
import { stockLabel } from './kit.js';
import { ITEMS } from '../data/content.js';
import { wdist } from '../core/constants.js';
import { itemIcon } from '../render/atlas.js';
import { SITES } from '../world/worldgen.js';
import { callsign, diagnosis } from '../game/recovery.js';

import { portrait,commandList } from './lumi-menu.js';
export { portrait };

// The rover can still accept fuel below the service cutoff.
export const roverCharge = value => value>=99.9 ? 100 : Math.min(99,Math.ceil(value));

export function openLumi(ui){
  const p=G.player,r=G.rally,rover=G.expedition,inv=G.inv;
  const body=document.createElement('div');
  body.className='lumiDesk';
  const task=r?.objective(),need=r?.need;
  const distance=Math.round(wdist(p.p.x,p.p.z,SITES.crash.x,SITES.crash.z));
  let line='필요한 작업을 골라 주세요.',action='제작과 가방',run=()=>ui.openCraft();
  if(rover?.riding){
    line='배터리가 '+roverCharge(rover.battery)+'% 남았어요. 경로를 확인할까요?';
    action='로버 관리';run=()=>ui.openExpedition();
  }else if(need){
    const count=Math.max(0,r.target[need]-inv.count(need));
    line=need==='regolith'&&!r.repaired?'내열층을 입히려면 붉은 흙이 '+count+'개 더 필요해요.':
      need==='scrap'&&!r.repaired?'부서진 외판에서 고철 '+count+'개를 더 떼어 주세요. 붉은 흙으로 틈을 메울 수 있어요.':
      ITEMS[need].name+' '+count+'개가 더 필요해요. 가까운 곳부터 찾아볼게요.';
    action=ITEMS[need].name+' 안내';run=()=>guide(ui,r.waypoint());
  }else if(r){
    line=!r.near?callsign()+'까지 '+distance+'m 남았어요. 저를 따라오세요.':
      !r.repaired?diagnosis().label+' 수리 준비가 끝났어요. 바로 시작할까요?':
      r.track?'부품을 장착할 수 있어요.':'바로 출격할 수 있어요. 장비를 바꿔 볼까요?';
    if(!r.near){action='기체 안내';run=()=>guide(ui,r.waypoint());}
    else {action=r.repaired?'기체 점검':'응급 수리';run=()=>ui.openRally();}
  }
  const dose=(key,qty,max)=>`<button data-dose="${key}" ${inv.available(key)>0&&qty<max-1?'':'disabled'}>
    <img alt="" src="${itemIcon(key)}">${ITEMS[key].name} <b>× ${stockLabel(inv.available(key))}</b></button>`;
  body.innerHTML=`<div class="lumiOrder">${portrait}<div><b>${task?.title||'탐사 지원'}</b><p>${line}</p></div>
      <button class="btn gold" data-order>${action}</button></div>
    <nav class="lumiCommands" aria-label="루미에게 요청">${commandList({riding:rover?.riding,rover:!!rover,delay:G.entities.scanCd,rally:!!r})}</nav>
    <div class="lumiAid"><span>즉시 사용</span>${dose('medkit',p.hp,p.maxHp)}${dose('o2can',p.o2,p.maxO2)}</div>`;
  const commands={
    craft:()=>ui.openCraft(),ship:()=>r?ui.openRally():ui.openJourney(),
    map:()=>ui.openMap(),build:()=>ui.openBuild(),rover:()=>ui.openExpedition(),
    scan:()=>{ui.closeAll(true);G.entities.scan(p.p);}
  };
  body.querySelector('[data-order]').onclick=run;
  for(const b of body.querySelectorAll('[data-lumi]'))b.onclick=commands[b.dataset.lumi];
  for(const b of body.querySelectorAll('[data-dose]'))b.onclick=()=>{
    if(!inv.available(b.dataset.dose))return;
    p.useItem(b.dataset.dose);ui.closeAll(true);p.assistDrone('aid');
  };
  ui.open('lumi',ui.panel('루미',body,'lumiPanel'));
}
export function guide(ui,target){
  ui.closeAll(true);
  if(!target){ui.toast('근처에 채굴할 광물이 없어요. 로버 탐사를 이용하세요.');return;}
  G.player.assistDrone('guide',target);
  G.audio.play('notify',{volume:.48,pitch:1.24});
  ui.toast('루미　'+target.label+' 방향으로 안내할게요.');
}

export function attachLumi(ui,name,panel){
  if(G.mode!=='play'||!['building','map','expedition','build','craft','journey'].includes(name))return;
  const h=panel.querySelector('.ph');
  if(!h)return;
  const button=document.createElement('button');
  button.className='lumiReturn';
  button.setAttribute('aria-label','루미에게 돌아가기');
  button.innerHTML=portrait+'루미';
  // Keep the originating command across a child panel's own refreshes.
  const from=ui.overlayName==='lumi' ? ui.overlay.querySelector('[data-lumi]:focus')?.dataset.lumi :
    ui.overlayName===name ? ui.overlay.querySelector('.lumiReturn')?.dataset.from : null;
  if(from)button.dataset.from=from;
  button.onclick=()=>{
    openLumi(ui);
    if(from)ui.overlay.querySelector('[data-lumi="'+from+'"]:enabled')?.focus();
  };
  h.classList.add('withLumi');
  h.prepend(button);
}
