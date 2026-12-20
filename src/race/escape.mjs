const origin={x:0,y:0,z:0}
const boundary=200
const release=185
const mix=(a,b,t)=>a+(b-a)*t

// Use the axis at the ship's depth, not the next marker on a bend. The
// warning has hysteresis, but only the outer boundary stops forward motion.
export function updateCorridor(r,p=r.ship) {
  const i=Math.min(r.next,r.gates.length-1)
  const a=r.gates[i-1]??origin, b=r.gates[i]
  const t=Math.max(0,Math.min(1,(p.z-a.z)/(b.z-a.z)))
  r.routeX=mix(a.x,b.x,t)
  r.routeY=mix(a.y,b.y,t)
  r.deviation=Math.max(Math.abs(p.x-r.routeX),Math.abs(p.y-r.routeY))
  r.sector=Math.max(0,Math.min(3,Math.floor(-4*p.z/r.distance)))
  const outside=r.deviation>boundary
  r.offCourse=outside || (r.offCourse && r.deviation>release)
  return outside
}

// Cross a marker plane even on a wide pass. At the final plane, wait for
// lateral/vertical recovery instead of awarding a distant landing.
export function escapeCrossing(r,p,g) {
  const s=r.ship
  if(s.z>g.z)return null
  const last=r.next===r.gates.length-1
  if(!last && s.z===p.z)return null
  const t=p.z<=g.z ? 0 : (p.z-g.z)/(p.z-s.z)
  const dx=mix(p.x,s.x,t)-g.x, dy=mix(p.y,s.y,t)-g.y
  if(last && Math.max(Math.abs(dx),Math.abs(dy))>boundary) {
    s.z=g.z
    if(Math.max(Math.abs(s.x-g.x),Math.abs(s.y-g.y))>boundary)return null
    return {t:1,offset:Math.hypot(s.x-g.x,s.y-g.y)}
  }
  return {t,offset:Math.hypot(dx,dy)}
}
