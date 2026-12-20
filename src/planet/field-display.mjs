import {fieldTitle} from './field-radio.mjs'
import {supplyName} from './supplies.mjs'

const finite=Number.isFinite
const clamp=n=>Math.min(1,Math.max(0,n))
const metres=n=>Math.abs(n).toFixed(1)+'m'
const angle=n=>Math.round(n)+'°'
const text=(node,value)=>{if(node.textContent!==value)node.textContent=value}

// The host renders the ordinary mission first. Keep the instrument inside
// its existing column so it cannot eat pointer events or displace tap keys.
function instrument(){
  function part(parent,style){
    const node=document.createElement('div')
    node.style.cssText=style
    parent?.append(node)
    return node
  }
  const root=part(null,'display:grid;width:100%;min-width:0;gap:4px;line-height:1.25')
  const reading=part(root,'color:#dcf8ff;font-variant-numeric:tabular-nums')
  const track=part(root,'position:relative;height:7px;border-radius:3px;background:#081828cc;box-shadow:0 0 0 1px #f0ffff45')
  track.setAttribute('role','meter')
  track.setAttribute('aria-valuemin','0')
  track.setAttribute('aria-valuemax','100')
  const band=part(track,'position:absolute;inset-block:0;border-radius:3px')
  const needle=part(track,'position:absolute;top:-2px;bottom:-2px;width:3px;transform:translateX(-50%);background:white;box-shadow:0 0 3px #102639')
  const row=part(root,'display:flex;flex-wrap:wrap;gap:2px 8px;justify-content:space-between')
  const action=part(row,'color:var(--aqua,#87ffe3);font-weight:750')
  const reward=part(row,'color:#ffd6a1')
  return {root,reading,track,band,needle,action,reward}
}

function gauge(view,state){
  const value=finite(state.meter)?clamp(state.meter):0
  const w=state.window
  const wind=finite(w?.min)&&finite(w?.max)&&w.min<w.max
  const ready=wind&&value>=w.min&&value<=w.max
  view.track.hidden=!wind&&!['hold','aim','drive'].includes(state.action)
  if(view.track.hidden)return false
  view.track.setAttribute('aria-label',wind?'돌풍 측정 구간':'조사 진행률')
  view.track.setAttribute('aria-valuenow',String(Math.round(value*100)))
  view.band.style.left=wind?clamp(w.min)*100+'%':'0%'
  view.band.style.width=(wind?clamp(w.max)-clamp(w.min):value)*100+'%'
  view.band.style.background=wind?(ready?'#80ffe0':'#ffad4d'):'var(--aqua,#87ffe3)'
  view.needle.hidden=!wind
  if(wind)view.needle.style.left=value*100+'%'
  return ready
}

function readout(state,p){
  const t=state.target
  const range=state.distance??state.range
  const height=state.heightDelta??(t.y-p?.y)
  const parts=[]
  if(finite(range))parts.push(metres(range))
  if(t.action==='aim'&&finite(state.turn)){
    if(finite(state.signal?.bearing))parts.push('수신 '+angle(state.signal.bearing))
    parts.push(Math.abs(state.turn)<.22?'정렬됨':(state.turn<0?'← ':'→ ')+angle(Math.abs(state.turn)*180/Math.PI))
  }else if(t.id==='sea'&&t.step===2&&finite(state.waterDelta)){
    parts.push('수위 '+(state.waterDelta<0?'위 ':'아래 ')+metres(state.waterDelta))
  }else if(t.id==='red'&&t.step>1&&finite(p?.speed)){
    parts.push(Math.floor(Math.abs(p.speed)*3.6)+' km/h')
  }else if(finite(state.bearing)&&range>5)parts.push('방위 '+angle(state.bearing))
  if(finite(height)&&Math.abs(height)>=.5)parts.push((height>0?'↑ ':'↓ ')+metres(height))
  return parts.join(' · ')
}

function instruction(state,p,riding,ready,touch){
  const t=state.target
  if((t.id==='red')!==!!riding)return (touch?'':'R ')+(riding?'하차':'탑승')
  if(state.needSpace)return '지도 → 기록 공간 확보'
  if(t.action==='mine')return touch?'채취 길게':'좌클릭 길게'
  if(t.action==='drive')return '28m · 15 km/h'
  if(!state.showKey)return '5m 이내 접근'
  const key=touch?'조사':'K'
  if(t.action==='wind')return ready?'지금 '+key:'밝은 구간에 '+key
  if(t.action==='jump')return p?.grounded===false&&p.y>=t.y+.75?'지금 '+key:(touch?'점프':'Space')+' + '+key
  if(t.action==='hold'||t.action==='aim')return key+' 길게'
  if(t.id==='red'&&Math.abs(p?.speed)>=1)return touch?'제동':'Space 제동'
  return key+' '+({echo:'음파',start:'기록',stop:'저장'}[t.action]??'측정')
}

let view
export function displayField(state,player,riding){
  if(!state?.near||!state.target)return
  const label=document.getElementById('missionNo')
  const title=document.getElementById('headline')
  const goals=document.getElementById('goals')
  if(!label||!title||!goals)return
  const t=state.target
  const touch=document.body.classList.contains('touch')
  const rec=label.textContent.includes('REC')?'● REC  ':''
  text(label,rec+t.name+'  '+t.step+'/'+t.total)
  text(title,fieldTitle(t.id))
  view??=instrument()
  const ready=gauge(view,state)
  text(view.reading,readout(state,player))
  text(view.action,instruction(state,player,riding,ready,touch))
  text(view.reward,supplyName(t.id))
  if(view.root.parentNode!==goals)goals.replaceChildren(view.root)
  // Invalidate the ordinary HUD's HTML cache so the same objective returns
  // immediately when the player leaves the survey site.
  delete goals.dataset.last
}
