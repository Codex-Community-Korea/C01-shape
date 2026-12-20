// One square metre per cell. The mesh and ground contacts use the same diagonal.
import {createFrontier} from './frontier.mjs'
import {districts} from './districts.mjs'

// Select before the first mesh, physics body or campaign is allocated.
const requested=new URLSearchParams(globalThis.location?.search??'').get('planet')
export const SIZE = requested==='1536'?1536:288
export function wrap(v) { return v - Math.floor(v / SIZE) * SIZE }
export function delta(v) { return wrap(v + SIZE / 2) - SIZE / 2 }
export function distance(a,b) { return Math.hypot(delta(a.x-b.x), delta(a.z-b.z)) }
export function random(seed) {
  let n = seed >>> 0
  return () => ((n = (Math.imul(1664525,n) + 1013904223) >>> 0) / 4294967296)
}
const smooth = t => (t = Math.min(1,Math.max(0,t)), t*t*(3-2*t))
const mix = (a,b,f) => a + (b-a)*f

function landingTerrain(seed) {
  const SIZE=288
  const wrap=v=>v-Math.floor(v/SIZE)*SIZE
  const delta=v=>wrap(v+144)-144
  const rng = random(seed)
  const grid = new Float32Array(SIZE*SIZE)
  const layers = [5,10,22,46,95].map(n => {
    const values = Float32Array.from({length:n*n}, () => rng() * 2 - 1)
    return (x,z) => {
      x *= n/SIZE
      z *= n/SIZE
      const i = Math.floor(x), j = Math.floor(z)
      const u = smooth(x-i), v = smooth(z-j)
      const at = (a,b) => values[(a%n)+n*(b%n)]
      return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v)
    }
  })
  for (let z=0; z<SIZE; z++) for(let x=0; x<SIZE; x++) {
    const [a,b,c,d,e] = layers.map(fn => fn(x,z))
    const phase = z*Math.PI*2/SIZE
    const offset = Math.abs(delta(x-144-8*Math.sin(phase*2)-6*Math.sin(phase*4)))
    const shelf = smooth((offset + a*22 + b*11 + c*4 - 22)/11)
    const rim = smooth((offset + b*24 - 39)/16)
    const road = smooth((Math.abs(delta(x-144))-4)/19)
    const dunes = 2.4*a + 1.2*b + .58*c + .25*d + .11*e
    const bed = .46*Math.cos(phase*3) + .14*Math.sin(phase*8) + .09*c
    grid[x+SIZE*z] = 4 + bed + road * (dunes + shelf*(9+3*b+.7*d) + rim*(8+7*a+4*c))
  }
  const at = (i,j) => grid[wrap(i)+SIZE*wrap(j)]
  function height(x,z) {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x-i, v = z-j
    const b=at(i+1,j), c=at(i,j+1)
    return u+v<=1 ? (1-u-v)*at(i,j)+u*b+v*c : (u+v-1)*at(i+1,j+1)+(1-v)*b+(1-u)*c
  }
  function slope(x,z) {
    return Math.hypot(height(x+.5,z)-height(x-.5,z),height(x,z+.5)-height(x,z-.5))
  }
  return {seed, size:SIZE, height, slope}
}

export function createTerrain(seed=1220,size=SIZE){
  const core=landingTerrain(seed)
  if(size===288)return core
  if(size!==1536)throw new RangeError('행성 크기를 확인하세요.')
  return {seed,size,districts,...createFrontier(seed,core,districts)}
}
