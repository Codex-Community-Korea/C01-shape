import {pressureGlow} from './exhaust.js'
import {makeMissionSound} from './mission-sound.js'
import {flightLight} from './flight-light.js'

// A single damped seat response to a change of thrust. flyCam already owns
// continuous vibration, FOV and the directional impulse on contact.
function response(age){
 return age>0&&age<.54?Math.sin(23*age)*Math.exp(-9*age):0
}

export function makeMissionMotion(g,G){
 const sound=makeMissionSound(g,G)
 const light=flightLight(g,(G.renderTier??G.settings?.quality)==='low')
 let time=0,boost=false,released=-Infinity,tails
 function reset(){
  sound.reset()
  light.reset()
  if(tails)pressureGlow(tails,0,0)
  tails=null
  time=0
  boost=false
  released=-Infinity
 }
 function update(camera,pilot,flames,quiet,enabled){
  if(g.time<time)reset()
  time=g.time
  const effects=G.orbit?.externalFlightEffects===true
  const flying=g.surveyStarted&&!g.sortie?.active&&!g.result&&!g.wreck&&!g.docked
  const burn=!!(flying&&!g.impact&&g.boost)
  const edge=Number(burn)-Number(boost)
  if(edge<0)released=time
  boost=burn
  sound.update(enabled,effects,edge)

  const view=flying&&!quiet&&g.state==='run'&&!g.shot
  const age=burn?g.boostBurn:time-released
  light.update(pilot,view&&g.cockpit&&!g.impact,age)
  const kick=response(age)*(burn?1:-.52)
  // The lab's optional engine pass owns the same nozzle uniforms when enabled.
  const glow=view&&!effects&&!g.cockpit&&!g.impact&&(burn||age<.39)
  if(glow||tails){
   const heat=burn?.66+.34*g.fuel:Math.max(0,1-age/.39)**2*.66
   pressureGlow(flames,glow?heat:0,Math.max(0,kick))
   tails=glow?flames:null
  }
  if(!view)return
  if(g.impact){
   if(g.cockpit){
    const t=g.impact.elapsed
    const leak=response(t-.5),cutoff=response(t-1.42)
    pilot.position.x+=.019*leak*(g.scar?.direction?.x||0)
    pilot.position.z+=.016*cutoff
    pilot.rotation.x-=.011*cutoff
   }
   return
  }
  if(g.cockpit){
   pilot.position.z-=.029*kick
   pilot.rotation.x-=.014*kick
  }
  camera.translateZ((g.cockpit?.042:.32)*kick)
 }
 function dispose(){
  reset()
  light.dispose()
 }
 return {update,reset,mute:sound.mute,dispose}
}
