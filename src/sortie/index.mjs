import {createMission,dt} from './mission.mjs'
import {createView} from './view.mjs'
import {createSound} from './sound.mjs'
import {createReport} from './report.mjs'
export const bindings=['KeyA','KeyS','KeyD','KeyW','KeyX','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
  'ShiftLeft','ShiftRight','KeyQ','KeyE','KeyP','KeyK','KeyM','KeyB','KeyV','Digit1','Digit2','Digit3','Digit4','Digit5','Escape','Enter','Space']

// The host owns pausing the campaign and any decision about rewards.
// An embedded run reports only once. No storage, race ledger or route is mutated.
export function mountSortie(root,team,options={}){
  const sound=createSound()
  if(options.muted)sound.mute(true)
  const held=new Set(),keyboard=new Set(),pointers=new Map(),taps=new Set()
  const abort=new AbortController()
  let view,raf,disposed=false,reported=false,muted=false
  const mission=createMission(team,options,(event,position)=>{
    view?.effect(event,position)
    if(event!=='reset')sound.play(event)
  })
  const {g,press,tick,start}=mission
  g.muted=muted=!!options.muted
  g.touch=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches
  view=createView(root,g,team.createCraft,options.low??navigator.hardwareConcurrency<=4)
  if(options.entry!=null)start(options.entry)
  const on=(target,name,fn)=>target.addEventListener(name,fn,{signal:abort.signal,capture:true})
  function quit(status){
    if(reported||!options.onFinish)return
    reported=true
    const result=createReport(g,status)
    dispose()
    options.onFinish(result)
  }
  function sync(){
    held.clear()
    for(const key of keyboard)held.add(key)
    for(const keys of pointers.values())for(const key of keys)held.add(key)
  }
  function clear(){
    held.clear();keyboard.clear();pointers.clear();taps.clear()
    g.stick=null
  }
  function command(code){
    sound.unlock()
    if(code==='KeyM'){g.muted=muted=!muted;sound.mute(muted);return}
    if(options.onFinish && code==='Escape')return quit(g.mode==='ending'?'clear':'abort')
    press(code)
    if(g.mode!=='play')clear()
    // A quick missile or pulse tap may end before the next simulation step.
    else if(code==='Space'||code==='KeyK'||code==='Mouse0')taps.add(code)
  }
  function input(e){
    if(e.type==='keyup'&&keyboard.delete(e.code))sync()
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select'))return
    // The host listens on document even while its hangar or report is inert.
    if(!bindings.includes(e.code)){
      if(options.onFinish&&['KeyR','Digit6','Tab'].includes(e.code)){
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.type==='keyup'||e.repeat)return
    command(e.code)
    if(!disposed&&g.mode==='play'){keyboard.add(e.code);sync()}
  }
  on(window,'keydown',input)
  on(window,'keyup',input)
  function move(e){
    // While a mouse button is held, Pointer Events report other button
    // changes as pointermove. Release fire as soon as the left button lifts.
    if(e.pointerType==='mouse'&&g.mode==='play'){
      if(!(e.buttons&1)&&pointers.delete(e.pointerId))sync()
      if(e.buttons===3&&(e.button===0||e.button===2))down(e)
      return
    }
    if(e.pointerId!==g.stick?.id)return
    const dx=e.clientX-g.stick.x,dy=e.clientY-g.stick.y
    const magnitude=Math.max(1,Math.hypot(dx,dy))
    const keys=[]
    if(Math.abs(dx)>Math.max(5,magnitude*.37))keys.push(dx<0?'KeyA':'KeyD')
    if(Math.abs(dy)>Math.max(5,magnitude*.37))keys.push(dy<0?'KeyW':'KeyS')
    g.stick.dx=dx/Math.max(magnitude,35)
    g.stick.dy=dy/Math.max(magnitude,35)
    pointers.set(e.pointerId,keys)
    sync()
  }
  on(root,'pointermove',move)
  function down(e){
    if(e.button===2){command('KeyX');return}
    if(e.button!==0)return
    const key=view.actionAt(e)
    if(key==='stick'){
      if(g.stick)return
      sound.unlock()
      g.stick={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0}
      move(e)
    }else{
      if(!key)return
      command(key)
      if(disposed||g.mode!=='play'||!['KeyK','Mouse0'].includes(key))return
      pointers.set(e.pointerId,[key])
      sync()
    }
    if(root.hasPointerCapture(e.pointerId)===false&&e.isTrusted)root.setPointerCapture(e.pointerId)
  }
  on(root,'pointerdown',down)
  on(root,'contextmenu',e=>e.preventDefault())
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(window,type,e=>{
    if(g.stick?.id===e.pointerId)g.stick=null
    if(pointers.delete(e.pointerId))sync()
  })
  // The score has seven themes. Reuse the ascent theme during the guided descent.
  const music=()=>g.chapter===7?2:g.chapter
  let holdIntermission=false
  function blur(){
    clear()
    if(g.mode==='play')press('KeyP')
    // Neither the victory animation nor the repair countdown accepts P.
    // Freeze both so a background window cannot start the next fight.
    holdIntermission=g.mode==='victory'||g.mode==='service'
    sound.update(music(),false)
  }
  function refocus(){
    if(holdIntermission)last=performance.now()
    holdIntermission=false
  }
  on(window,'blur',blur)
  on(window,'focus',refocus)
  on(document,'visibilitychange',()=>{
    if(document.hidden)blur()
    else if(document.hasFocus())refocus()
  })
  let last=performance.now(),bank=0,sceneTime=0
  function step(seconds,keys=held){
    bank+=g.mode==='play' && g.hitStop && !options.manual ? seconds*.48:seconds
    while(bank+1e-9>=dt){
      if(taps.size){
        tick(new Set([...keys,...taps]))
        taps.clear()
      }else tick(keys)
      bank-=dt
    }
    if(g.mode!=='play'&&(held.size||g.stick))clear()
    const frozen=g.mode==='paused'||g.mode==='lost'||g.mode==='armory'
    if(!frozen)sceneTime+=seconds
    sound.update(music(),g.mode==='play')
    view.draw(frozen?0:seconds,sceneTime)
    if(g.mode==='complete')quit('clear')
  }
  function frame(now){
    if(!document.hidden&&!holdIntermission)step(Math.max(0,Math.min(.12,(now-last)/1000)),held)
    last=now
    if(!disposed)raf=requestAnimationFrame(frame)
  }
  function dispose(){
    if(disposed)return
    disposed=true
    cancelAnimationFrame(raf)
    abort.abort()
    clear()
    view.dispose()
    sound.dispose()
  }
  step(0,held)
  if(!options.manual)raf=requestAnimationFrame(frame)
  function snapshot(){
    return {ready:true,mode:g.mode,chapter:g.chapter,phase:g.phase,points:g.points,kills:g.kills,
      hp:g.hp,shield:g.ship.shield,ammo:g.ship.ammo,shots:g.ship.shots,energy:Math.round(g.energy),
      lock:g.lock?.kind??'',weapon:g.weapon,x:+g.ship.x.toFixed(2),y:+g.ship.y.toFixed(2),
      barrier:g.barrier,laser:!!g.laser,modules:{...g.ship.modules},stock:{...g.stock},
      reentry:g.reentry&&{passed:g.reentry.passed,missed:g.reentry.missed,heat:Math.round(g.reentry.heat),
        aligned:g.reentry.aligned,target:g.reentry.target},
      time:+g.t.toFixed(2),retries:g.retries,grazes:g.grazes,flux:g.flux,bossHp:g.boss?.hp??0}
  }
  return {dispose,snapshot,...(options.manual?{step,g,held,start,press,tick}:{})}
}
