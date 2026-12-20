import { G } from '../core/state.js';
import { ITEMS, RECIPES } from '../data/content.js';
import { gearIcon, itemIcon } from '../render/atlas.js';
import { IC } from './icons.js';
import { findDeposit } from '../game/deposits.js';
import { depositLayer } from '../game/ore-guidance.js';
import { wdelta } from '../core/constants.js';
import { ingredient, product } from './kit.js';

const unlock={
  crystal_seen:'오로라이트 채굴',
  ti_seen:'티타늄 광석 채굴',
  lab:'연구소 건설',
  ch2:'첫 탈출 비행 또는 챕터 2',
  food_seen:'식량 획득'
};
const sources={
  ice:'철의 분화구 바닥이나 추락지 동쪽 지하 2~5m를 파세요.',
  iron_ore:'철의 분화구 벽에서 갈색 철광석을 캐세요.',
  regolith:'붉은 표토를 드릴로 캐세요.',
  sand:'바람 사구에서 붉은 모래를 캐세요.',
  silica:'바람 사구에 솟은 흰 결정을 캐세요.',
  scrap:'추락지의 찢어진 외판이나 구부러진 배관을 캐세요.',
  crystal:'드릴 Mk.II로 동굴의 보랏빛 결정을 캐세요.',
  ti_ore:'드릴 Mk.III로 동쪽 협곡의 벽을 파세요.',
  iridium:'드릴 Mk.II로 운석을 캐세요.',
  food:'온실에서 식량을 수확하세요.'
};
function obtain(key){
  let limited=false, recipe;
  for(const made of RECIPES){
    if(!made.out?.[key] || !G.inv.recipeVisible(made))continue;
    if(outputLimited(made)){limited=true;continue;}
    // Glass and circuits have alternate formulas. Prefer one the player
    // can print now before sending them out to collect more materials.
    if(!recipe || (!G.inv.batches(recipe) && G.inv.batches(made)))recipe=made;
  }
  if(recipe){
    const raw=Object.entries(recipe.in).map(([k,n])=>ITEMS[k].name+' '+n+'개').join(' + ');
    return recipe.cat+' · '+raw+' → '+ITEMS[key].name+' '+recipe.out[key]+'개';
  }
  return limited?ITEMS[key].name+' 제작 시 수량 한도 초과':sources[key]||ITEMS[key].desc;
}
function output(r){
  const [key,qty]=r.flag?[r.id,0]:Object.entries(r.out)[0];
  return {key,qty,name:r.name||ITEMS[key].name};
}
// A fixed yield must fit both the bag and the lifetime collection counter.
// Check the final recipe before offering to spend inputs on its intermediates.
function outputLimited(r){
  for(const k in r.out)if(G.inv.room(k)<r.out[k])return true;
  return false;
}

// A repair reserve can exceed the amount already in the bag. Count what
// still needs gathering for both jobs, even before the first pickup.
function reserve(key){
  return !G.inv.unlimited && G.rally?.repaired===false ? G.rally.target?.[key]||0 : 0;
}
function shortage(r){
  return Object.entries(r.in).map(([k,n])=>[k,n+reserve(k)-G.inv.available(k)]).filter(([,n])=>n>0);
}

export function showRecipePin(el){
  const inv=G.inv;
  const r=inv.pinned && RECIPES.find(row=>row.id===inv.pinned);
  el.hidden=!r || !inv.recipeVisible(r) || !!inv.recipeDone(r) || G.expedition?.riding || G.buildings?.ghost || G.mode!=='play';
  if(el.hidden){el.deposit=null;return;}
  const limited=outputLimited(r);
  const missing=limited?[]:shortage(r);
  let guide='';
  if(missing.length && G.world){
    const pin=el.deposit=findDeposit(missing[0][0],el.deposit);
    if(pin && !pin.empty){
      const {p,yaw}=G.player;
      const dx=wdelta(pin.x,p.x),dz=wdelta(pin.z,p.z);
      const angle=Math.atan2(dx,-dz)+yaw;
      const dir='↑↗→↘↓↙←↖'[(Math.round(angle*4/Math.PI)%8+8)%8];
      const d=Math.hypot(dx,dz);
      const bearing=d>=1?dir+' '+Math.round(d)+'m · ':pin.y<=p.y?'발밑 · ':'';
      guide=bearing+depositLayer(pin.y,pin.depth,'노출',p.y);
    }else if(!pin)guide=obtain(missing[0][0]);
  }else el.deposit=null;
  const viaLumi=G.ui?.quickCraft===false;
  const button=G.input?.touchMode?(viaLumi?'루미':'가방'):'E';
  const shortcut='<kbd>'+button+'</kbd>'+(viaLumi?' → 제작과 가방':'');
  const stamp=r.id+limited+JSON.stringify(missing)+guide+shortcut;
  if(el.dataset.stamp===stamp)return;
  el.dataset.stamp=stamp;
  const {key,name}=output(r);
  const status=limited?'제작 시 수량 한도 초과':missing.length?
    missing.map(([k,n])=>ITEMS[k].name+' '+n+'개').join(' · ')+' 부족':'재료 준비 완료';
  el.innerHTML='<img alt="" src="'+gearIcon(key)+'"><div><strong>'+name+'</strong>'+shortcut+'<span>'+
    status+'</span>'+(guide?'<small>'+guide+'</small>':'')+'</div>';
  el.classList.toggle('ready',!limited && !missing.length);
}

