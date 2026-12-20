import * as T from 'three'

const mint=0x59ffbd, amber=0xffb43f, warning=0xff5345

// Bake fixed metalwork into a single flat-shaded mesh per finish.
function parts() {
  const points=[], colors=[], tint=new T.Color()
  function put(geometry,color,x,y,z,rx=0,ry=0,rz=0) {
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z)
    const {position}=geometry.attributes
    tint.setHex(color)
    const index=geometry.index
    for(let i=0;i<(index?.count ?? position.count);i++) {
      const j=index ? index.getX(i) : i
      points.push(position.getX(j),position.getY(j),position.getZ(j))
      colors.push(tint.r,tint.g,tint.b)
    }
    geometry.dispose()
  }
  function build() {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.computeVertexNormals()
    return geo
  }
  return {put,build}
}

const metal=()=>new T.MeshStandardMaterial({vertexColors:true,metalness:.56,roughness:.35})
const lit=()=>new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
function droneModel() {
  const drone=new T.Group(), hull=parts(), lights=parts()
  const trim=0xff7927, steel=0x465777, dark=0x101c32, ivory=0xe5f0ff
  hull.put(new T.CylinderGeometry(.2,1.08,2.7,8),trim,0,0,-.73,-Math.PI/2)
  hull.put(new T.CylinderGeometry(1.03,1.16,.62,8),steel,0,0,.73,Math.PI/2)
  hull.put(new T.CylinderGeometry(.76,.75,.3,12),dark,0,0,1.12,Math.PI/2)
  lights.put(new T.TorusGeometry(.81,.096,5,24),amber,0,0,1.26)
  lights.put(new T.OctahedronGeometry(.46),0xffedac,0,0,1.28)
  for(const side of [-1,1]) {
    hull.put(new T.BoxGeometry(2.68,.34,1.03),ivory,side*1.86,0,-.15,0,-side*.29,side*.16)
    hull.put(new T.BoxGeometry(1.42,.48,.38),steel,side*1.49,.06,.47,0,-side*.4)
    hull.put(new T.CylinderGeometry(.56,.27,2.62,8),trim,side*2.59,.17,.13,Math.PI/2)
    hull.put(new T.CylinderGeometry(.48,.59,.57,8),dark,side*2.59,.17,1.42,Math.PI/2)
    for(const dir of [-1,1]) {
      const x=side*3.06, y=.17+dir*.9
      hull.put(new T.BoxGeometry(.22,1.62,.99),trim,x,y,.9,dir*.35,0,-side*dir*.49)
      lights.put(new T.BoxGeometry(.26,.33,1.02),ivory,x+side*.28,y+dir*.49,1.09,dir*.35,0,-side*dir*.49)
    }
    lights.put(new T.TorusGeometry(.42,.099,5,16),0xff7630,side*2.59,.17,1.71)
    lights.put(new T.CylinderGeometry(.31,.34,.23,10),0xfff8cf,side*2.59,.17,1.78,Math.PI/2)
  }
  drone.add(new T.Mesh(hull.build(),metal()),new T.Mesh(lights.build(),lit()))
  const plume=new T.ConeGeometry(1,1,10,1,true)
  plume.translate(0,.5,0).rotateX(Math.PI/2).scale(.41,.41,1)
  const jets=new T.InstancedMesh(plume,new T.MeshBasicMaterial({color:0xff6b26,
    blending:T.AdditiveBlending,transparent:true,opacity:.82,depthWrite:false,side:T.DoubleSide,
    forceSinglePass:true}),2)
  const m=new T.Matrix4()
  for(let i=0;i<2;i++)jets.setMatrixAt(i,m.makeTranslation((i*2-1)*2.59,.17,0))
  jets.position.z=1.83
  jets.name='twin-exhaust'
  drone.add(jets)
  drone.name='pursuit-drone'
  return {drone,jets}
}

