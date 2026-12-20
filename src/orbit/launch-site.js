import * as T from 'three'
import {wdelta} from '../core/constants.js'
import {hash2} from '../core/noise.js'
import {B} from '../data/blocks.js'
import {line} from './circuits.mjs'

const {max,min,abs,round,hypot,sin,cos,PI}=Math
const {lerp,smoothstep}=T.MathUtils
const elevation=-77, radius=64, width=radius*2+1
const index=(x,z)=>(round(z)+radius)*width+round(x)+radius

// Rasterise the actual indexed wash at one-metre intervals. This preserves
// both channels and the cross slope at each bend, without touching the
// survey or the triangles used for canyon contact.
function washHeights(terrain){
 const floor=new Float32Array(width*width)
 for(let z=-radius;z<=radius;z++){
  const bed=line(1,-z).y-82-6*sin(z*.014)-elevation
  floor.fill(bed-5,index(-radius,z),index(radius,z)+1)
 }
 if(!terrain?.geometry.index)return floor
 const p=terrain.geometry.attributes.position,ix=terrain.geometry.index.array
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 for(let i=0;i<ix.length;i+=3){
  a.fromBufferAttribute(p,ix[i])
  if(abs(a.z)>radius+8)continue
  b.fromBufferAttribute(p,ix[i+1])
  c.fromBufferAttribute(p,ix[i+2])
  const x0=max(-radius,Math.ceil(min(a.x,b.x,c.x))),x1=min(radius,Math.floor(max(a.x,b.x,c.x)))
  if(x0>x1)continue
  const z0=max(-radius,Math.ceil(min(a.z,b.z,c.z))),z1=min(radius,Math.floor(max(a.z,b.z,c.z)))
  b.sub(a);c.sub(a)
  const area=b.x*c.z-b.z*c.x
  if(abs(area)<1e-6)continue
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
   const u=((x-a.x)*c.z-(z-a.z)*c.x)/area
   const v=((z-a.z)*b.x-(x-a.x)*b.z)/area
   if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)floor[index(x,z)]=a.y+b.y*u+c.y*v-elevation
  }
 }
 return floor
}

const masonry={
 [B.BRICK]:0xaf5d3f,[B.GLASS]:0x7cbed2,[B.PANEL]:0xc5c6be,[B.LAMP]:0xffd489,
 [B.CRYSTAL_LAMP]:0x83fffa,[B.LOG]:0x684838,[B.LEAVES]:0xd990aa,[B.LEAVES2]:0x57afa2
}
const soils={
 [B.GRASS]:0x6e9f57,[B.SAND]:0xe6a673,[B.BASALT]:0x56494b,[B.DARKSAND]:0x493934,
 [B.ICE]:0xaccfdc,[B.FOUNDATION]:0x8d7970,[B.HIVE]:0x995572
}

