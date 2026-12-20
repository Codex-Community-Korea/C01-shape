// All frequencies are in Hz and all offsets are relative to the cinematic clock.
// Render each stereo bed once. Playback requires one source regardless of cue count.
const duration = {ignition:4.25,descent:10}
const rate = 22050
const tau = Math.PI*2

function render(ctx, mode) {
  const length = Math.round(duration[mode]*rate)
  const buffer = ctx ? ctx.createBuffer(2,length,rate) : new AudioBuffer({numberOfChannels:2,length,sampleRate:rate})
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  let seed = 19041
  function white() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed/2147483648-1
  }

  // A gliding oscillator for hull and telemetry, or a band of turbulent air.
  function layer(start,seconds,f0,f1,amp,attack,release,pan=0,wind=false) {
    const first = Math.round(start*rate), count = Math.round(seconds*rate)
    const end = Math.min(count,length-first)
    let phase=0, low=0, deep=0
    for (let i=0;i<end;i++) {
      const u=i/count
      const f=f0+(f1-f0)*u
      let sample
      if (wind) {
        const k=Math.min(.97,tau*f/rate)
        low+=k*(white()-low)
        deep+=k*.18*(low-deep)
        sample=low-deep
      } else {
        phase+=tau*f/rate
        sample=Math.sin(phase)
      }
      const env=Math.min(1,i/(attack*rate),(count-i)/(release*rate))
      const v=sample*amp*env*env
      left[first+i]+=v*(1-.46*pan)
      right[first+i]+=v*(1+.46*pan)
    }
  }
  function air(start,seconds,f0,f1,amp,attack,release,pan) {
    layer(start,seconds,f0,f1,amp,attack,release,pan,true)
  }

  if(mode==='ignition') {
    // Igniter, staggered hold-down releases, thrust build and the camera cut aft.
    layer(0,.46,139,41,.21,.006,.44)
    air(0,.37,5900,630,.29,.004,.34)
    layer(.04,1.35,38,64,.095,.23,.52)
    for(const side of [-1,1]) {
      const lift=.48+side*.012
      air(lift,.18,4400,1000,.24,.003,.17,side)
      layer(lift,.23,262,57,.095,.004,.215,side)
      air(.13,3.64,270,990,.44,.4,1.34,side)
      air(.48,1.36,3600,640,.125,.1,1.15,side)
    }
    layer(.43,2.55,52,97,.077,.16,1)
    layer(1.02,1.88,146,377,.049,.31,.47)
    layer(1.06,1.82,150,380,.027,.4,.56,-.7)
    air(1.02,2.06,810,3190,.195,.84,.58,.32)
    air(2.61,1.2,1290,220,.19,.04,1.15,-.56)
    layer(3.64,.61,224,63,.085,.21,.37)
    air(3.76,.49,2600,970,.31,.09,.38)
  } else {
    // A narrow-band radio call and its higher, shorter reply.
    function call(t,pitch,answer) {
      const pan=answer ? .38 : -.38
      air(t,.79,2580,1260,.042,.012,.18,pan)
      for (let i=0;i<4;i++) {
        const hz=pitch*([1,1.5,1.5,1][i])
        layer(t+.028+i*.134,answer ? .082 : .105,hz,hz+6,.063,.006,.028,pan)
      }
      air(t+.61,.12,5300,850,.138,.006,.105,pan)
    }
    call(.4,570,false)
    call(2.3,760,true)
    layer(0,4.7,87,63,.028,.18,1.45)
    layer(.16,4.4,131,129,.014,.37,1.35)
    // Increasing plasma hiss, then the softer pulses of crossing cloud decks.
    layer(3.7,3.64,46,103,.096,1.2,.96)
    for (const side of [-1,1]) {
      air(3.7,4.05,380,2490,.31,1.61,1.1,side)
      air(4.96,2.04,1760,6000,.095,.67,.75,side)
      air(6.72+side*.12,1.47,2600,440,.29,.28,1.15,side)
      air(7.93+side*.09,.93,1900,370,.235,.25,.66,side)
    }
    layer(5.2,1.71,433,832,.024,.5,.66,-.38)
    air(8.25,1.29,280,1560,.18,.76,.41)
    // Skim spray precedes the main water impact on the result screen.
    const touch=9.35
    layer(touch,.51,136,65,.079,.12,.36)
    air(touch,.5,700,3280,.17,.21,.28)
    for(const side of [-1,1]) {
      air(touch+.045,.6,1520,3800,.16,.108,.48,side)
      for(let i=0;i<9;i++) {
        const hz=480+510*(1+white())
        layer(touch+.11+i*.049+.012*white(),.055,hz,hz*1.57,.023,.002,.052,side)
      }
    }
  }

  // Leave room for the game mix and guarantee silent sample edges at each cut.
  for (let i=0;i<length;i++) {
    const trim=.51*Math.min(1,i/65,(length-1-i)/260)
    left[i]=trim*left[i]/(1+Math.abs(left[i]))
    right[i]=trim*right[i]/(1+Math.abs(right[i]))
  }
  return buffer
}

