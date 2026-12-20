import {button,dialog,el} from './ui.mjs'
import {ships} from '../pilot/flight.mjs'
import {testStages,testShots,terraStages} from '../campaign/teststate.mjs'
import './testdeck.css'

// Small vector vistas keep all four starting points visible without a second renderer.
const scenes=[
  '<path d="m54 48 37-5 20-13 1 12 29 3-7 5-36 4-43-2ZM66 45l15-9 6 6z"/><path fill="#ffcb7d" d="m64 44-5-8 8 5-4-11 13 13-7 1z"/>',
  '<path d="M70 50V36l8-7h27l8 7v14zM88 29v-9h2v9zM51 48h7v-5H42l6-8h25l-6 8h-7v5h9v4H51zm67 3V40h6v11z"/><path fill="#ffdeb1" d="M79 37h8v3h-8zm11 0h8v3h-8zm11 0h5v3h-5z"/>',
  '<path d="M43 50V39l13-9 8 6 11-7v18h6V20l3-4h7l3 4v27h4V26l4-4h7l3 4v21h5V35h18v16z"/><path fill="#89e5ee" d="M49 42h20v2H49zm34-18h9v3h-9zm17 5h10v3h-10zm21 10h9v2h-9z"/>',
  '<path d="M38 50v-6h6q7-22 21 0h7v-7h12v10h6V16l8-15 7 15v31h6V15h4v32h8V28h4v19h8v4z"/><path fill="#ffcca1" d="M93 30h9v3h-9zm-2 8h13v3H91zm-38 7h8v3h-8zm46-28h2v4h-2z"/>'
]
function vista(i){
  return `<svg class="td-view" aria-hidden="true" viewBox="0 0 160 60" preserveAspectRatio="xMidYMax slice">
    <circle cx="${[130,52,124,65][i]}" cy="23" r="14" fill="currentColor" opacity=".87"/>
    <path fill="currentColor" opacity=".48" d="M0 32 22 26 47 38 69 32 91 39 132 27 146 29 160 23V60H0Z"/>
    <path fill="currentColor" opacity=".4" d="M0 26 12 28 54 45 101 42 147 36 160 38V60H0Z"/>
    <g fill="#132236">${scenes[i]}<path d="M0 42 36 48 77 47 123 50 160 41V60H0Z"/></g>
    <path fill="#080f1e" d="M0 47 47 56 96 53 142 55 160 52V60H0Z"/>
  </svg>`
}

function toggle(id,label,on,key=''){
  return `<button data-act="test-${id}" aria-pressed="${!!on}">${label}${key}<span>${on?'켬':'끔'}</span></button>`
}

const symbols=[
  '<path d="M12 8c-3-4-10 0-9 5s4 9 9 7c5 2 8-2 9-7S15 4 12 8Z M12 8q0-6 6-6-1 5-6 6Zm0 0L9 3"/>',
  '<path d="M3 21h18M12 21v-7C6 14 3 11 3 6c6 0 9 3 9 8m0 0C11 7 14 3 21 3c0 6-3 10-9 11Z"/>',
  '<circle cx="7" cy="15" r="4"/><path d="m4 12 9-9m-3 15L21 7m-9 1 5-5M2 22h20"/>',
  '<path d="M2 8h12a3 3 0 1 0-3-3M4 12h15a3 3 0 1 0-3-3M2 16h10a3 3 0 1 1-3 3"/>',
  '<path d="M2 21V10h6v11M8 21V5l5-3 3 3v16m0-8h6v8H2m10-12h.5m-.5 4h.5m-.5 4h.5"/>'
]
const terraKey=id=>'terra-'+id

export function deckTerra(){
  const value=el('deckStage')?.value
  return terraStages.find(s=>terraKey(s.id)===value)?.id
}

export function deckStage(){
  return deckTerra()?'upgrade':el('deckStage')?.value
}

