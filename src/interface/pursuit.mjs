import {button,dialog,el} from './ui.mjs'
import {ships} from '../pilot/flight.mjs'
import './pursuit.css'

const pad=(key,title,label=title)=>`<button tabindex="-1" type="button" data-chase="${key}" aria-label="${label}">${title}</button>`
const single=new Set(['challenge','restart','abort'])
const clamp=n=>Math.min(1,Math.max(0,n))
const seconds=n=>Math.max(0,n).toFixed(1)+'초'
const metres=n=>Math.round(n)+' m'

// Ask the pilot to close the gap over roughly two seconds. A speed dead band
// leaves time to release the controls before reversing the throttle. Braking
// is stronger than acceleration, so recommend coasting first.
function chaseHint(ship,t,touch){
  const behind=(t.x-ship.x)*Math.sin(t.bearing)+(ship.z-t.z)*Math.cos(t.bearing)>0
  if(!behind)return touch?'감속하고 목표 뒤로 돌아가세요':'S로 감속하고 목표 뒤로 돌아가세요'
  const correction=t.speed+(t.distance-75)/2-ship.speed
  const boost=t.distance>320&&ship.boost>0
  const control=boost?(touch?'부스트':'Shift 부스트'):
    correction>30?(touch?'가속':'W 가속'):
    correction < -45?(touch?'감속':'S 감속'):
    ship.boosting?(touch?'부스트와 가속 놓기':'Shift와 W 놓기'):
    touch?'가속과 감속 놓기':'W와 S 놓기'
  return (t.distance>500?'이탈 경고! ':'')+(touch?'정렬 유지':'G 유지')+'　·　'+control
}

