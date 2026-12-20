import {wrap,distance,SIZE} from './terrain.mjs'
import {pitch} from './coverage.mjs'
import {segmentLimit,surveyPointLimit} from './survey.mjs'

const coord=n=>wrap(n)%SIZE

function light(height,x,z,w){
  const slope=(height(x+w,z+w)-height(x-w,z-w))/w
  // The outer ridges extend well above the 21 m plateau near the landing pad.
  const level=(height(x,z)+3)/(SIZE>288?34:24)
  return Math.max(0,Math.min(1,level+.22*slope))
}
function color(t,surveyed){
  const low=surveyed?[78,41,46]:[19,35,54]
  const high=surveyed?[230,146,86]:[69,96,119]
  return low.map((n,i)=>Math.round(n+t*(high[i]-n)))
}

// The host inserts area overlays immediately after the last terrain rect.
function terrainTiles(ground){
  const tiles=[]
  const rect=(x,z,w,color)=>'<rect x="'+x+'" y="'+z+'" width="'+(w+.1)+'" height="'+(w+.1)+'" fill="'+color+'"/>'
  function tint(x,z,w,surveyed){
    return 'rgb('+color(light(ground.height,x,z,w),surveyed).join(',')+')'
  }
  for(let z=0;z<SIZE;z+=pitch)for(let x=0;x<SIZE;x+=pitch){
    const w=pitch/2
    const orbital=rect(x,z,pitch,tint(x+w,z+w,w,false))
    let relief=''
    for(let j=z;j<z+pitch;j+=w)for(let i=x;i<x+pitch;i+=w){
      relief+=rect(i,j,w,tint(i+w/2,j+w/2,1,true))
    }
    tiles.push({x,z,orbital,relief})
  }
  return tiles
}

// The 1536 m map uses one offline, indexed bitmap. A pixel represents 4 m.
// The upper half of the palette is reserved for directly surveyed relief.
function terrainImage(ground){
  const width=SIZE/pitch, side=width*2
  const offset=54+256*4, bytes=new Uint8Array(offset+side*side)
  const header=new DataView(bytes.buffer)
  // Uncompressed 8-bit BMP, top row first. The row width is a multiple of 4.
  bytes.set([66,77])
  for(const [at,n] of [[2,bytes.length],[10,offset],[14,40],[18,side],[22,-side],[26,1|(8<<16)]])
    header.setInt32(at,n,true)
  for(let i=0;i<256;i++){
    const [r,g,b]=color((i%128)/127,i>=128)
    bytes.set([b,g,r],54+4*i)
  }
  const status=new Uint8Array(width*width)
  const shade=(x,z,w)=>Math.round(127*light(ground.height,x,z,w))
  let image
  return coverage=>{
    let dirty=false
    for(let row=0;row<width;row++)for(let col=0;col<width;col++){
      const x=col*pitch,z=row*pitch,index=row*width+col
      const known=!coverage||coverage.known(x,z)
      const next=known?2:1
      if(status[index]===next)continue
      status[index]=next
      dirty=true
      const k=offset+2*(row*side+col)
      if(known){
        bytes[k]=128+shade(x+2,z+2,1)
        bytes[k+1]=128+shade(x+6,z+2,1)
        bytes[k+side]=128+shade(x+2,z+6,1)
        bytes[k+side+1]=128+shade(x+6,z+6,1)
      }else{
        bytes[k]=bytes[k+1]=bytes[k+side]=bytes[k+side+1]=shade(x+4,z+4,4)
      }
    }
    if(dirty){
      let binary=''
      for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
      image='<image width="'+SIZE+'" height="'+SIZE+'" href="data:image/bmp;base64,'+btoa(binary)+'"/>'
    }
    return image
  }
}

