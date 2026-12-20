// Original score and foley. The host calls unlock() from the first user gesture.
const chords = [
  [38, 57, 62, 65, 76, 81], [34, 53, 57, 62, 74, 77],
  [41, 53, 60, 64, 69, 72], [36, 55, 62, 64, 67, 74],
  [38, 53, 57, 64, 69, 77], [31, 50, 58, 62, 69, 74],
  [34, 53, 60, 62, 72, 77], [36, 55, 60, 62, 67, 76]
]
const hz = note => 440 * 2 ** ((note - 69) / 12)
const safe = value => Number.isFinite(value) ? value : 0
const silent = () => {}

export function createRadio() {
  let ctx, master, music, wind, motor, turbine, drill, rotor, noise
  let muted = false, paused = false, disposed = false
  let nextBar = 0, bar = 0, nextMix = 0, nextStep = 0, foot = false
  const last = new Map()
  const page = globalThis.document
  const active = () => ctx && !disposed && !muted && !paused && !page?.hidden && ctx.state !== 'closed'

  function gain(dest, value = 0) {
    const g = ctx.createGain()
    g.gain.value = value
    g.connect(dest)
    return g
  }

  function filtered(input, output, cutoff, type = 'lowpass') {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = cutoff
    filter.Q.value = 0.55
    input.connect(filter)
    filter.connect(output)
    return filter
  }

  function init() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return
    ctx = new Audio({ latencyHint: 'interactive' })
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -13
    limiter.ratio.value = 5
    limiter.knee.value = 10
    limiter.connect(ctx.destination)
    master = gain(limiter)
    music = gain(master, 0.66)
    // Only the score feeds the echo. Navigation and tool cues stay close.
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.54
    music.connect(delay)
    const tail = gain(master, 0.19)
    filtered(delay, tail, 1750)
    tail.connect(delay)

    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate)
    const channel = noise.getChannelData(0)
    let seed = 415
    for (let i = 0; i < channel.length; ++i) {
      seed = (1664525 * seed + 1013904223) >>> 0
      channel[i] = seed / 2147483648 - 1
    }
    const air = ctx.createBufferSource()
    air.buffer = noise
    air.loop = true
    wind = gain(master)
    motor = gain(master)
    drill = gain(master)
    filtered(air, wind, 470, 'bandpass')
    filtered(air, motor, 380)
    filtered(air, drill, 1450, 'bandpass')
    air.start()
    turbine = ctx.createOscillator()
    turbine.type = 'triangle'
    turbine.frequency.value = 56
    turbine.connect(gain(motor, 0.26))
    turbine.start()
    rotor = ctx.createOscillator()
    rotor.frequency.value = 120
    rotor.connect(gain(drill, 0.22))
    rotor.start()
    page?.addEventListener('visibilitychange', visibility)
  }

  function visibility() {
    if (!ctx || ctx.state === 'closed') return
    if (page?.hidden) {
      ctx.suspend().catch(silent)
      return
    }
    if (!muted && ctx.state !== 'running') ctx.resume().catch(silent)
    master.gain.setTargetAtTime(active() ? 0.46 : 0, ctx.currentTime, 0.025)
  }

  function unlock() {
    if (disposed || muted || page?.hidden) return
    try {
      if (!ctx) init()
      if (ctx && (!master || ctx.state === 'closed')) dispose()
      else if (ctx && ctx.state !== 'running') visibility()
      else if (ctx && !paused && master.gain.value === 0) visibility()
    } catch { dispose() }
  }

  function toggle() {
    muted = !muted
    if (!muted) unlock()
    visibility()
    return muted
  }

  function note(at, frequency, length, volume, attack, type = 'sine', end = frequency, dest = master) {
    const source = ctx.createOscillator()
    const env = gain(dest)
    source.type = type
    source.frequency.setValueAtTime(frequency, at)
    if (end !== frequency) source.frequency.exponentialRampToValueAtTime(end, at + length)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(volume, at + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, at + length)
    source.connect(env)
    source.start(at)
    source.stop(at + length + 0.01)
  }

  function rustle(at, cutoff, length, volume) {
    const burst = ctx.createBufferSource()
    burst.buffer = noise
    const env = gain(master)
    filtered(burst, env, cutoff)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(volume, at + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0001, at + length)
    burst.start(at, at % 0.48, length)
  }

  function score(start, stage) {
    const chord = chords[bar % chords.length]
    const flight = stage === 'orbit' || stage === 'launch'
    const span = flight ? 4.8 : 6.4
    note(start, hz(chord[0]), span * 1.6, 0.115, 1.4, 'sine', hz(chord[0]), music)
    for (let i = 1; i < 4; i++) {
      const f = hz(chord[i])
      note(start + i * 0.12, f, span * 1.55, 0.054, 2, 'sine', f * 1.002, music)
      note(start + i * 0.12, f * 0.996, span * 1.34, 0.016, 1.8, 'triangle', f, music)
    }
    for (let i = 0; i < 4; i++) {
      if (!flight && (bar + i) % 3 === 1) continue
      const t = start + span * [0.065, 0.31, 0.62, 0.745][i]
      const f = hz(chord[(bar + 3 * i) % 5 + 1]) * (i % 2 ? 2 : 1)
      note(t, f, 2.4, 0.041, 0.018, 'sine', f, music)
      note(t, f * 2.005, 0.43, 0.007, 0.006, 'sine', f * 2, music)
    }
    ++bar
    nextBar = start + span
  }

  function update({ stage, time, speed, mining, thrust, paused: hold }) {
    if (paused !== !!hold) {
      paused = !!hold
      visibility()
    }
    if (!active() || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (now + 0.12 >= nextBar) score(Math.max(now + 0.012, nextBar), stage)
    if (now < nextMix) return
    nextMix = now + 0.046
    const walking = stage === 'surface'
    const power = Math.max(0, Math.min(1, safe(thrust)))
    const windGain = walking ? 0.075 + 0.025 * Math.sin(safe(time) * 0.52) : stage === 'descent' ? 0.15 : 0
    wind.gain.setTargetAtTime(windGain, now, 0.34)
    motor.gain.setTargetAtTime(0.38 * power, now, 0.13)
    turbine.frequency.setTargetAtTime(47 + power * 62, now, 0.18)
    drill.gain.setTargetAtTime(walking && mining ? 0.19 : 0, now, 0.041)
    rotor.frequency.setTargetAtTime(136 + 18 * Math.sin(now * 42), now, 0.03)
    if (walking && speed > 0.45 && speed < 10 && now >= nextStep) {
      foot = !foot
      nextStep = now + Math.max(0.21, Math.min(0.51, 1.25 / speed))
      rustle(now, foot ? 1090 : 860, 0.135, 0.128)
      note(now, foot ? 103 : 94, 0.113, 0.054, 0.008, 'sine', 62)
    }
  }

  function play(id) {
    if (!active()) return
    const t = ctx.currentTime
    if (t - (last.get(id) ?? -1) < 0.055) return
    last.set(id, t)
    switch (id) {
      case 'click': note(t, 610, 0.095, 0.054, 0.004, 'sine', 415); break
      case 'select': note(t, 440, 0.21, 0.074, 0.01, 'sine', 660); break
      case 'scan': note(t, 420, 0.63, 0.072, 0.09, 'sine', 1040); break
      case 'error': note(t, 235, 0.33, 0.105, 0.01, 'triangle', 131); break
      case 'jump': rustle(t, 800, 0.31, 0.29); note(t, 114, 0.31, 0.065, 0.01, 'sine', 228); break
      case 'land': rustle(t, 650, 0.72, 0.55); note(t, 109, 0.72, 0.28, 0.012, 'triangle', 32); break
      case 'launch': rustle(t, 770, 1.49, 0.66); note(t, 48, 1.76, 0.21, 0.32, 'triangle', 138); break
      case 'mine': rustle(t, 1790, 0.23, 0.28); note(t, 880, 0.39, 0.079, 0.008, 'sine', 872); break
      case 'build': case 'repair': case 'success': case 'start': {
        const pitches = id === 'repair' ? [55, 62, 69] : id === 'build' ? [50, 57, 65]
          : id === 'start' ? [50, 57, 64, 69] : [50, 57, 62, 66, 76]
        pitches.forEach((pitch, i) => note(t + i * 0.12, hz(pitch), 1.15, 0.094, 0.023))
        break
      }
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    page?.removeEventListener('visibilitychange', visibility)
    if (ctx && ctx.state !== 'closed') ctx.close().catch(silent)
    ctx = master = music = wind = motor = turbine = drill = rotor = noise = null
    last.clear()
  }

  return { unlock, toggle, get muted() { return muted }, update, play, dispose,
    get effectsOutput() { return active() ? master : null }
  }
}
