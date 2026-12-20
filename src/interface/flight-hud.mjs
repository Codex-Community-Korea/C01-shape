import {lockTarget} from '../race/race.mjs'
import './flight.css'

const pad=n=>String(n).padStart(2,'0')
const failure={timeout:'제한 시간 초과',missed:'게이트 이탈'}
const key=(name,label,title=label)=>'<button type="button" tabindex="-1" data-thrust="'+name+'" aria-label="'+title+'">'+label+'</button>'

export function createFlightHud(){
  const hud=document.createElement('section')
  hud.id='flightHud'
  hud.hidden=true
  hud.setAttribute('aria-label','비행 계기판')
  hud.innerHTML=`
    <div class="fh-route">
      <div class="fh-label"><i></i><span data-f="mode"></span></div>
      <div class="fh-gates"><strong data-f="passed"></strong> / 20 <span data-f="zone"></span></div>
      <div class="fh-rail" aria-hidden="true">${'<i></i>'.repeat(20)}</div>
    </div>
    <div class="fh-time"><span data-f="clock"></span><b data-f="seconds"></b> s</div>
    <div class="fh-score"><span data-f="score"></span> PT <b data-f="points"></b></div>
    <div class="fh-drive">
      <div><strong data-f="speed"></strong> m/s</div>
      <div class="fh-energy"><span>BOOST</span><i><b data-f="fuel"></b></i></div>
    </div>
    <div class="fh-defense">
      <span>보호막 <b data-f="shield"></b></span>
      <span data-f="weapon">미사일 <b data-f="ammo"></b></span>
    </div>
    <div class="fh-guide">
      <strong data-f="hint"></strong>
      <div class="fh-keys"><kbd>A D</kbd> 선회　<kbd>Q E</kbd> 롤　<kbd>Shift</kbd> 부스트　<kbd>C</kbd> 중단</div>
    </div>
    <div class="fh-pad fh-port">${key('rollL','↶','왼쪽 롤')}${key('rollR','↷','오른쪽 롤')}${key('left','◁','왼쪽 선회')}${key('right','▷','오른쪽 선회')}</div>
    <div class="fh-pad fh-star">${key('brake','감속')}${key('boost','부스트')}${key('fire','발사','미사일 발사')}${key('go','가속 + 정렬')}</div>`
  // The system tray and pause sheet stay above both the canvas and the instruments.
  document.body.insertBefore(hud,document.getElementById('game'))
  const ui=Object.fromEntries(Array.from(hud.querySelectorAll('[data-f]'),el=>[el.dataset.f,el]))
  const marks=Array.from(hud.querySelectorAll('.fh-rail i'))
  const fire=hud.querySelector('[data-thrust=fire]')
  const pointers=new Map(), taps=new Set()
  function text(id,value){
    if(ui[id].textContent!==String(value))ui[id].textContent=value
  }
  function release(e){
    const press=pointers.get(e.pointerId)
    if(!press)return
    if(e.type!=='pointerup')taps.delete(press)
    pointers.delete(e.pointerId)
    if(!Array.from(pointers.values()).some(p=>p.button===press.button))press.button.classList.remove('down')
  }
  hud.addEventListener('pointerdown',e=>{
    const button=e.target.closest('button[data-thrust]')
    if(!button||button.disabled||e.button!==0||hud.hidden)return
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    const press={button,name:button.dataset.thrust}
    pointers.set(e.pointerId,press)
    taps.add(press)
    button.classList.add('down')
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])hud.addEventListener(type,release)
  function clear(){
    for(const [id,{button}] of pointers){
      if(button.hasPointerCapture(id))button.releasePointerCapture(id)
      button.classList.remove('down')
    }
    pointers.clear()
    taps.clear()
  }
  window.addEventListener('blur',clear)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
  function read(){
    const keys=new Set()
    for(const {name} of pointers.values())keys.add(name)
    for(const {name} of taps)keys.add(name)
    taps.clear()
    const go=keys.has('go'),brake=keys.has('brake')
    return {x:Number(keys.has('right'))-Number(keys.has('left')),z:brake?-1:Number(go),
      roll:Number(keys.has('rollR'))-Number(keys.has('rollL')),align:go,boost:!brake&&keys.has('boost'),fire:keys.has('fire')}
  }

  let previous,passed,score,hits,penalty,hitStatus,badgeUntil,hitUntil,boost
  function show(visible){
    hud.hidden=!visible
    if(!visible){clear();previous=null}
  }
  function update(flight,practice=false,landing){
    const {race}=flight
    const {ship,result}=race
    const touch=document.body.classList.contains('touch')
    if(previous!==race){
      previous=race
      passed=boost=-1
      score=race.score
      hits=race.hits
      penalty=race.penalty
      badgeUntil=hitUntil=0
      text('points','')
      text('mode',(practice||race.practice?'비행 연습':'지구 귀환')+'　/　'+(race.distance/1000).toFixed(2)+' km')
    }
    if(race.next!==passed){
      passed=race.next
      for(const [i,mark] of marks.entries())mark.className=i<race.startGate?'skip':i<passed?'lit':i===passed?'next':''
      text('passed',pad(passed))
      text('zone',passed===race.gates.length?'착수':'게이트')
    }
    if(race.score>score){
      const delta=race.score-score
      text('points',(delta===125?'PERFECT ':'')+'+'+delta)
      badgeUntil=race.elapsed+.55
      score=race.score
    }
    text('score',String(score).padStart(4,'0'))
    if(race.elapsed>=badgeUntil||result)text('points','')
    if(race.hits>hits){
      hitStatus=penalty<race.penalty?'충돌　−2초':'보호막으로 충돌 흡수'
      hits=race.hits
      penalty=race.penalty
      hitUntil=race.elapsed+.8
    }
    const left=race.limit-race.elapsed-race.penalty
    const descent=result?.outcome==='success'&&Number.isFinite(landing)
    text('clock',descent?'착수까지':'남은 시간')
    text('seconds',Math.max(0,descent?3-landing:left).toFixed(1))
    text('speed',Math.round(descent?ship.speed*Math.max(0,1-landing/3):ship.speed))
    text('shield',ship.shield)
    text('ammo',ship.ammo)
    const fuel=Math.round(ship.boost)
    if(boost!==fuel){
      boost=fuel
      ui.fuel.style.transform='scaleX('+fuel/100+')'
    }
    if(fire.hidden!==!ship.ammo)fire.hidden=!ship.ammo
    const locked=ship.ammo>0&&!result&&!!lockTarget(race)
    ui.weapon.classList.toggle('locked',locked)
    fire.classList.toggle('locked',locked)
    let hint=touch?'가속 + 정렬을 길게 누르세요':'W + G를 길게 눌러 가속 · 정렬'
    let warning=false
    if(result){
      if(pointers.size||taps.size)clear()
      hint=result.outcome==='success'?'게이트 통과 완료　·　자동 착수 중':
        result.outcome==='abort'?'비행 중단':failure[result.reason]||'귀환 실패'
      warning=result.outcome==='failure'
    }else{
      const gate=race.gates[passed]
      const dx=gate.x-ship.x, dz=ship.z-gate.z
      if(dz<0){hint='게이트 이탈';warning=true}
      else if(race.elapsed<hitUntil){hint=hitStatus;warning=true}
      else if(Math.abs(dx)>race.radius&&dz<80&&dx*Math.sin(ship.course)<=0){
        hint=(dx>0?'오른쪽 ▷':'◁ 왼쪽')+(touch?'　정렬 유지':'　G 정렬')
        warning=true
      }else if(left<5)hint=touch?'가속 + 정렬 유지':'W + G 유지　·　Shift 부스트'
      else if(locked&&passed>race.startGate&&ship.speed>50)hint=touch?'정렬 유지　·　발사 가능':'W + G 유지　·　K 발사 가능'
      else if(passed>race.startGate&&ship.speed>50)hint=touch?'가속 + 정렬 유지':'W + G 유지　·　자동 정렬'
    }
    text('hint',hint)
    hud.classList.toggle('fh-alert',warning)
    hud.classList.toggle('fh-urgent',!result&&left<5)
    hud.classList.toggle('fh-arrival',!!result)
    hud.classList.toggle('fh-boost',ship.boosting)
  }
  return {show,update,read,clear}
}
