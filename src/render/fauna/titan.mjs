import * as T from 'three'

const {sin,cos,PI,sqrt,max,min}=Math
const smooth=T.MathUtils.smoothstep
const V=(...xyz)=>new T.Vector3(...xyz)
const up=V(0,1,0)

// Cut the same hexagonal column two ways: broken basalt and a clear prism.
// Duplicate the edges to keep the fracture faces sharp in the distant mesh.
function column(crystal){
  const rings=crystal ? [[0,.72],[.12,1],[.67,.89],[.78,.74],[1,.05]]
    : [[-1,.69],[-.6,1],[.61,.96],[1,.69]]
  const xyz=[],rgb=[],rows=[]
  for(const [y,r] of rings){
    const row=[]
    for(let i=0;i<6;i++){
      const a=(i+.5)*PI/3
      const cut=crystal&&y===.78?.094*cos(a):0
      row.push([cos(a)*r,y+cut,sin(a)*r-(crystal?.16*y*y:0)])
    }
    rows.push(row)
  }
  function face(a,b,c,light){
    xyz.push(...a,...b,...c)
    for(let i=0;i<3;i++)rgb.push(light,light,light)
  }
  const shades=crystal?[.21,.54,.84,1]:[.53,.81,1]
  for(let i=0;i<6;i++){
    const j=(i+1)%6
    for(let k=0;k<rows.length-1;k++){
      const a=rows[k],b=rows[k+1],light=shades[k]*(i%2?.79:1)
      face(a[i],b[i],b[j],light)
      face(a[i],b[j],a[j],light)
    }
    const last=rows[rows.length-1]
    face(rows[0][i],rows[0][j],[0,rings[0][0],0],.38)
    face(last[j],last[i],[0,1,crystal?-.16:0],1)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.computeVertexNormals()
  return geometry
}

// Sweep a six-sided horn out past the eye, then turn its tip back in.
function horn(side){
  const path=[[0,0,0,.185],[.17,.10,.06,.196],[.35,.24,.105,.159],
    [.47,.445,.133,.124],[.52,.65,.157,.079],[.505,.805,.202,.043],[.45,.957,.294,.004]]
  const xyz=[],rgb=[]
  const ring=path.map(([x,y,z,r],i)=>{
    const a=path[max(0,i-1)], b=path[min(path.length-1,i+1)]
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0])
    return Array.from({length:6},(_,j)=>{
      const u=r*cos(j*PI/3),v=r*sin(j*PI/3)
      return [side*(x+sin(angle)*u),y-cos(angle)*u,z+v]
    })
  })
  for(let i=1;i<ring.length;i++)for(let j=0;j<6;j++){
    const k=(j+1)%6,a=ring[i-1],b=ring[i]
    const shade=(j%2?.69:1)*(.52+i*.085)
    if(side>0)xyz.push(...a[j],...b[j],...b[k],...a[j],...b[k],...a[k])
    else xyz.push(...a[j],...b[k],...b[j],...a[j],...a[k],...b[k])
    for(let n=0;n<6;n++)rgb.push(shade,shade,shade)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.computeVertexNormals()
  return geometry
}

