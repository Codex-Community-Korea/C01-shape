import {el,button,dialog} from './ui.mjs'
import {mapPainter} from '../planet/chart.mjs'
import {SIZE,distance,wrap} from '../planet/terrain.mjs'
import {sites} from '../surface/expedition.mjs'
import {regions,regionAt} from '../surface/regions.mjs'

const actions={align:'정차·조준 후 Q',drill:'정차 후 Q 시추',pass:'1 m/s 넘겨 통과',collect:'정차 후 Q 회수'}
const colors={canyon:'#dbabff',ice:'#91dcff',meteor:'#ff9ecb'}
const shortcuts={canyon:1,ice:2,meteor:3}
const tint=t=>colors[t.id]??'#dbabff'
const meters=(p,t)=>Math.ceil(distance(p,t))+' m'

// Keep the habitat numbers as the only SVG text. Labels follow the map as it scales.
function tag(point,color,offset,p){
  const x=wrap(point.x),z=wrap(point.z)
  const left=x<SIZE*.48||x>SIZE*.73
  const edge=left?'right':'left'
  const inset=(left?SIZE-x:x)+offset
  const along=(left?SIZE-p.x:p.x)-inset
  if(Math.abs(p.z-z)<10&&along>-5&&along<64)return ''
  return `<span class="chart-tag" aria-hidden="true" style="color:${color};${edge}:${100*inset/SIZE}%;top:${100*z/SIZE}%">${point.name}</span>`
}

function landmarks(svg,targets,current,relays,pinnedRoute){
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
  svg.querySelector(':scope > :not(rect)').insertAdjacentHTML('beforebegin',areas+stations+marks)
}

function fieldNotes(p,targets,current,relays,pinnedRoute,riding){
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
    ${tools}`+
    `<h3>지역 효과</h3><ul>${effects}</ul>`
}

export function createChart(ground){
  const paint=mapPainter(ground)
  return function chart(p,trip,natureState,routeTargets=[],relays=[],pinnedRoute=null){
    const {trail,posts,recording}=trip.survey.state
    const animals=Array.isArray(natureState)?natureState:natureState?.animals??(natureState?.anchor?[natureState]:[])
    const observed=animals.filter(a=>a.observed).length
    const record=animals.length>1?'관찰 기록 · '+observed+' / '+animals.length+'종':observed?'관찰 기록 · 두 겹의 허물':''
    const labels=animals.map((a,i)=>'<span class="'+(a.observed?'observed':'')+'">'+(i+1)+' '+a.name+(a.observed?' ✓':'')+'</span>').join('')
    const notes=animals.filter(a=>a.observed&&a.detail).map(a=>'<div><strong>'+a.name+(a.clue?' · '+a.clue:'')+'</strong>　'+a.detail+'</div>').join('')
    const current=regionAt(p).name
    const tags=regions.map(r=>tag(r,r.color,r.radius+4,p)).join('')+routeTargets.map(t=>tag(t,tint(t),12,p)).join('')
    const route='경로 '+trail.length+'점 · 보급소 '+posts.length+'개 · 표본 '+trip.collected+'개'
    const options=button('record',recording?'경로 기록 정지':'경로 기록 시작','Y')+(!trip.riding?button('base','기지 건설','B')+button('maintenance','기체 정비','M'):'')+button('recover','착륙지로 복귀','조종사와 로버')+button('close','돌아가기','Esc')
    const body=`<div class="chart-layout" tabindex="0" aria-label="탐사 지도와 관찰 기록">
      <div class="chart-map">
        <div class="chart-position">현재 위치 <strong>${current}</strong><b>${Math.floor(p.x)} E / ${Math.floor(p.z)} S</b></div>
        <div class="chart-field">
          <svg id="chart" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="화성 지형도"></svg>${tags}
        </div>
        <div class="chart-log">${route}</div>
      </div>
      <div class="chart-info" tabindex="0" aria-label="탐사 정보">
        ${fieldNotes(p,routeTargets,current,relays,pinnedRoute,trip.riding)}
        <h3>지도 기호</h3>
        <div class="chart-key">
          <span>● 나</span><span style="color:#ffab76">△ 착륙선</span>
          <span style="color:#8bd5ff">■ 로버</span><span style="color:#81ffdf">+ 보급소</span>
        </div>
        <p>로버로 파란 원에 접근해 멈춘 뒤 E로 시추하세요. 시료는 착륙지에 반납하면 자원으로 바뀝니다.</p>
        ${record?'<h3>'+record+'</h3>':''}
        ${animals.length>1?'<div class="chart-species">'+labels+'</div><p>숫자 · 서식지　노랑 미관찰 / 민트 관찰</p>':''}
        ${notes?'<div class="chart-clues" tabindex="0" aria-label="생물별 관찰 단서">'+notes+'</div>':''}
      </div>
    </div>`
    dialog('SURVEY   /   '+SIZE+' × '+SIZE+' M','탐사 지도',body,options,true)
    const svg=el('chart')
    paint(svg,p,trip.survey.state,natureState?.anchor,{
      ship:{x:144,z:144},rover:trip.riding?p:trip.park,sites,animals
    })
    landmarks(svg,routeTargets,current,relays,pinnedRoute)
  }
}
