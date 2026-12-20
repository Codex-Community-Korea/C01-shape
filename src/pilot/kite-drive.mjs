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

export function stepKiteDrive(s,input,throttle,dt) {
  const brake=throttle<0
  const trim=!!input.precision
  const reverse=!!input.reverse
  const working=!s.overheat && !s.repair && (s.damage?.engine??0)<.75
  stepKiteBoost(s,!!input.boost,working && !brake && !trim && !reverse && !s.flip,dt)

  const stability=s.stability??98*(1+.4*s.modules.gyro)
  const stopping=108+stability*.71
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
