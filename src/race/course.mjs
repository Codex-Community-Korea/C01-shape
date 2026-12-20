// Course coordinates in metres. Every gate spans the XY plane, crossed toward -Z.
// The first bend is shallow, the double apex after the eighth gate is tighter.
const stations = [
  [0,  0, 140], [13,  4, 248], [34,  9, 347], [53,  7, 442], [61,  1, 530],
  [54, -6, 626], [32, -8, 732], [ 4, -1, 840], [-9,  8, 938], [-7, 10,1039],
  [ 9,  5,1135], [30, -2,1234], [44, -7,1325], [43, -7,1420], [26, -2,1522],
  [ 2,  5,1617], [-14, 8,1709], [-19, 6,1803], [-13, 2,1901], [0,  0,2000]
]

export function createCourse(distance=2000) {
  if (distance!==2000 && distance!==5160) throw new RangeError('Unsupported course length')
  const scale=distance/2000
  const gates = stations.map(([x,y,depth],i) => {
    const prev = stations[i-1] || [0,0,0]
    const next = stations[i+1] || [x,y,depth+100]
    const turn = Math.atan2(next[0]-x,next[2]-depth) - Math.atan2(x-prev[0],depth-prev[2])
    return {x:x*scale,y,z:-depth*scale,bank:-turn*1.6}
  })
  // The rock belt flanks the racing line. Its gaps are navigable without missiles.
  const rocks = []
  let prev={x:0,y:0,z:0}
  for (const [i,g] of gates.entries()) {
    const side = i%2===0 ? -1 : 1
    for (const [u,dx,dy,radius] of [[.45,side*(19+i%4),i%3-1,5+i%3],[.76,-side*(28+i%6),6-i%11,9+i%4]]) {
      rocks.push({
        x:prev.x+(g.x-prev.x)*u+dx, y:prev.y+(g.y-prev.y)*u+dy, z:prev.z+(g.z-prev.z)*u,
        radius,destroyed:false,hit:false
      })
    }
    if (distance===5160 && i%4===2) {
      // A second, inward-facing shoulder at five gaps of the full-length run.
      rocks.push({x:prev.x+(g.x-prev.x)*.22-side*13, y:prev.y,
        z:prev.z+(g.z-prev.z)*.22,radius:5,destroyed:false,hit:false})
    }
    prev=g
  }
  return {gates,rocks}
}
