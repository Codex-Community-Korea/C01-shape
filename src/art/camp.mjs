import * as T from 'three'
import {facility,conduit,technician} from './camp-parts.mjs'

// The outpost owns the existing array, habitat and greenhouse. Additional
// facilities sit east of the ramp, clear of the northbound survey track.
const lots=[
  ['shelter',158.5,138.3,1.55],
  ['battery',159,146,1.35],
  ['lamp',149.5,148.5,.32],
  ['refinery',161,142,1.85],
  ['works',161,151,2.06],
  ['reservoir',158.9,134.5,1.31],
  ['wind',158.8,155.25,.85],
  ['house',153.15,127.2,2.52],
  ['pad',160.5,128.2,3.8],
  ['dish',141.7,126,1.28],
  ['science',154.8,154.5,1.58],
  ['water',149.7,157.35,1.15],
  ['relay',155.75,131.81,.6],
  ['storage',157.15,150.25,1]
].map(([kind,x,z,radius])=>Object.freeze({kind,x,z,radius}))
const empty=Object.freeze([])
const stages={repair:3,upgrade:7,escape:14}
const layouts=new Map(Object.entries(stages).map(([id,n])=>[id,Object.freeze(lots.slice(0,n))]))
export const campSites=id=>layouts.get(id)??empty

// Cut only the foreground, in view space. A dithered edge keeps these opaque
// batches depth-correct and avoids changing their sort order or shadow pass.
function sightline(material,subject){
  material.onBeforeCompile=shader=>{
    shader.uniforms.campFocus=subject
    const names='varying vec3 campPos; varying vec4 campRay;\n'
    shader.vertexShader=names+'uniform vec4 campFocus;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      campPos = mvPosition.xyz;
      campRay = vec4((viewMatrix * vec4(campFocus.xyz, 1.0)).xyz, campFocus.w);`)
    shader.fragmentShader=names+shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
      if(campRay.w > 0.0){
        vec3 axis = campRay.xyz;
        float t = dot(campPos,axis) / max(0.001,dot(axis,axis));
        if(t > 0.0 && t < 1.065){
          float width = mix(2.60, 1.08, smoothstep(0.22, 0.57, t));
          float radius = length(campPos - axis*t);
          float screen = fract(dot(mod(gl_FragCoord.xy,4.0),vec2(0.25,0.5625)));
          if(radius < width * (0.91 + 0.35 * screen)) discard;
        }
      }`)
  }
}

// Camera draws a prefix of each batch. Shadows still see the entire settlement,
// including structures just beyond the edge of the player's view.
function pack(mesh,fixed,moving){
  const total=fixed.length+moving.length
  // Store immutable fixtures by lot. Repacking after a turn can bulk-copy a
  // whole facade instead of reformatting every window and sill separately.
  const blocks=[]
  for(let i=0;i<fixed.length;){
    const start=i,{cell}=fixed[i]
    while(i<fixed.length&&fixed[i].cell===cell)i++
    const n=i-start,matrices=new Float32Array(n*16),colors=new Float32Array(n*3)
    for(let j=0;j<n;j++){
      const p=fixed[start+j]
      p.local.toArray(matrices,j*16)
      p.tint.toArray(colors,j*3)
    }
    blocks.push({cell,n,matrices,colors})
  }
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(total*3),3)
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  let shown=total,front=0,back=total
  mesh.onBeforeShadow=()=>{mesh.count=total}
  mesh.onAfterShadow=()=>{mesh.count=shown}
  const attr=mesh.instanceMatrix
  let index=0
  function place(mask){
    for(const b of blocks)if(b.cell.bit&mask){
      attr.array.set(b.matrices,index*16)
      mesh.instanceColor.array.set(b.colors,index*3)
      index+=b.n
    }
    const first=index
    for(const p of moving)if(p.cell.bit&mask){
      mesh.setColorAt(index,p.tint)
      p.mesh=mesh
      p.index=index
      index++
    }
    return first
  }
  function arrange(mask){
    index=0
    front=place(mask)
    mesh.count=shown=index
    back=place(~mask)
    mesh.instanceColor.needsUpdate=true
    attr.clearUpdateRanges()
    attr.addUpdateRange(0,total*16)
    attr.needsUpdate=true
  }
  // Keep a pending full upload intact if a batch was culled last frame.
  function refresh(){
    if(!moving.length||attr.updateRanges.length)return
    if(front<shown)attr.addUpdateRange(front*16,(shown-front)*16)
    if(back<total)attr.addUpdateRange(back*16,(total-back)*16)
    attr.needsUpdate=true
  }
  // A freshly created GL buffer already contains all instance attributes.
  attr.onUpload(()=>attr.clearUpdateRanges())
  return {mesh,arrange,refresh}
}