export function testDeck({id,ship=1,resources=false,film=false,shot='free',terra}={}){
  const old=el('testDeck')
  const prior=old?.dataset.focus, priorAction=old?.dataset.action
  const scroll=old?.scrollTop||0
  const framing=film&&testShots.some(s=>s.id===shot)?shot:'free'
  // Keep the exact link target across menu rebuilds, including all five upgrade variants.
  const start=terraStages.some(s=>String(s.id)===String(terra))?terraKey(terra):testStages.find(s=>s.id===id)?.id
  const selected=framing!=='free'&&priorAction?.startsWith('test-shot-')?'escape':
    el('deckStage')?.value||start||testStages[0].id
  const fleet=ships.map((craft,i)=>`<button data-act="test-ship-${i}" aria-pressed="${i===ship}" aria-keyshortcuts="${i+1}">
    <i aria-hidden="true">${i+1}</i>${craft.name}</button>`).join('')
  const launch=testStages.map(({label,id,detail},i)=>`<button data-act="test-start-${id}" data-point="${id}" class="td-place" title="${label}에서 시작">
    ${vista(i)}<i>0${i+1}</i><b>${label}</b><small>${detail}</small></button>`).join('')
  const garden=terraStages.map(({label,id,detail},i)=>`<button data-act="test-terra-${id}" data-point="${terraKey(id)}" title="${label}에서 시작 · ${detail}">
    <svg viewBox="0 0 24 24" aria-hidden="true">${symbols[i]}</svg>
    <b>${label}</b><small>${detail}</small></button>`).join('')
  const shots=testShots.map(s=>`<button data-act="test-shot-${s.id}" aria-pressed="${s.id===framing}">${s.label}</button>`).join('')
  const options=testStages.map(s=>`<option value="${s.id}">${s.label}</option>`).join('')+
    '<optgroup label="테라포밍 시연">'+terraStages.map(s=>`<option value="${terraKey(s.id)}">${s.label}</option>`).join('')+'</optgroup>'
  const content=`<div id="testDeck">
    <div class="td-label">기체 선택 <span>1 – 6</span></div>
    <div class="td-fleet" role="group" aria-label="기체">${fleet}</div>
    <div class="td-toggles">${toggle('resources','자원 무제한',resources)}${toggle('film','영상 촬영',film,'<kbd>F8</kbd>')}</div>
    ${film?`<section class="td-camera" aria-label="촬영 장면">
      <div class="td-label">촬영 장면 <span>A / D</span><em>04에서 장면 선택 가능</em></div>
      <div class="td-shots">${shots}</div>
      <div class="td-help">WASD 이동 · Q/E 높이 · 드래그 회전 · 휠 확대 · Shift 가속 · Space 정밀 이동</div>
    </section>`:''}
    <div class="td-label">테라포밍 시연 <em>${film?'시연 선택 시 촬영 꺼짐':'온실에서 도시까지'}</em></div>
    <div class="td-terra" role="group" aria-label="테라포밍 시연">${garden}</div>
    <div class="td-label">시작 지점 <em>카드를 누르면 바로 시작합니다</em></div>
    <div class="td-grid" role="group" aria-label="시작 지점">${launch}</div>
    </div>`
  const actions=`<label class="td-link">링크에 담을 지점<select id="deckStage">${options}</select></label>`+
    button('test-copy','링크 복사','','primary')+button('close','닫기','Esc')
  dialog('DEVELOPER　 /　 PLAY LAB','테스트 모드<span class="td-isolated">원정 저장과 분리</span>',content,actions,true)
  const root=el('testDeck'), panel=root.closest('.dialog'), picker=el('deckStage')
  const control=key=>Array.from(panel.querySelectorAll('[data-act]')).find(b=>b.dataset.act===key)
  function mark(stage){
    picker.value=stage
    for(const item of root.querySelectorAll('[data-point]')){
      const picked=item.dataset.point===stage
      item.toggleAttribute('data-picked',picked)
      item.setAttribute('aria-current',String(picked))
    }
  }
  mark(selected)
  picker.addEventListener('change',()=>{
    mark(picker.value)
    root.querySelector('[data-picked]').scrollIntoView({block:'nearest'})
  })
  panel.addEventListener('focusin',event=>{
    if(event.target.dataset.point)mark(event.target.dataset.point)
  })
  // A shortcut acts on a different button from the one the player is navigating.
  let shortcutFocus
  panel.addEventListener('click',e=>{
    const btn=e.target.closest('[data-act]')
    if(!btn)return
    if(btn.dataset.point)mark(btn.dataset.point)
    root.dataset.action=btn.dataset.act
    root.dataset.focus=shortcutFocus??btn.dataset.act
    // A rehearsal may open in a separate tab, leaving this menu ready for another choice.
    if(btn.dataset.point||btn.dataset.act==='test-copy')queueMicrotask(()=>{
      if(btn.isConnected&&document.activeElement===document.body)btn.focus({preventScroll:true})
    })
  },true)
  panel.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.defaultPrevented)return
    if(e.target.closest('input,textarea,[contenteditable=true]'))return
    let action
    if(e.code==='F8')action='test-film'
    else if(e.target===picker)return
    else if(/^Digit[1-6]$/.test(e.code))action='test-ship-'+(Number(e.code[5])-1)
    else if(film&&e.code==='KeyW'&&e.target.closest('.td-shots')){
      control('test-start-escape').focus()
    }else if(film&&['KeyA','KeyD'].includes(e.code)){
      const index=testShots.findIndex(s=>s.id===framing),n=testShots.length
      action='test-shot-'+testShots[(index+(e.code==='KeyD'?1:-1)+n)%n].id
    }else if(['ArrowRight','ArrowLeft'].includes(e.code)){
      const group=e.target.parentElement
      const buttons=[...group.querySelectorAll(':scope > button')]
      if(!buttons.includes(e.target)||buttons.length<2)return
      const index=buttons.indexOf(e.target),n=buttons.length
      buttons[(index+(e.code==='ArrowRight'?1:-1)+n)%n].focus()
    }else return
    e.preventDefault()
    e.stopPropagation()
    if(action&&!e.repeat){
      if(action==='test-film'||action.startsWith('test-ship-')){
        shortcutFocus=e.target===picker?picker.id:e.target.closest('[data-act]')?.dataset.act
      }
      control(action)?.click()
      shortcutFocus=undefined
    }
  })
  // Turning off filming removes the shot buttons. Fall back to the film toggle.
  const focus=(prior===picker.id?picker:control(prior))??control(priorAction)??root.querySelector('[data-picked]')
  focus.focus({preventScroll:true})
  root.scrollTop=scroll
  if(root.contains(focus)&&(!old||focus.offsetTop<root.scrollTop||focus.offsetTop+focus.offsetHeight>root.scrollTop+root.clientHeight)){
    focus.scrollIntoView({block:'nearest',inline:'nearest'})
  }
}
