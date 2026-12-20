import {createEscortSave} from './escort-save.mjs'

const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const turns = [0,.35,.7,1.05,1.4,1.75,2.1,2.45,2.8,Math.PI]

// The settlement owns the shift roster, ground and shared suit meshes.
// Only replace a walk while this particular resident has a player's order.
export function createEscort({scene,camera,boarding,work,suit,trip,saved,blocked=()=>false}) {
  const orders = new WeakMap()
  const checkpoint = createEscortSave(saved,orders)
  const hud = globalThis.document?.getElementById('hud')
  const sheet = globalThis.document?.getElementById('sheet')
  let prompt, follow, home, target, candidate, lastTime
  let companion, nearest, trim
  let best = Infinity, revision = 0
  const available = () => !blocked() && boarding.phase==='walking' && !trip.riding && !work.job &&
    !(suit.state?.health<=0) && !hud?.hidden && (!sheet || sheet.hidden)

  function command(pressed) {
    const action = pressed?.has('KeyG') ? 'follow' : pressed?.has('KeyP') ? 'home' : null
    if(!action || !target || !available() || gap(target,boarding.pilot)>5)return
    if(orders.get(target)?.action===action)orders.delete(target)
    else orders.set(target,{action,side:0})
    revision++
    refresh()
  }

  function refresh(){
    if(!hud)return
    if(!target){
      if(prompt && !prompt.hidden)prompt.hidden=true
      return
    }
    if(!prompt){
      prompt=document.createElement('div')
      prompt.id='escortPrompt'
      prompt.style.cssText='top:34%;left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:auto'
      const button=key=>{
        const el=document.createElement('button')
        el.type='button'
        el.style.cssText='margin:0 2px;padding:10px 12px;background:#071523e6;border:1px solid #a2d8ff70;border-radius:6px;color:#f4faff;font:650 13px system-ui;touch-action:manipulation'
        el.addEventListener('pointerdown',event=>event.preventDefault())
        el.addEventListener('click',()=>{command(new Set([key]));el.blur()})
        prompt.append(el)
        return el
      }
      follow=button('KeyG')
      home=button('KeyP')
      hud.append(prompt)
    }
    if(prompt.hidden)prompt.hidden=false
    const action=orders.get(target)?.action
    if(trim!==target.role.trim){
      trim=target.role.trim
      const accent='#'+trim.toString(16).padStart(6,'0')
      prompt.dataset.trim=accent
      follow.style.borderBottomColor=home.style.borderBottomColor=accent
    }
    if(prompt.dataset.action!==(action??'')){
      prompt.dataset.action=action??''
      const touch=document.body.classList.contains('touch')
      follow.textContent=(touch?'':'G  ')+(action==='follow'?'동행 취소':'동행')
      home.textContent=(touch?'':'P  ')+(action==='home'?'복귀 취소':'기지 복귀')
    }
  }

  function consider(c,pilot,range,ground,space){
    if(range>5 || !available())return
    const height=ground.height(c.x,c.z)
    if(Math.hypot(range,height-boarding.pilot.y)>5)return
    // Prefer the person under the reticle; don't talk through a building.
    const view=camera.matrixWorld.elements
    const dx=c.x-camera.position.x, dz=c.z-camera.position.z, dy=height+1.2-camera.position.y
    const alignment=-(dx*view[8]+dy*view[9]+dz*view[10])/Math.max(.01,Math.hypot(dx,dy,dz))
    const score=range-6*Math.max(0,alignment)**12
    if(score>=best)return
    for(let i=1;i<range/.4;i++){
      const t=i*.4/range
      const x=c.x+(pilot.x-c.x)*t, z=c.z+(pilot.z-c.z)*t
      if(!space(x,z,c) || ground.height(x,z)>height+1.25+(boarding.pilot.y-height)*t)return
    }
    candidate=c
    best=score
  }

  function steer(c,pilot,radius,dt,space,ground,path) {
    if(blocked())return orders.has(c)
    checkpoint.attach(c,pilot,radius,space,path[0])
    const range=gap(c,pilot)
    consider(c,pilot,range,ground,space)
    const order=orders.get(c)
    if(!order)return false
    // The settlement hides its whole shift beyond 120m. Return to the
    // resident's own bunk before losing sight of the player at that boundary.
    if(order.action!=='home' && (trip.riding || boarding.phase!=='walking' || gap(pilot,path[0].site)>115)){
      order.action='home'
      revision++
    }
    const following=order.action==='follow'
    if(following && range<8 && (!nearest || range<gap(nearest,pilot)))nearest=c
    const destination=following?pilot:path[0]
    const yielding=range<radius+.18
    const resting=!yielding && gap(c,destination)<(following?2.25:1.3)
    const focus=resting?pilot:destination
    let heading=yielding?Math.atan2(c.x-pilot.x,c.z-pilot.z):Math.atan2(focus.x-c.x,focus.z-c.z)
    let walked=0
    if(!resting){
      const pace=yielding?3.8:following?(range>7?5.4:3.8):3.2
      const stride=pace*dt
      const y=ground.height(c.x,c.z)
      // Keep a consistent passing side when walking around equipment.
      const sign=order.side || (c.index%2?1:-1)
      search: for(const turn of turns){
        for(let i=0;i<2;i++){
          const side=i?-sign:sign
          const angle=heading+turn*side, vx=Math.sin(angle), vz=Math.cos(angle)
          const x=c.x+vx*stride, z=c.z+vz*stride
          if(!space(x,z,c) || !space(x+vx*.18,z+vz*.18,c))continue
          if(Math.hypot(x-pilot.x,z-pilot.z)<Math.min(range,radius))continue
          if(Math.abs(ground.height(x,z)-y)>stride*.72)continue
          c.x=x
          c.z=z
          heading=angle
          walked=stride
          order.side=turn?side:0
          break search
        }
      }
    }
    const turn=heading-c.facing
    c.facing+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-8*dt))
    c.phase+=walked*5.44
    c.gait+=((walked?1:0)-c.gait)*(1-Math.exp(-14*dt))
    c.greet=Math.max(0,c.greet-dt)
    c.cool=Math.max(0,c.cool-dt)
    c.wait=c.blocked=0
    if(!following)c.stop=0
    return true
  }
  steer.command=command
  scene.userData.kiteEscort=steer

  function update(time){
    const ready=available()
    if(time!==lastTime || !ready){
      target=ready?candidate:null
      companion=ready?nearest:null
    }
    nearest=null
    lastTime=time
    candidate=null
    best=Infinity
    refresh()
  }
  function dispose(){
    checkpoint.dispose()
    if(scene.userData.kiteEscort===steer)delete scene.userData.kiteEscort
    target=candidate=nearest=companion=null
    prompt?.remove()
  }
  return {update,dispose,save:checkpoint.save,get revision(){return revision},get companion(){return companion}}
}
