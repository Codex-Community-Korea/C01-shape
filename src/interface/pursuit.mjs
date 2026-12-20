import {button,dialog,el} from './ui.mjs'
import {ships} from '../pilot/flight.mjs'
import './pursuit.css'

const pad=(key,title,label=title)=>`<button tabindex="-1" type="button" data-chase="${key}" aria-label="${label}">${title}</button>`
const single=new Set(['challenge','restart','abort'])
const clamp=n=>Math.min(1,Math.max(0,n))
const seconds=n=>Math.max(0,n).toFixed(1)+'초'
const metres=n=>Math.round(n)+' m'

function pursuitInput(hud){
  const held=new Map(),edges=new Set()
  hud.addEventListener('pointerdown',e=>{
    const node=e.target.closest('button[data-chase]')
    if(!node||node.disabled||hud.hidden||e.button!==0)return
    e.preventDefault()
    node.setPointerCapture(e.pointerId)
    const press={node,key:node.dataset.chase}
    held.set(e.pointerId,press)
    edges.add(press)
    node.classList.add('down')
  })
  function release(e){
    const press=held.get(e.pointerId)
    if(!press)return
    if(e.type!=='pointerup')edges.delete(press)
    held.delete(e.pointerId)
    if(![...held.values()].some(v=>v.node===press.node))press.node.classList.remove('down')
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])hud.addEventListener(type,release)
  function clear(){
    for(const [id,{node}] of held){
      if(node.hasPointerCapture(id))node.releasePointerCapture(id)
      node.classList.remove('down')
    }
    held.clear()
    edges.clear()
  }
  window.addEventListener('blur',clear)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
  function read(){
    const keys=new Set()
    for(const {key} of edges)keys.add(key)
    for(const {key} of held.values())if(!single.has(key))keys.add(key)
    edges.clear()
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
    return {x:axis('right','left'),z:axis('go','stop'),rise:axis('up','down'),
      align:keys.has('align'),boost:keys.has('boost')&&!keys.has('stop'),
      challenge:keys.has('challenge')&&!hud.classList.contains('is-learning'),restart:keys.has('restart'),abort:keys.has('abort')}
  }
  return {read,clear}
}

