// One cockpit bus per game, opened only by a user gesture. All cues are synthesised.
export function createFlightAudio() {
  let ctx, master, limiter, noise, drive, turbine, air
  let race = null, muted = false, paused = false, disposed = false
  let gates, shots, hits, kills, boosting, aligning, ended
  let lastWarning = -Infinity
  const voices = new Set()
  const page = globalThis.document

  // A hidden tab can stop receiving animation frames while Web Audio keeps running.
  function hide() {
    if (race && !paused) {
      paused = true
      level()
    }
  }
  function visibility() {
    if (page?.hidden) hide()
  }
  page?.addEventListener?.('visibilitychange', visibility)
  globalThis.addEventListener?.('pagehide', hide)

  function outlet(source, level = 0) {
    const gain = ctx.createGain()
    gain.gain.value = level
    source.connect(gain).connect(limiter)
    return gain
  }

  function loop(wave) {
    const source = wave ? ctx.createOscillator() : ctx.createBufferSource()
    if (wave) source.type = wave
    else { source.buffer = noise; source.loop = true }
    const filter = ctx.createBiquadFilter()
    filter.type = wave ? 'lowpass' : 'bandpass'
    filter.frequency.value = wave ? 480 : 230
    source.connect(filter)
    const gain = outlet(filter).gain
    source.start()
    return {source,filter,gain}
  }

  function unlock() {
    if (disposed) return
    if (!ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!Audio) return
      try { ctx = new Audio() } catch { return }
      limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -14
      limiter.knee.value = 8
      limiter.ratio.value = 12
      limiter.attack.value = .003
      limiter.release.value = .16
      master = ctx.createGain()
      master.gain.value = 0
      limiter.connect(master).connect(ctx.destination)
      noise = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i=0;i<samples.length;i++) samples[i] = 2*Math.random()-1
      drive = loop('triangle')
      turbine = loop('sine')
      air = loop()
      level()
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(()=>{})
  }

  function level() {
    if (!ctx) return
    const active = race && !muted && !paused
    master.gain.setTargetAtTime(active ? .68 : 0,ctx.currentTime,.009)
    if (!active) {
      silenceCues()
      // Keep the engine off even if a result arrives while the bus is muted.
      for (const part of [drive,turbine,air]) part.gain.setTargetAtTime(0,ctx.currentTime,.012)
    }
  }

  function silenceCues() {
    // Cancel future notes too. An immediate unmute must not recall the old flight.
    for (const source of voices) source.stop(ctx.currentTime)
    voices.clear()
  }

  // Pitch and filter sweeps are scheduled on the audio clock, independent of frame rate.
  function cue(type, from, to, span, peak, delay = 0) {
    if (voices.size >= 20) return
    const at = ctx.currentTime + delay
    const sound = type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator()
    let node = sound
    if (type === 'noise') {
      sound.buffer = noise
      node = ctx.createBiquadFilter()
      node.type = 'lowpass'
      sound.connect(node)
    } else sound.type = type
    node.frequency.setValueAtTime(from,at)
    node.frequency.exponentialRampToValueAtTime(to,at+span)
    const envelope = outlet(node)
    envelope.gain.setValueAtTime(0,at)
    envelope.gain.linearRampToValueAtTime(peak,at+Math.min(.008,span/4))
    envelope.gain.exponentialRampToValueAtTime(.0001,at+span)
    sound.onended = () => {
      voices.delete(sound)
      sound.disconnect()
      if (node !== sound) node.disconnect()
      envelope.disconnect()
    }
    voices.add(sound)
    sound.start(at)
    sound.stop(at+span+.005)
  }

  // Follow simulation time. Pausing the game cannot accumulate warning pulses.
  function warning() {
    const {rock,seconds} = race.threat || {}
    if (!rock || rock.destroyed || rock.hit || !(seconds >= 0 && seconds <= 1.6)) return
    const urgency = 1-seconds/1.6
    if (race.elapsed-lastWarning < .43-.31*urgency) return
    lastWarning = race.elapsed
    const pitch = 860+440*urgency
    cue('triangle',pitch,pitch*1.09,.086,.11)
  }

  let previous
  // The existing gain and pause controls also gate all academy feedback.
  function lessonSound(lesson,enabled) {
    const old=previous
    previous=null
    if(!lesson)return
    const {phase,index,completed,passed,missed}=lesson
    previous={phase,index,completed,passed,missed}
    if(!old||!enabled)return
    if(phase!==old.phase){
      const notes=phase==='practice'?[392,587]:[523,659,784,1046]
      for(const [i,hz] of notes.entries())cue('sine',hz,hz,.34,.105,i*.086)
    }else if(completed>old.completed||index===old.index+1){
      cue('sine',587,587,.22,.11)
      cue('sine',880,880,.31,.1,.074)
    }else if(passed>old.passed){
      const hz=[392,440,523,587,659][(passed-1)%5]
      cue('sine',hz*.95,hz,.25,.13)
      cue('sine',hz*2,hz*2,.13,.039,.03)
    }else if(missed>old.missed)cue('triangle',330,220,.17,.075)
  }

  function update(next, frozen = false, align = false, lesson) {
    if (disposed) return
    frozen ||= !!page?.hidden
    const launch = next !== race
    if (launch && ctx) silenceCues()
    race = next
    if (launch || paused !== frozen) {
      paused = frozen
      level()
    }
    if(launch)previous=null
    lessonSound(lesson,!!ctx&&!muted&&!paused&&!!next)
    if (!race) return
    const ship = race.ship
    if (launch) {
      lastWarning = -Infinity
      gates = race.startGate
      hits = kills = shots = 0
      boosting = aligning = ended = false
    }
    if (!ctx || muted || paused) {
      gates = race.next
      hits = race.hits
      kills = race.kills
      shots = ship.shots
      boosting = ship.boosting
      aligning = align
      ended = !!race.result
      return
    }
    if (ended) return
    const now = ctx.currentTime
    const power = Math.min(1,ship.speed/430)
    const boost = ship.boosting ? 1 : 0
    const live = !race.result && lesson?.phase!=='ready'
    drive.source.frequency.setTargetAtTime(49+68*power+13*boost,now,.075)
    turbine.source.frequency.setTargetAtTime(117+175*power+73*boost,now,.105)
    air.filter.frequency.setTargetAtTime(260+1070*power+880*boost,now,.07)
    drive.gain.setTargetAtTime(live ? .045+.054*power : 0,now,.06)
    turbine.gain.setTargetAtTime(live ? .018*power+.018*boost : 0,now,.05)
    air.gain.setTargetAtTime(live ? .018+.092*power+.09*boost : 0,now,.05)
    if (live && boost && !boosting) cue('noise',350,4300,.39,.28)
    if (live && align && !aligning) cue('sine',550,825,.12,.065)
    if (live) warning()
    if (ship.shots > shots) cue('triangle',950+30*(ship.shots%3),82,.19,.13)
    // The round can miss. Wait for the intercept confirmed by the physics step.
    if (race.kills > kills) {
      const delay = Math.max(0,.08-((race.lastImpact?.at ?? race.elapsed)-(race.lastShot?.at ?? -Infinity)))
      cue('noise',3300,95,.4,.3,delay)
      cue('sine',1175,1568,.15,.074,delay+.035)
    }
    if (race.hits > hits) {
      cue('noise',4900,220,.32,.42)
      cue('triangle',152,33,.43,.21)
    }
    if (race.next > gates) {
      const note = [392,440,523.25,587.33,659.25][(race.next-1)%5]
      cue('sine',note*.94,note,.2,.145)
      if (race.lastGate?.perfect) cue('sine',note*1.5,note*1.5,.25,.09,.04)
    }
    gates = race.next
    hits = race.hits
    kills = race.kills
    shots = ship.shots
    boosting = boost
    aligning = align
    if (race.result) {
      ended = true
      if (race.result.outcome === 'success') {
        cue('noise',6200,340,1.32,.35)
        cue('noise',1100,3100,.85,.14,.16)
        for (const [i,hz] of [392,523.25,659.25,784].entries()) cue('sine',hz,hz,.74,.13,.2+i*.105)
      } else if (race.result.outcome === 'failure') {
        cue('triangle',220,110,.44,.16)
        cue('sine',165,55,.61,.16,.19)
      } else cue('sine',440,294,.22,.1)
    }
  }

  function dispose() {
    disposed = true
    page?.removeEventListener?.('visibilitychange', visibility)
    globalThis.removeEventListener?.('pagehide', hide)
    race = null
    if (!ctx) return
    level()
    const old = ctx
    for (const part of [drive,turbine,air]) part.source.stop(old.currentTime+.04)
    setTimeout(()=>{ old.close().catch(()=>{}) },60)
    ctx = null
    drive = turbine = air = noise = limiter = master = null
  }

  return {unlock,update,get muted(){return muted},
    toggle(){ muted = !muted; level(); return muted },dispose}
}
