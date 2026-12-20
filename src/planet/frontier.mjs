// Coordinates and heights are metres. All features, including the large
// landforms crossing the edges, live on one periodic surface.
const side=1536, pad=144
const offset=v=>v-side*Math.round(v/side)
const mix=(a,b,t)=>a+(b-a)*t
function ease(a,b,x){
  if(x<=a)return 0
  if(x>=b)return 1
  const t=(x-a)/(b-a)
  return t*t*(3-2*t)
}

// Build a small periodic lattice once. Sampling a new page in a different
// order, or returning to one after a long drive, does not advance the seed.
function lattice(seed,pitch){
  const n=side/pitch, values=new Float32Array(n*n)
  let bits=(seed^Math.imul(0x9e3779b1,pitch))>>>0 || 1
  for(let i=0;i<values.length;i++){
    bits^=bits<<13
    bits^=bits>>>17
    bits^=bits<<5
    values[i]=bits/2147483648
  }
  return (x,z)=>{
    const i=Math.floor(x/pitch),j=Math.floor(z/pitch)
    const next=(i+1)%n,a=j*n,b=((j+1)%n)*n
    const u=ease(0,1,x/pitch-i),v=ease(0,1,z/pitch-j)
    return mix(mix(values[a+i],values[a+next],u),mix(values[b+i],values[b+next],u),v)
  }
}

// A fault running across the north splits before rejoining the low floor.
// The two scarps erode unevenly, leaving shelves and occasional high spurs.
function canyon(x,z,rock,fold){
  const north=offset(z-pad)+219
  if(Math.abs(north)>180)return 0
  const a=2*Math.PI*(x-pad)/side
  const cross=north+24*Math.sin(3*a)+14*Math.cos(5*a)+11*rock+4*fold
  const fork=65*ease(-.35,.85,Math.sin(2*a+1.4))
  const main=Math.abs(cross-.24*fork)
  const branch=Math.abs(cross+.82*fork)
  const cut=Math.min(main,branch*1.55)+6*fold
  return -10+6*ease(5,23,cut)+8*ease(27,46,cut)-4*ease(46,72,cut)
}

// The south-west basin spans about 622 m. Break the concentric rim on the
// north-east side, where a channel fans out into the lowest terrace.
function basin(x,z,h,rock,fold,grit){
  const u=offset(x-pad+443),v=offset(z-pad-358)
  if(Math.abs(u)>390||Math.abs(v)>390)return h
  const r=Math.hypot(u+.09*v,v*1.06)+13*rock+5*fold
  const bank=Math.abs(.55*u+v+21*rock+7*fold)
  const gap=ease(80,150,u)*(1-ease(8,49,bank))
  const terrace=4*ease(119,141,r)+5*ease(199,218,r)+9*ease(257,282,r)
  const rim=5*ease(278,304,r)-9*ease(311,340,r)
  const fan=4*ease(60,128,u)*(1-ease(128,214,u))*(1-ease(15,103,bank))
  const floor=6+rock+fold+grit+fan+terrace+rim-12*gap*ease(165,270,r)
  return mix(floor,h,ease(310,360,r))
}

