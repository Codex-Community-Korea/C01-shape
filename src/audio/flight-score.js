// Breach the Meridian — original score for the launch and interception.
// Four-bar answers to a low E pedal, ending on a B major pickup. Each row
// contains bass, bowed root, third, fifth, and the upper neighbour.
const FIELD = [
  [28,40,43,47,53], [28,40,43,47,50], [36,48,52,55,59], [35,47,51,54,57],
  [28,40,43,47,52], [31,43,47,50,55], [29,41,45,48,53], [35,47,51,54,59],
  [33,45,48,52,55], [28,40,43,47,50], [36,48,52,55,59], [38,50,54,57,62],
  [28,40,43,47,53], [36,48,52,55,57], [29,41,45,48,53], [35,47,51,54,59]
]
const SIEGE = [FIELD[4],FIELD[2],FIELD[6],FIELD[3],FIELD[0],FIELD[11],FIELD[2],FIELD[7]]
// Three ways through the same string section. Negative degrees are accented.
const BOW = [
  [-1,1,3,-1,4,1,-3,2,-1,1,3,-1,2,1,-3,1],
  [-1,3,1,-2,1,3,-1,4,-1,3,1,2,-3,1,2,-3],
  [-1,1,2,3,-1,1,4,3,-1,2,3,-2,1,3,-1,3]
]
// Sixteenth, MIDI pitch, length. The short repeated note and rising fifth
// in the launch signal open into a full antiphonal brass theme at the boss.
const SIGNAL = [
  [[0,52,2],[3,52,1],[4,59,4],[10,60,2],[13,59,2]],
  [[0,55,5],[7,54,2],[10,52,4]],[],
  [[6,47,2],[9,51,3],[13,54,2]],
  [[0,64,3],[4,59,3],[10,67,4]],
  [[0,62,5],[7,59,2],[10,55,3]],[],
  [[4,59,2],[7,59,1],[8,63,4],[14,66,2]]
]
const STANDARD = [
  [[0,64,2],[3,64,1],[4,71,5],[10,72,2],[13,71,3]],
  [[0,67,6],[7,64,2],[10,62,2],[12,64,4]],
  [[0,65,2],[3,65,1],[4,72,5],[10,71,2],[13,69,3]],
  [[0,66,6],[7,64,2],[10,63,4],[15,59,1]],
  [[0,76,6],[7,74,2],[10,72,2],[12,71,4]],
  [[0,69,3],[4,71,2],[7,74,5],[13,66,2]],
  [[0,72,4],[6,71,2],[8,67,3],[12,69,3]],
  [[0,63,3],[4,64,2],[7,66,3],[10,71,5]]
]
const hz = n => 440 * 2 ** ((n - 69) / 12)
const clamp = x => Math.max(0, Math.min(1,x))
const instruments = new WeakMap()

