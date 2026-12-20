// Stereo cues and the quiet ventilation bed are generated once per dock visit.
const rate=22050
const tau=2*Math.PI
const lengths={room:6,select:.41,focus:.52,fit:.65,remove:.52,
  comm:1.05,accept:.44,hatchOpen:.94,hatchClose:.86,depart:2.35}

function synth(ctx,kind) {
  const n=Math.round(rate*lengths[kind])
  const clip=ctx.createBuffer(2,n,rate)
  const left=clip.getChannelData(0), right=clip.getChannelData(1)
  let seed=173
  // Filtered air and hydraulic pressure share the same envelope as the motor sweeps.
  function layer(at,span,from,to,level,rise,fall,pan=0,air=false) {
    const start=Math.round(rate*at), count=Math.min(n-start,Math.round(rate*span))
    let phase=0,low=0,slow=0
    for(let i=0;i<count;i++) {
      const speed=tau*(from+(to-from)*i/count)/rate
      let sample
      if(air) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        low+=Math.min(.95,speed)*(seed/2147483648-1-low)
        slow+=speed*.16*(low-slow)
        sample=low-slow
      } else {
        phase+=speed
        sample=Math.sin(phase)
      }
      const envelope=Math.min(1,i/(rise*rate),(count-i-1)/(fall*rate))
      const value=sample*level*envelope*envelope
      left[start+i]+=value*(1-.5*pan)
      right[start+i]+=value*(1+.5*pan)
    }
  }
  // A dull steel stop followed by two shorter, non-harmonic ringing modes.
  function catchPin(at,pan,power) {
    layer(at,.18,143,61,.14*power,.004,.175,pan)
    layer(at,.074,3400,640,.105*power,.002,.07,pan,true)
    layer(at+.004,.24,486,480,.037*power,.003,.235,pan)
    layer(at+.006,.14,1272,1264,.017*power,.002,.135,pan)
  }
  function hatch(at,opening,power) {
    // The two leaves pull away from the centre. On return the seal catches last.
    layer(at,.34,opening?2300:780,opening?520:1760,.088*power,.021,.31,0,true)
    for(const side of [-1,1]) {
      const begin=at+.048+.013*side
      layer(begin,.6,opening?79:125,opening?125:79,.022*power,.105,.16,side)
      layer(begin,.64,opening?1190:330,opening?330:1190,.078*power,.092,.2,side,true)
      for(let i=0;i<4;i++) {
        const pan=side*(opening?i+1:4-i)/4
        layer(begin+.1+i*.113,.082,165,88,.012*power,.007,.073,pan)
      }
      catchPin(begin+.575,side,(opening ? .23 : .37)*power)
    }
    if(!opening) layer(at+.67,.18,117,45,.088*power,.007,.17)
  }
  if(kind==='room') {
    // Offset the two blower motors and a distant service cart across the room.
    const seconds=lengths.room
    for(const side of [-1,1]) {
      layer(0,seconds,470,470,.021,.05,.05,side,true)
      layer(0,seconds,65+side,65+side,.004,.015,.015,side)
      layer(.55+side*.25,4.7,238+side*9,254+side*8,.0026,2.2,2.46,side)
    }
    layer(0,seconds,132,132,.003,.025,.025)
    layer(1.22,1.93,102,186,.006,.92,1,-.84)
    layer(2.32,1.42,177,93,.005,.6,.81,.84)
    layer(3.6,.93,1620,260,.012,.09,.82,.62,true)
    catchPin(3.72,.72,.056)
    catchPin(3.85,.95,.034)
  } else if(kind==='select') {
    catchPin(0,-.4,.38)
    layer(.025,.26,136,209,.043,.066,.17,.45)
    layer(.011,.29,380,1570,.047,.092,.18,-.63,true)
    layer(.114,.25,1290,320,.039,.073,.17,.63,true)
    catchPin(.221,.6,.14)
  } else if(kind==='comm' || kind==='accept') {
    // A short burst of carrier, a coded call, and a clipped two-tone reply.
    const reply=kind==='accept'
    const pan=reply ? .27 : -.31, end=reply ? .3 : .87
    const notes=reply?[392,587]:[294,440,392,330]
    layer(0,.098,3610,1340,.084,.008,.086,pan,true)
    layer(.02,end,1700,2400,.024,.064,.095,pan,true)
    for(const [i,hz] of notes.entries()) {
      const at=.046+i*(reply ? .108 : .183)
      const span=reply ? .147 : .22
      layer(at,span,hz*.985,hz,.041,.013,span*.63,pan)
      layer(at,span*.71,hz*2,hz*1.992,.011,.016,span*.46,pan)
      layer(at+.047,span,hz,hz*.997,.007,.02,span*.8,-pan)
    }
    layer(end,.12,2920,730,.059,.007,.11,pan,true)
  } else if(kind==='hatchOpen' || kind==='hatchClose') {
    hatch(0,kind==='hatchOpen',1)
  } else if(kind==='focus') {
    layer(0,.48,190,680,.041,.16,.3,-.6,true)
    layer(.04,.39,320,503,.019,.14,.21,.58)
    catchPin(.35,.5,.18)
  } else if(kind==='fit') {
    layer(0,.29,160,68,.059,.065,.105,-.35)
    layer(0,.23,760,2160,.053,.041,.17,.3,true)
    catchPin(.154,-.6,.72)
    catchPin(.221,.55,1)
    layer(.262,.38,261,262,.041,.025,.34)
  } else if(kind==='remove') {
    catchPin(0,.5,.65)
    catchPin(.064,-.6,.47)
    layer(.067,.44,2250,275,.1,.066,.33,-.35,true)
    layer(.09,.41,182,84,.056,.043,.35,.38)
  } else {
    // Match the 2.35 s release, doors, lift and exit in showroom.depart().
    layer(0,.62,87,132,.039,.12,.24)
    catchPin(.17,-.7,.9)
    catchPin(.36,.7,.85)
    hatch(.25,true,.76)
    for(const side of [-1,1]) {
      layer(.46,.69,95,183,.025,.23,.37,side)
      layer(.75,1.6,320,1800,.135,.73,.37,side,true)
    }
    // Pressure valve, starter turbine and the tightening interval of runway joints.
    layer(.68,.31,3870,690,.105,.024,.28,-.16,true)
    layer(.75,.22,141,51,.098,.017,.193)
    layer(.826,.96,211,499,.019,.41,.5,-.2)
    for(const [i,at] of [1.1,1.38,1.585,1.738,1.86,1.96].entries()) {
      const pan=i%2===0?-.8:.8
      layer(at,.117,116,52,.026,.012,.102,pan)
      layer(at,.14,1230,373,.053,.027,.11,pan,true)
    }
    layer(.75,1.58,43,89,.093,.68,.36)
    layer(1.06,1.24,112,301,.042,.44,.52,.27)
    layer(1.44,.91,2700,360,.136,.55,.35,-.36,true)
    layer(2.02,.33,198,51,.047,.027,.3,.43)
  }
  return clip
}

