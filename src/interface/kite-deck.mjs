import {el} from './ui.mjs'
import './kite-deck.css'

const views=['추적','중거리','원거리','조종석']
const weapons={guided:'유도탄',laser:'레이저',scatter:'산탄포'}
const barriers={ice:'빙결막',reflect:'반사장',pulse:'펄스장'}

const amount=value=>Math.min(100,Math.ceil(value*100))+'%'
const wing=value=>value>=.75?'이탈':amount(value)
function write(target,value){
  if(target.textContent!==value)target.textContent=value
}

// Share the existing guidance line with the collision predictor. Damage and
// repair progress stay in the left instrument so neither hides a warning.
function createSystems(host){
  const panel=document.createElement('button')
  panel.id='kiteSystems'
  panel.type='button'
  panel.tabIndex=-1
  panel.setAttribute('aria-keyshortcuts','B')
  panel.hidden=true
  panel.innerHTML='<span></span><b></b>'
  const [condition,action]=panel.children
  host.querySelector('.fh-route').append(panel)
  const warning=host.querySelector('[data-f=alert]')
  const hint=host.querySelector('[data-f=hint]')
  const port=host.querySelector('[data-thrust=left]')
  const starboard=host.querySelector('[data-thrust=right]')
  let held=null,previous,spares,lastStrike,completed=0
  function clear(){
    const id=held
    held=null
    if(id!==null&&panel.hasPointerCapture(id))panel.releasePointerCapture(id)
  }
  panel.addEventListener('pointerdown',event=>{
    if(held!==null||event.button!==0||panel.disabled)return
    event.preventDefault()
    held=event.pointerId
    panel.setPointerCapture(held)
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    panel.addEventListener(type,event=>{if(event.pointerId===held)clear()})
  }
  function hide(){
    clear()
    previous=null
    panel.hidden=true
  }
  function update(r){
    const s=r.ship,d=s.damage
    const touch=document.body.classList.contains('touch')
    if(previous!==r){
      clear()
      previous=r
      spares=s.spares
      lastStrike=s.lastStrike
      completed=0
    }
    if(s.spares<spares)completed=s.noticeUntil??r.elapsed+1.7
    if(lastStrike!==s.lastStrike){
      lastStrike=s.lastStrike
      completed=0
    }
    spares=s.spares
    if(d&&spares!=null){
      const damaged=!!(d.hull||d.engine||d.left||d.right)
      const available=!!(spares&&(d.hull||d.engine))
      panel.hidden=false
      if(!available&&held!==null)clear()
      if(panel.disabled===available)panel.disabled=!available
      panel.classList.toggle('damaged',damaged)
      panel.classList.toggle('repairing',s.repair>0||r.elapsed<completed)
      write(condition,damaged?'손상　선체 '+amount(d.hull)+' · 엔진 '+amount(d.engine)+'\n날개　좌 '+wing(d.left)+' · 우 '+wing(d.right):'선체 · 엔진 · 날개 정상')
      const status=s.repair>0?'수리 중 '+Math.min(99,Math.floor(100*s.repair))+'%':
        r.elapsed<completed?'수리 완료':available?(touch?'1.5초 꾹':'B 1.5초 눌러 수리'):''
      write(action,'수리 키트 '+spares+(status?'　'+status:''))
    }else{
      clear()
      panel.hidden=true
    }
    const zone=r.zoneWarning,threat=r.threat
    const danger=threat?.seconds>0&&!threat.rock?.hit&&!threat.rock?.destroyed
    if(r.offCourse)return
    // A nearby sector obstacle is not necessarily on a collision course.
    // Never replace the predictor's dodge direction with an unrelated one.
    if(zone?.eta>0&&!zone.rock?.hit&&!zone.rock?.destroyed&&(!danger||zone.rock===threat.rock)){
      const side=zone.side<0?'왼쪽':zone.side>0?'오른쪽':'정면'
      const eta=danger?Math.min(threat.seconds,zone.eta):zone.eta
      write(warning,side+' '+zone.text+'　'+(eta<.1?'<0.1':eta.toFixed(1))+'초')
      if(!danger){
        const claimed=r.missiles.some(m=>m.target===zone.rock)
        const move=zone.side===0?(touch?'◁ / ▷':'A / D'):zone.side<0?(touch?'▷':'D'):(touch?'◁':'A')
        write(hint,claimed?'요격 중':move+' 회피')
        port.classList.toggle('advised',!claimed&&zone.side>0)
        starboard.classList.toggle('advised',!claimed&&zone.side<0)
      }
      host.classList.add('fh-alert')
    }else if(!danger&&s.alarm&&r.elapsed<s.noticeUntil&&r.elapsed>=completed){
      write(warning,s.alarm)
      host.classList.add('fh-alert')
    }else if(s.boostLock&&!host.classList.contains('fh-alert')){
      write(hint,touch?'부스트를 놓아 충전':'Shift를 놓으면 부스트가 충전됩니다')
    }
  }
  return {hide,update,clear,get holding(){return held!==null}}
}

// Keep the simulator's six ships and its original shortcuts intact.
export function createKiteDeck(){
  const host=el('flightHud')
  const systems=createSystems(host)
  const keys=host.querySelector('.fh-keys')
  const original=keys.innerHTML
  const vector=document.createElement('div')
  vector.id='kiteVector'
  vector.hidden=true
  vector.innerHTML='<span></span><b></b>'
  host.querySelector('.fh-drive').prepend(vector)
  const [rate,guidance]=vector.children
  const weapon=host.querySelector('[data-f=weapon]').firstChild
  const shield=host.querySelector('.fh-defense span').firstChild
  const originalWeapon=weapon.data,originalShield=shield.data
  const energy=host.querySelector('.fh-energy span')
  const originalEnergy=energy.textContent
  const bar=document.createElement('div')
  bar.id='kiteDeck'
  bar.hidden=true
  bar.setAttribute('role','group')
  bar.setAttribute('aria-label','시점과 비행 보조')
  bar.innerHTML='<button data-pilot="KeyC">조종석</button><button data-pilot="KeyV">시점</button><button data-pilot="KeyM">보조</button>'
  bar.insertAdjacentHTML('beforeend',
    '<button data-axis="Space">상승</button><button data-axis="KeyZ">하강</button><button data-pilot="KeyF">반전</button>'+
    '<button data-axis="KeyT">정밀</button><button data-axis="KeyX">후진</button><button data-pilot="KeyH">계기</button>')
  const [cockpit,zoom,stabilizer]=bar.children
  for(const button of bar.children){
    button.type='button'
    button.tabIndex=-1
    button.setAttribute('aria-keyshortcuts',(button.dataset.pilot||button.dataset.axis).replace(/^Key/,''))
  }
  host.append(bar)
  let active=false,view=0,assist=true,minimal=false,range=0
  const tapped=new Set(),pointers=new Map()
  let precise=false
  function release(e){
    const button=pointers.get(e.pointerId)
    if(!button)return
    pointers.delete(e.pointerId)
    for(const other of pointers.values())if(other===button)return
    if(e.type!=='pointerup')tapped.delete(button.dataset.axis)
    button.classList.remove('down')
  }
  bar.addEventListener('click',e=>{
    if(!active||host.hidden||!el('sheet').hidden||e.detail||e.pointerType)return
    const {pilot,axis}=e.target.dataset
    if(pilot||axis)tapped.add(pilot||axis)
  })
  function clear(){
    tapped.clear()
    precise=false
    for(const [id,button] of pointers){
      button.classList.remove('down')
      if(button.hasPointerCapture(id))button.releasePointerCapture(id)
    }
    pointers.clear()
    systems.clear()
  }
  bar.addEventListener('pointerdown',e=>{
    const button=e.target.closest('button')
    if(!active||!button||e.button!==0||host.hidden||!el('sheet').hidden)return
    e.preventDefault()
    if(button.dataset.pilot)tapped.add(button.dataset.pilot)
    else{
      button.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId,button)
      button.classList.add('down')
      tapped.add(button.dataset.axis)
    }
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])bar.addEventListener(type,release)
  function labels(){
    const outside=view===3?views[range]:'조종석'
    const next=views[(range+1)%3]
    const trim=assist?'보조 켬':'보조 끔'
    write(cockpit,outside)
    write(zoom,next)
    write(stabilizer,trim)
    cockpit.setAttribute('aria-label',outside+' 시점으로 전환')
    zoom.setAttribute('aria-label',next+' 시점으로 전환')
    stabilizer.setAttribute('aria-pressed',String(assist))
    stabilizer.setAttribute('aria-label','관성 보조')
    keys.innerHTML='<kbd>Space</kbd> 상승　<kbd>Z</kbd> 하강　<kbd>F</kbd> 반전　<kbd>T</kbd> 정밀　<kbd>X</kbd> 후진<br>'+
      '<kbd>C</kbd> '+outside+'　<kbd>V</kbd> '+next+'　<kbd>M</kbd> '+trim+'　<kbd>H</kbd> 계기　<kbd>⌫</kbd> 중단'
  }
  function show(enabled){
    clear()
    systems.hide()
    vector.hidden=bar.hidden=!enabled
    if(active===enabled)return
    active=enabled
    host.classList.toggle('kite-active',enabled)
    range=view=0
    minimal=false
    assist=true
    host.classList.remove('kite-minimal')
    if(enabled)labels()
    else keys.innerHTML=original
    write(energy,originalEnergy)
    weapon.data=originalWeapon
    shield.data=originalShield
  }
  function input(f){
    if(!active)return
    for(const button of pointers.values())f.held.add(button.dataset.axis)
    for(const code of tapped)f.pressed.add(code)
    tapped.clear()
    if(f.pressed.has('KeyC'))view=view===3?range:3
    if(f.pressed.has('KeyV')){
      range=(range+1)%3
      view=range
    }
    if(f.pressed.has('KeyM'))assist=!assist
    if(f.pressed.has('KeyC')||f.pressed.has('KeyV')||f.pressed.has('KeyM'))labels()
    if(f.pressed.has('KeyH'))minimal=!minimal
    host.classList.toggle('kite-minimal',minimal)
    f.assist=assist
    f.up=f.held.has('Space')||f.pressed.has('Space')
    f.down=f.held.has('KeyZ')||f.pressed.has('KeyZ')
    f.flip=f.pressed.has('KeyF')
    f.reverse=f.held.has('KeyX')||f.pressed.has('KeyX')
    f.precision=precise=f.held.has('KeyT')||f.pressed.has('KeyT')
    f.repair=systems.holding||f.held.has('KeyB')
  }
  function update(r){
    systems.update(r)
    const s=r.ship,vy=Math.round(s.vy??0)
    const target=r.offCourse?r.routeY:r.gates[r.next]?.y??s.y
    const dy=Math.round(target-s.y)
    const reversed=Math.cos(s.bearing-s.course)<-.25
    write(rate,(precise?'정밀 ':'수직 ')+(vy>0?'+':'')+vy+' m/s')
    write(guidance,s.flipping?'기수 반전 중':reversed?'역방향 추력':
      Math.abs(dy)<=2?'고도 일치':(r.offCourse?'복귀 ':'목표 ')+(dy>0?'↑ ':'↓ ')+Math.abs(dy)+' m')
    vector.classList.toggle('turning',!!s.flipping||reversed)
    const arm=r.equipment
    write(energy,s.boostLock?'놓기':s.damage?.engine>=.75?'고장':s.repair?'수리 중':
      s.boostCooldown>0?'냉각 중':!s.boosting&&s.boost<100?'충전 중':originalEnergy)
    const name=arm&&s.modules.missile?weapons[arm.weapon]+' ':originalWeapon
    const guard=arm&&s.modules.shield?barriers[arm.barrier]+' ':originalShield
    if(weapon.data!==name)weapon.data=name
    if(shield.data!==guard)shield.data=guard
  }
  function record(progress,receipt){
    if(receipt?.reason==='wreck'){
      const story=el('sheet').querySelector('.db-story')
      const details=progress?.last?.id===receipt.id&&progress.advice
      const part={left:'왼쪽 날개',right:'오른쪽 날개',engine:'엔진',hull:'선체'}[receipt.part]
      if(story)story.textContent=details||receipt.hazard+' 충돌 · '+part+' 파손 · '+Math.round(receipt.speed)+' m/s'
    }
    const best=el('sheet').querySelector('.db-best')
    if(!best||!progress?.fastest)return
    const marker=document.createElement('span')
    marker.textContent='KITE 01 최단 기록 '+(progress.fastest.elapsed+progress.fastest.penalty).toFixed(2)+'초'
    best.append(marker)
  }
  return {show,input,update,record,clear,get view(){return view},snapshot:()=>({view,assist,minimal,precise})}
}
