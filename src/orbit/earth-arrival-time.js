// Continuous position and speed at each cut. Tangents are in metres/second.
export const ARRIVAL_TIME=20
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
export const arrivalAltitude=t=>sample(height,t)
export const arrivalZ=t=>sample(position,t)
