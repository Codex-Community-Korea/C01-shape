import {signal as districtSignal} from '../planet/districts.mjs'
import {supplyName} from '../planet/supplies.mjs'
import {el,button,dialog} from './ui.mjs'
import {mapPainter} from '../planet/chart.mjs'
import {SIZE,distance,wrap,delta} from '../planet/terrain.mjs'
import {sites} from '../surface/expedition.mjs'
import {regions,regionAt} from '../surface/regions.mjs'

const actions={align:'정차·조준 후 Q',drill:'정차 후 Q 시추',pass:'1 m/s 넘겨 통과',collect:'정차 후 Q 회수'}
const colors={canyon:'#dbabff',ice:'#91dcff',meteor:'#ff9ecb'}
const shortcuts={canyon:1,ice:2,meteor:3}
const tint=t=>colors[t.id]??'#dbabff'
const meters=(p,t)=>Math.ceil(distance(p,t))+' m'

// Keep the habitat numbers as the only SVG text. Labels follow the map as it scales.
function tag(point,color,offset,markers,route=false){
  const x=wrap(point.x),z=wrap(point.z)
  const left=x<SIZE*.48||x>SIZE*.73
  const edge=left?'right':'left'
  const inset=(left?SIZE-x:x)+offset
  if(markers.some(p=>{
    const along=(left?SIZE-wrap(p.x):wrap(p.x))-inset
    return Math.abs(wrap(p.z)-z)<10&&along>-5&&along<64
  }))return ''
  return `<span class="chart-tag"${route?` data-route="${point.id}"`:''} aria-hidden="true" style="color:${color};${edge}:${100*inset/SIZE}%;top:${100*z/SIZE}%">${point.name}</span>`
}

// Draw both visible ends of a wrapped segment, never a shortcut across the planet.
function guidancePath(points){
  let d=''
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    const x=wrap(a.x),z=wrap(a.z),dx=delta(b.x-a.x),dz=delta(b.z-a.z)
    const sx=x+dx<0?SIZE:x+dx>=SIZE?-SIZE:0
    const sz=z+dz<0?SIZE:z+dz>=SIZE?-SIZE:0
    for(const u of sx?[0,sx]:[0])for(const v of sz?[0,sz]:[0]){
      d+='M'+(x+u).toFixed(1)+' '+(z+v).toFixed(1)+'l'+dx.toFixed(1)+' '+dz.toFixed(1)
    }
  }
  return d
}

function pinControls(svg,p,pin,onPin,fieldTargets,previous){
  if(pin){
    svg.insertAdjacentHTML('beforeend',`<g class="chart-pin survey-pin" transform="translate(${wrap(pin.x)} ${wrap(pin.z)})">
      <title>탐사 핀 해제</title><circle r="7" pointer-events="all"/><path d="M0 -10V-4 M0 4V10 M-10 0H-4 M4 0H10"/></g>`)
  }
  // Route names sit outside the SVG, but select the same destination as its diamond.
  svg.closest('.chart-field').addEventListener('click',e=>{
    const route=e.target.closest('[data-route]')
    if(route)el('sheet').querySelector('[data-act="route-'+route.dataset.route+'"]')?.click()
  })
  if(!onPin)return
  const plot=svg.closest('.chart-plot')
  const readout=el('chart-guide').querySelector('.chart-cursor')
  const cursor=previous??{pin,x:Math.floor(wrap(pin?.x??p.x)),z:Math.floor(wrap(pin?.z??p.z))}
  const atPin=()=>cursor.x===pin?.x&&cursor.z===pin?.z
  function move(){
    const {x,z}=cursor
    plot.style.setProperty('--pin-x',100*x/SIZE+'%')
    plot.style.setProperty('--pin-z',100*z/SIZE+'%')
    const action=atPin()?'해제':'지정'
    readout.textContent=`${x} E / ${z} S · Enter ${action}`
    plot.setAttribute('aria-label',`탐사 핀 ${x} E / ${z} S · 방향키 8m, Shift와 함께 1m 이동, Enter로 ${action}`)
  }
  move()
  plot.addEventListener('keydown',e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.code]
    if(!dir||e.ctrlKey||e.metaKey||e.altKey)return
    e.preventDefault()
    e.stopPropagation()
    const step=e.shiftKey?1:8
    cursor.x=wrap(cursor.x+dir[0]*step)
    cursor.z=wrap(cursor.z+dir[1]*step)
    move()
  })
  plot.addEventListener('click',e=>{
    if(e.target.closest('[data-route]'))return
    if(e.target.closest('.survey-pin'))return onPin(null)
    const field=e.target.closest('.chart-field-point')
    if(field)return el('sheet').querySelector('[data-site="'+field.dataset.field+'"]')?.click()
    if(!e.detail&&!e.pointerType&&e.target===plot)return onPin(atPin()?null:{x:cursor.x,z:cursor.z})
    const matrix=svg.getScreenCTM()
    if(!matrix)return
    const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    if(q.x>=0&&q.x<SIZE&&q.y>=0&&q.y<SIZE)onPin({x:Math.floor(q.x),z:Math.floor(q.y)})
  })
  el('sheet').querySelector('.chart-pin-clear')?.addEventListener('click',()=>onPin(null))
  for(const t of fieldTargets){
    const button=el('sheet').querySelector('[data-site="'+t.id+'"]')
    button.addEventListener('click',()=>onPin(button.getAttribute('aria-pressed')==='true'?null:{x:t.x,z:t.z}))
  }
  return {cursor,move}
}

