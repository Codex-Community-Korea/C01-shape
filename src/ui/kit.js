import { ITEMS, RECIPES } from '../data/content.js';

// The live HUD and the component preview use the same gauges and counts.
const symbols = {
  hp: 'M12 21 3.6 12.6C-2 6.7 6 .1 12 6.4 18 .1 26 6.7 20.4 12.6Z',
  o2: 'M12 2C9.5 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4.5-8-7-12M9 14q0 3 3 3',
  jet: 'M6 18V8l3-3 3 3v10Zm6 0V8l3-3 3 3v10ZM9 20v2m6-2v2M6 13h12'
};
export function suitGauges(){
  const row=(id,name)=>`<div class="vrow" data-vital="${id}" ${id==='jet'?'id="jetrow"':''}>
    <span class="lab"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[id]}"/></svg>${name}</span>
    <div class="vbar ${id}" role="meter" aria-label="${name}" aria-valuemin="0"><i></i></div>
    <span class="num"><b id="v${id}"></b><small></small>${id==='jet'?'<em>미장착</em>':''}</span>
  </div>`;
  return `<section class="vitals" aria-label="우주복 상태">
    ${row('hp','체력')}${row('o2','산소')}${row('jet','추진팩')}
    <span class="lsbadge" id="ls"></span>
  </section>`;
}

export function setGauge(root,id,value,max){
  const row=root.querySelector('[data-vital="'+id+'"]');
  const bar=row.querySelector('.vbar'), n=Math.ceil(Math.max(0,Math.min(value,max)));
  if(bar.getAttribute('aria-valuenow')===String(n) && bar.getAttribute('aria-valuemax')===String(max))return;
  bar.setAttribute('aria-valuenow',n);
  bar.setAttribute('aria-valuemax',max);
  bar.firstElementChild.style.width=100*n/max+'%';
  row.classList.toggle('critical',n/max<.25);
  row.querySelector('b').textContent=n;
  row.querySelector('small').textContent=' / '+max;
}

export const stockLabel = amount => amount === Infinity ? '∞' : amount;

export function ingredient(name,icon,have,need,spend=null){
  const balance=spend===null?'':'<span>→ <b class="remaining">'+stockLabel(have-spend)+'</b></span>';
  return `<div class="ingredient${have<need?' short':''}">
    <img alt="" src="${icon}"><span>${name}</span>
    <span class="balance"><span>보유 <b>${stockLabel(have)}</b></span>${balance}</span>
    <span>${spend===null?'필요':'소모'} <b class="need">${spend??need}</b></span>
  </div>`;
}
export function product(name,icon,qty,have){
  return `<div class="ingredient result">
    <div class="partArt"><img alt="" src="${icon}"></div>
    <div><strong>${name}${qty?' ×'+qty:''}</strong>
    <span>${qty?'가방에 <b>'+have+'</b>개':'제작 시 바로 장착'}</span></div>
  </div>`;
}

