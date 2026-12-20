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
import {createHomecoming} from '../race/homecoming.mjs'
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
  let race,craft,launch,entry,sea,spray,sound,seaAge=0,disposed=false
  let debris,wreck,overlays
  function unlock(){
    if(disposed)return
    sound??=createCinemaAudio()
    sound.unlock()
    mechanical.unlock()
  }
  function silence(){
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
    launch=entry=sea=spray=null
    seaAge=0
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
  function showSea(t,time){
    if(!sea){
      entry?.dispose()
      entry=null
      sea=createHomecoming(cinema,race)
      spray=cinema.getObjectByName('contact-spray')
    }
    const age=Math.max(0,t-9.35)
    spray.visible=t>=9.35
    if(age>seaAge)sea.update(race,age-seaAge)
    seaAge=age
    const s=race.ship,glide=1-smooth(t,8.86,9.35),turn=smooth(t,8.9,10)
    const bob=.22*Math.sin(10*age)*Math.exp(-3.9*age)+.045*Math.sin(time*2.4)
    const rise=glide*4.2+bob
    craft.root.position.set(s.x,s.y-.7+rise,s.z)
    craft.root.rotation.set(.033*glide,-s.bearing*turn,.02*Math.sin(time*2.5),'YXZ')
    pose.speed=89*glide
    craft.update(pose)
    detail.update(pose,time)
    const arm=(10.6+1.4*turn)*Math.min(2.05,Math.max(1,1.02/camera.aspect))
    camera.position.set(s.x+arm*Math.sin(.72*turn),s.y+2.43+rise+.41*turn,s.z+arm*Math.cos(.72*turn))
    camera.lookAt(s.x,s.y-.47+rise,s.z)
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
    if(t>=8.9){showSea(t,time);return}
    entry??=createDescent(cinema,race)
    entry.update(t,craft,camera)
    pose.speed=275-186*smooth(t,7.31,9.58)
    detail.update(pose,time)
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
    if(changed||launch&&!ignition||wreck&&!crash||cinema.visible&&(!landing||sea&&t<8.9))reset()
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
    if(changed||race.hits||race.ship.damage)damage.update(race,time)
    if(ignition){
      launch??=createIgnition(orbit.scene,race)
      launch.update(t,craft,camera)
      pose.speed=Math.min(320,t*180)*(1-smooth(t,2.74,4.21))
      detail.update(pose,time)
    }else if(crash)breakUp(progress)
    else if(landing)arrive(t,time)
    else{
      detail.update(race.ship,time)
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
  return {scene,camera,render,unlock,silence,dispose}
}
