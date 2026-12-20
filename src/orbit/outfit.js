import {lostMotor} from './damage.mjs'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import engines from './engines.json'
const {PI,sin,cos,abs,sign}=Math,tau=2*PI
const glassShape=[
 [0,-1.72,.68,.99,1.76,.65],[0,-.09,.442,.748,1.69,.775],[0,-.27,.33,.97,1.96,.67],
 [0,-.711,.44,.62,1.53,.55],[0,-.21,.436,1.03,2.16,.704],[-1.25,-1.72,.5994,.683,1.76,.4485]
]
const V=(...p)=>new T.Vector3(...p)
const profile=[[-1,.52,.46],[-.68,.94,.91],[-.32,1,1],[0,.96,.91],[.46,.76,.62],[.85,.45,.27],[1,.15,.07]]
const pow=x=>sign(x)*abs(x)**.85
export function outfit(model,id){
 const batches=new Map()
 const metal=(c,r=.32,m=.76)=>new T.MeshStandardMaterial({color:c,metalness:m,roughness:r})
 const charcoal=metal(0x1c2330,.39,.5),steel=metal(0x8995a3),brass=metal(0xb68049)
 const accent=metal([0xfc651b,0xedeeef,0x1ebdea,0xec932a,0xba8857,0xf2851b][id],.31,.45)
 const nav=new T.MeshBasicMaterial({color:new T.Color([0xff6124,0xff3011,0x29e7ff,0xff910f,0x91f8ff,0xff7c29][id]).multiplyScalar(3.1)})
 function add(m,g){if(!batches.has(m))batches.set(m,[]);batches.get(m).push(g)}
 function box(m,x,y,z,w,h,d,rx=0,ry=0,rz=0){
  add(m,new T.BoxGeometry(w,h,d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z))
 }
 function pipe(m,r,pts){
  const path=new T.CatmullRomCurve3(pts.map(pt=>V(...pt)))
  add(m,new T.TubeGeometry(path,Math.max(7,pts.length*2),r,6,false))
 }
 // Frames trace the same non-circular cross sections as the glass in yard.py.
 const [cx,cz,cy,w,l,h]=glassShape[id]
 const rib=([t,a,b],f,d=.016)=>[cx+(w*a+d)*pow(cos(f)),cy+(h*b+d)*pow(sin(f)),cz-l*t]
 for(const n of id===4?[1]:id===0||id===5?[1,4]:[2]){
  const points=Array.from({length:25},(_,i)=>rib(profile[n],i*PI/24))
  pipe(id===4?accent:charcoal,id===1?.068:.044,points)
  pipe(id===4?brass:steel,.012,points.map(([x,y,z])=>[x,y,z+.047]))
 }
 for(const side of [-1,1]){
  const q=side<0?PI:0
  pipe(id===4?brass:charcoal,.037,profile.map(p=>rib(p,q+side*.09)))
  if(id===0||id===5){
   // Titanium tank rack, cable raceway and insulated couplings.
   const f=id===5,center=f?.52:0,lead=f?1.04:0
   for(let n=0;n<2;n++){
    const sign=n?1:-1
    const path=[[cx+side*.6,.42*sign,-.12],[center+side*.54,.735*sign,.48],[center+side*.55,.76*sign,2.86],[lead+side*.53,.64*sign,3.46]]
    pipe(charcoal,.082,path)
    pipe(brass,.032,path.map(([x,y,z])=>[x,y+.072*sign,z]))
    for(let j=0;j<5;j++)box(steel,center+side*.55,.754*sign,.68+j*.498,.19,.174,.079)
    if(!f){
     const y=sign*.46,x=side*.86
     pipe(steel,.027,[[x,y,3.11],[x,y,3.24],[x*.73,y*.76,3.49]])
     for(let j=0;j<5;j++){
      const z=.67+.49*j,rad=.402*Math.sqrt(1-((z-1.66)/1.48)**2)
      add(j%2?charcoal:brass,new T.TorusGeometry(rad,.025,6,24).translate(x,y,z))
     }
     box(charcoal,x,y,3.115,.213,.217,.089)
     box(nav,x,y,3.169,.119,.077,.048)
    }
   }
   if(f){
    const x=side*1.83
    box(charcoal,x,-.056,1.577,2.58,.121,.14,0,-side*.318,-side*.09)
    for(const end of [-1,1])box(charcoal,x,.054,1.594+end*1.013,2.44,.124,.116,0,-side*.318,-side*.1)
    for(let j=0;j<12;j++)box(steel,x,-.03+j*.001, .71+j*.16,2.253,.025,.025,0,-side*.317,-side*.101)
    box(steel,side*2.902,-.101,1.942,.094,.146,2.12)
    box(nav,side*2.902,-.101,3.01,.11,.077,.05)
   }
   for(let j=0;j<4;j++){
    box(charcoal,center+side*.28,.813,.47+.82*j,.52,.11,.765)
    for(let n=0;n<6;n++)box(n===5?accent:steel,center+side*.291,.87,.213+.82*j+.089*n,.438,.028,.035,.24)
   }
   box(charcoal,cx+side*.374,.093,.222,.34,.44,.157)
   box(nav,cx+side*.374,.093,.301,.272,.057,.064)

   pipe(steel,.038,profile.slice(1).map(p=>rib(p,q+side*.94)))
   const k=id?.69:1
   for(let j=0;j<3;j++)box(j===2?accent:charcoal,cx+side*1.31*k,.07*k,-.05-j*.083,.07,.49*k,.061)
   box(steel,cx+.31*side,-.3,-3.68,.133,.154,.246)
   box(nav,cx+.31*side,-.28,-3.811,.077,.089,.025)
  }
  if(id===1){
   box(charcoal,side*2.43,-.19,-1.861,.488,.245,.077)
   for(let i=0;i<4;i++)box(steel,side*2.43,-.155-i*.04,-1.902,.408,.018,.015)
   box(nav,side*2.43,-.097,-1.914,.424,.026,.025)
   for(let j=0;j<6;j++){
    box(j===0?nav:steel,side*(1.135+j*.176),.109,2.061,.123,.053,.17,.1,side*.128)
   }
   box(charcoal,side*.56,.448,2.784,.62,.064,.161,.18)
   for(let j=0;j<5;j++)box(nav,side*(.336+j*.109),.483,2.815,.073,.039,.127,.18)
   pipe(steel,.022,[[.87*side,.145,.31],[1.42*side,.16,.62],[2.12*side,.21,1.24]])
   for(let j=0;j<3;j++)box(accent,side*2.438,.482,1.8+j*.069,.083,.032,.038)
  }
  if(id===2){
   for(let i=0;i<32;i++){
    const a=i*tau/32
    add(i%4===0?nav:charcoal,new T.BoxGeometry(.071,.165,.106).translate(0,.839,0).rotateZ(a-PI*.5).translate(side*2.08,.28,2.633-side*.22*cos(a)))
   }
   for(let i=0;i<18;i++){
    const f=i*tau/18
    for(const [m,r,s,t] of [[charcoal,1,.194,.44],[steel,1.14,.097,.24],[nav,.85,.031,.24]]){
     add(m,new T.BoxGeometry(.187,s,t).translate(0,r,0).rotateZ(f-PI*.5).translate(side*2.08,.28,2.33-side*.22*cos(f)))
    }
   }
  }
  if(id===3){
   for(let i=0;i<6;i++)box(i===5?accent:charcoal,side*.25,.521-i*.018,1.66+i*.17,.418,.063,.113,.26)
   box(charcoal,side*2.287,.138,2.457,.928,.102,.316,0,side*.086)
   for(let i=0;i<9;i++)box(nav,side*(1.98+i*.08),.151,2.651-i*.007,.053,.039,.085)
   pipe(accent,.029,[[1.72*side,.944,3.26],[1.76*side,1.328,3.405],[1.82*side,1.672,3.515]])
   for(let i=0;i<8;i++)box(steel,side*(1.92+.104*i),.242,1.50+i*.043,.06,.032,.68,0,side*.19)
   pipe(nav,.019,[[side*1.47,.56,2.43],[side*1.67,.93,2.96],[side*1.87,1.5,3.44]])
   for(let i=0;i<6;i++)box(i<5?charcoal:accent,side*(.87+i*.082),.18,-1.1+i*.083,.054,.042,.41,0,side*-.37)
  }
  if(id===4){
   pipe(accent,.025,[[.72*side,.09,-3.09],[1.25*side,.316,-1.77],[2.17*side,.52,.34],[2.8*side,.562,1.52],[3.13*side,.426,2.58],[2.97*side,.254,3.18]])
   for(let i=0;i<6;i++)box(brass,side*(1.22+.067*i),.503-i*.024,1.82+i*.117,.58,.07,.056,.2,-side*.13)
  }
 }
 for(const [x,y,z,r] of engines[id]){
  if(id===2&&abs(x)>1)continue
  for(let i=0;i<20;i++){
   const a=i*tau/20
   for(const [m,ry,rz,b,d] of [[i%2?steel:charcoal,1.049,-.585,.263,.73],[brass,1.12,-.54,.057,.45],[charcoal,.715,.132,.204,.24],[i%4===0?nav:steel,.773,.275,.086,.05]]){
    add(m,new T.BoxGeometry(r*b,.111*r,d*r).translate(0,r*ry,r*rz).rotateZ(a).translate(x,y,z))
   }
  }
 }
 for(const [material,parts] of batches){
  const obj=new T.Mesh(mergeGeometries(parts),material);obj.name='Flight hardware';model.add(obj)
  parts.forEach(p=>p.dispose())
 }
}