// Two ribbons sampled from the actual engine positions. A rewind or a large
// discontinuity never joins the previous attempt to the next one.
function wake() {
  const count=28, samples=Array.from({length:count},()=>({left:new T.Vector3(),right:new T.Vector3()}))
  const geo=new T.BufferGeometry()
  const p=new T.BufferAttribute(new Float32Array(count*12),3).setUsage(T.DynamicDrawUsage)
  const colors=new T.BufferAttribute(new Float32Array(count*16),4)
  const indices=[]
  for(let i=0;i<count;i++)for(let j=0;j<4;j++) {
    const k=i*4+j
    colors.setXYZW(k,1,.26,.042,.85*(1-i/count)**2)
    if(i && j%2===0)indices.push(k-4,k-3,k,k,k-3,k+1)
  }
  geo.setAttribute('position',p)
  geo.setAttribute('color',colors)
  geo.setIndex(indices)
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,
    side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,depthWrite:false}))
  mesh.name='engine-wake'
  mesh.frustumCulled=false
  let size=0, last=-Infinity
  function reset() {
    size=0
    last=-Infinity
    mesh.visible=false
    geo.setDrawRange(0,0)
  }
  function update(drone,t,distance,low) {
    if(t<last || t-last>.28)reset()
    if(t-last>=1/40) {
      samples.unshift(samples.pop())
      size=Math.min(count,size+1)
      last=t
    }
    drone.updateMatrix()
    const head=samples[0]
    head.left.set(-2.59,.17,1.83).applyMatrix4(drone.matrix)
    head.right.set(2.59,.17,1.83).applyMatrix4(drone.matrix)
    head.at=t
    if(size>1 && head.left.distanceToSquared(samples[1].left)>55**2)size=1
    const limit=low ? 12 : count
    let n=0
    for(;n<Math.min(size,limit);n++) {
      const entry=samples[n]
      const age=t-entry.at
      if(age>.68 || head.left.distanceTo(entry.left)>Math.max(0,distance-14))break
      const w=.25*(1-age/.68)*(1-n/limit)
      const {left:l,right:r}=entry
      p.setXYZ(n*4,l.x-w,l.y-w,l.z)
      p.setXYZ(n*4+1,l.x+w,l.y+w,l.z)
      p.setXYZ(n*4+2,r.x-w,r.y+w,r.z)
      p.setXYZ(n*4+3,r.x+w,r.y-w,r.z)
    }
    geo.setDrawRange(0,Math.max(0,n-1)*12)
    mesh.visible=n>1
    if(mesh.visible)p.needsUpdate=true
  }
  reset()
  return {mesh,reset,update}
}

function tracker(camera) {
  const group=new T.Group(), bars=parts(), scale=parts()
  group.name='formation-guide'
  for(const x of [-1,1])for(const y of [-1,1]) {
    bars.put(new T.BoxGeometry(.36,.052,.018),0xffffff,x*.81,y*.96,0)
    bars.put(new T.BoxGeometry(.052,.33,.018),0xffffff,x*.965,y*.82,0)
  }
  const corners=new T.Mesh(bars.build(),lit())
  const lock=new T.Mesh(new T.RingGeometry(1.12,1.2,80,1,Math.PI/2),new T.MeshBasicMaterial({
    color:mint,toneMapped:false,side:T.DoubleSide
  }))
  lock.name='hold-progress'
  // A compressed range scale keeps the entire 40–130 m window legible.
  const meter=d=>1.86*d/(d+95)-.93
  scale.put(new T.BoxGeometry(1.86,.048,.027),0x8497ac,0,-1.45,0)
  const band=new T.Mesh(new T.BoxGeometry(1,.088,.028),new T.MeshBasicMaterial({color:mint,toneMapped:false}))
  const caret=new T.Mesh(new T.ConeGeometry(.095,.15,3),new T.MeshBasicMaterial({color:0xfff8de,toneMapped:false}))
  caret.name='range-marker'
  group.add(corners,lock,new T.Mesh(scale.build(),lit()),band,caret)
  const eye=new T.Vector3()
  function update(ship,target,d) {
    const lo=target.min??40, hi=target.max??130
    group.position.copy(target)
    if(camera)group.quaternion.copy(camera.quaternion)
    else group.lookAt(eye.copy(ship))
    group.scale.setScalar(Math.max(4.8,d*.045))
    corners.material.color.setHex(d<lo ? warning : target.inRange ? mint : amber)
    const progress=T.MathUtils.clamp((target.held||0)/(target.required||5),0,1)
    lock.geometry.setDrawRange(0,Math.floor(progress*80)*6)
    lock.visible=progress>0
    band.position.set((meter(lo)+meter(hi))/2,-1.45,.03)
    band.scale.x=meter(hi)-meter(lo)
    caret.position.set(meter(d),-1.58,.03)
  }
  return {group,update}
}

