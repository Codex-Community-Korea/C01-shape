import * as T from 'three'

// Metres, -Z forward. Keep the chassis origin on the ground for parking and save data.
const cream=0xfff1d8, orange=0xff611c, dark=0x172432, rubber=0x191d29
const metal=0x8c9eac, graphite=0x405064, mint=0x63ffed, red=0xff4826
const half=Math.PI/2, turn=2*Math.PI
const boxShape=new T.BoxGeometry(), shaft=new T.CylinderGeometry(1,1,1,12)
const up=new T.Vector3(0,1,0)
const paint=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.56,metalness:.17})
const diodes=()=>new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})

// Group rigid, differently painted parts by material. Only moving assemblies
// have an independent transform and the wheels share one instanced buffer.
function batch(){
  const vertices=[],tints=[],normal=[],indices=[]
  const color=new T.Color(),v=new T.Vector3(),q=new T.Quaternion()
  function append(shape,tint,x,y,z,sx,sy,sz){
    const {position:p,normal:n}=shape.attributes
    const offset=vertices.length/3
    color.setHex(tint)
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).set(v.x*sx,v.y*sy,v.z*sz).applyQuaternion(q)
      vertices.push(x+v.x,y+v.y,z+v.z)
      v.fromBufferAttribute(n,i).applyQuaternion(q)
      normal.push(v.x,v.y,v.z)
      tints.push(color.r,color.g,color.b)
    }
    for(const index of shape.index.array)indices.push(offset+index)
    return offset
  }
  function box(tint,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    q.setFromEuler(new T.Euler(rx,ry,rz))
    return append(boxShape,tint,x,y,z,w,h,d)
  }
  function rod(tint,a,b,r){
    const axis=new T.Vector3(...b).sub(new T.Vector3(...a)),length=axis.length()
    q.setFromUnitVectors(up,axis.normalize())
    append(shaft,tint,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,length,r)
  }
  // A faceted casing with chamfered corners and independent front/rear rake.
  function casing(tint,w,y0,y1,z0,z1,nose=0,tail=0,inset=0){
    const outline=(x,y,f,b)=>{
      const c=Math.min(.13,x*.4,(b-f)*.35)
      return [[-x+c,y,f],[x-c,y,f],[x,y,f+c],[x,y,b-c],[x-c,y,b],[-x+c,y,b],[-x,y,b-c],[-x,y,f+c]]
    }
    const lo=outline(w/2,y0,z0,z1),hi=outline(w/2-inset,y1,z0+nose,z1-tail)
    color.setHex(tint)
    function face(points){
      const start=vertices.length/3
      const basis=points.slice(0,3).map(p=>new T.Vector3(...p))
      const axis=T.Triangle.getNormal(...basis,v)
      for(const p of points){
        vertices.push(...p)
        normal.push(axis.x,axis.y,axis.z)
        tints.push(color.r,color.g,color.b)
      }
      for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i)
    }
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      face([lo[i],hi[i],hi[j],lo[j]])
    }
    face(lo)
    face(hi.reverse())
  }
  function bake(){
    const geo=new T.BufferGeometry()
    for(const [name,data] of [['position',vertices],['normal',normal],['color',tints]]){
      geo.setAttribute(name,new T.Float32BufferAttribute(data,3))
    }
    geo.setIndex(indices)
    return geo
  }
  function mount(parent,name,material=paint()){
    const mesh=new T.Mesh(bake(),material)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=!!material.isMeshStandardMaterial
    parent.add(mesh)
    return mesh
  }
  return {box,rod,casing,bake,mount}
}

