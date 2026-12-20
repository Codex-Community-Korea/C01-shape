import {button,dialog} from './ui.mjs'
import {recipe,labels,deposits,installations} from '../surface/economy.mjs'
import {plots} from '../surface/base.mjs'
import {distance} from '../planet/terrain.mjs'
import {suitWarning} from '../surface/suit.mjs'
import './lumi.css'

const eyes={
  curious:'M83 64v13 M117 60v17',
  happy:'M75 73q8-17 16 0 M109 73q8-17 16 0',
  concerned:'M76 70l12-7 M112 63l12 7'
}

function portrait(mood){
  return `<svg class="lumi-drone" viewBox="0 0 200 148" aria-hidden="true">
    <defs>
      <linearGradient id="lumi-shell" x2=".2" y2="1">
        <stop stop-color="#fffdf2"/><stop offset=".55" stop-color="#ddeaf4"/><stop offset="1" stop-color="#819ab4"/>
      </linearGradient>
      <linearGradient id="lumi-glass" x2=".35" y2="1">
        <stop stop-color="#35516b"/><stop offset=".56" stop-color="#081a2e"/><stop offset="1" stop-color="#102d41"/>
      </linearGradient>
      <linearGradient id="lumi-jet" x2="0" y2="1">
        <stop stop-color="#75fff1"/><stop offset="1" stop-color="#75fff1" stop-opacity="0"/>
      </linearGradient>
      <g id="lumi-wing">
        <path d="M21 76h25l-4 13H25z" fill="#405974"/>
        <path d="M25 87h17l-2 4H27z" fill="#a4fff7"/>
        <path d="M25 91h17l-3 22H28z" fill="url(#lumi-jet)"/>
        <path d="M57 56 20 50Q8 48 9 60l1 7q1 5 8 7l39 7z" fill="url(#lumi-shell)"/>
        <path d="m26 51-3 24 9 2 4-24z" fill="#f36235"/>
        <path d="m12 64 37 7v10l-32-7q-6-2-5-10" fill="#315978" opacity=".33"/>
        <rect x="43" y="51" width="20" height="37" rx="10" fill="#617b95"/>
      </g>
    </defs>
    <g fill="none" stroke="#7af3ea">
      <circle cx="100" cy="70" r="62" opacity=".14"/>
      <circle cx="100" cy="70" r="69" opacity=".28" stroke-dasharray="1 6"/>
      <path d="M19 22v10m-5-5h10m149 77v10m-5-5h10m-11-88v6m-3-3h6" opacity=".68"/>
      <ellipse cx="100" cy="132" rx="40" ry="6" opacity=".32"/>
    </g>
    <g class="lumi-float">
      <path d="M100 33V14" stroke="#a4bdd0" stroke-width="4"/>
      <circle cx="100" cy="13" r="6" fill="#ffd277" class="lumi-beacon"/>
      <use href="#lumi-wing"/><use href="#lumi-wing" transform="translate(200 0) scale(-1 1)"/>
      <path d="M79 103h42l-6 12H85z" fill="#536c87"/>
      <path d="M87 115h26l-5 18H92z" fill="url(#lumi-jet)"/>
      <path d="M87 115h26" stroke="#bafffa" stroke-width="4"/>
      <ellipse cx="100" cy="67" rx="51" ry="44" fill="url(#lumi-shell)"/>
      <rect x="52" y="37" width="96" height="63" rx="31" fill="#f76b3a"/>
      <rect x="56" y="41" width="88" height="55" rx="27" fill="url(#lumi-glass)"/>
      <path d="M66 56Q75 44 95 46" fill="none" stroke="#cceaff" stroke-width="3" opacity=".43" stroke-linecap="round"/>
      <path class="lumi-eyes" d="${eyes[mood]}" stroke="#88fff3" stroke-width="8" stroke-linecap="round" fill="none"/>
      <path d="${mood==='concerned'?'M95 84q5-6 10 0':'M95 81q5 6 10 0'}" stroke="#88fff3" stroke-width="3" stroke-linecap="round" fill="none"/>
    </g>
  </svg>`
}

function emergency(suit){
  if(!suit||suit.source==='기체'||suit.source==='보급소')return ''
  if(!suit.source&&suit.oxygen<suitWarning)return suit.items?.oxygen
    ? '산소가 부족해요. 제작과 가방에서 비상 산소를 사용하세요.'
    : '산소가 부족해요. 탐사 지도에서 착륙지로 복귀하세요.'
  if(suit.health<suitWarning){
    if(suit.items?.kit)return '체력이 낮아요. 제작과 가방에서 응급 키트를 사용하세요.'
    if(suit.items?.water)return '체력이 낮아요. 제작과 가방에서 물을 사용하세요.'
    return '체력이 낮아요. 탐사 지도에서 착륙지로 복귀하세요.'
  }
  return ''
}

