import {suitMax,suitWarning} from '../surface/suit.mjs'
import {toast} from './ui.mjs'
import './suit.css'

const gauges=[
  {key:'health',label:'체력',item:'kit',name:'응급 키트',hotkey:'H',touch:'키트'},
  {key:'oxygen',label:'산소',item:'oxygen',name:'비상 산소',hotkey:'O',touch:'비상'},
  {key:'jet',label:'추진팩',hotkey:'Space',touch:'점프 꾹'}
]

export function createSuitHud(suit){
  const parent=globalThis.document?.getElementById?.('hud')
  if(!parent?.append)return {update(){},destroy(){}}
  const panel=document.createElement('aside')
  panel.id='suitHud'
  panel.hidden=true
  panel.setAttribute('aria-label','우주복 상태와 비상 보급품')
  const cells=gauges.map(({key,label,item,name,hotkey,touch})=>{
    const cell=document.createElement(item?'button':'div')
    cell.dataset.gauge=key
    cell.innerHTML=`
      <span class="suit-label">${label}<span><kbd>${hotkey}</kbd><span class="suit-touch">${touch}</span><small></small></span></span>
      <span class="suit-value"><b></b> / ${suitMax}<i aria-hidden="true"></i></span>
      <span class="suit-track" aria-hidden="true"><i></i></span>`
    const number=cell.querySelector('b'),count=cell.querySelector('small')
    const fill=cell.querySelector('.suit-track i')
    if(item){
      cell.type='button'
      cell.setAttribute('aria-keyshortcuts',hotkey)
      cell.addEventListener('pointerdown',event=>event.preventDefault())
      cell.addEventListener('click',()=>{
        cell.blur()
        if(panel.hidden||parent.hidden||document.hidden||document.getElementById('sheet')?.hidden===false)return
        toast(suit.use(item).message)
        update(true)
      })
    }
    panel.append(cell)
    let previous
    return state=>{
      const value=state[key],low=value<suitWarning
      const shown=value>0?Math.max(1,Math.floor(value)):0
      const stock=item?state.items[item]:0
      const active=key==='jet'&&state.thrusting
      const station=state.source==='기체'||state.source==='보급소'
      const charging=value<suitMax&&(key==='jet'?state.chargingJet:key==='oxygen'?state.source:station)
      const status=active?'추진 중':charging?(key==='jet'?'충전 중':state.source+' 충전'):''
      const stamp=shown+'/'+stock+'/'+status
      if(stamp===previous)return
      previous=stamp
      number.textContent=shown
      fill.style.transform='scaleX('+shown/suitMax+')'
      cell.classList.toggle('suit-low',low)
      cell.classList.toggle('suit-charging',!!charging&&!low)
      cell.classList.toggle('suit-active',active)
      if(item){
        count.textContent='×'+stock
        cell.disabled=!stock||value>=suitMax
      }
      const action=item?hotkey+' '+name+' 사용 · '+stock+'개 보유':'점프 후 Space를 길게 눌러 추진'
      cell.title=label+' '+shown+'/'+suitMax+(low?' 부족':'')+(status?' · '+status:'')+' · '+action
      cell.setAttribute('aria-label',cell.title)
    }
  })
  parent.append(panel)

  // Wrapped objective and inventory lines can change independently of viewport size.
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
    for(const {target,contentRect} of entries){
      panel.style.setProperty('--suit-'+target.id,Math.ceil(contentRect.height)+'px')
    }
  }):null
  for(const id of ['mission','cargo']){
    const element=document.getElementById(id)
    if(element)observer?.observe(element)
  }
  function update(visible){
    if(panel.hidden===visible)panel.hidden=!visible
    if(visible)for(const paint of cells)paint(suit.state)
  }
  function destroy(){
    observer?.disconnect()
    panel.remove()
  }
  return {update,destroy}
}