// One instanced ring of hinged titanium petals per conventional engine.
// The linkage follows commanded thrust with a short actuator delay.
export function nozzleActuators(parent,id){
 const drives=engines[id].filter(([x])=>id!==2||abs(x)<1)
 const count=20,obj=new T.Object3D(),group=new T.InstancedMesh(
  new T.BoxGeometry(1,1,1).translate(0,0,.5),
  new T.MeshStandardMaterial({metalness:.76,roughness:.38}),drives.length*count)
 group.instanceMatrix.setUsage(T.DynamicDrawUsage)
 group.frustumCulled=false
 parent.add(group)
 const openness=drives.map(()=>0)
 for(let j=0;j<group.count;j++)group.setColorAt(j,new T.Color(j%2?0x494e59:0xb9bbc3))
 function animate(g,dt){
  group.visible=!g?.wreck
  for(const [i,[x,y,z,r]] of drives.entries()){
   const lost=g&&lostMotor(g,x)
   const target=g?g.engineOutput*g.power*(g.boost?1:.72):0
   openness[i]+=((lost?0:target)-openness[i])*(1-Math.exp(-10*dt))
   for(let j=0;j<count;j++){
    const a=tau*j/count
    obj.position.set(x-.94*r*sin(a),y+.94*r*cos(a),z+.125*r)
    obj.rotation.set(.53-.70*openness[i],0,a,'ZXY')
    obj.scale.set(.281*r,.082*r,.62*r)
    if(lost)obj.scale.setScalar(0)
    obj.updateMatrix();group.setMatrixAt(i*count+j,obj.matrix)
   }
  }
  group.instanceMatrix.needsUpdate=true
 }
 animate(null,0)
 return animate
}