// Four colour-coded beacons per sector. Keep stations fixed in world space
// between sector boundaries, including when the pilot climbs or dives.
function navigation() {
  const group=new T.Group(), hardware=parts(), lamps=parts()
  group.name='navigation-satellites'
  hardware.put(new T.CylinderGeometry(2.1,3.5,19,6),0xb7c5d5,0,0,0)
  hardware.put(new T.CylinderGeometry(4.2,4.2,5,8),0x233957,0,-1,0)
  hardware.put(new T.CylinderGeometry(.37,.75,14,6),0x9cadc5,0,10,0)
  lamps.put(new T.OctahedronGeometry(2.24),0xffffff,0,17,0)
  lamps.put(new T.CylinderGeometry(4.3,4.3,1.9,8),0xffffff,0,-1,0)
  for(const side of [-1,1]) {
    hardware.put(new T.BoxGeometry(16,9,.94),0x233e70,side*13,1,0)
    hardware.put(new T.BoxGeometry(22,.94,1.16),0x9daebe,side*11,1,0)
    lamps.put(new T.BoxGeometry(16,.77,1.1),0xffffff,side*13,5,0)
    lamps.put(new T.BoxGeometry(1.12,9,1.1),0xffffff,side*20.6,1,0)
  }
  const shell=new T.InstancedMesh(hardware.build(),metal(),20)
  const glow=new T.InstancedMesh(lamps.build(),lit(),20)
  const matrix=new T.Matrix4(), color=new T.Color()
  const sectors=[[0,0],[-1,0],[0,-1],[1,0],[0,1]]
  const bearings=[0x5ef6ff,0xffb148,0xd29aff,0x70ff97]
  let i=0
  for(const [x,z] of sectors)for(let j=0;j<4;j++) {
    const a=j*Math.PI/2
    matrix.makeRotationY(-a).setPosition(x*1450+Math.sin(a)*428,27,z*1450-Math.cos(a)*428)
    shell.setMatrixAt(i,matrix)
    glow.setMatrixAt(i,matrix)
    glow.setColorAt(i,color.setHex(bearings[j]))
    i++
  }
  shell.computeBoundingSphere()
  glow.computeBoundingSphere()
  group.add(shell,glow)
  function update(ship,low) {
    group.position.set(Math.round(ship.x/1450)*1450,Math.round(ship.y/280)*280,Math.round(ship.z/1450)*1450)
    shell.count=glow.count=low?4:20
  }
  return {group,update}
}

export function createPursuitView(scene,{camera,origin}={}) {
  const root=new T.Group(), {drone,jets}=droneModel()
  const trail=wake(), guide=tracker(camera), nav=navigation()
  root.name='flight-practice'
  root.visible=false
  root.add(drone,trail.mesh,guide.group,nav.group)
  scene.add(root)
  let disposed=false, previous=0
  function reset() {
    root.visible=false
    previous=0
    trail.reset()
  }
  function update(session,time=session.elapsed??0,low=false) {
    if(disposed)return
    // Keep historical engine samples in world space. Only the display origin moves.
    if(origin)root.position.copy(origin).negate()
    const {ship,target,mode}=session
    const free=mode==='free', active=mode==='pursuit' && !!target
    root.visible=free || active
    nav.group.visible=free
    drone.visible=guide.group.visible=active
    if(!active) {
      trail.reset()
      if(free)nav.update(ship,low)
      return
    }
    if(session.elapsed<previous)trail.reset()
    previous=session.elapsed??0
    const distance=target.distance??Math.hypot(target.x-ship.x,target.y-ship.y,target.z-ship.z)
    drone.position.copy(target)
    // Give the lead a legible silhouette on approach without moving its centre.
    if(camera)drone.scale.setScalar(T.MathUtils.clamp(distance/116,1,2.4))
    drone.rotation.set(0,-(target.bearing||0),.11*Math.sin(time*2.7),'YXZ')
    jets.scale.z=2.74+.28*Math.sin(time*36)
    trail.update(drone,time,distance,low)
    guide.update(ship,target,distance)
  }
  function dispose() {
    if(disposed)return
    disposed=true
    root.removeFromParent()
    root.traverse(o=>{
      if(!o.isMesh)return
      o.geometry.dispose()
      o.material.dispose()
      if(o.isInstancedMesh)o.dispose()
    })
  }
  return {update,reset,dispose,get radius(){return guide.group.scale.x}}
}
