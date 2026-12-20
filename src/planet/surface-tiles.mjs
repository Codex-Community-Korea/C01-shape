import * as T from 'three'
import {random} from './terrain.mjs'

// A metre of mesh always corresponds to a metre of collision terrain. Recycle
// only tiles outside the camera's fog so travelling never allocates a planet.
const width=48, near=132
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

// Keep identical metre edges on neighbouring tiles of different resolutions.
// A fan around each border cell stitches the coarse interior to the full edge.
function gridIndices(step){
  const index=(x,z)=>x+(width+1)*z
  const tris=[]
  for(let z=0;z<width;z+=step)for(let x=0;x<width;x+=step){
    const right=x+step,back=z+step
    if(x&&z&&right<width&&back<width){
      const a=index(x,z),b=index(x,back),c=index(right,z),d=index(right,back)
      tris.push(a,b,c,b,d,c)
      continue
    }
    const middle=index(x+step/2,z+step/2)
    const side=(px,pz,dx,dz,outer)=>{
      const stride=outer?1:step
      for(let t=0;t<step;t+=stride)
        tris.push(middle,index(px+t*dx,pz+t*dz),index(px+(t+stride)*dx,pz+(t+stride)*dz))
    }
    side(x,z,0,1,x===0)
    side(x,back,1,0,back===width)
    side(right,back,0,-1,right===width)
    side(right,z,-1,0,z===0)
  }
  return new T.Uint16BufferAttribute(tris,1)
}

// Match the triangles in gridIndices, including the fans stitched to
// neighbouring tiles. Use the world lattice so both sides of a seam agree.
function support(height,x,z,step){
  const i=step*Math.floor(x/step),j=step*Math.floor(z/step)
  const tx=align(x),tz=align(z)
  if(i>tx&&j>tz&&i+step<tx+width&&j+step<tz+width){
    const u=(x-i)/step,v=(z-j)/step
    const b=height(i+step,j),c=height(i,j+step)
    return u+v<=1?(1-u-v)*height(i,j)+u*b+v*c
      :(u+v-1)*height(i+step,j+step)+(1-v)*b+(1-u)*c
  }
  const h=step/2,cx=i+h,cz=j+h,dx=x-cx,dz=z-cz
  const f=Math.max(Math.abs(dx),Math.abs(dz))/h
  if(!f)return height(cx,cz)
  // Extend the ray from the fan centre to its boundary segment.
  const side=Math.abs(dx)>Math.abs(dz)
  const edge=side?(dx>0?i+step:i):(dz>0?j+step:j)
  const origin=side?tx:tz
  const stride=edge===origin||edge===origin+width?1:step
  const at=Math.min(step,Math.max(0,h+(side?dz:dx)/f))
  const start=Math.min(step-stride,stride*Math.floor(at/stride))
  const w=(at-start)/stride
  const a=side?height(edge,j+start):height(i+start,edge)
  const b=side?height(edge,j+start+stride):height(i+start+stride,edge)
  return (1-f)*height(cx,cz)+f*((1-w)*a+w*b)
}

