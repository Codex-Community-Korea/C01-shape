// Burn Window — an original adaptive score in D minor.
// Each harmony lists the bass and four upper voices. The second eight
// bars take the call up to F, returning via an A major dominant.
const HARMONY = [
  [38,50,57,65,76], [34,53,58,62,69], [29,53,60,65,69], [36,55,60,64,74],
  [38,50,57,65,74], [31,50,58,65,69], [34,53,58,62,69], [33,52,57,61,67],
  [29,53,60,65,69], [36,52,55,62,67], [38,53,57,62,69], [34,53,58,62,69],
  [31,50,58,62,69], [38,50,57,65,69], [39,51,58,63,67], [33,52,57,61,69]
]
// Sixteenth, pitch, length. Leave space for the answering ostinato.
const CALL = [
  [[0,69,4],[6,74,2],[9,76,2],[12,77,5]],
  [[3,74,3],[8,70,6]], [],
  [[7,67,2],[10,72,2],[13,76,2]],
  [[0,77,5],[7,76,2],[10,74,5]],
  [[2,70,3],[7,69,2],[10,67,4]], [],
  [[4,64,2],[8,69,3],[13,73,2]],
  [[0,72,4],[6,77,2],[9,79,2],[12,81,5]],
  [[3,79,4],[10,76,5]], [],
  [[4,74,3],[9,72,2],[12,70,3]],
  [[0,67,5],[6,70,2],[9,74,6]],
  [[2,69,4],[9,65,4]],
  [[0,67,4],[6,70,3],[12,75,4]],
  [[0,76,4],[6,73,4],[12,69,3]]
]
const PATTERNS = [[1,2,3,2,4,3,2,3],[3,1,2,4,2,3,4,2],[1,3,2,4,3,2,1,2]]
const hz = n => 440 * 2 ** ((n - 69) / 12)
const clamp = x => Math.max(0, Math.min(1, x))

function percussion(ctx) {
  let seed = 29471
  function drum(seconds, shape) {
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
    const pcm = b.getChannelData(0)
    let low = 0
    for (let i = 0; i < pcm.length; i++) {
      const t = i / ctx.sampleRate
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const n = seed / 2147483648 - 1
      low += .48 * (n - low)
      pcm[i] = shape(t, n - low, low) * Math.min(1, i / 23, (pcm.length - i) / 100)
    }
    return b
  }
  const {sin, exp} = Math
  return {
    kick: drum(.36, (t, h) => sin(2*Math.PI*(49*t+2.7*(1-exp(-51*t))))*exp(-13*t)+h*.4*exp(-340*t)),
    snare: drum(.24, (t,h,l) => (.47*sin(1180*t)+.21*sin(1977*t))*exp(-32*t)
      + (h*.79+l*.72)*exp(-19*t)*(t<.012?.65:1)),
    hat: drum(.13, (t,h) => (h+.13*sin(34312*t)*sin(15071*t))*exp(-46*t)),
    crash: drum(1.26, (t,h) => h*(.82+.18*sin(78*t))*exp(-3.95*t))
  }
}

