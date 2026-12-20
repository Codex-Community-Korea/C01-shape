import {segmentPath} from './chart.mjs'
import {createGuidance} from './guidance.mjs'
import {supplyName} from './supplies.mjs'
import {distance} from './terrain.mjs'

// Awarded at the last stop of the expedition, not at each diamond.
const rewards={
  canyon:'티타늄 ×3 · 철 ×2',
  ice:'이리듐 ×2 · 얼음 ×3',
  meteor:'오로라이트 ×3 · 규사 결정 ×2'
}

function position(mark){
  // Atlas appends offsets and scale after the original world translation.
  const matrix=mark?.transform.baseVal[0]?.matrix
  if(matrix)return {x:matrix.e,z:matrix.f}
}

function preview(ground,p,trail,point){
  // A guide can clear its own pin on arrival. Never borrow the HUD instance.
  const nav=createGuidance(ground)
  const end=nav.pin(point)
  if(!end)return
  const guide=nav.guide(p,trail)
  if(!guide)return
  const direct=segmentPath(p,end)
  const meters=Math.ceil(distance(p,end))
  let road='',detail=guide.mode==='arrived'?'도착 범위':'탐사로 미연결'
  if(guide.mode==='trail'){
    detail='탐사로 '+Math.ceil(guide.meters)+' m'
    let last=p
    for(const next of guide.path){
      road+=segmentPath(last,next)
      last=next
    }
    road+=segmentPath(last,end)
  }
  return {direct,road,detail:detail+' · 직선 '+meters+' m'}
}

export function enableRoutePreview(svg,p,ground,state,targets=[]){
  const layout=svg.closest('.chart-layout'),field=svg.closest('.chart-field')
  if(ground.size!==1536||!layout||!field||field.querySelector('.route-preview'))return

  // Both copies of a seam use the same path. Keep marker and pin hit areas free.
  const layer=svg.querySelector(':scope > g[id^="atlas-ground-"]')??svg
  function line(kind,color,width,dash){
    const path=document.createElementNS(svg.namespaceURI,'path')
    path.setAttribute('class','route-preview-'+kind)
    path.setAttribute('fill','none')
    path.setAttribute('stroke',color)
    path.setAttribute('stroke-width',width)
    path.setAttribute('stroke-linecap','round')
    path.setAttribute('vector-effect','non-scaling-stroke')
    path.setAttribute('pointer-events','none')
    path.setAttribute('aria-hidden','true')
    if(dash)path.setAttribute('stroke-dasharray',dash)
    layer.insertBefore(path,layer.querySelector(':scope > .survey-stops,:scope > g[transform]'))
    return path
  }
  const direct=line('direct','#e3f4ff',1.7,'5 5')
  const road=line('trail','#5af6ff',3)
  const panel=document.createElement('div')
  panel.className='route-preview'
  panel.setAttribute('role','status')
  panel.setAttribute('aria-atomic','true')
  panel.style.cssText='position:absolute;inset-inline:5px;z-index:2;pointer-events:none;background:#061626ed;color:#edf7ff;border-left:3px solid #5af6ff;padding:5px 8px;font-size:clamp(11px,3.6cqw,13px);line-height:1.4;font-variant-numeric:tabular-nums'
  panel.innerHTML='<strong style="color:#8af6ed"></strong><div></div><div style="color:#ffda96"></div>'
  panel.hidden=true
  field.append(panel)

  let hovered,focused,shown
  function render(){
    const entry=hovered??focused
    if(entry===shown)return
    shown=entry
    panel.hidden=true
    direct.removeAttribute('d')
    road.removeAttribute('d')
    if(!entry)return
    const route=entry.route??=preview(ground,p,state.trail,entry.point)
    if(!route)return
    direct.setAttribute('d',route.direct)
    if(route.road)road.setAttribute('d',route.road)
    const box=field.getBoundingClientRect()
    const mark=entry.mark?.getBoundingClientRect()
    const below=mark&&mark.top+mark.height/2<box.top+box.height/2
    panel.style.top=below?'auto':'5px'
    panel.style.bottom=below?'5px':'auto'
    const [heading,length,extra]=panel.children
    heading.textContent='미리보기 · '+entry.name
    length.textContent=route.detail
    extra.textContent=entry.extra
    panel.hidden=false
  }
  function link(point,name,extra,mark,...controls){
    if(!point)return
    const entry={point,name,extra,mark}
    for(const node of [mark,...controls]){
      if(!node)continue
      node.addEventListener('pointerenter',e=>{
        if(e.pointerType==='touch'||e.buttons)return
        hovered=entry
        render()
      })
      node.addEventListener('pointerleave',()=>{
        if(hovered===entry){hovered=null;render()}
      })
      node.addEventListener('focus',()=>{
        focused=entry
        hovered=null
        render()
      })
      node.addEventListener('blur',()=>{
        if(focused===entry){focused=null;render()}
      })
      if(node===document.activeElement)focused=entry
    }
  }

  // Bind only destinations that the open map has disclosed.
  for(const t of targets){
    const reward=supplyName(t.id)
    link(t,t.name,reward?'조사 완료 보상 · '+reward:'',
      svg.querySelector('[data-field="'+t.id+'"]'),layout.querySelector('[data-site="'+t.id+'"]'))
  }
  for(const mark of svg.querySelectorAll('.chart-target[data-route]')){
    const id=mark.dataset.route
    const button=layout.querySelector('[data-act="route-'+id+'"]')
    const name=button?.querySelector('b')?.textContent??mark.querySelector('title')?.textContent
    link(position(mark),name,rewards[id]?'완주 보상 · '+rewards[id]:'',
      mark,button,field.querySelector('.chart-tag[data-route="'+id+'"]'))
  }
  const stops=layout.querySelectorAll('.survey-destinations button')
  svg.querySelectorAll('.survey-stops > g[transform]').forEach((mark,index)=>{
    const button=stops[index]
    if(button)link(position(mark),button.querySelector('b').textContent,
      button.querySelector('span').textContent,mark,button)
  })
  const pin=svg.querySelector('.survey-pin')
  if(pin)link(position(pin),'탐사 핀','',pin)
  render()
}
