import {createDefenseView} from '../art/defense.mjs'

// Spawn time, approach lane and armour. The final wave mixes quick scouts
// and heavier crawlers so the closest target is not always the most urgent.
const waves=[
  [0,-1,1],[2.25,1,1],[4.6,0,2],
  [8.25,1,2],[10,-1,1],[11.65,0,1],[13.5,-1,2],
  [17.2,0,2],[18.55,1,1],[19.9,-1,2],[21.35,1,2],[23.15,0,1]
]
const total=waves.length, armour=4, capacity=4, recharge=1.32
const clamp=n=>Math.max(0,Math.min(n,1))
const ordered=robots=>robots.slice().sort((a,b)=>a.x-b.x||a.id-b.id)
const urgent=robots=>robots.reduce((a,b)=>a&&a.eta<=b.eta?a:b,null)

function locate(r,base,ground) {
  const u=clamp(1-r.eta/r.duration)
  const span=1-u
  const turn=Math.sin(u*Math.PI)
  const drift=Math.sin(5*u+r.id*2.2)*turn*.95
  r.x=base.x+r.lane*(2.72+5.25*span+1.45*turn)+drift
  r.z=base.z-(r.lane?2.28:3.18)-span*(16.15-r.lane*r.lane*1.4)
  // Flankers skirt the sandstone ridge. Centre units fire a second
  // thruster pulse and coast over its crest eight metres from the dome.
  const drop=Math.max(0,1-(r.duration-r.eta)/.72)
  const crossing=(base.z-r.z-8)/4.5
  r.lift=drop*(2-drop)*2.8+(r.lane?0:4.75*Math.max(0,1-crossing*crossing))
  r.y=ground.height(r.x,r.z)+r.scale*.78+r.lift
  r.yaw=Math.atan2(base.x-r.x,base.z-r.z)
}

