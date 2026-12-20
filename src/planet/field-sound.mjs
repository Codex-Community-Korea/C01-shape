// One short stereo clip per successful K action. The game's master controls
// muting, visibility and pause. No second AudioContext or external samples.
export function playFieldSound(radio,result,player,heading=0,size=288){
  const t=result?.target
  if(!result?.advanced||!t||t.action==='mine'||t.action==='drive')return false
  if(radio?.muted)return true
  try{
    const output=radio?.effectsOutput
    const ctx=output?.context
    if(!ctx||ctx.state!=='running')return true
    const rate=24000
    const clip=ctx.createBuffer(2,Math.ceil(rate*1.15),rate)
    const left=clip.getChannelData(0),right=clip.getChannelData(1)
    const wrap=v=>v-size*Math.round(v/size)
    // Project the shortest path to a reflector onto the listener's right axis.
    function bearing(dx=0,dz=0){
      const x=wrap(t.x+dx-player.x),z=wrap(t.z+dz-player.z)
      return .88*(x*Math.cos(heading)+z*Math.sin(heading))/Math.max(2,Math.hypot(x,z))
    }
    function pulse(at,hz,end,duration,volume,pan=0,air=0){
      const start=Math.round(at*rate),n=Math.min(clip.length-start,Math.round(rate*duration))
      const l=Math.sqrt((1-pan)/2),r=Math.sqrt((1+pan)/2)
      let phase=0,noise=0
      for(let i=0;i<n;i++){
        const f=i/n
        phase+=2*Math.PI*(hz+(end-hz)*f)/rate
        if(air)noise=.76*noise+.24*(2*Math.random()-1)
        const wave=Math.sin(phase)*(1-air)+noise*air*3
        const env=Math.min(1,i/(rate*(air?.035:.005)))*Math.exp(-4.8*f)*(1-f*f)
        const value=volume*env*wave
        left[start+i]+=l*value
        right[start+i]+=r*value
      }
    }
    const step=t.step
    switch(t.id){
      case 'lava': {
        // West transmitter, arch, south exit. The same two-tone call travels
        // ahead, returns through both passages, then resolves from the west.
        const west=bearing(step===1?0:step===2?-11.55:-13,step===3?-12:0)
        const arch=bearing(step===1?11.55:step===2?0:-1.45,step===3?-12:0)
        const south=bearing(step===1?13:step===2?1.45:0,step===3?0:12)
        function echo(at,pan,gain){
          pulse(at,960,740,.31,gain,pan)
          pulse(at+.054,1440,1110,.24,gain*.42,pan)
        }
        if(step===1){
          echo(0,0,.17)
          echo(.139,arch,.082)
          echo(.323,south,.041)
        }else if(step===2){
          echo(0,west,.135)
          echo(.111,arch,.089)
          echo(.274,south,.07)
          echo(.481,west,.03)
        }else{
          echo(0,west,.13)
          echo(.174,arch,.099)
          echo(.35,south,.074)
          pulse(.47,740,740,.58,.096)
          pulse(.56,1110,1110,.52,.065)
        }
        break
      }
      case 'volcano': {
        // Direction error is already relative to the camera. On the second
        // fix the archived southern bearing meets the new carrier in phase.
        const source=.9*Math.sin(result.turn??0)
        const old=bearing(0,18)
        for(let i=0;i<3;i++){
          const pan=step===2?old+(source-old)*i/2:source
          pulse(i*.119,640,655,.151,.116,pan,.08)
          if(step===2)pulse(i*.119,966,982,.151,.065,source)
        }
        pulse(.39,step===2?982:655,step===2?982:655,.43,.11,source)
        break
      }
      case 'storm': {
        const wind=bearing(18,-5)
        pulse(0,188,87,.56,.145,wind,.85)
        pulse(.105,245,130,.48,.114,-wind,.9)
        for(let i=0;i<step;i++)pulse(.234+.105*i,515+i*132,515+i*132,.19,.13)
        break
      }
      case 'polar':
        for(let i=0;i<4;i++)pulse(i*.094,560+i*132,1010+i*180,.17,.093,(i%2-.5)*.7)
        break
      case 'sea':
        pulse(0,390,step===1?520:195,.57,.14,bearing())
        pulse(.215,585,step===1?780:293,.52,.073)
        break
      case 'basalt':
        pulse(0,275,step===1?415:830,.33,.145)
        pulse(.2,step===1?415:830,step===1?415:830,.36,.085,bearing())
        break
      case 'red':
        pulse(0,310,310,.155,.126)
        pulse(.108,step===1?620:207,step===1?620:207,.24,.111)
        break
      default:return false
    }
    if(result.archive)for(let i=0;i<3;i++)pulse(.68+.09*i,[660,880,1320][i],[660,880,1320][i],.28,.09)
    const voice=ctx.createBufferSource()
    voice.buffer=clip
    voice.connect(output)
    voice.onended=()=>voice.disconnect()
    voice.start()
    return true
  }catch{
    // A missing audio feature must never interrupt the field record or reward.
    return false
  }
}
