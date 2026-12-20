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
    '<button type="button" class="ka-camera" aria-label="조종석과 외부 시점 전환" aria-keyshortcuts="C" title="C 시점 전환 · V 외부 시점 거리"></button>'+
    '<div class="ka-impact" hidden><span></span><b></b></div>')
  ui.querySelector('.sv-input').insertAdjacentHTML('beforeend',
    '　<kbd>↑ ↓</kbd> 기수　<kbd>Q E</kbd> 롤　<kbd>H</kbd> 계기')
  const cameraButton=ui.querySelector('.ka-camera')
  const [speed,boost]=ui.querySelectorAll('.ka-readout span')
  const caption=ui.querySelector('.ka-impact')
  const quake=ui.querySelector('.sv-crack')
  const label=name=>ui.querySelector('[data-read="'+name+'"]')
  const lead=label('lead'),hint=label('hint'),timer=label('clock'),seconds=label('seconds')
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
    if(!active){
      clear()
      crash?.dispose()
      view?.dispose()
      crash=view=null
    }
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
    // A collision can occur between rendered frames or on a camera toggle.
    // Capture the final cockpit/chase transform before the entry shot owns it.
    pose()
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
    const pitchKeys=Number(key('ArrowUp'))-Number(key('ArrowDown'))
    const pitch=clamp(pitchKeys-(input.dy||0)*.075)
    const roll=Number(key('KeyQ'))-Number(key('KeyE'))
    const vertical=Number(key('KeyU'))-Number(key('KeyZ'))
    throttle=pad.z||Number(key('KeyW'))-Number(key('KeyS'))||(!pitchKeys?input.z:0)||0
    // The pilot starts a 0.6 s correction on a rising edge and cancels it on
    // release. Hold the input through the correction, rearming once per signal.
    const guide=(input.align||pad.align||key('KeyG'))&&!steer&&!pitch&&!roll&&!vertical&&!state.ship.flip
    const next=guide&&state.signalIndex>=0?state.signalIndex:null
    const align=next!==null&&(alignTarget===null||alignTarget===next)
    alignTarget=next
    const prior=state.count,wasReady=!state.started,alarmed=state.warning
    mission.step({
      x:steer,z:throttle,align,pressed:input.pressed,
      boost:input.boost||pad.boost||key('ShiftLeft')||key('ShiftRight'),
      pitch,roll,vertical,reverse:key('KeyX'),precision:key('KeyT')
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
        if(before<.5&&entry>=.5)play('error')
        if(before<1.42&&entry>=1.42){
          wound.strike(state.impact.side,clock)
          play('land')
        }
        if(before<contact&&entry>=contact)play('land')
        if(before<7.42&&entry>=7.42)play('click')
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
    if(!firstPerson||state.hit)craft.update(s)
    if(firstPerson){
      camera.position.copy(s)
      camera.rotation.set(s.pitch,-s.bearing,s.bank,'YXZ')
    }else{
      offset.set(0,[3.6,6,1.9][range],[12,19,8.8][range]*Math.max(1,.9/camera.aspect))
      camera.position.copy(offset).applyQuaternion(craft.root.quaternion).add(craft.root.position)
      aim.set(0,1,-6).applyQuaternion(craft.root.quaternion).add(craft.root.position)
      camera.lookAt(aim)
    }
    const fov=(firstPerson?62:56)+(reduced.matches?0:s.boosting?7:Math.min(4,s.speed*.017))
    if(camera.fov!==fov){
      camera.fov=fov
      camera.updateProjectionMatrix()
    }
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
    // KITE keeps collecting signals through the warning. Keep the last
    // marker visible until impact, even while showing the collision alert.
    const scanningAlert=phase==='alarm'&&!!target
    hud.update({phase:scanningAlert?'scan':phase,age:crash?entry:Math.max(0,warning-state.remaining),
      signals:state.count,mask:state.mask,next:target?state.signalIndex:3,elapsed:state.elapsed,
      received:state.lastSignalIndex!==-1,last:state.lastSignalIndex===-1?-Infinity:state.lastSignalTime,
      ship:s,assisted:s.align,steer,throttle},marker,distance,state.elapsed+state.remaining+warning,warning)
    if(crash){
      quake.style.opacity=reduced.matches?'0':String(Math.max(0,.9-entry*1.5))
      set(caption.firstElementChild,'KITE 01　/　신호 '+state.count+'개 회수')
      const side=state.impact.side<0?'좌측':'우측'
      set(caption.lastElementChild,entry<1.42?side+' 날개 파손 · 엔진 손상':entry<2.79?'2차 폭발 · 주 엔진 정지':
        entry<4.4?'대기권 진입':entry<contact?'비상 착륙':entry<7.42?'지면 접촉':'화성 불시착 · 해치 개방')
      return
    }
    set(speed,Math.round(s.speed)+' m/s')
    set(boost,'부스트 '+Math.ceil(s.boost)+'%')
    const touch=document.body.classList.contains('touch')
    set(cameraButton,(firstPerson?'외부 시점':'조종석')+(touch?'':'　C'))
    if(state.warning){
      if(scanningAlert){
        ui.classList.add('danger')
        set(timer,'충돌 경보')
      }
      set(lead,state.incoming.side<0?'좌측':'우측')
      set(hint,'후방 파편 접근 · 충격에 대비하세요')
    }else if(!target){
      // An overshot signal can be recovered. The flight clock is still running.
      set(timer,state.count===3?'조사 완료':'남은 비행 시간')
      set(seconds,state.remaining.toFixed(1)+' s')
      set(lead,'루미')
      set(hint,state.count===3?'신호 3개 회수 완료':touch?'제동 후 선회해 다시 접근하세요':'S로 제동 후 X로 후진하세요')
    }else if(phase==='scan'&&!s.align&&s.speed>=28&&state.elapsed-state.lastSignalTime>1.33){
      // An external camera looks down at the ship. Use the nose, not the
      // screen centre, to decide whether altitude correction is necessary.
      const dx=target.x-s.x,dz=s.z-target.z
      const ahead=dx*Math.sin(s.bearing)+dz*Math.cos(s.bearing)
      const side=dx*Math.cos(s.bearing)-dz*Math.sin(s.bearing)
      const height=(target.y-s.y)*Math.cos(s.pitch)-ahead*Math.sin(s.pitch)
      if(ahead>0&&Math.abs(height)>Math.max(state.radius,Math.abs(side))){
        set(lead,touch?'가속 + 정렬':height>0?'↑':'↓')
        set(hint,touch?'다시 길게 눌러 정렬하세요':'기수 조절 · G를 길게 눌러 정렬')
      }else if(alignTarget!==null&&(ahead<0||Math.abs(side)>state.radius)){
        set(lead,touch?'가속 + 정렬':'G')
        set(hint,'다시 길게 눌러 정렬하세요')
      }
    }
  }
  function render(){
    if(crash)crash.update(entry)
    else{
      pose()
      view.update(state,clock)
    }
    if(crash||!firstPerson)detail.update(crash?{}:state.ship,clock)
    if(crash)wound.update(state,clock)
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