export function post(){
  const group=new T.Group(), base=batch(),light=batch()
  group.name='O₂ station'
  base.casing(dark,.74,.018,.18,-.371,.371,.04,.04,.04)
  base.casing(cream,.63,.18,.82,-.312,.312)
  base.casing(orange,.72,.82,.94,-.36,.36,.025,.025,.02)
  base.rod(graphite,[0,.94,0],[0,1.18,0],.095)
  base.rod(metal,[0,1.18,0],[0,1.8,0],.036)
  base.rod(dark,[0,1.8,-.06],[0,1.8,.06],.208)
  for(const side of [-1,1]){
    base.box(graphite,side*.31,.5,0,.045,.51,.34)
    base.box(dark,0,.48,side*.309,.28,.48,.036)
    for(let i=0;i<4;i++)light.box(mint,0,.32+.1*i,side*.332,.185,.055,.02)
    light.box(mint,0,1.8,side*.07,.324,.089,.027)
    light.box(mint,0,1.8,side*.071,.089,.324,.027)
  }
  base.mount(group,'Station · pressure vessel')
  light.mount(group,'Station · charge',diodes())
  return group
}

function wheel(){
  const tire=batch()
  tire.rod(rubber,[-.2,0,0],[.2,0,0],.395)
  // 0.45 m is the measured rolling radius, including the chevron shoulders.
  for(let i=0;i<18;i++){
    const a=i*turn/18
    for(const side of [-1,1]){
      tire.box(i%3===0?0x484148:0x36333b,side*.104,.416*Math.cos(a),.416*Math.sin(a),.207,.056,.083,a,side*.24)
    }
  }
  tire.rod(0x292c38,[.19,0,0],[.215,0,0],.342)
  tire.rod(metal,[.21,0,0],[.224,0,0],.258)
  tire.rod(dark,[.219,0,0],[.227,0,0],.214)
  for(let i=0;i<6;i++){
    const a=i*turn/6
    tire.box(i===0?orange:graphite,.23,.152*Math.cos(a),.152*Math.sin(a),.027,.134,.062,a)
  }
  tire.rod(cream,[.226,0,0],[.246,0,0],.101)
  tire.rod(orange,[.246,0,0],[.254,0,0],.066)
  return tire.bake().scale(.885,1,1)
}

