// Mission-only propulsion. The flight loop calls this at 120 Hz. A 4320-unit
// reservoir divides exactly into both a 216-tick burn and a 480-tick refill.
const capacity=4320
const drain=capacity/216, refill=capacity/480
const coolTicks=72

export function stepKiteBoost(s,held,enabled,dt) {
  let fuel=Math.round(s.boost*capacity/100)
  let wait=Math.round((s.boostCooldown??0)/dt)
  const firing=held && enabled && !s.boostLock && wait===0 && fuel>0
  if (firing) {
    fuel=Math.max(0,fuel-drain)
    s.jetHot=true
  } else if (!held) {
    if (s.jetHot) {
      wait=coolTicks
      s.jetHot=false
    }
    if (wait) wait--
    else fuel=Math.min(capacity,fuel+refill)
  }
  // Release both Shift keys before retrying a rejected or empty burn.
  s.boostLock=held && (!firing || fuel===0)
  s.boosting=firing
  s.boostCooldown=wait*dt
  s.boost=100*fuel/capacity
}

// The escape mission has a level horizon. A half turn changes the nose, not
// the direction of travel. Unlike a camera change, this also turns thrust.
export function turnKite(s,input,steer,dt) {
  if (input.flip && !s.flip && !s.flipHeld) s.flip={from:s.bearing,elapsed:0}
  s.flipHeld=!!input.flip
  const turn=s.flip
  if (turn) {
    turn.elapsed+=dt
    const t=Math.min(1,turn.elapsed/1.12)
    s.bearing=turn.from-Math.PI*t*t*(3-2*t)
    if (t===1) s.flip=null
  } else {
    s.bearing+=steer*s.turn*dt*(input.precision?.28:1)
  }
  s.bearing=Math.atan2(Math.sin(s.bearing),Math.cos(s.bearing))
  s.flipping=!!s.flip
}

function liftKite(s,input,target,dt,braking,stop,stability) {
  const axis=value=>Math.min(1,Math.max(0,Number(value)||0))
  const lift=axis(input.up)-axis(input.down)
  let velocity=s.vy??0
  if (braking) {
    velocity-=Math.sign(velocity)*Math.min(Math.abs(velocity),stop*dt)
  } else if (lift) {
    const impulse=lift*s.acceleration*(input.precision?.087:.81)*dt
    const limit=input.precision?8:s.maxSpeed*(s.boosting?1:.76)
    const cap=Math.max(limit,Math.abs(velocity))
    velocity=Math.max(-cap,Math.min(cap,velocity+impulse))
  } else if (input.align && !s.flip && Number.isFinite(target?.y)) {
    // A held climb overrides guidance. On release, settle onto the next
    // beacon without jumping to its height or overshooting at close range.
    const delta=target.y-s.y
    const range=Math.hypot((target.x??s.x)-s.x,(target.z??s.z)-s.z)
    const gain=Math.max(1.5,3*s.speed/Math.max(1,range))
    const maxClimb=input.precision?8:80
    const aim=delta*(-Math.expm1(-gain*dt))/dt
    velocity=Math.max(-maxClimb,Math.min(maxClimb,aim))
  } else if (input.assist!==false && !s.flip && (input.z>0||s.boosting)) {
    velocity*=Math.exp(-dt*(2.6+.036*stability))
  }
  s.vy=velocity
  s.y+=velocity*dt
}

export function stepKiteDrive(s,input,throttle,dt,target) {
  const brake=throttle<0
  const trim=!!input.precision
  const reverse=!!input.reverse
  const working=!s.overheat && !s.repair && (s.damage?.engine??0)<.75
  stepKiteBoost(s,!!input.boost,working && !brake && !trim && !reverse && !s.flip,dt)

  const stability=s.stability??98*(1+.4*s.modules.gyro)
  const stopping=108+stability*.71
  if (input.kiteFree===true) liftKite(s,input,target,dt,brake,stopping,stability)
  if (brake) s.speed=Math.max(0,s.speed+throttle*dt*stopping)
  const demand=brake||s.flip?0:reverse?-.66:s.boosting?1:throttle
  if (demand) {
    // Resolve existing momentum in the nose frame. Turning without thrust
    // leaves the world velocity alone, even at the end of a boost.
    const slip=s.course-s.bearing
    let forward=s.speed*Math.cos(slip)
    let lateral=s.speed*Math.sin(slip)
    if (demand>0 && input.assist!==false) {
      if (forward>0) {
        const damping=Math.exp(-(2.6+.036*stability)*dt)
        forward+=(s.speed-forward)*(1-damping)
        lateral*=damping
        const gain=s.speed/Math.hypot(forward,lateral)
        forward*=gain
        lateral*=gain
      } else {
        const lateralLimit=(175+75*s.modules.gyro)*dt
        const correction=lateral*(1-Math.exp(-.061*stability*dt))
        lateral-=Math.max(-lateralLimit,Math.min(lateralLimit,correction))
      }
    }
    const thrust=(23+.72*s.acceleration)*(s.engineOutput??1)
    forward+=thrust*demand*dt*(trim?.1:s.boosting?2.28:1)
    const limit=trim?8:s.maxSpeed*(s.boosting?1:.76)*(1-.26*(s.damage?.engine??0))
    s.speed=Math.min(Math.hypot(forward,lateral),Math.max(limit,s.speed))
    if (s.speed) {
      const heading=s.bearing+Math.atan2(lateral,forward)
      s.course=Math.atan2(Math.sin(heading),Math.cos(heading))
    }
  }
  s.stopDist=s.speed*s.speed/(2*stopping)
}