export function createPursuitHud(){
  const hud=document.createElement('div')
  hud.id='pursuitHud'
  hud.hidden=true
  hud.setAttribute('aria-label','자유비행 및 추격 훈련')
  hud.innerHTML=`
   <div class="pu-flight">
    <div><span data-pu="mode"></span>　<span data-pu="time"></span></div>
    <b data-pu="speed"></b> m/s　<span data-pu="alt"></span>
    <div class="pu-boost">BOOST<i><s data-pu="boost"></s></i></div>
    <span data-pu="score"></span>
   </div>
   <div class="pu-objective">
    <div class="pu-course"><span data-pu="range"></span><span data-pu="hold"></span></div>
    <div class="pu-meter"><i data-pu="meter"></i></div>
    <div class="pu-rule" data-pu="rule"></div>
   </div>
   <button type="button" data-act="skip-lessons" hidden>교습 건너뛰기</button>
   <div class="pu-guide">
     <div data-pu="hint"></div>
     <div class="pu-help"><kbd>W S</kbd> 가감속　<kbd>A D</kbd> 선회　<kbd>↑ ↓</kbd> 고도　<kbd>G</kbd> 정렬　<kbd>Shift</kbd> 부스트　<kbd>R</kbd> 재시작　<kbd>C</kbd> 중단</div>
   </div>
   <div class="pu-bank">${pad('align','정렬')}${pad('boost','부스트')}${pad('left','◁','왼쪽 선회')}${pad('right','▷','오른쪽 선회')}</div>
   <div class="pu-thrust">${pad('up','상승')}${pad('down','하강')}${pad('stop','감속')}${pad('go','가속')}</div>
   <div class="pu-commands">${pad('challenge','추격 시작')}${pad('restart','재시작')}${pad('abort','중단')}</div>`
  el('game').insertBefore(hud,el('system'))
  const ui=Object.fromEntries([...hud.querySelectorAll('[data-pu]')].map(node=>[node.dataset.pu,node]))
  const {read,clear}=pursuitInput(hud)
  const skip=hud.querySelector('[data-act=skip-lessons]')
  const challenge=hud.querySelector('[data-chase=challenge]')
  const touchSteps=[
    '가속을 길게 누르세요.',
    '◁ 또는 ▷를 길게 누르세요.',
    '가속을 놓고 감속을 길게 누르세요.',
    '선회를 멈추고 정렬을 길게 누르세요.',
    '감속을 놓고 부스트를 길게 누르세요.'
  ]
  function text(key,value){if(ui[key].textContent!==value)ui[key].textContent=value}
  function show(visible){
    hud.hidden=!visible
    if(!visible)clear()
  }
  function update(p,lesson){
    const {ship,target:t}=p
    const touch=document.body.classList.contains('touch')
    const required=t?.required??5
    const range=t?.distance??0
    const learning=!!lesson&&!lesson.done&&!t
    hud.classList.toggle('is-learning',learning)
    if(skip.hidden===learning)skip.hidden=!learning
    if(challenge.disabled!==learning)challenge.disabled=learning
    hud.classList.toggle('is-chasing',!!t)
    hud.classList.toggle('is-tracking',!!t?.inRange)
    hud.classList.toggle('is-losing',range>500)
    text('mode',learning?'조종 교습':t?'추격 훈련':'자유비행')
    text('time',seconds(p.elapsed))
    text('speed',String(Math.round(ship.speed)))
    text('alt','고도 '+metres(ship.y))
    ui.boost.style.transform='scaleX('+clamp(ship.boost/100)+')'
    text('score',t?'최고 '+p.score+' PT':'')
    if(learning){
      const {title,index,progress}=lesson
      text('range',title)
      text('hold',(index+1)+' / '+touchSteps.length+' 단계')
      text('rule','입력 유지　'+Math.floor(clamp(progress)*100)+'%')
      ui.meter.style.transform='scaleX('+clamp(progress)+')'
      let hint=lesson.hint
      if(touch){
        hint=touchSteps[index]
        if(index===2&&!progress&&ship.speed===0)hint='먼저 가속한 뒤 감속을 누르세요.'
        if(index===4&&!ship.boost)hint='부스트 소진　·　재시작 또는 교습 건너뛰기'
      }
      text('hint',hint)
      return
    }
    text('range',t?'거리 '+metres(range):'추격 훈련')
    // Floor the displayed timer so 4.95s is never advertised as a win.
    text('hold',t?seconds(Math.floor(t.held*10)/10)+' / '+required+'초':'40 ~ 130 m')
    ui.meter.style.transform='scaleX('+(t?clamp(t.held/required):0)+')'
    text('rule',t?t.min+'~'+t.max+' m 유지 · 700 m 이탈':'목표 뒤에서 '+required+'초간 거리를 유지하세요')
    const behind=t&&(t.x-ship.x)*Math.sin(t.bearing)+(ship.z-t.z)*Math.cos(t.bearing)>0
    let hint
    if(!t)hint=touch?'자유롭게 날다가 추격 시작을 누르세요':'자유롭게 날다가 J로 추격 시작'
    else if(!behind)hint=touch?'감속하고 목표 뒤로 돌아가세요':'S로 감속하고 목표 뒤로 돌아가세요'
    else if(range>500)hint=touch?'이탈 경고! 정렬 + 가속':'이탈 경고! G + Shift로 추격'
    else {
      const control=range>90?(touch?'가속':'W 가속'):range<70?(touch?'감속':'S 감속'):(touch?'가속과 감속 놓기':'W와 S 놓기')
      hint=(touch?'정렬 유지':'G 유지')+'　·　'+control
    }
    text('hint',hint)
  }
  return {show,update,read,clear}
}

export function pursuitDebrief(p){
  const {target:t,ship,result}=p
  const success=result?.outcome==='success',aborted=result?.outcome==='abort'
  const title=success?'추격 성공':aborted||!t?'훈련 중단':'목표 이탈'
  const reason=success?'목표와 40 ~ 130 m 거리를 '+(t?.required??5)+'초 연속 유지했습니다.':
    aborted||!t?'훈련을 종료했습니다. 같은 기체로 다시 시작할 수 있습니다.':
    '목표가 700 m 밖으로 벗어났습니다. 정렬을 유지하며 90 m 밖에서는 가속하고 70 m 안에서는 감속하세요.'
  const stats=[['비행 시간',seconds(p.elapsed)],['점수',Math.round(p.score??0)+' PT']]
  if(t)stats.push(['마지막 거리',t.distance.toFixed(1)+' m'],['최장 유지',seconds(Math.floor(p.score/10)/10)])
  const body=`<div class="pu-result"><b>${ships[ship.index].name}　·　${t?'추격 훈련':'자유비행'}</b>
    <p>${reason}</p>
    <div>${stats.map(([name,value])=>'<span>'+name+'<strong>'+value+'</strong></span>').join('')}</div>
    <small>훈련 결과는 여정과 탐사 기록에 반영되지 않습니다.</small></div>`
  dialog('FLIGHT SCHOOL',title,body,button('pursuit-retry',t?'추격 재도전':'다시 비행','R','primary')+
    button('practice','훈련 선택')+button('home','제목 화면'),true)
  const retry=el('sheet').querySelector('[data-act="pursuit-retry"]')
  retry.closest('.dialog').addEventListener('keydown',e=>{
    if(e.code!=='KeyR'||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    e.stopPropagation()
    if(!e.repeat)retry.click()
  })
}