function landmarks(svg,targets,current,relays,pinnedRoute,fieldTargets){
  const areas=regions.map(r=>`<circle class="chart-region" data-region="${r.id}" cx="${r.x}" cy="${r.z}" r="${r.radius}"
    fill="${r.color}" stroke="${r.color}" aria-current="${r.name===current}">
    <title>${r.name} · ${r.effect}</title></circle>`).join('')
  const stations=relays.map((r,i)=>`<g class="chart-relay" data-relay="${i+1}" data-connected="${!!r.connected}" transform="translate(${wrap(r.x)} ${wrap(r.z)})">
    <title>중계기 ${i+1} · ${r.connected?'연결 · 산소 반경 10m':'연결 끊김'}</title>
    <circle r="10"/><path d="M-3-3L3 3M-3 3L3-3"/></g>`).join('')
  const marks=targets.map(t=>`<g class="chart-target" data-route="${t.id}" aria-current="${t.id===pinnedRoute}" transform="translate(${wrap(t.x)} ${wrap(t.z)})">
    <title>${t.name} ${t.step}/${t.total} · ${actions[t.kind]??''}</title>
    ${t.id===pinnedRoute?'<circle r="11" fill="none" stroke="white" stroke-width="1.8"/>':''}
    <polygon points="0,-8 8,0 0,8 -8,0" fill="#161529" stroke="${tint(t)}" stroke-width="1.8"/>
    <polygon points="0,-4 4,0 0,4 -4,0" fill="${tint(t)}"/></g>`).join('')
  // mapPainter emits the terrain tiles first. Keep trails and moving markers above this layer.
  svg.querySelector(':scope > :not(rect):not(image)').insertAdjacentHTML('beforebegin',areas+stations+marks)
  // Several sites share their centre with a numbered habitat. Leave the numeral visible.
  svg.insertAdjacentHTML('beforeend',fieldTargets.map(t=>
    `<g class="chart-field-point" data-field="${t.id}" transform="translate(${wrap(t.x)} ${wrap(t.z)})">
      <title>${t.name} ${t.step}/${t.total} · ${t.hint}</title>
      <circle r="6" fill="transparent"/><path d="M-6 -3V-6H-3 M3 -6H6V-3 M6 3V6H3 M-3 6H-6V3"/></g>`).join(''))
}

function investigations(p,fieldTargets,records,pin,onPin,paid){
  if(!fieldTargets.length&&!records.length)return ''
  const outer=SIZE===1536
  const sites=fieldTargets.map(t=>{
    const picked=pin&&pin.x===Math.floor(t.x)&&pin.z===Math.floor(t.z)
    return `<li><button type="button" data-site="${t.id}" aria-pressed="${!!picked}" ${onPin?'':'disabled'}>
      <b>${t.name} <small>${t.step}/${t.total}</small></b>
      <strong>${picked?'핀 해제':meters(p,t)}</strong><span>${t.hint}${outer?' · '+supplyName(t.id):''}</span></button></li>`
  }).join('')
  const archive=records.map(r=>{
    const supply=outer?' · '+supplyName(r.id)+(paid.includes(r.id)?' 지급':' 수령 대기'):''
    return `<p><strong>✓ ${r.name}</strong>　${r.record}${supply}</p>`
  }).join('')
  const lumi=outer&&records.length===7&&paid.includes('archive')?'<p>루미 · 일곱 곳을 기록했어요. 결정 조명 8개를 보냈어요.</p>':''
  return `<h3>현장 조사 <small>완료 ${records.length}/${outer?7:fieldTargets.length+records.length}곳</small></h3>${lumi}
    ${sites?'<p>목록이나 지도에서 조사 지점을 선택하세요. 가까이 가면 조사 방법이 표시됩니다.</p><ul class="chart-sites">'+sites+'</ul>':''}
    ${archive?'<div class="chart-records">'+archive+'</div>':''}`
}