export function createCinemaAudio() {
  let ctx, current, disposed=false
  const beds=new Map()
  let idle
  // Warm one clip per idle period so a cold synthesis need not stall launch.
  if (globalThis.requestIdleCallback && globalThis.AudioBuffer) {
    const warm = mode => {
      idle = requestIdleCallback(()=>{
        if (disposed) return
        if (!beds.has(mode)) beds.set(mode,render(null,mode))
        if (mode==='ignition') warm('descent')
      })
    }
    warm('ignition')
  }
  function unlock() {
    if (disposed) return
    const Audio=globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return
    if (!ctx) {
      try { ctx=new Audio() } catch { return }
    }
    if (ctx.state==='suspended' || ctx.state==='interrupted') ctx.resume().catch(()=>{})
  }

  function stop() {
    if (!current) return
    const {source,gain,done}=current
    current=null
    if (done) return
    const now=ctx.currentTime
    // A suspended clock cannot complete a fade. Detach immediately so an old
    // scene cannot leak into the next gesture that wakes the audio device.
    if (ctx.state!=='running') {
      gain.disconnect()
      source.stop(now)
      return
    }
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0,now,.002)
    source.stop(now+.012)
  }

  function update(mode,t,muted=false,paused=false) {
    if (disposed || !ctx) return
    if (ctx.state!=='running' || !Object.hasOwn(duration,mode) || !Number.isFinite(t) || t<0 || t>=duration[mode] || muted || paused) {
      stop()
      return
    }
    // Time jumps during skips, frame stalls or resuming a background tab. Seek
    // to the actual shot rather than replaying any cues passed while inaudible.
    if (current && current.mode===mode && Math.abs(ctx.currentTime-current.origin-t)<.16) return
    stop()
    if (!beds.has(mode)) beds.set(mode,render(ctx,mode))
    const source=ctx.createBufferSource(), gain=ctx.createGain()
    source.buffer=beds.get(mode)
    source.connect(gain).connect(ctx.destination)
    const now=ctx.currentTime
    gain.gain.value=0
    gain.gain.setTargetAtTime(1,now,.002)
    source.onended=()=>{
      source.disconnect()
      gain.disconnect()
      if (current?.source===source) current.done=true
    }
    current={source,gain,mode,origin:now-t}
    source.start(now,t)
  }

  function dispose() {
    if (disposed) return
    disposed=true
    if (idle !== undefined) globalThis.cancelIdleCallback?.(idle)
    stop()
    beds.clear()
    if (ctx) {
      const old=ctx
      ctx=null
      setTimeout(()=>old.close().catch(()=>{}),24)
    }
  }
  return {unlock,update,dispose}
}
