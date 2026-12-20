import * as T from 'three'
import {keplerHull} from '../race/kepler.mjs'

export function createKeplerView(scene){
  const {metal,lamps,origin}=keplerHull()
  const root=new T.Group()
  root.name='KEPLER 71'
  scene.add(root)
  const geo=new T.BoxGeometry()
  const mats=[new T.MeshStandardMaterial({metalness:.46,roughness:.58}),
    new T.MeshBasicMaterial({toneMapped:false})]
  for(const [n,list] of [metal,lamps].entries()) {
    const mesh=new T.InstancedMesh(geo,mats[n],list.length)
    const matrix=new T.Matrix4(), color=new T.Color()
    list.forEach(({x,y,d,w,h,l,color:tint},i)=>{
      mesh.setMatrixAt(i,matrix.makeScale(w,h,l).setPosition(x,y,-d))
      mesh.setColorAt(i,color.setHex(tint))
    })
    root.add(mesh)
  }

  return (active,offset)=>{
    root.visible=active
    if(active)root.position.copy(origin).sub(offset)
  }
}