function shell(body){
  const kit=batch(), light=batch(),windows=batch()
  const {box,rod,casing}=kit
  casing(dark,1.31,.39,.84,-1.27,1.32,-.116,-.045,-.081)
  casing(orange,1.69,.8,1.078,-1.4,1.38,.056,.052,.026)
  casing(cream,1.59,1.034,1.155,-1.343,.56,.073,.008,.051)
  // Pressure cabin with two seats, forward dashboard, and isolated windshield.
  casing(graphite,1.47,1.145,1.24,-1.246,.48,.049,.015,.01)
  windows.casing(0x479eb6,1.456,1.232,1.685,-1.21,.469,.311,.07,.077)
  casing(dark,1.462,1.675,1.762,-1,.469,-.07,-.037,-.034)
  casing(cream,1.58,1.746,1.84,-1.119,.52,.04,.061,.041)
  box(dark,0,1.309,-.989,1.18,.131,.23,.25)
  light.box(mint,0,1.385,-.958,.357,.018,.126,.25)
  // The parked wiper and centre mullion break up the broad sunlit visor.
  rod(dark,[0,1.216,-1.237],[0,1.691,-.919],.021)
  rod(dark,[.51,1.265,-1.212],[.21,1.376,-1.143],.012)
  rod(graphite,[.46,1.376,-1.143],[-.073,1.376,-1.143],.013)
  box(dark,0,1.843,-.304,1.286,.031,1.358)
  for(let i=0;i<6;i++)for(let j=0;j<4;j++){
    box((i+j)%2?0x35507d:0x293d69,(i-2.5)*.206,1.865,-.304+(j-1.5)*.325,.19,.02,.31)
  }
  for(const s of [-1,1]){
    const x=s*.343
    box(rubber,x,1.347,.068,.45,.313,.145,-.14)
    box(orange,x,1.546,.093,.32,.134,.154,-.14)
    rod(cream,[s*.609,1.2,-1.222],[s*.536,1.7,-.887],.046)
    rod(orange,[s*.611,1.21,.464],[s*.539,1.699,.389],.064)
    rod(dark,[s*.724,1.2,-.186],[s*.652,1.698,-.184],.028)
    box(graphite,s*.749,1.099,-.295,.061,.167,1.198)
    box(cream,s*.795,1.116,-.302,.041,.095,.556)
    box(dark,s*.811,.773,0,.178,.27,.751)
    box(metal,s*.862,.583,0,.247,.069,.813)
    for(let k=-2;k<=2;k++)box(graphite,s*.908,.775,.116*k,.024,.143,.062,.27)
    // Splayed shocks stay bolted to the tub while the wheels turn.
    for(const z of [-.95,.95]){
      const slope=z<0?1:-1
      rod(dark,[s*.53,.448,z],[s*.943,.448,z],.136)
      rod(metal,[s*.883,.478,z+slope*.22],[s*.732,.917,z+slope*.347],.049)
      rod(orange,[s*.824,.649,z+slope*.27],[s*.732,.917,z+slope*.347],.078)
      box(orange,s*.94,.986,z,.45,.101,.668)
      box(cream,s*.94,1.036,z,.428,.043,.557)
      for(const d of [-.07,.07])box(graphite,s*.94,1.059,z+d,.202,.009,.042,0,s*.35)
      for(const end of [-1,1])box(dark,s*.934,.918,z+end*.365,.443,.071,.188,end*.56)
    }
    box(graphite,s*.469,.954,-1.36,.501,.171,.111)
    light.box(0xe2fffb,s*.482,.955,-1.416,.297,.088,.03)
    light.box(mint,s*.674,.957,-1.417,.04,.098,.034)
    box(dark,s*.36,1.76,-1.111,.464,.064,.057)
    for(let i=0;i<4;i++)light.box(mint,s*(.204+i*.103),1.76,-1.143,.073,.032,.011)
    box(dark,s*.45,.853,1.368,.576,.222,.098)
    for(const offset of [-1,1])light.box(red,s*.45+.115*offset,.883,1.42,.194,.082,.021)
    box(cream,s*.768,1.146,.955,.116,.24,.77)
    rod(graphite,[s*.777,1.318,.614],[s*.777,1.318,1.297],.034)
    box(orange,s*.73,1.256,.65,.134,.124,.125)
    for(const z of [.658,1.225])rod(dark,[s*.777,1.205,z],[s*.777,1.316,z],.025)
  }
  // The articulated cargo indicators face the chase camera.
  box(dark,0,1.075,.943,1.38,.102,.736)
  box(graphite,0,1.146,1.295,1.362,.128,.08)
  for(const x of [-.417,0,.417]){
    rod(metal,[x,1.126,.942],[x,1.181,.942],.192)
    rod(dark,[x,1.181,.942],[x,1.191,.942],.148)
    box(cream,x,1.147,1.343,.258,.035,.016)
  }
  box(dark,0,.68,-1.356,1.36,.194,.111)
  box(metal,0,.605,-1.388,.725,.153,.061,-.16)
  for(let i=-2;i<=2;i++)box(rubber,i*.058,.923,-1.403,.026,.127,.051)
  box(graphite,0,.65,1.331,1.326,.166,.159)
  for(const x of [-.536,.536])box(orange,x,.608,1.37,.109,.241,.106)
  box(dark,0,.654,1.416,.754,.113,.023)
  const gauge=[]
  for(let i=0;i<8;i++)gauge.push(light.box(mint,(i-3.5)*.087,.654,1.43,.059,.051,.006))
  for(let i=-1;i<=1;i++)box(cream,i*.068,.93,1.366,.037,.118,.035,0,0,-.35)
  rod(graphite,[.723,1.265,.668],[.723,1.542,.699],.066)
  rod(cream,[.723,1.54,.699],[.723,1.838,.799],.016)
  light.rod(mint,[.723,1.838,.799],[.723,1.89,.814],.038)
  kit.mount(body,'KITE · surface chassis')
  windows.mount(body,'Raked cockpit',new T.MeshPhongMaterial({
    vertexColors:true,specular:0xc0eeff,shininess:85,transparent:true,opacity:.66,depthWrite:false
  }))
  const lamps=light.mount(body,'Navigation lamps',diodes())
  const attribute=lamps.geometry.attributes.color,tint=new T.Color()
  let previous=8
  return (power,time)=>{
    const charge=Math.ceil(T.MathUtils.clamp(power,0,100)*.08)
    lamps.material.color.setScalar(!charge ? .18 : charge===1 ? .64+.29*Math.sin(time*6) : 1)
    if(charge===previous)return
    previous=charge
    for(const [i,first] of gauge.entries()){
      tint.setHex(i>=charge?0x385366:charge<=2?orange:mint)
      for(let j=0;j<boxShape.attributes.position.count;j++)attribute.setXYZ(first+j,tint.r,tint.g,tint.b)
    }
    attribute.needsUpdate=true
  }
}

