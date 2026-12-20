// Contact times in seconds follow the 1.2 s greeting animations.
const calls={
  red(tone,air){
    air(.08,.16,.055,.48)
    tone(.44,780,440,.14,.135)
    tone(.44,1650,1130,.075,.072)
    air(.44,.08,.16,.84)
  },
  horn(tone,air){
    air(.24,.32,.14,.11)
    tone(.55,166,72,.35,.18)
    tone(.55,328,290,.18,.081)
    air(.55,.15,.21,.37)
  },
  whisker(tone){
    for(const [time,pitch] of [[.24,587],[.696,880]]){
      tone(time,pitch,pitch*.993,.48,.105,.014)
      tone(time,pitch*2.03,pitch*2,.27,.038,.008)
    }
  },
  sand(tone,air){
    tone(.4,450,172,.13,.095)
    air(.4,.1,.11,.91)
    for(let i=0;i<4;i++)air(.46+i*.104,.21,.1-i*.014,.7,.024)
  },
  frost(tone,air){
    for(const [time,pitch] of [[.36,1450],[.8,1710]]){
      tone(time,pitch,pitch,.29,.079)
      tone(time,pitch*1.72,pitch*1.71,.12,.034)
      air(time,.066,.12,.92)
    }
  },
  coal(tone,air){
    tone(.11,108,184,.61,.095,.37)
    air(.54,.65,.235,.38,.095)
    air(.61,.45,.075,.74,.08)
  },
  tide(tone){
    for(const t of [.38,.82]){
      tone(t,330,1160,.15,.11,.022)
      tone(t+.075,570,1540,.103,.075,.014)
    }
  }
}

function synthesize(ctx,key){
  const rate=24000
  const clip=ctx.createBuffer(1,Math.round(1.2*rate),rate)
  const samples=clip.getChannelData(0)
  let seed=1220
  function mix(at,length,volume,attack,signal){
    const start=Math.round(rate*at),count=Math.round(rate*length)
    for(let i=0;i<count;i++){
      const t=i/rate
      const env=t<attack?t/attack:Math.exp(-6*(t-attack)/(length-attack))
      samples[start+i]+=signal(t)*volume*env
    }
  }
  function tone(at,from,to,length,volume,attack=.002){
    const slope=(to-from)/length
    mix(at,length,volume,attack,t=>Math.sin(2*Math.PI*t*(from+.5*slope*t)))
  }
  function air(at,length,volume,cutoff,attack=.004){
    let low=0
    mix(at,length,volume,attack,()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      low+=cutoff*(seed/2147483648-1-low)
      return low
    })
  }
  calls[key](tone,air)
  return clip
}

export function createReplySound(radio){
  const clips=new Map()
  let current,disposed=false
  function stop(){
    if(!current)return
    const voice=current
    current=null
    voice.onended=null
    try{voice.stop()}catch{}
    voice.disconnect()
  }
  function play(key){
    if(disposed||current||!Object.hasOwn(calls,key))return false
    try{
      const output=radio?.effectsOutput
      const ctx=output?.context
      if(!ctx||ctx.state!=='running'||radio.muted)return false
      if(!clips.has(key))clips.set(key,synthesize(ctx,key))
      const voice=ctx.createBufferSource()
      current=voice
      voice.buffer=clips.get(key)
      voice.connect(output)
      voice.onended=()=>{
        voice.disconnect()
        if(current===voice)current=null
      }
      voice.start()
      return true
    }catch{
      stop()
      return false
    }
  }
  function dispose(){
    disposed=true
    stop()
    clips.clear()
  }
  return {play,stop,dispose}
}
