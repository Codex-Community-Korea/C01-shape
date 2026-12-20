import {addSuitDetail} from '../pilot/suit-detail.mjs'
import {addLumiDetail} from '../pilot/lumi-detail.mjs'
import {addDrillGrip} from '../pilot/drill-grip.mjs'
import {createDrillImpact} from '../pilot/drill-impact.mjs'
import {createEscort} from '../pilot/escort.mjs'
import {createLumiFlight} from '../pilot/lumi-flight.mjs'
import {createSurfaceCombat} from '../pilot/surface-combat.mjs'
import {createLumiRadio} from '../pilot/lumi-radio.mjs'
import {suitWarning} from '../surface/suit.mjs'

// The world owns the simulation, clock, saves and resident roster. Only the
// transient drill particles and escort orders hold references to a boarding.
export function createGroundDetail({scene,camera,crew,ground,work,suit,trip,director,restricted,practice}){
  const uniform=addSuitDetail(crew)
  const lumi=addLumiDetail(crew)
  const grip=addDrillGrip(crew)
  const lumiFrame={}
  let impact,escort,radio,combat,disposed=false,launching=false
  const blocked=()=>launching||!!director?.active||!!restricted?.()

  function release(){
    combat?.dispose()
    radio?.dispose()
    escort?.dispose()
    impact?.dispose()
    combat=radio=escort=impact=null
  }
  function reset(boarding,saved){
    if(disposed)return
    release()
    launching=false
    impact=createDrillImpact({scene,camera,boarding,work,trip,ground})
    escort=createEscort({scene,camera,boarding,work,suit,trip,saved,blocked})
    radio=createLumiRadio({scene,camera,boarding,work,suit,trip,crew,ground,blocked,
      companion:()=>escort?.companion})
    if(practice?.canvas)combat=createSurfaceCombat({...practice,scene,camera,ground,crew,boarding,work,suit,trip,
      isActive:()=>!blocked()&&practice.allowed()})
  }
  function endPractice(){return combat?.lower()??false}
  function command(pressed,held){
    combat?.command(pressed,held)
    if(escort)scene.userData.kiteEscort?.command(pressed)
  }
  function point(face,target){
    if(radio&&!blocked())scene.userData.lumiRadio?.point(face,target)
  }
  // Solve both hands after the walk pose, before the extractor samples Bit.
  function pose(time,low,inLaunch=false){
    if(disposed)return
    launching=inLaunch
    uniform.update(time,low)
    grip.update(time,low)
  }
  // Residents have already considered everyone in range this frame.
  function update(time,low,point){
    impact?.update(time,low,point)
    escort?.update(time)
    radio?.update(time,low)
    combat?.update(time,low)
    if(!disposed&&crew.lumi.visible){
      const voice=crew.lumi.userData.lumiRadio
      lumiFrame.mining=!!work.job
      lumiFrame.repairing=!!work.job?.repairing
      lumiFrame.alert=voice?.alert??(suit.state.oxygen<suitWarning || suit.state.health<suitWarning)
      lumiFrame.talking=voice?.talking
      lumiFrame.blink=voice?.blink
      lumi.update(time,low,lumiFrame)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    release()
    grip.dispose()
    lumi.dispose()
    uniform.dispose()
  }
  function save(){
    return escort?.save()??{members:[]}
  }
  return {reset,command,point,pose,update,dispose,save,endPractice,get armed(){return !!combat?.armed},
    practice:()=>combat?.snapshot()??null,get revision(){return escort?.revision??0}}
}

// Cockpit animation reads the same render time as the pilot. Keep paused
// and replay presentation flags local, never write them into the race.
export function createCockpitLumi(scene,camera){
  let companion,disposed=false,visible=false
  function hide(){
    if(!visible)return
    companion.update(null,0,false)
    visible=false
  }
  function update(state,time,firstPerson,paused=false){
    if(disposed)return
    if(!firstPerson)return hide()
    companion??=createLumiFlight(scene,camera)
    companion.update(paused?{...state,paused:true}:state,time,true)
    visible=true
  }
  function dispose(){
    if(disposed)return
    disposed=true
    visible=false
    companion?.dispose()
    companion=null
  }
  return {update,hide,dispose}
}
