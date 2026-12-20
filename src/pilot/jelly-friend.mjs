import {InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry} from 'three'
import {createJellyShell} from './jelly-shell.mjs'

const clamp=t=>Math.min(1,Math.max(0,t))
const offsets=[0,.46,-.46,.92,-.92,1.42,-1.42,2,-2,Math.PI]

export function createJellyFriend(ctx){
  const {scene,camera,ground,suit,work,trip,radio,nature,residents,camp,base}=ctx
  const {root,update:animate,dispose:release}=createJellyShell(scene)
  const pos=root.position, labelPoint=pos.clone()
  const hud=globalThis.document?.getElementById('hud')
  const sheet=globalThis.document?.getElementById('sheet')
  const period=ground.size
  const delta=d=>d-period*Math.round(d/period)
  const gap=(x,z,obj)=>Math.hypot(delta(x-obj.x),delta(z-obj.z))
  const active=()=>!disposed && boarding?.phase==='walking' && !ctx.blocked?.() && !trip.riding && suit.state.health>0 &&
    !hud?.hidden && (!sheet || sheet.hidden) && !globalThis.document?.hidden
  let bond=0, cooldown=0, joy=0, lastGain=0, wait=0, elapsed=0
  let located=false, jump=null, bubbles=null, prompt=null, heading=0, burst=0
  let boarding,p,queued=false,revision=0,disposed=false
  const transform=new Matrix4()
  const voices=new Set()
  root.visible=false

  // The journey owns both oxygen and the time left before the next reward.
  // Restoring the checkpoint must never grant oxygen or retain a queued tap.
  function hide(){
    root.visible=false
    if(prompt)prompt.hidden=true
    if(bubbles)bubbles.visible=false
  }
  function clear(){queued=false}
  function reset(board,saved){
    if(disposed)return
    clear()
    hide()
    boarding=board
    p=board.pilot
    bond=Number.isSafeInteger(saved?.bond) && saved.bond>0?saved.bond:0
    cooldown=Number.isFinite(saved?.cooldown)?Math.max(0,Math.min(25,saved.cooldown)):0
    elapsed=joy=burst=wait=heading=lastGain=revision=0
    located=false
    jump=null
  }
  const save=()=>({bond,cooldown})

  function coo(start,end,duration,volume){
    const output=radio?.effectsOutput, audio=output?.context
    if(!audio || audio.state!=='running' || radio.muted || voices.size>=3)return
    const at=audio.currentTime, tone=audio.createOscillator(), amp=audio.createGain()
    tone.frequency.setValueAtTime(start,at)
    tone.frequency.exponentialRampToValueAtTime(end,at+duration*.56)
    tone.frequency.exponentialRampToValueAtTime(end*.84,at+duration)
    amp.gain.setValueAtTime(0,at)
    amp.gain.linearRampToValueAtTime(volume,at+.015)
    amp.gain.exponentialRampToValueAtTime(.0001,at+duration)
    tone.connect(amp).connect(output)
    voices.add(tone)
    tone.onended=()=>{voices.delete(tone);tone.disconnect();amp.disconnect()}
    tone.start(at)
    tone.stop(at+duration)
  }

  function oxygenBubbles(low){
    if(burst<=0)return
    if(!bubbles){
      bubbles=new InstancedMesh(new SphereGeometry(1,8,6),
        new MeshBasicMaterial({color:0xa2fff5,transparent:true,depthWrite:false}),9)
      bubbles.frustumCulled=false
      scene.add(bubbles)
    }
    bubbles.visible=root.visible && burst>0
    if(!bubbles.visible)return
    bubbles.count=low?4:9
    bubbles.material.opacity=.8*Math.min(1,burst*4)
    for(let i=0;i<bubbles.count;i++){
      const t=clamp((1-burst)*1.35-i*.04)
      const size=(.03+.01*(i%4))*Math.sin(Math.PI*t)
      const angle=i*2.4+t, spread=.4*Math.sin(Math.PI*t)
      transform.makeScale(size,size,size).setPosition(
        pos.x+(p.x-pos.x)*t+spread*Math.cos(angle),
        pos.y+.55+(p.y+.72-pos.y)*t+Math.sin(Math.PI*t)*.65,
        pos.z+(p.z-pos.z)*t+spread*Math.sin(angle))
      bubbles.setMatrixAt(i,transform)
    }
    bubbles.instanceMatrix.needsUpdate=true
  }

  function canPet(){
    if(!located || !active() || work.job || boarding.canBoard || !p.grounded)return false
    const seen=nature?.state
    if(seen?.reply>0 || seen?.range<=6.6 && (!seen.observed || seen.canGreet))return false
    if(work.target?.near && ['repair','install'].includes(work.target.id))return false
    return Math.hypot(gap(pos.x,pos.z,p),pos.y-p.y)<2.9
  }

  function pet(){
    if(!canPet())return false
    if(joy>.78)return true
    joy=1
    wait=1.6
    lastGain=0
    if(cooldown<=0){
      cooldown=25
      bond=Math.min(Number.MAX_SAFE_INTEGER,bond+1)
      const before=suit.state.oxygen
      if(Number.isFinite(before) && before<100){
        suit.state.oxygen=Math.min(100,before+8)
        lastGain=suit.state.oxygen-before
        burst=1
      }
      revision++
    }
    coo(400,760+Math.min(bond,8)*15,.31,.12)
    return true
  }

  function label(){
    if(!hud)return
    if(!canPet() || (p.speed>2 && !joy)){
      if(prompt)prompt.hidden=true
      return
    }
    if(!prompt){
      prompt=document.createElement('button')
      prompt.type='button'
      prompt.style.cssText='transform:translate(-50%,-100%);pointer-events:auto;touch-action:manipulation;white-space:nowrap;color:#dcfffb;background:#061c2de6;border:1px solid #87f7e0aa;border-radius:8px;padding:9px 12px;font:650 13px system-ui'
      prompt.addEventListener('click',()=>{queued=canPet();prompt.blur()})
      hud.append(prompt)
    }
    labelPoint.copy(pos)
    labelPoint.y+=1.08
    labelPoint.project(camera)
    prompt.hidden=!Number.isFinite(labelPoint.x+labelPoint.y+labelPoint.z) ||
      Math.abs(labelPoint.x)>.95 || Math.abs(labelPoint.y)>.92 || Math.abs(labelPoint.z)>1
    if(prompt.hidden)return
    prompt.style.left='clamp(104px,'+(50+labelPoint.x*50)+'%,100% - 104px)'
    prompt.style.top=Math.max(43,Math.min(69,50-labelPoint.y*50))+'%'
    const action=joy>0?(lastGain>0?'산소 +'+Number(lastGain.toFixed(1)):'수정 젤리'):
      (document.body.classList.contains('touch')?'':'F  ')+'쓰다듬기'
    const detail=cooldown>0 && !joy?'산소 '+Math.ceil(cooldown)+'초':bond?'유대 '+bond:'수정 젤리'
    const text=action+'  ·  '+detail
    if(prompt.textContent!==text)prompt.textContent=text
  }

  function open(x,z){
    if(gap(x,z,boarding.ship)<4.9 || gap(x,z,boarding.ramp.end)<1.3 ||
      (trip.park && gap(x,z,trip.park)<2.2))return false
    if(work.economy.buildings.some(site=>gap(x,z,site)<2.2))return false
    if(residents?.near?.(x,z,1.05))return false
    const overlaps=site=>gap(x,z,site)<(site.radius??1.6)+.45
    if(camp?.sites?.some(overlaps) || base?.sites?.some(overlaps))return false
    return !nature?.state.animals.some(a=>a.anchor && gap(x,z,a.anchor)<1.8)
  }

  function arrive(){
    const forward=Math.atan2(-camera.matrixWorld.elements[8],-camera.matrixWorld.elements[10])
    for(const offset of offsets){
      const bearing=forward+.44+offset, range=bond?3.6:7.6
      const x=p.x+range*Math.sin(bearing), z=p.z+range*Math.cos(bearing)
      if(!open(x,z) || ground.slope(x,z)>.68)continue
      pos.set(x,ground.height(x,z),z)
      root.rotation.y=heading=bearing+Math.PI
      located=true
      wait=.65
      return
    }
    wait=.6
  }

  function launch(distance,alarm){
    const toward=Math.atan2(p.x-pos.x,p.z-pos.z)
    const retreat=alarm || distance<1.28
    const direction=toward+(retreat?Math.PI:0)
    const length=alarm?2.7:retreat?1.05:Math.min(bond?2.35:1.65,distance-1.95)
    if(length<.35)return
    for(const offset of offsets){
      const yaw=direction+offset
      const dx=length*Math.sin(yaw), dz=length*Math.cos(yaw)
      const x=pos.x+dx, z=pos.z+dz, y=ground.height(x,z)
      if(Math.abs(y-pos.y)>1.3 || gap(x,z,p)<1.15 || !open(x,z) ||
        !open(pos.x+dx*.5,pos.z+dz*.5) || ground.slope(x,z)>.75)continue
      jump={x:pos.x,z:pos.z,dx,dz,y:pos.y,dy:y-pos.y,
        t:0,duration:alarm?.42:.55,height:alarm?.75:.54}
      heading=yaw
      if(distance<10)coo(188,alarm?524:362,.15,.036)
      return
    }
    wait=.28
  }

  // Advance only on the surface simulation tick. Filming, UI and rendering
  // cannot spend the cooldown, process touch input or change suit oxygen.
  function step(input,dt){
    const tapped=queued
    clear()
    if(!active() || !Number.isFinite(dt) || dt<=0 || input.paused)return
    elapsed+=dt
    burst=Math.max(0,burst-dt)
    if(cooldown>0){
      cooldown=Math.max(0,cooldown-dt)
      if(!cooldown)revision++
    }
    joy=Math.max(0,joy-dt/1.1)
    wait=Math.max(0,wait-dt)
    const distance=gap(pos.x,pos.z,p)
    if(located && distance>75){
      located=false
      jump=null
      wait=.5
    }
    if(!located && !wait && elapsed>=2 && p.grounded)arrive()
    if(!located)return

    // Stay on the same terrain tile as the pilot, including mid-leap.
    const sx=p.x+delta(pos.x-p.x)-pos.x, sz=p.z+delta(pos.z-p.z)-pos.z
    pos.x+=sx
    pos.z+=sz
    if(jump){jump.x+=sx;jump.z+=sz}
    const range=gap(pos.x,pos.z,p)
    const alarm=range<7.5 && (suit.state.thrusting || !!work.job || p.speed>6.5) ||
      !open(pos.x,pos.z)
    if(!jump){
      heading=Math.atan2(p.x-pos.x,p.z-pos.z)
      const curious=(bond || range<11) && range>(bond?2.75:2.85)
      if(!wait && (alarm || range<1.28 || curious))launch(range,alarm)
    }
    if(jump){
      jump.t=clamp(jump.t+dt/jump.duration)
      const air=clamp((jump.t-.15)/.65)
      const x=jump.x+jump.dx*air, z=jump.z+jump.dz*air
      const arc=jump.y+jump.dy*air+4*air*(1-air)*jump.height
      pos.set(x,Math.max(arc,ground.height(x,z)),z)
      if(jump.t>=1){
        jump=null
        wait=Math.max(wait,alarm?.06:bond?.18:.65)
      }
    }
    const turn=heading-root.rotation.y
    root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-10*dt))
    const keys=input.pressed
    if((tapped || keys.has('KeyF')) && !keys.has('KeyL') && !keys.has('KeyG') &&
       !keys.has('KeyP') && !keys.has('KeyE') && !keys.has('KeyR') && pet())keys.delete('KeyF')
  }
  function update(time,low,launching=false){
    if(launching || !located || !active()){hide();return}
    root.visible=true
    animate(time,{speed:jump?1:0,pet:joy,hop:jump?.t??0,low})
    if(bubbles&&!burst)bubbles.visible=false
    oxygenBubbles(low)
    label()
  }

  function dispose(){
    if(disposed)return
    disposed=true
    prompt?.remove()
    for(const voice of voices)voice.stop()
    if(bubbles){
      bubbles.removeFromParent()
      bubbles.geometry.dispose()
      bubbles.material.dispose()
      bubbles.dispose()
    }
    release()
  }
  return {reset,step,update,clear,save,dispose,get revision(){return revision}}
}
