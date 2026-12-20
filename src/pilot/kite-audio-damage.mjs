// Short mechanical details only. The flight mixer already owns the continuous
// motor, impact thump, proximity warnings and result tones.
const tau=2*Math.PI
const patches={
  // Two uneven exhaust pulses when actual thrust cuts out.
  misfire:[.16,(t,n)=>{
    const a=t%.059
    const pulse=Math.exp(-63*a)*(t<.059?1:t<.118?.46:.13)
    return pulse*(.54*Math.sin(tau*(126*a-610*a*a))+.45*n)
  }],
  // Resonant spar under tension, followed by a couple of loose fasteners.
  shear:[.54,(t,n)=>{
    const bend=tau*t*(1-.48*t)
    const ring=Math.sin(719*bend)+.57*Math.sin(1073*bend)+.36*Math.sin(1607*bend)
    const rattle=Math.exp(-81*Math.abs(t-.116))+Math.exp(-97*Math.abs(t-.207))
    return .35*ring*Math.exp(-8*t)+n*(.45*Math.exp(-27*t)+.42*rattle)
  }],
  ratchet:[.062,(t,n)=>Math.exp(-65*t)*(.64*n+.36*Math.sin(tau*1210*t))],
  latch:[.25,(t,n)=>{
    const snap=t-.049
    return .7*n*Math.exp(-90*t)+(snap<0?0:Math.exp(-22*snap)*
      (.64*Math.sin(tau*486*snap)+.3*Math.sin(tau*1263*snap)))
  }],
  // Hull folds, then cabin pressure bleeds away behind the failure cue.
  rupture:[1.16,(t,n)=>{
    const flex=tau*(t-.21*t*t)
    const shell=.32*Math.sin(309*flex)+.16*Math.sin(521*flex)+.11*Math.sin(789*flex)
    const air=Math.min(1,6*t)*Math.exp(-3.5*t)
    return shell*Math.exp(-5*t)+.76*n*air
  }]
}

function synthesize(ctx,name) {
  const [duration,sample]=patches[name]
  const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate)
  const data=buffer.getChannelData(0)
  let seed=113,noise=0
  for (let i=0;i<data.length;i++) {
    // Keep effects independent of the game's random number stream.
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    noise+=.46*(seed/2147483648-1-noise)
    const t=i/ctx.sampleRate
    data[i]=sample(t,noise)*Math.min(1,t*850,(duration-t)*90)
  }
  return buffer
}

export function createDamageAudio() {
  let ctx,disposed=false,flight=null,previous=null
  const buffers=new Map(),voices=new Set()

  function unlock() {
    if (disposed) return
    const Audio=globalThis.AudioContext??globalThis.webkitAudioContext
    if (!Audio) return
    if (!ctx) {
      try { ctx=new Audio() } catch { return }
    }
    if (ctx.state==='suspended' || ctx.state==='interrupted') ctx.resume().catch(()=>{})
  }

  function silence() {
    for (const source of voices) source.stop()
    voices.clear()
  }

  function play(name,level,pan=0,rate=1,delay=0) {
    if (voices.size>=10) return
    if (!buffers.has(name)) buffers.set(name,synthesize(ctx,name))
    const source=ctx.createBufferSource(),volume=ctx.createGain()
    source.buffer=buffers.get(name)
    source.playbackRate.value=rate
    volume.gain.value=level
    source.connect(volume)
    const stereo=pan && ctx.createStereoPanner?.()
    if (stereo) {
      stereo.pan.value=pan
      volume.connect(stereo)
      stereo.connect(ctx.destination)
    } else volume.connect(ctx.destination)
    source.onended=()=>{
      voices.delete(source)
      source.disconnect()
      volume.disconnect()
      if (stereo) stereo.disconnect()
    }
    voices.add(source)
    source.start(ctx.currentTime+delay)
  }

  function update(race,paused=false,muted=false) {
    if (disposed) return
    const s=race?.ship
    const next=race?.beacons && s?.kiteFrame && !race.practice ? race : null
    if (flight!==next || (next && next.elapsed<previous?.time)) {
      silence()
      previous=null
      flight=next
    }
    if (!flight) return
    const damage=s.damage??{}
    const wreck=race.wreck??(race.result?.reason==='wreck'?race.result:null)
    const now={
      time:race.elapsed,ended:!!(race.result || wreck),
      left:damage.left>=.75,right:damage.right>=.75,
      misfire:damage.engine>=.75 && !s.repair && !s.overheat && s.engineOutput<.16,
      repair:s.repair?1+Math.floor(s.repair*6):0,spares:s.spares??1
    }
    // Consume transitions even under mute, pause and autoplay lock. A later
    // key press must never replay a wing that was already lost.
    const before=previous??{repair:0,spares:1}
    previous=now
    if (!ctx || muted || paused || ctx.state!=='running') {
      silence()
      return
    }
    if (before.ended) return
    if (now.ended) {
      silence()
      if (wreck) {
        const force=Math.min(1,(wreck.speed??0)/200)
        const pan=Math.max(-1,Math.min(1,wreck.direction?.[0]??0))
        play('rupture',.12+.09*force,.65*pan,1.04-.18*force,.064)
      }
      return
    }
    for (const side of ['left','right']) {
      if (now[side] && !before[side]) play('shear',.128,side==='left'?-.86:.86,1,.038)
    }
    if (now.misfire && !before.misfire)
      play('misfire',.075+.055*damage.engine,0,.84+.32*Math.min(1,(s.speed??0)/(s.maxSpeed||244)))
    if (now.spares<before.spares) play('latch',.14)
    else if (now.repair>before.repair) play('ratchet',.079,0,.87+now.repair*.06)
  }

  function dispose() {
    if (disposed) return
    disposed=true
    silence()
    buffers.clear()
    flight=previous=null
    if (ctx) ctx.close().catch(()=>{})
    ctx=null
  }
  return {unlock,update,dispose}
}
