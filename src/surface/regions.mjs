import {distance} from '../planet/terrain.mjs'

// The northern survey route passes through the shelf, dunes and ice field.
// Jet and rover charge are additions per second. All other effects are factors.
export const regions = [
  {id:'iron', name:'철의 분화구', x:146, z:202, radius:24, color:'#ff946a',
    effect:'중력 ×1.4 · 채굴 ×2', gravity:1.4, mining:2},
  {id:'float', name:'부유 대지', x:120, z:108, radius:19, color:'#c5adff',
    effect:'중력 ×0.5', gravity:.5},
  {id:'wind', name:'바람 사구', x:155, z:86, radius:20, color:'#ffda85',
    effect:'달리기·주행 ×1.4', speed:1.4},
  {id:'aurora', name:'북극 오로라', x:142, z:40, radius:22, color:'#76f5db',
    effect:'추진팩 +26/s · 로버 +11/s', jet:26, charge:11}
]

const normal = Object.freeze({name:'',strength:0,gravity:1,mining:1,speed:1,jet:0,charge:0})

export function regionAt(p) {
  for (const area of regions) {
    const depth = area.radius - distance(p,area)
    if (!(depth > 0)) continue
    // Smoothstep keeps the derivative continuous at both ends of the 3 m lip.
    const t = Math.min(1,depth/3)
    const strength = t*t*(3-2*t)
    return {
      name:area.name, strength,
      gravity:1 + ((area.gravity ?? 1)-1)*strength,
      mining:1 + ((area.mining ?? 1)-1)*strength,
      speed:1 + ((area.speed ?? 1)-1)*strength,
      jet:(area.jet ?? 0)*strength,
      charge:(area.charge ?? 0)*strength
    }
  }
  return normal
}
