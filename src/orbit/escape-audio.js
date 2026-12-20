// One short PCM voice per event. The local noise seed keeps effects independent
// of simulation randomness, including during fixed-step input replay.
const cues = {
  fire:      { length:.095, gap:.036, lane:'gun' },
  hit:       { length:.115, gap:.045, lane:'impact' },
  critical:  { length:.175, gap:.07,  lane:'impact' },
  kill:      { length:.265, gap:.09,  lane:'impact' },
  graze:     { length:.27, gap:.15, lane:'break' },
  surge:     { length:.36, gap:.17, lane:'gun' },
  interrupt: { length:.34,  gap:.19,  lane:'break' },
  overheat:  { length:.44,  gap:.42,  lane:'vent' }
}

function synth(ctx, name) {
  const rate=24000
  const buffer=ctx.createBuffer(1,Math.ceil(cues[name].length*rate),rate)
  const pcm=buffer.getChannelData(0)
  let seed=0x1984
  function pulse(at,length,level,start,end,noise=0) {
    const offset=Math.round(at*rate), frames=Math.min(Math.round(length*rate),pcm.length-offset)
    let phase=0, air=0
    for(let i=0;i<frames;i++){
      const u=i/frames, decay=(1-u)**3
      phase+=2*Math.PI*(end+(start-end)*decay)/rate
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const sample=seed/2147483648-1
      air+=.23*(sample-air)
      const envelope=Math.min(1,i/36)*(1-u)**2
      pcm[offset+i]+=level*envelope*(Math.sin(phase)+noise*(sample-air))
    }
  }
  if(name==='fire'){
    // Breech snap and a short low thump, leaving space for a full burst.
    pulse(0,.047,.039,1170,310,.48)
    pulse(.004,.091,.061,214,64,.08)
  }else if(name==='graze'){
    pulse(0,.16,.046,520,780)
    pulse(.063,.2,.046,820,1240)
  }else if(name==='surge'){
    pulse(0,.36,.086,1800,90,.23)
    pulse(.016,.3,.064,327,59,.34)
  }else if(name==='interrupt'){
    // A breaking charge collapses into two clean rising confirmation notes.
    pulse(0,.195,.072,650,62,.59)
    pulse(.061,.156,.047,745,740)
    pulse(.145,.195,.05,1120,1110)
  }else if(name==='overheat'){
    // Vent hiss and a descending warning pair, distinct from the lock tone.
    pulse(0,.44,.026,189,60,1.8)
    pulse(.018,.15,.057,625,590)
    pulse(.182,.21,.052,470,410)
  }else{
    pulse(0,.104,.053,1600,682,.55)
    pulse(.006,.103,.035,2620,2150)
    if(name==='critical')pulse(.035,.14,.042,1270,1710)
    if(name==='kill')pulse(.009,.256,.071,271,39,.82)
  }
  return buffer
}

export function createCombatAudio(G,enabled=()=>true) {
  const clips=new Map(), last=new Map(), lanes=new Map()
  let context,output
  function retire(voice){
    voice.onended=null
    try{ voice.stop() }catch{ /* Context already closed. */ }
    voice.disconnect()
  }
  function stop(){
    for(const voices of lanes.values())for(const voice of voices)retire(voice)
    lanes.clear()
    last.clear()
  }
  function play(name){
    if(!Object.hasOwn(cues,name))return
    const {audio,settings}=G, ctx=audio?.ctx, bus=audio?.sfxBus, game=G.orbit?.game
    if(!enabled() || !bus || ctx?.state!=='running' || G.mode!=='orbit' ||
       G.menu || G.paused || G.testDeck?.paused || globalThis.__sfLab?.paused ||
       globalThis.document?.hidden || game?.mods?.sound===false || game?.result || game?.wreck ||
       !(settings?.volume>0 && settings.sfx>0) || !audio.volumes?.master || !audio.volumes?.sfx){
      stop()
      return
    }
    if(context!==ctx || output!==bus){
      stop()
      clips.clear()
      context=ctx
      output=bus
    }
    // Use the real audio clock, so several catch-up ticks cannot stack shots.
    const {gap,lane}=cues[name], now=ctx.currentTime
    if(now-(last.get(name)??-Infinity)<gap)return
    const voices=lanes.get(lane)??new Set()
    let voice
    try{
      if(!clips.has(name))clips.set(name,synth(ctx,name))
      voice=ctx.createBufferSource()
      voice.buffer=clips.get(name)
      voice.connect(bus)
      // Two gun and two impact voices. Neither can evict the two warnings.
      if(voices.size>=(lane==='gun'||lane==='impact'?2:1)){
        const old=voices.values().next().value
        voices.delete(old)
        retire(old)
      }
      voice.onended=()=>{ voices.delete(voice); voice.disconnect() }
      voice.start()
      voices.add(voice)
      lanes.set(lane,voices)
      last.set(name,now)
    }catch{
      // An interrupted audio device must not interrupt the flight.
      if(voice)retire(voice)
    }
  }
  play.stop=stop
  return play
}