function orchestra(ctx) {
  if (instruments.has(ctx)) return instruments.get(ctx)
  const wave = partials => ctx.createPeriodicWave(
    new Float32Array(partials.length+1),Float32Array.from([0,...partials]))
  // Precompute a driven oscillator once, so the bass never needs a per-note
  // distortion chain. Only the first 20 harmonics enter its wavetable.
  const {sin,cos,tanh,exp,PI} = Math
  const driven = new Float32Array(21)
  for (let i=0;i<256;i++) {
    const x = 2*PI*i/256
    const v = tanh(2.3*(sin(x)+.39*sin(2*x)+.21*sin(3*x)))
    for (let k=1;k<driven.length;k++) driven[k] += v*sin(k*x)/128
  }
  const bass = ctx.createPeriodicWave(new Float32Array(21),driven)
  const horn = wave([.93,.76,.65,.48,.47,.36,.24,.22,.11,.09,.07,.03])
  const bow = wave([.85,.8,.57,.32,.4,.26,.23,.28,.15,.1,.08,.06,.09,.04])
  const high = wave([1,.48,.37,.14,.16,.21,.08,.04])
  let seed = 513817
  function drum(seconds,shape) {
    const buffer = ctx.createBuffer(1,Math.ceil(ctx.sampleRate*seconds),ctx.sampleRate)
    const pcm = buffer.getChannelData(0)
    let low = 0
    for (let i=0;i<pcm.length;i++) {
      const t = i/ctx.sampleRate
      seed = (Math.imul(seed,1664525)+1013904223)>>>0
      const n = seed/2147483648-1
      low += .44*(n-low)
      pcm[i] = shape(t,n-low,low)*Math.min(1,i/17,(pcm.length-i)/120)
    }
    return buffer
  }
  const drums = {
    kick: drum(.255,(t,h) => sin(2*PI*(53*t+2.04*(1-exp(-76*t))))*exp(-17*t)
      + (.41*h+.24*sin(2960*t))*exp(-190*t)),
    snare: drum(.256,(t,h,l) => (.65*sin(1280*t)+.32*sin(2037*t))*exp(-27*t)
      + (.82*h+.94*l)*exp(-17*t)*(.91+.09*cos(538*t))),
    hat: drum(.121,(t,h) => (h+.15*sin(34312*t)*sin(15071*t))*exp(-42*t)),
    crash: drum(1.18,(t,h) => h*(.82+.18*sin(78*t))*exp(-3.95*t)),
    drum: drum(.92,(t,h,l) => {
      const a = 2*PI*(57*t+1.2*(1-exp(-41*t)))
      return (.76*sin(a)+.32*sin(1.53*a)+.19*sin(2.29*a))*exp(-5.5*t)
        + (.53*l+.2*h)*exp(-38*t)
    })
  }
  // A continuous soft knee above .14 caps the score at .24 before the
  // user's music fader. Gun sounds keep their own unrestricted signal path.
  const curve = Float32Array.from({length:2049},(_,i)=>{
    const x = i/1024-1, a = Math.abs(x)
    return a<=.14 ? x : Math.sign(x)*(.14+.10*tanh((a-.14)*10))
  })
  const bank = {bass,horn,bow,high,drums,curve}
  instruments.set(ctx,bank)
  return bank
}

