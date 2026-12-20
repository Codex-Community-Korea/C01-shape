import * as T from 'three'
import {random} from './terrain.mjs'

// A metre of mesh always corresponds to a metre of collision terrain. Recycle
// only tiles outside the camera's fog so travelling never allocates a planet.
const width=48, reach=132
const align=n=>Math.floor(n/width)*width
const polar=new T.Color('#bbd8df'),sand=new T.Color('#ed9859'),cliff=new T.Color('#733838')
const sea=new T.Color('#ce9267'),basalt=new T.Color('#61404a'),ochre=new T.Color('#e6ad6c')
const pigments={polar,sea,basalt,volcano:basalt,lava:basalt,storm:ochre}
const shade=new T.Color(),bounds=new T.Box3()

// A sphere includes too much empty space above a flat 48 m tile. Test each
// shadow and camera pass against the same tight box as the landing bands.
class FieldTile extends T.Mesh {
  intersectsFrustum(frustum){
    return frustum.intersectsBox(bounds.copy(this.geometry.boundingBox).applyMatrix4(this.matrixWorld))
  }
}

export function createSurfaceTiles(root,ground,material,geology){
  const span=ground.size
  const coord=x=>x-span*Math.floor(x/span)
  const delta=x=>x-span*Math.round(x/span)
  const cap=ground.districts.find(d=>d.id==='polar')
  const home=(x,z)=>x>=0&&x<288&&z>=0&&z<288
  const active=new Map(),pool=[]
  const rubbleGeo=new T.DodecahedronGeometry(1)
  const rubbleMat=new T.MeshStandardMaterial({flatShading:true})
  const matrix=new T.Object3D()
  const normal=new T.Vector3(),up=new T.Vector3(0,1,0)
  let previousX,previousZ
  function allocate(){
    const plane=new T.PlaneGeometry(width,width,width,width)
    const count=plane.attributes.position.count
    plane.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3),3))
    const mesh=new FieldTile(plane,material)
    mesh.name='field-tile'
    mesh.receiveShadow=mesh.castShadow=true
    const rocks=new T.InstancedMesh(rubbleGeo,rubbleMat,384)
    rocks.receiveShadow=rocks.castShadow=true
    mesh.add(rocks)
    root.add(mesh)
    return mesh
  }
  function populate(mesh,left,top){
    const geo=mesh.geometry
    const {position,color}=geo.attributes
    const x0=coord(left),z0=coord(top)
    mesh.position.set(left-x0,0,top-z0)
    mesh.visible=true
    const neighbours=ground.districts.filter(s=>pigments[s.id]&&
      Math.hypot(delta(x0+24-s.x),delta(z0+24-s.z))<310)
    for(let j=0,k=0;j<=width;j++)for(let i=0;i<=width;i++,k++){
      const x=coord(x0+i),z=coord(z0+j),y=ground.height(x,z),s=ground.slope(x,z)
      position.setXYZ(k,x0+i,y,z0+j)
      shade.copy(sand).lerp(cliff,Math.min(.9,s*.52+Math.max(0,y-5)*.016))
      geology.tint(shade,x,z,y,s)
      for(const site of neighbours){
        const dx=delta(x-site.x),dz=delta(z-site.z),r=Math.hypot(dx,dz)
        const strength=site===cap?.95-.52*T.MathUtils.smoothstep(24-y,0,6):.58
        const scale=site===cap?245:158
        if(r<scale)shade.lerp(pigments[site.id],strength*(1-T.MathUtils.smoothstep(r,scale*.48,scale)))
      }
      const ripple=Math.sin((x*51+z*42)*Math.PI*2/span)
      const grit=((Math.imul(x,135293)^Math.imul(z,738497))&255)/255
      shade.multiplyScalar(.85+.09*ripple+.12*Math.sin(y*4.5+.5*Math.sin(z*Math.PI/12))+.13*grit)
      color.setXYZ(k,shade.r,shade.g,shade.b)
    }
    position.needsUpdate=color.needsUpdate=true
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    const rocks=mesh.children[0]
    rocks.count=0
    if(!home(x0,z0)){
      const poses=[]
      const rng=random(ground.seed+x0+span*z0)
      for(let i=0;i<160;i++){
        const x=x0+rng()*width,z=z0+rng()*width
        const r=.06+.66*rng()**5
        poses.push([x,ground.height(x,z)-.12*r,z,r,r*.53,r*.83,rng()*Math.PI,0xa95338])
      }
      geology.deposit(poses,{x:x0,z:z0,size:width})
      for(const [x,y,z,w,h,d,yaw,tint,sx=0,sz=0] of poses){
        if(rocks.count>=rocks.instanceMatrix.count)break
        matrix.position.set(x0+delta(x-x0),y,z0+delta(z-z0))
        matrix.scale.set(w,h,d)
        matrix.quaternion.setFromUnitVectors(up,normal.set(-sx,1,-sz).normalize())
        matrix.rotateY(yaw)
        matrix.updateMatrix()
        rocks.setColorAt(rocks.count,shade.set(tint))
        rocks.setMatrixAt(rocks.count++,matrix.matrix)
      }
      rocks.instanceColor.needsUpdate=rocks.instanceMatrix.needsUpdate=true
      rocks.computeBoundingSphere()
    }
    rocks.visible=rocks.count>0
  }
  function update(x,z){
    // Reconcile at 8 m intervals, including negative coordinates over a seam.
    const a=Math.floor(x/8)*8,b=Math.floor(z/8)*8
    if(a===previousX&&b===previousZ)return
    previousX=a;previousZ=b
    const desired=new Map()
    for(let i=align(a-reach);i<=a+reach;i+=width)for(let j=align(b-reach);j<=b+reach;j+=width){
      if(Math.hypot(Math.max(0,i-a,a-i-width),Math.max(0,j-b,b-j-width))<=reach)
        desired.set(coord(i)+span*coord(j),[i,j])
    }
    for(const [key,mesh] of active)if(!desired.has(key)){
      active.delete(key)
      mesh.visible=false
      pool.push(mesh)
    }
    for(const [key,[left,top]] of desired){
      // Crossing 1536 -> 0 moves the wrapped copies, not their vertices.
      const old=active.get(key)
      if(old){
        old.position.set(left-coord(left),0,top-coord(top))
        continue
      }
      const mesh=pool.pop()??allocate()
      populate(mesh,left,top)
      active.set(key,mesh)
    }
  }
  return {update}
}