const radii={polar:264,sea:202,volcano:172,basalt:228,lava:163,red:176,storm:244}
function formation(id,u,v,r,rock,fold,grit){
  // Preserve a natural low-gradient apron at each instrument location.
  const weather=rise=>rise+1.4*rock+.45*fold+.11*grit
  switch(id){
    case 'polar': {
      const turn=4*Math.atan2(v,u)+r/9+1.1*rock+.28*fold
      const grooves=ease(19,66,r)*ease(-.32,.96,Math.cos(turn))
      return weather(25-5.8*grooves-.025*r)
    }
    case 'sea': {
      const d=Math.hypot(u-29,.87*(v-8))+1.4*fold
      const beach=4*ease(6,18,d)+4*ease(19,29,d)
      return weather(5+beach+2.6*ease(54,64,d)+4*ease(88,112,d))
    }
    case 'volcano': {
      const rim=Math.hypot(u-25,v+23)+1.1*fold
      const crown=11*ease(3,14,rim)-8*ease(14,24,rim)
      return weather(20+crown-3*ease(40,106,rim)+2*rock*ease(34,92,rim))
    }
    case 'basalt': {
      const spine=u-.46*v+5*rock+1.4*fold
      const mesa=Math.abs(spine-24)
      const columns=6*ease(-.6,.8,Math.cos(spine*.145+fold))
      return weather(15+9*(1-ease(4,21,mesa))+columns*ease(36,74,r))
    }
    case 'lava': {
      const bank=Math.abs(u-.24*v+6*rock+3*fold)
      return weather(13+ease(18,50,r)*(10*ease(5,28,bank)+3*fold+2*rock))
    }
    case 'red': {
      const wash=Math.abs(v+8*Math.sin(u/34)+6*rock+2*fold)
      const bluffs=8*ease(14,34,wash)+4*ease(44,60,wash)
      return weather(11+bluffs+3*fold*ease(22,68,wash))
    }
    case 'storm': {
      const crest=Math.sin((u+v*.44)/7+1.5*rock+.42*fold)
      return weather(12+6*ease(12,55,r)*(.5+.5*crest)**2)
    }
  }
}

export function createFrontier(seed,core,districts){
  const shelf=lattice(seed,192),stone=lattice(seed,48)
  const drift=lattice(seed,16),sand=lattice(seed,6)
  const areas=districts.filter(p=>Object.hasOwn(radii,p.id))
  function elevation(x,z){
    const reach=Math.max(Math.abs(offset(x-pad)),Math.abs(offset(z-pad)))
    // One extra metre around the protected square also preserves the
    // half-metre slope samples used for walking and placing equipment.
    if(reach<=113)return core.height(x,z)
    const rock=stone(x,z),fold=drift(x,z),grit=sand(x,z)
    const h=18+6*shelf(x,z)+3*rock+1.3*fold+.36*grit
    let y=basin(x,z,h,rock,fold,grit)+canyon(x,z,rock,fold)
    for(const site of areas){
      const u=offset(x-site.x),v=offset(z-site.z),radius=radii[site.id]
      if(Math.abs(u)>radius+9||Math.abs(v)>radius+9)continue
      const r=Math.hypot(u,v)
      const weight=1-ease(radius*.52,radius,r+7*rock+2*fold)
      if(weight)y=mix(y,formation(site.id,u,v,r,rock,fold,grit),weight)
    }
    y=Math.max(2,y)
    // Keep both gradients of the existing landing area at the join.
    if(reach<168)y=mix(core.height(pad+offset(x-pad),pad+offset(z-pad)),y,ease(113,168,reach))
    return y
  }

  // Allocate 32 x 32 pages on first use, with at most 9 MiB of elevations.
  // Only vertices touched by physics, the visible mesh or a map are sampled.
  const pages=new Array((side/32)**2)
  function vertex(i,j){
    const x=i-side*Math.floor(i/side),z=j-side*Math.floor(j/side)
    const key=(z>>5)*(side/32)+(x>>5)
    const page=pages[key]??=new Float32Array(1024)
    const index=(z&31)*32+(x&31)
    if(!page[index])page[index]=elevation(x,z)
    return page[index]
  }
  function height(x,z){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j
    if(!u&&!v)return vertex(i,j)
    // Both collision and rendering meet on the NW cell's E-to-S diagonal.
    const east=vertex(i+1,j),south=vertex(i,j+1)
    return u+v<=1 ? (1-u-v)*vertex(i,j)+u*east+v*south
      : (u+v-1)*vertex(i+1,j+1)+(1-v)*east+(1-u)*south
  }
  function slope(x,z){
    return Math.hypot(height(x+.5,z)-height(x-.5,z),height(x,z+.5)-height(x,z-.5))
  }
  return {height,slope}
}
