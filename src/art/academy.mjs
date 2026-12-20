import * as T from 'three'
import {hoop,hoopRadius} from '../race/academy.mjs'

// Fixed mesh budget, independent of the number of hoops already travelled.
export function academyHoops(scene){
  const root=new T.Group(),pose=new T.Object3D()
  const mesh=(geometry,color,count,opacity=1)=>{
    const material=new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:opacity<1,opacity,depthWrite:opacity===1})
    const object=new T.InstancedMesh(geometry,material,count)
    object.frustumCulled=false
    root.add(object)
    return object
  }
  const ring=mesh(new T.TorusGeometry(hoopRadius+.6,.55,5,72),0xffffff,6)
  const halo=mesh(new T.RingGeometry(hoopRadius+1,hoopRadius+3.5,72),0x45e8ff,1,.18)
  const ticks=mesh(new T.BoxGeometry(),0xffb16a,72)
  const rails=mesh(new T.BoxGeometry(),0x52baef,120,.6)
  const active=new T.Color(0x95fff3),far=new T.Color(0x34779a)
  let shown=-1
  scene.add(root)
  function paint(next){
    for(let i=0;i<6;i++){
      const a=hoop(next+i-1),b=hoop(next+i)
      pose.position.copy(b)
      pose.rotation.set(0,0,0)
      pose.scale.setScalar(1)
      pose.updateMatrix()
      ring.setMatrixAt(i,pose.matrix)
      ring.setColorAt(i,i?far:active)
      if(!i)halo.setMatrixAt(0,pose.matrix)
      for(let j=0;j<12;j++){
        const angle=j*Math.PI/6
        pose.position.set(b.x+Math.cos(angle)*(hoopRadius+.8),b.y+Math.sin(angle)*(hoopRadius+.8),b.z)
        pose.rotation.z=angle
        pose.scale.set(j%3?1.6:5.2,j%3?.6:1.1,1)
        pose.updateMatrix()
        ticks.setMatrixAt(i*12+j,pose.matrix)
      }
      pose.rotation.z=0
      pose.scale.set(.38,.3,4)
      for(let j=0;j<20;j++){
        const f=(j>>1)/10
        pose.position.set(a.x+(b.x-a.x)*f+(j%2?13:-13),a.y+(b.y-a.y)*f-10,a.z+(b.z-a.z)*f)
        pose.updateMatrix()
        rails.setMatrixAt(20*i+j,pose.matrix)
      }
    }
    for(const part of root.children)part.instanceMatrix.needsUpdate=true
    ring.instanceColor.needsUpdate=true
    shown=next
  }
  return (lesson,origin)=>{
    root.visible=!!lesson
    if(!lesson)return
    root.position.copy(origin).negate()
    if(shown!==lesson.next)paint(lesson.next)
  }
}