// Selecting from the bag readies the item. Only an explicit slot choice
// can displace another item, and the two tool slots stay reserved.
export function bagControls(grid,inv,onFilter,onReady){
  const bar=document.createElement('div');
  bar.className='bagControls';
  bar.innerHTML='<div class="bagHand"><strong role="status"></strong><span></span><label><span>단축바</span><select></select></label></div><div class="bagKeys"></div>';
  const picker=bar.querySelector('select');
  const guide=bar.querySelector('.bagKeys');
  const cells=new Map([...grid.querySelectorAll('[data-item]')].map(c=>[c.dataset.item,c]));
  guide.hidden=!cells.size;
  const canAssign=k=>ITEMS[k]?.kind==='block'||ITEMS[k]?.kind==='use';
  const nearest={block:'nearest',inline:'nearest'};
  const touch=globalThis.matchMedia?.('(any-pointer: coarse)').matches;
  let pending,lastHint;

  function hint(c,pointer=false){
    const k=c?.dataset.item;
    let text='클릭 선택 · <span>3–9번 지정 · </span>우클릭<span> / Shift+Enter</span> 조합';
    if(pending)text='교체할 번호를 고르세요';
    else if(touch)text='‘조합 보기’는 단축바를 바꾸지 않아요.';
    else if(k&&!canAssign(k))text='클릭 / Enter · 조합 '+(c.classList.contains('chosen')?'해제':'보기');
    else if(k&&!pointer&&c.matches(':focus-visible'))text='3–9 지정 · ⇧Enter 조합';
    if(text!==lastHint){lastHint=text;guide.innerHTML=text;}
  }
  function update(){
    const key=pending||inv.selected(), item=ITEMS[key];
    const gear=item?.kind==='tool'&&RECIPES.findLast(r=>r.flag?.startsWith(key)&&inv.recipeDone(r));
    const name=gear?.name||item?.name||'빈칸';
    const status=bar.querySelector('strong');
    status.textContent=name;
    status.setAttribute('aria-label',name+(pending?' 교체할 번호 선택':' '+(inv.sel+1)+'번 선택 중'));
    bar.querySelector('span').textContent=pending?'빈칸 없음':item?.kind==='use'?item.desc:'';
    hint(document.activeElement);
    picker.setAttribute('aria-label',name+' 단축바 번호');
    picker.disabled=!canAssign(key)||!cells.has(key);
    picker.replaceChildren();
    if(pending){
      const placeholder=new Option('선택','',true,true);
      placeholder.disabled=true;
      picker.add(placeholder);
    }
    for(let i=0;i<inv.hotbar.length;i++){
      if(picker.disabled ? i!==inv.sel : i<2)continue;
      const active=!pending&&i===inv.sel, other=ITEMS[inv.hotbar[i]];
      const label=active?'':other?' · '+other.name+(pending?' 교체':' 맞교환'):' · 빈칸';
      picker.add(new Option((i+1)+'번'+label,i+1,active,active));
    }
    for(const [k,c] of cells){
      const slot=inv.hotbar.indexOf(k,2), active=k===inv.selected();
      if(slot>=2)c.dataset.slot=slot+1;else delete c.dataset.slot;
      c.setAttribute('aria-current',String(active));
      const action=canAssign(k)?slot>=2?(slot+1)+'번 '+(active?'선택 중':'선택'):'단축바 등록':'관련 조합';
      c.setAttribute('aria-label',ITEMS[k].name+' '+inv.count(k)+'개, '+action);
    }
  }
  function ready(k,slot){
    const old=inv.hotbar.indexOf(k,2);
    if(slot==null){
      const empty=inv.sel>=2&&!inv.selected()?inv.sel:inv.hotbar.indexOf(null,2);
      slot=old>=2?old:empty;
    }
    pending=slot<2?k:null;
    if(!pending){
      if(old>=2)inv.hotbar[old]=inv.hotbar[slot];
      inv.hotbar[slot]=k;
      inv.sel=slot;
      onReady();
    }
    update();
    cells.get(k)?.scrollIntoView(nearest);
  }
  picker.onchange=()=>{
    if(!picker.value)return;
    const k=pending||inv.selected();
    ready(k,Number(picker.value)-1);
    cells.get(k)?.focus();
  };
  // Tab directly between the pending item and its slot picker. Focusing
  // another bag cell on the way would cancel the replacement.
  grid.onkeydown=picker.onkeydown=e=>{
    if(!pending||e.key!=='Tab'||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return;
    const cell=cells.get(pending);
    if(e.target!==(e.shiftKey?picker:cell))return;
    e.preventDefault();
    (e.shiftKey?cell:picker).focus();
  };
  for(const [k,c] of cells){
    const item=ITEMS[k], assign=canAssign(k);
    c.classList.toggle('largeCount',inv.count(k)>99999);
    c.title=item.name+' '+inv.count(k)+'개 · '+item.desc;
    if(!touch)c.title+='\n'+(assign?'클릭 선택 · 3–9번 지정\n':'')+'우클릭 / Shift+Enter 관련 조합';
    if(!assign)c.setAttribute('aria-pressed',String(c.classList.contains('chosen')));
    c.setAttribute('aria-keyshortcuts',(assign?'3 4 5 6 7 8 9 ':'')+'Shift+Enter');
    c.onfocus=()=>{
      if(pending&&pending!==k){pending=null;update();}
      hint(c);
      if(c.matches(':focus-visible'))c.scrollIntoView(nearest);
    };
    c.onpointermove=()=>hint(c,true);
    c.onpointerleave=()=>hint(document.activeElement);
    c.onblur=()=>hint();
    // Filtering rebuilds the bag and scrolls the chosen recipe into view.
    // In a stacked layout that can hide the restored keyboard focus.
    const filter=()=>{
      onFilter(k);
      const active=document.activeElement;
      if(active?.dataset.item===k&&active.matches(':focus-visible'))active.scrollIntoView(nearest);
    };
    c.onclick=()=>assign?ready(k):filter();
    const inspect=()=>{c.focus({preventScroll:true});onFilter(k);};
    c.oncontextmenu=e=>{e.preventDefault();inspect();};
    if(touch){
      // Keep the recipe action beside its item as the bag scrolls. Browsing
      // must bypass ready(), even when an empty slot would accept the item.
      const pair=document.createElement('div'), recipes=document.createElement('button');
      pair.className='bagItem';
      recipes.type='button';
      recipes.tabIndex=-1; // Shift+Enter on the item keeps the bag's original Tab order.
      recipes.className='itemRecipes';
      recipes.dataset.recipesFor=k;
      const chosen=c.classList.contains('chosen');
      recipes.textContent=chosen?'조합 해제':'조합 보기';
      recipes.setAttribute('aria-label',item.name+' '+recipes.textContent);
      recipes.setAttribute('aria-pressed',String(chosen));
      recipes.onclick=inspect;
      c.replaceWith(pair);
      pair.append(c,recipes);
    }
    c.onkeydown=e=>{
      if(e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
      if(e.shiftKey&&e.key==='Enter'){e.preventDefault();filter();}
      else if(!e.shiftKey&&assign&&/^[3-9]$/.test(e.key)){e.preventDefault();ready(k,Number(e.key)-1);}
    };
  }
  update();
  return bar;
}
