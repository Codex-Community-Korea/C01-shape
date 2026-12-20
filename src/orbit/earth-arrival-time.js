// Continuous position and speed at each cut. Tangents are in metres/second.
// The first twenty-four seconds compress a long ballistic descent. At cloud
// break we switch to the port's local coordinate system and metre scale.
export const ARRIVAL_TIME=46
// Keep the curved horizon in frame through the early heating phase, then
// increase the ground scale gradually. Match normal runway speed at exit.
const descent=[[0,0,.33],[6,1.55,.26],[11.5,3.65,.48],[16,6,.59],[21.2,9.4,.72],[24,12,1]]
export const entryTime=elapsed=>elapsed>=24?elapsed-12:sample(descent,elapsed)
export const approachTime=t=>t<=12?t/4:t-9
function sample(keys,t){
 if(t<=keys[0][0])return keys[0][1]
 for(let i=1;i<keys.length;i++){
  const [end,b,vb]=keys[i]
  if(t>end)continue
  const [start,a,va]=keys[i-1]
  const dt=end-start,u=(t-start)/dt
  return a+(b-a)*u*u*(3-2*u)+dt*u*(1-u)*((1-u)*va-u*vb)
 }
 return keys.at(-1)[1]
}
const height=[[0,570,-60],[4.5,284,-65],[8,84,-35],[10.7,9,-12],[12,0,0]]
const position=[[0,1100,-91],[4.5,695,-90],[8,385,-81],[12,140,-46],[16.5,0,-17],[18.5,-20,0]]
const profile=[[0,342000,-86000],[4,80000,-22000],[6,50000,-13200],
 [9.4,12000,-6900],[11,3750,-3390],[12,1350,-1350],[13.5,284,-65]]
export const approachHeight=t=>sample(height,t)
export const arrivalAltitude=elapsed=>{
 const t=entryTime(elapsed)
 return t<13.5?sample(profile,t):approachHeight(approachTime(t))
}
export const arrivalZ=t=>sample(position,t)