function fieldNotes(p,targets,current,relays,pinnedRoute,riding,investigation){
  const routes=targets.map(t=>`<li class="chart-stop" style="--mark:${tint(t)}">
    <button data-act="route-${t.id}" data-hotkey="Digit${shortcuts[t.id]}" aria-keyshortcuts="${shortcuts[t.id]}" aria-pressed="${t.id===pinnedRoute}">
      <b>${t.name} <small>${t.step}/${t.total}</small></b>
      <span>${actions[t.kind]??''}</span><strong>${meters(p,t)}</strong>
      <em><kbd>${shortcuts[t.id]}</kbd> ${t.id===pinnedRoute?'추적 해제':'추적'}</em>
    </button></li>`).join('')
  const connected=relays.filter(r=>r.connected).length
  const tools=riding?'':'<div class="chart-tools">'+button('relay','중계기 설치·회수','X')+button('tow','로버 가까이 회수','Z')+'</div>'
  const effects=regions.map(r=>`<li class="chart-effect" style="--mark:${r.color}" aria-current="${r.name===current}">
    <b>${r.name}</b><span>${r.effect}</span></li>`).join('')
  return (routes?`<h3>외곽 원정 <small>로버 목표 선택</small></h3><ul>${routes}</ul>`:'')+
    `<h3>산소 중계기 <small>설치 ${relays.length}/8개</small></h3>
    <div class="chart-network"><strong>× 연결 ${connected}개</strong><span>× 끊김 ${relays.length-connected}개</span>산소 반경 10m</div>
    ${tools}`+investigation+
    `<h3>지역 효과</h3><ul>${effects}</ul>`
}

// Pin and recording actions rebuild the dialog. Keep the inspected row in view
// and avoid moving Enter to the unrelated first action (start/stop recording).
function rememberView(){
  const sheet=el('sheet')
  const layout=sheet.querySelector('.chart-layout')
  if(!layout)return
  const top=layout.scrollTop,infoTop=layout.querySelector('.chart-info').scrollTop
  const active=document.activeElement??document.body
  const selector=active.dataset.site?'[data-site="'+active.dataset.site+'"]':
    active.dataset.act?'[data-act="'+active.dataset.act+'"]':
    active.dataset.atlas?'[data-atlas="'+active.dataset.atlas+'"]':
    active.matches('.chart-plot,.chart-pin-clear')?'.chart-plot':
    active.matches('.chart-info')?'.chart-info':active===layout?'.chart-layout':null
  return ()=>{
    const next=sheet.querySelector('.chart-layout')
    next.scrollTop=top
    next.querySelector('.chart-info').scrollTop=infoTop
    if(selector)sheet.querySelector(selector)?.focus({preventScroll:true})
  }
}