// Surface -X points down the canyon. The inverse transform below samples
// actual columns, including the workshop and the player's own paved paths.
function ground(G,wreck,terrain,site,own,solid,lights){
 const {world}=G,bed=washHeights(terrain)
 const stride=G.renderTier==='low'?2:1,n=2*radius/stride+1
 const points=[],colors=[],uv=[],indices=[],height=new Float32Array(bed.length)
 const tint=new T.Color(),sand=new T.Color(0xe6a06e)
 const tex=terrain?.material?.map
 for(let z=-radius;z<=radius;z++){
  const track=line(1,-z)
  for(let x=-radius;x<=radius;x++){
   const i=index(x,z),r=hypot(x,z)
   const gx=Math.floor(wreck.cx+z),gz=Math.floor(wreck.cz-x)
   let y=world.surface?.(gx,gz)??world.groundY(gx,gz)
   let block=world.get(gx,y,gz)
   const rise=max(0,bed[i]+.38)
   while(y>0){
    // Grass on a glasshouse roof is a garden tile, not a soil column.
    const rooftop=block===B.GRASS&&masonry[world.get(gx,y-1,gz)]
    const paint=rooftop?soils[B.GRASS]:masonry[block]
    if(!paint&&block!==B.BARRIER&&block!==B.SCRAP&&world.isSolidId(block))break
    if(r<51&&paint&&r>4.6){
     const leaf=block===B.LEAVES||block===B.LEAVES2
     const lit=block===B.LAMP||block===B.CRYSTAL_LAMP
     const box=lit?lights:solid
     box.push([wreck.cz-gz-.5,y+.5-wreck.y+rise,gx+.5-wreck.cx,
       .99,leaf?.91:.998,.99,paint,0,lit?2.8:1])
    }
    block=world.get(gx,--y,gz)
   }
   const edge=smoothstep(r,49,63)
   const delta=y+1-wreck.y
   const relief=max(bed[i]+.38,rise+delta*smoothstep(r,5,8))
   const h=height[i]=lerp(relief,bed[i]-.36,edge)
   if((z+radius)%stride||(x+radius)%stride)continue
   const j=points.length/3
   points.push(x,h,z)
   uv.push((x-track.x)/62,-z/62)
   tint.setHex(soils[block]??0xc66c45)
   // The surface rover's southbound access lane and its paired tyre ruts.
   if(x<-6&&abs(z)<3.4&&abs(delta)<1.5){
    tint.lerp(sand,.55)
    if(abs(abs(z)-1)<.45)tint.multiplyScalar(.63)
   }
   tint.lerp(sand,edge).multiplyScalar((tex?1.77:1)*(.86+.21*hash2(gx,gz,387)))
   colors.push(tint.r,tint.g,tint.b)
   if(x>-radius&&z>-radius)indices.push(j-n-1,j-1,j-n,j-n,j-1,j)
  }
 }
 const geo=own(new T.BufferGeometry())
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(indices)
 geo.computeVertexNormals()
 const mat=own(new T.MeshStandardMaterial({map:tex??null,vertexColors:true,roughness:.96,
   emissive:0x210c07,normalMap:terrain?.material?.normalMap??null}))
 const regolith=new T.Mesh(geo,mat)
 regolith.name='Launch terrace'
 site.add(regolith)
 return (x,z,y)=>{
  if(y!=null)return y-wreck.y+max(0,bed[index(x,z)]+.38)
  const a=Math.floor(x/stride)*stride,b=Math.floor(z/stride)*stride
  const u=(x-a)/stride,v=(z-b)/stride
  return lerp(lerp(height[index(a,b)],height[index(a+stride,b)],u),
    lerp(height[index(a,b+stride)],height[index(a+stride,b+stride)],u),v)
 }
}

// Snapshot the authored hierarchy, not the transient colour-pass batches.
// Read transforms directly so even the source's cached matrices are untouched.
function facilities(G,wreck,site,at,own){
 const copies=new Map(),bins=new Map(),zero=new T.Vector3()
 const turn=new T.Matrix4().makeRotationY(-PI/2)
 const local=new T.Matrix4()
 function collect(o,parent,root=false){
  if(!root&&!o.visible)return
  const pose=root||o.matrixAutoUpdate?local.compose(root?zero:o.position,o.quaternion,o.scale):o.matrix
  const matrix=new T.Matrix4().multiplyMatrices(parent,pose)
  const m=o.material,g=o.geometry
  if(o.isMesh&&!o.isBatchedMesh&&!o.isSkinnedMesh&&!g.isInstancedBufferGeometry&&
    (m?.isMeshBasicMaterial||m?.isMeshStandardMaterial)&&m.visible&&m.opacity>.05){
   const key=g.id+':'+m.id
   if(!bins.has(key))bins.set(key,{g,m,parts:[],name:o.name})
   const parts=bins.get(key).parts
   if(o.isInstancedMesh){
    for(let i=0;i<o.count;i++){
     const instance=new T.Matrix4()
     o.getMatrixAt(i,instance)
     const tint=o.instanceColor?new T.Color():null
     if(tint)o.getColorAt(i,tint)
     parts.push({matrix:instance.premultiply(matrix),tint})
    }
   }else parts.push({matrix})
  }
  for(const child of o.children)collect(child,matrix)
 }
 for(const b of G.buildings.list){
  if(b===wreck||b.hidden||!b.model?.group)continue
  const x=-wdelta(b.cz,wreck.cz),z=wdelta(b.cx,wreck.cx)
  if(hypot(x,z)>50||hypot(x,z)<4.8)continue
  const base=turn.clone().setPosition(x,at(x,z,b.y),z)
  collect(b.model.group,base,true)
 }
 for(const {g,m,parts,name} of bins.values()){
  if(!parts.length)continue
  if(!copies.has(m)){
   // Three clones properties and texture handles but leaves the ground
   // onBeforeCompile overrides (curvature, dust and wind) on the source.
   const copy=own(m.clone())
   copy.userData={}
   copies.set(m,copy)
  }
  const mat=copies.get(m)
  let mesh
  if(parts.length===1&&!parts[0].tint){
   mesh=new T.Mesh(g,mat)
   mesh.matrix.copy(parts[0].matrix)
   mesh.matrixAutoUpdate=false
   mesh.matrixWorldNeedsUpdate=true
  }else{
   mesh=own(new T.InstancedMesh(g,mat,parts.length))
   for(let i=0;i<parts.length;i++){
    const {matrix,tint}=parts[i]
    mesh.setMatrixAt(i,matrix)
    if(tint)mesh.setColorAt(i,tint)
   }
  }
  mesh.name=name
  site.add(mesh)
 }
}

