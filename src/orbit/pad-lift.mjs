import { MathUtils } from 'three'

// The flight scene starts at -39 m, its launch terrace at -77 m.
// The surface pad deck is 1 m above the terrace. Measure to the actual
// hull centre, which differs between the six engine layouts.
export const PAD_DEPARTURE=7.1
export const LIFT_START=-39
const ignition=4.2
export function padLift(t,center){
  const u=MathUtils.clamp((t-ignition)/(PAD_DEPARTURE-ignition),0,1)
  return {rise:(LIFT_START+76-center)*u*u,blend:MathUtils.smoothstep(u,0,1)}
}

export function padCamera(cam,base,center,blend){
  const {lerp}=MathUtils, fit=Math.max(1,1.28/cam.aspect)
  // The surface +X axis maps to flight +Z. Match the first exterior
  // view in launch-transfer, accounting for the pad's 1.38x cradle.
  const scale=1.38*fit
  cam.position.set(base.x+lerp(15*fit,32.4*scale,blend),
    base.y+center+lerp(1,6*scale,blend),base.z+lerp(15*fit,21.6*scale,blend))
  cam.lookAt(base.x,base.y+center-11.85*scale*blend,base.z)
  cam.fov=lerp(55,65,blend)
  cam.updateProjectionMatrix()
}
