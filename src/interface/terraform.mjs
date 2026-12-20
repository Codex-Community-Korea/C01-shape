import {button,dialog,el} from './ui.mjs'

const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const percent=value=>!Number.isFinite(value)||value<=0?0:value>=1?100:Math.min(99,Math.floor(value*100+1e-8))

// A cutaway of the current outpost, drawn only when the construction panel opens.
function landscape({n,night,terra:t}){
  const wet=t?.water>.45,trees=t?.life>.45,blue=t?.air>.6
  const sky=night?['#132035','#554883']:blue?['#297cb0','#acebe4']:['#8b4858','#ffba78']
  const sand=night?'#35304b':trees?'#408065':'#ae5140'
  const lights=night?'#ffce77':'#a5f1f4'
  const skyline=night?
    '<path fill="#ecfcff" d="M45 16h2v2h-2zM124 29h2v2h-2zM98 7h1v1h-1zM177 9h2v2h-2zM321 19h1v1h-1zM233 31h1v1h-1zM353 27h2v2h-2z"/>':''
  const city=t?.homes?'<path fill="#52687c" d="M150 79v-31l7-8h15l6 7v32zm-28 0V59l6-8h14l7 6v22z"/><path stroke="'+lights+'" stroke-width="3" d="M157 50h14m-14 8h14m-42 3h13"/>':''
  const foliage=trees?[24,96,117,279,351,365].map((x,i)=>
    `<g transform="translate(${x} ${82+i%3*4}) scale(${.7+(i%4)*.23})">
      <path stroke="#203435" stroke-width="2" d="M0 0v-19M0-8l-7-8m7 4 7-7"/>
      <path fill="#20796b" d="M0-34l10 13-6 9-12-1-4-10z"/><path fill="#83d99f" d="M0-34l3 7-10 8-5-4z"/>
    </g>`).join(''):''
  const trail=t?.comet!=null&&t.comet<1?
    `<g transform="translate(${170-110*t.comet} ${4+42*t.comet})"><path fill="#91f8ff" d="M0 0l80-28-78 32z"/><circle r="3" fill="#fff"/></g>`:''
  return `<svg class="terra-view" viewBox="0 0 384 116" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="terraSky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
    <path fill="url(#terraSky)" d="M0 0h384v116H0z"/>
    ${skyline}
    <circle cx="286" cy="40" r="28" fill="${night?'#b8c8fb':'#ffe2aa'}"/>
    <ellipse cx="286" cy="39" rx="54" ry="4" transform="rotate(-15 286 39)" fill="none" stroke="#fff6de" stroke-width="2" opacity=".66"/>
    ${trail}
    <path fill="${night?'#332e58':'#9a5262'}" d="M0 36l31 7 21 18 47-21 12 6 26-10 30 24 29-7 14 6 18-15 16 14 33 5 57-27 14 5 36-20v85H0z"/>
    <path fill="${sand}" d="M0 48l61 20 47-13 51 17 37-8 39 5 52-4 53-18 44-4v73H0z"/>
    <path fill="#1d263d" opacity=".46" d="M0 88l101-14 67 7 41-8 74 9 58-16 43-3v27H0z"/>
    ${city}${foliage}
    <path fill="#1c2b3d" d="M0 82l61-4 68 5 85-6 77 4 93-1v36H0z"/>
    <path fill="${wet?'#3b939e':sand}" d="M0 92l52-5 75 2 36 9 84-7 44-1 93-6v32H0z"/>
    <path fill="#081a2b" d="M0 92l66 17 38-3 45 5 89-9 56 1 62-7 28-5v25H0z"/>
    ${n>=1?`<g stroke="#c1dce7" stroke-width="2">
      <path d="M64 85V69m35 17V69"/><path fill="#254770" d="M35 75l11-20h65l-9 20z"/>
      <path stroke-width="1" stroke="#8ac6e9" d="M62 55L52 75m26-20-9 20m25-20-9 20M41 65h65"/>
    </g>`:''}
    <path fill="#c4d0d3" d="M186 82V60l10-13h28l15 15v20z"/>
    <path fill="#53738a" d="M186 65h53v16h-53zm38-18 15 15h-17z"/>
    <path stroke="#1c3346" stroke-width="3" d="M207 47V22m0 12h15m-21 5h12"/>
    <circle cx="207" cy="22" r="2.5" fill="#ff8748"/>
    <path stroke="${lights}" stroke-width="5" d="M192 69h10m5 0h10"/>
    ${n>=2?`<path fill="#c2cfda" d="M123 85V66l9-8h35l10 8v19z"/><path fill="#2e4559" d="M123 68h54v17h-54z"/>
      <path stroke="${lights}" stroke-width="5" d="M128 74h10m5 0h10m5 0h11"/>`:''}
    ${n>=3?`<g fill="#277971" stroke="#a2f5df" stroke-width="2">
      <path d="M248 83a35 29 0 0 1 70 0z"/><path fill="none" d="M266 83q3-52 17-24 14-28 17 24m-46-13h58M283 54v29"/>
    </g><path stroke="#526b70" stroke-width="5" d="M245 85h76"/>`:''}
    <path fill="${lights}" opacity=".7" d="M89 95h31v1H89zm114 2h18v1h-18zm61-6h41v1h-41z"/>
  </svg>`
}

