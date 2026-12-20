import * as T from 'three'

const navy=0x172137,steel=0x6a7f91,sand=0xffe0b5,red=0xff512b,cold=0x52ffea
const tau=2*Math.PI

// Create the arena only when a player opts into the defence mission.
// Parts are batched by finish; an additional walker needs no new draw calls.
export function createDefenseView(scene,ground,camera){
  const root=new T.Group(), saved=new T.Object3D()
  root.name='온실 보호막'
  scene.add(root)
  const parts=[],matrix=new T.Matrix4(),tint=new T.Color()
  const at=new T.Vector3(),scale=new T.Vector3(),rotation=new T.Quaternion()
  const up=new T.Vector3(0,1,0),dir=new T.Vector3(),point=new T.Vector3()
  function batch(geo,material,limit){
    const mesh=new T.InstancedMesh(geo,material,limit)
    mesh.name='방어전 부품'
    mesh.frustumCulled=false
    mesh.count=0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    parts.push(mesh)
    root.add(mesh)
    return mesh
  }
  const hull=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({
    metalness:.18,roughness:.68,emissive:0x231120
  }),400)
  const luminous=batch(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),140)
  const sparks=batch(new T.OctahedronGeometry(),new T.MeshBasicMaterial({toneMapped:false}),180)
  const glow=batch(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({
    transparent:true,opacity:.28,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
  }),72)
  const shadow=batch(new T.CircleGeometry(1,16).rotateX(-Math.PI/2),new T.MeshBasicMaterial({
    transparent:true,opacity:.38,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
  }),14)
  const hoop=batch(new T.TorusGeometry(1,.012,4,54).rotateX(-Math.PI/2),new T.MeshBasicMaterial({
    transparent:true,opacity:.82,depthWrite:false,toneMapped:false
  }),14)
  const bubble=new T.Mesh(new T.SphereGeometry(3.18,28,12,0,tau,0,Math.PI/2),
    new T.MeshBasicMaterial({color:cold,transparent:true,opacity:.10,depthWrite:false,blending:T.AdditiveBlending}))
  root.add(bubble)

  function place(mesh,color,x,y,z,w,h,d){
    if(mesh.count>=mesh.instanceMatrix.count)return
    matrix.compose(at.set(x,y,z),rotation,scale.set(w,h,d))
    mesh.setMatrixAt(mesh.count,matrix)
    mesh.setColorAt(mesh.count++,tint.set(color))
  }
  function block(mesh,color,x,y,z,w,h,d,yaw=0){
    rotation.setFromAxisAngle(up,yaw)
    place(mesh,color,x,y,z,w,h,d)
  }
  function line(mesh,color,x,y,z,bx,by,bz,w){
    dir.set(bx-x,by-y,bz-z)
    const length=dir.length()
    if(length<.0001)return
    rotation.setFromUnitVectors(up,dir.divideScalar(length))
    place(mesh,color,(x+bx)*.5,(y+by)*.5,(z+bz)*.5,w,length,w)
  }
  function crawler(r,time,low,base){
    const {x,y,z,yaw,scale:k}=r
    const cs=Math.cos(yaw),sn=Math.sin(yaw),floor=y-k*.78-r.lift
    const walk=(time*10+r.id*2.8)
    const mid=y+.037*k*Math.cos(walk*2)
    const painted=r.flash>time?0xffffff:r.hp>1?0xffa12e:red
    function piece(c,a,b,d,w,h,l,mesh=hull){
      block(mesh,c,x+(a*cs+d*sn)*k,mid+b*k,z+(d*cs-a*sn)*k,w*k,h*k,l*k,yaw)
    }
    block(shadow,navy,x,floor+.055,z,k*.93,.1,k*.66,yaw)
    piece(navy,0,0,0,1.05,.52,.85)
    piece(painted,0,.27,-.06,.92,.2,.78)
    piece(navy,0,.36,.05,.50,.08,.42)
    piece(0xffd67e,0,.09,.45,.65,.116,.056,luminous)
    piece(0xff432d,0,.1,.53,.61,.22,.3,glow)
    piece(red,0,.42,.16,.35,.04,.07,luminous)
    if(r.hp>1){
      piece(sand,0,.36,-.35,.86,.18,.2)
      piece(navy,0,.5,-.35,.16,.11,.19)
    }
    for(const side of [-1,1]){
      piece(steel,.56*side,.04,-.07,.17,.42,.7)
      piece(painted,.55*side,.24,-.07,.21,.17,.65)
      if(!low)piece(sand,.55*side,.33,.08,.21,.03,.088)
      if(r.lift>.01){
        const burn=.37+.09*Math.sin(time*42)
        piece(0xffbf55,.42*side,-.44,0,.145,burn,.145,luminous)
        piece(red,.42*side,-.55,0,.33,burn+.22,.33,glow)
        if(!low)piece(0xff752b,.42*side,-.72,0,.065,burn,.065,sparks)
      }
      for(const end of [-1,1]){
        const stride=side*end
        const ax=x+(side*.47*cs+end*.22*sn)*k,az=z+(end*.22*cs-side*.47*sn)*k
        const step=Math.max(0,stride*Math.sin(walk))
        const reach=end*.54+stride*.24*Math.cos(walk)
        const kx=x+(side*.88*cs+reach*.77*sn)*k,kz=z+(reach*.77*cs-side*.88*sn)*k
        const ky=mid+(.05+step*.18)*k
        const tx=x+(side*.99*cs+reach*sn)*k,tz=z+(reach*cs-side*.99*sn)*k
        const ty=(low?floor:ground.height(tx,tz))+.06+r.lift+step*.31*k
        line(hull,navy,ax,mid,az,kx,ky,kz,.18*k)
        block(hull,painted,kx,ky,kz,.20*k,.24*k,.21*k,yaw)
        line(hull,steel,kx,ky,kz,tx,ty,tz,.13*k)
        if(!low)block(hull,navy,tx,ty,tz,.23*k,.13*k,.25*k,yaw)
      }
    }
    if(r.eta<2.4){
      block(hoop,red,x,floor+.12,z,k*1.23,.6,k*1.23)
      const pulse=.5+.5*Math.cos(16*time)
      line(luminous,red,x+sn*.5*k,mid+.09*k,z+cs*.5*k,base.x,base.y+1.68,base.z,.022+pulse*.024)
    }
  }

  function tower(s){
    const {x,y,z}=s.base, struck=s.hurtUntil>s.time
    const color=struck?red:cold
    bubble.material.color.setHex(color)
    bubble.material.opacity=struck?.30:s.finish?.21:.075
    bubble.position.set(x,y,z)
    block(hoop,color,x,y+.18,z,3.18,.62,3.18)
    block(hoop,color,x,y+.38+.07*Math.cos(s.time*3),z,3.153,.4,3.153)
    block(hull,navy,x,y+2.12,z,.92,.29,.75)
    block(hull,sand,x,y+2.37,z,.68,.31,.64)
    const recent=s.effects.at(-1)
    const target=recent&&recent.kind!=='breach'&&s.time-recent.at<.13?recent:s.robots.find(r=>r.id===s.target)
    dir.set(target?target.x-x:0,target?target.y-y-2.53:0,target?target.z-z:-1).normalize()
    const dx=dir.x,dy=dir.y,dz=dir.z
    for(const sign of [-1,1]){
      const ax=x+dz*.22*sign,az=z-dx*.22*sign
      line(hull,steel,ax,y+2.53,az,ax+dx,y+2.53+dy,az+dz,.18)
      line(luminous,color,ax+dx*.89,y+2.53+dy*.89,az+dz*.89,ax+dx*1.03,y+2.53+dy*1.03,az+dz*1.03,.2)
    }
  }
  function impact(f,s,low){
    const age=s.time-f.at
    if(age>=.94)return
    const breach=f.kind==='breach',burst=f.kind!=='hit'
    const b=s.base,color=breach?red:cold
    if(age<.14){
      const pin=1-age/.14
      line(luminous,color,b.x,b.y+2.53,b.z,f.x,f.y,f.z,.12*pin)
      const flash=pin*.61
      block(glow,color,b.x,b.y+2.53,b.z,flash,flash,flash)
    }
    const radius=(burst?1.24:.7)*Math.max(0,1-age/.42)
    if(radius){
      block(glow,breach?red:0xffb031,f.x,f.y,f.z,radius,radius,radius)
      block(sparks,0xffebac,f.x,f.y,f.z,radius*.6,radius*.6,radius*.6,age*10)
    }
    // Sparks follow ballistic paths and extinguish on contact with the terrain.
    for(let i=0,n=low?5:burst?16:7;i<n;i++){
      const angle=i*2.4+f.id
      const span=age*(1+i%5*.76)
      const x=f.x+Math.cos(angle)*span,z=f.z+Math.sin(angle)*span
      const y=f.y+age*(i%4*1.37-5.4*age)
      if(y<(low?b.y:ground.height(x,z)))continue
      const w=.105*(1-age)
      block(sparks,i%2?0xffd45b:0xff6234,x,y,z,w,w*1.88,w,angle)
    }
  }
  let savedFov=null
  function render(s,low){
    if(savedFov===null){
      saved.position.copy(camera.position)
      saved.quaternion.copy(camera.quaternion)
      savedFov=camera.fov
    }
    const b=s.base, k=Math.max(1,.93/camera.aspect)
    camera.fov=50
    camera.position.set(b.x,b.y+14*k,b.z-8+16*k)
    camera.lookAt(b.x,b.y+1,b.z-8)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    root.visible=true
    for(const p of parts)p.count=0
    tower(s)
    for(const r of s.robots)crawler(r,s.time,low,b)
    for(const f of s.effects)impact(f,s,low)
    for(const p of parts){
      p.visible=!!p.count
      if(!p.count)continue
      p.instanceMatrix.needsUpdate=true
      p.instanceColor.needsUpdate=true
    }
  }
  function project(robot){
    point.set(robot.x,robot.y,robot.z).applyMatrix4(camera.matrixWorldInverse)
    // Match the selectable area to the apparent two-metre leg span.
    point.diameter=-camera.projectionMatrix.elements[5]*robot.scale/point.z
    return point.applyMatrix4(camera.projectionMatrix)
  }
  function reset(){
    root.visible=false
    if(savedFov===null)return
    camera.position.copy(saved.position)
    camera.quaternion.copy(saved.quaternion)
    camera.fov=savedFov
    savedFov=null
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function dispose(){
    reset()
    scene.remove(root)
    for(const p of root.children){
      p.geometry.dispose()
      p.material.dispose()
      p.dispose?.()
    }
  }
  return {render,project,reset,dispose}
}
