// Seconds per search, time stepping, phase offset and turn amplitude.
const search={
  red:     [5.8,1.7,0.5,.61],
  horn:    [7.4,2.5,3.2,.43],
  whisker: [4.6,1.5,1.8,.88],
  sand:    [6.5,1.2,4.1,.52],
  frost:   [4.2,1.6,2.7,.94],
  coal:    [5.1,1.9,3.5,.72],
  tide:    [7.9,2.8,5.6,.38]
}

// One instance per grazer. Only the joint animation and desired yaw change.
// dx,dz are the wrapped offsets from the pilot to the encounter anchor.
export function animalMotion(key){
  const [cycle,duration,offset,turn]=search[key]??search.red
  let previousTime=-Infinity,previousRange=0,previousAnchor=null,wasRiding=false
  let fleeUntil=-Infinity,escapeYaw=0
  function motion(state,time,dt,unfold,dx,dz){
    const {anchor,range,pose,riding}=state
    const elapsed=time-previousTime
    const continuous=dt>0&&elapsed>=0&&elapsed<.3&&anchor&&
      anchor.x===previousAnchor?.x&&anchor.z===previousAnchor?.z
    const closing=continuous&&wasRiding&&previousRange-range>.2*elapsed
    previousTime=time
    previousRange=range
    previousAnchor=anchor
    wasRiding=riding

    const facing=range<=7?Math.atan2(-dx,-dz)+.39:-.46
    const busy=pose==='reveal'||state.canGreet||state.reply>0
    if(!continuous||!riding||busy||range>10)fleeUntil=-Infinity
    else if(range<=9&&closing){
      escapeYaw=Math.atan2(dx,dz)
      fleeUntil=time+.55
    }
    if(time<fleeUntil)return {mode:'flee',facing:escapeYaw}
    if(pose==='shelter')return {mode:'alert',facing}
    if(unfold>.01)return {mode:'reveal',facing}
    if(!busy&&pose==='forage'&&range>7){
      const beat=(time+offset)/cycle
      const phase=(beat-Math.floor(beat))*cycle/duration
      if(phase<1){
        const side=Math.floor(beat)%2===0?1:-1
        return {mode:'walk',facing:facing+side*turn*Math.sin(Math.PI*phase)}
      }
    }
    return {mode:'idle',facing}
  }
  // A replay needs only the two coordinates used for stride continuity.
  motion.snapshot=()=>({
    previousTime,previousRange,wasRiding,fleeUntil,escapeYaw,
    previousAnchor:previousAnchor&&{x:previousAnchor.x,z:previousAnchor.z}
  })
  motion.restore=data=>{
    previousTime=data?.previousTime??-Infinity
    previousRange=data?.previousRange??0
    previousAnchor=data?.previousAnchor?{...data.previousAnchor}:null
    wasRiding=data?.wasRiding??false
    fleeUntil=data?.fleeUntil??-Infinity
    escapeYaw=data?.escapeYaw??0
  }
  return motion
}