function guidance(at,solid,lights){
 // Flush perimeter lights and inset plates follow the actual slope. Keep
 // the centre clear, including the small, off-axis cockpit of OFFSET.
 for(let j=0;j<40;j++){
  const a=j*PI/20,x=5.3*sin(a),z=5.3*cos(a),h=at(x,z)
  solid.push([x,h-.24,z,.8,.6,.54,j%5===0?0xea923a:0x434958,a])
  lights.push([x,h+.09,z,.51,.068,.135,j%5===0?0xffbe54:0x8af8ff,a,3.3])
 }
 for(const side of [-1,1])for(let i=0;i<9;i++){
  const x=side*4,z=-8-i*4,y=at(x,z)
  solid.push([x,y-.06,z,.49,.46,.61,0x34383c])
  lights.push([x,y+.2,z,.33,.11,.38,i===8?0xffb751:0x7af6ff,0,3.9])
 }
}

export function createLaunchSite(scene,G){
 const wreck=G?.buildings?.get('wreck')
 if(!wreck||!G.world)return {dispose(){}}
 const owned=new Set()
 const own=o=>{owned.add(o);return o}
 const terrain=scene.getObjectByName('Valles · ironstone')
 const lod=new T.LOD(),site=new T.Group()
 lod.name='Launch site'
 lod.position.y=elevation
 lod.addLevel(site,0)
 lod.addLevel(new T.Group(),485)
 const solid=[],lights=[]
 const at=ground(G,wreck,terrain,site,own,solid,lights)
 facilities(G,wreck,site,at,own)
 guidance(at,solid,lights)
 const cube=own(new T.BoxGeometry()),pose=new T.Object3D(),color=new T.Color()
 for(const blocks of [solid,lights]){
  const mat=own(blocks===solid?new T.MeshStandardMaterial({roughness:.69}):new T.MeshBasicMaterial())
  const batch=own(new T.InstancedMesh(cube,mat,blocks.length))
  blocks.forEach(([x,y,z,w,h,d,tint,a=0,power=1],i)=>{
   pose.position.set(x,y,z)
   pose.rotation.y=a
   pose.scale.set(w,h,d)
   pose.updateMatrix()
   batch.setMatrixAt(i,pose.matrix)
   batch.setColorAt(i,color.setHex(tint).multiplyScalar(power))
  })
  site.add(batch)
 }
 const parent=terrain?.parent??scene
 parent.add(lod)
 return {dispose(){
  lod.removeFromParent()
  site.clear()
  for(const resource of owned)resource.dispose()
  owned.clear()
 }}
}
