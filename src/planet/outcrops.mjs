import * as T from 'three'
import {crystalMaterial} from './minerals.mjs'

// Build each crown around the edge of its existing ore model. The centre
// stays open for the extractor beam and the targeting ring at radius .765.
function grow(ground,vein,neighbours,delta){
  const {x,z}=vein
  const floor=ground.height(x,z)
  const up=new T.Vector3(0,1,0)
  const normal=new T.Vector3(ground.height(x-.5,z)-ground.height(x+.5,z),1,
    ground.height(x,z-.5)-ground.height(x,z+.5)).normalize()
  const phase=x*2.73+z*1.41
  // Adjacent deposits share a growth direction along their seam, while
  // the branches fan out to different sides on the local slope.
  let angle=phase,nearest=Infinity
  for(const other of neighbours){
    const dx=delta(other.x-x),dz=delta(other.z-z),d=dx*dx+dz*dz
    if(d>0&&d<nearest){
      angle=Math.atan2(dz,dx)
      nearest=d
    }
  }
  angle+=.24*Math.sin(phase)
  const pieces=[]
  function foot(a,r){
    const u=x+r*Math.cos(a),v=z+r*Math.sin(a)
    return new T.Vector3(u,ground.height(u,v)-.07,v)
  }
  function spire(base,tip,radius,tint){
    const axis=tip.clone().sub(base)
    const size=new T.Vector3(radius,axis.length(),radius)
    const rotation=new T.Quaternion().setFromUnitVectors(up,axis.normalize())
    rotation.multiply(new T.Quaternion().setFromAxisAngle(up,phase+pieces.length*1.7))
    const mid=base.clone().lerp(tip,.5)
    const matrix=new T.Matrix4().compose(mid,rotation,size)
    pieces.push({matrix,color:new T.Color(tint)})
  }
  function shoot(a,h,reach,width,tint){
    const base=foot(a,.34)
    const tip=base.clone().addScaledVector(normal,.32*h)
    tip.y+=.68*h
    tip.x+=reach*Math.cos(a)
    tip.z+=reach*Math.sin(a)
    spire(base,tip,width,tint)
    return base.lerp(tip,.42)
  }
  function root(a){
    // Each exposed root climbs from the local ground into the same ore.
    spire(foot(a,.56),new T.Vector3(x+.22*Math.cos(a),floor+.29,z+.22*Math.sin(a)),.12,0x7055c9)
  }
  const height=1.21+.12*Math.cos(phase)+.07*(vein.depth??0)
  const fork=shoot(angle,height,.09,.19,0xb599ff)
  shoot(angle+2.55,height*.71,.19,.164,0x7cdadf)
  root(angle-.3)
  root(angle+2.9)
  const coarse=pieces.length
  shoot(angle-1.54,height*.53,.23,.118,0x9977eb)
  shoot(angle+.86,height*.43,.21,.106,0x89f3e5)
  const bud=fork.clone()
  bud.x-=.23*Math.sin(angle)
  bud.z+=.23*Math.cos(angle)
  bud.y+=height*.33
  spire(fork,bud,.089,0xe4bfff)
  root(angle+1.22)
  root(angle-1.82)
  return {vein,pieces,coarse,count:0,ox:0,oz:0}
}

// Only the supplied deposit IDs can produce a crown. Extraction, proximity
// and the Mk.III unlock remain owned by the surface economy.
export function createOutcrops(scene,ground,deposits,drillReady){
  const span=ground.size
  const delta=v=>v-span*Math.round(v/span)
  const veins=deposits.filter(d=>d.kind==='aurorite')
  const crowns=veins.map(v=>grow(ground,v,veins,delta))
  const capacity=crowns.reduce((n,c)=>n+c.pieces.length,0)
  if(!capacity)return {update(){},dispose(){}}
  const material=crystalMaterial()
  // Scenery's distant shards also inject an aerial-fog shader.
  material.customProgramCacheKey=()=>'aurorite-outcrops'
  const mesh=new T.InstancedMesh(new T.ConeGeometry(1,1,6),material,capacity)
  mesh.name='aurorite-outcrops'
  mesh.raycast=()=>{}
  mesh.count=0
  mesh.visible=false
  scene.add(mesh)
  const matrix=new T.Matrix4()
  function update(economy,player,time=0,hour=12,low=false){
    const unlocked=player&&economy&&drillReady(economy)
    let changed=false
    for(const c of crowns){
      const {id,x,z,depth}=c.vein
      let count=0,ox=0,oz=0
      if(player&&economy&&(!depth||unlocked)&&!economy.depleted.includes(id)){
        ox=span*Math.round((player.x-x)/span)
        oz=span*Math.round((player.z-z)/span)
        const d=(x+ox-player.x)**2+(z+oz-player.z)**2
        if(d<(low?30:58)**2)count=low||d>22**2?c.coarse:c.pieces.length
      }
      if(count!==c.count||count&&(ox!==c.ox||oz!==c.oz)){
        c.count=count
        c.ox=ox
        c.oz=oz
        changed=true
      }
    }
    // Repack by ID when mining or restoring, including same-size substitutions.
    if(changed){
      mesh.count=0
      for(const c of crowns)for(let i=0;i<c.count;i++){
        const piece=c.pieces[i]
        matrix.copy(piece.matrix)
        matrix.elements[12]+=c.ox
        matrix.elements[14]+=c.oz
        mesh.setMatrixAt(mesh.count,matrix)
        mesh.setColorAt(mesh.count++,piece.color)
      }
      mesh.visible=mesh.count>0
      if(mesh.visible){
        mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
        mesh.computeBoundingSphere()
      }
    }
    if(!mesh.visible)return
    const night=1-T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.22,.24)
    material.emissiveIntensity=.56+night*(1.1+.12*Math.sin(time*1.35))
    mesh.receiveShadow=!low
  }
  function dispose(){
    mesh.removeFromParent()
    mesh.dispose()
    mesh.geometry.dispose()
    material.dispose()
  }
  return {update,dispose}
}
