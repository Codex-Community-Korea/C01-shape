import { delta } from '../planet/terrain.mjs'

const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x))
const blend = (a,b,k) => a+(b-a)*k
const angle = x => Math.atan2(Math.sin(x),Math.cos(x))

export function createRideView(camera,ground) {
  let heading, velocity, orbit, tilt, idle, eyeY, aimX, aimY, aimZ, posed

  function reset() {
    heading = eyeY = aimX = aimY = aimZ = posed = undefined
    velocity = orbit = tilt = idle = 0
  }

  function follow(p,yaw,speed,input={},dt=1/60) {
    if (camera.fov !== 58) {
      camera.fov = 58
      camera.updateProjectionMatrix()
    }
    if (heading === undefined) {
      heading = yaw
      velocity = speed
    }
    heading += angle(yaw-heading)*(1-Math.exp(-6*dt))
    velocity = blend(velocity,speed,1-Math.exp(-4*dt))

    const {dx=0,dy=0} = input
    if (dx || dy) {
      orbit = clamp(orbit+dx*.005,-Math.PI,Math.PI)
      tilt = clamp(tilt+dy*.004,-.3,.88)
      idle = 0
    } else if ((idle+=dt) > .4) {
      const decay = Math.exp(-3.2*dt*Math.min(1,(idle-.4)*2))
      orbit *= decay
      tilt *= decay
    }

    const s = Math.sin(heading+orbit), c = Math.cos(heading+orbit)
    const distance = 7.5, back = distance*Math.cos(tilt)
    const x = p.x-s*back, z = p.z+c*back
    const floor = ground.height(x,z)
    const rise = .8*(floor-p.y)+distance*Math.sin(tilt)+Math.abs(velocity)*.03

    // Project each ridge's clearance onto the camera end of the sight line.
    const hub = p.y+1.1
    let minimum = floor+.8
    for (let i=1; i<20; i++) {
      const t = i/20
      const h = ground.height(p.x-s*back*t,p.z+c*back*t)
      minimum = Math.max(minimum,hub+(h+.45-hub)/t)
    }
    const desired = Math.max(minimum+.3,p.y+3.55+rise)
    eyeY = Math.max(minimum,blend(eyeY ?? desired,desired,1-Math.exp(-10*dt)))
    camera.position.set(x,eyeY,z)

    // Ease the look-ahead back to the rover during a sideways or high orbit.
    const forward = Math.max(0,Math.cos(orbit))*Math.cos(tilt)**2
    const lead = velocity*.14*forward
    const tx = p.x+s*lead, tz = p.z-c*lead
    const lag = Math.exp(-14*dt)*forward
    // Keep the previous aim on the nearest copy of the terrain.
    aimX = tx+delta((aimX ?? tx)-tx)*lag
    aimZ = tz+delta((aimZ ?? tz)-tz)*lag
    const ty = p.y+1.25+clamp(ground.height(aimX,aimZ)-p.y,-.85,.85)
    aimY = blend(aimY ?? ty,ty,1-lag)
    camera.lookAt(aimX,aimY,aimZ)
  }

  function pose(model,p,yaw,dt=1/60) {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const halfTrack = .94, halfBase = .95
    const wheel = (x,z) => ground.height(p.x+x*c-z*s,p.z+x*s+z*c)
    const fl = wheel(-halfTrack,-halfBase), fr = wheel(halfTrack,-halfBase)
    const bl = wheel(-halfTrack,halfBase), br = wheel(halfTrack,halfBase)
    const pitch = Math.atan2(fl+fr-bl-br,4*halfBase)
    const roll = Math.atan2((fr+br-fl-bl)*Math.cos(pitch),4*halfTrack)
    // Let the suspension settle at rest and track the ground faster at speed.
    const travel = Math.hypot(delta(p.x-model.position.x),delta(p.z-model.position.z))
    const k = posed === model ? 1-Math.exp(-20*dt-5*travel) : 1
    const r = model.rotation
    r.set(blend(r.x,pitch,k),-yaw,blend(r.z,roll,k),'YXZ')
    // Rest on the higher diagonal when the four contacts are not coplanar.
    model.position.set(p.x,Math.max(fl+br,fr+bl)*.5,p.z)
    posed = model
  }

  reset()
  return {reset,follow,pose}
}
