import {ships} from '../pilot/flight.mjs'
import {SIZE} from '../planet/terrain.mjs'
import {testStages,terraStages} from '../campaign/teststate.mjs'
import './lab.css'

const speeds=[.1,.25,.5,1,1.5,2]
const number=(n,d=0)=>Number.isFinite(n)?n.toFixed(d):'—'
const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
const pressed=(el,value)=>{
  const flag=String(!!value)
  if(el.getAttribute('aria-pressed')!==flag)el.setAttribute('aria-pressed',flag)
}

// The lab is a view of the current isolated run. All mutations go through the host.
export function createLab(act){
  const root=document.createElement('aside')
  root.id='playLab'
  root.dataset.debug='lab'
  root.hidden=true
  root.setAttribute('aria-label','개발자 테스트')
  const menu=testStages.map(({id,label},index)=>
    `<button data-lab="stage" data-stage="${id}"><i>0${index+1}</i>${label}</button>`).join('')
  const garden=terraStages.map(({id,label,detail})=>
    `<button data-lab="terra" data-terra="${id}" title="${detail}"><i>T${id}</i>${label}</button>`).join('')
  const rates=speeds.map(n=>`<option value="${n}">${n}×</option>`).join('')
  const inputs=['x','z'].map(k=>
    `<label>${k.toUpperCase()}<input required name="${k}" type="number" step="any" min="0" max="${SIZE-.001}" inputmode="decimal" aria-label="${k.toUpperCase()} 좌표"></label>`).join('')
  root.innerHTML=`
    <header>
      <button data-lab="fold" aria-controls="labPanel" aria-expanded="false" title="개발자 패널 열기 · F2"><i></i><b>LAB</b><kbd>F2</kbd><span aria-hidden="true"></span></button>
      <button data-lab="retry" title="현재 단계 다시 시작">다시</button>
      <button data-lab="side" title="반대쪽에 표시" aria-label="패널 좌우 전환">⇄</button>
      <button data-lab="exit" title="테스트 종료" aria-label="테스트 종료">×</button>
    </header>
    <div id="labPanel" hidden>
      <div class="lab-id"><strong></strong><small></small><b>저장 안 함</b></div>
      <div class="lab-line"><button data-lab="prev">‹ 이전</button><button data-lab="menu">모드 선택</button><button data-lab="next">다음 ›</button></div>
      <div class="lab-pairs" role="group" aria-label="체크포인트">${menu}</div>
      <div class="lab-terra" role="group" aria-label="테라포밍">
        <div>테라포밍 <small></small></div>
        ${garden}
      </div>
      <div class="lab-readings"><span data-val="fps"></span><span data-val="speed"></span><span data-val="clock"></span></div>
      <div class="lab-line">
        <button data-lab="pause">정지</button><button data-lab="step">한 프레임</button>
        <select aria-label="시간 배속">${rates}</select>
      </div>
      <div class="lab-pairs">
        <button data-lab="film">화면 숨김 <kbd>F8</kbd></button><button data-lab="free">자유 촬영</button>
        <button data-lab="day">낮</button><button data-lab="night">밤</button>
        <button data-lab="resources">자원 무제한</button><button data-lab="god">무적</button>
      </div>
      <div class="lab-readings"><span data-val="health"></span><span data-val="oxygen"></span><span data-val="jet"></span></div>
      <div class="lab-pairs"><button data-lab="refill">우주복 충전</button><button data-lab="home">기체로 복귀</button></div>
      <form aria-label="좌표 이동">${inputs}<button type="submit">이동</button></form>
    </div>`
  const sheet=document.getElementById('sheet')
  if(sheet)sheet.before(root)
  else (document.getElementById('game')??document.body).append(root)
  const find=s=>root.querySelector(s)
  const panel=find('#labPanel'), rate=find('select'), form=find('form')
  const status=find('[data-lab=fold] b')
  const commands=Object.fromEntries(Array.from(root.querySelectorAll('[data-lab]'),b=>[b.dataset.lab,b]))
  const values=Object.fromEntries(Array.from(root.querySelectorAll('[data-val]'),v=>[v.dataset.val,v]))
  const stages=root.querySelectorAll('[data-stage]')
  const gardens=root.querySelectorAll('[data-terra]'), detail=find('.lab-terra small')
  const craft=find('.lab-id strong'), version=find('.lab-id small')
  let edited=false,checkpoint,terra,current,active=true

  function toggle(){
    if(!active)return
    panel.hidden=!panel.hidden
    commands.fold.setAttribute('aria-expanded',String(!panel.hidden))
    commands.fold.title=panel.hidden?'개발자 패널 열기 · F2':'개발자 패널 접기 · F2'
    // Gameplay ignores movement keys while a button or form field has focus.
    if(panel.hidden&&root.contains(document.activeElement)){
      document.activeElement.blur()
      document.getElementById('universe')?.focus({preventScroll:true})
    }
    if(!panel.hidden&&!root.hidden&&current)update(current)
  }
  root.addEventListener('click',event=>{
    const button=event.target.closest('button[data-lab]')
    if(!button||button.disabled)return
    if(event.detail)button.blur()
    const key=button.dataset.lab
    if(key==='fold')return toggle()
    if(key==='side'){root.classList.toggle('lab-left');return}
    if(['retry','stage','terra','next','prev','home'].includes(key))edited=false
    if(key==='stage')act('lab-stage',button.dataset.stage)
    else if(key==='terra')act('lab-terra',Number(button.dataset.terra))
    else if(terra&&['retry','next','prev'].includes(key)){
      // All five scenes share the upgrade stage. Keep navigation inside this sequence.
      const offset=key==='next'?1:key==='prev'?-1:0
      const n=terraStages.length
      act('lab-terra',terraStages[(terraStages.indexOf(terra)+offset+n)%n].id)
    }
    else act('lab-'+key)
  })
  rate.addEventListener('change',()=>{
    if(rate.matches(':focus:not(:focus-visible)'))rate.blur()
    act('lab-rate',Number(rate.value))
  })
  form.addEventListener('input',()=>{edited=true})
  form.addEventListener('submit',event=>{
    event.preventDefault()
    const x=form.elements.x.valueAsNumber,z=form.elements.z.valueAsNumber
    if(![x,z].every(n=>Number.isFinite(n)&&n>=0&&n<SIZE))return
    edited=false
    document.activeElement?.blur()
    act('lab-warp',{x,z})
  })
  function update(s){
    if(!active||!s){hide();return}
    current=s
    if(root.hidden)root.hidden=false
    const scene=terraStages.find(t=>t.id===s.terra)
    if(checkpoint!==s.id||terra!==scene){checkpoint=s.id;terra=scene;edited=false}
    set(status,s.paused?'정지':'LAB')
    if(panel.hidden)return
    set(craft,ships[s.ship]?.name??'KITE 01')
    set(version,s.build?'v'+s.build:'')
    for(const b of stages)pressed(b,!terra&&b.dataset.stage===s.id)
    for(const b of gardens)pressed(b,Number(b.dataset.terra)===terra?.id)
    set(detail,terra?'T'+terra.id+' · '+terra.label:'')
    const minute=Number.isFinite(s.hour)?Math.floor(s.hour*60)%1440:0
    const pad=n=>String(n).padStart(2,'0')
    set(values.clock,pad(Math.floor(minute/60))+':'+pad(minute%60))
    set(values.fps,number(s.fps)+' FPS')
    set(values.speed,number(s.speed,1)+' m/s')
    for(const [id,label] of [['health','체력'],['oxygen','산소'],['jet','추진']]){
      set(values[id],label+' '+number(s[id]))
      values[id].classList.toggle('lab-warning',s[id]<25)
    }
    pressed(commands.pause,s.paused)
    set(commands.pause,s.paused?'재생':'정지')
    pressed(commands.resources,s.resources)
    pressed(commands.god,s.god)
    pressed(commands.free,s.film&&s.shot==='free')
    pressed(commands.film,s.film)
    set(commands.free,s.film&&s.shot==='free'?'촬영 종료':'자유 촬영')
    const speed=String(s.rate??1)
    if(rate.value!==speed&&document.activeElement!==rate)rate.value=speed
    if(!edited&&!form.contains(document.activeElement)){
      for(const k of ['x','z']){
        const n=Number.isFinite(s[k])?Math.min(SIZE-.01,s[k]).toFixed(2):''
        if(form.elements[k].value!==n)form.elements[k].value=n
      }
    }
  }
  function hide(){
    if(root.hidden)return
    if(root.contains(document.activeElement))document.activeElement.blur()
    root.hidden=true
  }
  function destroy(){active=false;hide();root.remove()}
  return {update,toggle,hide,destroy}
}