function pursuitInput(hud){
  const held=new Map(),edges=new Set()
  // Ending a run opens the results before the finger lifts. Suppress the
  // compatibility click over the new buttons, but keep normal menu taps.
  hud.addEventListener('touchstart',e=>{
    if(e.cancelable&&e.target.closest('[data-chase]'))e.preventDefault()
  },{passive:false})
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
    <div class="pu-missions" hidden>
      <button type="button" data-act="kepler-chase"><kbd>J</kbd> 근접 추격</button>
      <button type="button" data-act="kepler-slip"><kbd>K</kbd> 단독 통과</button>
      <button type="button" data-act="academy-classic"><kbd>L</kbd> 선도기</button>
    </div>
    <button type="button" data-act="begin-drill" hidden>60초 실습 시작</button>
   </div>
   <button type="button" data-act="skip-lessons" aria-keyshortcuts="Space" hidden>교습 건너뛰기 <kbd>Space</kbd></button>
   <div class="pu-guide">
     <div data-pu="hint"></div>
     <div class="pu-help"><kbd>W S</kbd> 가감속　<kbd>A D</kbd> 선회　<kbd>↑ ↓</kbd> 고도　<span data-pu="align"><kbd>G</kbd> 정렬　</span><kbd>Shift</kbd> 부스트　<kbd>R</kbd> 재시작　<kbd>C</kbd> 중단</div>
   </div>
   <div class="pu-bank">${pad('align','정렬')}${pad('boost','부스트')}${pad('left','◁','왼쪽 선회')}${pad('right','▷','오른쪽 선회')}</div>
   <div class="pu-thrust">${pad('up','상승')}${pad('down','하강')}${pad('stop','감속')}${pad('go','가속')}</div>
   <div class="pu-commands">${pad('challenge','추격 시작')}${pad('restart','재시작')}${pad('abort','중단')}</div>`
  el('game').insertBefore(hud,el('system'))
  const ui=Object.fromEntries([...hud.querySelectorAll('[data-pu]')].map(node=>[node.dataset.pu,node]))
  const {read,clear}=pursuitInput(hud)
  const skip=hud.querySelector('[data-act=skip-lessons]')
  const missions=hud.querySelector('.pu-missions')
  const challenge=hud.querySelector('[data-chase=challenge]')
  const drill=hud.querySelector('[data-act=begin-drill]')
  const tasks=[
    ['링 두 개 통과','W + G로 파란 링에 정렬하세요','가속과 정렬을 함께 누르세요'],
    ['30 m/s 감속','속도를 낸 뒤 W를 놓고 S로 감속하세요','속도를 낸 뒤 가속을 놓고 감속하세요'],
    ['선회하며 통과','링 통과 직전 A나 D로 기울이세요','링 통과 직전 ◁ 또는 ▷로 기울이세요'],
    ['직선 부스트','수평 비행 중 Shift를 1초 유지하세요','수평 비행 중 부스트를 1초 유지하세요']
  ]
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
    const learning=!!lesson&&!t,phase=lesson?.phase
    const ready=phase==='ready',timed=phase==='practice',free=phase==='free'
    if(drill.hidden===ready)drill.hidden=!ready
    const label=ready||timed||free?'자유비행':'교습 건너뛰기'
    if(skip.firstChild.data!==label+' ')skip.firstChild.data=label+' '
    // After the drill J is available again. Keep ring alignment, but also
    // expose the touch equivalent of J and reserve its row of controls.
    const lockChase=learning&&!free
    hud.classList.toggle('is-learning',lockChase)
    hud.classList.toggle('is-drill',timed||free)
    if(skip.hidden===learning)skip.hidden=!learning
    if(challenge.disabled!==lockChase)challenge.disabled=lockChase
    hud.classList.toggle('is-chasing',!!t||!!p.event)
    const selectMission=!lesson&&!t&&!p.event
    if(missions.hidden===selectMission)missions.hidden=!selectMission
    if(challenge.hidden!==selectMission)challenge.hidden=selectMission
    hud.classList.toggle('is-tracking',!!t?.inRange)
    hud.classList.toggle('is-losing',range>500)
    text('mode',p.event?'KEPLER 71':ready?'교습 완료':timed?'무손상 실습':free?'자유 연습':learning?'조종 교습':t?'추격 훈련':'자유비행')
    text('time',timed?Math.ceil(60-lesson.elapsed)+'초 남음':ready||free?'':seconds(p.elapsed))
    text('speed',String(Math.round(ship.speed)))
    text('alt','고도 '+metres(ship.y))
    ui.boost.style.transform='scaleX('+clamp(ship.boost/100)+')'
    if(!learning&&!p.event)text('score',t?'최고 '+p.score+' PT':'')
    if(p.event){
      const e=p.event,chase=e.event==='pursuit'
      text('score','접촉 '+e.contacts+'회')
      text('range',chase?'근접 추격':'단독 통과')
      text('hold',chase?metres(e.range):metres(Math.max(0,e.exit-e.travel))+' 남음')
      ui.meter.style.transform='scaleX('+clamp(chase?e.tracked/2:e.travel/e.exit)+')'
      text('rule',chase?'포착 '+Math.min(2,Math.floor(e.tracked*10)/10).toFixed(1)+' / 2초 · 12~65 m':
        '중심 편차 '+metres(e.offset)+' · '+(e.entered?'통로 진입':'입구까지 '+metres(Math.max(0,e.entry-e.travel))))
      hud.classList.toggle('is-losing',!!e.impact||chase&&(e.range<12||e.range>65))
      hud.classList.toggle('is-tracking',chase?e.lock&&e.travel>=e.entry:e.entered)
      const drive=touch?'가속 + 정렬':'W + G'
      const message=!e.running?drive+'로 케플러 통로 진입':
        e.impact?'접촉 · 기수를 중앙으로 돌린 뒤 가속하세요':
        !chase?drive+' 유지 · 중앙 통로로 출구까지':
        e.range<12?(touch?'감속':'S 감속')+' · 선두와 간격을 벌리세요':
        e.range>65?drive+'로 간격을 좁히세요':
        e.travel<e.entry?'통로 진입 후 포착 시작 · '+drive+' 유지':
        e.tracked>=2?'포착 완료 · 출구까지 65 m 안에서 추격':
        e.lock?'목표 포착 중 · '+drive+' 유지':drive+'로 목표에 정렬하세요'
      text('hint',message)
      return
    }
    if(!learning&&!t){
      text('range','자유 비행')
      text('hold','임무 선택')
      text('rule','케플러 71 · 근접 추격과 중앙 통로 비행')
      ui.meter.style.transform='scaleX(0)'
      text('hint',touch?'위에서 임무를 선택하세요':'J 근접 추격 · K 단독 통과 · L 선도기 추격')
      return
    }
    if(learning){
      const {target:g,passed,missed,task,elapsed,goals,noticeLeft,completed}=lesson
      const direction=Math.atan2(g.x-ship.x,ship.z-g.z)-ship.bearing
      const turn=Math.atan2(Math.sin(direction),Math.cos(direction))
      const bearing=Math.abs(turn)<.22?'다음 링':turn<0?'↖ 왼쪽':'오른쪽 ↗'
      const distance=metres(Math.hypot(g.x-ship.x,g.y-ship.y,g.z-ship.z))
      text('score',noticeLeft>0?lesson.notice:bearing+' '+distance)
      if(ready||timed||free){
        text('range',ready?'조종 준비 완료':free?'실습 완료':tasks[task][0])
        text('hold',ready?'5 / 5':free?completed+' / 4':(task+1)+' / 4')
        text('rule',ready?'15초씩 네 과제 · 기체 손상 없음':
          '통과 '+passed+'　이탈 '+missed+(timed?'　남은 과제 시간 '+Math.ceil(15*(task+1)-elapsed)+'초':''))
        ui.meter.style.transform='scaleX('+(timed?clamp(lesson.progress):free?completed/tasks.length:1)+')'
        text('hint',ready?(touch?'실습 시작 또는 자유비행 선택':'W 실습 시작 · Enter 항로 목록'):
          free?(touch?'재시작으로 재도전 · 추격 시작':'R 재도전 · J 추격 · M 항로 목록'):
          goals[task]?'과제 완료 · 다음 신호까지 자유롭게 비행하세요':tasks[task][touch?2:1])
        return
      }
      const {title,index,progress}=lesson
      text('range',title)
      text('hold',(index+1)+' / '+touchSteps.length+' 단계')
      text('rule','입력 유지　'+Math.floor(clamp(progress)*100)+'%')
      ui.meter.style.transform='scaleX('+clamp(progress)+')'
      let hint=lesson.hint
      if(touch){
        hint=touchSteps[index]
        if(index===2&&!progress&&ship.speed===0)hint='먼저 가속한 뒤 감속을 누르세요.'
      }
      if(index===4&&!ship.boost)hint=touch?'부스트를 놓고 충전한 뒤 다시 누르세요.':'Shift를 놓고 충전한 뒤 다시 누르세요.'
      text('hint',hint)
      return
    }
    // A ship just outside either limit must not appear to be in range.
    const displayed=t&&range<t.min?Math.floor(range):t&&range>t.max?Math.ceil(range):Math.round(range)
    text('range',t?'거리 '+displayed+' m':'추격 훈련')
    // Floor the displayed timer so 4.95s is never advertised as a win.
    text('hold',t?seconds(Math.floor(t.held*10)/10)+' / '+required+'초':'40 ~ 130 m')
    ui.meter.style.transform='scaleX('+(t?clamp(t.held/required):0)+')'
    text('rule',t?'목표 뒤 '+t.min+'~'+t.max+' m · 700 m 이탈':'목표 뒤에서 '+required+'초간 거리를 유지하세요')
    text('hint',t?chaseHint(ship,t,touch):touch?'추격 시작을 누르세요':'자유롭게 날다가 J로 추격 시작')
  }
  return {show,update,read,clear}
}

export function pursuitDebrief(p){
  const {target:t,ship,result}=p
  const hud=el('pursuitHud')
  const learning=!t&&hud?.classList.contains('is-learning')
  const drill=!t&&hud?.classList.contains('is-drill')
  const success=result?.outcome==='success',aborted=result?.outcome==='abort'
  const event=p.event,slip=event?.event==='slip'
  const title=event?(aborted?'훈련 중단':success?slip?'중앙 통로 통과':'근접 추격 성공':slip?'통로 이탈':'목표 이탈'):success?'추격 성공':aborted||!t?'훈련 중단':'목표 이탈'
  const reason=event&&!aborted?(slip?
    (success?'케플러 71의 입구부터 출구까지 중앙 통로를 통과했습니다.':'입구 밖으로 벗어났습니다. 정렬과 가속을 함께 유지하세요.'):
    (success?'선두를 2초 이상 포착하고 출구까지 추격했습니다.':'통로에서 12~65 m 간격으로 2초 이상 포착한 뒤 출구까지 따라가세요.')):
    success?'목표와 40 ~ 130 m 거리를 '+(t?.required??5)+'초 연속 유지했습니다.':
    aborted||!t?'훈련을 종료했습니다. 같은 기체로 다시 시작할 수 있습니다.':
    '목표와 700 m 넘게 멀어졌습니다. 정렬을 누른 채 화면 안내에 맞춰 가속과 감속을 조절하세요.'
  const stats=[['비행 시간',seconds(p.elapsed)],['점수',Math.round(p.score??0)+' PT']]
  if(event){
    stats.splice(1,1,['통로 접촉',event.contacts+'회'],['비행 거리',metres(Math.max(0,event.travel))])
    if(t)stats.push(['누적 포착',seconds(Math.floor(event.tracked*10)/10)])
  }else if(t)stats.push(['마지막 거리',t.distance.toFixed(1)+' m'],['최장 유지',seconds(Math.floor(p.score/10)/10)])
  const body=`<div class="pu-result"><b>${ships[ship.index].name}　·　${event?slip?'케플러 단독 통과':'케플러 근접 추격':t?'추격 훈련':drill?'60초 실습':learning?'조종 교습':'자유비행'}</b>
    <p>${reason}</p>
    <div>${stats.map(([name,value])=>'<span>'+name+'<strong>'+value+'</strong></span>').join('')}</div>
    <small>훈련 결과는 여정과 탐사 기록에 반영되지 않습니다.</small></div>`
  dialog('FLIGHT SCHOOL',title,body,button('pursuit-retry',event?'임무 재도전':t?'추격 재도전':drill?'실습 재시작':learning?'교습 재시작':'다시 비행','R','primary')+
    (event?button('freeflight','자유비행'):button('practice','훈련 선택'))+button('home','제목 화면'),true)
  const retry=el('sheet').querySelector('[data-act="pursuit-retry"]')
  retry.closest('.dialog').addEventListener('keydown',e=>{
    if(e.code!=='KeyR'||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    e.stopPropagation()
    if(!e.repeat)retry.click()
  })
}
