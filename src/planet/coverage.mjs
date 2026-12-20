import {SIZE,wrap,distance} from './terrain.mjs'

// One 36 x 36 grid for a 288 m planet. Sampling and recording are independent.
export const pitch=8
const width=SIZE/pitch
const row=n=>Math.floor(wrap(n)/pitch)%width
const index=(x,z)=>row(z)*width+row(x)

export function createCoverage(saved){
  const bits=new Uint8Array(width*width/8)
  let explored=0,last=-1
  const known=(x,z)=>{
    const i=index(x,z)
    return !!(bits[i>>3] & (1<<(i%8)))
  }
  if(typeof saved==='string' && saved.length===bits.length*2 && /^[a-f0-9]+$/i.test(saved)){
    for(let i=0;i<bits.length;i++){
      bits[i]=parseInt(saved.slice(i*2,i*2+2),16)
      for(let v=bits[i];v;v&=v-1)explored++
    }
  }
  function scan(p,radius){
    for(let i=0;i<width*width;i++){
      const mask=1<<(i%8)
      if(bits[i>>3]&mask)continue
      const center={x:pitch*(i%width+.5),z:pitch*(Math.floor(i/width)+.5)}
      if(distance(center,p)<=radius){
        bits[i>>3]|=mask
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
  return {known,visit,station:p=>scan(p,100),
    get percent(){return 100*explored/(width*width)},
    save:()=>Array.from(bits,b=>b.toString(16).padStart(2,'0')).join('')}
}
