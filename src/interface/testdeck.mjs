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

// Keep each subject in the centre so the five previews also work at phone width.
const rehearsals=[
  // Greenhouse and the first fruit.
  `<circle cx="91" cy="17" r="10" fill="#ffeba7"/>
    <path fill="#9f5260" d="M0 23 23 17 44 26 64 28 94 24 108 15 128 22V44H0Z"/>
    <path fill="#287572" stroke="#ffe3a5" stroke-width="1.6" d="M34 34a29 29 0 0 1 58 0Z"/>
    <path fill="#82d4a8" d="M37 26q4-17 26-20L45 26zm15 0L68 7l5 3-12 16Z"/>
    <path stroke="#fff1bb" opacity=".85" fill="none" d="M36 22h54M44 12h38M47 32Q48 9 63 5q15 4 16 27M63 6v18"/>
    <path fill="#174439" d="M0 30 35 33Q41 22 50 28q7-14 16-5 9-9 17 4 10-4 14 7l31-7v17H0Z"/>
    <path fill="#7cca66" d="M47 33Q37 34 38 24q10 2 9 9m25-9q-1-11 12-12-3 9-12 12m8 11q1-8 12-7-3 6-12 7"/>
    <circle cx="54" cy="31" r="7" fill="#ffa13f"/><circle cx="77" cy="31" r="6" fill="#ff8352"/>
    <circle cx="66" cy="30" r="9" fill="#ff5031"/>
    <path fill="#a1de55" d="m66 21-3-6 5 5 6-2-4 4 3 4-7-3-6 2 3-4-4-2Z"/>
    <path fill="#fff2a3" d="M60 30q0-4 4-4l-2 4ZM49 30q0-3 3-3l-1 3Z"/>
    <path fill="#102b32" d="M0 35 35 37 45 34 59 39 77 39 96 33 128 36V44H0Z"/>`,
  // Seed tower and a new canopy.
  `<circle cx="55" cy="21" r="14" fill="#faffaf"/>
    <path fill="#457d72" d="M0 18 31 23 43 17 58 29 87 19 98 21 121 13 128 15V44H0Z"/>
    <path fill="#194b45" d="M0 22Q36 35 67 31T128 26V44H0Z"/>
    <path fill="#28994e" d="M62 23q-8-5 1-11 0-6 7-6 7-8 13 2 9 1 8 10 4 8-12 9H66Z"/>
    <path fill="#7bd954" d="M57 17q0-4 6-6 1-6 7-6 9-7 13 3 5 0 6 5l-13 7-4-4-9 4Z"/>
    <path fill="#dcf972" d="M60 15q1-4 5-5 1-5 6-5 7-5 11 3L71 9Z"/>
    <path fill="#153536" d="M69 36 71 26 63 18 73 23 76 12 76 23 85 17 76 27 79 36Z"/>
    <path fill="#88d171" d="M0 35Q42 28 73 34T128 31V44H0Z"/>
    <path fill="#092e3a" d="M0 34 38 38 48 35 50 16 54 9 58 16 60 35 79 37 108 32 128 34V44H0Z"/>
    <path fill="#efffdb" d="M47 19h3v12l-4 4ZM58 19h3l1 16-4-4Z"/>
    <path fill="#66fff2" d="m54 13 2 5-2 10-2-10Zm-6 19h12v2H48ZM35 29h2v2h-2zm7-5h2v2h-2zm52-3h2v2h-2Z"/>`,
  // An ice comet strikes a lake.
  `<path fill="#a1edff" d="M42 7h1v1h-1zm13 7h2v2h-2zm38 4h2v2h-2zm-59 1h1v1h-1zm36-15h1v1h-1Z"/>
    <path fill="#315897" d="M0 20 19 22 36 14 55 28 84 24 95 19 117 24 128 15V44H0Z"/>
    <path fill="#133751" d="M0 16 26 26 42 20 60 31 90 26 106 20 128 18V44H0Z"/>
    <path fill="#36b9da" d="M0 30h128v14H0Z"/>
    <path fill="#46dfff" d="M56 24Q61 14 112 0H88L65 16 103 0 71 26 60 31Z"/>
    <path fill="#cfffff" d="M57 23 90 3 63 28Z"/>
    <circle cx="61" cy="24" r="5.5" fill="#fffde6"/>
    <path fill="#e4ffff" d="m44 25 12 5-4-9 10 9 12-8-5 8 13-3-10 5H47l6-1Zm8 9h18l-12 2Zm9 4h5l-7 2Z"/>
    <path fill="#174672" d="M0 31 46 34 27 38 52 40 68 44H0Zm128-2L85 33l12 1-28 4 27 1-16 5h48Z"/>
    <path fill="#a1edff" d="M35 36h12v1H35Zm37-1h8v1h-8zM38 15l-5 7 3-7Zm53-5-6 9 4-9Z"/>`,
  // At the night–day boundary the helmet comes off.
  `<path fill="#d9fcff" d="M50 4a7 7 0 1 0 6 11 8 8 0 0 1-6-11ZM36 16h2v2h-2zm5-11h1v1h-1zm17 2h1v1h-1Z"/>
    <circle cx="83" cy="26" r="10" fill="#fff4ba"/>
    <path fill="#365275" d="M0 18 29 27 45 20 62 29 78 32 96 23 106 25 119 16 128 20V44H0Z"/>
    <path fill="#162f48" d="M0 25 38 29 61 38 94 33 128 24V44H0Z"/>
    <path fill="#102137" stroke="#ffdc9a" stroke-width="1" d="M46 44q-2-8 11-13l2-7Q50 13 60 9q10-5 14 5l-1 3 4 3-3 2-1 6-6-1v4l11 7 2 6"/>
    <path fill="#0a172b" d="M56 25Q46 11 60 6q9-4 16 5l-12 5-2 6Z"/>
    <path fill="#95eeea" d="M50 30 69 33 73 30 75 34 69 37 50 34ZM43 35h6l1 7h-7Z"/>
    <path fill="none" stroke="#fff" stroke-linecap="round" stroke-width="1.5" d="M78 22q9-1 13-7t9-3M80 25q8 1 16-5"/>`,
  // A shuttle above the arrival terminal.
  `<circle cx="73" cy="18" r="14" fill="#f6c7ff"/>
    <path fill="#735793" d="M0 23h33V11h6v19h18V18h5v8h19V15h13v9h10V11h12v13h12v20H0Z"/>
    <path fill="#29365c" d="M0 27h31v-6h9v10h7V14l5-4 4 4v19h9v-6h14V10l4-6 4 6v19h4V18h6v11h31v15H0Z"/>
    <path fill="#82eeff" d="M50 16h2v12h-2zm31-5h4v2h-4zm0 4h4v2h-4zm0 4h4v2h-4zm12 2h2v7h-2Z"/>
    <path fill="#ffa072" d="m62 21 4 15 4-15Z"/>
    <path fill="#fff2bb" d="M64 22h4l-2 8Z"/>
    <path fill="#e6efff" d="M58 23v-6l4-5q0-5 4-10 4 5 4 10l4 5v6l-5-3v3h-6v-3Z"/>
    <path fill="#6870ae" d="M66 3q4 4 4 11l4 3v6l-5-3v2h-3Z"/>
    <path fill="#233760" d="M63 9h6v3h-6zm0 12h6v3h-6Z"/>
    <path fill="#111f3c" d="M0 33h39q6-15 17 0h15q12-21 23 0h34v11H0Z"/>
    <path fill="#ffda86" d="M32 35h22v2H32zm42-3h15v2H74zM58 38h13v2H58zm37-3h16v2H95Z"/>`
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
    <svg viewBox="0 0 128 44" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${rehearsals[i]}</svg>
    <i aria-hidden="true">T${id}</i>
    <b>${label}</b><small>${detail}</small></button>`).join('')
  const shots=testShots.map(s=>`<button data-act="test-shot-${s.id}" aria-pressed="${s.id===framing}">${s.label}</button>`).join('')
  const options=testStages.map(s=>`<option value="${s.id}">${s.label}</option>`).join('')+
    '<optgroup label="테라포밍 시연">'+terraStages.map(s=>`<option value="${terraKey(s.id)}">${s.label}</option>`).join('')+'</optgroup>'
  const content=`<div id="testDeck">
    <div class="td-label">기체 선택 <span>1 – 6</span></div>
    <div class="td-fleet" role="group" aria-label="기체">${fleet}</div>
    <div class="td-toggles">${toggle('resources','자원 무제한',resources)}${toggle('film','영상 촬영',film,'<kbd>F8</kbd>')}</div>
    ${film?`<section class="td-camera" aria-label="촬영 장면">
      <div class="td-label">촬영 장면 <span>A / D</span><em>시작 지점 04에서 장면 선택</em></div>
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
