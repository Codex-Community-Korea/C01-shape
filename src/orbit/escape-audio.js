// One short PCM voice per event. The local noise seed keeps effects independent
// of simulation randomness, including during fixed-step input replay.
const cues = {
  fire:      { length:.11, gap:.063, lane:'gun' },
  scatter:   { length:.22, gap:.16, lane:'gun' },
  laser:     { length:.34, gap:.18, lane:'gun' },
  missile:   { length:.47, gap:.25, lane:'launch' },
  enemy:     { length:.21, gap:.14, lane:'enemy' },
  arc:       { length:.31, gap:.19, lane:'enemy' },
  shield:    { length:.37, gap:.22, lane:'damage' },
  hull:      { length:.43, gap:.24, lane:'damage' },
  pickup:    { length:.35, gap:.19, lane:'supply' },
  hit:       { length:.115, gap:.045, lane:'impact' },
  critical:  { length:.175, gap:.07,  lane:'impact' },
  kill:      { length:.265, gap:.09,  lane:'impact' },
  graze:     { length:.27, gap:.15, lane:'break' },
  surge:     { length:.36, gap:.17, lane:'gun' },
  interrupt: { length:.34,  gap:.19,  lane:'break' },
  overheat:  { length:.44,  gap:.42,  lane:'vent' }
}

const accents={
  fire:['laserSmall',.1], scatter:['explosionCrunch',.14], laser:['laserLarge',.18],
  missile:['thrusterFire',.17], enemy:['laserSmall',.07], arc:['forceField',.1],
  shield:['forceField',.21], hull:['impactPlate_heavy',.25], hit:['impactMetal_medium',.1],
  kill:['lowFrequency_explosion',.2], critical:['impactMetal',.15], surge:['laserLarge',.15],
  overheat:['doorOpen',.12],
}
function synth(ctx, name, sample) {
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
    // High, short chirp over a breech thump for the repeating pulse.
    pulse(0,.087,.079,1570,266,.11)
    pulse(.004,.101,.066,216,61,.07)
    pulse(.011,.062,.026,2400,570)
  }else if(name==='scatter'){
    pulse(0,.19,.107,185,49,.68)
    for(let i=0;i<4;i++)pulse(.013*i,.135,.043,870+317*i,164+i*47,1.1)
  }else if(name==='laser'){
    // Long phase-locked sweeps leave a thin descending harmonic.
    pulse(0,.043,.047,480,2500,.13)
    pulse(.021,.312,.092,2140,202)
    pulse(.024,.288,.048,3210,303)
    pulse(.032,.185,.072,280,66,.19)
  }else if(name==='missile'){
    pulse(0,.13,.124,201,47,.58)
    pulse(.038,.425,.053,110,725,1.36)
    pulse(.093,.325,.032,378,1160,.22)
  }else if(name==='enemy'){
    pulse(0,.204,.057,362,126,.23)
    pulse(.031,.157,.038,586,174)
  }else if(name==='arc'){
    pulse(0,.26,.043,259,748)
    pulse(.079,.225,.041,610,276)
  }else if(name==='shield'){
    pulse(0,.143,.077,186,413,.23)
    pulse(.011,.339,.066,950,884)
    pulse(.027,.338,.05,1430,1326)
  }else if(name==='hull'){
    pulse(0,.22,.136,185,39,.71)
    pulse(.014,.289,.055,550,90,1.18)
    pulse(.087,.341,.067,109,34,.62)
  }else if(name==='pickup'){
    for(const [i,hz] of [587,740,880].entries())pulse(.072*i,.195,.061,hz*.98,hz)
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
  // Combine once per cue, inside the same bounded weapon/impact voice.
  if(sample){
    const data=sample.getChannelData(0),step=sample.sampleRate/rate
    const n=Math.min(pcm.length,Math.floor(data.length/step))
    for(let i=0;i<n;i++){
      const fade=Math.min(1,i/16,(n-i)/360)
      pcm[i]=.82*pcm[i]+data[Math.floor(i*step)]*accents[name][1]*fade
    }
  }
  return buffer
}

export function createCombatAudio(G,enabled=()=>true,mode='orbit') {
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
    const {audio,settings}=G, ctx=audio?.ctx, bus=audio?.sfxBus, game=mode==='orbit'?G.orbit?.game:null
    if(!enabled() || !bus || ctx?.state!=='running' || G.mode!==mode ||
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
      const sample=accents[name]&&audio.effects?.bank.sample(accents[name][0])
      const key=sample?name+'+':name
      if(!clips.has(key))clips.set(key,synth(ctx,name,sample))
      voice=ctx.createBufferSource()
      voice.buffer=clips.get(key)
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
  play.has=name=>Object.hasOwn(cues,name)
  play.stop=stop
  return play
}