export function createChart(ground){
  const paint=mapPainter(ground)
  let cursor
  return function chart(p,trip,natureState,routeTargets=[],relays=[],pinnedRoute=null,{pin,guide,onPin,fieldTargets=[],records=[],signal:hint,paid=[]}={}){
    const restoreView=rememberView()
    // Toggling the trail with Y must not discard a pending keyboard position.
    const newPin=!!(restoreView&&pin&&cursor?.pin!==pin)
    if(!restoreView||cursor?.pin!==pin)cursor=null
    const {trail,posts,recording}=trip.survey.state
    if(SIZE===1536&&!hint){
      const seen=new Set([...fieldTargets,...records].map(t=>t.id))
      hint=districtSignal(p,id=>seen.has(id))
    }
    const animals=Array.isArray(natureState)?natureState:natureState?.animals??(natureState?.anchor?[natureState]:[])
    const observed=animals.filter(a=>a.observed).length
    const record=animals.length>1?'관찰 기록 · '+observed+' / '+animals.length+'종':observed?'관찰 기록 · 두 겹의 허물':''
    const labels=animals.map((a,i)=>'<span class="'+(a.observed?'observed':'')+'">'+(i+1)+' '+a.name+(a.observed?' ✓':'')+'</span>').join('')
    const notes=animals.filter(a=>a.observed&&a.detail).map(a=>'<div><strong>'+a.name+(a.clue?' · '+a.clue:'')+'</strong>　'+a.detail+'</div>').join('')
    const current=regionAt(p).name
    const markers=pin?[p,pin,...relays]:[p,...relays]
    const tags=regions.map(r=>tag(r,r.color,r.radius+4,markers)).join('')+routeTargets.map(t=>tag(t,tint(t),12,markers,true)).join('')
    const measured=(trip.survey.state.coverage?.percent??0).toFixed(1)
    const route=`<strong>측량 ${measured}%</strong><span>경로 ${trail.length}점</span><span>보급소 ${posts.length}개</span><span>표본 ${trip.collected}개</span>`
    const pinInfo=pin?`<span>${guide?.mode==='trail'?'탐사로':'탐사 핀'} ${pin.x} E / ${pin.z} S · ${Math.ceil(guide?.meters??distance(p,pin))} m${pinnedRoute?' · 원정 우선':''}</span><button type="button" class="chart-pin-clear">핀 해제</button>`:'<span class="chart-help">지도 클릭·터치로 탐사 핀 지정</span>'
    const options=button('record',recording?'경로 기록 정지':'경로 기록 시작','Y')+(!trip.riding?button('base','기지 건설','B')+button('maintenance','기체 정비','M'):'')+button('recover','착륙지로 복귀','조종사와 로버')+button('close','돌아가기','Esc')
    const body=`<div class="chart-layout" tabindex="0" aria-label="탐사 지도와 관찰 기록">
      <div class="chart-map">
        <div class="chart-position">현재 위치 <strong>${current}</strong><b>${Math.round(p.x)} E / ${Math.round(p.z)} S</b></div>
        <div class="chart-field">
          ${onPin?'<button type="button" class="chart-plot" tabindex="0">':''}
          <svg id="chart" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="화성 지형도"></svg>
          ${onPin?'</button>':''}${tags}
        </div>
        <div class="chart-log">${route}</div>
        ${onPin?`<div class="chart-pin-info" id="chart-guide" aria-live="polite"><span class="chart-cursor"></span>${pinInfo}</div>`:''}
      </div>
      <div class="chart-info" tabindex="0" aria-label="탐사 정보">
        ${SIZE===1536&&hint?'<h3>미개척 화성 · 발견 '+(fieldTargets.length+records.length)+'/7</h3><p>'+hint+'</p>':''}
        ${fieldNotes(p,routeTargets,current,relays,pinnedRoute,trip.riding,investigations(p,fieldTargets,records,pin,onPin,paid))}
        <h3>지도 기호</h3>
        <p>청회색은 궤도에서 본 지형, 황토색은 직접 측량한 지형입니다. 도보 48m · 로버 64m · 보급소 100m</p>
        <div class="chart-key">
          <span>● 나</span><span style="color:#ffab76">△ 착륙선</span>
          <span style="color:#8bd5ff">■ 로버</span><span style="color:#81ffdf">+ 보급소</span>
        </div>
        <p>로버로 파란 원에 접근해 멈춘 뒤 E로 시추하세요. 시료는 착륙지에 반납하면 자원으로 바뀝니다.</p>
        ${record?'<h3>'+record+'</h3>':''}
        ${animals.length>1?'<div class="chart-species">'+labels+'</div><p>숫자 · 서식지　노랑 미관찰 / 민트 관찰</p>':''}
        ${notes?'<div class="chart-clues" aria-label="생물별 관찰 단서">'+notes+'</div>':''}
      </div>
    </div>`
    dialog('SURVEY   /   '+SIZE+' × '+SIZE+' M','탐사 지도',body,options,true)
    const svg=el('chart')
    paint(svg,p,trip.survey.state,natureState?.anchor,{
      ship:{x:144,z:144},rover:trip.riding?p:trip.park,sites,animals
    })
    landmarks(svg,routeTargets,current,relays,pinnedRoute,fieldTargets)
    // The HUD follows the rover route first. A parked pin has no active path.
    if(pin&&!pinnedRoute){
      const d=guidancePath([p,...(guide?.path??[]),pin])
      svg.querySelector(':scope > :not(rect):not(image)').insertAdjacentHTML('beforebegin',
        `<path class="chart-guidance" d="${d}"/>`)
    }
    const navigation=pinControls(svg,p,pin,onPin,fieldTargets,cursor)
    cursor=navigation?.cursor
    if(SIZE===1536)enableAtlas(svg,{x:wrap(p.x)%SIZE,z:wrap(p.z)%SIZE},navigation,newPin)
    restoreView?.()
  }
}

