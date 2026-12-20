// Metres, +Y up. The pilot's origin is at the soles, Lumi's is at its centre.
// The ship is parked facing -Z. Terrain is supplied by the world, never cached as a mesh.
const clamp = t => Math.max(0, Math.min(1, t))
const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t))
const lerp = (a,b,t) => a + (b-a)*t
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z)
const duration = 2.35

function point(out,a,b,t) {
  for (const axis of ['x','y','z']) out[axis] = lerp(a[axis], b[axis], t)
}

function pickRamp(ship,floor) {
  // Prefer a gentle slope. Penalise lips or boulders crossing the walkable width.
  const candidates = []
  for (const side of [1,-1]) {
    const start = {x:ship.x+side*3, y:ship.y+.68, z:ship.z-.85}
    const end = {x:ship.x+side*5.65, z:start.z}
    end.y = floor(end.x,end.z)
    let obstruction = 0
    for (let i=0; i<=12; i++) {
      for (const off of [-.5,0,.5]) {
        const ground = floor(lerp(start.x,end.x,i/12),start.z+off)
        obstruction = Math.max(obstruction, ground-lerp(start.y,end.y,i/12))
      }
    }
    const score = Math.abs(start.y-end.y) + obstruction*8
    if (Number.isFinite(score)) candidates.push({start,end,side,width:1.15,score})
  }
  if (!candidates.length) throw new RangeError('No finite ground at either boarding ramp')
  return candidates.sort((a,b)=>a.score-b.score)[0]
}

export function createBoarding({floor,ship}) {
  const ramp = pickRamp(ship,floor)
  const seat = {x:ship.x,y:ship.y,z:ramp.start.z}
  return {
    ship, floor, seat, ramp, phase:'seated', canopy:0, canBoard:false, elapsed:0,
    pilot:{...seat,heading:0,grounded:false,vy:0,speed:0},
    lumi:{x:ship.x,y:ship.y+.45,z:ship.z+.5}
  }
}

function deckHeight({start,end,width},x,z) {
  if (Math.abs(z-start.z)>width/2) return -Infinity
  const t = (x-start.x)/(end.x-start.x)
  return t>=0 && t<=1 ? lerp(start.y,end.y,t) : -Infinity
}

function support(s,x,z) {
  return Math.max(s.floor(x,z),deckHeight(s.ramp,x,z))
}

function insideHull(s,x,z) {
  const dx = Math.abs(x-s.ship.x), dz = Math.abs(z-s.ship.z)
  // A central fuselage and the two wings, with boot clearance included.
  return (dx<1.4 && dz<3.72) || (dx<3.05 && dz<2.4)
}

function transfer(s,dt) {
  const {pilot:p,ramp:r,lumi,seat} = s
  const oldX = p.x, oldZ = p.z
  const boarding = s.phase==='boarding'
  s.elapsed += dt
  const progress = s.elapsed+1e-9 >= duration ? 1 : s.elapsed/duration
  // Retrace the outbound route when boarding. Walk up to the ramp first.
  const t = boarding ? 1-progress : progress
  s.canopy = smooth(t/.22) * smooth((1-t)/.18)
  const edge = .51
  if (t<edge) {
    point(p,seat,r.start,smooth((t-.18)/(edge-.18)))
    p.y += .56*Math.sin(Math.PI*clamp((t-.18)/(edge-.18)))
  } else if (t<.86) {
    point(p,r.start,r.end,smooth((t-edge)/.35))
  } else {
    point(p,r.end,s.approach,smooth((t-.86)/.14))
  }
  p.y = Math.max(p.y,support(s,p.x,p.z))
  p.speed = Math.hypot(p.x-oldX,p.z-oldZ)/dt
  p.heading = (boarding?-1:1)*r.side*Math.PI/2*smooth(t/.23)*smooth((1-t)/.14)
  p.grounded = t>=edge
  const dock = {x:seat.x,y:seat.y+.45,z:s.ship.z+.5}
  point(lumi,dock,s.droneTarget,smooth((t-.08)/.9))
  lumi.y = Math.max(lumi.y+1.9*Math.sin(Math.PI*t),support(s,lumi.x,lumi.z)+.6)
  if (progress<1) return
  s.phase = boarding?'seated':'walking'
  s.canBoard = !boarding
  s.canopy = 0
  p.heading = 0
  p.speed = 0
  p.grounded = !boarding
  if (boarding) {
    Object.assign(p,seat)
    Object.assign(lumi,dock)
  }
}

