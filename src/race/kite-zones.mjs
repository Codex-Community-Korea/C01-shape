// The mission follows the current course, including its bends. Distances are
// measured along -Z, the same axis used for crossing a beacon.
function at(gates,depth) {
  const i=gates.findIndex(g=>-g.z>=depth)
  const a=gates[i-1]??{x:0,y:0,z:0}, b=gates[i]
  const u=(depth+a.z)/(a.z-b.z)
  return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:-depth}
}

export function prepareKiteZones(r) {
  if (!r.beacons || r.practice || r.distance!==5160 || r.ship.index!==0 ||
      !r.ship.kiteFrame || r.zoneTargets || r.elapsed || r.result) return r

  // Keep the static belt. The timed slalom in the shared course assumes
  // 320m/s and blocks an unmodified KITE at several consecutive crossings.
  r.rocks=r.rocks.filter(b=>!b.crossing)
  r.zoneTargets=[]
  function add(type,depth,radius,side,kind,params={}) {
    const origin=at(r.gates,depth)
    const rock={type,kind,origin,...origin,radius,side,hit:false,destroyed:false,
      vx:0,vy:0,...params}
    r.zoneTargets.push(rock)
    r.rocks.push(rock)
  }
  for (const [i,d] of [480,888,1376].entries())
    add('fall',d,[11,13,12][i],i===1?-1:1,'rock',{release:null})

  // Hinged walls and a low chip leave a high route through each opening.
  for (const [i,d] of [1910,2280,2670,3090].entries()) {
    const phase=i*1.85, rate=.92+i*.085
    for (const side of [-1,1])
      add('wall',d+side*5,12+2*((i+side+1)%3),side,'ice',{phase,rate})
    add('chip',d+32,6,0,'ice',{phase,rate})
  }
  add('panel',3595,7,-1,'metal',{rate:.58,phase:0,targetable:false})
  add('panel',4330,7,1,'metal',{rate:-.67,phase:1.7,targetable:false})
  for (const [i,d] of [3845,4080,4540].entries()) {
    const side=i===1?-1:1,rate=.58+.09*i,phase=1.2+i*1.3
    add('debris',d,i===1?10:8,side,'rock',{rate,phase})
    add('debris',d+44,5,side,'rock',{rate,phase:phase-.55,trail:true})
  }
  add('core',4875,75,-1,'rock',{targetable:false})
  stepKiteZones(r)
  return r
}

// Sample both the current and predicted positions without moving a live lock
// into the future. Motion is tied to flight time, never to render frames.
function locate(b,time,out) {
  const {origin,side,radius,type,rate,phase}=b
  if (type==='core') {
    out.x=origin.x-106
    out.y=origin.y+6
    return
  }
  if (type==='fall') {
    const u=b.release===null?0:Math.min(1,(time-b.release)/b.duration)
    out.x=origin.x+side*(radius+38-42*u)
    out.y=origin.y+64+18*u-164*u*u
    const speed=u>0 && u<1 ? 1/b.duration : 0
    out.vx=-side*42*speed
    out.vy=(18-328*u)*speed
    return
  }
  const a=time*rate+phase, c=Math.cos(a), s=Math.sin(a)
  let x,y
  if (type==='wall') {
    x=side*(radius+23-16*c)
    y=side*8*s
    out.vx=side*16*rate*s
    out.vy=side*8*rate*c
  } else if (type==='chip') {
    x=12*c
    y=-24+13*s
    out.vx=-12*rate*s
    out.vy=13*rate*c
  } else if (type==='panel') {
    x=side*(43-29*c)
    y=29*s-7
    out.vx=side*29*rate*s
    out.vy=29*rate*c
  } else {
    // The pair crosses the line on opposite sides of the flight plane.
    x=side*68*s
    y=(b.trail?-1:1)*(radius+9+4*c)
    out.vx=side*68*rate*c
    out.vy=(b.trail?1:-1)*4*rate*s
  }
  out.x=origin.x+x
  out.y=origin.y+y
}

const warnings={fall:'낙석',wall:'얼음 파편',chip:'얼음 파편',panel:'회전 전지판',debris:'횡단 파편',core:'대형 파편'}
const sectors={low:'붉은 협곡',ice:'얼음 구름',high:'폐위성 궤도',final:'마지막 잔해'}
export function stepKiteZones(r) {
  if (!r.zoneTargets || r.result) return
  const {ship,elapsed}=r
  const d=-ship.z
  r.zoneSector=d<1620?'low':d<3320?'ice':d<4660?'high':'final'
  r.sectorLabel=sectors[r.zoneSector]
  r.zoneWarning=null
  const forward=ship.speed*Math.cos(ship.course), lateral=ship.speed*Math.sin(ship.course)
  const lead=2.35+.25*Math.min(3,r.signalCount??0)
  const forecast={}
  for (const b of r.zoneTargets) {
    if (b.hit || b.destroyed) continue
    const distance=ship.z-b.z, eta=forward>0?distance/forward:Infinity
    const falling=b.type==='fall'
    if (falling && b.release===null && eta>0 && eta<=2.05 && distance<=620) {
      b.release=elapsed
      b.duration=Math.max(1.45,eta)*1.47
    }
    locate(b,elapsed,b)
    if (falling && b.release!==null && elapsed>=b.release+b.duration) {
      b.targetable=false
      continue
    }
    if (eta<=0 || eta>(falling?2.05:b.type==='core'?lead+.8:lead) ||
        (r.zoneWarning && eta>=r.zoneWarning.eta)) continue
    locate(b,elapsed+eta,forecast)
    const across=forecast.x-ship.x-lateral*eta, height=forecast.y-ship.y-(ship.vy??0)*eta
    const margin=b.type==='core'?70:falling?20:13
    if (Math.hypot(across,height)<=b.radius+margin)
      r.zoneWarning={text:warnings[b.type],eta,side:Math.sign(across),rock:b}
  }
}
