import { Vector3 } from 'three'

// One looping noise source and one transient oscillator per active flight.
// The existing SFX bus supplies its volume, compression and reverb tail.
const enabled = () => globalThis.__sfLab?.v?.effects === true
const unit = n => Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
const noise = new WeakMap()

function windBuffer(ctx) {
  if (!noise.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    // Keep audio out of the simulation's random sequence, including on A/B replay.
    let seed = 1739
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = seed / 2147483648 - 1
    }
    noise.set(ctx, buffer)
  }
  return noise.get(ctx)
}

// A pass occurs once, when the nearest point of relative travel crosses this frame.
// Measure the actual moving rocks, including those in the Mars entry shower.
function passDetector() {
  const old = new WeakMap(), pilot = new Vector3(), motion = new Vector3()
  const delta = new Vector3(), near = new Vector3(), right = new Vector3()
  let closest, dt, ship, hull
  function check(pos, radius, last = pos) {
    if (Math.abs(pos.z - ship.p.z) > radius + hull + 16 + Math.abs(motion.z) + Math.abs(pos.z - last.z)) return
    delta.subVectors(pos, last).sub(motion)
    const d2 = delta.lengthSq()
    if (d2 < (dt * 24) ** 2 || d2 > (dt * 850) ** 2) return
    near.subVectors(pos, ship.p)
    const elapsed = near.dot(delta) / d2
    if (elapsed < 0 || elapsed >= 1) return
    near.addScaledVector(delta, -elapsed)
    const distance = near.length(), gap = distance - radius - hull
    if (gap <= 0 || gap >= 16 || (closest && gap >= closest.gap)) return
    const side = near.dot(right.set(1,0,0).applyQuaternion(ship.attitude)) / distance
    closest = {gap, side, speed: unit(Math.sqrt(d2) / dt / 320)}
  }
  function moving(m, visible, pos, radius) {
    if (!visible) { old.delete(m); return }
    const last = old.get(m)
    if (dt && last) check(pos, radius, last)
    if (last) last.copy(pos)
    else old.set(m, pos.clone())
  }
  return (g, seconds) => {
    ship = g
    // Match the active contact geometry in shield.mjs, including chipped rocks.
    const shield = globalThis.__sfLab?.v?.hazards === true
    hull = shield ? 5.5 : 1.8
    closest = null
    dt = seconds > 0 && seconds < .15 ? seconds : 0
    motion.subVectors(g.p, pilot)
    pilot.copy(g.p)
    if (dt && motion.lengthSq() >= (dt * 24) ** 2) {
      for (const rock of g.rocks) if (!rock.destroyed) check(rock[0], shield ? rock[2] ?? rock[1] : rock[1])
      if (shield && g.labDust) for (const rock of g.labDust) if (!rock.destroyed) check(rock[0], rock[2])
    }
    for (const m of g.movers) moving(m, !m.destroyed, m.pos, shield ? m.labRadius ?? m.rad : m.rad)
    if (g.shower) for (const m of g.shower)
      moving(m, m.obj.visible, m.obj.position, m.radius * (shield ? m.labScale ?? 1 : 1))
    const incoming = g.labBelt?.incoming
    if (incoming) moving(incoming, shield && !incoming.destroyed && incoming.obj.visible, incoming.pos, incoming.rad)
    return closest
  }
}

