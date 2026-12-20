import {lostMotor} from './damage.mjs'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const {sin,cos,PI,abs,min,max,exp}=Math, tau=2*PI
const V=(...p)=>new T.Vector3(...p)
const damp=(a,b,rate,dt)=>a+(b-a)*(1-exp(-rate*dt))
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
function add(parent,item,x=0,y=0,z=0){
 parent.add(item);item.position.set(x,y,z);return item
}
const std=(color,m=.64,r=.31)=>new T.MeshStandardMaterial({color,metalness:m,roughness:r})
const light=(color,k)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(k)})
const part=(parent,geo,mat,...p)=>add(parent,new T.Mesh(geo,mat),...p)
const block=(g,m,x,y,z,w,h,d)=>part(g,new T.BoxGeometry(w,h,d),m,x,y,z)
function layers(parent){
 const groups=new Map()
 return {put(m,geo){if(!groups.has(m))groups.set(m,[]);groups.get(m).push(geo)},
 finish(){for(const [mat,geos] of groups){part(parent,mergeGeometries(geos),mat);geos.forEach(t=>t.dispose())}}}
}
// Machined nozzle housings, insulated feed lines and navigation lights.
export function hardware(model,ix,jets,raster){
 const alloy=std(0x8b939e,.86),titanium=std(0x3b3c41,.78,.36),ceramic=std(0x101720,.35,.4)
 const copper=std(0xcca373,.91),lamp=light(0xff2811,5.5),white=std(0xe3e5eb)
 const set=layers(model)
 for(const [x,y,z,r] of jets){
  if(ix===2&&abs(x)>1)continue
  const ring=(rad,depth,gauge,m)=>part(model,new T.TorusGeometry(rad*r,gauge*r,6,52),m,x,y,z+r*depth)
  ring(.99,-.03,.054,alloy);ring(.821,.02,.038,titanium);ring(.74,.01,.018,copper)
  for(let i=0;i<36;i++){
   let a=i*tau/36
   set.put(i%4===0?copper:titanium,new T.BoxGeometry(.14*r,.21*r,.39*r).translate(0,.922*r,-.072*r).rotateZ(a).translate(x,y,z))
   set.put(alloy,new T.BoxGeometry(.065*r,.072*r,.042*r).translate(0,.945*r,.136*r).rotateZ(a).translate(x,y,z))
  }
 }
 if(ix===1){
  for(const s of [-1,1]){
   for(let k=0;k<3;k++){
    const curve=new T.CatmullRomCurve3([[.63,.54,1.34],[.78,.51,1.92],[.77,.435,2.61],[.57,.41,2.82]].map(([x,y,z])=>V(s*(x+k*.065),y-k*.035,z)))
    set.put(k===0?copper:titanium,new T.TubeGeometry(curve,18,.028,8,false))
   }
   for(let i=0;i<10;i++){
    set.put(titanium,new T.BoxGeometry(.51,.033,.062).rotateX(-.35).translate(s*2.43,.487,.71+.081*i))
    set.put(ceramic,new T.BoxGeometry(.078,.035,.84).translate(s*(1.17+i*.103),.159,.96))
   }
   for(let i=0;i<6;i++)set.put(lamp,new T.BoxGeometry(.045,.042,.024).translate(s*(2.268+i*.064),.312,2.83))
   set.put(titanium,new T.BoxGeometry(.061,.106,1.27).rotateX(.4).translate(s*2.43,1.015,2.733))
   set.put(lamp,new T.BoxGeometry(.07,.025,.324).rotateX(.38).translate(s*2.43,1.244,3.11))
   set.put(white,new T.BoxGeometry(.478,.022,.088).rotateY(-s*.3).translate(s*1.97,.26,.702))
   set.put(ceramic,new T.BoxGeometry(.72,.096,.19).translate(s*1.58,.176,1.942))
   for(let j=0;j<4;j++)set.put(white,new T.BoxGeometry(.095,.016,.17).rotateY(-.38*s).translate(s*(1.34+j*.14),.231,1.942))
   const tag=raster(512,128,c=>{
    c.fillStyle='#1c2026';c.fillRect(0,0,512,128);c.fillStyle='#e6ebea';c.font='87px grid';c.fillText('VECTOR    //    27',20,96,468)
   })
   const badge=part(model,new T.PlaneGeometry(.93,.233),new T.MeshStandardMaterial({map:tag,side:T.DoubleSide,roughness:.41}),s*2.49,.90,2.819)
   badge.rotation.set(0,s*PI/2,.34*s,'YXZ')
  }
 }
 set.finish()
}
export {plume} from './exhaust.js'
export function setupScene(scene,g,halo,tex){
 const [sun,fill]=scene.children.filter(o=>o.isDirectionalLight)
 sun.position.copy(g.light);sun.color.set(0xffecd2);sun.intensity=7.1
 fill.position.set(-1,.35,.21);fill.color.set(0x99caff);fill.intensity=1.45
 scene.environmentIntensity=.31
 const gateLight=add(scene,new T.PointLight(0x8cefff,0,28,1.45))
 const kick=add(scene,new T.PointLight(0x579fff,0,8,1.6))
 g.fx={sun,gateLight,kick,roll:0,power:0,v:V(),timer:0}
 if(g.route===4){
  // Alternate facade spill lights. Let successive viaducts shadow the hull.
  const lamps=[0x48c6ff,0xff3373,0xffab56,0x54ffcd]
  const spill=add(scene,new T.PointLight(0x48c6ff,0,32,1.6))
  g.animate.push(()=>{
   const z=-g.p.z,side=sin(.037*z),district=Math.max(0,Math.min(3,Math.floor(z/1376)))
   const near=Math.round((z-277)/210),dz=z-(277+near*210)
   const shade=!g.free&&near>=0&&near<26&&near%3!==1?exp(-dz*dz/470):0
   g.fx.shade=shade
   spill.position.copy(g.p).add(V(side*10,5.3,cos(.037*z)*8))
   spill.color.set(lamps[district])
   spill.intensity=42+45*side*side+shade*72
  })
 }
 if(![0,1,3].includes(g.route))return
 // An irregular stream of icy glints follows the tilted ring plane.
 let seed=6783
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const positions=[],colours=[]
 for(let i=0;i<34000;i++){
  const x=rand()*5800-2900,y=.34*x+Math.pow(rand(),3)*(rand()-.5)*700+sin(x*.008)*28
  const z=rand()*10000-8000
  if(Math.abs(x)<250&&Math.abs(y)<200)continue
  positions.push(x,y,z)
  const a=rand()**4*1.4+.025;colours.push(.82*a,.92*a,a)
 }
 const stream=new T.BufferGeometry()
 stream.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 stream.setAttribute('color',new T.Float32BufferAttribute(colours,3))
 add(scene,new T.Points(stream,new T.PointsMaterial({size:2.3,transparent:true,opacity:.31,vertexColors:true,depthWrite:false,fog:false,blending:T.AdditiveBlending})))
 if(g.route===1){
  // A distant inclined debris stream. Keep a physical separation from the
  // local collision field and use a single low-poly draw call.
  const distant=std(0x9a8175,.03,.87)
  distant.fog=false;distant.map=tex('diff.jpg')
  const swarm=add(g.sky,new T.InstancedMesh(new T.IcosahedronGeometry(1,0),distant,2200))
  const body=new T.Object3D()
  for(let i=0;i<swarm.count;i++){
   const x=rand()*2.65-1.3,z=2900+rand()*3200
   const band=.19+.21*x-.08*x*x+.025*sin(14*x)
   const y=band+(rand()+rand()+rand()-1.5)*(.038+.102*(.5+.5*sin(x*18)))
   body.position.set(x*z,y*z,-z)
   const size=z*(.00085+.0057*rand()**4)
   body.scale.set(size,size*(.48+rand()*.4),size*.72)
   body.rotation.set(rand()*6,rand()*6,rand()*6)
   body.updateMatrix();swarm.setMatrixAt(i,body.matrix)
  }
  g.animate.push(()=>{swarm.rotation.z=.015*sin(g.time*.18);swarm.position.x=70*sin(g.time*.27)})
 }
 // Large outlying shards delineate the edge of the debris belt.
 const m=std(g.route===0?0x9dafc7:0x99806e,.14,.7)
 m.map=tex('diff.jpg');m.normalMap=tex('nor_gl.jpg',false);m.normalScale.set(1.7,1.7)
 const geo=new T.IcosahedronGeometry(1,7),a=geo.attributes.position
 for(let i=0;i<a.count;i++){
  const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
  const noise=1+.13*sin(x*7+z*2)*cos(y*5)+.063*sin(9*y+3*x)+.042*cos(z*11+y*11)
  a.setXYZ(i,x*noise,y*noise,z*noise)
 }
 geo.computeVertexNormals()
 const bulk=add(scene,new T.InstancedMesh(geo,m,49)),d=new T.Object3D()
 for(let i=0;i<49;i++){
  const side=i%2?1:-1,r=55+rand()*98
  d.scale.set(r,1.15*r,.77*r)
  d.position.set(side*(365+r+rand()*640),-225+.34*side*r+(rand()-.5)*650,-rand()*7100)
  g.rocks.push([d.position.clone(),r*.88]);d.rotation.set(rand()*6,rand()*6,rand()*6);d.updateMatrix();bulk.setMatrixAt(i,d.matrix)
 }
}
// Only a pilot inside the cabin at impact needs the canopy exit.
const cabinRise=2.33,cabinExit=2.79
export const inCabin=g=>g.mission==='survey'&&!!g.impact&&!g.impact.exterior&&g.impact.elapsed<cabinExit
const approach=new T.Quaternion().setFromEuler(new T.Euler(-.18,-.16,0,'YXZ'))
const aboveCanopy=V(0,11.8,1.28),pitchAxis=V(1,0,0)
const eye=V(),rotation=new T.Quaternion(),bank=new T.Quaternion()
// Farthest vertex from each rig pivot in metres, including nozzle hardware.
const shellRadius=[4.50,5.72,4.75,4.87,4.89,5.15]
function entryCamera(g,camera){
 const hit=g.impact,t=hit.elapsed
 if(hit.exterior){
  // Blend the boom in camera space. Even a view from the opposite side
  // orbits the hull without crossing through it or losing the ship.
  const u=smooth(t,.05,3.4)
  eye.subVectors(camera.position,g.p).applyQuaternion(rotation.copy(camera.quaternion).invert())
  camera.quaternion.slerp(hit.exterior.rotation,1-u)
  eye.lerp(hit.exterior.offset,1-u).applyQuaternion(camera.quaternion)
  camera.position.copy(g.p).add(eye)
  camera.fov=T.MathUtils.lerp(hit.entryFov,camera.fov,u)
  return
 }
 const out=smooth(t,2.70,3.20)
 if(out===1)return
 // Pass above the canopy before swinging aft. At the change of models
 // the exterior is below the frame, then rises into view from the bottom.
 const lift=smooth(t,cabinRise,cabinExit)
 const roll=hit.spin*(1-exp(-t*3))/3*(1-lift)
 rotation.copy(hit.orientation).slerp(approach,smooth(t,.08,2.3))
 rotation.multiply(bank.setFromAxisAngle(g.rollAxis,roll))
 // At 2.80 s the lower frustum plane clears 4.10 m. Over this camera
 // arc, a 0.1 radian pitch adjustment adds about 0.9 m of clearance.
 const ix=g.shipIndex??0
 let clearance=(shellRadius[ix]-4.10)/9
 if(ix===0){
  // The KITE's longer aft jets face away from the lower edge in forward
  // flight. Only its shorter bow needs to clear the lens in that pose.
  const alignment=eye.set(0,0,1).applyQuaternion(hit.orientation).z
  clearance*=1-smooth(alignment,.70,.80)
 }
 const halfFov=(hit.entryFov??68)*PI/360
 const pitch=halfFov-.81+clearance*(1-smooth(t,2.80,2.98))
 rotation.multiply(bank.setFromAxisAngle(pitchAxis,pitch*lift))
 eye.set(0,1.03,-.55).applyQuaternion(rotation).lerp(aboveCanopy,lift)
 camera.position.sub(g.p).lerp(eye,1-out).add(g.p)
 camera.quaternion.slerp(rotation,1-out)
 camera.fov=T.MathUtils.lerp(hit.entryFov??68,camera.fov,out)
}
export function flyCam(g,rig,pilot,flames,camera,dt,cp,post){
 const f=g.fx,t=g.time,p=g.p
 const exterior=g.impact?.exterior
 if(exterior&&!exterior.rotation){
  // Capture the last rendered C/V shot before overwriting either transform.
  exterior.rotation=camera.quaternion.clone()
  exterior.offset=camera.position.clone().sub(rig.position).applyQuaternion(rotation.copy(exterior.rotation).invert())
  if(exterior.offset.z<5){
   // A view toggle and the strike can share a tick, before any chase frame.
   exterior.rotation.copy(g.impact.orientation)
   exterior.offset.set(0,2.76,11.54)
  }
 }
 dt=min(dt,.084)
 const rushing=g.boost||(g.sling>0&&g.thrust>0)
 f.power=damp(f.power,rushing?1:0,rushing?6:3.5,dt)
 const heat=f.power,drift=g.speed/305,drive=g.power*(.45+drift*.36+heat*.35)
 const h=sin(t*93)*.45+sin(t*34)*.31+cos(t*72)*.24
 const bounce=(g.power*.004+heat*.024+g.hit*.08+g.turbulence*.035+g.plume*.048)*h
 rig.position.copy(p);rig.quaternion.copy(g.attitude)
 // Bank the airframe into the turn while keeping the chase horizon stable.
 const lean=(!cp&&!g.shot&&!g.free&&!g.wreck&&!g.flip)?g.bank*exp(-6*(g.impact?.elapsed||g.reentry||0)):0
 if(lean)rig.rotateZ(lean)
 for(const tail of flames){
  const x=tail.position.x,wing=x<0?g.damage.left:g.damage.right
  const power=g.engineOutput*(1-.30*wing*Math.min(1,Math.abs(x)/2))
  tail.visible=g.power>.025&&power>.11&&!lostMotor(g,x)
  tail.scale.set(.64+.36*power,.64+.36*power,.04+drive*power*(1.23+h*.026))
  tail.userData.drive.clock.value=t;tail.userData.drive.power.value=drive*power
 }
 const front=V(0,0,-1).applyQuaternion(g.attitude)
 const xaxis=V(1,0,0).applyQuaternion(g.attitude),yaxis=V(0,1,0).applyQuaternion(g.attitude)
 f.kick.position.copy(p).addScaledVector(front,-4.67).addScaledVector(yaxis,.23)
 f.kick.intensity=drive*5*g.engineOutput
 const gate=g.gates[Math.min(g.next,g.gates.length-1)].position
 const pass=exp(-Math.pow((p.z-gate.z)/14,2))*Math.max(0,1-Math.hypot(p.x-gate.x,p.y-gate.y)/62)
 f.gateLight.position.copy(p).addScaledVector(yaxis,5).addScaledVector(xaxis,-2)
 f.gateLight.intensity=pass*87+g.plume*239
 if(g.route===7)f.gateLight.color.set(0xff580d)
 f.sun.intensity=([7.1,6.3,5.9,7.1,1.35,2.2,6.1,3.4,4.8+g.lightning*9,4.7][g.route]+heat*.4)*(1-.24*pass)*(1-.6*(f.shade||0))
 const pos=camera.position.copy(p)
 const shot=g.shot||0
 if(g.impact){
  const {elapsed:age,orientation}=g.impact
  if(g.mission==='survey')g.impact.entryFov??=camera.fov
  const turn=exterior?1:smooth(age,.05,2.42),fall=exterior?1:smooth(age,.45,3.4)
  const offset=V(0,2.76,11.54).applyQuaternion(orientation)
  offset.lerp(V(7,6.8,14),turn).normalize().multiplyScalar(12+5*fall)
  pos.add(offset)
  camera.up.set(0,1,0).applyQuaternion(orientation).lerp(V(0,1,0),turn).normalize()
  camera.lookAt(p.clone().add(V(0,-.74*fall,0)))
  camera.fov=56+fall*6
  if(g.mission==='survey')entryCamera(g,camera)
 }else if(g.wreck){
  const age=1.8-g.wreck
  pos.addScaledVector(yaxis,3.1+age*3).addScaledVector(front,-12-age*7).addScaledVector(xaxis,age*4)
  camera.up.copy(yaxis);camera.lookAt(p);camera.fov=60
 }else if(!cp&&shot){
  const elapsed=t-g.cutAt
  const angle=shot===3?1.88*smooth(g.outro,0,2.8):shot===1?1.77*(1-smooth(elapsed,0,3.1))+.05:-1.07+.52*sin(elapsed*.96)
  const height=shot===3?2.85:shot===1?2.38+.41*sin(t*2):1.65
  pos.addScaledVector(xaxis,(shot===1?9:10.25)*sin(angle)).addScaledVector(yaxis,height)
  pos.addScaledVector(front,-cos(angle)*10.3)
  camera.up.copy(yaxis);camera.lookAt(p.clone().addScaledVector(front,shot===1?.25:1.4))
  camera.fov=(shot===3?52:shot===1?41:46)+3*heat
 }else{
  pos.addScaledVector(yaxis,(cp?1.03:2.76+heat*.33)+bounce)
  pos.addScaledVector(front,cp?.55:-11.54-drift*.81-heat*.98)
  if(!cp){
   pos.addScaledVector(xaxis,-g.steer*.48)
   pos.addScaledVector(yaxis,g.rates.x*.24)
  }
  camera.quaternion.copy(g.attitude)
  if(lean)camera.rotateZ(.14*lean)
  camera.rotateX(bounce*.033+.008*g.hit*sin(t*76))
  camera.rotateY(.005*g.hit*cos(t*71))
  camera.fov=(cp?67:54)+drift*5+heat*4.8
 }
 if(cp){
  pilot.rotation.set(-.018*heat+bounce*.08,-g.steer*.017,-g.steer*.042)
  pilot.position.set(g.steer*.013,-.015*heat+bounce*.24,-.013*heat)
  if(inCabin(g)){
   // Pull back along the sightline to the main dial before rising over
   // the arch. The roof passes the lower edge before the model swap.
   const age=g.impact.elapsed
   const pull=smooth(age,cabinRise,2.66)
   const rise=smooth(age,2.66,cabinExit+.02)
   pilot.position.y-=.06*pull+(1.02+1.6*Math.tan(camera.fov*PI/360))*rise
   pilot.position.z-=.125*pull+.155*rise
  }
 }
 g.contact.apply(rig,pilot,camera,cp,post.uniforms)
 // Flare projection needs only the eye. The renderer will update the cockpit
 // once, after the camera shot and animated hands have their final poses.
 camera.updateProjectionMatrix();camera.updateWorldMatrix(false,false)
 post.uniforms.rush.value=.35*drift+.56*heat
 post.uniforms.clock.value=t
 post.uniforms.flare.value=g.light.clone().multiplyScalar(44500).add(camera.position).project(camera)
 post.uniforms.sunPower.value=[3,4,5,7,8,9].includes(g.route)||front.dot(g.light)<.1?0:1
 post.uniforms.power.value=.99+pass*.12
}
export {cockpitFit,instrument} from './cockpit.js'
