import * as T from 'three'
import {makeHorn} from './horn.mjs'
import {makeWhisker} from './whisker.mjs'
import {makeWild} from './wild.mjs'
import {makeRed} from './red.mjs'
import {makeTide} from './tide.mjs'
import {makeSand} from './sand.mjs'

const builders={
  horn: makeHorn, frost: makeWild, coal: makeWild, whisker: makeWhisker,
  red: makeRed, tide: makeTide, sand: makeSand
}

// Keep the animated skeleton in local space and submit repeated parts in batches.
// Reflections need a winding change, so mirrored parts stay ordinary meshes.
export function makeAnimal(id){
  if(!Object.hasOwn(builders,id))throw new RangeError('Unknown species '+id)
  const rig=builders[id](id)
  const root=new T.Group(), parts=new Map(), singles=[], batches=[]
  root.name=id
  rig.root.updateMatrixWorld(true)
  rig.root.traverse(node=>{
    if(!node.isMesh||node.isInstancedMesh)return
    const key=node.matrixWorld.determinant()<0?node.id:node.geometry.id+'/'+node.material.id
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
      mesh=new T.InstancedMesh(geometry,material,nodes.length)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batches.push({mesh,nodes})
    }
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
  }
  function animate(time=0,mode='idle',amount=0,reply=0){
    rig.animate(time,mode,amount,reply)
    rig.root.updateMatrixWorld(true)
    for(const mesh of singles)mesh.matrixWorldNeedsUpdate=true
    for(const {mesh,nodes} of batches){
      for(let i=0;i<nodes.length;i++)mesh.setMatrixAt(i,nodes[i].matrixWorld)
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.boundingSphere)mesh.computeBoundingSphere()
      if(mesh.boundingBox)mesh.computeBoundingBox()
    }
    root.matrixWorldNeedsUpdate=true
  }
  animate()
  return {root,animate}
}
