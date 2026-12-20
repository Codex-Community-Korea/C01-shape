// Synthesized locally. No asset loads, timers, or audio before a user gesture.
// Eight subdivisions per bar. The mantle and the queen have their own
// syncopations, while the ice corridor leaves more space between notes.
const chapters = [
  { bpm:114, root:65.41, bass:[0,-2,-5,-2], motif:[7,null,10,12,null,7,null,3] },
  { bpm:121, root:73.42, bass:[0,-5,-2,-5], motif:[10,null,7,null,3,5,null,7] },
  { bpm:128, root:65.41, bass:[0,3,5,-2],   motif:[7,12,null,10,null,14,12,null] },
  { bpm:138, root:55,    bass:[0,-1,0,3],   motif:[12,null,7,8,null,3,1,7] },
  { bpm:112, root:82.41, bass:[0,-2,-5,0],  motif:[null,7,null,14,null,12,null,3] },
  { bpm:131, root:73.42, bass:[0,-2,3,-5],  motif:[7,null,12,10,null,5,7,14] },
  { bpm:151, root:49,    bass:[0,1,3,1],    motif:[0,12,7,null,1,8,null,7] }
]

export function createSound() {
  let ctx, master, ambience, noise, drone, engine
  let muted = false, closed = false, playing = false, stage = -1
  let beat = 0, nextBeat = 0, voices = 0, variant = 0
  const last = new Map()
  const gaps = { pulse:.065, spread:.11, hit:.075, hostile:.13, kill:.09, shield:.13,
    hurt:.19, alert:.4, missile:.16, dash:.15, select:.05, boss:1, pass:.08, break:.12,
    graze:.10, nova:1.1, ready:.55 }
  const volume = .45

  function setBed() {
    if (!ctx) return
    const now = ctx.currentTime
    ambience.gain.setTargetAtTime(playing ? 1 : 0, now, .04)
    engine.frequency.setTargetAtTime(stage === 6 ? 285 : stage === 3 ? 205 : 135, now, .28)
    drone.frequency.setTargetAtTime(chapters[stage]?.root ?? 65.4, now, .35)
    nextBeat = now + .06
    beat = 0
  }

  function unlock() {
    if (closed) return
    if (!ctx) {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
      if (!Audio) return
      try { ctx = new Audio() } catch { return }
      master = ctx.createGain()
      master.gain.value = muted ? 0 : volume
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -13
      limiter.ratio.value = 6
      limiter.attack.value = .004
      limiter.release.value = .12
      master.connect(limiter).connect(ctx.destination)
      ambience = ctx.createGain()
      ambience.gain.value = 0
      ambience.connect(master)
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const samples = noise.getChannelData(0)
      let seed = 7923
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        samples[i] = seed / 2147483648 - 1
      }
      const wind = ctx.createBufferSource()
      wind.buffer = noise
      wind.loop = true
      engine = ctx.createBiquadFilter()
      engine.type = 'lowpass'
      engine.Q.value = .8
      const air = ctx.createGain()
      air.gain.value = .28
      wind.connect(engine).connect(air).connect(ambience)
      wind.start()
      drone = ctx.createOscillator()
      drone.type = 'triangle'
      drone.frequency.value = 65.4
      const rumble = ctx.createGain()
      rumble.gain.value = .033
      drone.connect(rumble).connect(ambience)
      drone.start()
      setBed()
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') return ctx.resume().catch(() => {})
  }

  // One short pitch contour or a sweep of filtered noise. Limit overlap on dense volleys.
  function note(type, start, end, duration, gain, delay = 0, bed = false, sustain = 0) {
    if (voices >= (bed ? 14 : 24)) return
    const t = ctx.currentTime + delay
    const hiss = type === 'noise'
    const src = hiss ? ctx.createBufferSource() : ctx.createOscillator()
    const amp = ctx.createGain()
    let voice = src
    if (hiss) {
      src.buffer = noise
      voice = ctx.createBiquadFilter()
      voice.type = 'bandpass'
      voice.Q.value = .68
      src.connect(voice)
    } else src.type = type
    voice.frequency.setValueAtTime(start, t)
    voice.frequency.exponentialRampToValueAtTime(end, t + duration * .82)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(gain, t + Math.min(.01, duration * .1))
    if (sustain) amp.gain.linearRampToValueAtTime(gain * .69, t + sustain)
    amp.gain.exponentialRampToValueAtTime(.0001, t + duration)
    voice.connect(amp).connect(bed ? ambience : master)
    voices++
    src.onended = () => {
      voices--
      src.disconnect()
      if (hiss) voice.disconnect()
      amp.disconnect()
    }
    src.start(t)
    src.stop(t + duration + .01)
  }

  function play(event) {
    if (!ctx || closed || muted || ctx.state === 'closed') return
    const now = ctx.currentTime
    if (now - (last.get(event) ?? -Infinity) < (gaps[event] ?? .22)) return
    last.set(event, now)
    switch (event) {
      case 'graze':
        note('sine', 1190, 1320, .15, .087)
        note('sine', 1978, 1982, .11, .049, .033)
        break
      case 'ready':
        note('triangle', 660, 660, .26, .094)
        note('sine', 990, 990, .32, .11, .075)
        note('sine', 1320, 1320, .47, .10, .15)
        break
      case 'nova':
        // Close pitches beat together on the wind-up. Ignition, beam and
        // falling debris share the same 1.15 s window as the firing state.
        note('triangle', 106, 660, .31, .10, 0, false, .19)
        note('triangle', 112, 669, .31, .087, 0, false, .19)
        note('sine', 232, 44, .52, .22, .2)
        note('noise', 3360, 240, .9, .20, .21, false, .49)
        note('triangle', 215, 97, .92, .089, .23, false, .64)
        note('noise', 1250, 135, .28, .22, .87)
        break
      case 'pulse':
        note('triangle', (++variant % 3) * 36 + 840, 148, .105, .11)
        break
      case 'spread':
        note('triangle', 600, 98, .18, .13)
        note('noise', 3200, 430, .18, .17)
        break
      case 'missile':
        note('noise', 380, 3100, .48, .23)
        note('triangle', 130, 620, .35, .1)
        break
      case 'dash':
        note('noise', 5600, 310, .36, .21)
        note('sine', 400, 53, .24, .11)
        break
      case 'hit': note('noise', 2600, 830, .064, .12); break
      case 'kill':
        note('noise', 1480, 155, .26, .24)
        note('triangle', 183, 43, .24, .15)
        break
      case 'shield':
        note('sine', 1480, 350, .29, .13)
        note('sine', 1810, 435, .2, .08)
        break
      case 'hurt':
        note('sawtooth', 162, 42, .34, .12)
        note('noise', 2400, 160, .32, .26)
        break
      case 'alert':
        note('triangle', 720, 800, .13, .12)
        note('triangle', 720, 800, .13, .12, .14)
        break
      case 'hostile': note('triangle', 196, 380, .16, .075); break
      case 'break':
        note('noise', 3400, 320, .58, .28)
        note('triangle', 140, 35, .54, .18)
        note('noise', 4400, 1300, .2, .12, .13)
        break
      case 'boss':
        note('sawtooth', 82, 55, 1.4, .105)
        note('triangle', 122, 83, 1.35, .12, .12)
        break
      case 'pass':
        note('sine', 660, 660, .21, .14)
        note('sine', 990, 990, .34, .1, .07)
        break
      case 'clear':
        ;[330, 494, 659, 830, 988, 1318].forEach((f, i) => note('sine', f, f, .72, .15, i * .10))
        break
      case 'loss':
        ;[294, 220, 147, 98].forEach((f, i) => note('triangle', f, f * .97, .64, .15, i * .16))
        break
      case 'select': note('sine', 520, 820, .13, .1); break
    }
  }

  function music(pattern, delay) {
    const bar = Math.floor(beat / 8), step = beat % 8
    const eighth = 30 / pattern.bpm
    const intense = stage === 3 || stage === 6
    const bass = pattern.root * 2 ** (pattern.bass[bar] / 12)
    const kick = step === 0 || step === 4 || (intense && step === 3)
    if (kick) note('sine', 148, 38, .21, intense ? .16 : .12, delay, true)
    if (step === 2 || step === 6) {
      note('noise', 2150, 610, .145, .085, delay, true)
      note('triangle', 177, 125, .103, .05, delay, true)
    }
    if (step % 2) note('noise', 7200, 4800, step === 7 ? .11 : .064, .036, delay, true)
    const pitch = step === 5 || (intense && step === 7) ? 2*bass : bass
    note('triangle', pitch*1.018, pitch, eighth*.92, kick ? .074 : .091, delay, true, eighth*.32)
    const interval = pattern.motif[(step + (bar === 3 ? 3 : 0)) % 8]
    if (interval !== null && (intense || bar !== 2 || step % 2)) {
      const f = bass * 4 * 2 ** (interval / 12)
      note('sine', f*.985, f, eighth*1.45, .047, delay, true)
      if (step === 0 || step === 5) note('triangle', f, f, eighth*.81, .02, delay+eighth*.74, true)
    }
  }

  function update(chapter, active) {
    if (closed) return
    if (stage !== chapter || playing !== Boolean(active)) {
      stage = chapter
      playing = Boolean(active)
      setBed()
    }
    if (!ctx || muted || !playing || ctx.state !== 'running' || !chapters[stage]) return
    const now = ctx.currentTime
    if (now + .075 < nextBeat) return
    // At most one eighth per frame. Discard missed subdivisions after a stall.
    const pattern = chapters[stage], eighth = 30 / pattern.bpm
    if (now > nextBeat + .065) {
      const skip = Math.ceil((now-nextBeat) / eighth)
      nextBeat += skip * eighth
      beat = (beat + skip) % 32
      if (now + .075 < nextBeat) return
    }
    music(pattern, Math.max(0, nextBeat-now))
    beat = (beat+1) % 32
    nextBeat += eighth
  }

  function mute(value) {
    muted = Boolean(value)
    if (ctx && !closed) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, .012)
  }

  function dispose() {
    if (closed) return
    closed = true
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
    last.clear()
    ctx = master = ambience = noise = drone = engine = null
  }
  return { unlock, play, update, mute, dispose }
}
