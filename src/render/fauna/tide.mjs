import * as T from 'three'

const {sin,cos,PI}=Math
const point=(...xyz)=>new T.Vector3(...xyz)

// The raised whorl thickens towards the mouth and follows the shell dome.
function whorl(low){
  const path=[]
  for(let i=0;i<=112;i++){
    const u=i/112, a=4.02+(u-1)*4*PI, r=.036+.608*u**1.34
    path.push(point(r*cos(a),r*sin(a),.525*Math.sqrt(1-(r/.79)**2)))
  }
  const curve=new T.CatmullRomCurve3(path)
  const g=new T.TubeGeometry(curve,low?64:112,1,low?8:12,false)
  const {position,normal,uv}=g.attributes, colors=[]
  const aqua=new T.Color(0x25bfc2), iris=new T.Color(0x857ad9), milk=new T.Color(0xffe8cd)
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i), n=point().fromBufferAttribute(normal,i)
    const radius=(.051+.141*Math.sqrt(u))*Math.sqrt(Math.min(1,(1-u)*18))
    const v=curve.getPointAt(u).addScaledVector(n,radius)
    position.setXYZ(i,v.x,v.y,v.z)
    const glint=Math.max(0,n.z)
    const color=iris.clone().lerp(aqua,.48+.46*cos(16*u+.6))
    color.multiplyScalar(.48+.52*glint).lerp(milk,.64*glint**14+.19*Math.max(0,cos(96*u))**10)
    colors.push(...color.toArray())
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return g
}

// A scalloped web joins the soft digits. The pearly fringe is part of the skin.
function web(low){
  const g=new T.SphereGeometry(1,low?20:32,low?10:16), p=g.attributes.position, colors=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
    const lobe=.5-.5*cos(3.6*PI*z)
    const reach=.44*(1+x)*(.92+.08*lobe)
    p.setXYZ(i,reach,.091*y+.09*reach*reach+.035*lobe*reach-.07*z*z,.49*z-.19*reach)
    const c=new T.Color(0x214582).lerp(new T.Color(0x41b9c1),reach*(.38+.64*lobe))
    c.lerp(new T.Color(0xa7ffea),Math.exp(-11*y*y)*reach)
    colors.push(...c.toArray())
  }
  g.computeVertexNormals()
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return g
}

