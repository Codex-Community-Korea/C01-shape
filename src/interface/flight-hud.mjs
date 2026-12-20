import {lockTarget} from '../race/intercept.mjs'
import {flightTick} from '../pilot/flight.mjs'
import './flight.css'

const pad=n=>String(n).padStart(2,'0')
const failure={timeout:'제한 시간 초과',missed:'게이트 이탈'}
const sectors=['협곡','얼음 구름','폐위성','대형 잔해']
const metres=new Intl.NumberFormat('ko-KR')
const key=(name,label,title=label)=>'<button type="button" tabindex="-1" data-thrust="'+name+'" aria-label="'+title+'">'+label+'</button>'

// The alert time is closest approach at current relative velocity. For a
// lateral dodge with steering assist, compare the projected rock to the
// guided path at that depth, rather than to the ship before a bend.
function dodge(race,{rock,seconds}){
  const i=race.gates.findIndex(g=>g.z<=rock.z)
  const a=race.gates[i-1]||{x:0,z:0},b=race.gates[i]
  const x=b?a.x+(b.x-a.x)*(rock.z-a.z)/(b.z-a.z):race.ship.x
  return rock.x+(rock.vx||0)*seconds<x?1:-1
}

export function createFlightHud(){
  const hud=document.createElement('section')
  hud.id='flightHud'
  hud.hidden=true
  hud.setAttribute('aria-label','비행 계기판')
  hud.innerHTML=`
    <div class="fh-route">
      <div class="fh-label"><i></i><span data-f="mode"></span></div>
      <div class="fh-gates"><strong data-f="passed"></strong> / <span data-f="total"></span> <span data-f="zone"></span></div>
      <div class="fh-rail" aria-hidden="true">${'<i></i>'.repeat(20)}</div>
    </div>
    <div class="fh-time"><span data-f="clock"></span><b data-f="seconds"></b> <em data-f="unit"></em></div>
    <div class="fh-score"><span data-f="score"></span> PT <b data-f="points"></b></div>
    <div class="fh-drive">
      <div><strong data-f="speed"></strong> m/s</div>
      <div class="fh-energy"><span>BOOST</span><i><b data-f="fuel"></b></i></div>
    </div>
    <div class="fh-defense">
      <div class="fh-lock" data-f="lock"></div>
      <span>보호막 <b data-f="shield"></b></span>
      <span data-f="weapon">미사일 <b data-f="ammo"></b></span>
    </div>
    <div class="fh-guide">
      <div class="fh-threat" data-f="alert"></div>
      <strong data-f="hint"></strong>
      <div class="fh-keys"><kbd>A D</kbd> 선회　<kbd>Q E</kbd> 롤　<kbd>Shift</kbd> 부스트　<kbd>C</kbd> 중단</div>
    </div>
    <div class="fh-pad fh-port">${key('rollL','↶','왼쪽 롤')}${key('rollR','↷','오른쪽 롤')}${key('left','◁','왼쪽 선회')}${key('right','▷','오른쪽 선회')}</div>
    <div class="fh-pad fh-star">${key('brake','감속')}${key('boost','부스트')}${key('fire','발사','미사일 발사')}${key('go','가속 + 정렬')}</div>`
  // The system tray and pause sheet stay above both the canvas and the instruments.
  document.body.insertBefore(hud,document.getElementById('game'))
  const ui=Object.fromEntries(Array.from(hud.querySelectorAll('[data-f]'),el=>[el.dataset.f,el]))
  const marks=Array.from(hud.querySelectorAll('.fh-rail i'))
  const throttle=hud.querySelector('[data-thrust=go]')
  const brake=hud.querySelector('[data-thrust=brake]')
  const booster=hud.querySelector('[data-thrust=boost]')
  const fire=hud.querySelector('[data-thrust=fire]')
  const port=hud.querySelector('[data-thrust=left]')
  const starboard=hud.querySelector('[data-thrust=right]')
  const pointers=new Map(), taps=new Set()
  function text(id,value){
    if(ui[id].textContent!==String(value))ui[id].textContent=value
  }
  function control(button,available,label,description){
    // Keep pointer capture through a temporary brake or empty boost tank.
    // Otherwise a button disabled under a finger can miss its release.
    const disabled=!available&&!button.classList.contains('down')
    if(button.disabled!==disabled)button.disabled=disabled
    button.classList.toggle('unavailable',!available)
    if(button.textContent!==label)button.textContent=label
    if(button.getAttribute('aria-label')!==description)button.setAttribute('aria-label',description)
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
  function update(flight,practice=false,landing,rehearsing=false){
    const {race}=flight
    const {ship,result}=race
    const escape=race.escape===true
    const returning=escape&&race.offCourse&&!result
    const touch=document.body.classList.contains('touch')
    if(previous!==race){
      previous=race
      passed=boost=-1
      score=race.score
      hits=race.hits
      penalty=race.penalty
      badgeUntil=hitUntil=0
      text('points','')
      hud.classList.toggle('fh-escape',escape)
      const training=practice||race.practice
      const excluded=training&&rehearsing&&!escape
      hud.classList.toggle('fh-rehearsing',excluded)
      if(!escape)text('mode',(excluded?'기록 제외':training?'비행 연습':'지구 귀환')+'　/　'+(race.distance/1000).toFixed(2)+' km')
    }
    if(escape)text('mode','화성 탈출　/　'+(race.sectorLabel||sectors[race.sector]))
    if(race.next!==passed){
      passed=race.next
      for(const [i,mark] of marks.entries())mark.className=i<race.startGate?'skip':i<passed?'lit':i===passed?'next':''
      // A late practice start skips earlier gates. Only count gates flown in this run.
      const start=race.startGate??0
      text('passed',pad(passed-start))
      text('total',race.gates.length-start)
      ui.zone.classList.toggle('upcoming',start>0&&passed<race.gates.length)
      text('zone',escape?'중심 '+race.centered+'회':passed===race.gates.length?'착수':
        start?(passed+1)+'번 게이트':'게이트')
      if(escape&&race.lastGate&&!race.lastGate.centered){
        text('points','중심 밖 +0')
        badgeUntil=race.elapsed+.65
      }
    }
    if(race.score>score){
      const delta=race.score-score
      text('points',(delta===125?'PERFECT ':escape&&delta===100?'중심 ':'')+'+'+delta)
      badgeUntil=race.elapsed+.55
      score=race.score
    }
    text('score',String(score).padStart(4,'0'))
    if(race.hits>hits){
      const delay=Math.round((race.penalty-penalty)*10)/10
      hitStatus=delay>0?(escape?'충돌 감속 · 기록 +'+delay+'초':'충돌　−'+delay+'초'):'보호막으로 충돌 흡수'
      hits=race.hits
      penalty=race.penalty
      hitUntil=race.elapsed+.8
    }
    const left=escape?Infinity:race.limit-race.elapsed-race.penalty
    const descent=result?.outcome==='success'&&Number.isFinite(landing)
    const distance=escape&&!descent
    text('clock',descent?'착수까지':distance?'남은 거리':'남은 시간')
    text('unit',distance?'m':'s')
    text('seconds',distance?metres.format(Math.max(0,Math.ceil(race.distance+ship.z))):
      Math.max(0,descent?3-landing:left).toFixed(1))
    text('speed',Math.round(descent?ship.speed*Math.max(0,1-landing/3):ship.speed))
    text('shield',ship.shield)
    text('ammo',ship.ammo)
    const fuel=ship.boost>0?Math.max(1,Math.round(ship.boost)):0
    if(boost!==fuel){
      boost=fuel
      ui.fuel.style.transform='scaleX('+fuel/100+')'
    }
    // Keep the launcher's footprint after the last shot. A second tap should
    // never trigger the adjacent boost just because the magazine ran out.
    const armed=ship.modules?.missile>0||ship.ammo>0
    if(fire.hidden===armed)fire.hidden=!armed
    const threat=race.threat
    const target=ship.ammo>0&&!result?lockTarget(race):null
    const reloading=ship.cooldown>flightTick+1e-9
    const locked=!!target&&!reloading
    const canIntercept=locked&&(!threat||target===threat.rock)
    const braking=touch&&brake.classList.contains('down')
    if(touch&&!result){
      control(throttle,true,braking?'정렬':'가속 + 정렬',braking?'감속 중 정렬 유지':'가속 + 정렬 길게 누르기')
      const blocked=ship.kiteFrame&&(
        ship.boostLock?'버튼을 놓아 충전':ship.boostCooldown>0?'냉각 중':
        ship.damage?.engine>=.75?'엔진 손상':ship.repair?'수리 중':
        ship.overheat?'과열':ship.flip?'회전 중':'')
      const reason=blocked||(braking?'감속 중':!fuel?(ship.kiteFrame?'놓아서 충전':'정밀 통과로 충전'):'')
      control(booster,!reason,'부스트',reason?'부스트 사용 불가 · '+reason:'부스트')
      const arm=ship.kiteFrame?'무기':'미사일'
      control(fire,ship.ammo>0,!ship.ammo?'소진':reloading?'장전 중':'발사',
        !ship.ammo?arm+' 소진':locked?arm+' 발사':
          (reloading?'재장전 중':'표적 탐색 중')+' · 길게 누르면 잠금 후 '+arm+' 발사')
    }
    const airborne=race.missiles.length>0
    const claimed=threat&&race.missiles.some(m=>m.target===threat.rock)
    const impact=race.lastImpact&&race.elapsed-race.lastImpact.at<.65
    const hit=race.elapsed<hitUntil
    const side=returning?Math.sign(race.routeX-ship.x):threat&&!claimed?dodge(race,threat):0
    port.classList.toggle('advised',side<0)
    starboard.classList.toggle('advised',side>0)
    ui.weapon.classList.toggle('locked',locked)
    fire.classList.toggle('locked',canIntercept)
    const lock=canIntercept?(touch?'표적 잠금 · 발사':'표적 잠금 · K'):''
    text('lock',result?'':airborne?'요격 중'+(lock?'　'+lock:''):impact?'요격 성공 +50':
      lock||(!ship.ammo?'':reloading?'재장전 중':'표적 탐색'))
    if(race.elapsed>=badgeUntil||result||returning||threat||hit||airborne||impact)text('points','')
    let alert=''
    let hint=touch?'가속 + 정렬을 길게 누르세요':'W + G를 길게 눌러 가속 · 정렬'
    let warning=false
    if(result){
      if(pointers.size||taps.size)clear()
      hint=result.outcome==='success'?(escape?'화성 탈출 성공':'게이트 통과 완료')+'　·　자동 착수 중':
        result.outcome==='abort'?'비행 중단':failure[result.reason]||'귀환 실패'
      warning=result.outcome==='failure'
    }else if(returning){
      alert='항로 이탈　·　편차 '+Math.ceil(race.deviation)+' m'
      const direction=side>0?'오른쪽 ▷':side<0?'◁ 왼쪽':'중심'
      hint=(braking?'감속 해제':touch?'가속 + 정렬 유지':'W + G 유지')+'　·　'+direction+' 복귀'
      warning=true
    }else{
      const gate=race.gates[passed]
      const dx=gate.x-ship.x, dz=ship.z-gate.z
      if(threat){
        const eta=threat.seconds<.1?'<0.1':threat.seconds.toFixed(1)
        alert='위험 접근 '+eta+'초'+(hit?'　·　'+hitStatus:'')
        const direction=touch?(side<0?'◁':'▷'):(side<0?'A':'D')
        const fireHint=canIntercept?(touch?'　·　발사':'　·　K 발사'):''
        hint=(touch?'정렬 유지':'W + G')+'　·　'+(claimed?'요격 중':direction+' 회피'+fireHint)
        warning=true
      }else if(hit){hint=hitStatus;warning=true}
      else if(braking)hint='감속 중　·　놓으면 가속 가능'
      else if(escape){
        if(ship.speed>50)hint=(touch?'가속 + 정렬 유지':'W + G 유지')+'　·　중심 통과 +'+(race.beacons?125:100)
      }else if(dz<0){hint='게이트 이탈';warning=true}
      else if(Math.abs(dx)>race.radius&&dz<80&&dx*Math.sin(ship.course)<=0){
        hint=(dx>0?'오른쪽 ▷':'◁ 왼쪽')+(touch?'　정렬 유지':'　G 정렬')
        warning=true
      }else if(left<5)hint=touch?'가속 + 정렬 유지':fuel?'W + G 유지　·　Shift 부스트':'W + G 유지'
      else if(passed>race.startGate&&ship.speed>50)hint=touch?'가속 + 정렬 유지':'W + G 유지　·　자동 정렬'
    }
    text('alert',alert)
    text('hint',hint)
    hud.classList.toggle('fh-alert',warning)
    hud.classList.toggle('fh-urgent',!result&&left<5)
    hud.classList.toggle('fh-arrival',!!result)
    hud.classList.toggle('fh-boost',ship.boosting)
  }
  return {show,update,read,clear}
}
