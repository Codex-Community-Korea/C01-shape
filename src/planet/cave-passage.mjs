// District-local coordinates in metres. Both spans are half widths.
// Roof and ceiling elevations are offsets from the terrain at each vertex.
const north=0,south=52,west=5,branch=25,width=4,outer=5.2
const arch=(d,r)=>Math.sqrt(Math.max(0,1-(d/r)**2))
const axis=z=>19+2*Math.sin(.12*z)
const ceiling=d=>5+3*arch(d,width)
const roof=d=>5.2+4.2*arch(d,outer)
export const caveProfile=Object.freeze({north,south,west,branch,width,outer,axis,ceiling,roof})

const boot=.36, suit=1.86
const inactive={clear:()=>true,walk(){}}

// The west branch ends at the winding axis. Joining the bores before
// computing clearance keeps the crossing free of an internal wall.
function distance(x,z){
  const east=x-axis(z)
  return east>0?east:Math.min(-east,Math.abs(z-branch))
}

export function caveSection(x,z){
  if(x<west||z<north||z>south)return null
  const d=distance(x,z)
  if(d>outer)return null
  return {distance:d,ceiling:d<=width?ceiling(d):0,roof:roof(d)}
}

export function createCavePassage(ground){
  const site=ground.size===1536&&ground.districts?.find(s=>s.id==='lava')
  if(!site)return inactive
  const delta=v=>v-ground.size*Math.round(v/ground.size)
  const floor=(x,z)=>ground.height(site.x+x,site.z+z)
  const near=(x,z)=>x>=west-3&&x<=21+outer+3&&z>=north-3&&z<=south+3

  // The ground stays at boot level under all three passages. A column may
  // have an open interval below its roof and another above it.
  function column(x,z,r){
    const base=floor(x,z)
    const end=Math.max(west-x,north-z,z-south)
    const free={base,ceiling:Infinity,top:-Infinity,depth:0}
    if(end>=r)return free
    // Round the lips at all three portals. At a portal sample the axis
    // on the actual end plane, not an extrapolation beyond the mouth.
    const margin=end<=0?r:Math.sqrt(r*r-end*end)
    const d=distance(x,Math.min(south,Math.max(north,z)))
    if(d>=outer+margin)return free
    const edge=d+margin
    const top=base+roof(Math.max(0,d-margin))
    const depth=Math.max(0,Math.min(edge-width,outer+margin-d,r-end))
    return {base,ceiling:edge<=width?base+ceiling(edge):base,top,depth}
  }

  // A segment check also covers mounting, dismounting and a boosted drive
  // in a long frame. An old save inside rock may move toward free space.
  function clear(p,margin=0,from){
    const x=delta(p.x-site.x),z=delta(p.z-site.z)
    const dx=from?delta(p.x-from.x):0,dz=from?delta(p.z-from.z):0
    if(Math.max(x,x-dx)<west-3||Math.min(x,x-dx)>21+outer+3||
      Math.max(z,z-dz)<north-3||Math.min(z,z-dz)>south+3)return true
    // The outer tyre treads are wider than the 1.08 m facility radius.
    const r=margin>=1.08?Math.max(margin,1.18):Math.max(boot,margin)
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.2))
    let depth=from?column(x-dx,z-dz,r).depth:0
    for(let i=1;i<=steps;i++){
      const t=1-i/steps
      const next=column(x-dx*t,z-dz*t,r)
      if(next.depth>0&&next.depth>=depth)return false
      depth=next.depth
    }
    return true
  }

  // Run after the host's gravity and foot placement, before sampling the
  // trail or checking the three echo sites. Resolve the two axes separately
  // so a diagonal input slides along the rock instead of pinning the pilot.
  function walk(p,from){
    let x=delta(from.x-site.x),z=delta(from.z-site.z)
    const dx=delta(p.x-from.x),dz=delta(p.z-from.z)
    if(!near(x,z)&&!near(x+dx,z+dz))return
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.16))
    let cell=column(x,z,boot),y=from.y
    let above=y>=cell.top-.01&&Number.isFinite(cell.top)
    let blocked=false
    function move(u,v){
      const next=column(u,v,boot)
      const over=y>=next.top-.01 || (above&&next.top<=y+.21)
      const wall=next.depth>0&&next.depth>=cell.depth
      const lowArch=!next.depth&&!cell.depth&&y+suit>next.ceiling+.01
      if(!over&&(wall||lowArch)){
        blocked=true
        return
      }
      if(above&&next.top<y-.21)p.grounded=false
      x=u
      z=v
      cell=next
      above=over&&Number.isFinite(next.top)
    }
    const dy=(p.y-from.y)/steps
    for(let i=0;i<steps;i++){
      if(dx)move(x+dx/steps,z)
      if(dz)move(x,z+dz/steps)
      y+=dy
      if(above){
        if(y<=cell.top||(p.vy<=0&&y-cell.top<.21)){
          y=cell.top
          p.vy=0
          p.grounded=true
        }
      }else if(!cell.depth&&y+suit>=cell.ceiling){
        y=cell.ceiling-suit
        p.vy=Math.min(0,p.vy)
        p.grounded=false
      }
    }
    if(blocked){
      p.x=from.x+(x-delta(from.x-site.x))
      p.z=from.z+(z-delta(from.z-site.z))
      p.speed*=Math.hypot(p.x-from.x,p.z-from.z)/Math.hypot(dx,dz)
    }
    if(!above&&(y<=cell.base||p.grounded)){
      y=cell.base
      p.grounded=true
      p.vy=0
    }
    p.y=y
  }
  return {clear,walk}
}