export function createFlightScore(ctx, bus) {
  const makeWave = partials => ctx.createPeriodicWave(
    new Float32Array(partials.length+1), Float32Array.from([0,...partials]))
  const bass = makeWave([1,.32,.29,.13,.12,.045,.04])
  const horn = makeWave([.84,.65,.48,.5,.32,.23,.15,.08,.045,.015])
  const glass = makeWave([1,.26,.05,.13,.06,0,.05])
  const string = makeWave([1,.45,.28,.14,.08,.05])
  const drums = percussion(ctx)
  const output = ctx.createGain()
  output.gain.value = .82
  output.connect(bus)
  const lanes = [-.47,0,.47].map(pan => {
    if (!pan || !ctx.createStereoPanner) return output
    const lane = ctx.createStereoPanner()
    lane.pan.value = pan
    lane.connect(output)
    return lane
  })
  const active = new Map()
  let stopped = false, next = 0, tick = 0, energy = 0, target = 0, clock = null

  function play(source, chain, at, length, lane) {
    let tail = source
    for (const node of chain) {
      tail.connect(node)
      tail = node
    }
    tail.connect(lanes[lane])
    source.onended = () => {
      source.disconnect()
      for (const node of chain) node.disconnect()
      active.delete(source)
      source.onended = null
    }
    active.set(source, source.onended)
    source.start(at)
    source.stop(at + length)
  }

  function hit(name, at, amp, lane=1, rate=1) {
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = drums[name]
    source.playbackRate.value = rate
    gain.gain.value = amp
    play(source,[gain],at,source.buffer.duration/rate,lane)
  }

  function note(wave, key, at, len, amp, lane=1, cents=0) {
    const source = ctx.createOscillator(), env = ctx.createGain()
    source.setPeriodicWave(wave)
    source.frequency.value = hz(key)
    source.detune.value = cents
    const attack = Math.min(len*.26,wave===horn?.048:wave===string?.16:.006)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(amp, at+attack)
    env.gain.exponentialRampToValueAtTime(amp*(wave===glass?.14:.62),at+len*.7)
    env.gain.linearRampToValueAtTime(0,at+len)
    const chain = [env]
    if (wave===horn) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = .6
      filter.frequency.setValueAtTime(750,at)
      filter.frequency.exponentialRampToValueAtTime(1700+energy*1400, at+attack*1.5)
      filter.frequency.exponentialRampToValueAtTime(920, at+len)
      chain.unshift(filter)
    }
    play(source,chain,at,len+.004,lane)
  }

  function arrange(at, unit) {
    const bar = Math.floor(tick/16), s = tick%16, i = bar%16
    const section = Math.floor(bar/16)%3, chord = HARMONY[i]
    const battle = energy>.48, boss = energy>.82, fill = bar%4===3
    const side = tick%4<2?0:2
    const accent = s%4===0
    const kick = s===0 || s===8 || (energy>.23 && s===(bar%2?3:6))
      || (battle && s===11) || (boss && s===14)
    if (kick) hit('kick',at,accent?.161:.121)
    if (s===12 || (energy>.2 && s===4)) hit('snare',at,.077+energy*.028)
    if (fill && s>12 && (battle || s===15)) hit('snare',at,.014+(s-12)*.013,side,.85+.06*(s-12))
    if (s%4===2 || (battle && accent) || (boss && s%4===3))
      hit('hat',at,s%4===2?.046:.024,side,1+(s%3)*.072)
    if (!s && !(bar%8)) hit('crash',at,.038,2)

    if (!s) {
      for (let j=1;j<=3;j++)
        note(string,chord[j],at+.011*j,unit*16.6,.022,j%2?0:2,j%2?-5:5)
    }
    if (accent || (energy>.22 && s%4===2) || (battle && [3,11,15].includes(s))) {
      const pitch = s===15?HARMONY[(i+1)%16][0]-1:chord[0]+(s===6||s===11?12:0)
      note(bass,pitch,at+(kick?.021:0),unit*(energy>.22?1.48:3.2),accent?.092:.068)
    }

    const run = PATTERNS[(section+Math.floor(bar/4))%3]
    if ((s%2===0 || (battle && (boss || s%4===3))) && !(fill && s>12)) {
      const index = run[(battle?s:Math.floor(s/2))%8]
      const key = chord[index]+(index===1?12:0)
      note(glass,key,at,unit*1.77,accent?.032:.024,side)
      if (s%4===2) note(glass,key,at+unit*3,unit*2,.009,2-side)
    }
    if (boss && (s===0 || s===6 || s===10)) {
      note(horn,chord[0]+12,at,unit*2.2,.054,0,-5)
      note(horn,chord[2],at+.009,unit*2,.036,2,6)
    }
    if (section!==1 || i%8<4 || boss) {
      for (const [start,key,length] of CALL[i]) {
        if (start!==s) continue
        const duration = unit*length
        note(horn,key,at,duration,.059+energy*.012,1,-3)
        note(string,key,at+.012,duration*1.04,.026,2,6)
        if (battle) note(horn,key-12,at+.018,duration*.87,.032,0,-7)
      }
    }
  }

  function schedule() {
    if (stopped || ctx.state==='suspended' || ctx.state==='closed') return
    const now = ctx.currentTime
    // Never replay a backlog of notes after a throttled tab.
    if (next < now) next = now+.012
    while (next < now+.19) {
      energy += (target-energy)*(target>energy?.26:.115)
      const unit = 15/(116+34*energy)
      arrange(next,unit)
      tick++
      next += unit
    }
  }
  function update(level=0) {
    if (stopped) return
    target = Number.isFinite(level)?clamp(level):0
    if (clock===null) {
      next = ctx.currentTime+.018
      energy = target
      clock = setInterval(schedule,48)
    }
    schedule()
  }
  function dispose() {
    if (stopped) return
    stopped = true
    clearInterval(clock)
    const now = ctx.currentTime
    output.gain.setValueAtTime(output.gain.value,now)
    output.gain.linearRampToValueAtTime(0,now+.03)
    for (const source of active.keys()) source.stop(now+.035)
    setTimeout(() => {
      for (const disconnect of active.values()) disconnect()
      for (const lane of new Set(lanes)) lane.disconnect()
    },60)
  }
  return {update,dispose}
}
