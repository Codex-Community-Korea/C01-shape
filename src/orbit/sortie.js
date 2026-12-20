import * as T from 'three'
import {berth,hover} from './berth.js'

const {smoothstep}=T.MathUtils
const seconds=2.4, surveySeconds=5
const options=new URLSearchParams(location.search).get('mods')?.split(',')
export const mods=Object.fromEntries(['fleet','lesson','route','feel','sound'].map(k=>[k,!options||options.includes(k)]))
export const reduced=matchMedia('(prefers-reduced-motion: reduce)')

// Keep the actual ship at the flight origin. Only the deck moves, so the
// handoff to flight is exact and the mission clock never pays for the shot.
export function sortie(scene) {
  const {bay,update}=berth()
  scene.add(bay)
  bay.visible=false
  const local=new T.Vector3(), aim=new T.Vector3(), shot=new T.PerspectiveCamera()
  return {
    bay, active:true, elapsed:0, idle:0, drive:0, survey:false,
    get visible(){return this.active&&this.elapsed<(this.survey?4.8:2.32)},
    get inCockpit(){return this.survey&&this.elapsed>=1.85},
    skip(){this.active=false;this.drive=0;bay.visible=false},
    reset(){this.active=true;this.elapsed=this.drive=0;bay.visible=false},
    step(g,dt){
      if(!this.active)return
      this.survey=g.mission==='survey'
      if(g.state==='run'){
        this.elapsed+=Math.min(dt,.1)
        if(reduced.matches||this.elapsed>=(this.survey?surveySeconds:seconds)-1e-8)this.skip()
      }
      if(g.state!=='pause'&&!reduced.matches)this.idle+=Math.min(dt,.1)
    },
    frame(g,rig,camera,flames,post){
      const t=this.elapsed, settle=smoothstep(t,.05,1.65), ease=1-settle
      const travel=this.survey?62*(Math.max(0,t-3.2)/1.8)**2.5:82*Math.max(0,t-.30)**3/(3*(seconds-.30)**2)
      bay.visible=this.visible
      bay.quaternion.copy(g.attitude)
      bay.position.set(0,0,travel).applyQuaternion(g.attitude)
      update(this.idle,travel,this.survey?t:null,g.shipIndex)
      if(this.survey){
        // Both jaws are clear before the ship lifts. Hold the real sky at
        // flight orientation across the cut from the gantry to the pilot.
        rig.position.add(local.set(0,.23*smoothstep(t,.72,1.55),0).applyQuaternion(g.attitude))
        if(!this.inCockpit){
          // Keep the aft engines clear of the lower-left briefing. On tall
          // displays the transmission occupies the bottom of the whole view.
          const narrow=innerWidth<700||camera.aspect<1.2
          const offset=T.MathUtils.clamp((1200-innerWidth)*.007,0,2.35)
          const track=smoothstep(t,.08,1.88)
          const back=Math.max(11.8,8.2/camera.aspect)
          camera.position.set((narrow?2.55:5.6)*(1-track),3.42+.62*track,back-3.25*track).applyQuaternion(g.attitude)
          camera.up.set(0,1,0).applyQuaternion(g.attitude)
          const x=narrow?0:-3.25-offset, y=narrow?-.17*back:.1-.42*offset
          camera.lookAt(aim.set(x*(1-track),y*(1-track)+1.1*track,-2.45*track).applyQuaternion(g.attitude))
          camera.fov=49+7*track
        }else{
          const latch=smoothstep(t,1.85,2.35)
          camera.translateY(.23*(1-smoothstep(t,1.85,2.85)))
          camera.rotateX(-.058*(1-latch))
          camera.fov+=3.2*smoothstep(t,3.2,4.4)*(1-smoothstep(t,4.4,4.97))
        }
        camera.updateProjectionMatrix()
        // Reuse the course lamp. flyCam returns it to the flight rig on skip.
        if(g.fx?.gateLight){
          const sweep=4*Math.sin(this.idle*1.18)
          g.fx.gateLight.position.set(1.4,4.8,2.6-sweep).applyQuaternion(g.attitude)
          g.fx.gateLight.intensity=43*(1-smoothstep(t,1.33,1.85))
        }
      }else{
        if(!reduced.matches)hover(rig,this.idle,ease)
        rig.position.add(local.set(0,.42*smoothstep(t,0,.6)*(1-smoothstep(t,.62,1.82)),0).applyQuaternion(g.attitude))
      }
      const burn=this.drive=this.survey?
        (.28*smoothstep(t,.16,1.42)+.72*smoothstep(t,2.55,4.45))*(1-smoothstep(t,4.53,5)):
        smoothstep(t,0,.46)*(1-smoothstep(t,1.95,seconds))
      for(const tail of flames){
        tail.visible=true
        tail.scale.set(1,1,.10+.91*burn)
        const drive=tail.userData.drive
        drive.clock.value=this.idle;drive.power.value=.11+.87*burn
      }
      if(!this.survey&&!g.cockpit&&!g.shot){
        const narrow=innerWidth<1050
        const z=Math.max(14,13/camera.aspect)
        shot.position.set(narrow?1.3:4.9,3.2,z).applyQuaternion(g.attitude)
        shot.up.set(0,1,0).applyQuaternion(g.attitude)
        shot.lookAt(aim.set(narrow?0:-3.25,narrow?-2.1:.15,0).applyQuaternion(g.attitude))
        camera.position.lerp(shot.position,ease)
        camera.quaternion.slerp(shot.quaternion,ease)
        camera.fov+=(51-camera.fov)*ease+3.5*smoothstep(t,.75,1.57)*(1-smoothstep(t,1.58,seconds))
        camera.updateProjectionMatrix()
      }
      post.uniforms.rush.value=.22*burn*(this.survey?smoothstep(t,3.2,4.6):smoothstep(t,.4,1.65))
      post.uniforms.clock.value=this.idle
    }
  }
}

// Both voices feed the existing engine bus, including its volume and mute.
// No extra nodes are allocated per frame or on repeat launches.
export function engineLayers(audio,output) {
  const turbine=audio.createOscillator(),low=audio.createOscillator()
  const band=audio.createBiquadFilter(),level=audio.createGain()
  turbine.type='sawtooth';low.type='sine'
  band.type='lowpass';band.Q.value=.58;level.gain.value=0
  turbine.connect(band);band.connect(level);low.connect(level);level.connect(output)
  turbine.start();low.start()
  return (power,speed,boost)=>{
    const now=audio.currentTime
    const spool=Math.min(1,power*.66+speed/890+boost*.2)
    low.frequency.setTargetAtTime(44+42*spool,now,.09)
    turbine.frequency.setTargetAtTime(89+211*spool,now,.18)
    band.frequency.setTargetAtTime(132+530*spool,now,.12)
    level.gain.setTargetAtTime(.17+.27*spool,now,.07)
  }
}
