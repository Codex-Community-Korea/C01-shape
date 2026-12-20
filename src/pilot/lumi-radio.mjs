// The existing surface menu owns calls, scans, inventory and navigation.
// This companion only acknowledges actions and animates the local shell.
export function createLumiRadio({scene,camera,boarding,work,suit,trip,crew,ground,blocked=()=>false,companion}) {
  const {lumi}=crew
  const shell=lumi.getObjectByName('Shell')
  const homeYaw=shell?.rotation.y??0, homeY=shell?.position.y??0
  const previous=scene.userData.lumiRadio, priorVoice=lumi.userData.lumiRadio
  const voice={alert:false,talking:false}
  lumi.userData.lumiRadio=voice
  const doc=globalThis.document, hud=doc?.getElementById('hud')
  const sheet=doc?.getElementById('sheet'), cine=doc?.getElementById('cine')
  const toast=doc?.getElementById('toast')
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const anchor=lumi.position.clone()
  const call=hud && doc.createElement('button')
  if(call){
    call.type='button'
    call.hidden=true
    call.dataset.act='lumi'
    call.setAttribute('aria-label','루미 호출')
    call.style.cssText='position:absolute;transform:translate(-50%,-100%);padding:6px 10px;max-width:min(68vw,330px);border-radius:12px;border:1px solid #9effef66;background:#061824d9;color:#a6fff0;pointer-events:auto;touch-action:manipulation;font:650 clamp(12px,1.35vmin,15px)/1.35 system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
    hud.append(call)
  }
  // The surface render loop sleeps inside modal panels. Hide the call sign
  // immediately even if no subsequent animation frame is delivered.
  const hide=()=>{if(call && !call.hidden)call.hidden=true}
  const observer=sheet && globalThis.MutationObserver && new MutationObserver(hide)
  observer?.observe(sheet,{attributes:true,attributeFilter:['hidden']})
  let task,last,turn=0,oxygen,kit,line='',letters=0,disposed=false
  let ink,screenX,screenY
  function point(face,target){
    task=face && target ? {kind:'guide',target,live:target===work.target,age:0,duration:16} : {kind:'scan',age:0,duration:4.5}
  }
  const receiver={point}
  scene.userData.lumiRadio=receiver
  const wrap=d=>ground?.size ? d-ground.size*Math.round(d/ground.size) : d
  function reset(){
    task=undefined
    line=''
    turn=0
    voice.talking=voice.alert=false
    if(shell){shell.position.y=homeY;shell.rotation.y=homeYaw}
    hide()
  }
  function update(time,low){
    if(disposed)return
    if(time<last)reset()
    const dt=last===undefined ? 0 : Math.max(0,Math.min(time-last,.15))
    last=time
    const vitals=suit.state,stock=vitals.items
    const used=stock && (stock.oxygen<oxygen || stock.kit<kit)
    oxygen=stock?.oxygen
    kit=stock?.kit
    if(blocked() || boarding.phase!=='walking' || trip.riding || !lumi.visible || hud?.hidden || cine?.hidden===false){
      reset()
      return
    }
    if(used)task={kind:'aid',age:0,duration:1.9}
    const danger=vitals.oxygen<25 ? '산소 부족' : vitals.health<25 ? '체력 위험' : ''
    voice.alert=!!danger
    if(task && !(danger && task.kind==='guide')){
      task.age+=dt
      if(task.age>=task.duration)task=undefined
    }
    let label=danger,metric='',lift=0
    const player=boarding.pilot
    const idle=.36*Math.sin(.73*time)
    let yaw=idle
    if(!danger && task){
      const amount=Math.min(1,task.age*2.4,(task.duration-task.age)*2.4)
      const ease=amount*amount*(3-2*amount)
      if(task.kind==='scan'){
        const f=task.age/task.duration
        yaw=2*Math.PI*f*f*(3-2*f)
        lift=.36*ease
        label='광물 탐색'
      }else if(task.kind==='aid'){
        label='응급 지원'
        lift=-.18*ease
      }else{
        // Mining can exhaust a deposit while the guide is speaking.
        const pin=task.live ? work.target : task.target
        if(pin && Number.isFinite(pin.x) && Number.isFinite(pin.z)){
          const dx=wrap(pin.x-player.x),dz=wrap(pin.z-player.z)
          const relative=Math.atan2(-dx,-dz)-lumi.rotation.y
          yaw=idle+ease*Math.atan2(Math.sin(relative-idle),Math.cos(relative-idle))
          label=pin.label || work.target?.label || '목표 안내'
          metric=' · '+Math.round(Math.hypot(dx,dz))+' m'
        }else task=undefined
      }
    }
    // A commanded settler gets an occasional glance while idle. Navigation
    // and emergencies always have priority over this purely local animation.
    const partner=!task && !danger && !work.job && companion?.()
    if(partner && Math.sin(time*1.12)>.24){
      yaw=Math.atan2(wrap(lumi.position.x-partner.x),wrap(lumi.position.z-partner.z))-lumi.rotation.y
    }
    if(danger || task?.kind==='aid'){
      yaw=Math.atan2(lumi.position.x-player.x,lumi.position.z-player.z)-lumi.rotation.y
    }
    turn+=Math.atan2(Math.sin(yaw-turn),Math.cos(yaw-turn))*(-Math.expm1(-9*dt))
    if(shell){
      shell.rotation.y=homeYaw+(reduced?.matches ? 0 : turn)
      shell.position.y=homeY+(reduced?.matches ? 0 : lift)
    }
    if(line!==label){line=label;letters=0}
    letters=Math.min(line.length,letters+dt*38)
    voice.talking=!!task || !!work.job || letters<line.length
    if(!call || sheet?.hidden===false || toast?.hidden===false || work.job || doc.hidden){
      hide()
      return
    }
    anchor.copy(lumi.position)
    anchor.y+=.54+(shell?.position.y??0)
    camera.updateMatrixWorld()
    anchor.project(camera)
    if(!Number.isFinite(anchor.x+anchor.y+anchor.z) || Math.abs(anchor.x)>.81 || anchor.y>.8 || anchor.y<-.7 || Math.abs(anchor.z)>1){
      hide()
      return
    }
    const shown=low || reduced?.matches ? line : line.slice(0,Math.ceil(letters))
    const caption=line ? '루미  ·  '+shown+metric : '루미 호출'
    if(call.textContent!==caption)call.textContent=caption
    const color=danger?'#ff9c87':line?'#ffda88':'#a6fff0'
    if(ink!==color){ink=color;call.style.color=ink}
    if(screenX!==anchor.x){screenX=anchor.x;call.style.left=(50+screenX*50)+'%'}
    if(screenY!==anchor.y){screenY=anchor.y;call.style.top=(50-screenY*50)+'%'}
    if(call.hidden)call.hidden=false
  }
  function dispose(){
    if(disposed)return
    disposed=true
    observer?.disconnect()
    call?.remove()
    reset()
    if(scene.userData.lumiRadio===receiver){
      if(previous===undefined)delete scene.userData.lumiRadio
      else scene.userData.lumiRadio=previous
    }
    if(lumi.userData.lumiRadio===voice){
      if(priorVoice===undefined)delete lumi.userData.lumiRadio
      else lumi.userData.lumiRadio=priorVoice
    }
  }
  return {update,dispose}
}