export function createFlightScore(ctx,bus) {
  const {bass,horn,bow,high,drums,curve} = orchestra(ctx)
  const output = ctx.createGain(), room = ctx.createBiquadFilter(), limit = ctx.createWaveShaper()
  output.gain.value = .975
  room.type = 'highshelf'
  room.frequency.value = 2450
  room.gain.value = -3.4
  limit.curve = curve
  output.connect(room)
  room.connect(limit)
  limit.connect(bus)
  const lanes = [-.48,0,.48].map(pan => {
    if (!pan || !ctx.createStereoPanner) return output
    const lane = ctx.createStereoPanner()
    lane.pan.value = pan
    lane.connect(output)
    return lane
  })
  const active = new Map()
  let stopped = false, next = 0, tick = 0, energy = 0, target = 0, clock = null
  let boss = false

  function play(source,chain,at,length,lane) {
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
    active.set(source,source.onended)
    source.start(at)
    source.stop(at+length)
  }

  function hit(name,at,amp,lane=1,rate=1) {
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = drums[name]
    source.playbackRate.value = rate
    gain.gain.value = amp
    play(source,[gain],at,source.buffer.duration/rate,lane)
  }

  function note(wave,key,at,len,amp,lane=1,cents=0) {
    const source = ctx.createOscillator(), env = ctx.createGain()
    source.setPeriodicWave(wave)
    source.frequency.value = hz(key)
    source.detune.value = cents
    const attack = Math.min(len*.24,wave===horn ? .024 : wave===bass ? .004 : .009)
    env.gain.setValueAtTime(0,at)
    env.gain.linearRampToValueAtTime(amp,at+attack)
    env.gain.exponentialRampToValueAtTime(amp*(wave===bow ? .34 : .74),at+len*.71)
    env.gain.linearRampToValueAtTime(0,at+len)
    const chain = [env]
    if (wave===horn) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = .64
      filter.frequency.setValueAtTime(700,at)
      filter.frequency.exponentialRampToValueAtTime(1960+1100*energy,at+attack*1.6)
      filter.frequency.exponentialRampToValueAtTime(1210,at+len)
      chain.unshift(filter)
    }
    play(source,chain,at,len+.004,lane)
  }

  function arrange(at,unit) {
    // The first boss downbeat answers immediately, independent of the old
    // phrase position. Ordinary enemy packs peak at .84 on the flight bus.
    if (!boss && target>.92) {
      boss = true
      tick = 0
    } else if (boss && target<.88 && energy<.86 && tick%4===0) {
      boss = false
      tick = 64
    }
    const bar = Math.floor(tick/16), s = tick%16, section = Math.floor(bar/8)
    const progression = boss ? SIEGE : FIELD
    const chord = progression[bar%progression.length]
    const battle = energy>.56, fill = bar%4===3
    const accent = s%4===0, side = tick%4<2 ? 0 : 2
    const lift = boss && section%3===1 ? 5 : 0
    const down = s===0 || s===8
    const kick = down || s===1 || s===(bar%2 ? 7 : 6) || s===11
      || (battle && s===9) || (boss && (s===14 || s===15))
    if (kick) hit('kick',at,down ? .169 : .126,1,s===1 || s===9 ? 1.043 : 1)
    if (s===4 || s===12) {
      hit('snare',at,.124,1,s===4 ? 1.025 : .984)
      hit('snare',at+.019,.046,side,.91)
    } else if (s===3 || s===10 || s===15 || (battle && s===7)) {
      hit('snare',at,s===3 ? .041 : .054,side,1.08)
    }
    if (fill && s>=13) {
      hit('snare',at,.046+(s-13)*.017,2-side,.97)
      if (battle) hit('snare',at+unit*.5,.039,side,1.09)
    }
    if (s%4===2 || (battle && accent)) hit('hat',at,.048,side,1+(s%3)*.064)
    if (!s && !(bar%4)) hit('crash',at,.053,2)
    if (boss && (down || s===6 || (fill && s===14))) {
      hit('drum',at+.017,down ? .126 : .081,1,s===0 ? .81 : 1.17)
    } else if (!s && bar%4===0) hit('drum',at+.014,.092)

    // A clipped 3+3+2 bowing pattern stays audible beneath the downbeats.
    const figure = BOW[(section+Math.floor(bar/2))%BOW.length]
    const degree = figure[s], pitch = chord[Math.abs(degree)]+lift
    const strong = degree<0
    if (!fill || s<14 || battle)
      note(bow,pitch,at+.006,unit*(strong ? 1.18 : .83),strong ? .10 : .067,side,side ? 4 : -4)
    if (strong || (battle && s%4===2))
      note(high,pitch+12,at+.012,unit*1.14,boss ? .032 : .042,2-side,-6)
    if (accent || s===6 || s===10 || s===14 || (battle && s===3)) {
      const root = chord[0]+lift
      note(bass,root+(s===10 || s===3 ? 12 : 0),at+(kick ? .021 : .003),
        unit*(accent ? 1.86 : 1.22),accent ? .085 : .063)
    }

    const theme = boss ? STANDARD : SIGNAL
    const variant = !boss && section%2===1
    const phrase = variant ? (bar+4)%8 : bar%8
    if (variant && bar%8<4) {
      if (s===0 || s===6 || s===11) {
        note(horn,chord[1],at,unit*2.5,.072,0)
        note(horn,chord[3],at+.009,unit*2.21,.052,2)
      }
    } else {
      for (const [start,key,length] of theme[phrase]) {
        if (start!==s) continue
        const duration = unit*length, lead = key+lift
        note(horn,lead,at,duration,boss ? .101 : .084,1,-4)
        note(high,lead,at+.01,duration*.98,boss ? .042 : .032,2,6)
        if (boss || battle) note(horn,lead-12,at+.013,duration*.92,boss ? .071 : .043,0,-7)
        if (boss && length>=4) note(horn,chord[3]+lift,at+.023,duration*.85,.046,2,7)
      }
    }
  }

  function schedule() {
    if (stopped || ctx.state==='suspended' || ctx.state==='closed') return
    const now = ctx.currentTime
    if (next<now) next = now+.012
    while (next<now+.19) {
      energy += (target-energy)*(target>energy ? .28 : .115)
      const unit = 15/(148+28*energy)
      arrange(next,unit)
      tick++
      next += unit
    }
  }
  function update(level=0) {
    if (stopped) return
    target = Number.isFinite(level) ? clamp(level) : 0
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
      for (const node of new Set([...lanes,room,limit])) node.disconnect()
    },60)
  }
  return {update,dispose}
}
