import * as T from 'three'

const {sin,cos,PI}=Math
const tau=PI*2

export function makeSand(low=false,shapes={}){
  const root=new T.Group()
  const sphere=shapes.sphere??=new T.SphereGeometry(1,low?10:16,low?8:12)
  const small=shapes.small??=new T.SphereGeometry(1,low?6:8,low?4:6)
  const paint=(color,roughness=.55,emissive=0)=>new T.MeshStandardMaterial({color,roughness,emissive,metalness:.055})
  const skin=paint(0xffffff,.45)
  skin.vertexColors=true
  const rust=paint(0x8e391b), honey=paint(0xf2a340), cream=paint(0xffdf94)
  const plum=paint(0x301024), ink=paint(0x170e1c,.12), glint=paint(0xfff5cd,.14,0xffcd78)
  const resin=paint(0xfe6520,.3,0xa5220a), ember=paint(0xffb52c,.26,0xff530b)
  function group(parent,x=0,y=0,z=0){
    const g=new T.Group()
    parent.add(g)
    g.position.set(x,y,z)
    return g
  }
  function pod(parent,material,x,y,z,w,h,d,geo=sphere){
    const m=new T.Mesh(geo,material)
    parent.add(m)
    m.position.set(x,y,z)
    m.scale.set(w,h,d)
    m.castShadow=m.receiveShadow=true
    return m
  }
  function sculpt(dark,light,deform){
    const g=sphere.clone(), p=g.attributes.position, colors=[]
    const a=new T.Color(dark), b=new T.Color(light), c=new T.Color()
    for(let i=0;i<p.count;i++){
      const [x,y,z,k]=deform(p.getX(i),p.getY(i),p.getZ(i))
      p.setXYZ(i,x,y,z)
      c.copy(a).lerp(b,T.MathUtils.clamp(k,0,1)).toArray(colors,3*i)
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.computeVertexNormals()
    return g
  }
  const folds=[], jaws=[], filters=[]
  const hide=shapes.hide??=sculpt(0x84331c,0xf79031,(x,y,z)=>[x,y,z,(y+.88)*.54])
  for(let i=0;i<5;i++){
    const fold=group(root)
    const r=.756-.046*i
    pod(fold,rust,0,0,0,r,.196,r)
    pod(fold,skin,0,.051,0,r+.022,.182,r+.022,hide)
    folds.push(fold)
  }
  const head=group(root)
  head.scale.y=.87
  pod(head,skin,0,0,-.151,.775,.749,.658,hide)
  const ear=shapes.ear??=sculpt(0x933213,0xffb447,(x,y,z)=>[x,y+.3*x*x,z,(y+1)*.48])
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const vane=pod(head,skin,side*(.823-i*.053),.187-i*.25,-.303,.34-i*.027,.144,.19,ear)
      vane.rotation.z=side*(.32-i*.37)
      vane.rotation.y=side*.24
    }
    const socket=group(head,side*.739,.229,-.026)
    socket.rotation.y=side*1.05
    pod(socket,skin,0,0,0,.226,.169,.156,hide)
    pod(socket,plum,0,0,.109,.157,.085,.071)
    pod(socket,ink,0,0,.143,.096,.075,.072)
    pod(socket,honey,0,0,.207,.019,.049,.012,small)
    pod(socket,glint,.031,.031,.204,.014,.014,.011,small)
  }

  // The overlapping valves curl towards the throat at their inner ends.
  const valves=shapes.valves??=[0xffb43d,0xe77e25].map(color=>sculpt(0x872917,color,(x,y,z)=>{
    const k=(y+1)*.5
    return [x*(.94+.18*y)+.43*k*k,y,z+.4-.79*y*y,.14+.56*k+.36*z]
  }))
  const rib=shapes.rib??=sculpt(0xc26023,0xffe494,(x,y,z)=>[x+.61*y,y,z-2.45*y*y-.31*y,.46+.4*z+.2*y])
  for(let i=0;i<12;i++){
    const sector=group(head)
    sector.rotation.z=tau*i/12
    const hinge=group(sector,0,.485,.237)
    jaws.push(hinge)
    pod(hinge,skin,0,.161,.108,.227,.42,.175,valves[i%2])
    pod(hinge,skin,.028,.185,.333,.066,.287,.049,rib)
    pod(hinge,cream,.007,-.099,.247,.061,.099,.05,small).rotation.x=.52
  }

  // Dark filter bed with two staggered rings of flexible lamellae.
  pod(head,plum,0,0,.378,.538,.538,.164)
  const throat=group(head,0,0,.536)
  const ring=shapes.ring??=new T.TorusGeometry(.194,.028,low?6:8,low?16:24)
  pod(throat,resin,0,0,0,1,1,1,ring)
  pod(throat,ink,0,0,.004,.169,.169,.032)
  pod(throat,ember,0,0,.035,.079,.093,.028)
  for(let i=0;i<36;i++){
    const segment=group(head)
    segment.rotation.z=i*tau/36
    const gill=group(segment,0,.321,.503)
    filters.push(gill)
    pod(gill,i%2?rust:honey,0,0,0,.022,i%2?.101:.131,.031,small).rotation.z=.137
  }

  const grain=shapes.grain??=new T.IcosahedronGeometry(1,0)
  const dust=new T.InstancedMesh(grain,cream,60)
  const particle=new T.Object3D()
  root.add(dust)
  for(let i=0;i<dust.count;i++)dust.setColorAt(i,new T.Color(i%3?0xfaba67:0xbb682f))
  dust.frustumCulled=false
  function animate(time,mode='idle',amount=0,reply=0){
    const speed=mode==='flee'?14:mode==='walk'?8:0
    const guard=mode==='alert'?1:mode==='flee'?.62:0
    const open=mode==='reveal'?T.MathUtils.clamp(amount,0,1):0
    const bite=mode==='attack'?Math.max(0,sin(8*time))**2:0
    const breath=sin(time*2.8), stride=sin(speed*time)
    // Cinch the valves before shaking the sand out of the filter bed.
    const close=T.MathUtils.smoothstep(reply,.03,.33)*(1-T.MathUtils.smoothstep(reply,.58,.96))
    const shake=close*T.MathUtils.smoothstep(reply,.22,.4)*sin((reply-.22)*tau*4)
    const h=.96+.034*breath+.026*stride-.133*guard+.04*open+.075*close
    head.position.set(.05*sin(time*1.9)+.09*stride+.065*shake,h,.07+.35*bite)
    head.rotation.set(-.152+.033*breath+.17*bite-.11*close,.136*sin(time*1.46)+.26*shake,.073*sin(time*2.1)+.08*stride+.16*shake)
    folds.forEach((f,i)=>{
      const u=i/5
      f.position.set(head.position.x*u+.043*(speed?sin(time*speed-i):0),.14+(h-.1)*u,-.34+(.23+.34*bite)*u)
      f.scale.x=f.scale.z=1+.029*sin(time*(speed||3)-i*.85)
      f.scale.y=i===0?.714:1
    })
    jaws.forEach((j,i)=>{
      j.position.y=.485-.12*close
      const spread=.365+.052*sin(3*time+i*PI/3)+.76*guard-.51*open-.48*bite+.046*(i%2)
      j.rotation.x=T.MathUtils.lerp(spread,1.56+.078*(i%2),close)
    })
    filters.forEach((g,i)=>{
      g.rotation.x=-.31-.086*sin(time*5+i*PI/6)-.44*guard+.22*open
      g.position.y=.322+.017*sin(time*4+i*PI/3)+.041*open-.087*close
    })
    throat.scale.setScalar(.95+.077*sin(4*time)+.31*open+.21*bite-.69*close)
    ember.emissiveIntensity=1+.39*breath+open
    for(let i=0;i<dust.count;i++){
      const phase=T.MathUtils.euclideanModulo(time*(.7+.21*sin(i))+i*.618034,1)
      const angle=i*2.39996+.18*phase
      const r=.702+phase*(.35+.137*cos(i))
      const lift=(.107+.28*bite+.22*open+.48*close+(speed?.17:0))*(1+.31*sin(3*i))
      particle.position.set(r*cos(angle),.018+4*phase*(1-phase)*lift,r*sin(angle)-.105)
      particle.scale.setScalar((.021+.009*cos(i))*sin(PI*phase)**.42)
      particle.updateMatrix()
      dust.setMatrixAt(i,particle.matrix)
    }
    dust.instanceMatrix.needsUpdate=true
    if(dust.boundingBox)dust.computeBoundingBox()
  }
  animate(0)
  return {root,animate}
}
