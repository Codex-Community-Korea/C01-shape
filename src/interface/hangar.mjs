import {button,dialog,el} from './ui.mjs'
import {prices} from '../race/fleet-account.mjs'
import {ships} from '../pilot/flight.mjs'
import {createRace} from '../race/race.mjs'
import {tracks,createTrack} from '../race/tracks.mjs'
import './hangar.css'

// Small plan views keep the six craft visible without six additional WebGL views.
// Wing outline, livery, trim, engine station and Korean handling note.
const plans=[
  ['M0 15L25 24L33 31V48L0 55Z','#f99032','#faefd8',20,'안정형'],
  ['M0 12L24 37L34 47V58L0 53Z','#ed3748','#fff1d2',21,'균형형'],
  ['M0 11L22 41L29 53V61L0 51Z','#ab65ff','#95f6ff',16,'민첩한 선회'],
  ['M0 19L26 12L35 17V30L0 51Z','#687f99','#ff9527',19,'최고 속도'],
  ['M0 14L23 27L35 35V48L0 53Z','#fff0ca','#db9033',24,'빠른 가속'],
  ['M0 14L20 35L31 45V55L0 52Z','#c4df36','#273c50',17,'긴 드리프트']
]
function profile(i){
  const [wing,paint,trim,station]=plans[i]
  const halves=[-1,1].map(side=>{
    const wide=i===5&&side===1
    const tip=wide?'M0 14L21 21L31 29V55L0 52Z':wing
    const x=station+(wide?4:0)
    return `<g transform="scale(${side} 1)">
      <path d="${tip}" fill="${paint}" stroke="${trim}" stroke-width="1.3"/>
      <path d="M6 23L${x} 43L${x} 52L7 50Z" fill="#061424" opacity=".44"/>
      <g transform="translate(${x} 0) scale(${wide?1.35:1} 1)">
        <path d="M0 ${i===3||i===4?13:21}L5 32V56H-5V32Z" fill="${paint}" stroke="#101e31"/>
        <path d="M-3 34H3M-3 37H3M-3 40H3M-5 49H5" stroke="${trim}" stroke-width="2"/>
        <path d="M-4 57H4" stroke="#92faff" stroke-width="3"/>
      </g>
    </g>`
  }).join('')
  return `<svg aria-hidden="true" viewBox="-38 0 76 65">${halves}
    <g transform="translate(${i===5?-4:0} 0)">
      <path d="M0 2L6 16L11 45L8 59H-8L-11 45L-6 16Z" fill="${paint}" stroke="#11223a"/>
      <path d="M0 6V19M-7 45H7M-7 49H7" stroke="${trim}" stroke-width="2.5"/>
      <path d="M0 17Q7 22 5 36H-5Q-7 22 0 17Z" fill="#132a43" stroke="#92dbec"/>
      <path d="M-8 60H-1M1 60H8" stroke="#92faff" stroke-width="3"/>
    </g></svg>`
}

// The same gate coordinates drive the plan view and the playable course.
function drawRoute(id,distance,startGate){
  const {gates}=createTrack(id,distance)
  const heights=gates.map(g=>g.y)
  const relief=Math.round(Math.max(0,...heights)-Math.min(0,...heights))
  function chart(axis,baseline,color){
    const scale=9/Math.max(1,...gates.map(g=>Math.abs(g[axis])))
    const points=gates.map(g=>[32-170*g.z/distance,baseline-g[axis]*scale])
    const [cx,cy]=points[startGate]
    return `<path d="M32 ${baseline}H202" stroke="#b3daed44" stroke-dasharray="3 4"/>
      <polyline points="32,${baseline} ${points.join(' ')}" fill="none" stroke="${color}" stroke-width="1.8"/>
      <circle cx="${cx}" cy="${cy}" r="3" fill="#fff"/>`
  }
  const svg=`<svg viewBox="0 0 206 52" role="img" aria-label="항로 선회와 고도, 출발 게이트 ${startGate+1}">
    <g font-size="11" fill="currentColor"><text x="0" y="17">선회</text><text x="0" y="43">고도</text></g>
    ${chart('x',13,'#91f6ff')}${chart('y',39,'#ffba72')}
  </svg>`
  return {svg,relief}
}