// The list stays in place after a batch, even when the last ingredient is used.
export function recipeBook(ui,host,rows,tutorial){
  const inv=G.inv;
  const active=rows.find(r=>r.id===ui.recipeID)||rows[0];
  if(!active){
    host.innerHTML='<p class="hint emptyBook">이 재료를 쓰는 조합이 없습니다. B로 건설 재료를 확인하세요.</p>';
    return;
  }
  ui.recipeID=active.id;
  const list=document.createElement('div');
  list.className='recipes scroll';
  list.setAttribute('role','group');
  list.setAttribute('aria-label','제작 목록');
  const detail=document.createElement('article');
  detail.className='rcard scroll';
  host.append(list,detail);
  const refresh=()=>ui.openCraft(ui.craftTab);
  const selected=active.id;
  for(const r of rows){
    const {key,qty,name}=output(r);
    const pick=document.createElement('button');
    pick.className='pick';
    pick.dataset.pick=r.id;
    pick.setAttribute('aria-pressed',String(selected===r.id));
    const done=inv.recipeDone(r), locked=!done && !inv.recipeVisible(r);
    const available=inv.batches(r)>0;
    const limited=!available && !locked && outputLimited(r);
    pick.classList.toggle('locked',locked);
    pick.classList.toggle('available',available);
    const status=locked?'잠김':done?'':available?'제작 가능':limited?'수량 한도':'재료 부족';
    const caption=done?'장착 완료':locked?unlock[r.req]||'잠김':limited?status:
      r.id===inv.pinned?'고정 중':r.id===tutorial?'현재 목표':r.flag?status:Object.keys(r.in).map(k=>ITEMS[k].name).join(' · ');
    pick.innerHTML='<img alt="" src="'+gearIcon(key)+'"><span><b>'+name+'</b><small>'+(available?IC.check:'')+caption+'</small></span>'+
      '<em>'+(locked?IC.lock:done?IC.check:qty?'×'+qty:IC.wrench)+'</em>';
    pick.setAttribute('aria-label',[name,qty?qty+'개':'',caption,status===caption?'':status].filter(Boolean).join(' '));
    pick.onclick=()=>{
      ui.recipeID=r.id;
      ui.receipt=null;
      refresh();
      ui.overlay.querySelector('[data-pick="'+r.id+'"]')?.focus({preventScroll:true});
    };
    list.appendChild(pick);
  }
  const r=active,{key,qty,name}=output(r),available=inv.batches(r);
  detail.dataset.recipe=r.id;
  detail.setAttribute('aria-label',name);
  detail.classList.toggle('can',available>0);
  detail.innerHTML=product(name,gearIcon(key,192),qty,inv.count(key));
  const result=detail.querySelector('.result');
  if(r.flag){
    const state=result.querySelector('span');
    if(inv.recipeDone(r)){
      state.className='done';
      state.innerHTML=IC.check+' 장착 완료';
    }else state.remove();
    if(r.desc)result.lastElementChild.insertAdjacentHTML('beforeend','<p class="ds">'+r.desc+'</p>');
  }
  if(qty && ITEMS[key].kind==='use')result.lastElementChild.insertAdjacentHTML('beforeend','<p class="ds effect">'+ITEMS[key].desc+'</p>');
  if(inv.recipeDone(r))return;
  if(!inv.recipeVisible(r)){
    detail.classList.add('locked');
    detail.insertAdjacentHTML('beforeend','<p class="ds">'+IC.lock+'　해제 조건 · '+(unlock[r.req]||'잠김')+'</p>');
    return;
  }
  const pinned=inv.pinned===r.id;
  const ingredients=Object.entries(r.in);
  const missing=shortage(r);
  const reserved=ingredients.filter(([k])=>reserve(k)).map(([k])=>ITEMS[k].name+' '+reserve(k)+'개');
  const spending=available>0 && !inv.unlimited;
  detail.insertAdjacentHTML('beforeend',
    '<div class="planHead"><b>필요 재료</b><button class="pinButton" aria-pressed="'+pinned+'">'+IC.pin+
      (pinned?'고정 해제':'화면에 고정')+'</button></div>'+
    '<div class="formula">'+ingredients.map(([k,n])=>
      ingredient(ITEMS[k].name,itemIcon(k),inv.available(k),n+reserve(k),spending?n:null)).join('')+'</div>'+
    (reserved.length?'<small class="reserve">'+(spending?'':'필요 수량 중 ')+reserved.join(' · ')+'는 응급 수리용으로 남겨 둡니다.</small>':'')+
    (inv.unlimited?'<small class="reserve">자원 무제한 · 재료 소모 없음</small>':''));
  const pin=detail.querySelector('.pinButton');
  pin.onclick=()=>{
    inv.pinned=pinned?null:r.id;
    refresh();
    const current=ui.overlay.querySelector('.pinButton');
    current?.focus({preventScroll:true});
    current?.scrollIntoView({block:'nearest',inline:'nearest'});
  };
  const buttons=document.createElement('div');
  buttons.className='btns';
  const stock=document.createElement('div');
  stock.className='stock';
  detail.appendChild(stock);
  detail.appendChild(buttons);
  if(outputLimited(r)){
    stock.innerHTML='<strong>'+name+' '+qty+'개를 만들면 수량 한도를 넘습니다.</strong>';
  }else if(missing.length){
    ui.processingButton(buttons,r.in,()=>{
      refresh();
      ui.overlay.querySelector('[data-batch=one]:enabled')?.focus();
    });
    const process=buttons.querySelector('.processMissing');
    const guide=process?.title||obtain(missing[0][0]);
    stock.innerHTML='<strong>'+missing.map(([k,n])=>ITEMS[k].name+' '+n+'개').join(' · ')+' 부족</strong>'+
      '<div class="findTip">'+guide+'</div>';
    if(process)process.setAttribute('aria-label','부족분 가공 · '+guide);
    else {
      pin.classList.add('btn');
      buttons.appendChild(pin);
    }
  }else if(r.flag)stock.hidden=true;

  // Preview the actual batch for mouse and keyboard. The inventory alone
  // commits the cost when the button is activated.
  const needs=detail.querySelectorAll('.formula .need');
  const remaining=detail.querySelectorAll('.formula .remaining');
  let focused,primary,planned;
  function preview(button,times){
    if(planned===button)return;
    planned?.classList.remove('planned');
    planned=button;
    button.classList.add('planned');
    if(r.flag)return;
    result.querySelector('strong').textContent=name+' ×'+times*qty;
    needs.forEach((el,i)=>{
      const [k,n]=ingredients[i];
      el.textContent=n*times;
      if(spending)remaining[i].textContent=inv.count(k)-n*times;
    });
    stock.innerHTML='<span>'+times+'회 제작 후</span><strong>'+name+' 총 '+(inv.count(key)+qty*times)+'개</strong>';
  }
  function batch(label,times,id){
    const b=document.createElement('button');
    b.className='btn';
    b.dataset.batch=id;
    b.textContent=label;
    b.disabled=!available || times>available;
    if(!b.disabled){
      const cost=inv.unlimited?'소모 없음':ingredients.map(([k,n])=>ITEMS[k].name+' '+n*times+'개').join(' · ')+' 소모';
      const total=qty?', 제작 후 총 '+(inv.count(key)+times*qty)+'개':'';
      b.setAttribute('aria-label',name+' '+label+', '+cost+total);
      const show=()=>preview(b,times);
      if(id==='one'){primary=show;show();}
      b.onfocus=()=>{
        focused=show;
        show();
        if(b.matches(':focus-visible'))b.scrollIntoView({block:'nearest',inline:'nearest'});
      };
      b.onblur=()=>{focused=null;primary();};
      // A reflow can put a new button under a stationary cursor. Only
      // real pointer interaction should override the focused quantity.
      b.onpointermove=show;
      b.onpointerdown=show;
      b.onkeydown=e=>{if(e.code==='Space'||e.key==='Enter')show();};
      b.onpointerleave=()=> (focused||primary)();
    }
    b.onclick=()=>{
      ui.doCraft(r.id,times);
      // Narrow screens scroll the whole workbench, not just the recipe
      // card. Keep a repeatable action within reach after the rebuild.
      const next=ui.overlay?.querySelector('[data-batch="'+id+'"]:enabled');
      next?.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    buttons.appendChild(b);
  }
  batch(r.flag?'제작 후 장착':qty+'개 제작',1,'one');
  if(qty && available){
    batch('5회 · '+5*qty+'개',5,'five');
    batch((inv.unlimited?available+'회 · ':'최대 ')+available*qty+'개',available,'all');
  }
}