export function makeTide(low=false,shapes={}){
  const root=new T.Group()
  const sphere=shapes.sphere??=new T.SphereGeometry(1,low?12:20,low?8:12)
  const bead=shapes.bead??=new T.SphereGeometry(1,low?6:10,low?4:8)
  function add(parent,obj,x=0,y=0,z=0){
    parent.add(obj)
    obj.position.set(x,y,z)
    return obj
  }
  const group=(parent,...xyz)=>add(parent,new T.Group(),...xyz)
  function part(parent,g,m,...xyz){
    const obj=add(parent,new T.Mesh(g,m),...xyz)
    obj.castShadow=obj.receiveShadow=true
    return obj
  }
  function oval(parent,m,x,y,z,w,h,d){
    const o=part(parent,w<.15?bead:sphere,m,x,y,z)
    o.scale.set(w,h,d)
    return o
  }
  function arc(key,parent,m,r,...nodes){
    const tube=shapes[key]??=new T.TubeGeometry(
      new T.CatmullRomCurve3(nodes.map(n=>point(...n))),low?6:10,r,low?6:8,false)
    part(parent,tube,m)
    oval(parent,m,...nodes.at(-1),r,r,r)
  }
  const glaze=(color,roughness=.4,metalness=.08,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,...extra})
  const hide=glaze(0x755194), lip=glaze(0xbd78ac), foot=glaze(0x354478)
  const abyss=glaze(0x11405e,.28,.28), glass=glaze(0x0c1127,.12)
  const glow=glaze(0x9ffff4,.23,.1,{emissive:0x36ecd6,emissiveIntensity:.34})
  const pearl=glaze(0xffe6cd,.23,.28), rose=glaze(0xf09ca7)
  const nacre=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.3,metalness:.2,iridescence:.57,clearcoat:.34})
  const membrane=glaze(0xffffff,.33,.05,{vertexColors:true})
  const mantle=group(root), face=group(mantle,0,.13,.57), shell=group(mantle,0,.54,-.17)
  oval(root,foot,0,.196,0,.554,.196,.769)
  oval(mantle,hide,0,-.036,0,.652,.246,.862)
  oval(face,hide,0,.014,0,.427,.306,.429)
  oval(face,lip,0,-.102,.168,.361,.184,.269)
  shell.rotation.y=.34
  oval(shell,abyss,0,0,0,.792,.766,.526)
  const ridge=shapes.ridge??=whorl(low), fin=shapes.fin??=web(low)
  const limbs=[], feelers=[], curls=[]
  for(const s of [-1,1]){
    const side=group(shell)
    side.rotation.y=s===1?0:PI
    part(side,ridge,nacre)
    oval(side,pearl,0,0,.534,.088,.088,.077)
    oval(side,glow,0,0,.584,.059,.059,.045)
    const paddle=group(mantle,s*.408,-.037,.047)
    paddle.scale.x=s
    part(paddle,fin,membrane)
    limbs.push({paddle,s})
    const eye=group(face,s*.248,.085,.286)
    eye.rotation.y=s*.56
    oval(eye,foot,0,0,0,.109,.10,.057)
    oval(eye,glass,0,0,.023,.078,.075,.061)
    oval(eye,glow,-.018,.027,.077,.017,.017,.011)
    for(let j=0;j<3;j++)oval(eye,j===1?rose:pearl,s*(.097+.04*j),-.071+.024*j,-.01-.016*j,.016,.013,.013)
    const stalk=group(face,s*.208,.223,.061)
    arc('stalk'+s,stalk,lip,.037,[0,0,0],[s*.09,.182,.125],[s*.175,.337,.216],[s*.294,.38,.224])
    oval(stalk,rose,s*.273,.375,.222,.096,.071,.069)
    oval(stalk,glow,s*.314,.39,.229,.078,.073,.076)
    feelers.push({stalk,s})
    for(let j=0;j<3;j++){
      const curl=group(face,s*(.081+j*.106),-.118,.29-j*.053)
      arc('curl'+s+':'+j,curl,j===1?rose:lip,.064-j*.005,[0,0,0],[s*.04,-.099,.112],[s*.089,-.133,.215],[s*.108,-.11,.261])
      curls.push({curl,j,s})
    }
  }
  // A single wave runs from the left paddle to the right.
  const wave=(u,peak)=>Math.abs(u-peak)<.30?cos((u-peak)*PI/.6)**2:0
  function animate(time,mode='idle',amount=0,reply=0){
    const open=mode==='reveal'?T.MathUtils.clamp(amount,0,1):0
    const danger=mode==='alert', rush=mode==='flee'||mode==='attack'
    const swim=rush||mode==='walk', beat=time*(rush?11:swim?6:2.4)
    const lunge=mode==='attack'?Math.max(0,sin(beat)):0
    const left=wave(reply,.32), right=wave(reply,.68)
    mantle.position.y=.43+.019*sin(beat)+.043*open-(danger?.036:0)
    mantle.position.z=.16*lunge
    shell.rotation.z=.038*sin(beat-.73)+.18*(left-right)
    face.rotation.x=.06*cos(beat)+.19*danger-.19*open-.22*lunge
    face.rotation.y=.085*sin(time*1.77)
    for(const {paddle,s} of limbs){
      const lift=s<0?left:right
      paddle.rotation.z=s*(.8*lift+.025+.24*open+(swim?.236:.078)*sin(beat+s*.5))
      paddle.rotation.y=s*((danger?.84:.085+.104*cos(beat))-.41*lift)
      paddle.rotation.x=.16*cos(beat+s*.5)+.21*lift
    }
    for(const {stalk,s} of feelers){
      stalk.rotation.z=s*(.088*sin(beat+s*.4)-.32*open+.29*danger+.35*(s<0?left:right))
      stalk.rotation.x=.10*sin(beat-.45)-(rush?.51:0)
    }
    for(const {curl,j,s} of curls){
      curl.rotation.x=.16*sin(beat-j*.6+s*.28)-.32*lunge
      curl.rotation.y=s*(.25*open+.094*cos(beat+j))
    }
    glow.emissiveIntensity=.35+.12*sin(beat)+open*.55+.92*(left+right)
  }
  animate(0)
  return {root,animate}
}