function gauge(label,value){
  const n=percent(value)
  return `<div><span>${label}</span><b>${n}%</b><i aria-hidden="true" style="--fill:${n}%"></i></div>`
}

function production(t){
  const due=t.harvestIn==null?(t.food>=99?'식량 보관 한도':'생산 중지'):
    t.harvestIn>0?(t.powered===false?'보온 재배 ':'다음 수확 ')+Math.ceil(t.harvestIn)+'초':'수확 준비'
  const event=t.celebration!=null?'입주 기념 공연':t.arrival!=null?'이주 '+percent(t.arrival)+'%':
    t.comet!=null&&t.comet<1?'혜성 접근 '+percent(t.comet)+'%':
    t.planted&&t.wetland<1?'수생원 복원 '+percent(t.wetland)+'%':
    t.breathable?'호흡 가능':t.rain>0?'비가 내리는 중':t.seeded?'파종 중':'파종 전'
  const facilities=['통신 기지',t.homes&&'돔 '+t.homes+'동',t.lab&&'연구소',t.factory&&'공장'].filter(Boolean)
  const beds=t.capacity?'이주민 '+t.settlers+' / '+t.capacity:'주거 돔 필요'
  const city=t.station?`<div class="terra-line"><strong>${beds}</strong><span>${facilities.join(' · ')}</span></div>`:''
  return `<div class="terra-line"><strong>테라포밍</strong><span>${event}</span></div>
    <div class="terra-bars">${gauge('대기',t.air)}${gauge('온도',t.warmth)}${gauge('물',t.water)}${gauge('생명',t.life)}</div>
    <div class="terra-line"><strong>작물 ${percent(t.crop)}%</strong><span>${t.wetland===1?'정화 +1 / 12초 · ':''}${due}</span></div>
    <div class="terra-stock">식량 <b>${t.food}</b>물 <b>${t.stockWater}</b>유리 <b>${t.glass}</b>목재 <b>${t.wood}</b></div>${city}`
}

function status(vm,tools){
  const t=vm.terra
  return `<div class="terra-panel">
    ${landscape(vm)}
    <div class="terra-stats">
      <div>잔여 전력<b>${Math.max(0,vm.power-(t?.utilities?.kw??0))} kW</b></div>
      <div>축전지<b>${percent(vm.reserve)}%</b></div>
      <div>주민<b>${vm.residents}명</b></div>
    </div>
    ${tools}
    ${t?`<div class="terra-bars">${gauge('관개',vm.water)}${gauge('녹화',vm.green)}</div>${production(t)}`:
      `<div class="terra-steps">${['태양광','거주동','온실'].map((name,i)=>
        `<span class="${i<vm.n?'built':i===vm.n&&vm.repaired?'next':''}">${i<vm.n?'✓':'0'+(i+1)} ${name}</span>`).join('')}</div>`}
  </div>`
}

