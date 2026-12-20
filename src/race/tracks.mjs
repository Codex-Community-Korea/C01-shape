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
    [0,6,12,16,13,6,0,-4,-1,4,11,16,18,13,6,-1,-6,-7,-4,0]],
  // Pinch points are numbered by the gate at the end of each narrow approach.
  ['rim','분화구 가장자리','오른쪽으로 길게 돈다. 정상 부근의 8~11번 게이트에서 암석 사이가 좁아진다.',
    [0,6,17,33,51,69,85,97,105,109,108,103,94,81,65,47,30,16,6,0],
    [0,3,7,11,15,18,21,23,24,24,23,21,17,12,7,3,0,-2,-2,0],
    [8,9,10,11]],
  ['chute','붉은 수로','직선으로 가속한 뒤 좁은 수로를 타고 왼쪽 아래로 내려간다.',
    [0,0,0,0,0,0,-4,-15,-33,-54,-70,-76,-72,-59,-40,-20,-4,6,7,0],
    [0,2,6,12,16,17,14,8,1,-6,-12,-16,-16,-13,-8,-4,0,2,2,0],
    [7,8,9,12,13]],
  ['needles','암석 미로','짧은 코너를 좌우로 번갈아 돈다. 16번 게이트를 지나면 중앙으로 복귀한다.',
    [0,-8,-14,-9,4,14,12,0,-12,-14,-4,9,14,8,-6,-13,-10,-3,0,0],
    [0,4,8,7,3,-2,-4,-1,4,10,13,11,5,0,-3,-1,4,7,4,0],
    [3,6,10,13,16]],
  ['terrace','세 단의 절벽','오른쪽으로 세 번 계단처럼 오른 뒤 긴 내리막을 따라 왼쪽으로 돌아온다.',
    [0,8,23,33,36,38,45,60,71,74,76,82,92,93,84,68,48,27,10,0],
    [0,5,10,10,10,10,15,20,20,20,20,25,30,30,26,20,13,7,2,0],
    [4,5,9,10,14,15]],
  ['saddle','바람 고개','왼쪽 봉우리에서 골짜기로 내려간다. 오른쪽 고갯마루를 넘으면 바로 왼쪽으로 튼다.',
    [0,-12,-29,-45,-54,-53,-42,-24,-2,21,42,57,63,59,46,27,9,-3,-5,0],
    [0,5,11,17,21,19,13,6,-1,-6,-3,3,10,17,20,17,11,5,1,0],
    [5,8,9,10,15,16]],
  ['riftline','갈라진 평원','첫 굽이를 빠져나와 낮게 직진한다. 14번 게이트 뒤에서 다시 오른쪽으로 돈다.',
    [0,10,16,12,-1,-19,-34,-41,-42,-42,-42,-42,-42,-42,-36,-22,-6,5,7,0],
    [0,1,3,3,0,-4,-8,-10,-10,-10,-10,-10,-9,-6,0,7,11,9,4,0],
    [2,6,7,14,15,16]],
  ['switchback','귀환 능선','긴 왼쪽 굽이 뒤에 두 번 더 방향을 바꾼다. 마지막 암석 사이로 빠져나온다.',
    [0,-5,-17,-35,-54,-68,-74,-69,-54,-33,-10,12,28,33,25,8,-8,-15,-12,0],
    [0,4,10,15,17,14,8,1,-5,-7,-4,2,9,15,16,11,4,-1,-3,0],
    [6,7,13,14,17,18,19,20]]
]

export const tracks = Object.freeze(routes.map(([id,name,detail])=>Object.freeze({id,name,detail})))

export function createTrack(id=tracks[0].id,distance=5160) {
  const index=tracks.findIndex(track=>track.id===id)
  if(index<0) throw new RangeError('Unknown track')
  const course=createCourse(distance)
  if(!index) return course
  const [, , ,x,y,narrows]=routes[index]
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
    const pinch=narrows?narrows.includes(i+1):(i+index)%5===0
    for(const [u,dx,dy,radius] of [[.38,side*(pinch?23:28),i%5-2,5+i%3],
      [.74,-side*(pinch?29:36),((i*3+index)%13)-6,8+(i+index)%4]]) {
      rocks.push({x:prev.x+(g.x-prev.x)*u+dx,y:prev.y+(g.y-prev.y)*u+dy,
        z:prev.z+(g.z-prev.z)*u,radius,destroyed:false,hit:false})
    }
  }
  rocks.push(...createCrossings(gates))
  return {gates,rocks}
}
