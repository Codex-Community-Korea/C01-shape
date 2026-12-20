import {MathUtils} from 'three'

const enabled=()=>globalThis.__sfLab?.v?.reentry===true
export const active=g=>!g.mission&&!!g.impact&&!!g.story&&(!g.trial||g.trial.stock===true)&&enabled()
const cutAt=2.79
export const inCabin=g=>active(g)&&g.impact.elapsed<cutAt
// Use the existing emissive screen texture, including its canopy reflection.
// The quantity shown is damage to the named part, not remaining durability.
const names={hull:'압력 선체',left:'좌현 날개',right:'우현 날개',engine:'추진 엔진'}
export function drawDamageDial(g){
  const {part,damage}=g.impact.report
  const value=MathUtils.clamp(damage[part],0,1)
  const c=g.dial.image.getContext('2d')
  c.save()
  c.fillStyle='#160e11'
  c.fillRect(0,0,512,192)
  c.fillStyle='#932e1b'
  c.fillRect(0,0,512,47)
  c.fillStyle='#ffede1'
  c.textAlign='left'
  c.textBaseline='middle'
  c.font='800 36px "Malgun Gothic", sans-serif'
  c.fillText('기체 손상',18,25)
  c.font='800 56px "Malgun Gothic", sans-serif'
  c.fillText(names[part],16,100,235)
  c.textAlign='right'
  c.fillStyle='#ffbd6c'
  c.font='900 86px Arial, sans-serif'
  c.fillText(Math.round(value*100)+'%',497,102,225)
  c.fillStyle='#512720'
  c.fillRect(17,151,478,22)
  c.fillStyle='#ff6b31'
  c.fillRect(17,151,478*value,22)
  c.restore()
  g.dial.needsUpdate=true
}

// Keep the centre clear as the cabin drops out of frame.
export function entryFlare(g,ctx,w,h,reduced=false){
  if(!active(g))return false
  const age=Math.abs(g.impact.elapsed-cutAt)
  if(age<.26&&!reduced){
    ctx.save()
    const edge=ctx.createRadialGradient(w/2,h/2,h*.12,w/2,h/2,Math.hypot(w,h)*.52)
    edge.addColorStop(0,'#ffdbac00')
    edge.addColorStop(1,'#ffab5c')
    ctx.globalAlpha=.45*(1-MathUtils.smoothstep(age,0,.26))
    ctx.fillStyle=edge
    ctx.fillRect(0,0,w,h)
    ctx.restore()
  }
  if(g.impact.elapsed>cutAt&&age<.16){
    const bar=.11*h*MathUtils.smoothstep(age,0,.16)
    ctx.save()
    ctx.fillStyle='#000'
    ctx.fillRect(0,0,w,bar)
    ctx.fillRect(0,h-bar,w,bar)
    ctx.restore()
  }
  return g.impact.elapsed<cutAt+.16
}

// One real final frame, copied while the shared WebGL buffer is still valid.
// The copy stays above the canvas only until Mars has actually drawn. No
// extra animation clock, input listeners, renderer or changes to save data.
const arrivals=new WeakMap()
let cover
export function transferOrbit(g,rig,cam,render,view,hud){
  if(!active(g))return
  render?.()
  arrivals.set(g.impact.report,{
    attitude:rig.quaternion.clone(),rotation:cam.quaternion.clone(),fov:cam.fov,
    offset:cam.position.clone().sub(rig.position),
  })
  const doc=view.ownerDocument
  if(!doc||!view.width||!view.height)return
  const frame=doc.createElement('canvas')
  const scale=Math.min(1,1920/Math.max(view.width,view.height))
  frame.width=Math.max(1,Math.round(view.width*scale))
  frame.height=Math.max(1,Math.round(view.height*scale))
  const ctx=frame.getContext('2d',{alpha:false})
  if(!ctx)return
  try{
    ctx.drawImage(view,0,0,frame.width,frame.height)
    if(hud.width&&hud.height)ctx.drawImage(hud,0,0,frame.width,frame.height)
  }catch{
    // An unavailable drawing buffer must not prevent finish() or landing.
    return
  }
  frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:11'
  frame.setAttribute('aria-hidden','true')
  cover?.remove()
  doc.body.append(frame)
  cover=frame
}

export function surfaceDrawn(G){
  if(!cover)return
  const c=G.cine.cur
  if(c?.labEntry&&!c.motion?.matches){
    const age=c.t-c.labEntry.start
    if(age<.16){
      cover.style.opacity=String(1-MathUtils.smoothstep(age,0,.16))
      return
    }
  }
  cover.remove()
  cover=null
}

// Only the exact report crossing the two live scenes can carry an arrival.
// Stage previews, save data and subsequent attempts never inherit this pose.
export function beginDescent(report){
  const pose=arrivals.get(report)
  arrivals.delete(report)
  return pose
}