function command({id,label,detail,disabled,primary,error,lines}){
  if(disabled){
    const short=lines?.find(item=>item.have<item.need)
    const reason=error?.startsWith('전력')?'전력 부족':short?short.label+' '+(short.need-short.have)+'개 부족':detail
    return `<button disabled data-act="${escape(id)}" title="${escape(error||detail)}">${escape(label)}<small>${escape(reason)}</small></button>`
  }
  return button(escape(id),escape(label),escape(detail),primary?'primary':'')
}

const items=['온실 수확','첫 파종','혜성 착수','첫 호흡','이주 도시']

// Reuse the mission area while reviewing a checkpoint. Let the normal task
// and the rover reclaim it as soon as the pilot goes exploring.
export function createGardenHud(){
  let hud,mission,panel,readout,skip,skipButton,shown,cinema=false
  function reset(){
    panel?.remove()
    skipButton?.remove()
    hud?.classList.remove('terra-breath')
    mission?.classList.remove('terra-review')
    hud=mission=panel=readout=skipButton=skip=shown=null
    cinema=false
  }
  function update(index,t,context={}){
    const breathing=t?.firstBreath>0
    const film=breathing||Number.isFinite(t?.shotTime)
    const visible=t&&(film||index&&!t.event&&!context.exploring)&&context.phase==='walking'&&
      !context.director&&!context.riding&&!context.busy
    if(!visible){
      if(panel)reset()
      return
    }
    if(!globalThis.document?.getElementById)return
    hud??=el('hud')
    if(!hud?.classList)return
    mission??=el('mission')
    if(!mission?.classList||!document.createElement)return
    if(!panel){
      panel=document.createElement('button')
      panel.className='terra-brief'
      panel.dataset.act='base'
      panel.setAttribute('aria-keyshortcuts','B')
      panel.innerHTML='<small></small><b><strong></strong><kbd>B 기지</kbd></b><span></span>'
      readout=panel.lastElementChild
      skipButton=document.createElement('button')
      skipButton.type='button'
      skipButton.className='terra-skip'
      skipButton.textContent='건너뛰기'
      skipButton.hidden=true
      skipButton.addEventListener('click',event=>{
        event.stopPropagation()
        skipButton.blur()
        skip?.()
      })
      mission.append(panel,skipButton)
      mission.classList.add('terra-review')
    }
    if(film!==cinema){
      cinema=film
      hud.classList.toggle('terra-breath',film)
    }
    skip=film&&typeof context.skip==='function'?context.skip:null
    if(skipButton.hidden!==!skip)skipButton.hidden=!skip
    const field=t.focusScene==='field'&&t.event
    const scene=breathing?4:field?field.kind:t.focusScene??index??0
    if(shown!==scene){
      shown=scene
      const title=field?field.title:scene==='festival'?'입주 기념 공연':scene==='reeds'?'호숫가 수생원':items[scene-1]??'기지 정원'
      panel.firstElementChild.textContent=field?'기상·탐사':index?'테라포밍　0'+(Number.isInteger(scene)?scene:index)+' / 05':'테라포밍'
      panel.querySelector('kbd').textContent=field&&!field.countered?'B 대응':'B 기지'
      panel.querySelector('strong').textContent=title
      panel.setAttribute('aria-label',title+' · 기지 건설 열기')
    }
    let text
    if(field)text=field.countered?'대응 완료':field.hint
    else if(scene==='festival')text='주민 10명 · 새 이웃을 환영합니다.'
    else if(scene==='reeds')text=t.wetland===1?'갈대가 12초마다 물 하나를 정화합니다.':'수생원 복원 '+percent(t.wetland)+'%'
    else if(breathing)text='이제 화성에서 숨을 쉴 수 있어요.'
    else if(!t.seeded)text=t.food>=2?'B · 파종기 설치':'식량 '+t.food+'/2 · '+(t.harvestIn??0)+'초 뒤 수확'
    else if(t.comet===null)text='B · 얼음 혜성 유도'
    else if(t.comet<1)text='착수까지 '+Math.ceil(18*(1-t.comet))+'초'
    else if(scene===3&&t.impact>0)text='호수 생성 · 물 +65%p'
    else if(t.arrival!=null)text=t.arrival<.26?'착륙까지 '+Math.ceil(3.68-14*t.arrival)+'초':
      t.arrival<.46?'해치 개방 · 계단 전개':t.arrival<.75?'이주민 '+t.incoming+'명 하선 중':'정착지로 이동 중'
    else if(t.settlers)text='주민 '+(3+t.settlers)+'명 · B 기지 보기'
    else if(scene===3&&!t.planted)text='호수 완성 · B 수생원 조성'
    else if(!t.breathable)text='대기 '+percent(t.air)+'% · 잠시 멈추세요'
    else text='호흡 가능 · B 기지 보기'
    if(readout.textContent!==text)readout.textContent=text
  }
  return {update,reset}
}

