import {Color, MathUtils} from 'three'
import {SIZE, delta, random, wrap} from './terrain.mjs'

const {smoothstep} = MathUtils
const mud = new Color(0x944332), salt = new Color(0xf4c688)
const shale = new Color(0x562c35), ochre = new Color(0xd48752)
const frost = new Color(0x87bacb), ice = new Color(0xd7f5f4), slag = new Color(0x392633)

// Use the existing metre vertices as the colour map. Both edges of a tile
// must see the same wind and bedding phase, even when the seed changes.
function weather(color,x,z,y,slope,coreY,grade){
  x=wrap(x)
  z=wrap(z)
  const dx=x-SIZE/2, dz=z-SIZE/2
  const exposure=smoothstep(dx*dx+dz*dz,15**2,25**2)
  if(!exposure)return
  const u=x*(2*Math.PI/SIZE), v=z*(2*Math.PI/SIZE)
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
  const dx=x-SIZE/2
  return Math.abs(dx)>5 && dx*dx+(z-SIZE/2)**2>16**2
}

function ledges(ground){
  const sites=[]
  for(let z=0;z<SIZE;z+=3)for(let x=0;x<SIZE;x+=3){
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
  const chosen=[]
  for(const site of sites){
    if(chosen.some(p=>delta(p.x-site.x)**2+delta(p.z-site.z)**2<6**2))continue
    chosen.push(site)
    if(chosen.length===72)break
  }
  return chosen
}

// Reuse the nearby rock instance batch. A long slab lies across the slope,
// with shorter fragments scattered away from the wall and partly buried.
export function createGeology(ground){
  const coreY=ground.height(65,40)
  const grade=(ground.height(96,32)-coreY)/31
  function tint(color,x,z,y,slope){
    weather(color,x,z,y,slope,coreY,grade)
  }
  function deposit(rocks){
    const rng=random(ground.seed+310)
    for(const site of ledges(ground)){
      const {x,z,y,heading}=site
      const width=.59+.23*rng()
      rocks.push([x,y-.045,z,width,.24,width*.56,Math.PI/2-heading,0x773d39])
      for(let i=0;i<6;i++){
        const angle=heading+(rng()-.5)*2.25
        const reach=.65+.29*i+.22*rng()
        const a=wrap(x+reach*Math.cos(angle)),b=wrap(z+reach*Math.sin(angle))
        const h=ground.height(a,b)
        if(!clear(a,b)||h>y+.15||ground.slope(a,b)>.6)continue
        const r=(.37-.05*i)*(.75+.35*rng())
        rocks.push([a,h-.12*r,b,r,.41*r,.74*r,Math.PI*rng(),i%2?0xa3573a:0xbf764d])
      }
    }
  }
  return {tint,deposit}
}
