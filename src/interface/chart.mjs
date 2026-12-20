import {enableRoutePreview} from '../planet/route-preview.mjs'
import {fieldTitle,fieldLine} from '../planet/field-radio.mjs'
import {addSurveyOverlay} from '../planet/survey-overlay.mjs'
import {enableAtlas} from '../planet/atlas.mjs'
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
const locationCell=n=>SIZE===1536?Math.floor(wrap(n)):Math.round(n)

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

// The selected district keeps its identity when its next observation moves.
const sitePin=t=>SIZE===1536?{siteId:t.id,name:t.name,x:t.x,y:t.y,z:t.z}:{x:t.x,z:t.z}
const selectedSite=(pin,t)=>SIZE===1536?pin?.siteId===t.id:
  !!pin&&pin.x===Math.floor(t.x)&&pin.z===Math.floor(t.z)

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
  const atCell=point=>point&&cursor.x===Math.floor(wrap(point.x))&&cursor.z===Math.floor(wrap(point.z))
  const atPin=()=>atCell(pin)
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
    if(!e.detail&&!e.pointerType&&e.target===plot){
      if(atPin())return onPin(null)
      const site=SIZE===1536&&fieldTargets.find(atCell)
      return onPin(site?sitePin(site):{x:cursor.x,z:cursor.z})
    }
    const matrix=svg.getScreenCTM()
    if(!matrix)return
    const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    if(SIZE===1536)return onPin({x:wrap(Math.floor(q.x)),z:wrap(Math.floor(q.y))})
    if(q.x>=0&&q.x<SIZE&&q.y>=0&&q.y<SIZE)onPin({x:Math.floor(q.x),z:Math.floor(q.y)})
  })
  el('sheet').querySelector('.chart-pin-clear')?.addEventListener('click',()=>onPin(null))
  for(const t of fieldTargets){
    const button=el('sheet').querySelector('[data-site="'+t.id+'"]')
    button.addEventListener('click',()=>onPin(selectedSite(pin,t)?null:sitePin(t)))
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
    const picked=selectedSite(pin,t)
    return `<li><button type="button" data-site="${t.id}" aria-pressed="${!!picked}" ${onPin?'':'disabled'}>
      <b>${t.name} <small>${t.step}/${t.total}</small></b>
      <strong>${picked?'핀 해제':meters(p,t)}</strong><span>${fieldTitle(t.id)} · ${t.hint}${outer?' · '+supplyName(t.id):''}</span></button></li>`
  }).join('')
  const archive=records.map(r=>{
    const supply=outer?' · '+supplyName(r.id)+(paid.includes(r.id)?' 지급':' 수령 대기'):''
    return `<p><strong>✓ ${r.name} · ${fieldTitle(r.id)}</strong>　${r.record}${supply}</p>`
  }).join('')
  const lumi=outer&&records.length===7&&paid.includes('archive')?'<p>루미 · '+fieldLine(null,'archive')+'</p>':''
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
  const stopTop=layout.querySelector('.survey-destinations ul')?.scrollTop
  const active=document.activeElement??document.body
  const selector=active.dataset.stop?'[data-stop="'+active.dataset.stop+'"]':
    active.dataset.site?'[data-site="'+active.dataset.site+'"]':
    active.dataset.act?'[data-act="'+active.dataset.act+'"]':
    active.dataset.atlas?'[data-atlas="'+active.dataset.atlas+'"]':
    active.matches('.chart-plot,.chart-pin-clear')?'.chart-plot':
    active.matches('.chart-info')?'.chart-info':active===layout?'.chart-layout':null
  return ()=>{
    const next=sheet.querySelector('.chart-layout')
    next.scrollTop=top
    next.querySelector('.chart-info').scrollTop=infoTop
    const stops=next.querySelector('.survey-destinations ul')
    if(stops&&stopTop!=null)stops.scrollTop=stopTop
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
    const seen=new Set([...fieldTargets,...records].map(t=>t.id))
    if(SIZE===1536&&!hint)hint=districtSignal(p,id=>seen.has(id))
    const animals=Array.isArray(natureState)?natureState:natureState?.animals??(natureState?.anchor?[natureState]:[])
    const observed=animals.filter(a=>a.observed).length
    const record=animals.length>1?'관찰 기록 · '+observed+' / '+animals.length+'종':observed?'관찰 기록 · 두 겹의 허물':''
    const labels=animals.map((a,i)=>'<span class="'+(a.observed?'observed':'')+'">'+(i+1)+' '+a.name+(a.observed?' ✓':'')+'</span>').join('')
    const notes=animals.filter(a=>a.observed&&a.detail).map(a=>'<div><strong>'+a.name+(a.clue?' · '+a.clue:'')+'</strong>　'+a.detail+'</div>').join('')
    const current=regionAt(p).name
    const markers=pin?[p,pin,...relays]:[p,...relays]
    const tags=regions.map(r=>tag(r,r.color,r.radius+4,markers)).join('')+routeTargets.map(t=>tag(t,tint(t),12,markers,true)).join('')
    const measured=(trip.survey.state.coverage?.percent??0).toFixed(1)
    const length=trip.survey.state.meters
    const route=`<strong>측량 ${measured}%</strong><span>경로 ${trail.length}점${Number.isFinite(length)?' · '+Math.round(length)+'m':''}</span><span>보급소 ${posts.length}개</span><span>표본 ${trip.collected}개</span>`
    const pinInfo=pin?'<span class="chart-pin-label"></span><button type="button" class="chart-pin-clear">핀 해제</button>':'<span class="chart-help">지도 클릭·터치로 탐사 핀 지정</span>'
    const recordLabel=trip.survey.state.full?'기록 공간 확보':recording?'경로 기록 정지':'경로 기록 시작'
    const options=button('record',recordLabel,'Y')+(!trip.riding?button('base','기지 건설','B')+button('maintenance','기체 정비','M'):'')+button('recover','착륙지로 복귀','조종사와 로버')+button('close','돌아가기','Esc')
    const body=`<div class="chart-layout" tabindex="0" aria-label="탐사 지도와 관찰 기록">
      <div class="chart-map">
        <div class="chart-position">현재 위치 <strong>${current}</strong><b>${locationCell(p.x)} E / ${locationCell(p.z)} S</b></div>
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
        <p>로버로 파란 원에 접근해 멈춘 뒤 ${document.body.classList.contains('touch')?'시추 버튼을 누르세요':'E로 시추하세요'}. 시료는 착륙지에 반납하면 자원으로 바뀝니다.</p>
        ${record?'<h3>'+record+'</h3>':''}
        ${animals.length>1?'<div class="chart-species">'+labels+'</div><p>숫자 · 서식지　노랑 미관찰 / 민트 관찰</p>':''}
        ${notes?'<div class="chart-clues" aria-label="생물별 관찰 단서">'+notes+'</div>':''}
      </div>
    </div>`
    dialog('SURVEY   /   '+SIZE+' × '+SIZE+' M','탐사 지도',body,options,true)
    const svg=el('chart')
    if(pin&&onPin){
      const label=el('chart-guide').querySelector('.chart-pin-label')
      const viaTrail=!pinnedRoute&&guide?.mode==='trail'
      const where=Math.floor(pin.x)+' E / '+Math.floor(pin.z)+' S'
      const length=Math.ceil(viaTrail?guide.meters:distance(p,pin))+' m'
      const priority=pinnedRoute?' · 원정 우선':''
      if(SIZE===1536){
        const name=fieldTargets.find(t=>t.id===pin.siteId)?.name||pin.name||'탐사 핀'
        label.textContent=name+' · '+where+' · '+(viaTrail?'탐사로 ':'직선 ')+length+priority
      }else label.textContent=(viaTrail?'탐사로 ':'탐사 핀 ')+where+' · '+length+priority
    }
    // The expanded atlas owns its clickable landing and resupply markers.
    const mapState=SIZE===1536?{...trip.survey.state,posts:[]}:trip.survey.state
    paint(svg,p,mapState,natureState?.anchor,{
      ship:SIZE===1536?null:{x:144,z:144},rover:trip.riding?p:trip.park,sites,animals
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
    if(SIZE===1536){
      const stops=addSurveyOverlay(svg,p,ground,trip.survey.state,seen,onPin,pin)
      enableAtlas(svg,p,onPin,navigation,newPin)
      enableRoutePreview(svg,p,ground,trip.survey.state,fieldTargets,stops,pin)
    }
    restoreView?.()
  }
}