function graph(ctx, bus) {
  const output = ctx.createGain(), wind = ctx.createBufferSource()
  const pan = ctx.createStereoPanner(), thump = ctx.createOscillator(), kick = ctx.createGain()
  output.gain.value = kick.gain.value = 0
  wind.buffer = windBuffer(ctx)
  wind.loop = true
  function layer(type, resonance, destination) {
    const filter = ctx.createBiquadFilter(), level = ctx.createGain()
    filter.type = type
    filter.Q.value = resonance
    level.gain.value = 0
    wind.connect(filter).connect(level).connect(destination)
    return {pitch: filter.frequency, level: level.gain}
  }
  const air = layer('bandpass', .78, output)
  const jet = layer('lowpass', 2.3, output)
  const sweep = layer('bandpass', 1.1, pan)
  const exhaust = layer('bandpass', .85, output)
  const detectPass = passDetector()
  pan.connect(output)
  thump.connect(kick).connect(output)
  output.connect(bus)
  wind.start()
  thump.start()
  let previous, lastPass = -Infinity

  function update(g, launch) {
    const t = ctx.currentTime
    const intro = launch?.active
    const speed = unit((intro ? 82 * launch.drive : g.speed) / 300)
    const power = unit((intro ? launch.drive : g.power) * (g.engineOutput ?? 1))
    const boost = !intro && !!g.boost
    const brake = !intro && !!g.brake
    const inside = !!g.cockpit
    const turn = unit(Math.abs(g.steer))
    const target = (param, value, tau) => param.setTargetAtTime(value, t, tau)
    target(output.gain, inside ? .68 : 1, .035)
    // Airflow follows actual speed through a coast. Jet pressure follows engine load.
    target(air.pitch, (inside ? 290 : 500) + speed * (inside ? 900 : 2500), .09)
    target(air.level, speed * (.065 + turn * .033 + (brake ? .065 : 0)), .085)
    target(jet.pitch, 115 + (inside ? 310 : 640) * power + (boost ? 270 : 0), .075)
    target(jet.level, power * (boost ? .165 : .098), .12)

    const continuous = previous && previous.time <= g.time && previous.pass <= g.pass
    const gate = continuous && g.pass > previous.pass
    const ignition = continuous && boost && !previous.boost
    const slowing = continuous && speed > .06 && brake && !previous.brake
    const vent = continuous && previous.boost && !boost
    const passing = detectPass(g, continuous && !intro ? g.time - previous.time : 0)
    const rock = t - lastPass > .16 && passing
    if (gate || ignition || slowing || rock || vent) {
      const length = rock ? .33 - .13 * rock.speed : gate ? .34 : ignition ? .42 : .25
      const envelope = (param, peak) => {
        param.cancelScheduledValues(t)
        param.setValueAtTime(Math.max(.0001, param.value), t)
        param.linearRampToValueAtTime(peak, t + .014)
        param.exponentialRampToValueAtTime(.0001, t + length)
      }
      if (vent) {
        exhaust.pitch.cancelScheduledValues(t)
        exhaust.pitch.setValueAtTime(2100, t)
        exhaust.pitch.exponentialRampToValueAtTime(370, t + .46)
        exhaust.level.cancelScheduledValues(t)
        exhaust.level.setValueAtTime(Math.max(.0001, exhaust.level.value), t)
        exhaust.level.linearRampToValueAtTime(.11, t + .026)
        exhaust.level.exponentialRampToValueAtTime(.0001, t + .62)
      }
      if (gate || ignition || slowing || rock) {
        const side = (inside ? .52 : .92) * (rock ? rock.side : gate ? (g.steer < 0 ? -1 : 1) : 0)
        pan.pan.cancelScheduledValues(t)
        pan.pan.setValueAtTime(rock ? side : -side, t)
        pan.pan.linearRampToValueAtTime(rock ? side * .32 : side, t + length * .56)
        sweep.pitch.cancelScheduledValues(t)
        sweep.pitch.setValueAtTime(rock ? 1400 + 2200 * rock.speed : gate ? 3200 : ignition ? 1650 : 800, t)
        sweep.pitch.exponentialRampToValueAtTime(rock ? 830 - 480 * rock.speed : gate ? 460 : ignition ? 260 : 2250, t + length * .75)
        envelope(sweep.level, rock ? (.09 + .14 * rock.speed) * (1 - rock.gap / 16) : gate ? .19 : ignition ? .145 : .088)
        if (rock) lastPass = t
      }
      if (ignition) {
        thump.frequency.cancelScheduledValues(t)
        thump.frequency.setValueAtTime(142, t)
        thump.frequency.exponentialRampToValueAtTime(46, t + .23)
        envelope(kick.gain, .065)
      }
    }
    previous = {time: g.time, pass: g.pass, boost, brake}
  }

  function stop() {
    const now = ctx.currentTime, fade = ctx.state === 'running' ? .045 : 0
    const disconnect = () => { wind.disconnect(); thump.disconnect(); output.disconnect() }
    output.gain.cancelScheduledValues(now)
    output.gain.setTargetAtTime(0, now, .007)
    wind.onended = disconnect
    wind.stop(now + fade)
    thump.stop(now + fade)
    if (!fade) disconnect()
  }
  return {ctx, update, stop}
}

export function createEngineAudio(G, orbit) {
  let active = false, layer = null, quiet = false
  const audible = () => G.settings.volume > 0 && G.settings.sfx > 0 &&
    G.audio.volumes?.master !== 0 && G.audio.volumes?.sfx !== 0
  const blocked = () => !active || G.mode !== 'orbit' || G.menu || G.paused ||
    G.testDeck?.paused || globalThis.__sfLab?.paused || document.hidden || orbit.blocked ||
    orbit.game?.state !== 'run' || orbit.game.wreck || orbit.game.impact || orbit.game.result || orbit.game.docked

  function unlock(event) {
    if (event?.isTrusted === false || !enabled() || blocked() || !audible()) return
    const a = G.audio
    if (!a.ctx) {
      a.init()
      if (!a.ctx) return
      a.setVolumes({master: G.settings.volume, sfx: G.settings.sfx, music: G.settings.music})
    }
    if (a.ctx.state === 'suspended') a.resume()
    // A deliberate mute leaves the original orbit context attached. Do not toggle it back on.
    if (!orbit.ready && !event?.composedPath?.().includes(orbit.button)) orbit.button.click()
  }

  function silence() {
    if (layer) { layer.stop(); layer = null }
  }
  function hush() {
    if (!quiet && enabled() && orbit.gain && G.audio.ctx) {
      orbit.gain.setTargetAtTime(0, G.audio.ctx.currentTime, .018)
      quiet = true
    }
    silence()
  }
  function guard() {
    if (!active) return
    if (!enabled()) { silence(); quiet = false; return }
    if (blocked() || orbit.muted || !audible() || G.audio.ctx?.state !== 'running') hush()
  }
  function status(state) {
    const run = state === 'run'
    silence()
    if (active === run) return
    active = run
    const listen = run ? 'addEventListener' : 'removeEventListener'
    for (const key of ['keydown', 'pointerdown', 'touchend']) window[listen](key, unlock, true)
    document[listen]('visibilitychange', guard)
    window[listen]('pagehide', hush)
    if (run && globalThis.navigator?.userActivation?.isActive) unlock()
  }
  function frame(game, launch) {
    if (!enabled()) { silence(); quiet = false; return true }
    const a = G.audio
    if (blocked() || !audible() || orbit.muted || !a.sfxBus || a.ctx?.state !== 'running') {
      hush()
      return false
    }
    quiet = false
    if (layer && layer.ctx !== a.ctx) silence()
    layer ??= graph(a.ctx, a.sfxBus)
    layer.update(game, launch)
    return true
  }
  return {frame, guard, status}
}
