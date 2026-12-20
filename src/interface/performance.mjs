const windowMs=500,gapMs=250
const downFps=42,upFps=55,downMs=2000,upMs=10000

const setting='starfall.quality.v1'
const modes=['auto','low','high']

export function createPerformance(storage){
  let mode='auto'
  try{
    const saved=storage?.getItem(setting)
    if(modes.includes(saved))mode=saved
  }catch{}
  const touch=globalThis.navigator?.maxTouchPoints>0||!!globalThis.matchMedia?.('(pointer:coarse)')?.matches
  let low=mode==='auto'?touch:mode==='low'
  let last=null,elapsed=0,frames=0,frameMs=0,fps=0,slowMs=0,fastMs=0

  // Scene changes and pauses discard timing history while keeping the setting.
  function reset(){
    last=null
    elapsed=frames=frameMs=fps=slowMs=fastMs=0
  }
  function set(next){
    if(next===mode||!modes.includes(next))return false
    mode=next
    reset()
    const previous=low
    low=mode==='auto'?touch:mode==='low'
    try{storage?.setItem(setting,mode)}catch{}
    return low!==previous
  }

  // Pass the requestAnimationFrame timestamp in ms and disable during loading or pause.
  function sample(now,enabled=true){
    if(!enabled||!Number.isFinite(now)){
      reset()
      return false
    }
    if(last===null||now<last||now-last>=gapMs){
      reset()
      last=now
      return false
    }
    if(now===last)return false
    elapsed+=now-last
    last=now
    frames++
    const span=Math.round(elapsed)
    if(span<windowMs)return false

    // Average raw intervals first, then round to keep threshold decisions stable.
    frameMs=elapsed/frames
    fps=Math.round(10000/frameMs)/10
    elapsed=frames=0
    if(mode!=='auto')return false

    // Poor windows accumulate and drain gradually. Recovery needs continuous headroom.
    if(low){
      fastMs=fps>=upFps ? fastMs+span : 0
      if(fastMs<upMs)return false
    }else{
      slowMs=fps<downFps ? slowMs+span : Math.max(0,slowMs-span)
      if(slowMs<downMs)return false
    }
    low=!low
    slowMs=fastMs=0
    return true
  }
  return {sample,set,reset,
    cycle(){return set(modes[(modes.indexOf(mode)+1)%modes.length])},
    get label(){return (mode==='auto'?'자동 · ':'')+(low?'성능 우선':'선명하게')},
    get low(){return low},
    get mode(){return mode},
    get stats(){return {fps,frameMs:Math.round(frameMs*10)/10,slowMs,fastMs}}
  }
}
