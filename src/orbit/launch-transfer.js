import {LIFT_START} from './pad-lift.mjs'
import * as T from 'three'
import {line} from './circuits.mjs'
import {createLaunchSite} from './launch-site.js'

const {smoothstep,lerp}=T.MathUtils
const {sin,PI}=Math

// Continue the surface rig's final 38 m vertical lift in the flight scene.
// Only the visual rig moves. No gate, hit, enemy or stopwatch runs until
// the pilot is back in the seat and presses the accelerator.
export function createLaunchTransfer(scene,G,g){
 const site=createLaunchSite(scene,G)
 const eye=new T.Vector3(),aim=new T.Vector3()
 const oldUp=new T.Vector3(0,1,0)
 // One fixed departure heading points down the first leg. There is no
 // steering correction once the player takes control.
 const bearing=line(1,270)
 const heading=Math.atan2(-bearing.x,-bearing.z)
 const elevation=Math.atan2(bearing.y,Math.hypot(bearing.x,bearing.z))
 const level=new T.Euler(elevation,heading,0,'YXZ')
 const end=2.9
 let still=G.cine?.cur?.padFrame
 if(still)G.cine.cur.padFrame=null
 let elapsed=0
 return {
  active:true,
  align(){g.attitude.setFromEuler(level)},
  advance(dt){
   elapsed=Math.min(end,elapsed+Math.min(.08,dt))
   this.active=elapsed<end
   return !this.active
  },
  pose(rig,pilot,flames,camera){
   const t=elapsed, tilt=smoothstep(t,.09,2.27)
   const climb=t/2.54
   const y=LIFT_START*Math.max(0,1-climb)**1.48
   const zoom=smoothstep(t,.39,2.23)
   // Start at the same rear quarter as the pad camera. Follow the
   // upward velocity, leveling into the first canyon marker.
   const yaw=heading*tilt,pitch=lerp(PI*.5,elevation,tilt)
   const bank=-.14*sin(PI*tilt)
   const outside=t<2.27
   rig.visible=outside
   pilot.visible=!outside
   if(outside){
    rig.position.set(0,y,0)
    rig.rotation.set(pitch,yaw,bank,'YXZ')
    const wide=Math.max(1,1.28/camera.aspect)
    eye.set(lerp(-21.6,-3.45,zoom),lerp(6,.3,zoom),lerp(32.4,11.4,zoom)).multiplyScalar(wide)
    aim.set(.41*zoom,lerp(-11.85*wide,.62,zoom),-zoom*1.36)
    camera.position.copy(rig.position).add(eye)
    camera.up.copy(oldUp)
    camera.lookAt(aim.add(rig.position))
    camera.fov=lerp(65,56,zoom)
    for(const tail of flames){
     tail.visible=true
     tail.scale.z=1.05-.25*tilt
     const drive=tail.userData.drive
     if(drive){drive.power.value=.85-.46*tilt;drive.clock.value=t+4.25}
    }
   }else{
    // The cockpit is already mounted on the camera by flyCam.
    const settle=1-smoothstep(t,2.27,end)
    camera.position.y+=y
    camera.rotateX(-.092*settle)
    camera.rotateZ(.026*settle)
   }
   camera.updateProjectionMatrix()
  },
  overlay(ctx,W,H){
   // The same 11% letterbox as the ground pass opens into the HUD.
   const bar=Math.round(H*.11*(1-smoothstep(elapsed,.54,2.23)))
   if(bar){
    ctx.save()
    const haze=1-smoothstep(elapsed,.02,1.46)
    ctx.fillStyle='rgba(225,210,224,'+.28*haze+')'
    ctx.fillRect(0,0,W,H)
    ctx.fillStyle='#000'
    ctx.fillRect(0,0,W,bar);ctx.fillRect(0,H-bar,W,bar)
    ctx.restore()
   }
   if(still){
    ctx.save()
    ctx.globalAlpha=1-smoothstep(elapsed,0,.55)
    ctx.drawImage(still,0,0,W,H)
    ctx.restore()
    if(elapsed>=.55)still=null
   }
   const u=smoothstep(elapsed,.27,.66)*(1-smoothstep(elapsed,2.08,2.36))
   if(u<=0)return
   const width=Math.min(W-32,322)
   ctx.save()
   ctx.globalAlpha=u
   ctx.fillStyle='rgba(10,19,26,.82)'
   ctx.beginPath();ctx.roundRect((W-width)/2,H*.81,width,38,8);ctx.fill()
   ctx.font='600 15px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillStyle='#bffbff'
   ctx.fillText('루미　기지 이탈. 정면이 붉은 협곡이에요!',W/2,H*.81+19,width-16)
   ctx.restore()
  },
  dispose(){still=null;this.active=false;site.dispose()}
 }
}