export function makeTitan(){
  const root=new T.Group(), stone=column(false), prism=column(true)
  const basalt=0x34394c, slate=0x596581, ridge=0x879ab3, obsidian=0x171827
  const materials=new Map()
  function paint(color,emissive=0){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({
      color,emissive,roughness:emissive?.32:.63,metalness:.18,vertexColors:true,flatShading:true
    }))
    return materials.get(color)
  }
  const seam=paint(0x55daff,0x008bff), gem=paint(0xb0fbff,0x007aff)
  const ember=paint(0xff5432,0xff160a)
  const throat=paint(0x5b181f,0xff320e), ivory=0xd2e0dd
  function joint(parent,x=0,y=0,z=0){
    const node=new T.Group()
    node.position.set(x,y,z)
    parent.add(node)
    return node
  }
  function part(parent,tint,x,y,z,w,h,d,geometry=stone){
    const mesh=new T.Mesh(geometry,typeof tint==='number'?paint(tint):tint)
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    parent.add(mesh)
    return mesh
  }

  // The mantle opens along three luminous fault lines on each flank.
  const trunk=joint(root), plates=[], legs=[], spires=[]
  part(trunk,obsidian,0,-.04,-.09,1.01,.53,1.12)
  part(trunk,basalt,0,.18,-.14,.93,.425,1.03)
  part(trunk,obsidian,0,.065,.59,.82,.61,.53)
  part(trunk,slate,0,-.265,.824,.59,.282,.343).rotation.x=.21
  const mask=joint(trunk,0,.152,.832), jaw=joint(mask,0,-.171,.067)
  part(mask,basalt,0,.065,.19,.692,.414,.425)
  part(mask,obsidian,0,-.061,.345,.586,.162,.317)
  part(mask,slate,0,.244,.33,.311,.234,.311).rotation.x=-.38
  part(mask,seam,0,.274,.555,.068,.165,.081).rotation.x=-.27
  part(mask,obsidian,0,-.187,.266,.461,.202,.229)
  part(mask,throat,0,-.207,.426,.354,.129,.072)
  part(mask,basalt,0,-.068,.563,.312,.107,.169)
  part(jaw,obsidian,0,-.137,.255,.543,.129,.36)
  part(jaw,slate,0,-.189,.355,.513,.143,.318)
  part(jaw,basalt,0,-.24,.499,.302,.139,.191)
  for(const s of [-1,1]){
    const hornBase=joint(mask,s*.427,.222,.108)
    part(hornBase,obsidian,0,0,0,.265,.235,.25).rotation.z=-s*.92
    part(hornBase,0x323044,0,0,0,1,1,1,horn(s))
    part(hornBase,ridge,s*.145,.092,.049,.245,.058,.218).rotation.z=-s*.94
    part(hornBase,seam,s*.194,.13,.065,.225,.017,.202).rotation.z=-s*.91
    part(mask,ivory,s*.294,-.098,.529,.102,.356,.117,prism).rotation.set(PI+.12,0,-s*.103)
    part(mask,ridge,s*.133,-.131,.611,.055,.121,.069,prism).rotation.x=PI
    part(jaw,ivory,s*.417,-.135,.399,.088,.266,.091,prism).rotation.z=-s*.172
    part(jaw,ridge,s*.173,-.078,.485,.058,.132,.061,prism)
    // Outboard red slits remain visible past the brows during a charge.
    const brow=joint(mask,s*.294,.031,.512)
    brow.rotation.y=s*.32
    brow.rotation.z=s*.31
    part(brow,obsidian,0,.022,0,.296,.111,.095)
    part(brow,ember,0,.026,.058,.242,.057,.084)
    part(brow,ridge,0,.139,-.033,.382,.085,.183)
    part(mask,slate,s*.473,.018,.17,.192,.267,.246).rotation.z=s*.36
    part(mask,basalt,s*.515,-.076,.268,.178,.24,.224).rotation.z=s*.36
    part(trunk,basalt,s*.425,-.285,.794,.322,.131,.274).rotation.z=s*.54
    for(let i=0;i<3;i++){
      const z=.485-i*.606
      const hinge=joint(trunk,.34*s,i===0?.413:.285,z)
      const length=i===0?.87:i===1?.79:.7
      part(hinge,obsidian,s*.293,0,0,length*.74,.25,.435)
      part(hinge,seam,s*.331,.092,0,length*.75,.139,.446)
      part(hinge,i===1?slate:basalt,s*.315,.18,.005,length*.754,.167,.448)
      part(hinge,ridge,s*.364,.303,.001,length*.48,.058,.282)
      if(i===0){
        part(hinge,basalt,s*.569,.143,-.033,.455,.412,.418).rotation.z=-s*.435
        part(hinge,slate,s*.64,.323,-.053,.448,.259,.42).rotation.z=-s*.435
        part(hinge,ridge,s*.697,.508,-.041,.267,.057,.258).rotation.z=-s*.435
        part(hinge,seam,s*.722,.175,.307,.233,.026,.073).rotation.z=s*.344
      }
      part(trunk,slate,s*.695,-.088,z-.134,.322,.261,.351).rotation.x=-.42
      plates.push({hinge,s,i})
    }
    // Three pairs of load-bearing legs; the foremost pair carries the hammers.
    for(let i=0;i<3;i++){
      const front=i===0, size=front?1.33:i===1?1.03:1.05
      const x=s*(front?.956:i===1?1.091:.854), z=(1-i)*.823
      const foot=joint(root,x,0,z)
      part(foot,obsidian,0,.112,0,.33,.112,.306)
      part(foot,slate,0,.204,-.018,.314,.124,.281)
      for(const side of [-1,1])
        part(foot,ridge,.112*side,.075,.19,.102,.075,.179).rotation.y=side*.2
      if(front){
        part(foot,obsidian,0,.164,.04,.402,.149,.341)
        part(foot,seam,0,.229,.053,.411,.042,.349)
        part(foot,basalt,0,.329,.061,.438,.117,.36)
        part(foot,slate,0,.434,.098,.323,.069,.266)
        for(let n=-1;n<=1;n++)
          part(foot,ridge,n*.185,.114,.315,.106,.113,.151).rotation.y=n*.155
      }
      const upper=joint(root),lower=joint(root)
      part(upper,basalt,0,0,0,.274,1.21,.274)
      part(lower,obsidian,0,0,0,.234,1.13,.236)
      part(lower,slate,0,.43,0,.286,.6,.29)
      part(lower,seam,0,-.138,0,.262,.132,.258)
      part(lower,basalt,0,-.63,0,.291,.426,.285)
      part(lower,ridge,0,-.91,0,.298,.186,.292)
      foot.scale.setScalar(size)
      legs.push({s,i,x,z,front,size,foot,upper,lower,hip:V(s*.55,-.09,z*.77)})
    }
  }

  // Five primary blades arc above a second, lower ridge of crystals.
  for(let i=-2;i<=2;i++){
    const k=Math.abs(i), width=.227-.025*k
    const socket=joint(trunk,i*.258,.45-.036*k,.083-.083*k)
    part(socket,slate,0,.088,0,width*1.36,.194,width*1.27)
    part(socket,seam,0,.235,0,width*1.11,.034,width*1.1)
    part(socket,k===0?gem:seam,0,.21,0,width,1.077-.135*k,width,prism)
    spires.push({socket,i})
  }
  for(let i=-1;i<=1;i++){
    const crystal=part(trunk,gem,i*.3,.36,-.599,.159,.65-.19*Math.abs(i),.174,prism)
    crystal.rotation.set(-.51,0,-i*.48)
  }

  // Solve each knee from its planted toe and transformed shoulder. The feet
  // stay on y=0 as the body rolls to one side or both front legs rear up.
  const hip=V(),ankle=V(),axis=V(),bend=V(),knee=V(),dir=V()
  function span(node,a,b,size){
    const length=dir.subVectors(b,a).length()
    node.position.lerpVectors(a,b,.5)
    node.quaternion.setFromUnitVectors(up,dir.normalize())
    node.scale.set(size,length*.5,size)
  }
  let previous='idle',last=-Infinity,entered=0,impact=-Infinity
  function animate(time=0,mode='idle',amount=0){
    if(time<last || time-last>.5){previous='idle';impact=-Infinity;entered=time}
    const charging=amount>.5
    if(mode!==previous){
      entered=time
      if(mode==='attack'&&!charging)impact=time
    }
    previous=mode
    last=time
    const age=time-entered, since=time-impact
    const crouch=mode==='alert'?smooth(age,0,.37):0
    const raise=charging?0:crouch*smooth(age,.32,.94)
    const dash=mode==='attack'&&charging
    const crush=1-smooth(since,.035,.47)
    const stride=mode==='walk'||mode==='flee'||dash
    const beat=time*(dash?14:mode==='flee'?11:6.6)
    const breath=sin(time*2.2)
    trunk.position.set(.105*crouch-.074*raise,
      1.153+.018*breath-.191*crouch+.356*raise-.251*crush+(stride?.052*cos(2*beat):0),
      -.165*crouch+.233*crush+(dash?.135:0))
    trunk.rotation.set(.13*crouch-.467*raise+.185*crush+(dash?.109:0),
      -.21*crouch+.139*raise,-.157*crouch+.125*raise+(stride?.065*sin(beat):.014*breath))
    mask.rotation.x=.035*breath-.161*crouch+.092*raise+(dash?.18:0)
    jaw.rotation.x=.112+.042*breath+.271*crouch+.39*raise+.206*crush+(dash?.34:0)
    throat.emissiveIntensity=.22+.085*breath+1.26*crouch+.49*crush+(dash?.67:0)
    seam.emissiveIntensity=.67+.11*breath+.77*crouch+1.87*crush
    gem.emissiveIntensity=.48+.11*breath+.45*raise+.94*crush
    ember.emissiveIntensity=1.25+1.37*crouch+(dash?1.47:0)
    for(const {hinge,s,i} of plates){
      hinge.rotation.z=-s*(.426+.071*i+.031*breath-.291*crouch+.17*crush)
      hinge.rotation.x=-.085*i
    }
    for(const {socket,i} of spires){
      socket.rotation.z=-i*(.259+.069*raise+.012*breath)
      socket.rotation.x=-.075+.149*crouch-.124*crush
    }
    for(const {s,i,x,z,front,size,foot,upper,lower,hip:local} of legs){
      const phase=beat+(i+(s<0?1:0))*PI
      const lift=front?raise:0
      foot.position.set(x+s*(.087*crouch+.147*lift),
        lift*.814+(stride?.181*max(0,sin(phase)):0),
        z+(stride?.224*cos(phase):0)+(front?.219*crush+.232*lift:0))
      foot.rotation.x=-.38*lift
      foot.rotation.y=s*.166
      hip.copy(local).applyQuaternion(trunk.quaternion).add(trunk.position)
      ankle.copy(foot.position)
      ankle.y+=.182*size
      const distance=axis.subVectors(ankle,hip).length()
      axis.normalize()
      bend.set(s,.27,.45*(1-i))
      bend.addScaledVector(axis,-bend.dot(axis)).normalize()
      const along=min(distance,(distance*distance+.57**2-.635**2)/(2*max(.001,distance)))
      knee.copy(hip).addScaledVector(axis,along).addScaledVector(bend,sqrt(max(.002,.57**2-along**2)))
      span(upper,hip,knee,size)
      span(lower,ankle,knee,size)
    }
  }
  animate()
  return {root,animate}
}
