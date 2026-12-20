import {SIZE} from './terrain.mjs'
import {button,dialog,el,toast} from '../interface/ui.mjs'
import '../interface/planet-choice.css'

const outer=SIZE===1536
const marker='#starfall-ground:'
const ordinary=url=>!url.searchParams.has('test')&&!url.searchParams.has('demo')

// A same-file navigation changes terrain and save keys together. Consume the
// optional landing request before the trial module remembers its clean URL.
function takeRequest(){
  const url=new URL(location.href)
  if(!ordinary(url)||!url.hash.startsWith(marker))return false
  url.hash=url.hash.slice(marker.length)
  try{history.replaceState(history.state,'',url.href)}
  catch{location.hash=url.hash}
  return true
}
export const groundRequested=takeRequest()

// Keep the main menu's existing arrow-key grid and default action unchanged.
export function mountPlanetChoice(){
  if(el('planet-choice')||!ordinary(new URL(location.href)))return
  const trigger=document.createElement('button')
  trigger.id='planet-choice'
  trigger.type='button'
  trigger.dataset.act='planet-choice'
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.setAttribute('aria-label','행성 선택 · 현재 '+SIZE+' m')
  trigger.innerHTML='<span>행성</span><b>'+SIZE+' m</b><i aria-hidden="true"></i>'
  el('intro').append(trigger)
}

export function showPlanetChoice(){
  const rows=[[288,'착륙지 주변'],[1536,'미개척 화성']].map(([size,name])=>{
    const current=size===SIZE
    return '<button type="button" data-act="planet-switch" data-planet="'+size+'" aria-pressed="'+current+'" '+
      (current?'disabled':'')+'>'+name+'<small>'+size+' m'+(current?' · 현재':'')+'</small></button>'
  })
  dialog('MARS   /   '+SIZE+' M','행성 선택',
    '<p>행성마다 진행 기록이 따로 저장됩니다. 행성을 바꾸면 해당 행성의 제목 화면으로 이동합니다.</p>',
    rows.join('')+button('close','돌아가기','Esc'))
}

export function planetShortcut(){
  if(!ordinary(new URL(location.href)))return ''
  return outer?button('planet-ground','착륙지 주변 탐사','288 m · 기본 지도'):
    button('planet-ground','미개척 화성 탐사','1,536 m · 7개 권역')
}

export function switchPlanet(land=false){
  const url=new URL(location.href)
  if(!ordinary(url))return
  if(outer)url.searchParams.delete('planet')
  else url.searchParams.set('planet','1536')
  if(land)url.hash=marker+url.hash
  try{location.assign(url.href)}
  catch{toast('행성 전환에 실패했습니다. 이 파일을 다시 열어 주세요.')}
}
