import {SIZE,wrap} from './terrain.mjs'

// Sampling and recording are independent. One bit per 8 m survey square.
export const pitch=8
const width=SIZE/pitch
// Reduce before wrapping so even malformed, extremely large finite positions
// cannot overflow the scan bounds and leave a loop counter stuck at Infinity.
const coord=n=>wrap(n%SIZE)%SIZE
const row=n=>Math.floor(coord(n)/pitch)
const index=(x,z)=>row(z)*width+row(x)

export function createCoverage(saved,lastCell){
  const bits=new Uint8Array(width*width/8)
  let explored=0,last=-1
  const known=(x,z)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return false
    const i=index(x,z)
    return !!(bits[i>>3] & (1<<(i%8)))
  }
  const restored=typeof saved==='string' && saved.length===bits.length*2 && /^[a-f0-9]+$/i.test(saved)
  if(restored){
    for(let i=0;i<bits.length;i++){
      bits[i]=parseInt(saved.slice(i*2,i*2+2),16)
      for(let v=bits[i];v;v&=v-1)explored++
    }
    // Keep the original scan centre until the pilot changes cell or mode.
    // The low bit selects the rover. Reject keys whose grid lacks even the
    // cells guaranteed to fit the indicated radius from anywhere in the cell.
    if(Number.isInteger(lastCell)&&lastCell>=0&&lastCell<width*width*2){
      const cell=lastCell>>1
      const x=(cell%width+.5)*pitch,z=(Math.floor(cell/width)+.5)*pitch
      const extent=(lastCell&1?64:48)-pitch
      if(known(x,z)&&known(x-extent,z)&&known(x+extent,z)&&known(x,z-extent)&&known(x,z+extent))
        last=lastCell
    }
  }
  function scan(p,radius){
    if(!Number.isFinite(p?.x)||!Number.isFinite(p.z)||explored===width*width)return
    // Intersect the circle with each local row. Wrap only the bit address,
    // so a scan at a corner also reveals the other three corners.
    const x=coord(p.x),z=coord(p.z)
    const south=Math.floor((z+radius)/pitch-.5)
    for(let j=Math.ceil((z-radius)/pitch-.5);j<=south;j++){
      const dz=(j+.5)*pitch-z
      const reach=Math.sqrt(Math.max(0,radius*radius-dz*dz))
      const east=Math.floor((x+reach)/pitch-.5)
      const base=((j+width)%width)*width
      for(let i=Math.ceil((x-reach)/pitch-.5);i<=east;i++){
        const cell=base+(i+width)%width
        const mask=1<<(cell&7)
        if(bits[cell>>3]&mask)continue
        bits[cell>>3]|=mask
        explored++
      }
    }
  }
  function visit(p,rover){
    if(!Number.isFinite(p?.x)||!Number.isFinite(p.z))return
    const key=index(p.x,p.z)*2+(rover?1:0)
    if(last===key)return
    last=key
    scan(p,rover?64:48)
  }
  return {known,visit,restored,station:p=>scan(p,100),
    get lastCell(){return last},
    get percent(){return 100*explored/(width*width)},
    save:()=>Array.from(bits,b=>b.toString(16).padStart(2,'0')).join('')}
}
