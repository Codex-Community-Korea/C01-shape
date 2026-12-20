import {Vector3} from 'three'
import {delta} from '../planet/terrain.mjs'
import {el,show} from './ui.mjs'
const point=new Vector3()
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))

// Find the closest free slot without measuring DOM geometry on every camera tick.
// A pin has a label above its anchor and a small diamond below it.
function place(x,y,half,above,below,boxes){
  const left=half+6,right=innerWidth-left,top=above+6,bottom=innerHeight-below-6
  const cx=clamp(x,left,right),cy=clamp(y,top,bottom)
  const free=(u,v)=>!boxes.some(b=>u+half>b.left&&u-half<b.right&&v+below>b.top&&v-above<b.bottom)
  if(free(cx,cy))return [cx,cy]
  let best=[cx,cy],score=Infinity
  const xs=[cx],ys=[cy]
  for(const b of boxes){
    xs.push(b.left-half,b.right+half)
    ys.push(b.top-below,b.bottom+above)
  }
  for(const u of xs){
    if(u<left||u>right)continue
    for(const v of ys){
      if(v<top||v>bottom)continue
      const d=(u-cx)**2+(v-cy)**2
      if(d<score&&free(u,v)){best=[u,v];score=d}
    }
  }
  return best
}

let observer,boxes=[],half=76,above=42
function observeHud(pin){
  const label=pin.querySelector('b'),toast=el('toast'),hud=el('hud')
  const blocked='#mission,#compass,#clock,#system,#cargo,#telemetry,#nearby,#tips,#suitHud,#stick,#tapkeys,#hotbar,#demoHud,#escortPrompt,#colonyTarget'
  const panels=new Set(document.querySelectorAll(blocked))
  observer=new ResizeObserver(()=>{
    if(hud.hidden)return
    const bounds=label.getBoundingClientRect()
    if(bounds.width){half=Math.ceil(bounds.width/2);above=Math.ceil(bounds.height)+17}
    boxes=[]
    const avoid=(left,top,right,bottom)=>boxes.push({left:left-5,top:top-5,right:right+5,bottom:bottom+5})
    for(const panel of panels){
      const b=panel.getBoundingClientRect()
      if(b.width&&b.height)avoid(b.left,b.top,b.right,b.bottom)
    }
    if(!toast.hidden){
      const {width,height}=toast.getBoundingClientRect()
      const [x,y]=place(innerWidth/2,Math.min(112,innerHeight*.22),width/2,height/2,height/2,boxes)
      toast.style.setProperty('--field-x',x+'px')
      toast.style.setProperty('--field-y',y+'px')
      avoid(x-width/2,y-height/2,x+width/2,y+height/2)
    }
    position(pin)
  })
  for(const node of [hud,label,toast,...panels])observer.observe(node)
  // The demo and normal hotbar are created lazily, in either order.
  new MutationObserver(records=>{
    for(const record of records){
      for(const node of record.removedNodes)if(panels.delete(node))observer.unobserve(node)
      for(const node of record.addedNodes)if(node.matches?.(blocked)){
        panels.add(node)
        observer.observe(node)
      }
    }
  }).observe(hud,{childList:true})
}
let targetX=0,targetY=0
function position(pin){
  const [x,y]=place(targetX,targetY,half,above,12,boxes)
  pin.style.left=Math.round(x)+'px'
  pin.style.top=Math.round(y)+'px'
}

export function pinpoint(camera,ground,player,item,label,heading){
  const pin=el('pin')
  if(!observer&&typeof ResizeObserver==='function')observeHud(pin)
  show('pin',!!item)
  if(!item)return
  const dx=delta(item.x-player.x),dz=delta(item.z-player.z)
  const x=player.x+dx,z=player.z+dz
  camera.updateMatrixWorld()
  point.set(x,ground.height(x,z)+.92,z).applyMatrix4(camera.matrixWorldInverse)
  const angle=Math.atan2(dx,-dz)-heading
  const behind=point.z>=-camera.near||Math.cos(angle)<-.35
  if(!behind)point.applyMatrix4(camera.projectionMatrix)
  let nx=point.x,ny=point.y
  if(behind){
    nx=Math.sin(angle)*.78
    ny=-.41
    if(Math.abs(nx)<.20)nx=nx<0?-.29:.29
  }
  const bottom=innerHeight*(document.body.classList.contains('touch')?.61:.72)
  targetX=(1+nx)*innerWidth*.5
  targetY=clamp((1-ny)*innerHeight*.5,Math.min(138,innerHeight*.32),bottom)
  const metric=Math.hypot(dx,dz)
  const name=pin.querySelector('b')
  const caption=(behind?(nx<0?'↶ ':'↷ '):'')+label+'  '+metric.toFixed(metric<10?1:0)+' m'
  if(name.textContent!==caption)name.textContent=caption
  position(pin)
}
