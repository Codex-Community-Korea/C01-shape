import {stepKiteDrive,turnKite} from './kite-drive.mjs'

// Metres, seconds, radians. At bearing 0 the nose faces -Z. +X is starboard.
// Flight owns the hull and its consumables. Gate scoring, race timing, hit
// detection, upgrades purchased on the ground and saving belong to the host.
export const ships = Object.freeze([
  {name:'KITE 01',   maxSpeed:269, acceleration:103, turn:1.92, grip:8.4},
  {name:'VECTOR 27', maxSpeed:302, acceleration:121, turn:2.06, grip:9.2},
  {name:'PHASE',     maxSpeed:284, acceleration:112, turn:2.40, grip:10.4},
  {name:'TALON',     maxSpeed:326, acceleration:125, turn:1.73, grip:7.9},
  {name:'AURELIA',   maxSpeed:258, acceleration:135, turn:1.82, grip:9.7},
  {name:'OFFSET',    maxSpeed:312, acceleration:109, turn:2.23, grip:6.5},
].map(Object.freeze))

const mission = {
  entry: {power:.62, protection:20},
  trial: {power:.76, protection:12},
  escape:{power:1, protection:0},
}
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n))
const angle = r => Math.atan2(Math.sin(r),Math.cos(r))
const approach = (current,wanted,limit) => current + clamp(wanted-current,-limit,limit)
const gain = (rate,dt) => 1-Math.exp(-rate*dt)

export function launch({index=1,modules={},phase='escape',x=0,y=0,z=0,bearing=0}={}) {
  if (!Number.isInteger(index) || !ships[index]) throw new RangeError('Invalid ship index')
  if (!Object.hasOwn(mission,phase)) throw new RangeError('Unknown flight phase')
  if (![x,y,z,bearing].every(Number.isFinite)) throw new TypeError('Invalid launch pose')
  const levels = {}
  for (const key of ['engine','gyro','shield','missile']) {
    const level = modules[key] ?? 0
    if (!Number.isInteger(level) || level<0 || level>2) throw new RangeError(key+' must be 0, 1 or 2')
    levels[key] = level
  }
  const hull = ships[index]
  const {power,protection} = mission[phase]
  return {
    index,modules:levels,phase,x,y,z,bearing,course:bearing,power,protection,
    maxSpeed:hull.maxSpeed*power*(1+.18*levels.engine),
    acceleration:hull.acceleration*power*(1+.30*levels.engine),
    turn:hull.turn*(1+.24*levels.gyro),grip:hull.grip*(1+.45*levels.gyro),
    speed:0,bank:0,boost:100,boosting:false,shield:2*levels.shield,ammo:4*levels.missile,
    elapsed:0,shots:0,cooldown:0,result:null
  }
}

// Fixed 120 Hz integration, independent of the render frequency.
export const flightTick = 1/120
function integrate(s, input, target) {
  const dt = flightTick
  const manual = clamp(input.x || 0,-1,1)
  const throttle = clamp(input.z || 0,-1,1)
  const freeKite=s.kiteFrame && input.kiteFree===true
  let steer = manual
  if (target) {
    const dx=target.x-s.x, dz=target.z-s.z
    const distance = Math.hypot(dx,dz)
    if (input.align && !manual && distance>.01) {
      const offset = angle(Math.atan2(dx,-dz)-s.bearing)
      steer = clamp(offset*7/s.turn,-1,1)
    }
    // Match the next waypoint without teleporting on a target change.
    if (!freeKite && Number.isFinite(target.y)) {
      const rise = (target.y-s.y)*gain(Math.max(1.5,3*s.speed/Math.max(distance,1)),dt)
      s.y += clamp(rise,-80*dt,80*dt)
    }
  }
  if (freeKite) turnKite(s,input,steer,dt)
  else s.bearing = angle(s.bearing + steer*s.turn*dt)
  s.bank += (-steer*.68-s.bank)*gain(8,dt)
  if (s.kiteFrame) stepKiteDrive(s,input,throttle,dt,target)
  else {
    s.course = angle(s.course + angle(s.bearing-s.course)*gain(s.grip,dt))
    s.boosting = Boolean(input.boost && throttle>=0 && s.boost>0)
    if (s.boosting) s.boost = s.boost<=25*dt+1e-9 ? 0 : s.boost-25*dt
    const cap = s.maxSpeed*(s.boosting ? 1.36 : 1)
    if (throttle<0) s.speed = Math.max(0,s.speed + throttle*dt*s.acceleration*2.5)
    else if (s.speed>cap) s.speed = approach(s.speed,cap,s.acceleration*dt*1.5)
    else if (throttle>0 || s.boosting)
      s.speed = Math.min(cap,s.speed + s.acceleration*dt*(s.boosting ? 1.85 : throttle))
    else s.speed = Math.max(0,s.speed-9*dt)
    if (s.boost===0) s.boosting=false
  }
  s.x += Math.sin(s.course)*s.speed*dt
  s.z -= Math.cos(s.course)*s.speed*dt
  s.cooldown = Math.max(0,s.cooldown-dt)
  if (input.fire && s.ammo>0 && s.cooldown<=1e-9) {
    s.ammo--
    s.shots++
    s.cooldown=.32
  }
  s.elapsed += dt
  s.protection = Math.max(0,mission[s.phase].protection-s.elapsed)
  if (s.protection<1e-9) s.protection=0
}

export function stepFlight(state,input,dt,target) {
  if (state.result || !Number.isFinite(dt) || dt<=0) return state
  // Ignore suspended-tab time. The outer game loop also freezes on pause.
  const budget = (state.remainder ?? 0) + Math.min(dt,.25)
  const ticks = Math.floor(budget/flightTick + 1e-9)
  state.remainder = Math.max(0,budget-ticks*flightTick)
  for (let i=0;i<ticks;i++) integrate(state,input,target)
  return state
}

export function chargeBoost(s,amount=20) {
  if (!s.result && Number.isFinite(amount)) s.boost = clamp(s.boost+Math.max(0,amount),0,100)
  return s.boost
}

// Return the contact classification. The course decides how much time to
// add and whether an unprotected hit ends this particular mission.
export function hitFlight(s) {
  if (s.result) return 'inactive'
  if (s.protection>0) return 'protected'
  if (s.shield>0) { s.shield--; return 'shield' }
  s.speed *= .55
  return 'impact'
}

export function finishFlight(s,outcome) {
  if (!['success','failure','abort'].includes(outcome)) throw new RangeError('Unknown flight result')
  if (!s.result) {
    s.boosting = false
    s.result = {outcome,index:s.index,modules:{...s.modules},phase:s.phase,
      elapsed:s.elapsed,shots:s.shots,pose:{x:s.x,y:s.y,z:s.z,bearing:s.bearing}}
  }
  return structuredClone(s.result)
}

export function relaunch(s,options={}) {
  return launch({index:s.index,phase:s.phase,modules:s.modules,...options})
}
