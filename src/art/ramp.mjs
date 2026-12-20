import {Group,InstancedMesh,BoxGeometry,MeshStandardMaterial,Matrix4,Color} from 'three'

// A folding walkway follows the same support plane as the pilot, on either side.
export function createRamp({start,end,side,width}){
  const group=new Group()
  const steel=[],paint=[],light=[],orange=0xff6928
  const cube=new BoxGeometry(),tint=new Color()
  // Bake the slope into the step transforms, leaving the landing level.
  function block(frame,parts,x,y,z,w,h,d,color){
    const matrix=new Matrix4().makeScale(w,h,d).setPosition(x,y,z)
    if(frame)matrix.premultiply(frame)
    parts.push({matrix,color})
  }
  function batch(parts,options){
    const mesh=new InstancedMesh(cube,new MeshStandardMaterial(options),parts.length)
    parts.forEach(({matrix,color},i)=>{
      mesh.setMatrixAt(i,matrix)
      if(color!==undefined)mesh.setColorAt(i,tint.setHex(color))
    })
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  group.position.set(start.x,start.y,start.z)
  group.rotation.y=side<0?Math.PI:0
  const len=Math.hypot(start.x-end.x,start.y-end.y)
  const deck=new Matrix4().makeRotationZ(Math.atan2(end.y-start.y,Math.abs(end.x-start.x)))
  block(deck,paint,len/2,-.09,0,len,.15,width,0x283441)
  for(let j=0;j<12;j++){
    block(deck,j===11?paint:steel,len*(j+.5)/12,-.025,0,len/12-.03,.05,width-.14,j===11?orange:undefined)
  }
  for(const s of [-1,1]){
    block(deck,paint,len/2,-.042,s*width*.47,len,.11,.075,orange)
    for(let i=0;i<3;i++)block(deck,light,.22+i*(len-.44)/2,.025,s*width*.47,.26,.025,.049)
  }
  block(null,steel,-1.04,-.084,0,2.12,.13,width)
  block(null,paint,0,-.05,0,.13,.1,width,orange)
  batch(steel,{color:0x526278,metalness:.26})
  batch(paint,{})
  batch(light,{color:0xc6ffff,emissive:0x52cdcc})
  return group
}
