// Only the long course has traffic crossing the racing line. Each rock
// reaches the outside of its arc near a normal unboosted arrival. Its motion
// depends on the race clock alone, so a replay never adjusts to the pilot.
export function createCrossings(gates) {
  if (gates.length!==20 || gates[19].z!==-5160) return []
  const rocks=[]
  for (const [i,crossing] of [3,7,11,15,19].entries()) {
    const a=gates[crossing-1], b=gates[crossing]
    const along=key=>a[key]+.3*(b[key]-a[key])
    const z=along('z')
    rocks.push({
      crossing,center:along('x'),y:along('y'),z,
      span:i%2 ? 16 : -16,peak:1.15-z/320,rate:.92/(1-z/1040),
      radius:6,destroyed:false,hit:false
    })
  }
  return moveCrossings(rocks,0)
}

export function moveCrossings(rocks,elapsed) {
  for (const rock of rocks) {
    if (!rock.crossing || rock.hit || rock.destroyed) continue
    const angle=(elapsed-rock.peak)*rock.rate
    rock.x=rock.center+rock.span*Math.cos(angle)
    rock.vx=-rock.span*rock.rate*Math.sin(angle)
  }
  return rocks
}

// Predict closest approach using the direction of travel, which can differ
// from the nose while banking. Return the live object used for missile lock.
export function nextThreat({ship,rocks,result,signalCount,zoneTargets}) {
  if (result) return null
  const course=ship.course ?? ship.bearing ?? 0, speed=ship.speed ?? 0
  const vx=ship.vx ?? Math.sin(course)*speed, vz=ship.vz ?? -Math.cos(course)*speed
  const horizon=signalCount===undefined?2.8:2.35+signalCount*.25
  let target=null, nearby=null
  for (const rock of rocks) {
    if (rock.hit || rock.destroyed || !Number.isFinite(rock.radius) || rock.radius<=0) continue
    const x=rock.x-ship.x, y=rock.y-ship.y, z=rock.z-ship.z
    const dx=vx-(rock.vx ?? 0), dy=(ship.vy ?? 0)-(rock.vy ?? 0), dz=vz-(rock.vz ?? 0)
    const speed2=dx*dx+dy*dy+dz*dz
    if (!speed2) continue
    const seconds=(x*dx+y*dy+z*dz)/speed2
    if (seconds<=0 || seconds>horizon || (target && seconds>=target.seconds)) continue
    const separation2=(x-dx*seconds)**2+(y-dy*seconds)**2+(z-dz*seconds)**2
    if (separation2<=(rock.radius+(ship.hitRadius??1.4))**2) target={rock,seconds}
    // Indestructible panels and the core still warrant a steering warning.
    // A close pass never takes precedence over a predicted hull collision.
    else if (zoneTargets && separation2<=(rock.radius+10)**2 && (!nearby || seconds<nearby.seconds))
      nearby={rock,seconds}
  }
  return target??nearby
}
