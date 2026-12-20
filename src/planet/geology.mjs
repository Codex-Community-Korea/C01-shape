import {Color, MathUtils} from 'three'
import {SIZE, random} from './terrain.mjs'

const {smoothstep} = MathUtils
const mud = new Color(0x944332), salt = new Color(0xf4c688)
const shale = new Color(0x562c35), ochre = new Color(0xd48752)
const frost = new Color(0x87bacb), ice = new Color(0xd7f5f4), slag = new Color(0x392633)
const landing=144, homeSize=landing*2

// Preserve the landing site's strata. Ease the wind pattern through a whole
// number of cycles on the outer terrain so it meets the original at zero.
function phase(x,span,adjustment){
  const shift=x>homeSize?adjustment*smoothstep(x,homeSize,span):0
  return (x+shift)*(2*Math.PI/homeSize)
}

// Use the existing metre vertices as the colour map. Both edges of a tile
// must see the same wind and bedding phase, even when the seed changes.
function weather(color,x,z,y,slope,coreY,grade,span,adjustment){
  const dx=x-landing, dz=z-landing
  const exposure=smoothstep(dx*dx+dz*dz,15**2,25**2)
  if(!exposure)return
  const u=phase(x,span,adjustment), v=phase(z,span,adjustment)
  const wind=Math.sin(5*u+3*v)+.45*Math.sin(11*v-7*u)
  const face=smoothstep(slope,.18,1)
  const layer=Math.cos(y*1.33+.38*wind)
  const valley=1-smoothstep(y,5,12)
  const cut=1-smoothstep(Math.abs(x-111+.4*(z-200)),12,34)
  const fault=cut*(1-smoothstep(Math.abs(z-210),26,51))

  // Alternating beds on exposed walls, with finer deposits along the bottom.
  const outcrop=exposure*Math.max(face*.7,fault*.87,smoothstep(y,18,29)*.6)
  color.lerp(shale,outcrop*(.64-.29*layer))
  color.lerp(ochre,outcrop*smoothstep(layer,.1,.92)*.75)
  const wash=Math.sin(18*u+3*v+wind+y*.82)
  color.lerp(mud,exposure*valley*(.27+.2*wash))
  color.lerp(salt,exposure*(.58*valley+.38*fault)*smoothstep(layer,.66,.99))

  // The two cores sit on one tilted vein. The lighter thread follows the
  // intersection of the rock surface and an inclined plane through the cores.
  const along=smoothstep(x,47,65)*(1-smoothstep(x,96,118))
  if(along && z<64){
    const cross=z-40+(x-65)*8/31
    const band=along*(1-smoothstep(Math.abs(cross),3,16))
    const seam=cross+.68*(y-coreY-(x-65)*grade)+1.2*wind
    color.lerp(frost,band*(.72-.24*face))
    color.lerp(ice,band*(1-smoothstep(Math.abs(seam),.5,3.5))*.89)
  }

  // The widening ejecta arc joins the five meteor crossings.
  const plume=smoothstep(x,148,158)*(1-smoothstep(x,254,271))
  if(plume){
    const t=(x-156)/98
    const offset=z-232-12*t*t
    const radius=7+5*t+wind
    const ash=plume*(1-smoothstep(Math.abs(offset),1,radius))
    color.lerp(slag,ash*(.76+.11*Math.sin(offset*1.8+wind+.55*y)))
  }
}

const directions=[[5,0],[-5,0],[0,5],[0,-5],[4,4],[-4,4],[4,-4],[-4,-4]]
function clear(x,z){
  const dx=x-landing, dz=z-landing
  return Math.abs(dz)>landing || Math.abs(dx)>5 && dx*dx+dz*dz>16**2
}

function ledges(ground,originX,originZ,size,wrap,delta){
  const sites=[]
  for(let j=0;j<size;j+=3)for(let i=0;i<size;i+=3){
    const x=wrap(originX+i),z=wrap(originZ+j)
    if(!clear(x,z)||ground.slope(x,z)>.45)continue
    const y=ground.height(x,z)
    let rise=4.3, heading
    for(const [a,b] of directions){
      const relief=ground.height(x+a,z+b)-y
      if(relief>rise){
        rise=relief
        heading=Math.atan2(-b,-a)
      }
    }
    if(heading!==undefined)sites.push({x,z,y,rise,heading})
  }
  sites.sort((a,b)=>b.rise-a.rise)
  const chosen=[],limit=Math.ceil(72*(size/homeSize)**2)
  for(const site of sites){
    if(chosen.some(p=>delta(p.x-site.x)**2+delta(p.z-site.z)**2<6**2))continue
    chosen.push(site)
    if(chosen.length===limit)break
  }
  return chosen
}

// Reuse the nearby rock instance batch. A long slab lies across the slope,
// with shorter fragments scattered away from the wall and partly buried.
export function createGeology(ground){
  const span=ground.size??SIZE
  const wrap=x=>x-Math.floor(x/span)*span
  const delta=x=>x-Math.round(x/span)*span
  const adjustment=Math.round(span/homeSize)*homeSize-span
  const coreY=ground.height(65,40)
  const grade=(ground.height(96,32)-coreY)/31
  function tint(color,x,z,y,slope){
    weather(color,wrap(x),wrap(z),y,slope,coreY,grade,span,adjustment)
  }
  function deposit(rocks,{x:originX=0,z:originZ=0,size=homeSize}={}){
    // The base pass always covers the old 288 m square. Remote tiles opt in
    // separately and must not consume the base pass's random sequence.
    const rng=random(ground.seed+310+wrap(originX)+span*wrap(originZ))
    function place(x,y,z,w,h,d,angle,color){
      const dx=ground.height(x+.5,z)-ground.height(x-.5,z)
      const dz=ground.height(x,z+.5)-ground.height(x,z-.5)
      rocks.push([x,y,z,w,h,d,angle,color,dx,dz])
    }
    for(const site of ledges(ground,originX,originZ,size,wrap,delta)){
      const {x,z,y,heading}=site
      const width=.59+.23*rng()
      place(x,y-.045,z,width,.24,width*.56,Math.PI/2-heading,0x773d39)
      for(let i=0;i<6;i++){
        const angle=heading+(rng()-.5)*2.25
        const reach=.65+.29*i+.22*rng()
        const a=wrap(x+reach*Math.cos(angle)),b=wrap(z+reach*Math.sin(angle))
        const h=ground.height(a,b)
        if(!clear(a,b)||h>y+.15||ground.slope(a,b)>.6)continue
        const r=(.37-.05*i)*(.75+.35*rng())
        place(a,h-.12*r,b,r,.41*r,.74*r,Math.PI*rng(),i%2?0xa3573a:0xbf764d)
      }
    }
  }
  return {tint,deposit}
}
