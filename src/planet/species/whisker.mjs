import * as T from 'three'

const {sin, cos, PI} = Math
const V = (x,y,z)=>new T.Vector3(x,y,z)

export function makeWhisker(){
  const root = new T.Group()
  const ball = new T.IcosahedronGeometry(1,1)
  const cut = new T.OctahedronGeometry(1)
  const spike = new T.CylinderGeometry(.11,1,1,6)
  const rod = new T.CylinderGeometry(.78,1,1,6)
  const paint = (color,emissive=0,metalness=.14)=>new T.MeshStandardMaterial({
    color, emissive, flatShading:true,metalness,roughness:.53
  })
  function add(parent,o,x=0,y=0,z=0){
    o.position.set(x,y,z)
    parent.add(o)
    return o
  }
  function part(parent,mat,x,y,z,w,h,d,geo=ball){
    const m=add(parent,new T.Mesh(geo,mat),x,y,z)
    m.scale.set(w,h,d)
    m.castShadow=m.receiveShadow=true
    return m
  }
  const up=V(0,1,0), dir=V()
  function fit(m,a,b){
    m.position.lerpVectors(a,b,.5)
    m.scale.y=dir.subVectors(b,a).length()
    m.quaternion.setFromUnitVectors(up,dir.normalize())
    return m
  }
  function strut(p,mat,a,b,r,geo=rod){
    return fit(part(p,mat,0,0,0,r,1,r,geo),a,b)
  }
  const body=add(root,new T.Group())
  const ink=paint(0x1b1538), iris=paint(0x59369d), opal=paint(0x9d71ed,0x24134c)
  const glow=paint(0x93fff6,0x29bcde), rose=paint(0xf591ff,0x9e35dc)
  const legs=[], feelers=[], blades=[]
  part(body,ink,0,0,0,.46,.34,.82)
  part(body,iris,0,.07,-.43,.49,.41,.6)
  for(let i=0;i<4;i++){
    part(body,i%2?iris:opal,0,.15,-.68+i*.26,.47,.35,.24)
    part(body,glow,0,.47,-.68+i*.26,.042,.045,.1,cut)
  }
  const head=add(body,new T.Group(),0,.05,.58)
  part(head,ink,0,0,0,.436,.309,.381)
  part(head,iris,0,.13,0,.456,.263,.37)
  part(head,opal,0,.217,.202,.29,.249,.221,cut)
  part(head,rose,0,.202,.397,.058,.097,.046,cut)
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const z=.43-.45*i, reach=.94+.27*(i===1)
      const a=V(.29*side,0,z), b=V(.82*side,1,z), c=V(side*reach,0,z)
      const femur=strut(root,iris,a,b,.114)
      const tibia=strut(root,opal,b,c,.115,spike)
      const knee=part(root,iris,0,0,0,.155,.2,.137,cut)
      part(knee,glow,0,0,.87,.38,.6,.25,cut)
      legs.push({a,b,c,side,z,reach,femur,tibia,knee,offset:i*PI+(side>0?PI:0)})
    }
    part(head,ink,.226*side,.046,.238,.156,.168,.134)
    part(head,glow,.226*side,.052,.325,.116,.119,.068)
    part(head,ink,.226*side,.052,.386,.023,.079,.016)
    strut(head,opal,V(.22*side,-.11,.26),V(.075*side,-.28,.48),.083,spike)
    const stalk=add(head,new T.Group(),side*.28,.2,.01)
    stalk.scale.setScalar(.78)
    const knot=V(.46*side,.52,.1)
    strut(stalk,iris,V(0,0,0),knot,.045)
    strut(stalk,glow,V(.01*side,0,.028),knot,.016)
    part(stalk,rose,knot.x,knot.y,knot.z,.066,.081,.066,cut)
    for(let j=0;j<2;j++){
      const tip=V((j?.59:.86)*side,j?.92:.69,j?.21:.31)
      strut(stalk,glow,knot,tip,.021)
      part(stalk,rose,tip.x,tip.y,tip.z,.05,.102,.05,cut).rotation.z=-side*(j?.25:1.12)
    }
    feelers.push([stalk,side])
    const blade=add(body,new T.Group(),side*.3,.25,-.14)
    for(let i=0;i<3;i++){
      const crystal=part(blade,i===0?iris:opal,side*(.06+.09*i),.35,-.23*i,.16,.49,.146,cut)
      crystal.rotation.z=-side*(.19+.15*i)
      crystal.rotation.x=-.15*i
      part(crystal,rose,0,.21,.7,.24,.65,.21,cut)
    }
    blades.push([blade,side])
  }
  function frame(t,stride,alert,show,lunge,reply){
    const march=stride>0
    body.position.set(.032*sin(t*2),.69+.029*sin(t*3)+.095*show-.14*alert,.22*lunge)
    head.rotation.x=.06*sin(t*2.9)-.085*show+.17*alert
    head.rotation.y=.24*sin(t*1.4)*(1-alert)
    for(const [part,s] of feelers){
      const phase=reply-(s>0?.38:0)
      const flick=T.MathUtils.smoothstep(phase,0,.2)*(1-T.MathUtils.smoothstep(phase,.2,.49))
      part.rotation.z=s*(.09*sin(t*3+s*.6)+.25*show-.53*alert-.83*flick)
      part.rotation.x=.28*flick
    }
    for(const [part,s] of blades)part.rotation.z=-s*(.09+.067*sin(t*2)+.92*show+.45*alert)
    for(const leg of legs){
      const {a,b,c,side,z,reach,femur,tibia,knee,offset}=leg
      const phase=t*stride+offset
      const lift=march?.16*Math.max(0,sin(phase)):0
      a.set(body.position.x+.29*side,body.position.y,z+body.position.z)
      b.set((reach-.22)*side,.91+lift*.65-.08*alert+.03*sin(t*3),z*1.52)
      c.set(reach*side,lift+.008,z*1.88+(march?.15*cos(phase):0))
      fit(femur,a,b)
      fit(tibia,b,c)
      knee.position.copy(b)
    }
    glow.emissiveIntensity=.85+.24*sin(4*t)+show
  }
  function animate(time,mode='idle',amount=0,reply=0){
    const stride=mode==='walk'?8:mode==='flee'?15:0
    const alert=mode==='alert'?1:mode==='flee'?.62:0
    const show=mode==='reveal'?T.MathUtils.clamp(amount,0,1):0
    const lunge=mode==='attack'?Math.max(0,sin(time*8)):0
    frame(time,stride,alert,show,lunge,reply)
  }
  animate(0)
  return {root,animate}
}
