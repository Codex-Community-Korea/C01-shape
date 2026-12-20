import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'

// Articulated parts are baked once per joint. The two roots remain in world-space
// control of the campaign, including terrain contact and the drone's hover path.
export function createCrew() {
  const pilot = new T.Group(), lumi = new T.Group()
  pilot.name = 'Pilot 01'
  lumi.name = 'LUMI'
  const white = 0xf4f2e8, shell = 0xc9d8dd, slate = 0x495466, rubber = 0x1e2938
  const dark = 0x101929, red = 0xff5913, gold = 0xffaf32, mint = 0x68fff1
  const steel = new T.MeshStandardMaterial({vertexColors:true, roughness:.58, metalness:.09})
  const glass = new T.MeshPhongMaterial({vertexColors:true, shininess:56, specular:0xc2dbee})
  const lit = new T.MeshBasicMaterial({vertexColors:true, toneMapped:false})
  const batches = new Map(), resources = []
  const halfTurn = Math.PI, sideTurn = halfTurn/2
  function joint(parent,name,x=0,y=0,z=0) {
    const g = new T.Group()
    g.name=name
    g.position.set(x,y,z)
    parent.add(g)
    return g
  }
  function bake(parent, geom, tint, x,y,z, mat=steel, rx=0,ry=0,rz=0) {
    if(!batches.has(parent)) batches.set(parent,new Map())
    const group=batches.get(parent)
    if(!group.has(mat)) group.set(mat,{v:[],n:[],c:[],i:[]})
    const {v,n,c,i}=group.get(mat)
    const start=v.length/3
    const p=geom.attributes.position, normal=geom.attributes.normal
    const col = new T.Color()
    const vec = new T.Vector3(), rot=new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz))
    for(let j=0;j<p.count;j++){
      vec.fromBufferAttribute(p,j)
      col.set(typeof tint==='function' ? tint(vec) : tint)
      c.push(col.r,col.g,col.b)
      vec.applyQuaternion(rot)
      v.push(vec.x+x,vec.y+y,vec.z+z)
      vec.fromBufferAttribute(normal,j).applyQuaternion(rot)
      n.push(vec.x,vec.y,vec.z)
    }
    if(geom.index) for(const j of geom.index.array)i.push(start+j)
    else for(let j=0;j<p.count;j++)i.push(start+j)
    geom.dispose()
  }
  // All housings share bevel topology. Welding the unit box before sizing
  // keeps the same face order and custom normals, with no unused UV seams.
  const unit=new T.BoxGeometry(1,1,1,3,3,3)
  unit.deleteAttribute('uv')
  unit.deleteAttribute('normal')
  const housing=mergeVertices(unit)
  unit.dispose()
  housing.setAttribute('normal',housing.attributes.position.clone())
  function casework(parent,color,x,y,z,w,h,d,r=.012,mat=steel,rx=0,ry=0,rz=0) {
    const g=housing.clone()
    const {position:p,normal:n}=g.attributes
    const dir=new T.Vector3()
    r=Math.min(r,w*.49,h*.49,d*.49)
    for(let k=0;k<p.count;k++){
      const a=p.getX(k), b=p.getY(k), c=p.getZ(k)
      dir.set(Math.abs(a)>.4?Math.sign(a):0,Math.abs(b)>.4?Math.sign(b):0,Math.abs(c)>.4?Math.sign(c):0).normalize()
      n.setXYZ(k,dir.x,dir.y,dir.z)
      p.setXYZ(k,Math.sign(a)*(w/2-r)+r*dir.x,Math.sign(b)*(h/2-r)+r*dir.y,Math.sign(c)*(d/2-r)+r*dir.z)
    }
    bake(parent,g,color,x,y,z,mat,rx,ry,rz)
  }
  function orb(parent,color,x,y,z,w,h,d,mat=steel,lod=12) {
    bake(parent,new T.SphereGeometry(1,lod,Math.ceil(lod*.64)).scale(w/2,h/2,d/2),color,x,y,z,mat)
  }
  function ring(parent,color,x,y,z,top,bottom,h,rx=0,rz=0,mat=steel) {
    bake(parent,new T.CylinderGeometry(top,bottom,h,14),color,x,y,z,mat,rx,0,rz)
  }
  const hips=joint(pilot,'Pelvis',0,.736)
  const torso=joint(hips,'Pressure suit')
  const helm=joint(torso,'Helmet',0,.772,-.012)
  orb(hips,slate,0,.038,0,.415,.252,.29)
  casework(hips,rubber,0,.094,0,.45,.094,.322,.044)
  casework(hips,shell,0,.094,-.16,.123,.072,.036)
  casework(hips,red,0,.094,-.182,.07,.038,.01)
  casework(torso,shell,0,.286,0,.422,.366,.313,.095)
  casework(torso,white,0,.395,-.008,.467,.234,.347,.097)
  casework(torso,red,0,.369,-.165,.356,.074,.03,.012)
  casework(torso,dark,.036,.323,-.186,.192,.147,.052,.022)
  casework(torso,slate,.036,.323,-.214,.175,.122,.012)
  casework(torso,mint,.036,.348,-.222,.132,.027,.006,.002,lit)
  for(let i=0;i<3;i++) casework(torso,i===0?red:white,i*.046-.011,.3,-.222,.032,.023,.008)
  ring(torso,rubber,0,.526,0,.18,.196,.069)
  ring(torso,gold,0,.55,0,.188,.188,.018)
  // Backpack silhouette, oxygen tanks and a raised unit number.
  casework(torso,rubber,0,.327,.213,.353,.408,.194,.05)
  casework(torso,white,0,.347,.256,.291,.365,.163,.04)
  casework(torso,red,0,.389,.334,.252,.207,.023,.013)
  casework(torso,dark,0,.228,.338,.221,.068,.022)
  casework(torso,mint,-.032,.228,.352,.124,.014,.008,.003,lit)
  casework(torso,white,-.038,.392,.348,.085,.124,.009,.004)
  casework(torso,red,-.038,.392,.354,.039,.08,.006,.002)
  casework(torso,white,.052,.392,.348,.028,.124,.009,.003)
  casework(torso,white,.034,.441,.348,.024,.025,.009,.003)
  ring(torso,slate,-.159,.579,.22,.007,.009,.266)
  orb(torso,red,-.159,.721,.22,.03,.038,.03)

  orb(helm,white,0,0,0,.588,.544,.545,steel,24)
  orb(helm,rubber,0,-.011,-.095,.573,.466,.43,steel,24)
  orb(helm,gold,0,-.012,-.111,.561,.438,.423,steel,24)
  // The curved glass reflects a cool sky, a pale horizon and a copper basin.
  orb(helm,v=>v.y<-.081?0x61322c:v.y<-.060?0xf6ad57:v.y<-.032?0x396582:
    v.y<.03?0x133055:v.y<.13?0x08182e:0x235579,
    0,-.011,-.129,.548,.417,.414,glass,32)
  orb(helm,0xc8f3ff,.093,.099,-.285,.068,.019,.012,lit)
  orb(helm,0x83d7fb,.142,.078,-.283,.022,.014,.008,lit)
  casework(helm,red,0,.022,.264,.166,.057,.017)
  casework(helm,slate,0,-.072,.255,.096,.047,.013)
  const legs=[],arms=[]
  for(const side of [-1,1]){
    ring(helm,rubber,side*.279,-.012,.001,.102,.102,.041,0,sideTurn)
    ring(helm,red,side*.305,-.012,.001,.086,.086,.024,0,sideTurn)
    ring(helm,white,side*.323,-.012,.001,.059,.059,.019,0,sideTurn)
    ring(helm,slate,side*.334,-.012,.001,.025,.025,.012,0,sideTurn)
    const tankX=.178*side
    ring(torso,shell,tankX,.312,.224,.053,.053,.262)
    for(const y of [.178,.445])orb(torso,white,tankX,y,.224,.106,.112,.106)
    for(const y of [.223,.4])ring(torso,slate,tankX,y,.224,.055,.055,.032)
    ring(torso,red,tankX,.348,.224,.055,.055,.05)
    casework(hips,slate,side*.201,.043,.016,.085,.12,.168,.028)
    casework(hips,red,side*.238,.071,.016,.018,.034,.119)

    const thigh=joint(hips,'Hip '+side,side*.117,0,0)
    const shin=joint(thigh,'Knee',0,-.326,0)
    const foot=joint(shin,'Ankle',0,-.31,0)
    legs.push({side,thigh,shin,foot})
    orb(thigh,white,0,-.15,0,.202,.37,.23)
    ring(thigh,shell,0,-.164,0,.102,.091,.135)
    ring(thigh,red,0,-.202,0,.1,.097,.046)
    casework(thigh,white,.089*side,-.119,.01,.053,.132,.119,.02)
    orb(shin,rubber,0,0,0,.177,.18,.196)
    casework(shin,slate,0,-.012,-.081,.146,.155,.083,.036)
    casework(shin,white,0,-.012,-.118,.119,.112,.035,.015)
    ring(shin,white,0,-.16,0,.097,.087,.193)
    ring(shin,red,0,-.211,0,.094,.092,.052)
    ring(shin,slate,0,-.266,0,.089,.095,.056)
    orb(foot,rubber,0,.005,0,.174,.177,.185)
    casework(foot,slate,0,-.024,-.035,.187,.132,.283,.046)
    casework(foot,white,0,-.02,-.12,.19,.1,.153,.043)
    casework(foot,rubber,0,-.086,-.045,.2,.048,.318,.016)
    casework(foot,red,0,-.04,.1,.125,.048,.024)

    const upper=joint(torso,'Shoulder '+side,side*.26,.427,0)
    const fore=joint(upper,'Elbow',0,-.242,0)
    const glove=joint(fore,'Wrist',0,-.221,0)
    arms.push({side,upper,fore,glove})
    orb(upper,shell,0,-.094,0,.168,.301,.183)
    orb(upper,red,0,-.029,0,.201,.198,.215)
    ring(upper,white,0,-.141,0,.086,.077,.072)
    ring(upper,rubber,0,-.197,0,.075,.069,.043)
    casework(upper,white,.093*side,-.04,0,.017,.056,.099)
    orb(fore,rubber,0,0,0,.139,.153,.151)
    ring(fore,white,0,-.113,0,.08,.074,.154)
    ring(fore,red,0,-.16,0,.079,.077,.047)
    ring(fore,slate,0,-.2,0,.075,.072,.035)
    casework(glove,rubber,0,-.053,0,.133,.141,.146,.052)
    casework(glove,white,side*.045,-.043,0,.06,.096,.126,.03)
    orb(glove,slate,-.051*side,-.051,-.052,.068,.088,.065)
  }

  const drill=joint(arms[1].glove,'Core drill',.02,-.05,-.096)
  casework(drill,rubber,0,0,.041,.059,.066,.177,.013)
  casework(drill,red,0,-.024,0,.132,.25,.151,.033)
  casework(drill,slate,0,.078,0,.14,.069,.158,.022)
  ring(drill,rubber,0,-.154,0,.079,.075,.051)
  ring(drill,mint,0,-.178,0,.069,.069,.016,0,0,lit)
  const bit=joint(drill,'Bit',0,-.184)
  ring(bit,slate,0,-.083,0,.063,.008,.168)
  for(let i=0;i<4;i++)ring(bit,shell,0,-.021-i*.032,0,.067-i*.011,.055-i*.011,.016,.18,0)

  const drone=joint(lumi,'Shell')
  orb(drone,white,0,0,0,.476,.408,.41,steel,20)
  orb(drone,red,0,0,-.065,.458,.347,.369,steel,20)
  orb(drone,0x091729,0,.004,-.088,.431,.314,.355,glass,22)
  const eyes=joint(drone,'Display',0,.009,-.249)
  const wings=[]
  for(const side of [-1,1]){
    orb(eyes,mint,.076*side,0,0,.042,.098,.033,lit)
    orb(drone,shell,side*.214,0,0,.104,.175,.163)
    const wing=joint(drone,'Stabilizer '+side,.226*side,.002,.007)
    wings.push({wing,side})
    casework(wing,white,.076*side,0,0,.164,.062,.204,.026)
    casework(wing,red,.14*side,.004,.006,.042,.07,.188,.013)
    ring(wing,rubber,side*.085,-.046,0,.053,.04,.054)
    ring(wing,mint,side*.085,-.076,0,.033,.029,.014,0,0,lit)
  }
  ring(drone,slate,0,.226,0,.009,.012,.078)
  orb(drone,gold,0,.278,0,.052,.052,.052,lit)
  ring(drone,rubber,0,-.191,.02,.084,.06,.06)
  ring(drone,mint,0,-.226,.02,.049,.045,.023,0,0,lit)
  casework(drone,red,0,.019,.194,.179,.085,.032)
  casework(drone,mint,0,.019,.211,.082,.016,.008,.003,lit)

  housing.dispose()
  for(const [parent,groups] of batches) for(const [mat,{v,n,c,i}] of groups) {
    const g=new T.BufferGeometry()
    for(const [key,a] of [['position',v],['normal',n],['color',c]])g.setAttribute(key,new T.Float32BufferAttribute(a,3))
    g.setIndex(i)
    g.computeBoundingSphere()
    resources.push(g)
    const mesh=new T.Mesh(g,mat)
    // The joint animates, the baked local transform is always identity.
    mesh.matrixAutoUpdate=false
    mesh.castShadow=mesh.receiveShadow=mat!==lit
    parent.add(mesh)
  }
  batches.clear()

  let last, phase=0, moving=0, work=0, air=0
  const { lerp, damp, clamp }=T.MathUtils
  function update({time=0,speed=0,grounded=true,mining=false,repairing=false}={}) {
    const reset=last===undefined || time<last
    const dt=reset ? 0 : clamp(time-last,0,.1)
    last=time
    const run=grounded ? Math.min(Math.abs(speed)/3.5,1) : 0
    const usingTool=mining || repairing ? 1 : 0
    if(reset) {
      phase=0
      bit.rotation.y=0
    }
    moving=reset ? run : damp(moving,run,17,dt)
    work=reset ? usingTool : damp(work,usingTool,22,dt)
    air=grounded ? 0 : reset ? 1 : damp(air,1,17,dt)
    phase+=dt*(6+Math.min(12,Math.abs(speed)*2))
    const idle=Math.sin(time*2.3), stride=Math.sin(phase)*moving
    hips.position.y=.736-.072*stride*stride-.073*work
    torso.rotation.x=-.09*moving-.29*work+.012*idle
    torso.rotation.y=.13*stride
    helm.rotation.x=.039*idle-.1*work
    helm.rotation.y=-.11*stride+.08*Math.sin(time*1.25)*(1-moving)

    // Solve hip and knee around the planted foot. Only the returning leg lifts.
    for(const {side,thigh,shin,foot} of legs){
      const front=.29*side*stride
      const lift=.195*moving*Math.max(0,side*Math.cos(phase))**2
      const down=hips.position.y-.11-lift
      const d2=front*front+down*down
      const bend=Math.acos(clamp((d2-.326**2-.31**2)/(2*.326*.31),-1,1))
      const hip=Math.atan2(front,down)+Math.atan2(.31*Math.sin(bend),.326+.31*Math.cos(bend))
      thigh.rotation.x=lerp(hip,.72+side*.35,air)
      shin.rotation.x=lerp(-bend,-1.18+side*.22,air)
      foot.rotation.x=lerp(bend-hip-.25*lift,-.18,air)
    }
    for(const {side,upper,fore,glove} of arms) {
      const lead=side>0
      const swing=lerp(-.12-.62*side*stride+.03*idle,-.35*side,air)
      upper.rotation.z=side*lerp(lerp(.105+.03*idle,.72,air),.065,work)
      upper.rotation.x=lerp(swing,lead ? .62+.04*Math.sin(time*27) : .6,work)
      fore.rotation.x=lerp(.24+.47*moving,lead ? .95 : .73,work)
      fore.rotation.z=(lead ? -.18 : 1.05)*work
      glove.rotation.x=-.08
    }
    bit.rotation.y+=dt*36*work
    const blink=Math.min(1,Math.abs((time+1.4)%3.7-1.85)*14)
    eyes.scale.y=(.12+.88*blink)*(repairing ? .55 : 1)
    drone.rotation.x=(repairing ? -.32*work : 0)+.055*Math.sin(time*3.7)
    drone.rotation.z=.068*Math.sin(time*2.8)
    for(const {wing,side} of wings)wing.rotation.z=side*(.18+.17*Math.sin(time*5.4))
  }
  update()
  return {pilot,lumi,update,dispose(){
    pilot.removeFromParent()
    lumi.removeFromParent()
    resources.forEach(g=>g.dispose())
    steel.dispose()
    glass.dispose()
    lit.dispose()
  }}
}
