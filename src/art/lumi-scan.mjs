import * as T from 'three'
import {delta,distance} from '../planet/terrain.mjs'
import {deposits} from '../surface/economy.mjs'
import {drillSpacing,reach} from '../surface/work.mjs'

const sides=160, radius=14, rate=13, echo=.29
const gridSegments=12, haloSegments=24
const mint=new T.Color(0x70ffef), gold=new T.Color(0xffce63)
const gridColour=new T.Color(0xe0f5ff)
const circle=Array.from({length:sides},(_,i)=>{
  const a=i*2*Math.PI/sides
  return [Math.cos(a),Math.sin(a)]
})

// Pulse, ore glints and the guidance trail share a single depth-tested batch.
export function createScanner(scene,ground){
  // Eight grid lines, up to nine quartered cells and eight additional veins.
  const quads=sides*4+deposits.length*2+10+8*gridSegments+9*4+8*haloSegments
  const geo=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(quads*12),3).setUsage(T.DynamicDrawUsage)
  const colours=new T.BufferAttribute(new Float32Array(quads*16),4).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',positions)
  geo.setAttribute('color',colours)
  const indices=new Uint16Array(quads*6)
  for(let q=0;q<quads;q++){
    const i=q*4
    indices.set([i,i+1,i+2, i+2,i+3,i],q*6)
  }
  geo.setIndex(new T.BufferAttribute(indices,1))
  const material=new T.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:T.DoubleSide, toneMapped:false
  })
  material.forceSinglePass=true
  const batch=new T.Mesh(geo,material)
  batch.name='LUMI · terrain scan'
  batch.frustumCulled=false
  scene.add(batch)
  let count,start,pending,ox,oz
  function reset(){
    pending=false
    start=-Infinity
    count=0
    geo.setDrawRange(0,0)
    batch.visible=false
  }
  function vertex(x,y,z,col,alpha){
    positions.setXYZ(count,x,y,z)
    colours.setXYZW(count++,col.r,col.g,col.b,alpha)
  }
  function surface(x,z,col,alpha){
    vertex(x,ground.height(x,z)+.085,z,col,alpha)
  }
  // Each wave has a sharp leading edge and a feathered wake. Sample both
  // edges of each ribbon so a slope cannot swallow the downhill half.
  function ring(x,z,r,opacity){
    if(r<=0||r>=radius)return
    const power=opacity*Math.min(1,r*2,(radius-r)/3)
    const tail=Math.min(r*.7,.44+r*.02)
    for(let i=0;i<sides;i++){
      const [a,b]=circle[i], [u,v]=circle[(i+1)%sides]
      for(const w of [-tail,Math.min(.072,radius-r)]){
        surface(x+a*r,z+b*r,mint,power)
        surface(x+u*r,z+v*r,mint,power)
        surface(x+u*(r+w),z+v*(r+w),mint,0)
        surface(x+a*(r+w),z+b*(r+w),mint,0)
      }
    }
  }
  function glint(x,z,age,high){
    const t=age/.68
    if(t<0||t>=1)return
    const shine=Math.sin(Math.sqrt(t)*Math.PI)
    const y=ground.height(x,z)+(high?1.29:.91)+t*.34
    for(let k=0;k<2;k++){
      const dx=k ? .093 : 0, dz=k ? 0 : .093
      vertex(x,y+.19,z,mint,0)
      vertex(x+dx,y,z+dz,mint,shine)
      vertex(x,y-.55,z,mint,.08*shine)
      vertex(x-dx,y,z-dz,mint,shine)
    }
  }
  function guide(time,player,lumi,target){
    const x=player.x+delta(lumi.position.x-player.x)
    const z=player.z+delta(lumi.position.z-player.z)
    const dx=delta(target.x-x),dz=delta(target.z-z)
    const length=Math.hypot(dx,dz)
    if(length<1.3)return
    const a=dx/length,b=dz/length
    const gap=Math.min(1.18,.36*length)
    for(let i=0;i<5;i++){
      const d=.38+gap*i
      if(d>length-.88)break
      const cx=x+d*a,cz=z+d*b
      if(Math.hypot(cx-player.x,cz-player.z)<.56)continue
      const alpha=.56+.34*Math.cos(time*5.1-i*1.36)
      for(const side of [-1,1]){
        const ux=cx-side*b*.22,uz=cz+side*a*.22
        surface(cx+a*.14,cz+b*.14,gold,alpha)
        surface(ux-a*.06,uz-b*.06,gold,alpha)
        surface(ux-a*.18,uz-b*.18,gold,alpha*.38)
        surface(cx+a*.02,cz+b*.02,gold,alpha)
      }
    }
  }
  function tile(x,z,w,d,col,alpha){
    surface(x,z,col,alpha)
    surface(x+w,z,col,alpha)
    surface(x+w,z+d,col,alpha)
    surface(x,z+d,col,alpha)
  }
  function halo(x,z,time){
    const a=.83+.14*Math.cos(time*5)
    const r=.71+.034*Math.sin(time*4)
    for(let i=0;i<haloSegments;i++){
      const start=i*Math.PI*2/haloSegments, end=(i+1)*Math.PI*2/haloSegments
      const c=Math.cos(start),s=Math.sin(start),u=Math.cos(end),v=Math.sin(end)
      surface(x+r*c,z+r*s,mint,a)
      surface(x+r*u,z+r*v,mint,a)
      surface(x+(r+.085)*u,z+(r+.085)*v,mint,.25)
      surface(x+(r+.085)*c,z+(r+.085)*s,mint,.25)
    }
  }
  // Only a wide, unlocked drill supplies area. Empty cells show the footprint,
  // but it is the live harvest list, not proximity, that lights the other veins.
  function footprint(time,p,target,items){
    const ids=target?.area
    if(!ids?.length||ids[0]!==target.id||target.near===false||distance(p,target)>reach)return
    const x=p.x+delta(target.x-p.x),z=p.z+delta(target.z-p.z)
    const half=drillSpacing*1.5, segment=2*half/gridSegments
    for(let i=0;i<=3;i++){
      const edge=i===0||i===3
      const width=edge ? .037 : .024, alpha=edge ? .52 : .3
      const line=i*drillSpacing-half-width/2
      for(let s=0;s<gridSegments;s++){
        const start=s*segment-half
        tile(x+line,z+start,width,segment,gridColour,alpha)
        tile(x+start,z+line,segment,width,gridColour,alpha)
      }
    }
    for(let i=0;i<Math.min(9,ids.length);i++){
      const vein=items.find(item=>item.id===ids[i])
      if(!vein)continue
      const dx=delta(vein.x-x),dz=delta(vein.z-z)
      const cx=x+Math.round(dx/drillSpacing)*drillSpacing
      const cz=z+Math.round(dz/drillSpacing)*drillSpacing
      const size=drillSpacing*.47
      for(let q=0;q<4;q++){
        tile(cx-(q&1)*size,cz-(q>>1)*size,size,size,i===0?gold:mint,.14)
      }
      if(i!==0)halo(x+dx,z+dz,time)
    }
  }
  function update({time,player,lumi,target,items=[],visible}){
    if(!visible||time<start)reset()
    if(!visible)return
    count=0
    if(pending){
      pending=false
      start=time
      ox=player.x
      oz=player.z
    }
    const age=time-start
    if(age<radius/rate+.68){
      // Stay at the launch point even as the player runs into a new map tile.
      const x=player.x+delta(ox-player.x),z=player.z+delta(oz-player.z)
      ring(x,z,age*rate,.91)
      ring(x,z,(age-echo)*rate,.42)
      for(let i=0;i<Math.min(items.length,deposits.length);i++){
        const item=items[i]
        // The selected node already has a mint halo and the HUD label.
        if(target?.id===item.id||target?.area?.includes(item.id))continue
        const dx=delta(item.x-x),dz=delta(item.z-z),d=Math.hypot(dx,dz)
        if(d<=radius)glint(x+dx,z+dz,age-d/rate,item.kind==='quartz'||item.kind==='ice')
      }
    }
    footprint(time,player,target,items)
    if(target&&lumi)guide(time,player,lumi,target)
    batch.visible=count>0
    geo.setDrawRange(0,count/4*6)
    if(!count)return
    for(const attr of [positions,colours]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,count*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  reset()
  return {update,reset,pulse(){pending=true}}
}