export function createDockAudio() {
  const doc=globalThis.document
  const cache=new Map(), active=new Map()
  let ctx, muted=false, disposed=false, pending=null
  const audible=()=>!disposed && !doc?.hidden && !muted
  function stop(slot,fade=false) {
    const cue=active.get(slot)
    if(!cue) return
    active.delete(slot)
    const {source,gain}=cue
    if(fade && ctx.state==='running') {
      const now=ctx.currentTime
      gain.gain.setTargetAtTime(0,now,.0015)
      source.stop(now+.009)
    } else {
      source.onended=null
      source.stop()
      source.disconnect()
      gain.disconnect()
    }
  }
  function start(kind,slot) {
    stop(slot,true)
    if(!cache.has(kind)) cache.set(kind,synth(ctx,kind))
    const source=ctx.createBufferSource(), gain=ctx.createGain()
    source.buffer=cache.get(kind)
    source.loop=kind==='room'
    source.connect(gain).connect(ctx.destination)
    source.onended=()=>{
      if(active.get(slot)?.source===source) active.delete(slot)
      source.disconnect()
      gain.disconnect()
    }
    active.set(slot,{source,gain})
    source.start()
  }
  function sync() {
    if(!ctx) return
    if(!audible() || ctx.state!=='running') {
      pending=null
      for(const slot of active.keys()) stop(slot)
      return
    }
    if(!active.has('room')) start('room','room')
    if(pending) {
      const {kind,at,reply}=pending
      pending=null
      if(performance.now()-at<180) {
        if(reply) play('accept')
        play(kind)
      }
    }
  }
  function unlock() {
    if(disposed || doc?.hidden || globalThis.navigator?.userActivation?.isActive===false) return
    if(!ctx) {
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext
      if(!Audio) return
      try { ctx=new Audio() } catch { return }
      ctx.onstatechange=sync
    }
    if(ctx.state==='suspended' || ctx.state==='interrupted') ctx.resume().then(sync,()=>{pending=null})
    else sync()
  }
  function play(kind) {
    if(!ctx || !audible() || !Object.hasOwn(lengths,kind) || kind==='room') return
    if(ctx.state!=='running') {
      pending={kind,at:performance.now(),reply:kind==='depart' && pending?.kind==='accept'}
      return
    }
    // Coalesce rapid key repeats, and let the takeoff sequence own the mix.
    if(active.has('depart')) return
    if(kind==='depart') {
      stop('menu',true)
      stop('part',true)
      stop('hatch',true)
      stop('comm',true)
      start(kind,'depart')
    } else if(kind==='comm' || kind==='accept') {
      stop('comm',true)
      stop('accept',true)
      stop('hatch',true)
      start(kind,kind)
    } else if(kind==='hatchOpen' || kind==='hatchClose') {
      if(kind==='hatchClose') stop('comm',true)
      start(kind,'hatch')
    } else start(kind,kind==='fit'||kind==='remove'?'part':'menu')
  }
  function dispose() {
    if(disposed) return
    disposed=true
    doc?.removeEventListener('visibilitychange',sync)
    sync()
    cache.clear()
    if(ctx) {
      ctx.onstatechange=null
      ctx.close().catch(()=>{})
      ctx=null
    }
  }
  doc?.addEventListener('visibilitychange',sync)
  return {unlock,play,get muted(){return muted},toggle(){muted=!muted;sync();return muted},dispose}
}
