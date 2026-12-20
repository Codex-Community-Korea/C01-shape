import * as T from 'three'
import {makeHorn} from './horn.mjs'
import {makeWhisker} from './whisker.mjs'
import {makeWild} from './wild.mjs'
import {makeRed} from './red.mjs'
import {makeTide} from './tide.mjs'
import {makeSand} from './sand.mjs'
import {makeTitan} from './titan.mjs'

const builders={
  horn: makeHorn, frost: ()=>makeWild('frost'), coal: ()=>makeWild('coal'), whisker: makeWhisker,
  red: makeRed, tide: makeTide, sand: makeSand, titan: makeTitan
}

// Let Three flip the winding once for the whole reflected batch. The two
// reflections cancel, leaving each instance matrix with a positive determinant.
const reflection=new T.Matrix4().makeScale(-1,1,1)
const temp=new T.Matrix4()

export function makeAnimal(id,low=false,shapes){
  if(!Object.hasOwn(builders,id))throw new RangeError('Unknown species '+id)
  const rig=builders[id](low,shapes)
  const root=new T.Group(), parts=new Map(), singles=[], batches=[]
  root.name=id
  rig.root.updateMatrixWorld(true)
  rig.root.traverse(node=>{
    if(!node.isMesh||node.isInstancedMesh)return
    const m=node.material
    // Plain pigments can share a draw. Glowing parts retain their own animated materials.
    const surface=m.type==='MeshStandardMaterial'&&(!m.emissiveIntensity||m.emissive.getHex()===0)
      ?[m.roughness,m.metalness,m.flatShading,m.vertexColors,m.side].join(':'):m.id
    const key=[node.geometry.id,surface,node.matrixWorld.determinant()<0].join('/')
    if(!parts.has(key))parts.set(key,[])
    parts.get(key).push(node)
  })
  // Sand grains already have their own animated instance buffer.
  for(const child of [...rig.root.children])if(child.isInstancedMesh)root.add(child)
  for(const nodes of parts.values()){
    const {geometry,material}=nodes[0]
    let mesh
    if(nodes.length===1){
      mesh=new T.Mesh(geometry,material)
      mesh.matrixAutoUpdate=false
      mesh.matrix=nodes[0].matrixWorld
      singles.push(mesh)
    }else{
      const colored=nodes.some(o=>o.material!==material)
      const mirrored=nodes[0].matrixWorld.determinant()<0
      mesh=new T.InstancedMesh(geometry,colored?material.clone():material,nodes.length)
      if(colored){
        mesh.material.color.set(0xffffff)
        nodes.forEach((o,i)=>mesh.setColorAt(i,o.material.color))
      }
      if(mirrored)mesh.scale.x=-1
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batches.push({mesh,nodes,mirrored})
    }
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
  }
  function animate(time=0,mode='idle',amount=0,reply=0){
    rig.animate(time,mode,amount,reply)
    rig.root.updateMatrixWorld(true)
    for(const mesh of singles)mesh.matrixWorldNeedsUpdate=true
    for(const {mesh,nodes,mirrored} of batches){
      for(let i=0;i<nodes.length;i++){
        const m=nodes[i].matrixWorld
        mesh.setMatrixAt(i,mirrored?temp.multiplyMatrices(reflection,m):m)
      }
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.boundingSphere)mesh.computeBoundingSphere()
      if(mesh.boundingBox)mesh.computeBoundingBox()
    }
    root.matrixWorldNeedsUpdate=true
  }
  animate()
  function distant(){
    rig.animate(0)
    rig.root.updateMatrixWorld(true)
    return silhouette(rig.root)
  }
  return {root,animate,distant}
}

// Collapse sub-pixel detail within each part, preserving the authored pose and
// palette. No animation matrices or draw lists are rebuilt for distant animals.
function silhouette(rig){
  const p=[],rgb=[],indices=[]
  const v=new T.Vector3(),tint=new T.Color(),cells=new Map()
  let flatShading=true
  rig.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh)return
    const {geometry:g,material:m,matrixWorld:matrix}=o
    if(!m.flatShading)flatShading=false
    const {position,color}=g.attributes
    const reverse=matrix.determinant()<0, remap=new Uint32Array(position.count)
    // Finer cells keep small eyes and glowing markings intact. Each of the
    // three local axes fits within 10 bits even at the finest 120 cells/m.
    const density=Math.max(11,2.4/Math.max(.02,matrix.getMaxScaleOnAxis()))
    cells.clear()
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(matrix)
      const key=Math.round(v.x*density)+1024*Math.round(v.y*density)+1048576*Math.round(v.z*density)
      let id=cells.get(key)
      if(id===undefined){
        id=p.length/3
        cells.set(key,id)
        p.push(v.x,v.y,v.z)
        if(m.vertexColors&&color)tint.fromBufferAttribute(color,i).multiply(m.color)
        else tint.copy(m.color)
        tint.r+=m.emissive.r*m.emissiveIntensity*1.5
        tint.g+=m.emissive.g*m.emissiveIntensity*1.5
        tint.b+=m.emissive.b*m.emissiveIntensity*1.5
        rgb.push(tint.r,tint.g,tint.b)
      }
      remap[i]=id
    }
    const index=g.index?.array
    for(let i=0;i<(index?.length??position.count);i+=3){
      const a=remap[index?index[i]:i],b=remap[index?index[i+1]:i+1],c=remap[index?index[i+2]:i+2]
      if(a!==b&&b!==c&&c!==a)indices.push(a,reverse?c:b,reverse?b:c)
    }
  })
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.56,flatShading}))
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}