function walk(s,input,dt,heading) {
  const {pilot:p,lumi,ship,ramp} = s
  const x = input.x||0, z = input.z||0
  const pace = input.boost ? 6.4*(input.region?.speed ?? 1) : 3.8
  const speed = pace/Math.max(1,Math.hypot(x,z))
  const dx = (x*Math.cos(heading) + z*Math.sin(heading))*speed*dt
  const dz = (x*Math.sin(heading) - z*Math.cos(heading))*speed*dt
  const oldX = p.x, oldZ = p.z, stepHeight = p.y+.21
  function move(x,z) {
    if (insideHull(s,x,z)) return
    const y = support(s,x,z)
    if (!Number.isFinite(y) || y>stepHeight) return
    p.x=x
    p.z=z
  }
  move(p.x+dx,p.z)
  // Deflect a head-on approach down the high edge until it is low enough
  // to step over. Preserve deliberate tangential movement and jumps.
  if (p.grounded && Math.abs(dz)>=.8*Math.abs(dx) && Math.abs(p.z-ramp.start.z)>ramp.width/2 &&
      deckHeight(ramp,p.x,p.z+dz)>stepHeight) {
    const slide = Math.max(dx*ramp.side,Math.abs(dz)*.8)
    move(oldX+ramp.side*slide,p.z)
  } else move(p.x,p.z+dz)
  p.speed = Math.hypot(p.x-oldX,p.z-oldZ)/dt
  if (p.speed>0) p.heading = Math.atan2(p.x-oldX,oldZ-p.z)
  const below = support(s,p.x,p.z)
  if (p.grounded && p.y-below>.24) p.grounded=false
  if (!p.grounded) {
    p.vy -= 9.2*(input.region?.gravity ?? 1)*dt
    p.y += p.vy*dt
    if (p.y<=below) p.grounded = true
  }
  if (p.grounded) { p.y=below; p.vy=0 }
  s.canBoard = p.grounded && distance(p,s.ramp.end)<=1.35 && Math.abs(p.y-s.ramp.end.y)<1.05

  const follow = 1-Math.exp(-5*dt)
  lumi.x = lerp(lumi.x,p.x+.93*Math.cos(heading)+.45*Math.sin(heading),follow)
  lumi.z = lerp(lumi.z,p.z+.93*Math.sin(heading)-.45*Math.cos(heading),follow)
  const clearance = insideHull(s,lumi.x,lumi.z) ? ship.y+1.8 : -Infinity
  lumi.y = Math.max(clearance, support(s,lumi.x,lumi.z)+.65,lerp(lumi.y,p.y+1.65,follow))
}

export function stepBoarding(s,input,dt,heading=0) {
  if (!Number.isFinite(dt) || dt<=0) return s
  if (input.pressed?.has('KeyF') && (s.phase==='seated'||s.canBoard)) {
    const leaving = s.phase==='seated'
    s.phase = leaving?'exiting':'boarding'
    s.elapsed = 0
    s.canBoard = false
    s.pilot.speed = 0
    s.approach = leaving ? {...s.ramp.end} : {...s.pilot}
    s.droneTarget = leaving ? {...s.ramp.end,x:s.ramp.end.x+.93,z:s.ramp.end.z-.45,y:s.ramp.end.y+1.65} : {...s.lumi}
  }
  if (s.phase==='walking' && s.pilot.grounded && input.pressed?.has('Space')) {
    s.pilot.vy=5.1
    s.pilot.grounded=false
  }
  // Substeps prevent a long frame from crossing a wing or a raised terrain cell.
  const steps = Math.ceil(dt*60)
  for (let i=0; i<steps; i++) {
    if (s.phase==='walking') walk(s,input,dt/steps,heading)
    else if (s.phase!=='seated') transfer(s,dt/steps)
  }
  return s
}