// The parent owns pauses, the campaign reward, and the persisted settlement.
// A round never mutates the economy object or moves the walking pilot.
export function createDefense(scene,ground,camera,radio){
  let state,view,hud
  const queue=[]
  function clear(){queue.length=0}
  function play(name){radio?.play?.(name)}
  function send(kind,id){
    if(!state?.active||globalThis.document?.hidden||queue.length>=6)return
    if(globalThis.document?.getElementById?.('sheet')?.hidden===false)return
    queue.push({kind,id})
  }
  function reset(){
    clear()
    view?.reset()
    hud?.show(false)
    state=null
  }
  function start(economy){
    if(state?.active&&state.result!=='failure')return false
    const before=state?.base
    const site=economy?.buildings?.find(b=>b.kind==='greenhouse')
    const point=site&&Number.isFinite(site.x)&&Number.isFinite(site.z)?site:before??{x:147,z:136}
    const base={x:point.x,y:ground.height(point.x,point.z),z:point.z}
    clear()
    state={base,active:true,result:null,time:0,wave:1,next:0,integrity:armour,energy:capacity,
      target:null,kills:0,shots:0,robots:[],effects:[],hurtUntil:0,dryUntil:0,finish:0}
    hud??=createDefenseHUD(send)
    hud?.show(true)
    arrive()
    play('scan')
    return true
  }
  function arrive(){
    const s=state
    while(s.next<total&&s.time+1e-8>=waves[s.next][0]){
      const id=s.next++, [,lane,hp]=waves[id]
      const duration=hp===1?6.4:8.55
      const r={id,lane,hp,scale:hp===1?1:1.29,duration,eta:duration,flash:0}
      locate(r,s.base,ground)
      s.robots.push(r)
      s.wave=id<3?1:id<7?2:3
      if(s.target===null)s.target=r.id
      if(id===3||id===7) play('scan')
    }
  }
  function retire(robot){
    const s=state
    s.robots.splice(s.robots.indexOf(robot),1)
    if(s.target===robot.id)s.target=urgent(s.robots)?.id??null
  }
  function fire(id){
    const s=state
    const r=s.robots.find(r=>r.id===id)
    if(!r)return
    s.target=id
    if(s.energy<1-1e-7){
      s.dryUntil=s.time+.4
      play('error')
      return
    }
    s.energy=Math.max(0,s.energy-1)
    s.shots++
    r.flash=s.time+.17
    r.hp--
    s.effects.push({kind:r.hp?'hit':'burst',id,at:s.time,x:r.x,y:r.y,z:r.z})
    if(!r.hp){
      s.kills++
      retire(r)
    }
    play(r.hp?'select':'mine')
  }
  function select(delta){
    const s=state, list=ordered(s.robots)
    if(list.length<2)return
    const i=list.findIndex(r=>r.id===s.target)
    s.target=list[(i+delta+list.length)%list.length].id
    play('click')
  }
  function close(result){
    clear()
    state.active=false
    state.result=result
    view?.reset()
    hud?.show(false)
    return result==='success'
  }
  function step(input={},dt){
    const s=state
    if(!s?.active||!Number.isFinite(dt)||dt<=0||input.paused||globalThis.document?.hidden)return false
    dt=Math.min(dt,.25)
    const keys=input.pressed
    const down=k=>keys?.has(k)
    const events=queue.splice(0)
    if(s.finish){
      s.time+=dt
      if(s.time>=s.finish)return close('success')
      return false
    }
    if(down('KeyC')||events.some(e=>e.kind==='quit'))return close('abort')
    if(s.result==='failure'){
      if(down('KeyR')||events.some(e=>e.kind==='retry'))start()
      return false
    }
    if(down('KeyA')||down('ArrowLeft'))select(-1)
    if(down('KeyD')||down('ArrowRight'))select(1)
    if(down('Space')||down('Enter')||down('KeyK'))fire(s.target)
    for(const e of events){
      if(e.kind==='fire')fire(e.id??s.target)
      if(e.kind==='left'||e.kind==='right')select(e.kind==='left'?-1:1)
    }
    s.time+=dt
    s.effects=s.effects.filter(f=>s.time-f.at<.94)
    s.energy=Math.min(capacity,s.energy+dt/recharge)
    for(let i=s.robots.length-1;i>=0;i--){
      const r=s.robots[i]
      r.eta=Math.max(0,r.eta-dt)
      locate(r,s.base,ground)
      if(r.eta>0)continue
      s.effects.push({kind:'breach',id:r.id,at:s.time,x:r.x,y:r.y,z:r.z})
      retire(r)
      s.hurtUntil=s.time+.45
      play('error')
      if(--s.integrity<=0){
        s.result='failure'
        return false
      }
    }
    arrive()
    if(s.next===total&&!s.robots.length){
      s.finish=s.time+1.1
      play('success')
    }
    return false
  }
  function render(time,low=false){
    if(!state?.active)return
    view??=createDefenseView(scene,ground,camera)
    view.render(state,low)
    hud?.update(state,view.project)
  }
  function snapshot(){
    const s=state
    if(!s)return {active:false,result:null}
    const {active,result,wave,kills,shots,energy,time,integrity,target,robots,next}=s
    return {active,result,wave,kills,shots,energy,time,integrity,target,spawned:next,total,
      robots:robots.map(({x,y,z,hp,eta,id})=>({x,y,z,hp,eta,id}))}
  }
  function dispose(){reset();view?.dispose();hud?.dispose();hud=view=null}
  return {start,step,render,clear,reset,snapshot,dispose,
    get active(){return !!state?.active},get result(){return state?.result??null}}
}

