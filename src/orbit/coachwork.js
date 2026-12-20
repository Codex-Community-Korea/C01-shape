import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Shell sections are specified in metres [station, centre, height,
// half-width, half-height]. Offset rail pairs stay in the local hull frame,
// so damaged nacelles detach with the rest of the supporting wing.
export function coachwork(model,id){
 const metal=(color,m=.61,r=.35)=>new T.MeshStandardMaterial({color,metalness:m,roughness:r})
 const paint=metal([0xf8efe0,0xb10a17,0x5d1db9,0x515969,0xffebce,0xcac024][id],.56,.32)
 const trim=metal([0xf56825,0xf1f4ed,0x55d6e9,0xc28333,0xc48a4d,0xed7818][id])
 const gun=metal(0x38414f,.79,.37),rubber=metal(0x0b111c,.24,.52),alloy=metal(0x99a5b0,.87,.29)
 const lamp=new T.MeshBasicMaterial({color:new T.Color([0x8eeaff,0xff4123,0x8fefff,0xf69a29,0xffffff,0xffb04f][id]).multiplyScalar(3.8)})
 const batches=new Map()
 function add(m,geo){
  if(!batches.has(m))batches.set(m,[])
  batches.get(m).push(geo)
 }
 function pod(m,side,stations){
  const p=[],index=[],n=16
  for(const [z,x,y,w,h] of stations){
   for(let k=0;k<n;k++){
    const t=2*Math.PI*k/n
    const square=v=>Math.sign(v)*Math.abs(v)**.58
    p.push(side*x+w*square(Math.cos(t)),y+h*square(Math.sin(t)),z)
   }
  }
  for(let i=0;i<stations.length-1;i++)for(let k=0;k<n;k++){
   const a=i*n+k,b=i*n+(k+1)%n
   index.push(a,b,a+n,b,b+n,a+n)
  }
  for(let k=1;k<n-1;k++){
   const off=n*(stations.length-1)
   index.push(0,k+1,k,off,off+k,off+k+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setIndex(index);geo.computeVertexNormals()
  add(m,geo)
 }
 function channel(m,side,r,pts){
  const path=new T.CatmullRomCurve3(pts.map(([x,y,z])=>new T.Vector3(side*x,y,z)))
  add(m,new T.TubeGeometry(path,pts.length*5,r,8,false))
 }
 function inset(m,x,y,z,w,h,d,a=0){
  add(m,new T.BoxGeometry(w,h,d).rotateY(a).translate(x,y,z))
 }
 for(const s of [-1,1]){
  if(id===0){
   // Ceramic side saddles protect KITE's exposed tanks.
   pod(gun,s,[[-.46,1.1,.04,.11,.1],[.18,1.33,.01,.24,.24],[2.95,1.34,.01,.18,.22],[3.72,1.11,-.13,.115,.14]])
   pod(paint,s,[[-.35,1.18,.055,.12,.09],[.23,1.445,.015,.156,.222],[2.26,1.46,.02,.118,.18],[3.28,1.29,.01,.104,.106]])
   for(let j=0;j<8;j++)inset(j===0?lamp:gun,s*1.594,.02,.36+j*.13,.043,.251,.048)
   channel(trim,s,.034,[[1.24,.17,-.42],[1.48,.24,.34],[1.45,.2,2.1],[1.24,.105,3.09]])
   inset(lamp,s*1.126,-.1,3.728,.17,.062,.046)
  }
  if(id===1){
   // VECTOR has staggered side intakes with separated leading edges.
   pod(gun,s,[[-1.96,2.42,-.165,.221,.093],[-1.12,2.443,-.064,.434,.226],[.27,2.438,-.043,.468,.311],[1.86,2.417,.01,.441,.273]])
   pod(paint,s,[[-1.54,2.65,-.039,.057,.064],[-.37,2.817,.019,.139,.208],[.66,2.912,.041,.136,.286],[2.09,2.821,.03,.117,.22],[2.94,2.664,.01,.046,.112]])
   channel(trim,s,.025,[[2.688,.04,-1.31],[2.884,.184,-.24],[2.986,.275,.64],[2.929,.195,2.03],[2.697,.104,2.81]])
   for(let j=0;j<7;j++)inset(j===6?lamp:rubber,s*3.031,.061,.49+j*.151,.051,.249,.059,-.16*s)
   pod(trim,s,[[.18,1.184,.168,.093,.022],[1.34,1.485,.23,.116,.059],[1.95,1.52,.17,.083,.043]])
  }
  if(id===2){
   // PHASE splits each prong into a flush outer fin and an inner ion guide.
   pod(gun,s,[[-3.78,1.24,-.244,.049,.044],[-1.52,2.05,-.041,.174,.175],[.39,2.418,.055,.192,.307],[1.39,2.374,.018,.153,.262],[2.2,2.177,.1,.116,.152]])
   pod(paint,s,[[-3.46,1.417,-.214,.043,.042],[-1.18,2.266,.012,.138,.11],[.49,2.571,.13,.145,.162],[1.65,2.464,.152,.101,.13]])
   channel(lamp,s,.017,[[1.417,-.187,-3.41],[2.323,.107,-1.19],[2.698,.18,.49],[2.543,.214,1.612]])
   for(let j=0;j<6;j++)inset(j===4?trim:gun,s*(2.49-.011*j),.31,.46+j*.114,.16,.043,.048,.21*s)
  }
  if(id===3){
   // TALON's swept wing root and sensor pods.
   pod(gun,s,[[-1.14,1.04,.092,.119,.063],[.02,1.394,.161,.306,.241],[1.07,1.56,.183,.255,.248],[2.42,1.655,.14,.151,.167]])
   pod(paint,s,[[-.34,1.394,.29,.105,.045],[.49,1.624,.348,.183,.126],[1.425,1.611,.301,.175,.116],[2.15,1.628,.246,.104,.052]])
   pod(rubber,s,[[.89,3.842,.059,.024,.032],[1.64,4.087,.048,.123,.127],[2.171,4.119,.061,.116,.098]])
   inset(lamp,s*4.121,.065,2.178,.147,.052,.019)
   for(let j=0;j<7;j++)inset(j===6?trim:rubber,s*1.628,.471-j*.008,.58+j*.109,.21,.021,.052,.11*s)
  }
  if(id===4){
   // AURELIA uses a continuous curved shoulder and a fine brass reveal.
   const shoulder=[[1.11,.26,-2.24],[1.865,.427,-.467],[2.475,.591,1.44],[2.747,.521,2.23],[2.78,.276,3.111]]
   channel(trim,s,.042,shoulder)
   channel(gun,s,.034,shoulder.map(([x,y,z])=>[x+.061,y-.006,z]))
   pod(paint,s,[[-1.64,1.492,.26,.059,.048],[-.417,1.957,.397,.221,.099],[1.35,2.607,.507,.275,.16],[2.46,2.97,.481,.186,.117],[3.04,2.873,.281,.093,.071]])
   for(let j=0;j<5;j++)inset(j===4?lamp:trim,s*(2.801+.026*j),.619-.006*j,1.711+.104*j,.241,.026,.039,.47*s)
  }
  if(id===5){
   // OFFSET's large engine has a separate heat sink and ceramic shoulder.
   const cx=1.04
   pod(gun,1,[[1.15,cx+s*.43,.161,.104,.135],[2.38,cx+s*.896,.32,.277,.332],[3.64,cx+s*1.121,.21,.166,.352],[4.135,cx+s*1.102,.14,.126,.269]])
   pod(paint,1,[[2.35,cx+s*.891,.282,.128,.146],[3.14,cx+s*1.147,.293,.156,.312],[3.88,cx+s*1.168,.259,.123,.265],[4.183,cx+s*1.117,.174,.086,.164]])
   channel(alloy,1,.047,[[cx+s*.71,.54,2.21],[cx+s*.85,.765,2.84],[cx+s*.912,.706,3.77]])
   for(let j=0;j<6;j++)inset(j===5?lamp:gun,cx+s*1.292,.276,3.12+j*.124,.055,.283,.05)
  }
 }
 // Pressure vessels, heat shields and folded radiators use the same local
 // reference frame as the cut planes. Batch them with the existing skins.
 const brass=metal(0xd5a052,.79,.32),porcelain=metal(0xd5d4c7,.38,.4)
 function band(material,x,y,z,r,t,arc=2*Math.PI,start=0){
  const geo=new T.TorusGeometry(r,t,8,48,arc).rotateZ(start).translate(x,y,z)
  add(material,geo)
 }
 function strut(material,r,a,b){
  const from=new T.Vector3(...a),to=new T.Vector3(...b)
  const axis=to.clone().sub(from),mid=from.lerp(to,.5)
  add(material,new T.CylinderGeometry(r,r,axis.length(),8)
   .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
   .translate(...mid.toArray()))
 }
 function vessel(x,y,z,r,length,coat){
  const half=length/2-r
  add(coat,new T.CapsuleGeometry(r,half*2,6,20).rotateX(Math.PI/2).translate(x,y,z))
  for(const t of [-1,-.68,.68,1])band(Math.abs(t)===1?alloy:gun,x,y,z+t*half,r,.044)
  strut(rubber,r*.33,[x,y,z-length/2-.10],[x,y,z-length/2+.14])
 }
 for(const side of [-1,1]){
  const x=n=>side*n
  if(id===0){
   // Short-range survey craft, lateral bobbins and a protected airlock.
   vessel(x(1.28),.38,1.32,.34,2.8,brass)
   for(let z of [.24,2.36])strut(alloy,.071,[x(.84),.76,z],[x(1.58),.33,z])
   channel(trim,side,.038,[[1.25,.4,-.17],[1.33,.74,.27],[1.34,.73,2.21],[.97,.44,3.22]])
  }else if(id===1){
   // VECTOR's twin red outriggers cradle exposed gold propellant bottles.
   // The bridge and cab remain below the pilot's forward sightline.
   vessel(x(2.37),.59,.67,.472,3.34,brass)
   pod(paint,side,[[-1.91,2.23,.18,.18,.19],[-1.48,2.32,.31,.45,.42],[-.94,2.36,.37,.57,.6],[-.61,2.38,.38,.56,.61]])
   pod(paint,side,[[1.61,2.39,.46,.57,.57],[1.88,2.39,.48,.59,.61],[2.43,2.43,.3,.53,.51],[2.94,2.43,.1,.39,.34]])
   for(const z of [-.53,1.51]){
    band(porcelain,x(2.37),.59,z,.515,.077)
    strut(gun,.12,[x(1.18),.095,z],[x(2.13),.66,z])
   }
   for(let i=0;i<5;i++){
    const z=-.51+i*.4
    strut(alloy,.031,[x(2.83),.39,z],[x(2.78),.98,z+.396])
    strut(gun,.036,[x(2.82),.98,z],[x(2.83),.39,z+.396])
   }
   channel(gun,side,.06,[[2.39,1.025,-.76],[2.38,1.142,-.32],[2.38,1.148,1.4],[2.38,1.024,1.84]])
   channel(lamp,side,.023,[[2.91,.54,-1.02],[2.95,.58,-.5],[2.95,.58,1.48],[2.91,.59,1.87]])
   for(const z of [2.74,2.88])band(alloy,x(2.43),.1,z,.43,.048)
  }else if(id===2){
   // Split ion stators around separate drive bells, interrupted at the spar.
   for(const z of [1.05,1.95]){
    const a=side===1?-2.29:.85
    band(paint,x(2.08),.28,z,1.02,.156,4.65,a)
    band(lamp,x(2.08),.28,z,1.18,.027,4.61,a+.02)
    for(let i=0;i<5;i++){
     const theta=a+i*1.155,c=Math.cos(theta),v=Math.sin(theta)
     strut(alloy,.048,[x(2.08)+.53*c,.28+.53*v,z],[x(2.08)+.96*c,.28+.96*v,z])
    }
   }
   vessel(x(2.91),.75,1.44,.14,1.4,trim)
  }else if(id===3){
   // TALON's swept tips have radiator stacks instead of upright tail fins.
   pod(gun,side,[[-1.71,3.07,.14,.06,.08],[-.55,3.52,.17,.19,.4],[.82,3.95,.14,.245,.49],[2.29,4.1,.1,.195,.27]])
   for(let j=0;j<6;j++){
    const z=-.51+.39*j
    strut(j===0||j===5?trim:paint,.073,[x(3.54+j*.09),.32,z],[x(3.23+j*.095),1.28+.18*Math.sin(j*.66),z+.31])
    strut(gun,.059,[x(3.6+j*.084),-.07,z],[x(3.42+j*.12),-.89,z+.15])
   }
   channel(trim,side,.07,[[3.23,1.28,-.2],[3.49,1.49,.78],[3.7,1.29,1.74]])
  }else if(id===4){
   // A continuous ceramic arch shelters the aft observation deck.
   for(const r of [2.32,2.59]){
    const points=[]
    for(let j=0;j<=12;j++){
     const a=j*Math.PI/24
     points.push([r*Math.cos(a),.11+1.53*Math.sin(a),2.77-1.89*Math.sin(a)])
    }
    channel(paint,side,.165,points)
    channel(brass,side,.037,points.map(([x,y,z])=>[x,y+.125,z+.12]))
   }
   for(let i=1;i<8;i++){
    const a=i*Math.PI/16
    strut(brass,.049,[x(2.32*Math.cos(a)),.11+1.53*Math.sin(a),2.77-1.89*Math.sin(a)],[x(2.59*Math.cos(a)),.11+1.53*Math.sin(a),2.77-1.89*Math.sin(a)])
   }
  }else{
   // OFFSET concentrates mass around one huge drive and a separate crew pod.
   for(const z of [2.53,3.57,3.84])band(z===3.57?trim:gun,1.04,0,z,1.33,.066,Math.PI,side<0?Math.PI:0)
   vessel(-1.43+side*.39,.5,1.82,.337,2.74,porcelain)
   strut(trim,.085,[-1.43+side*.39,.56,2.53],[.4,.65,3.14])
  }
 }
 for(const [m,items] of batches){
  for(const geo of items)geo.deleteAttribute('uv')
  const combined=mergeGeometries(items)
  const part=new T.Mesh(combined,m);part.name='Coachwork '+id;model.add(part)
  items.forEach(geo=>geo.dispose())
 }
}