// Atlas controls are attached only on the 1536 m planet.
const world=SIZE, local=256, closest=96
const clamp=(n,max,min=0)=>Math.min(max,Math.max(min,n))
const cameras=new WeakMap()

// Pin selection and recording rebuild the dialog while the same sheet stays open.
function cameraFor(sheet,p){
  if(cameras.has(sheet))return cameras.get(sheet)
  const camera={x:p.x-local/2,z:p.z-local/2,size:local}
  if(sheet){
    cameras.set(sheet,camera)
    const observer=new MutationObserver(()=>{
      if(!sheet.hidden&&sheet.querySelector('#chart'))return
      cameras.delete(sheet)
      observer.disconnect()
    })
    observer.observe(sheet,{childList:true,attributeFilter:['hidden']})
  }
  return camera
}

function toolbar(field){
  const controls=document.createElement('div')
  controls.className='atlas-controls'
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label','지도 범위')
  controls.innerHTML=`  <button type="button" data-atlas="all" title="전체 지도 보기">전체</button>
  <button type="button" data-atlas="home" title="내 위치 주변 256 m 보기">내 위치</button>
  <button type="button" data-atlas="out" aria-label="지도 축소">−</button>
  <span title="화면에 보이는 지도의 폭"></span>
  <button type="button" data-atlas="in" aria-label="지도 확대">+</button>`
  const title=field.closest('.dialog')?.querySelector('#modalTitle')
  if(title){
    const heading=document.createElement('div')
    heading.className='atlas-heading'
    title.style.margin='0'
    title.before(heading)
    heading.append(title,controls)
  }else field.before(controls)
  return controls
}

