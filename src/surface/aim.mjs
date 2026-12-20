import {Vector3} from 'three'
import {delta,distance} from '../planet/terrain.mjs'
import {reach} from './work.mjs'

const halfHeight={scrap:.33,dust:.31,iron:.4,quartz:.55,ice:.55}
const radius=.7, dragPixels=5

export function createAim(canvas,camera,ground,deposits){
  const point=new Vector3()
  const outline=document.createElement('div')
  outline.style.cssText='position:fixed;pointer-events:none;box-sizing:border-box;transform:translate(-50%,-50%);'+
    'border-radius:50%;border:1px solid #a5fff2;box-shadow:0 0 3px #07101b'
  outline.hidden=true
  const range=document.createElement('span')
  range.style.cssText='position:absolute;white-space:nowrap;transform:translate(-50%,-50%);'+
    'font:650 12px system-ui;padding:3px 7px;border-radius:3px;color:#a5fff2;background:#081625ed'
  range.hidden=true
  outline.append(range)
  canvas.after(outline)

  const cleanup=new AbortController()
  const on=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{capture,signal:cleanup.signal})
  let cursor=null,press=null,lastPilot=null,lastWork=null
  const primary=e=>e.isPrimary&&e.pointerType!=='touch'&&(!press||press.start.pointerId===e.pointerId)
  function clear(){
    cursor=press=lastPilot=lastWork=null
    outline.hidden=true
    range.hidden=true
  }
  function lock(p,work){
    const hit=pick(p,work,press.start)
    press.id=hit?.id
    press.wide=work.wide
    press.cancelled=!hit
  }
  on(canvas,'pointerdown',e=>{
    if(!primary(e)||e.button!==0)return
    cursor=e
    press={start:e}
    // Lock the original hit before any hand jitter or camera motion this frame.
    if(lastPilot)lock(lastPilot,lastWork)
  })
  on(canvas,'pointermove',e=>{
    if(!primary(e))return
    if(!press){
      // An interrupted gesture stays a camera drag until the button is released.
      cursor=e.buttons?null:e
      return
    }
    cursor=e
    if(!(e.buttons&1)){clear();return}
    const dx=e.clientX-press.start.clientX,dy=e.clientY-press.start.clientY
    // Let the existing camera drag take over after intentional movement.
    if(Math.hypot(dx,dy)>dragPixels)press.cancelled=true
    else if(press.id&&!press.cancelled)e.stopImmediatePropagation()
  },true)
  on(window,'pointerup',e=>{
    if(press?.start.pointerId!==e.pointerId)return
    cursor=e
    press=null
  },true)
  for(const type of ['pointerleave','pointercancel','lostpointercapture']){
    on(canvas,type,e=>{
      if(cursor?.pointerId===e.pointerId&&(type!=='lostpointercapture'||press))clear()
    })
  }
  on(window,'blur',clear)
  on(window,'resize',()=>{if(press)clear()})
  on(document,'visibilitychange',()=>{if(document.hidden)clear()})

  // Approximate each instanced pile with an ellipsoid. Use its projected
  // bounds both for picking and for the outline.
  function pick(p,work,at=cursor){
    const {left,top,width,height}=canvas.getBoundingClientRect()
    const {clientX,clientY}=at
    if(!width||!height||clientX<left||clientX>left+width||clientY<top||clientY>top+height)return null
    camera.updateMatrixWorld()
    const projection=camera.projectionMatrix.elements,axes=camera.matrixWorld.elements
    let best=null
    for(const node of deposits){
      if(distance(p,node)>reach||!work.canMine(node.id))continue
      const half=halfHeight[node.kind]??.48
      const x=p.x+delta(node.x-p.x),z=p.z+delta(node.z-p.z)
      point.set(x,ground.height(x,z)+half,z).applyMatrix4(camera.matrixWorldInverse)
      const depth=-point.z
      point.applyMatrix4(camera.projectionMatrix)
      if(depth<=0||point.z< -1||point.z>1)continue
      const cx=left+(1+point.x)*width/2,cy=top+(1-point.y)*height/2
      const scale=camera.isPerspectiveCamera ? .5/depth : .5
      const rx=width*projection[0]*radius*scale
      const ry=height*projection[5]*Math.hypot(half*axes[5],radius*axes[9])*scale
      const offset=((clientX-cx)/rx)**2+((clientY-cy)/ry)**2
      // Prefer a direct hit over a foreground edge. Favour the front pile on close calls.
      const score=offset+.04*depth
      if(offset<=1&&(!best||score<best.score))best={id:node.id,cx,cy,rx,ry,score}
    }
    return best
  }
  function read(p,work){
    lastPilot=p
    lastWork=work
    if(press&&!press.cancelled&&!press.id)lock(p,work)
    let hit=cursor&&!press?.cancelled?pick(p,work):null
    // A miss, drill change, depletion or leaving reach requires a fresh press.
    if(press&&(!hit||press.id!==hit.id||press.wide!==work.wide)){
      press.cancelled=true
      hit=null
    }
    outline.hidden=!hit
    range.hidden=true
    if(!hit)return {id:null,held:false}
    const {id,cx,cy,rx,ry}=hit
    Object.assign(outline.style,{left:cx+'px',top:cy+'px',width:2*rx+'px',height:2*ry+'px',
      borderColor:press?'#fff2bf':'#a5fff2'})
    // read() precedes work.step(), so the previous target may still point
    // to another pile. Preview the same ID as the new pointer hit.
    if(work.wide&&(!work.job||work.job.id===id)){
      const total=work.preview(id).length
      if(total){
        const label='3×3 · 총 '+total+'곳'
        if(range.textContent!==label)range.textContent=label
        // A close pile can span most of a portrait screen. Move the label
        // above or below the outline when neither side has room.
        const w=window.innerWidth,h=window.innerHeight
        const side=cx<w/2?1:-1,pad=53
        const fits=Math.max(cx,w-cx)>=rx+2*pad
        const x=fits?cx+side*(rx+pad):cx
        const y=fits?cy:cy+(cy<h/2?1:-1)*(ry+20)
        range.style.left=rx+Math.max(pad,Math.min(w-pad,x))-cx+'px'
        range.style.top=ry+Math.max(16,Math.min(h-16,y))-cy+'px'
        range.hidden=false
      }
    }
    return {id,held:!!press}
  }
  function dispose(){
    cleanup.abort()
    clear()
    outline.remove()
  }
  return {read,clear,dispose}
}