function createDefenseHUD(send){
  const parent=globalThis.document?.getElementById?.('game')
  if(!parent?.insertBefore)return null
  const root=document.createElement('section')
  root.id='defenseHud'
  root.hidden=true
  root.setAttribute('aria-label','온실 방어전')
  root.innerHTML=`
    <div class="df-head">
      <div class="df-kicker">OUTPOST　 /　 <b></b></div>
      <strong>온실 방어</strong><span class="df-count"></span>
      <div class="df-hull" aria-label="온실 보호막"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="df-targets"></div>
    <div class="df-controls">
      <p class="df-caption" role="status"></p>
      <div class="df-console">
        <button data-df="left" aria-label="왼쪽 표적">◀</button>
        <button data-df="fire"><b>요격</b><span class="df-charge"><i></i><i></i><i></i><i></i></span></button>
        <button data-df="right" aria-label="오른쪽 표적">▶</button>
      </div>
    </div>
    <button data-df="quit">철수 <kbd>C</kbd></button>
    <div class="df-loss" hidden>
      <div><small>LUMI　 /　 RESTART</small><h2>보호막 소진</h2>
      <p>온실은 안전해요. 남은 시간이 짧은 로봇부터 요격하세요. 장갑이 두 겹인 로봇은 두 발 맞혀야 해요.</p>
      <button data-df="retry">다시 방어하기 <kbd>R</kbd></button>
      <button data-df="quit">기지로 돌아가기 <kbd>C</kbd></button></div>
    </div>`
  parent.insertBefore(root,document.getElementById('system'))
  const get=q=>root.querySelector(q)
  const count=get('.df-count'),wave=get('.df-kicker b'),loss=get('.df-loss')
  const readout=get('.df-caption'),launch=get('[data-df="fire"] b')
  const targets=get('.df-targets'),controls=get('.df-controls'),leave=get('[data-df="quit"]')
  const cells=root.querySelectorAll('.df-charge i'),hull=root.querySelectorAll('.df-hull i')
  const markers=waves.map((_,id)=>{
    const node=document.createElement('button')
    node.type='button'
    node.dataset.df='fire'
    node.dataset.robot=id
    node.className='df-pin'
    node.hidden=true
    node.innerHTML='<b></b><i></i>'
    targets.append(node)
    return {node,clock:node.firstChild,life:node.lastChild}
  })
  root.addEventListener('pointerdown',e=>{
    if(e.target.closest('button'))e.preventDefault()
  })
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-df]')
    if(!button||root.hidden||button.hidden)return
    e.preventDefault()
    const id=button.dataset.robot
    send(button.dataset.df,id===undefined?undefined:Number(id))
    button.blur()
  })
  function show(visible){
    parent.classList.toggle('defending',visible)
    root.hidden=!visible
  }
  function write(el,v){if(el.textContent!==v)el.textContent=v}
  function update(s,project){
    const lost=s.result==='failure'
    if(loss.hidden===lost){
      loss.hidden=!lost
      targets.hidden=controls.hidden=leave.hidden=lost
    }
    write(wave,'공세 '+s.wave+' / 3')
    write(count,'격파 '+s.kills+' / '+total)
    const empty=s.energy<1-1e-7
    root.classList.toggle('dry',empty)
    root.classList.toggle('hit',s.hurtUntil>s.time)
    root.classList.toggle('won',!!s.finish)
    write(launch,empty?'충전 중':'요격')
    for(let i=0;i<capacity;i++){
      cells[i].style.setProperty('--charge',clamp(s.energy-i))
      hull[i].classList.toggle('lost',i>=s.integrity)
    }
    if(lost)return
    const touch=document.body.classList.contains('touch')
    const incoming=waves[s.next]?.[0]-s.time
    const hint=s.finish?'방어 성공 · 온실 가동 중':s.hurtUntil>s.time?'방어선 돌파 · 보호막 −1':
      !s.robots.length?'다음 접근까지 '+Math.ceil(incoming)+'초':
      s.dryUntil>s.time?'축전지 충전 중':touch?'로봇을 눌러 요격하세요':'로봇 클릭　/　← → 선택　Space 요격'
    write(readout,hint)
    for(let i=0;i<markers.length;i++){
      const el=markers[i].node
      if(!el.hidden&&!s.robots.some(r=>r.id===i))el.hidden=true
    }
    for(const r of s.robots){
      const {node,clock,life}=markers[r.id]
      const v=project(r)
      if(node.hidden)node.hidden=false
      node.classList.toggle('locked',s.target===r.id)
      node.classList.toggle('urgent',r.eta<2.4)
      node.style.left=(50+v.x*50)+'%'
      node.style.top=(50-v.y*50)+'%'
      node.style.setProperty('--span',100*v.diameter+'vh')
      write(clock,r.eta.toFixed(1)+'s')
      write(life,r.hp===2?'◆◆':'◆')
      node.setAttribute('aria-label','로봇 '+(r.id+1)+' 요격 · 장갑 '+r.hp)
    }
  }
  return {show,update,dispose(){show(false);root.remove()}}
}
