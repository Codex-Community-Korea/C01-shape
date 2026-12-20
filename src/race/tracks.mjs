import {createCourse} from './course.mjs'
import {createCrossings} from './threat.mjs'

// 20 stations in order. Keep the launch axis clear and the same finish plane.
// Lateral distances scale with course length. Height is limited by climb rate.
const routes = [
  ['base','화성 회랑','두 번 오른쪽으로 굽은 뒤 마지막 능선을 돌아 나온다.'],
  ['rift','서쪽 단층','왼쪽 절벽을 끼고 상승한 뒤 낮은 골짜기를 가로지른다.',
    [0,-8,-24,-44,-61,-69,-65,-51,-32,-10,11,25,28,20,3,-15,-26,-27,-17,0],
    [0,4,9,14,17,16,11,5,-1,-6,-9,-10,-7,-2,4,9,12,10,5,0]],
  ['twin','쌍둥이 봉우리','연속 S자 사이의 두 정상에서 반대 방향으로 기체를 기울인다.',
    [0,12,27,34,31,17,0,-16,-25,-24,-14,2,17,24,20,7,-8,-16,-13,0],
    [0,6,12,16,13,6,0,-4,-1,4,11,16,18,13,6,-1,-6,-7,-4,0]]
]

export const tracks = Object.freeze(routes.map(([id,name,detail])=>Object.freeze({id,name,detail})))

export function createTrack(id=tracks[0].id,distance=5160) {
  const index=tracks.findIndex(track=>track.id===id)
  if(index<0) throw new RangeError('Unknown track')
  const course=createCourse(distance)
  if(!index) return course
  const [, , ,x,y]=routes[index]
  const {gates}=course
  const start={x:0,y:0,z:0}
  for (const [i,g] of gates.entries()) {
    g.x=x[i]*distance/2000
    g.y=y[i]
  }
  const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
  const rocks=[]
  for (const [i,g] of gates.entries()) {
    const prev=gates[i-1]??start, next=gates[i+1]
    const turn=(next?bearing(g,next):0)-bearing(prev,g)
    g.bank=-turn*1.6
    // Alternate tight and open sections. Keep room to dodge while banked.
    const side=(index+i)%2 ? 1:-1
    const pinch=(i+index)%5===0
    for(const [u,dx,dy,radius] of [[.38,side*(pinch?23:28),i%5-2,5+i%3],
      [.74,-side*(pinch?29:36),((i*3+index)%13)-6,8+(i+index)%4]]) {
      rocks.push({x:prev.x+(g.x-prev.x)*u+dx,y:prev.y+(g.y-prev.y)*u+dy,
        z:prev.z+(g.z-prev.z)*u,radius,destroyed:false,hit:false})
    }
  }
  rocks.push(...createCrossings(gates))
  return {gates,rocks}
}
