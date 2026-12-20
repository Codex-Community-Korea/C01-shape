import {Scene,PerspectiveCamera,Color,DirectionalLight,HemisphereLight,Points,PointsMaterial,BufferGeometry,Float32BufferAttribute} from 'three'
import {createCraft} from '../pilot/craft.mjs'
import {addAirframeDetail} from '../pilot/airframe-detail.mjs'
import {launch} from '../pilot/flight.mjs'
import {createMode} from './docking.mjs'

const port=[['KeyA','좌회전'],['KeyD','우회전'],['KeyQ','좌롤'],['KeyE','우롤'],['Space','상승'],['KeyZ','하강']]
const starboard=[['KeyG','정렬'],['KeyX','후진'],['KeyS','제동'],['KeyW','가속'],['KeyT','정밀 접근']]
const keys=new Set([...port,...starboard].map(([code])=>code).concat('ShiftLeft','ShiftRight'))
const pad=group=>group.map(([code,label])=>`<button data-helm="${code}" tabindex="-1">${label}</button>`).join('')

// The station is a simulator. No campaign state, receipt, fuel or bag enters this scene.
export function createDockPractice({root,renderer,sound,close}){
  const scene=new Scene(),camera=new PerspectiveCamera(54,1,.1,3200)
  const sun=new DirectionalLight(0xffe8c9,3.5),rim=new DirectionalLight(0x74caff,2.5)
  sun.position.set(7,8,4)
  rim.position.set(-3,3,-10)
  scene.background=new Color(0x030918)
  const xyz=[]
  for(let i=0;i<3000;i++){
    const y=2*i/3000-1,r=Math.sqrt(1-y*y),a=2.39996323*i
    xyz.push(1800*r*Math.sin(a),1800*y,1800*r*Math.cos(a))
  }
  const sky=new Points(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(xyz,3)),
    new PointsMaterial({color:0xc1dcff,size:1.28,sizeAttenuation:false}))
  scene.add(sun,rim,new HemisphereLight(0xcfe9ff,0x5e4040,1.35),sky)
  const craft=createCraft(0),detail=addAirframeDetail(craft,0)
  scene.add(craft.root)
  const hud=document.createElement('div')
  hud.className='dock-practice'
  hud.tabIndex=-1
  hud.setAttribute('aria-label','메리디안 07 도킹 연습')
  hud.innerHTML=`<div class="dock-nav">
    <button data-restart>재시작 <kbd>R</kbd></button>
    <button data-pause>일시정지 <kbd>P</kbd></button>
    <button data-exit>정비창 <kbd>Esc</kbd></button></div>
    <div class="dock-pad port">${pad(port)}</div>
    <div class="dock-pad starboard">${pad(starboard)}</div>
    <div class="dock-break" hidden>훈련 일시정지</div>`
  root.classList.add('kb-docking')
  const underlying=[...root.children]
  for(const node of underlying)node.inert=true
  root.append(hud)
  const events=new AbortController()
  const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{signal:events.signal,capture})
  const held=new Set(),pointers=new Map(),taps=new Set()
  const pauseButton=hud.querySelector('[data-pause]')
  let mode,ship,paused=false,time=0,disposed=false,phase
  function clear(){
    held.clear()
    taps.clear()
    for(const [id,b] of pointers){
      if(b.hasPointerCapture(id))b.releasePointerCapture(id)
      b.classList.remove('held')
    }
    pointers.clear()
  }
  function pause(on){
    paused=on
    clear()
    hud.querySelector('.dock-break').hidden=!on
    pauseButton.innerHTML=(on?'계속':'일시정지')+' <kbd>P</kbd>'
    hud.focus({preventScroll:true})
  }
  function reset(){
    pause(false)
    mode?.dispose()
    time=0
    phase='approach'
    ship=launch({index:0,modules:{engine:1,gyro:1,shield:1,missile:1}})
    mode=createMode({scene,ship,hud,reset})
  }
  function command(e){
    if(e.ctrlKey||e.altKey||e.metaKey)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.repeat)return
    if(e.code==='Escape')return close()
    if(e.code==='KeyP')return pause(!paused)
    if(e.code==='KeyR')return reset()
    if(e.code==='Tab'){
      const buttons=[...hud.querySelectorAll('.dock-nav button')]
      buttons[(buttons.indexOf(document.activeElement)+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus()
      return
    }
    if(e.code==='Enter'&&e.target.closest?.('.dock-nav button')){e.target.click();return}
    if(!paused&&keys.has(e.code)){held.add(e.code);taps.add(e.code)}
  }
  listen(window,'keydown',command,true)
  listen(window,'keyup',e=>held.delete(e.code),true)
  listen(window,'blur',()=>pause(true))
  listen(document,'visibilitychange',()=>{if(document.hidden)pause(true)})
  listen(hud,'click',e=>{
    e.stopPropagation()
    if(e.target.closest('[data-exit]'))return close()
    if(e.target.closest('[data-restart]'))return reset()
    if(e.target.closest('[data-pause]'))pause(!paused)
  })
  listen(hud,'pointerdown',e=>{
    const b=e.target.closest('[data-helm]')
    if(!b||paused||e.button!==0)return
    e.preventDefault()
    b.setPointerCapture(e.pointerId)
    b.classList.add('held')
    pointers.set(e.pointerId,b)
    taps.add(b.dataset.helm)
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(hud,type,e=>{
    const b=pointers.get(e.pointerId)
    if(!b)return
    pointers.delete(e.pointerId)
    if(![...pointers.values()].includes(b))b.classList.remove('held')
    if(type!=='pointerup')taps.delete(b.dataset.helm)
  })
  function input(){
    const fingers=new Set([...pointers.values()].map(b=>b.dataset.helm))
    const down=k=>held.has(k)||fingers.has(k)||taps.has(k)
    const axis=(a,b)=>Number(down(a))-Number(down(b))
    const z=down('KeyS')?-1:Number(down('KeyW')||fingers.has('KeyT'))
    const controls={x:axis('KeyD','KeyA'),z,up:down('Space'),down:down('KeyZ'),align:down('KeyG'),
      precision:down('KeyT'),reverse:down('KeyX'),roll:axis('KeyE','KeyQ'),boost:down('ShiftLeft')||down('ShiftRight')}
    taps.clear()
    return controls
  }
  function update(dt){
    if(disposed)return
    if(!paused){
      time+=dt
      mode.update(input(),dt,time)
      const status=mode.snapshot()
      if(phase!==status.phase){
        phase=status.phase
        if(phase!=='approach')clear()
        if(phase==='capture')sound.play('accept')
        if(phase==='docked')sound.play('hatchClose')
        if(phase==='retry')sound.play('remove')
        if(phase==='approach')sound.play('comm')
      }
      hud.dataset.phase=phase
    }
    const {x,y,z,bearing}=ship
    const c=Math.cos(bearing),s=Math.sin(bearing)
    const aspect=renderer.domElement.width/renderer.domElement.height
    if(camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix()}
    const arm=13*Math.max(1,.78/aspect)
    camera.position.set(x-s*arm,y+arm*.28,z+c*arm)
    camera.lookAt(x+s*65,y+.55,z-c*65)
    sky.position.copy(ship)
    craft.root.position.copy(ship)
    craft.root.rotation.y=-bearing
    craft.update(ship)
    detail.update(ship,time)
    renderer.render(scene,camera)
  }
  function dispose(){
    if(disposed)return
    disposed=true
    clear()
    events.abort()
    mode.dispose()
    detail.dispose()
    craft.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
    hud.remove()
    for(const node of underlying)node.inert=false
    root.classList.remove('kb-docking')
  }
  reset()
  return {update,dispose,snapshot:()=>({...mode.snapshot(),paused})}
}