export function createSurfaceTiles(root,ground,material,geology,rubbleMat=new T.MeshStandardMaterial({flatShading:true})){
  const span=ground.size
  const coord=x=>x-span*Math.floor(x/span)
  const delta=x=>x-span*Math.round(x/span)
  const cap=ground.districts.find(d=>d.id==='polar')
  const home=(x,z)=>x>=0&&x<288&&z>=0&&z<288
  const active=new Map(),pool=[]
  const rubbleGeo=new T.DodecahedronGeometry(1)
  const matrix=new T.Object3D()
  const normal=new T.Vector3(),up=new T.Vector3(0,1,0)
  const projection=new T.Matrix4(), previous=new T.Matrix4(), view=new T.Frustum()
  const medium=gridIndices(2),coarse=gridIndices(4)
  let previousX,previousZ,lastLow,wasWide=false,lastRevision=0,layout=0
  // A rock keeps its original burial depth when a tile changes level.
  // Never feed the display offset back into collision or survey heights.
  function offset(x,z){
    const step=active.get(coord(align(x))+span*coord(align(z)))?.userData.step
    return step>1?support(ground.height,x,z,step)-ground.height(x,z):0
  }
  function settle(mesh){
    const rocks=mesh.children[0],data=rocks.userData
    if(!rocks.visible||data.step===mesh.userData.step&&!data.spill)return
    data.step=mesh.userData.step
    const m=rocks.instanceMatrix.array
    for(let i=0;i<rocks.count;i++){
      const k=16*i+12
      m[k+1]=data.base[i]+offset(m[k],m[k+2])
    }
    rocks.instanceMatrix.needsUpdate=true
    rocks.computeBoundingSphere()
  }
  function allocate(){
    const plane=new T.PlaneGeometry(width,width,width,width)
    plane.userData.full=plane.index
    const count=plane.attributes.position.count
    plane.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3),3))
    const mesh=new FieldTile(plane,material)
    mesh.name='field-tile'
    mesh.receiveShadow=true
    const rocks=new T.InstancedMesh(rubbleGeo,rubbleMat,384)
    rocks.userData.base=new Float32Array(rocks.instanceMatrix.count)
    rocks.receiveShadow=true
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
    mesh.userData.lastCut=lastRevision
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
      ground.excavation?.tint(shade,x,z)
      color.setXYZ(k,shade.r,shade.g,shade.b)
    }
    position.needsUpdate=color.needsUpdate=true
    geo.setIndex(geo.userData.full)
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    const rocks=mesh.children[0]
    rocks.count=0
    rocks.userData.spill=false
    rocks.userData.step=1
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
        rocks.userData.base[rocks.count]=y
        if(align(matrix.position.x)!==x0||align(matrix.position.z)!==z0)rocks.userData.spill=true
        rocks.setColorAt(rocks.count,shade.set(tint))
        rocks.setMatrixAt(rocks.count++,matrix.matrix)
      }
      rocks.instanceColor.needsUpdate=rocks.instanceMatrix.needsUpdate=true
      rocks.computeBoundingSphere()
    }
    rocks.visible=rocks.count>0
  }
  function update(x,z,low=false,camera=null){
    // Reconcile at 8 m intervals, including negative coordinates over a seam.
    const a=Math.floor(x/8)*8,b=Math.floor(z/8)*8
    const wide=!!camera
    if(wide){
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    }
    const revision=ground.excavation?.revision??0
    const changed=revision!==lastRevision
    if(!changed&&a===previousX&&b===previousZ&&low===lastLow&&wide===wasWide&&(!wide||projection.equals(previous)))return
    const moved=changed||a!==previousX||b!==previousZ||low!==lastLow||wide!==wasWide
    if(moved)layout++
    wasWide=wide
    lastRevision=revision
    lastLow=low
    previousX=a;previousZ=b
    // The aerial camera can see past the normal fog. Keep only the extra
    // sheets in its view, including a buffer around all exposed edges.
    const reach=wide?252:near
    if(wide)view.setFromProjectionMatrix(previous.copy(projection))
    const desired=new Map()
    for(let i=align(a-reach);i<=a+reach;i+=width)for(let j=align(b-reach);j<=b+reach;j+=width){
      const r=Math.hypot(Math.max(0,i-a,a-i-width),Math.max(0,j-b,b-j-width))
      if(r>reach)continue
      if(r>near){
        bounds.min.set(i-4,-8,j-4)
        bounds.max.set(i+width+4,56,j+width+4)
        if(!view.intersectsBox(bounds))continue
      }
      desired.set(coord(i)+span*coord(j),[i,j,r])
    }
    for(const [key,mesh] of active)if(!desired.has(key)){
      active.delete(key)
      mesh.visible=false
      pool.push(mesh)
    }
    for(const [key,[left,top,d]] of desired){
      // Crossing 1536 -> 0 moves the wrapped copies, not their vertices.
      let mesh=active.get(key)
      if(!mesh){
        if(!moved&&home(coord(left),coord(top)))layout++
        mesh=pool.pop()??allocate()
        populate(mesh,left,top)
        active.set(key,mesh)
      }else if(changed&&ground.excavation.tileRevision(left,top,width)>mesh.userData.lastCut){
        populate(mesh,left,top)
      }else mesh.position.set(left-coord(left),0,top-coord(top))
      const geo=mesh.geometry
      const step=mesh.userData.step=d<(low?36:65)?1:d<(low?78:112)?2:4
      geo.setIndex(step===1?geo.userData.full:step===2?medium:coarse)
      const rocks=mesh.children[0]
      mesh.castShadow=!low&&d<65
      rocks.castShadow=mesh.castShadow
      rocks.visible=rocks.count>0&&d<(low?50:88)
    }
    // Finish all neighbouring resolutions before seating edge fragments.
    if(moved)for(const mesh of active.values())settle(mesh)
  }
  return {update,offset,get layout(){return layout}}
}