function previews(current){
  const buttons=items.map((name,i)=>
    `<button data-act="base-demo-${i+1}" aria-pressed="${current===i+1}"><b>${i+1}</b> ${name}</button>`)
  return `<div class="terra-demo" role="group" aria-label="테라포밍 시연"><strong>테라포밍 시연</strong>${buttons.join('')}</div>`
}

export function baseMenu(vm){
  const free=vm.unlimited===true
  const tag=free?'<span>자원 무제한 · 비용 없음</span>':''
  const costs=vm.materials.map(({label,have,need})=>
    `<div class="${!free&&have<need?'short':''}">${escape(label)}<b>${have} / ${need}</b></div>`).join('')
  const refining=vm.materials.some(material=>material.ore)
  const price=refining?'가공 후 보유 / 필요':'보유 / 필요'
  const caption=vm.terra&&costs?`<div class="terra-caption"><span>${escape(vm.actions[0]?.label)}</span><span>${free?'기본 비용':price}</span></div>`:''
  const goal=`<div class="terra-goal">
    <strong>${escape(vm.stage)}</strong>
    <h3>${escape(vm.headline)}</h3>
    <p>${escape(vm.hint)}</p>
    ${caption}
    ${costs?`<div class="terra-costs${refining?' refined':''}" aria-label="${price}">${costs}</div>`:''}
  </div>`
  const actions=vm.actions.map(command).join('')+button('close','돌아가기','Esc')
  const demo=vm.admin===true?previews(vm.checkpoint):''
  const links=[['operations','기상·탐사'],['utilities','설비·보급']].filter(([id])=>typeof vm[id]==='function')
  const tools=links.length?`<div class="terra-tools">${links.map(([id,label])=>
    `<button type="button" data-terra-tool="${id}">${label}</button>`).join('')}</div>`:''
  dialog('MARS　 /　 '+(vm.terra?'TERRAFORM':'OUTPOST'),'기지 건설'+tag,demo+goal+status(vm,tools),actions,true)
  if(!demo&&!tools)return
  // Keep Enter on the normal build action. A preview always restarts its scene.
  const sheet=el('sheet')
  sheet.querySelector('.actions button:not(:disabled)').focus({preventScroll:true})
  for(const [id] of links){
    sheet.querySelector('[data-terra-tool="'+id+'"]').addEventListener('click',event=>{
      event.stopPropagation()
      vm[id]()
    })
  }
  if(demo){
    sheet.querySelector('.terra-demo').addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.code)||event.altKey||event.metaKey||event.ctrlKey)return
      const buttons=Array.from(event.currentTarget.querySelectorAll('button'))
      const offset=event.code==='ArrowLeft'?-1:1
      buttons[(buttons.indexOf(event.target)+offset+buttons.length)%buttons.length].focus()
      event.preventDefault()
      event.stopPropagation()
    })
  }
}