// One conservative world box per building and per ground cable. Animated
// equipment needs headroom for the full sweep of the turbine and dish.
function assemble(root,ground,sites){
  const frames=[],meshList=[],batches=new Map()
  const dummy=new T.Object3D(),base=new T.Vector3(),paints=new Map()
  const cells=[],frustum=new T.Frustum(),clip=new T.Matrix4()
  const cube=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5))
  const unit=new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1))
  const bounds=new T.Box3()
  let pivot=null,cell
  function beginCell(){
    cell={bit:1<<cells.length,box:new T.Box3()}
    cells.push(cell)
  }
  function origin(x,y,z){base.set(x,y,z)}
  function part(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    dummy.position.set(x,y,z)
    if(!pivot)dummy.position.add(base)
    dummy.rotation.set(rx,ry,rz,'YXZ')
    dummy.scale.set(w,h,d)
    dummy.updateMatrix()
    if(!paints.has(color))paints.set(color,new T.Color(color))
    const piece={cell,tint:paints.get(color),local:dummy.matrix.clone()}
    if(!batches.has(shape))batches.set(shape,{fixed:[],moving:[]})
    const group=batches.get(shape)
    if(pivot){
      pivot.parts.push(piece)
      group.moving.push(piece)
    }else{
      bounds.copy(shape==='box'||shape==='lamp'?cube:unit)
      cell.box.union(bounds.applyMatrix4(piece.local))
      group.fixed.push(piece)
    }
  }
  function motor(x,y,z,animate,build){
    const parent=pivot
    const node=new T.Object3D()
    node.position.set(x,y,z)
    if(!parent)node.position.add(base)
    node.userData.restY=node.position.y
    node.rotation.order='YXZ'
    pivot={parts:[],node,animate,parent,cell}
    frames.push(pivot)
    build()
    pivot=parent
  }
  const kit={
    box:(...p)=>part('box',...p),
    bulb:(...p)=>part('lamp',...p),
    oval:(...p)=>part('oval',...p),
    drum:(color,x,y,z,r,h,rx,ry,rz)=>part('drum',color,x,y,z,r,h,r,rx,ry,rz),
    motor,beginCell
  }
  for(const site of sites){
    const {x,z}=site
    origin(x,ground.height(x,z),z)
    beginCell()
    facility(kit,site)
    // The two rotating fans sit above the plant's fixed roof.
    if(site.kind==='works')cell.box.max.y=base.y+3.15
    const reach={wind:2.6,dish:1.75,relay:1.98}[site.kind]
    if(reach){
      const h=site.kind==='wind'?9:5.5
      cell.box.expandByPoint(new T.Vector3(x-reach,base.y-1,z-reach))
      cell.box.expandByPoint(new T.Vector3(x+reach,base.y+h,z+reach))
    }
  }
  origin(0,0,0)
  conduit(kit,sites,ground)
  if(sites===layouts.get('escape')){
    const index=sites.findIndex(s=>s.kind==='relay')
    cell=cells[index]
    technician(kit,ground,sites[index])
  }
  const paintwork=new T.MeshStandardMaterial({metalness:.17,roughness:.64})
  const lit=new T.MeshBasicMaterial({toneMapped:false})
  const subject={value:new T.Vector4(0,0,0,0)}
  sightline(paintwork,subject)
  sightline(lit,subject)
  const geometry={
    box:()=>new T.BoxGeometry(),
    lamp:()=>new T.BoxGeometry(),
    drum:()=>new T.CylinderGeometry(1,1,1,12),
    oval:()=>new T.SphereGeometry(1,14,9)
  }
  for(const [shape,{fixed,moving}] of batches){
    const n=fixed.length+moving.length
    const mesh=new T.InstancedMesh(geometry[shape](),shape==='lamp'?lit:paintwork,n)
    mesh.name='Launch settlement · '+shape
    mesh.castShadow=mesh.receiveShadow=shape!=='lamp'
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    meshList.push(pack(mesh,fixed,moving))
    root.add(mesh)
  }
  const combined=new T.Matrix4()
  // The largest checkpoint has 14 facilities and 14 cable runs.
  const all=(1<<cells.length)-1
  const previousClip=new T.Matrix4()
  let viewMask=all,viewReady=false
  function coverage(camera){
    if(!camera)return all
    camera.updateMatrixWorld()
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(viewReady&&previousClip.equals(clip))return viewMask
    viewReady=true
    previousClip.copy(clip)
    frustum.setFromProjectionMatrix(clip)
    viewMask=0
    for(const slot of cells)if(frustum.intersectsBox(slot.box))viewMask|=slot.bit
    return viewMask
  }
  let last=-Infinity,lastHour=-Infinity,mask=-1
  function update(time,hour,low,player,camera){
    if(player)subject.value.set(player.x,player.y+1,player.z,1)
    else subject.value.w=0
    const visible=coverage(camera)
    root.visible=!low||visible!==0
    if(!root.visible)return
    const moved=visible!==mask
    if(moved){
      mask=visible
      for(const batch of meshList)batch.arrange(mask)
    }
    const advance=!low||time<last||time-last>=1/24||Math.abs(hour-lastHour)>=.01
    if(!advance&&!moved)return
    if(advance){
      last=time
      lastHour=hour
      const night=1-T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.12,.28)
      lit.color.setScalar(.34+.81*night)
    }
    for(const {node,animate,parts,parent,cell} of frames){
      if(low&&!(cell.bit&visible))continue
      animate(node,last)
      node.updateMatrix()
      if(parent)node.matrix.premultiply(parent.node.matrix)
      for(const piece of parts){
        piece.mesh.setMatrixAt(piece.index,combined.multiplyMatrices(node.matrix,piece.local))
      }
    }
    if(!moved)for(const batch of meshList)batch.refresh()
  }
  update(0,8,false)
  for(const {mesh} of meshList){
    mesh.computeBoundingSphere()
    mesh.boundingSphere.radius+=6
  }
  return {update,dispose(){
    for(const {mesh} of meshList){
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.dispose()
    }
    paintwork.dispose()
    lit.dispose()
  }}
}

export function createCamp(scene,ground){
  const root=new T.Group()
  root.name='Launch settlement'
  let sites=empty,model=null
  function reset(id){
    const next=campSites(id)
    if(next===sites)return
    model?.dispose()
    root.removeFromParent()
    sites=next
    model=sites.length?assemble(root,ground,sites):null
    if(model)scene.add(root)
  }
  return {reset,update(time,hour,low,player,camera){model?.update(time,hour,low,player,camera)},dispose(){reset(null)},
    get sites(){return sites},get extraResidents(){return sites===layouts.get('escape')?1:0}}
}