function advice({economy:e,target,tracking},status,missing){
  const touch=document.body.classList.contains('touch')
  if(status.riding)return status.charge<20
    ? '로버 전력이 얼마 안 남았어요. 정차하고 보급소를 설치해 충전하세요.'
    : '탐사 지도에서 시료 위치를 확인하세요. 로버에서 내리면 광물을 채취할 수 있어요.'
  if(status.phase==='seated')return e.repaired
    ? (touch?'귀환 버튼을':'Enter를')+' 눌러 기체를 고르세요.'
    : (touch?'하선 버튼을':'F를')+' 눌러 내리세요. 제가 수리 재료를 찾아드릴게요.'
  if(status.grounded===false)return '착지한 다음 멈춰 주세요. 그래야 안전하게 작업할 수 있어요.'
  if(!tracking&&status.canGreet)return '다시 만났네요! 멈춘 뒤 '+(touch?'인사 버튼을 누르세요.':'L로 인사하세요.')
  if(!tracking&&status.pose==='reveal'&&!status.observed)return '지금이 관찰할 기회예요! 멈춘 뒤 '+(touch?'관찰 버튼을':'L을')+' 눌러 기록하세요.'
  if(target?.id==='construct')return '추천 부지를 비우고 기지 건설을 여세요.'
  if(target?.id==='install')return '주황색 발판에서 '+(touch?'장착 버튼을 누르세요.':'F로 부품을 장착하세요.')
  if(target?.id==='repair')return (target.near?'여기서 멈춘 뒤 ':'주황색 발판에서 ')+(touch?'수리 버튼을 누르세요.':'F로 기체를 수리하세요.')
  if(missing.length){
    const tip=!target?.near?'목표에서 2.8 m 안으로 다가가세요.':
      touch?'여기서 멈춰 채취하세요.':'조준하고 마우스 왼쪽 버튼을 길게 누르세요.'
    return missing.join(', ')+'가 더 필요해요. '+tip
  }
  if(installations(e)===1)return '부품을 하나 더 장착하면 드릴 Mk.III로 심층 광맥을 캘 수 있어요.'
  if(status.canBoard||target?.id==='dock')return '기체가 다시 날 수 있어요! 발판에서 '+(touch?'귀환을':'Enter를')+' 누르면 출격을 준비할 수 있어요.'
  return '기체 정비나 기지 건설에서 원하는 항목을 고르세요. 제가 부족한 재료를 찾아드릴게요.'
}

const icons={
  point:'M3 11 21 3l-8 18-2-8z',
  scan:'M20 8a9 9 0 1 1-4-4M17 12a5 5 0 1 1-5-5m0 5 9-9',
  maintenance:'M21 7a6 6 0 0 1-8 7L6 21a2 2 0 0 1-3-3l7-7a6 6 0 0 1 7-8l-4 4 4 4z',
  chart:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  base:'M2 19h20M4 19v-5a8 8 0 0 1 16 0v5M10 19v-6h4v6M12 6V2h4',
  workbench:'M5 20V8q0-3 4-3h6q4 0 4 3v12zM9 5V2h6v3M5 11h14M9 15h6'
}
function action(id,label,detail,cls){
  const icon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg>`
  return button(id,icon+label,detail,cls)
}

export function lumi(work,status){
  const {economy:e,target,tracking}=work
  const task=e.repaired?tracking:'repair'
  const unlimited=e.unlimited===true
  const bill=unlimited?{}:recipe(e,task)??{}
  const stage=Object.hasOwn(e.upgrades,task)?' '+(e.upgrades[task]+1)+'단계':''
  const missing=[]
  const materials=Object.keys({...bill,...e.bag}).filter(id=>Object.hasOwn(labels,id)).map(id=>{
    const n=Number.isSafeInteger(e.bag[id])?e.bag[id]:0
    const need=bill[id]
    if(n<need)missing.push(labels[id]+' '+(need-n)+'개')
    const state=need?(n>=need?'ready':'needed'):''
    return `<li class="${state}">${labels[id]}<b>${n}${need?'/'+need:''}</b></li>`
  }).join('')
  // For construction the work target points at the ramp, but Q points at the plot.
  const point=status.goal??(target?.id==='construct'?plots[tracking]:target)
  const range=point&&distance(status,point)
  const metric=Number.isFinite(range)?range.toFixed(range<10?1:0)+' m':''
  const goal=target?.kind&&!target.depth?target.label+' 채취':target?.label??labels[task]??'주변 탐사'
  const nearby=deposits.filter(item=>work.canMine(item.id)&&distance(status,item)<=14).length
  const warning=emergency(status.suit)
  const caution=warning||status.grounded===false||status.riding&&status.charge<20
  const mood=caution?'concerned':missing.length?'curious':'happy'
  const body=`<div class="lumi">
    <div class="lumi-guide" role="group" aria-label="루미 도움말">
      ${portrait(mood)}
      <div>
        <span>다음 목표</span>
        <div class="lumi-goal"><strong>${goal}</strong><b>${metric}</b></div>
        <p${warning?' class="lumi-warning"':''}>${warning||advice(work,status,missing)}</p>
      </div>
    </div>
    <div class="lumi-stock"><strong>${task?labels[task]+stage+' 재료':'보유 재료'}</strong>${unlimited?'자원 무제한':task?'보유 / 필요':''}</div>
    <ul class="lumi-bag">${materials}</ul>
  </div>`
  dialog('KITE 01　 /　 LUMI','루미 · 화성 탐사 지원',body,
    action('point','목표 안내','Q','primary')+action('scan','광물 탐색','14 m <span>'+nearby+'곳</span>')+
    action('maintenance','기체 정비','J')+action('chart','탐사 지도','N')+
    action('base','기지 건설','B')+action('workbench','제작과 가방','I')+button('close','닫기','Esc'),true)
}