function trainingRoute(id,distance,startGate){
  const i=Math.max(0,tracks.findIndex(t=>t.id===id))
  const route=tracks[i]
  return `<div class="track-step" role="group" aria-label="훈련 항로">
    <button data-act="track-prev" aria-label="이전 항로" aria-keyshortcuts="ArrowLeft">‹</button>
    <button type="button" class="track-toggle" aria-expanded="false" aria-controls="routeList">
      <span>
        <strong>${route.name}</strong><small>${i+1} / ${tracks.length}</small>
        <em>항로 목록</em>
        <span class="track-detail">${route.detail}</span>
      </span>
      ${drawRoute(route.id,distance,startGate).svg}
    </button>
    <button data-act="track-next" aria-label="다음 항로" aria-keyshortcuts="ArrowRight">›</button>
  </div>
  <div id="routeList" role="group" aria-label="전체 항로" hidden></div>`
}

function bindRoutes(sheet,id,distance,startGate,showList){
  const panel=sheet.querySelector('.dialog')
  const toggle=panel.querySelector('.track-toggle')
  const list=panel.querySelector('#routeList')
  const body=panel.querySelector('.hangar')
  function expand(expanded){
    if(expanded){
      list.innerHTML=tracks.map((route,i)=>{
        const {svg,relief}=drawRoute(route.id,distance,startGate)
        return `<button data-act="track-${route.id}" aria-pressed="${id===route.id}" title="${route.detail}">
          <strong>${route.name}</strong>
          ${svg}
          <small><b>${String(i+1).padStart(2,'0')}</b>고저차 ${relief} m</small>
        </button>`
      }).join('')
    }else list.replaceChildren()
    toggle.setAttribute('aria-expanded',String(expanded))
    toggle.querySelector('em').textContent=expanded?'목록 접기':'항로 목록'
    list.hidden=!expanded
    body.scrollTop=0
  }
  toggle.addEventListener('click',()=>expand(list.hidden))
  if(showList)expand(true)
  panel.addEventListener('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||!['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code))return
    e.preventDefault()
    e.stopPropagation()
    if(e.repeat)return
    body.scrollTop=0
    panel.querySelector(['ArrowLeft','KeyA'].includes(e.code)?'[data-act=track-prev]':'[data-act=track-next]').click()
    sheet.querySelector('[data-act=launch]')?.focus({preventScroll:true})
  })
}

function fleetPanel(fleet,index,track,distance,startGate){
  if(!fleet)return ''
  const owned=fleet.owned.includes(index),selected=fleet.pick===index
  const number=n=>n.toLocaleString('ko-KR')
  const route=tracks.findIndex(t=>t.id===track)
  const best=fleet.best[route+':'+index]
  const label=fleet.status==='corrupt'?'기록 보호 중 · 체험 가능':fleet.status==='memory'?'임시 훈련 계정':'훈련 계정'
  const price=prices[index]
  const action=selected?'기본 기체':owned?'기본 기체로 지정':
    fleet.cash<price?'잔액 부족 · 체험 가능':number(price)+' CR 구매 · 기본 지정'
  const timing=distance===5160&&!startGate&&best?' · 항로 최단 '+best.toFixed(3)+'초':''
  return `<div class="academy-fleet"><span>${label}　<b>${number(fleet.cash)} CR</b>
    <small>보유 ${fleet.owned.length} / 6 · ${owned?'보유 기체':'무료 체험'}${timing}</small></span>
    <button type="button" data-act="${owned?'fleet-default':'fleet-buy'}" ${selected||fleet.status==='corrupt'||!owned&&price>fleet.cash?'disabled':''}>${action}</button></div>`
}

