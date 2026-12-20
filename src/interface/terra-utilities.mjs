import {button,dialog} from './ui.mjs'

const text=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const percent=value=>value>=1?100:Math.min(99,Math.floor(Math.max(0,value||0)*100+1e-8))
const units={
  water:{name:'물 추출기',color:'#79d8ff',drawing:`
    <path d="M32 52V25l6-6h16l6 6v27z" fill="#88a2af"/>
    <path d="M36 50V30h20v20z" fill="#194d6b"/>
    <path d="M36 38q6-3 10 0t10 0v12H36z" fill="currentColor"/>
    <path d="M68 55V12h16v43zM65 16V9h22v7z" fill="#adc7d3"/>
    <path d="M73 17h7v38h-7z" fill="#37566c"/>
    <path d="M45 20v-7h22m17 25h15v18" stroke="#d4edf8" stroke-width="4" fill="none"/>
    <path d="M47 31c-10-7-3-10 0-15 3 5 10 8 0 15" fill="currentColor"/>`},
  oxygen:{name:'산소 발생기',color:'#75eed3',drawing:`
    <path d="M39 43V13h50v30" fill="none" stroke="#6989a3" stroke-width="4"/>
    ${[29,52,75].map((x,i)=>`<g transform="translate(${x} 0)">
      <rect x="7" y="9" width="6" height="9" fill="#c3d9df"/>
      <rect y="16" width="20" height="39" rx="8" fill="${i===1?'currentColor':'#a4bbc9'}"/>
      <path d="M0 25h20v18H0z" fill="#24576a"/><path d="M5 29h10v2H5zm0 5h7v2H5z" fill="currentColor"/>
    </g>`).join('')}
    <circle cx="102" cy="22" r="5" fill="none" stroke="currentColor" stroke-width="2"/>
    <circle cx="109" cy="11" r="2" fill="currentColor"/>`},
  refinery:{name:'연료 정제기',color:'#ffb86d',drawing:`
    <path d="M27 54V26h18v28zm28 0V10h15v44zm26 0V18h11v36z" fill="#afc2d1"/>
    <path d="M35 26V16h20m15 12h11m5 7h14v19" fill="none" stroke="#7191a7" stroke-width="4"/>
    <path d="M53 16h19v5H53zm0 10h19v4H53zm25-3h17v4H78zM27 33h18v10H27z" fill="currentColor"/>
    <path d="M42 55V40l7-6h24l6 6v15z" fill="#374b61"/>
    <path d="M61 51c-8 0-7-6 0-14 7 8 8 14 0 14" fill="currentColor"/>`}
}

function command({id,label,detail,primary,disabled,error}){
  if(disabled)return `<button disabled data-act="${text(id)}">${text(label)}<small>${text(error||detail)}</small></button>`
  return button(text(id),text(label),text(detail),primary?'primary':'')
}

const effects={water:'체력 +12',oxygen:'<kbd>O</kbd> 산소 +60',kit:'<kbd>H</kbd> 체력 +45'}
function supplies(packs,free){
  if(!packs?.length)return ''
  const cards=packs.map(({id,kind,label,have,detail,error,disabled})=>{
    const cost=free?'비용 없음':text(detail)
    return `<button type="button" data-act="${text(id)}"${disabled?' disabled':''}>
      <strong>${text(label)}<span>보유 ${text(have)}</span></strong>
      <span class="tu-effect">${effects[kind]}</span>
      <span class="tu-cost">${cost}</span>
      ${disabled?`<span class="tu-reason">${text(error||'담기 불가')}</span>`:'<b>1개 담기</b>'}
    </button>`
  }).join('')
  return `<section class="tu-packs" aria-label="우주복 보급">
    <h3>우주복 보급 <span>${free?'자원 무제한':'한 번에 1개 · 품목당 최대 99개'}</span></h3>
    <div>${cards}</div>
  </section>`
}

function condition(id,u,t,unlimited){
  if(!u[id])return '미설치'
  if(u.damaged===id)return '고장'
  if(u.paused[id])return '정지'
  if(u.running[id])return '가동 중'
  if(id==='water'&&u.stockWater>=99||id==='refinery'&&u.fuel>=99)return '저장 한도'
  if(id==='refinery'&&!unlimited&&u.stockWater<=(t.seeded?0:2))return t.seeded?'물 부족':'파종용 물 보호'
  if(!u.powered)return '전력 부족'
  return '대기'
}

function facility(id,vm){
  const {utilities:u,actions,plots,terra,unlimited}=vm
  const {name,color,drawing}=units[id]
  const site=plots[id],active=u.running[id],state=condition(id,u,terra,unlimited)
  const pct=percent(u.progress[id])
  const output={water:'물 +1',oxygen:'산소 +10초',refinery:unlimited?'연료 +1':'물 1 → 연료 1'}[id]
  const controls=actions.filter(a=>a.id.endsWith('-'+id))
  return `<section style="--tu-ink:${color}" class="${u.damaged===id?'tu-fault':active?'tu-on':''}">
    <svg viewBox="0 0 126 64" aria-hidden="true">
      <circle cx="64" cy="32" r="32" fill="currentColor" opacity=".08"/>
      <path fill="#172d3e" d="M0 42l16-9 10 5 20-9 38 13 22-9 20 4v27H0z"/>
      ${drawing}
      <path d="M19 53h88l6 6H13z" fill="#547183"/><path d="M24 54h9m57 0h10" stroke="currentColor" stroke-width="2"/>
    </svg>
    <div class="tu-unit">
      <strong>${name}<b>${state}</b></strong>
      <span>${output} / ${u.period[id]}초${u.priority===id?' · 우선':''}</span>
      <div><i style="width:${pct}%"></i></div>
      <small>${site.x} E · ${site.z} S <b>${pct}%</b></small>
    </div>
    <div class="tu-controls">${controls.map(command).join('')}</div>
  </section>`
}

export function utilityMenu(vm){
  const {utilities:u,actions,terra,reserve,unlimited,night,power,packs}=vm
  const common=actions.filter(a=>!Object.keys(units).some(id=>a.id.endsWith('-'+id)))
  const mode=u.priority?units[u.priority].name+' 우선 · 4초':'2초씩 자동 순환'
  const body=`<div id="terraUtilities">
    <div class="tu-grid">
      <span>잔여 전력<b>${Math.max(0,power-u.kw)} kW</b></span>
      <span>축전지<b>${percent(reserve)}%</b></span>
      <span>식량<b>${terra.food}</b></span>
      <span>물<b>${u.stockWater}</b></span>
      <span>연료<b>${u.fuel}</b></span>
      <span>산소 비축<b>${Math.floor(u.buffer*10+1e-8)/10}초</b></span>
    </div>
    ${supplies(packs,unlimited)}
    <div class="tu-bus"><b>${u.kw} / 1 kW</b> · ${mode}<span>산소 공급 10 m · ${u.supplying?'작동 중':'중지'}</span></div>
    <div class="tu-units">${Object.keys(units).map(id=>facility(id,vm)).join('')}</div>
    <div class="tu-foot">${unlimited?'자원 무제한 · 비용 없음':night?reserve>0?'야간 · 축전지 사용 중':'야간 · 축전지 방전':'주간 · 태양광 발전'}<span>${unlimited?'충전':'연료 1'} → 최대 +75 kJ</span></div>
  </div>`
  dialog('OUTPOST　 /　 LIFE SUPPORT','생명 유지 설비<span>원격 제어</span>',body,
    common.map(command).join('')+button('base','기지 건설')+button('close','닫기','Esc'),true)
}
