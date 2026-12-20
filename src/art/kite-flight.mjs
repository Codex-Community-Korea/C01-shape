import * as T from 'three'
import {createOrbit} from './earth.mjs'
import {createCraft} from '../pilot/craft.mjs'
import {addAirframeDetail} from '../pilot/airframe-detail.mjs'
import {createFittings} from '../pilot/fittings.mjs'
import {createDamageView} from '../pilot/damage-view.mjs'
import {createDamageAudio} from '../pilot/kite-audio-damage.mjs'
import {createCockpit} from '../pilot/cockpit.mjs'
import {createCockpitLumi} from './ground-detail.mjs'
import {createEquipmentView} from '../race/equipment-view.mjs'
import {createKiteDebris} from '../race/kite-debris.mjs'
import {createKiteWreck} from '../race/kite-wreck.mjs'
import {createIgnition} from '../race/ignition.mjs'
import {createDescent} from '../race/descent.mjs'
import {createHomecoming,approachWater} from '../race/homecoming.mjs'
import {createCinemaAudio} from '../race/cinema-audio.mjs'

const {smoothstep:smooth,clamp}=T.MathUtils

// One fitted hull serves the launch, active flight, atmospheric entry and sea.
// The race owns its simulation and receipt. Seeking a shot never steps either.
export function createKiteFlight(){
  let detail,fittings,damage
  function createModel(index){
    // Install parts before the orbit renderer batches the four exhaust meshes.
    const hull=createCraft(index)
    detail=addAirframeDetail(hull,index)
    fittings=createFittings(hull,index)
    damage=createDamageView(scene,hull,index)
    return {root:hull.root,update:hull.update,dispose(){
      damage.dispose()
      fittings.dispose()
      detail.dispose()
      hull.dispose()
    }}
  }
  const scene=new T.Scene(),orbit=createOrbit({createModel}),{camera}=orbit
  const cabin=createCockpit(camera)
  const pilotLumi=createCockpitLumi(scene,camera)
  const effects=createEquipmentView(orbit.scene)
  const mechanical=createDamageAudio()
  const cinema=new T.Group(),sun=new T.DirectionalLight(0xffe5ce,3.7)
  sun.position.set(-9,6,3)
  cinema.add(sun,new T.HemisphereLight(0xcdefff,0x526391,2.05))
  cinema.visible=false
  scene.add(orbit.scene,cinema,camera)
  const far=camera.far,haze=new T.Color(0xa7cff4)
  const pose={speed:0}
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let race,craft,launch,entry,sea,sound,seaAge=0,settling=0,disposed=false
  let debris,wreck,overlays,damageActive=false,quiet=false
  function unlock(){
    if(disposed)return
    sound??=createCinemaAudio()
    sound.unlock()
    mechanical.unlock()
  }
  function silence(){
    if(quiet)return
    quiet=true
    pilotLumi.hide()
    mechanical.update(race,true)
    sound?.update(null)
  }
  function reset(){
    wreck?.dispose()
    if(overlays)for(const part of overlays)part.visible=true
    debris?.dispose()
    debris=wreck=overlays=null
    launch?.dispose()
    entry?.dispose()
    sea?.dispose()
    effects.update(null)
    launch=entry=sea=null
    seaAge=settling=0
    if(cinema.visible){
      orbit.scene.add(craft.root)
      cinema.visible=false
      orbit.scene.visible=true
      scene.background=null
      camera.far=far
      camera.updateProjectionMatrix()
    }
    silence()
  }
  function arrive(t,time){
    if(!cinema.visible){
      cinema.visible=true
      orbit.scene.visible=false
      cinema.add(craft.root)
      craft.root.visible=true
      camera.far=5200
      camera.fov=52
      camera.updateProjectionMatrix()
    }
    // The space dome disappears when the cloud bank reaches the camera.
    scene.background=t>=7.83?haze:null
    if(t>=8.68){
      // Restore a settled cutter directly when resuming a completed ticket.
      const restored=!sea&&t>=10
      sea??=createHomecoming(cinema,race)
      seaAge=restored||reduced?.matches?6:t>=10?Math.max(seaAge,.34):t-9.66
      if(entry){
        entry.update(t,craft,camera)
        entry.dispose()
        entry=null
      }
      approachWater(race,seaAge,craft,camera)
      pose.speed=103*clamp(-seaAge/.98,0,1)
    }else{
      entry??=createDescent(cinema,race)
      entry.update(t,craft,camera)
      pose.speed=275-186*smooth(t,7.31,9.58)
    }
    detail.update(pose,time)
  }
  // Finish the rebound behind the result controls. Bound its rate and lifetime.
  function settle(dt){
    if(disposed||!sea||seaAge>=2.6||reduced?.matches||!(dt>0))return false
    settling+=dt
    if(settling<1/30)return false
    seaAge=Math.min(2.6,seaAge+settling)
    settling=0
    return approachWater(race,seaAge,craft,camera)
  }
  function breakUp(progress){
    if(!wreck){
      effects.update(null)
      wreck=createKiteWreck(orbit.scene,race)
      // The wreck splits the base hull. Detach the uncut cosmetic overlays
      // at the same instant so they cannot bridge the two moving halves.
      overlays=['airframe-skin','engine-glow','fittings'].map(name=>craft.root.getObjectByName(name)).filter(Boolean)
    }
    const seconds=clamp(progress,0,1)*wreck.duration
    wreck.update(seconds,craft,camera)
    for(const part of overlays)part.visible=seconds<.16
  }
  function render(link,time,low,progress=0,phase='flight',{view=0,muted=false,paused=false}={}){
    if(disposed)return
    const next=link.race
    const ignition=phase==='ignition'&&!next.result
    const landing=next.result?.outcome==='success'
    const crash=!!next.wreck
    const t=clamp(progress,0,1)*(ignition?4.25:10)
    const changed=next!==race
    if(changed||launch&&!ignition||wreck&&!crash||cinema.visible&&(!landing||sea&&t<8.68))reset()
    quiet=false
    if(changed&&damageActive){
      damage.update(null,0)
      damageActive=false
    }
    if(changed||!ignition&&!landing&&!wreck){
      race=next
      craft=orbit.render(link,time,low,0,ignition||landing||crash?0:view)
      if(changed)fittings.setModules({...race.ship.modules,weapon:race.equipment?.weapon,barrier:race.equipment?.barrier})
    }
    if(!ignition&&!landing&&!wreck&&race.zoneTargets){
      debris??=createKiteDebris(orbit.scene,race)
      // The economy preset normally clips at 650 m, inside the 720 m lock window.
      debris.update(time,low&&!race.ship.ammo)
    }
    const firstPerson=!ignition&&!race.result&&view===3
    cabin.update(race,firstPerson,time)
    pilotLumi.update(race,time,firstPerson,paused)
    // A pristine KITE also has a damage object. Wait for actual damage
    // before allocating vents or scanning rock impacts, then keep the full
    // animation alive through repairs, replay and the end of the flight.
    const d=race.ship.damage
    if(race.hits||race.result||d?.left||d?.right||d?.engine||d?.hull)damageActive=true
    if(damageActive)damage.update(race,time)
    if(ignition){
      launch??=createIgnition(orbit.scene,race)
      launch.update(t,craft,camera)
      orbit.launchView(race,time)
      pose.speed=320*smooth(t,.1,.74)*(.32+.68*smooth(t,1.02,2.63))*(1-smooth(t,3.44,4.21))
      detail.update(pose,time)
    }else if(crash)breakUp(progress)
    else if(landing)arrive(t,time)
    else{
      if(!firstPerson)detail.update(race.ship,time)
      effects.update(race,time)
    }
    // Leave impacts, proximity alerts and result cues to the existing mixer.
    mechanical.update(ignition?null:race,paused,muted)
    sound?.update(ignition?'ignition':landing?'descent':null,t,muted,paused)
  }
  function dispose(){
    if(disposed)return
    disposed=true
    reset()
    mechanical.dispose()
    sound?.dispose()
    pilotLumi.dispose()
    cabin.dispose()
    effects.dispose()
    orbit.dispose()
    sun.dispose()
    scene.clear()
  }
  return {scene,camera,render,settle,unlock,silence,dispose}
}