function enableAtlas(svg,p,navigation,newPin){
  if(svg.viewBox.baseVal.width!==world||svg.classList.contains('atlas'))return
  const plot=svg.closest('.chart-plot')??svg
  const field=svg.closest('.chart-field')??plot
  svg.classList.add('atlas')
  plot.classList.add('atlas')
  plot.style.touchAction='none'
  plot.style.overflow='hidden'
  const controls=toolbar(field)
  const [global,home,out,into]=controls.querySelectorAll('button')
  const scale=controls.querySelector('span')
  const camera=cameraFor(svg.closest('#sheet'),p)
  // The initial label side was chosen for the entire planet. Re-evaluate it
  // around the local field, retaining each marker's original clearance.
  const anchors=[...svg.querySelectorAll('.chart-region,.chart-target')]
  const labels=[...field.querySelectorAll('.chart-tag')].map(tag=>{
    const {left,right,top}=tag.style
    const end=world*(left?parseFloat(left):100-parseFloat(right))/100
    const mark=anchors.find(el=>el.querySelector('title')?.textContent.startsWith(tag.textContent+' '))
    const x=mark?.cx?.baseVal.value??mark?.transform?.baseVal[0]?.matrix.e??end
    return {tag,x,z:world*parseFloat(top)/100,gap:Math.abs(end-x)}
  })
  // Keep labels, buttons and the pilot legible without enlarging physical areas.
  const marks=[...svg.querySelectorAll('.chart-target,.survey-pin,.chart-field-point,:scope > g:has(> circle[r="2.8"])')]
    .map(g=>({g,position:g.getAttribute('transform')}))
  for(const path of svg.querySelectorAll(':scope > path'))path.setAttribute('vector-effect','non-scaling-stroke')
  const limit=(size)=>clamp(size,world,closest)
  const edge=(n,size)=>clamp(n,world-size)
  const homeX=edge(p.x-local/2,local),homeZ=edge(p.z-local/2,local)
  const cursor=navigation?.cursor
  // Pins address whole cells. A cell straddling a fractional view edge is still visible.
  const outside=()=>cursor&&(cursor.x<Math.floor(camera.x)||cursor.x>=camera.x+camera.size||
    cursor.z<Math.floor(camera.z)||cursor.z>=camera.z+camera.size)
  function show(left,top,size){
    const x=edge(left,size),z=edge(top,size)
    Object.assign(camera,{x,z,size})
    // After a pan or zoom Enter must never place a pin outside the visible map.
    if(outside()){
      cursor.x=Math.floor(x+size/2)
      cursor.z=Math.floor(z+size/2)
      navigation.move()
    }
    svg.setAttribute('viewBox',`${x} ${z} ${size} ${size}`)
    plot.style.setProperty('--atlas-x',100*x/world+'%')
    plot.style.setProperty('--atlas-z',100*z/world+'%')
    plot.style.setProperty('--atlas-zoom',world/size)
    for(const label of labels){
      const u=(label.x-x)/size,v=(label.z-z)/size
      const gap=label.gap/size
      const right=u>=.5 ? u+gap<=.78 : 1-u+gap>.78
      const inset=(right?u:1-u)+gap
      label.tag.hidden=size>340||u<0||u>1||inset>.78||v<.04||v>.96
      if(label.tag.hidden)continue
      label.tag.style.left=right?100*inset+'%':''
      label.tag.style.right=right?'':100*inset+'%'
      label.tag.style.top=100*v+'%'
    }
    global.setAttribute('aria-pressed',size===world)
    home.setAttribute('aria-pressed',size===local&&x===homeX&&z===homeZ)
    if(svg.dataset.atlasSize===String(size))return
    svg.dataset.atlasSize=size
    scale.textContent=Math.round(size)+' m'
    into.disabled=size===closest
    out.disabled=size===world
    for(const {g,position} of marks){
      const factor=size/local*(g.matches('.chart-target')&&size>500 ? .68 : 1)
      g.setAttribute('transform',position+' scale('+factor+')')
    }
  }
  function zoom(size){
    const step=(camera.size-limit(size))/2
    show(camera.x+step,camera.z+step,limit(size))
  }
  global.onclick=()=>show(0,0,world)
  home.onclick=()=>show(homeX,homeZ,local)
  out.onclick=()=>zoom(camera.size*2)
  into.onclick=()=>zoom(camera.size/2)
  // Reveal a newly selected remote site but preserve the view on redraw or refocus.
  if(newPin&&outside())show(cursor.x-camera.size/2,cursor.z-camera.size/2,camera.size)
  else show(camera.x,camera.z,camera.size)
  if(cursor)plot.addEventListener('keydown',e=>{
    if(!e.code.startsWith('Arrow')||!e.defaultPrevented)return
    const {x,z}=cursor,{size}=camera
    if(Math.abs(x-camera.x-size/2)>size*.46||Math.abs(z-camera.z-size/2)>size*.46)
      show(x-size/2,z-size/2,size)
  })

  // Keep the point under the wheel or the midpoint of a pinch stationary.
  function move(from,to,ratio){
    const m=svg.getScreenCTM()
    if(!m)return
    const size=limit(camera.size*ratio),r=size/camera.size
    show(camera.x*r+((from.x-m.e)-(to.x-m.e)*r)/m.a,
         camera.z*r+((from.y-m.f)-(to.y-m.f)*r)/m.d,size)
  }
  plot.addEventListener('wheel',e=>{
    if(!e.deltaY)return
    e.preventDefault()
    move(e,e,Math.exp(e.deltaY*(e.deltaMode ? .05 : .002)))
  },{passive:false})

  const pointers=new Map()
  let dragged=false
  function gesture(){
    const [a,b=a]=pointers.values()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  plot.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return
    dragged=pointers.size>0
    pointers.set(e.pointerId,e)
    // Retain the actual route/site/pin child as the target of a tap.
    e.target.setPointerCapture(e.pointerId)
  })
  plot.addEventListener('pointermove',e=>{
    const start=pointers.get(e.pointerId)
    if(!start||!dragged&&Math.hypot(e.x-start.x,e.y-start.y)<5)return
    dragged=true
    const from=gesture()
    pointers.set(e.pointerId,e)
    const to=gesture()
    move(from,to,from.gap/to.gap)
  })
  const release=e=>pointers.delete(e.pointerId)
  for(const type of ['pointerup','pointercancel','lostpointercapture'])plot.addEventListener(type,release)
  plot.addEventListener('click',e=>{
    if(dragged&&(e.detail||e.pointerType)){
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },true)
}
