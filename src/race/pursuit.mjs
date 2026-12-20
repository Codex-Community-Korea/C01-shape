import {launch,stepFlight,finishFlight,flightTick} from '../pilot/flight.mjs'

const min = 40, max = 130, required = 5, lost = 700
const ticksPerSecond = 1/flightTick
const axis = value => Number.isFinite(value) ? Math.max(-1,Math.min(1,value)) : 0

// A moving lead craft in the pilot's coordinate system. Position and heading
// share the same seeded path, including when restarting at a different frame rate.
function lead(t,phase) {
  const a = .82*t + phase, b = 1.47*t, c = .64*t + phase
  const x = 58*(Math.sin(a)-Math.sin(phase)) + 12*Math.sin(b)
  const y = 24*Math.sin(.93*t)
  const z = -180 - 145*t - 28*(Math.sin(c)-Math.sin(phase))
  const vx = 58*.82*Math.cos(a) + 12*1.47*Math.cos(b)
  const vy = 24*.93*Math.cos(.93*t)
  const forward = 145 + 28*.64*Math.cos(c)
  return {x,y,z,bearing:Math.atan2(vx,forward),speed:Math.hypot(vx,vy,forward),
    distance:180,inRange:false,held:0,min,max,required}
}

// J starts a new challenge. R restores this mode's original loadout.
// There is no flight ticket, campaign reward, race clock or persistent save.
export function createPursuit({index=0,modules={},seed=1220}={}) {
  if (!Number.isSafeInteger(seed)) throw new RangeError('Invalid pursuit seed')
  const phase = (seed % 997) * (2*Math.PI/997)
  const loadout = {...modules}
  let mode = 'free', ship, target, result, ticks, heldTicks, roll, score, remainder

  function restart() {
    ship = launch({index,modules:loadout,phase:'trial'})
    target = mode === 'free' ? null : lead(0,phase)
    ticks = heldTicks = roll = score = remainder = 0
    result = null
    return ship
  }

  function challenge() {
    if (mode === 'pursuit' || result) return ship
    mode = 'pursuit'
    return restart()
  }

  function finish(outcome,reason) {
    if (!result) {
      finishFlight(ship,outcome)
      result = Object.freeze({mode,outcome,reason,elapsed:ship.elapsed,score,index,practice:true})
    }
    return result
  }

  function advance(input) {
    ticks++
    const rise = axis(input.rise)
    if (target) target = lead(ticks*flightTick,phase)
    // G helps turn and match altitude, never controls throttle or overrides a climb.
    const reference = target ?? input.guide
    const goal = reference && input.align ? (rise ? {x:reference.x,z:reference.z} : reference) : null
    stepFlight(ship,input,flightTick,goal)
    ship.elapsed = ticks*flightTick
    ship.y += rise*80*flightTick
    roll += axis(input.roll)*2.4*flightTick
    if (!target) return

    const dx = target.x-ship.x, dz = ship.z-target.z
    const distance = target.distance = Math.hypot(dx,target.y-ship.y,dz)
    const behind = dx*Math.sin(target.bearing) + dz*Math.cos(target.bearing) > 0
    target.inRange = behind && distance >= min && distance <= max
    heldTicks = target.inRange ? heldTicks+1 : 0
    target.held = heldTicks*flightTick
    score = Math.max(score,Math.floor(heldTicks*100/ticksPerSecond))
    if (target.held >= required) finish('success','tracked')
    else if (distance > lost) finish('failure','lost')
  }

  function step(input={},dt=1/60) {
    if (result || !Number.isFinite(dt) || dt <= 0) return result
    const time = remainder + Math.min(dt,.25)
    const count = Math.floor(time/flightTick + 1e-9)
    remainder = Math.max(0,time-count*flightTick)
    for (let i=0;i<count && !result;i++) advance(input)
    return result
  }

  restart()
  return {
    step,challenge,restart,abort:()=>finish('abort','abort'),
    get ship(){ return ship },
    get target(){ return target },
    get mode(){ return mode },
    get score(){ return score },
    get elapsed(){ return ship.elapsed },
    get roll(){ return roll },
    get result(){ return result }
  }
}