// Walk the shortest segment in continuous coordinates. At each border, place
// the next piece on the opposite edge. Two different crossings give three pieces.
export function segmentPath(a,b){
  const x=coord(a.x),z=coord(a.z)
  const u=coord(b.x),v=coord(b.z)
  const sx=Math.abs(u-x)>SIZE/2?Math.sign(x-u)*SIZE:0
  const sz=Math.abs(v-z)>SIZE/2?Math.sign(z-v)*SIZE:0
  if(!sx&&!sz)return 'M'+x+' '+z+' L'+u+' '+v
  const dx=u+sx-x,dz=v+sz-z
  const cuts=[0,1]
  if(sx)cuts.push(((sx>0?SIZE:0)-x)/dx)
  if(sz)cuts.push(((sz>0?SIZE:0)-z)/dz)
  cuts.sort((a,b)=>a-b)
  let path=''
  for(let i=1;i<cuts.length;i++){
    const start=cuts[i-1],end=cuts[i]
    if(start===end)continue
    const mid=(start+end)/2
    const ox=Math.floor((x+mid*dx)/SIZE)*SIZE,oz=Math.floor((z+mid*dz)/SIZE)*SIZE
    path+='M'+(x+start*dx-ox)+' '+(z+start*dz-oz)+' L'+(x+end*dx-ox)+' '+(z+end*dz-oz)
  }
  return path
}

function recordedLines(trail){
  const strokes=[]
  let path='',rover
  function flush(){
    if(!path)return
    strokes.push('<path d="'+path+'" stroke="'+(rover?'#ffa369':'#81ffdf')+'" stroke-width="2" fill="none" pointer-events="none"/>')
    path=''
  }
  const usable=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z)&&(p.y==null||Number.isFinite(p.y))&&!p.air&&p.grounded!==false
  const count=Math.min(trail.length,surveyPointLimit)
  for(let i=1;i<count;i++){
    const a=trail[i-1],b=trail[i]
    if(!usable(a)||!usable(b)||b.start||!!a.rover!==!!b.rover||
       distance(a,b)>segmentLimit||Math.abs(a.y-b.y)>4)continue
    if(rover!==!!b.rover||SIZE<=288)flush()
    rover=!!b.rover
    path+=segmentPath(a,b)
  }
  flush()
  return strokes.join('')
}

export function mapPainter(ground) {
  let tiles,image
  function dot(p,r,color) {return '<circle cx="'+coord(p.x)+'" cy="'+coord(p.z)+'" r="'+r+'" fill="'+color+'"/>'}
  function marker(p,content) {
    return '<g transform="translate('+coord(p.x)+' '+coord(p.z)+')">'+content+'</g>'
  }
  return (el,p,state,anchor,{ship,rover,sites=[],animals=[]}={})=>{
    let backdrop=''
    if(SIZE>288){
      image??=terrainImage(ground)
      backdrop=image(state.coverage)
    }else{
      tiles??=terrainTiles(ground)
      for(const t of tiles)backdrop+=!state.coverage||state.coverage.known(t.x,t.z)?t.relief:t.orbital
    }
    const lines=recordedLines(state.trail)
    const deposits=sites.map(s=>marker(s,'<circle r="6" fill="none" stroke="#73cfff" stroke-width="1.5"/>')).join('')
    const wildlife=animals.length?animals.map((a,i)=>a.anchor?marker(a.anchor,
      '<circle r="5" fill="'+(a.observed?'#8dfbd3':'#ffcf64')+'" stroke="#251d2b"/>'+
      '<text text-anchor="middle" y="2.6" font-size="8" font-weight="bold" fill="#181526">'+(i+1)+'</text>'):'').join(''):anchor?dot(anchor,3,'#ffc056'):''
    const stations=state.posts.map(s=>marker(s,'<path stroke="#69ffe3" stroke-width="3" d="M-5 0H5M0 -5V5"/>')).join('')
    const lander=ship?marker(ship,'<path d="M0 -6L5 4H-5Z" fill="#ff924a" stroke="#4d2521"/>'):''
    const truck=rover?marker(rover,'<rect x="-4" y="-4" width="8" height="8" fill="#78caff" stroke="#14273e"/>'):''
    el.innerHTML=backdrop+lines+deposits+wildlife+lander+truck+stations+marker(p,'<circle r="2.8" fill="white" stroke="#0b1a2c"/>')
  }
}
