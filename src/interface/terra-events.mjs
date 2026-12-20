import {button,dialog,el} from './ui.mjs'
import {delta} from '../planet/terrain.mjs'

const field={
  storm:{name:'모래폭풍',duration:26,task:'방풍막으로 축전지 보호',reward:'물 +2',guide:'폭풍이 시작되고 6초가 지나면 축전지 전력이 줄어듭니다.'},
  meteor:{name:'운석우',duration:24,task:'4~18초 사이 운석 요격',reward:'유리 +3',guide:'시작 4초 후부터 충돌 직전까지 요격할 수 있습니다.'},
  supply:{name:'보급품',duration:40,task:'착지 후 2.8 m 안에서 회수',reward:'식량 +3 · 유리 +3 · 목재 +2',guide:'상자가 착지하면 걸어서 2.8 m 안까지 접근하세요.'},
  geyser:{name:'간헐천',duration:32,task:'14 m 도약 · 3 m 안에서 채수',reward:'물 +4',guide:'분출구 1.5 m 안에 들어가면 한 번 솟아오릅니다. 착지 후 3 m 안에서 물을 모으세요.'}
}
const text=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const unit=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0
const remaining=e=>Math.max(0,Math.ceil(e.seconds??(e.duration-e.age)))

// One small landscape per forecast. All four share the same horizon.
const sky={
  storm:`<path fill="#8e4438" d="M0 69Q-5 33 29 42Q44 13 69 34Q97 11 106 42Q132 38 140 69Z"/>
    <path fill="#f0a75c" d="M33 30Q65 11 122 25Q147 43 88 53L74 84H62Q70 66 54 57Q26 56 18 38Q38 51 85 43Q25 49 33 30"/>
    <path fill="none" stroke="#ffe19b" stroke-linecap="round" stroke-width="3" d="M28 34q25 8 78-2M12 52q26 9 80-2M46 65q23 3 45-3M2 23h17m99 27h24M98 59h27"/>
    <path stroke="#f8bd70" stroke-width="2" d="M3 61h25m76 4h39M56 74h23M107 18h31"/>`,
  meteor:`<path fill="#fff2d7" d="M17 33h2v2h-2zM38 20h1v1h-1zM80 9h2v2h-2zM114 56h1v1h-1zM23 60h1v1h-1z"/>
    <path fill="#ed6640" d="M41 45 131 0 95 29 140 7 64 66Z"/>
    <path fill="#ffce83" d="M46 48 114 15 59 57 94 44 52 68Z"/>
    <path fill="#6c3950" stroke="#ffd990" stroke-width="3" d="m39 48 15-6 14 12-4 14-15 6-11-9z"/>
    <path fill="#b95341" d="m40 51 18-4-8 13-8 1z"/>
    <path stroke="#ffcf76" stroke-linecap="round" stroke-width="2" d="M11 42 54 16m47 45 45-28M66 17l18-10"/>
    <circle cx="101" cy="61" r="3" fill="#ffb56c"/>`,
  supply:`<path d="M72 10Q108 10 112 42Q75 35 32 42Q36 10 72 10" fill="#ffe0a7"/>
    <path fill="#f47644" d="M32 42Q36 10 72 10Q50 17 50 40ZM112 42Q108 10 72 10Q94 17 94 40ZM65 39 72 10 79 39Z"/>
    <path d="m33 42 29 25-12-27m61 2L82 67l12-27M72 39v24" stroke="#e7fbff" fill="none"/>
    <ellipse cx="72" cy="87" rx="29" ry="4" fill="none" stroke="#82fff5" stroke-width="2"/>
    <path fill="#ffc06c" stroke="#122c42" stroke-width="2" d="M57 61h30v20H57z"/>
    <path fill="#254e65" d="M60 62h4v18h-4zm20 0h4v18h-4zM70 65h4v4h4v4h-4v4h-4v-4h-4v-4h4z"/>`,
  geyser:`<path fill="#4caebf" d="M20 83q54-20 105 1-49 17-105-1"/>
    <path fill="#80dce9" d="M51 83Q70 33 24 27Q63 18 71 53Q74 17 107 16Q79 33 88 54Q99 33 125 39Q85 49 98 83Z"/>
    <path fill="#e3fff9" d="M61 79Q76 54 51 17Q68 18 74 42Q78 5 96 7Q81 19 79 63L90 52 84 79Z"/>
    <path stroke="#bbffee" stroke-linecap="round" stroke-width="3" d="m41 48 4 7m51-25 5-6M34 18l4 3m78 30 4-3m-15 18 5-3M68 9v4"/>
    <path fill="#285075" d="m19 85 18-13 13 5 12 9zm65 1 22-14 25 13z"/>`
}

function scene(kind){
  return `<svg class="te-scene" aria-hidden="true" viewBox="0 0 144 98">
    <circle cx="108" cy="28" r="15" fill="currentColor" opacity=".25"/>
    <path fill="currentColor" opacity=".28" d="M0 48l19 11 16-6 35 13 30-10 16 6 28-15v51H0z"/>
    <path fill="#172a41" d="M0 62l24 4 26 9 63-10 31-9v42H0z"/>
    <path fill="currentColor" opacity=".36" d="M0 69l35 9 43-5 66 9v16H0z"/>
    <g class="te-motion">${sky[kind]}</g>
    <path fill="#112336" d="m0 75 32 9 66 7 46-13v20H0z"/>
  </svg>`
}