export function rover(){
  const group=new T.Group(),body=new T.Group()
  group.name='KITE · survey rover'
  group.add(body)
  const lights=shell(body)
  const tires=new T.InstancedMesh(wheel(),paint(),4)
  tires.name='All-terrain wheels'
  tires.castShadow=tires.receiveShadow=true
  tires.instanceMatrix.setUsage(T.DynamicDrawUsage)
  // Include the steering lock in the culling bounds.
  tires.boundingSphere=new T.Sphere(new T.Vector3(0,.45,0),2)
  group.add(tires)
  const sample=batch()
  sample.rod(orange,[0,0,0],[0,.268,0],.143)
  sample.rod(metal,[0,.26,0],[0,.316,0],.157)
  sample.rod(mint,[0,.316,0],[0,.348,0],.107)
  const rack=new T.InstancedMesh(sample.bake(),paint(),3)
  const mount=new T.Object3D()
  for(let i=0;i<3;i++)rack.setMatrixAt(i,new T.Matrix4().makeTranslation((i-1)*.417,1.18,.942))
  rack.computeBoundingSphere()
  rack.name='Sealed sample rack'
  rack.count=0
  rack.visible=false
  body.add(rack)
  let spin=0,steering=0,previousTime,previousSpeed=0
  function align(){
    for(let i=0;i<4;i++){
      const side=i%2?1:-1
      mount.position.set(side*.94,.45,i<2?-.95:.95)
      mount.rotation.set(side*spin,(side<0?Math.PI:0)+(i<2?-steering*.29:0),0,'YXZ')
      mount.updateMatrix()
      tires.setMatrixAt(i,mount.matrix)
    }
    tires.instanceMatrix.needsUpdate=true
  }
  align()
  group.roll=metres=>{
    if(!Number.isFinite(metres)||metres===0)return
    spin=(spin-metres/.45)%turn
    align()
  }
  group.update=({speed=0,power=100,time=0,steer=0,cargo=0}={})=>{
    const dt=previousTime==null||time<=previousTime?0:Math.min(.1,time-previousTime)
    const accel=dt?T.MathUtils.clamp((speed-previousSpeed)/dt,-12,12):0
    const turnAmount=T.MathUtils.clamp(steer,-1,1)
    const t=dt?1-Math.exp(-12*dt):1
    const target=T.MathUtils.lerp(steering,turnAmount,t)
    if(Math.abs(steering-target)>.0001){steering=target;align()}
    body.rotation.z=T.MathUtils.lerp(body.rotation.z,-steering*speed*.003,t)
    body.rotation.x=T.MathUtils.lerp(body.rotation.x,accel*.002,t)
    body.position.y=Math.sin(10*spin)*Math.min(.009,Math.abs(speed)*.0006)
    lights(power,time)
    rack.count=T.MathUtils.clamp(Math.floor(cargo),0,3)
    rack.visible=rack.count>0
    previousSpeed=speed
    previousTime=time
  }
  return group
}