export function hangar(index=0,modules={},practice=false,startGate=0,options={}){
  const {ship:active,gates,limit,distance}=createRace({
    index,modules,practice,escape:!practice,startGate:practice?startGate:0,
    distance:practice&&options.distance===2000?2000:5160
  })
  const cards=ships.map(({name},i)=>
    `<button class="bay" data-act="ship-${i}" aria-keyshortcuts="${i+1}" aria-pressed="${index===i}">
      ${profile(i)}<span><b>${name}</b><small>${plans[i][4]}${i===0?'<em>추천</em>':''}</small></span>
    </button>`).join('')
  const stats=[['최고 속도',Math.round(active.maxSpeed)+' m/s'],['가속',Math.round(active.acceleration)+' m/s²'],
    ['선회',Math.round(active.turn*180/Math.PI)+'°/s'],['방어',active.shield+'회']]
  const info=options.stats
  const log=info?.wins?'완주 '+info.wins+'회 · 최단 '+info.fastest.toFixed(3)+'초 · 최고 '+info.score+'점':
    info?.attempts?'도전 '+info.attempts+'회 · 최다 '+info.furthest+'개 통과':'첫 완주에 도전하세요'
  const route=practice
    ? `통과할 게이트 ${gates.length-startGate}개 · 제한 시간 ${limit}초<span>이번 세션 · ${log}</span>`
    : `${distance.toLocaleString('ko-KR')} m · 표식 ${gates.length}개 · 시간 제한 없음<span>중심 통과 +100 PT</span>`
  const training=practice?`<div class="training">
    ${trainingRoute(options.track,distance,startGate)}
    <div class="gate-step">
      <button data-act="gate-prev" aria-label="이전 게이트">−</button>
      <span aria-live="polite">출발 게이트 <b>${String(startGate+1).padStart(2,'0')}</b> / ${gates.length}</span>
      <button data-act="gate-next" aria-label="다음 게이트">+</button>
    </div>
    <div class="distances" role="group" aria-label="레이스 거리">
      ${[5160,2000].map(m=>`<button data-act="distance-${m}" aria-pressed="${distance===m}">${m.toLocaleString('ko-KR')} m</button>`).join('')}
    </div>
    </div>`:''
  const hints=document.body.classList.contains('touch')
    ? ['<strong>가속 + 정렬</strong>을 계속 누르세요.','◁ ▷ 선회','↶ ↷ 롤','부스트는 짧게',active.ammo&&'미사일 '+active.ammo+'발']
    : ['<strong>W + G 유지</strong> 자동 정렬','A/D 선회','Q/E 롤','Shift 짧게 가속',active.ammo&&'K 미사일 '+active.ammo+'발','C 중단']
  const body=`<div class="hangar">
    <div class="route">${route}</div>
    ${training}
    <div class="bays">${cards}</div>
    ${practice?fleetPanel(options.fleet,index,options.track,distance,startGate):''}
    <div class="specs">${stats.map(([label,value])=>`<span>${label}<b>${value}</b></span>`).join('')}</div>
    <div class="flight-keys">${hints.filter(Boolean).map(t=>'<span>'+t+'</span>').join('')}</div>
  </div>`
  const sheet=el('sheet'), previous=sheet.querySelector('.hangar')
  const scroll=previous?.scrollTop??0, focus=previous?.dataset.refocus
  // Collapsing the list on a gate or distance change moves a ship under the user's finger.
  const openRoutes=practice&&options.showRoutes
  const showList=openRoutes||(focus!=='.track-toggle'&&previous?.querySelector('#routeList:not([hidden])'))
  dialog(practice?'SIMULATOR　 /　 TRAINING':'MARS　 →　 EARTH',practice?'비행 연습':'귀환 준비',body,
    button('launch',practice?'레이스 시작':'출격',ships[index].name,'primary')+
    (practice?button('lessons','조종 교습','60초 실습')+button('freeflight','자유비행'):'')+
    button('sortie','화성 돌파전')+button('close','취소','Esc'),true)
  if(practice)bindRoutes(sheet,options.track??tracks[0].id,distance,startGate,showList)
  const panel=sheet.querySelector('.hangar')
  if(practice){
    // Compact layouts hide the craft name in the fixed Launch action. Keep
    // the current choice visible and reachable past the long route list.
    const title=sheet.querySelector('#modalTitle')
    const header=document.createElement('div')
    header.className='bay-heading'
    const jump=document.createElement('button')
    jump.className='bay-choice'
    jump.type='button'
    jump.textContent='기체 '+(index+1)+'/'+ships.length+' · '+ships[index].name
    jump.setAttribute('aria-label','선택 기체 '+ships[index].name+' · 기체 목록과 훈련 계정 보기')
    jump.addEventListener('click',()=>{
      const choice=panel.querySelector('.bay[aria-pressed=true]')
      choice.focus({preventScroll:true})
      panel.querySelector('.bays').scrollIntoView({block:'start'})
      choice.scrollIntoView({block:'nearest'})
    })
    title.before(header)
    header.append(title,jump)
  }
  // The host rebuilds the dialog on every adjustment. Remember the control
  // before the click bubbles up so a second Enter does not accidentally launch.
  panel.addEventListener('click',e=>{
    const control=e.target.closest('button[data-act]')
    if(!control||(control.matches('.bay')&&e.detail))return
    if(control.dataset.act.startsWith('fleet-')){
      // The purchase button becomes disabled. Keep repeated Enter off Launch.
      panel.dataset.refocus='.bay[aria-pressed=true]'
      return
    }
    if(control.closest('#routeList')){
      panel.dataset.refocus='.track-toggle'
      panel.scrollTop=0
    }else panel.dataset.refocus='[data-act="'+control.dataset.act+'"]'
  })
  panel.scrollTop=scroll
  const target=(openRoutes&&panel.querySelector('#routeList [aria-pressed=true]'))||
    (focus&&panel.querySelector(focus))||sheet.querySelector('[data-act="launch"]')
  target.focus({preventScroll:true})
  if(focus||openRoutes)target.scrollIntoView({block:'nearest',inline:'nearest'})
}