function forecast(kind,locked){
  const {name,duration,task,reward}=field[kind]
  return `<button class="te-choice te-${kind}" data-act="base-event-start-${kind}"${locked?' disabled':''}>
    ${scene(kind)}
    <span><strong>${name}<small>${duration}초</small></strong><span>${task}</span><b>${reward}</b></span>
    <i aria-hidden="true">›</i>
  </button>`
}

function incident(e,action){
  const task=field[e.kind]
  const position=Number.isFinite(e.x)&&Number.isFinite(e.z)?Math.round(e.x)+' E / '+Math.round(e.z)+' S':''
  const hint=e.hint===action?.error||e.hint?.includes(action?.detail)?task.guide:e.hint
  return `<div class="te-live te-${e.kind}">
    ${scene(e.kind)}
    <div>
      <div class="te-state"><strong>${e.countered?'대응 완료':'진행 중'}</strong><span>${position}</span></div>
      <h3>${text(e.title||task.name)}<b>${remaining(e)}초</b></h3>
      <div class="te-clock"><i style="width:${100*(1-unit(e.phase))}%"></i></div>
      <p>${text(e.countered?e.hint:hint||task.guide)}</p>
      <strong>기본 보상　${task.reward}</strong>
    </div>
  </div>`
}

export function eventMenu({event,actions=[],admin,unlimited,reserve,terra}){
  const cooldown=admin?0:Math.ceil(terra?.eventCooldown||0)
  const locked=!admin&&terra?.seeded===false
  const guide=locked?'온실에서 생명 파종기를 먼저 설치하세요.':cooldown>0?'다음 활동까지 '+cooldown+'초 남았습니다. 창을 닫으면 시간이 흐릅니다.':
    '활동을 선택하면 바로 시작합니다. B를 눌러 대응하세요.'
  const summary=`<div class="te-supplies">
    <span>축전지 <b>${Math.floor(unit(reserve)*100)}%</b></span><span>식량 <b>${terra?.food??0}</b></span>
    ${unlimited?'<strong>자원 무제한</strong>':''}
  </div>`
  const active=event&&Object.hasOwn(field,event.kind)
  const body=active?incident(event,actions[0]):`<p>${guide}</p>
    <div class="te-choices">${Object.keys(field).map(k=>forecast(k,locked||cooldown>0)).join('')}</div>`
  const primary=actions.find(a=>!a.disabled)
  const commands=active?actions.map(a=>a.disabled?
    `<button disabled data-act="${text(a.id)}">${text(a.label)}<small>${text(a.error||a.detail)}</small></button>`:
    button(text(a.id),text(a.label),text(a.detail),a===primary?'primary':'')).join(''):''
  dialog('MARS　 /　 FIELD OPS','기상·탐사','<div id="terraEvents">'+summary+body+'</div>',
    commands+button('base','기지로 돌아가기')+button('close','닫기','Esc'),true)
}

const directions=['북','북동','동','남동','남','남서','서','북서']
function route(e,pilot){
  if(![pilot?.x,pilot?.z,e.x,e.z].every(Number.isFinite))return '위치 확인'
  const dx=delta(e.x-pilot.x),dz=delta(e.z-pilot.z)
  const distance=Math.hypot(dx,dz)
  if(distance<.1)return '현장 도착'
  const bearing=(Math.round(Math.atan2(dx,-dz)*4/Math.PI)+8)%8
  const metres=distance<10?Math.ceil(distance*10-1e-8)/10:Math.ceil(distance)
  return directions[bearing]+' '+metres+' m'
}

export function createEventHud(){
  let mission,panel,name,timer,bearing,kind,clock,key
  function reset(){
    mission?.classList.remove('te-active')
    panel?.remove()
    mission=panel=name=timer=bearing=kind=clock=key=null
  }
  function update(event,context={}){
    if(!event||!Object.hasOwn(field,event.kind)){
      if(panel)reset()
      return
    }
    const {pilot,phase,riding,director,firstBreath,shotTime}=context
    const show=phase==='walking'&&!riding&&!director&&!firstBreath&&!shotTime&&!context.busy
    if(!show){
      if(panel&&!panel.hidden){mission.classList.remove('te-active');panel.hidden=true}
      return
    }
    if(!panel){
      if(!globalThis.document?.getElementById||!document.createElement)return
      mission=el('mission')
      if(!mission?.classList)return
      panel=document.createElement('button')
      panel.type='button'
      panel.dataset.act='base'
      panel.setAttribute('aria-keyshortcuts','B')
      panel.innerHTML='<small></small><time></time><b></b><span></span><kbd></kbd>'
      clock=panel.querySelector('small')
      key=panel.querySelector('kbd')
      timer=panel.querySelector('time')
      name=panel.querySelector('b')
      bearing=panel.querySelector('span')
      mission.append(panel)
    }
    if(kind!==event.kind){
      kind=event.kind
      panel.className='te-signal te-'+kind
      name.textContent=field[kind].name
    }
    if(!mission.classList.contains('te-active'))mission.classList.add('te-active')
    if(panel.hidden)panel.hidden=false
    // The meteor remains visible after impact. Show the actual interception window.
    const inbound=kind==='meteor'&&!event.countered&&event.age<18
    const seconds=(inbound?Math.ceil(18-event.age-1e-8):remaining(event))+'초'
    const label=inbound?'충돌까지':'남은 시간'
    const course=event.countered?'대응 완료':route(event,pilot)
    const prompt=event.countered?'B 확인':'B 대응'
    if(clock.textContent!==label)clock.textContent=label
    if(key.textContent!==prompt)key.textContent=prompt
    if(timer.textContent!==seconds)timer.textContent=seconds
    if(bearing.textContent!==course)bearing.textContent=course
  }
  return {reset,update}
}
