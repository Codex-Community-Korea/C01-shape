import * as T from 'three'

const {sin,cos,PI}=Math
const V=(x,y,z)=>new T.Vector3(x,y,z)
const shade=x=>new T.Color(x)

// Each plate has a curved spine-to-flank centreline. The cross section
// rolls over at the edge into a band of amber keratin.
function plate(width,drop,depth,base,low) {
  const g=new T.BufferGeometry()
  const pos=[],rgb=[],index=[]
  const n=low?10:16, sides=low?10:16
  const ink=shade(base), honey=shade(0xffb94f), wine=shade(0x811f24)
  for(let i=0;i<=n;i++){
    const t=i/n
    const a=t*1.435
    const end=Math.sqrt(Math.max(0,1-Math.max(0,(t-.79)/.21)**2))
    const span=(.86+.20*sin(PI*t))*end
    for(let j=0;j<sides;j++){
      const b=2*PI*j/sides
      const thickness=(.098+.054*sin(PI*t))*sin(b)*span
      const z=depth*span*cos(b)
      pos.push((width+thickness)*sin(a)+.003,drop*(cos(a)-1)+thickness*cos(a)-.17*t*t,z-.18*t*t+.05*sin(PI*t))
      const c=ink.clone().lerp(wine,.35*t**2)
      c.lerp(honey, T.MathUtils.smoothstep(cos(b),.86,1)*.96)
      c.lerp(honey,T.MathUtils.smoothstep(t,.91,1)*.82)
      c.multiplyScalar(.76+.29*sin(b)+.14*cos(b)+.11*sin(PI*t))
      rgb.push(c.r,c.g,c.b)
      if(i<n){
        const k=i*sides+j, l=i*sides+(j+1)%sides
        index.push(k,k+sides,l,l,k+sides,l+sides)
      }
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export function makeRed(low=false,shapes={}){
  const root=new T.Group()
  const globe=shapes.globe??=new T.SphereGeometry(1,low?10:16,low?6:10)
  const bead=shapes.bead??=new T.SphereGeometry(1,low?6:8,low?4:6)
  const mat=(color,roughness=.56,emissive=0)=>new T.MeshStandardMaterial({color,roughness,emissive})
  const skin=mat(0xac4125), sand=mat(0xff9146), heel=mat(0x41222e)
  const gold=mat(0xffba56,.39)
  const socket=mat(0x2a1b2a,.74), glass=mat(0x12212b,.13), eye=mat(0x40ffdf,.21,0x12a596)
  const shine=mat(0xe2ffff,.24,0xd8ffff)
  const shell=new T.MeshStandardMaterial({vertexColors:true,roughness:.38,side:T.DoubleSide})
  const group=(parent,x=0,y=0,z=0)=>{
    const a=new T.Group()
    parent.add(a);a.position.set(x,y,z)
    return a
  }
  function add(parent,material,x,y,z,w,h,d,geo=globe){
    const m=new T.Mesh(geo,material)
    m.position.set(x,y,z);m.scale.set(w,h,d)
    parent.add(m)
    m.castShadow=m.receiveShadow=true
    return m
  }
  // Skin pigment follows the light-facing tips with no intersecting overlay.
  function pigment(a,b,weight){
    const g=new T.SphereGeometry(1,low?12:20,low?8:12), pos=g.attributes.position, rgb=[]
    for(let i=0;i<pos.count;i++){
      const c=shade(a).lerp(shade(b),T.MathUtils.smoothstep(weight(pos.getX(i),pos.getY(i),pos.getZ(i)),.19,1))
      rgb.push(c.r,c.g,c.b)
    }
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    return g
  }
  const headShape=shapes.head??=pigment(0x9f3826,0xff9649,(x,y,z)=>z*1.24+y*.56)
  const jointShape=shapes.joint??=pigment(0xbc321c,0xff9042,(x,y)=>Math.abs(x)*.67+y*.7)
  const satin=new T.MeshStandardMaterial({vertexColors:true,roughness:.55})
  const trunk=group(root)
  add(trunk,heel,0,-.055,-.075,.925,.5,1.142)
  add(trunk,skin,0,.075,-.085,.952,.535,1.185)
  const mantle=shapes.mantle??=pigment(0x9e291c,0xffb445,(x,y)=>1.1-6*Math.abs(y-.026))
  add(trunk,satin,0,.155,-.11,.971,.48,1.192,mantle)
  const plates=[], legs=[], lenses=[], feelers=[]
  const ranks=[
    [.556,.582,.892,.347,.344,0xf54c1e],
    [.122,.742,1.03,.52,.33,0xe13518],
    [-.313,.737,1.022,.525,.339,0xcb2d1f],
    [-.732,.547,.865,.398,.324,0xb3251a],
    [-1.032,.34,.575,.218,.217,0x982626]
  ]
  const shells=shapes.shells??=ranks.map(([,,w,h,d,color])=>plate(w,h,d,color,low))
  for(const [i,[z,y,w,h,d]] of ranks.entries()){
    const g=shells[i]
    const ridge=add(trunk,gold,0,y+.028,z,.112,.095,d*.88)
    ridge.rotation.x=[.35,.11,-.1,-.33,-.42][i]
    for(const s of [-1,1]){
      const joint=group(trunk,0,y,z)
      joint.scale.x=s
      add(joint,shell,0,0,0,1,1,1,g)
      // Little amber growth marks arc along the lateral edge.
      for(let j=0;j<3;j++){
        const t=.64+.071*j, a=t*1.435
        const radius=[.053,.037,.023][j]
        const spot=add(joint,gold,(w+.137)*sin(a),h*(cos(a)-1)+.137*cos(a)-.17*t*t,.022-.11*t*t,radius,.026,radius*1.45,bead)
        spot.rotation.z=-a
      }
      const cross=1-((z+.11)/1.192)**2
      add(trunk,eye,s*.64*Math.sqrt(cross),.155+.36*Math.sqrt(cross),z,.09,.049,.107,bead)
      plates.push({s,i,joint})
    }
  }
  const neck=group(trunk,0,-.092,.74)
  add(neck,satin,0,.025,.202,.558,.381,.487,headShape)
  add(neck,heel,0,-.135,.535,.274,.105,.139)
  add(neck,skin,0,-.187,.495,.31,.095,.145)
  add(neck,sand,0,-.061,.507,.317,.138,.189)
  for(const s of [-1,1]){
    const socketBone=group(neck,.304*s,.064,.562)
    socketBone.rotation.y=s*.59
    add(socketBone,skin,0,.019,-.037,.165,.13,.059)
    add(socketBone,socket,0,0,0,.141,.104,.055)
    const lens=group(socketBone,0,.001,.016)
    add(lens,glass,0,0,.006,.121,.091,.056)
    add(lens,eye,-.012*s,-.004,.042,.074,.06,.033)
    add(lens,glass,-.016*s,.001,.063,.029,.04,.017,bead)
    add(lens,shine,.018,.026,.076,.013,.013,.008,bead)
    lenses.push(lens)
    add(socketBone,sand,0,.112,-.034,.174,.049,.072).rotation.z=s*.077
    add(neck,skin,.078*s,-.057,.687,.029,.014,.011,bead).rotation.z=.41*s
    for(let j=0;j<3;j++)
      add(neck,gold,s*(.349+.046*j),-.063+.014*j,.52-.05*j,.027,.019,.025,bead)
    const stem=group(neck,s*.397,.19,.18)
    add(stem,skin,0,.113,0,.061,.183,.066)
    add(stem,gold,0,.218,0,.072,.126,.07)
    add(stem,eye,0,.308,0,.047,.058,.046,bead)
    feelers.push({stem,s})
    for(let i=0;i<3;i++){
      const thigh=add(root,skin,0,0,0,.20,.31,.20)
      const shin=add(root,heel,0,0,0,.166,.32,.17)
      const knee=group(root)
      add(knee,satin,0,0,0,.231,.216,.228,jointShape)
      const foot=group(root)
      add(foot,heel,0,.143,0,.218,.143,.255)
      for(let k=-1;k<=1;k++){
        add(foot,gold,k*.108,.074,.184-.038*Math.abs(k),.059,.061,.095,bead)
      }
      legs.push({s,i,thigh,shin,knee,foot})
    }
  }
  const up=V(0,1,0), from=V(), to=V(), axis=V()
  function orient(m,a,b){
    m.position.lerpVectors(a,b,.5)
    axis.subVectors(b,a)
    m.scale.y=.55*axis.length()+.083
    m.quaternion.setFromUnitVectors(up,axis.normalize())
  }
  function animate(time=0,mode='idle',amount=0,reply=0){
    const moving=mode==='walk'||mode==='flee'
    const pace=time*(mode==='flee'?12.8:6.5)
    const open=mode==='reveal'?T.MathUtils.smoothstep(amount,0,1):0
    const liftFeelers=T.MathUtils.smoothstep(reply,0,.18)*(1-T.MathUtils.smoothstep(reply,.44,.88))
    const shut=T.MathUtils.smoothstep(reply,.19,.37)*(1-T.MathUtils.smoothstep(reply,.5,1))
    const alarm=Number(mode==='alert'), charge=mode==='attack'?(.5+.5*sin(time*6.2))**3:0
    const rise=sin(time*2.43)
    trunk.position.set(moving?.032*sin(pace):0,.812+.024*rise-.16*alarm-.03*open+(moving?.032*cos(2*pace):0),.18*charge)
    trunk.rotation.z=moving?.041*sin(pace):0
    trunk.scale.y=1+.012*rise-.078*alarm
    neck.position.z=.74-.43*alarm+open*.074
    neck.rotation.set(.082+.078*sin(2.02*time)-open*.205+.18*charge-.24*liftFeelers+.18*shut,.125*sin(time*1.44),.042*sin(time*.95))
    for(const lens of lenses)lens.scale.y=alarm?.2:1-.95*Math.max(0,cos(time*1.51+2.57))**180
    for(const {stem,s} of feelers)stem.rotation.set(-.23+.134*sin(time*2.94+s)+.48*liftFeelers,0,-s*(.52+alarm*.56+.12*sin(time*2.37+s)-.47*liftFeelers))
    for(const {s,i,joint} of plates){
      const unfold=T.MathUtils.smoothstep(open,.07*i,.71+.07*i)*(1-shut)
      joint.rotation.set([.33,.087,-.089,-.32,-.4][i],0,s*(.868*unfold-.19*alarm+.013*sin(time*2.43-.59*i)))
    }
    for(const {s,i,thigh,shin,knee,foot} of legs){
      const phase=pace+PI*(i+Number(s>0))
      const lift=moving?.176*Math.max(0,sin(phase)):0
      const z=(1-i)*.67
      foot.position.set((i===1?.984:.84)*s,lift,z+(moving?.201*cos(phase):0))
      from.set(.56*s,trunk.position.y-.108,z*.76+trunk.position.z)
      to.copy(foot.position);to.y+=.11
      knee.position.set((.955+.29*lift-.067*alarm)*s,(from.y+to.y)*.5+.145,(from.z+to.z)*.5+.042)
      orient(thigh,from,knee.position)
      orient(shin,knee.position,to)
    }
  }
  animate()
  return {root,animate}
}
