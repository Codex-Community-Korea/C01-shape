import {Scene,PerspectiveCamera,Vector3,HemisphereLight,DirectionalLight,MathUtils} from 'three'
import {createCraft} from '../pilot/craft.mjs'
import {addAirframeDetail} from '../pilot/airframe-detail.mjs'
import {createCockpit} from '../pilot/cockpit.mjs'
import {createCockpitLumi} from './ground-detail.mjs'
import {createDamageView} from '../pilot/damage-view.mjs'
import {createSurvey} from '../pilot/survey.mjs'
import {createSurveyView} from '../pilot/survey-view.mjs'
import {createCrashEntry} from '../pilot/crash-entry.mjs'
import {createSurveyHud} from '../interface/approach.mjs'
import '../interface/kite-approach.css'

const clamp=n=>MathUtils.clamp(n,-1,1)
const warning=2.35, contact=5.9
const set=(node,value)=>{if(node.textContent!==value)node.textContent=value}

// The campaign owns the save and the skip action. Keep the same camera through
// orbital flight, impact and landing, then hand off just once to surface boarding.
export function createApproach({radio}={}){
  const scene=new Scene(),camera=new PerspectiveCamera(62,1,.08,12000)
  const fill=new DirectionalLight(0xffe8d6,1.45)
  fill.position.set(2,4,5)
  const craft=createCraft(0)
  const detail=addAirframeDetail(craft,0)
  const cockpit=createCockpit(camera)
  const pilotLumi=createCockpitLumi(scene,camera)
  const wound=createDamageView(scene,craft,0)
  scene.add(camera,craft.root,fill,new HemisphereLight(0xd4ebff,0xce7450,1.3))
  const mission=createSurvey(), state=mission.state
  const hud=createSurveyHud()
  const ui=document.getElementById('surveyView')
  ui.classList.add('kite-approach')
  ui.insertAdjacentHTML('beforeend',
    '<div class="ka-readout"><span></span><span></span></div>'+
    '<button type="button" class="ka-camera" aria-label="조종석과 외부 시점 전환"></button>'+
    '<div class="ka-impact" hidden><span></span><b></b></div>')
  const cameraButton=ui.querySelector('.ka-camera')
  const [speed,boost]=ui.querySelectorAll('.ka-readout span')
  const caption=ui.querySelector('.ka-impact')
  const quake=ui.querySelector('.sv-crack')
  const label=name=>ui.querySelector('[data-read="'+name+'"]')
  const lead=label('lead'),hint=label('hint')
  const marker=new Vector3(),aim=new Vector3(),offset=new Vector3()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let view,crash,entry,clock,phase,firstPerson,range,compact,toggle,alignTarget,steer,throttle
  const play=cue=>radio?.play(cue)
  function clear(){
    hud.clear()
    pilotLumi.hide()
    toggle=false
    alignTarget=null
    steer=throttle=0
  }
  function show(active){
    hud.show(active)
    if(!active)clear()
  }
  cameraButton.addEventListener('click',()=>{
    cameraButton.blur()
    toggle=true
  })
  function reset(){
    clear()
    crash?.dispose()
    crash=null
    view??=createSurveyView(scene)
    mission.reset()
    wound.update(null,0)
    clock=entry=range=0
    firstPerson=true
    compact=false
    phase='ready'
    caption.hidden=true
    ui.classList.remove('ka-simple','ka-fall')
    camera.fov=62
    camera.updateProjectionMatrix()
    craft.root.visible=false
    craft.update(state.ship)
    view.update(state,clock)
  }
  function impact(){
    phase='strike'
    clear()
    cockpit.update(state,false)
    wound.strike(state.impact.side,clock)
    view.dispose()
    view=null
    crash=createCrashEntry(scene,craft,camera,state)
    ui.classList.add('ka-fall')
    caption.hidden=false
    play('land')
  }
  function scan(input,dt){
    const pad=hud.read()
    const key=code=>!!(input.held?.has(code)||input.pressed?.has(code))
    const press=code=>input.pressed?.has(code)
    if(toggle||press('KeyC')){
      firstPerson=!firstPerson
      toggle=false
    }
    if(press('KeyV')){
      range=firstPerson?0:(range+1)%3
      firstPerson=false
    }
    if(press('KeyH')){
      compact=!compact
      ui.classList.toggle('ka-simple',compact)
    }
    steer=clamp((pad.x||input.x||Number(key('KeyD'))-Number(key('KeyA')))+(input.dx||0)*.075)
    const pitch=Number(key('ArrowUp'))-Number(key('ArrowDown'))
    throttle=pad.z||Number(key('KeyW'))-Number(key('KeyS'))||(!pitch?input.z:0)||0
    // G is an impulse in the pilot module. A held G (or touch throttle)
    // may issue another impulse only when a new signal becomes the target.
    const guide=(input.align||pad.align||key('KeyG'))&&!steer&&!pitch
    if(!guide)alignTarget=null
    const align=guide&&state.signalIndex>=0&&alignTarget!==state.signalIndex
    if(align)alignTarget=state.signalIndex
    const prior=state.count,wasReady=!state.started,alarmed=state.warning
    mission.step({
      x:steer,z:throttle,align,pressed:input.pressed,
      boost:input.boost||pad.boost||key('ShiftLeft')||key('ShiftRight'),
      pitch:clamp(pitch-(input.dy||0)*.075),roll:Number(key('KeyQ'))-Number(key('KeyE')),
      reverse:key('KeyX'),precision:key('KeyT'),vertical:Number(key('KeyU'))-Number(key('KeyZ'))
    },dt)
    if(wasReady&&state.started)play('launch')
    if(state.count>prior)play('scan')
    if(!alarmed&&state.warning)play('error')
    phase=state.warning?'alarm':state.started?'scan':'ready'
    if(state.hit)impact()
  }
  function step(input={},dt=1/60){
    if(phase!=='done' && dt>0 && Number.isFinite(dt)){
      dt=Math.min(.25,dt)
      clock+=dt
      if(!crash)scan(input,dt)
      else{
        const before=entry
        entry=Math.min(crash.duration,entry+dt)
        if(before<contact&&entry>=contact)play('land')
        if(entry+1e-8>=crash.duration)phase='done'
      }
    }
    return {done:phase==='done',landed:phase==='done',signals:state.count,reward:state.reward}
  }
  function pose(){
    const s=state.ship
    craft.root.position.copy(s)
    craft.root.rotation.set(s.pitch,-s.bearing,0,'YXZ')
    craft.root.visible=!firstPerson
    craft.update(s)
    if(firstPerson){
      camera.position.copy(s)
      camera.rotation.set(s.pitch,-s.bearing,s.bank,'YXZ')
    }else{
      offset.set(0,[3.6,6,1.9][range],[12,19,8.8][range]*Math.max(1,.9/camera.aspect))
      camera.position.copy(offset).applyQuaternion(craft.root.quaternion).add(craft.root.position)
      aim.set(0,1,-6).applyQuaternion(craft.root.quaternion).add(craft.root.position)
      camera.lookAt(aim)
    }
    camera.fov=(firstPerson?62:56)+(reduced.matches?0:s.boosting?7:Math.min(4,s.speed*.017))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    cockpit.update(state,firstPerson,clock)
    pilotLumi.update(state,clock,firstPerson)
  }
  function instruments(){
    const s=state.ship, target=state.signals[state.signalIndex]
    const distance=target?marker.copy(target).distanceTo(craft.root.position):0
    marker.set(0,0,0)
    if(target){
      marker.copy(target).applyMatrix4(camera.matrixWorldInverse)
      if(marker.z>=0)marker.set(marker.x<0?-2:2,0,0)
      else marker.applyMatrix4(camera.projectionMatrix)
    }
    // The host HUD subtracts its warning interval. KITE continues scanning until impact.
    hud.update({phase,age:crash?entry:Math.max(0,warning-state.remaining),
      signals:state.count,mask:state.mask,next:target?state.signalIndex:3,elapsed:state.elapsed,
      received:state.lastSignalIndex!==-1,last:state.lastSignalIndex===-1?-Infinity:state.lastSignalTime,
      ship:s,assisted:s.align,steer,throttle},marker,distance,30+warning,warning)
    if(crash){
      quake.style.opacity=reduced.matches?'0':String(Math.max(0,.9-entry*1.5))
      set(caption.firstElementChild,'KITE 01　/　신호 '+state.count+'개 회수')
      const side=state.impact.side<0?'좌측':'우측'
      set(caption.lastElementChild,entry<1.2?side+' 날개 파손 · 엔진 손상':entry<4.4?'대기권 진입':
        entry<contact?'비상 착륙':entry<7.4?'지면 접촉':'화성 불시착')
      return
    }
    set(speed,Math.round(s.speed)+' m/s')
    set(boost,'부스트 '+Math.ceil(s.boost)+'%')
    set(cameraButton,(firstPerson?'외부 시점':'조종석')+(document.body.classList.contains('touch')?'':'　C'))
    if(state.warning){
      set(lead,state.incoming.side<0?'좌측':'우측')
      set(hint,'후방 파편 접근 · 충격에 대비하세요')
    }else if(!target){
      set(lead,'루미')
      set(hint,state.count===3?'신호 3개 회수 완료':'놓친 신호는 기수를 돌려 다시 접근하세요')
    }
  }
  function render(){
    if(crash)crash.update(entry)
    else{
      pose()
      view.update(state,clock)
    }
    detail.update(crash?{}:state.ship,clock)
    wound.update(state,clock)
    instruments()
  }
  function snapshot(){
    const s=state.ship, target=state.signals[state.signalIndex]
    return {phase,index:s.index,x:s.x,y:s.y,z:s.z,speed:crash?s.speed*Math.max(0,1-entry/contact):s.speed,
      boost:s.boost,boosting:s.boosting,bearing:s.bearing,signals:state.count,mask:state.mask,
      next:target?state.signalIndex:3,assisted:s.align,elapsed:state.elapsed,
      age:crash?entry:Math.max(0,warning-state.remaining),remaining:state.remaining,
      target:target?{...target}:null,firstPerson,range,crashTime:entry,impact:state.impact?.side??0}
  }
  function dispose(){
    hud.dispose()
    crash?.dispose()
    view?.dispose()
    pilotLumi.dispose()
    cockpit.dispose()
    wound.dispose()
    detail.dispose()
    craft.dispose()
    scene.clear()
  }
  reset()
  return {scene,camera,reset,step,render,snapshot,show,clear,dispose}
}
