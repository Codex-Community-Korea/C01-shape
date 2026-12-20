import './approach.css'

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const button=(id,label,description=label)=>'<button type="button" tabindex="-1" aria-label="'+description+'" data-pilot="'+id+'">'+label+'</button>'

export function createSurveyHud(){
  const game=document.getElementById('game')
  const hud=document.createElement('div')
  hud.id='surveyView'
  hud.hidden=true
  hud.setAttribute('aria-label','화성 조사 비행')
  hud.innerHTML=`
    <div class="sv-head"><div>01　/　화성 궤도 조사</div>
      <div class="sv-signals"><i></i><i></i><i></i><b data-read="count">0 / 3</b></div></div>
    <div class="sv-clock"><b data-read="clock"></b><span data-read="seconds"></span></div>
    <div class="sv-reticle"><i></i></div>
    <div class="sv-track"><i></i><span data-read="range"></span></div>
    <div class="sv-note" role="status"><b data-read="lead"></b><span data-read="hint"></span></div>
    <div class="sv-input"><kbd data-axis="left">A</kbd><kbd data-axis="right">D</kbd> 선회　
      <kbd data-axis="go">W</kbd> 가속　<kbd data-axis="stop">S</kbd> 제동　
      <kbd data-axis="boost">Shift</kbd> 부스트　<kbd data-axis="align">G</kbd> 정렬</div>
    <button type="button" data-act="skip" class="sv-skip">건너뛰기 <kbd>Space</kbd></button>
    <div class="sv-keys sv-turn">${button('left','◁','왼쪽 선회')}${button('right','▷','오른쪽 선회')}</div>
    <div class="sv-keys sv-thrust">${button('stop','제동')}${button('boost','부스트')}${button('go','가속 + 정렬')}</div>
    <svg class="sv-crack" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 296L49 256L119 269L144 215L171 211L220 165L278 116L292 59L357 0M54 0L110 57L121 141L171 211L213 316L260 342L279 408L308 441M117 269L201 263L230 218L212 204L171 211L254 183L313 186L379 149L449 166L491 133M0 141L100 152L171 211L117 202L50 192L0 211M200 263L232 293L263 311M277 116L374 79L397 17M121 141L82 89L0 67M50 256L44 331L0 364M213 316L214 376L178 391M171 211L198 200L208 219L199 227Z"/>
    </svg>`
  game.insertBefore(hud,document.getElementById('system'))
  const texts=Object.fromEntries([...hud.querySelectorAll('[data-read]')].map(el=>[el.dataset.read,el]))
  const axes=[...hud.querySelectorAll('[data-axis]')]
  const bars=[...hud.querySelectorAll('.sv-signals i')]
  const marker=hud.querySelector('.sv-track')
  const flash=hud.querySelector('.sv-crack')
  const keys=new Map(),taps=new Set()
  const signal=new AbortController()
  function on(node,event,fn){node.addEventListener(event,fn,{signal:signal.signal})}
  function release(e){
    const key=keys.get(e.pointerId)
    if(!key)return
    if(e.type!=='pointerup')taps.delete(key)
    keys.delete(e.pointerId)
    if(![...keys.values()].includes(key))key.classList.remove('down')
  }
  on(hud,'pointerdown',e=>{
    const key=e.target.closest('button[data-pilot]')
    if(!key||e.button!==0||hud.hidden)return
    e.preventDefault()
    key.setPointerCapture(e.pointerId)
    keys.set(e.pointerId,key)
    taps.add(key)
    key.classList.add('down')
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(hud,type,release)
  function clear(){
    for(const [id,key] of keys){
      if(key.hasPointerCapture(id))key.releasePointerCapture(id)
      key.classList.remove('down')
    }
    keys.clear()
    taps.clear()
  }
  on(window,'blur',clear)
  on(document,'visibilitychange',()=>{if(document.hidden)clear()})
  function read(){
    const held=new Set()
    for(const key of keys.values())held.add(key.dataset.pilot)
    for(const key of taps)held.add(key.dataset.pilot)
    taps.clear()
    return {x:Number(held.has('right'))-Number(held.has('left')),
      z:held.has('stop')?-1:Number(held.has('go')),align:held.has('go'),boost:held.has('boost')}
  }
  function show(visible){
    hud.hidden=!visible
    if(!visible)clear()
  }
  function text(key,value){if(texts[key].textContent!==value)texts[key].textContent=value}
  function update(state,target,range,deadline,warning){
    const {signals,next,mask,elapsed,last,received,phase,age,ship,assisted,steer,throttle}=state
    const touch=document.body.classList.contains('touch')
    const damage=phase==='strike'||phase==='done',alarm=phase==='alarm'
    hud.classList.toggle('danger',damage||alarm)
    hud.classList.toggle('impacted',damage)
    flash.style.opacity=damage?String(.64+Math.exp(-age*4)*.36):'0'
    text('count',signals+' / 3')
    text('clock',damage?'긴급 강하':alarm?'충돌 경보':'조사 가능 시간')
    text('seconds',damage?'':Math.max(0,(alarm?warning:deadline)-(alarm?age:elapsed)).toFixed(1)+' s')
    for(let i=0;i<bars.length;i++){
      const mode=(mask&(1<<i))?'received':i===next?'current':i<next?'lost':''
      if(bars[i].className!==mode)bars[i].className=mode
    }
    const active={left:steer<0,right:steer>0,go:throttle>0,stop:throttle<0,align:assisted,boost:ship.boosting}
    for(const key of axes)key.classList.toggle('on',active[key.dataset.axis])
    marker.hidden=damage||alarm||next>=3
    if(!marker.hidden){
      const px=clamp(target.x*.5+.5,.15,.85)
      const py=clamp(.5-target.y*.5,.32,.57)
      marker.style.left=(px*100).toFixed(2)+'%'
      marker.style.top=(py*100).toFixed(2)+'%'
      marker.classList.toggle('close',range<180)
      const code='신호 0'+(next+1)+'　'+Math.round(range)+' m'
      text('range',target.x<-.7?'◀ '+code:target.x>.7?code+' ▶':code)
    }
    let lead='루미',hint=''
    if(damage)hint='추진기 손상! 비상 착륙합니다.'
    else if(alarm)hint='파편이 접근합니다. 충격에 대비하세요!'
    else if(phase==='ready'){
      lead=touch?'가속 + 정렬':'W'
      hint='길게 눌러 조사 비행을 시작하세요'
    }else if(elapsed-last<1.33){
      hint=received?'신호 '+signals+'개 수신 완료':next===3?'조사 구역을 벗어났어요.':'다음 신호로 이동하세요.'
    }else if(ship.speed<28)hint=touch?'가속 + 정렬을 눌러 전진하세요.':'W로 가속하세요. S는 제동입니다.'
    else if(assisted)hint=touch?'정렬 중　·　누른 채로 전진하세요':'정렬 중　·　A, D로 직접 조종할 수 있어요'
    else if(Math.abs(target.x)>.052){
      lead=target.x<0?(touch?'◁':'A'):(touch?'▷':'D')
      hint=touch?'신호 쪽으로 선회하세요':'신호 쪽으로 선회　·　G로 정렬'
    }else hint='신호에 접근하면 자동으로 수신합니다.'
    text('lead',lead)
    text('hint',hint)
  }
  return {read,clear,show,update,dispose(){clear();signal.abort();hud.remove()}}
}
