import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {line} from './circuits.mjs'

const {PI,sin,cos,max}=Math
const {clamp,smoothstep}=T.MathUtils
const magnet=56
const stations=[1000,2580,3720]

// Only one station can be in view. The rotating pressure vessel sits inside
// a stable cross badge so the symbol stays legible throughout the approach.
function makeCapsule(scene){
 const root=new T.Group()
 root.name='Escape supply'
 scene.add(root)
 const shell=new T.Group()
 root.add(shell)
 const mint=0x56ffbc,white=0xf3fff9
 const paint=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false})
 function batch(parent,parts){
  const pieces=parts.map(([geo,color])=>{
   const rgb=new T.Color(color)
   const count=geo.attributes.position.count
   const colors=new T.BufferAttribute(new Float32Array(count*3),3)
   for(let i=0;i<count;i++)colors.setXYZ(i,rgb.r,rgb.g,rgb.b)
   geo.setAttribute('color',colors)
   return geo
  })
  const mesh=new T.Mesh(mergeGeometries(pieces),paint)
  parent.add(mesh)
  for(const geo of pieces)geo.dispose()
  return mesh
 }
 const drum=(r,h)=>new T.CylinderGeometry(r,r,h,16)
 const barrel=[[drum(3.45,7.8),0x13765e],[drum(3.57,6.9),0x29b987]]
 for(const side of [-1,1]){
  barrel.push([drum(3.85,1.08).translate(0,side*4.14,0),0x173349],
   [drum(3.92,.34).translate(0,side*4.12,0),mint],
   [new T.CylinderGeometry(2.85,3.63,.76,16).rotateX(side<0?PI:0).translate(0,side*4.97,0),0xb7ddd4])
 }
 for(let i=0;i<8;i++){
  const angle=i*PI/4
  barrel.push([new T.BoxGeometry(.4,7.32,.27).translate(0,0,3.55).rotateY(angle),0x246658],
   [new T.BoxGeometry(.22,.95,.32).translate(0,2.76,3.56).rotateY(angle),mint])
 }
 batch(shell,barrel)
 batch(root,[
  [new T.CylinderGeometry(3.83,3.83,.43,12).rotateX(PI/2).translate(0,0,3.68),mint],
  [new T.CylinderGeometry(3.43,3.43,.51,12).rotateX(PI/2).translate(0,0,3.7),0x05744f],
  [new T.BoxGeometry(1.63,5.41,.34).translate(0,0,4.08),white],
  [new T.BoxGeometry(5.41,1.63,.34).translate(0,0,4.1),white]
 ])
 const arcs=[]
 for(let i=0;i<3;i++){
  const phase=i*2*PI/3
  arcs.push([new T.TorusGeometry(7.4,.135,6,22,1.36).rotateZ(phase).toNonIndexed(),mint],
   [new T.OctahedronGeometry(.51).translate(7.4*cos(phase),7.4*sin(phase),0),white])
 }
 const ring=batch(root,arcs)
 const halo=new T.Mesh(new T.PlaneGeometry(21,21),new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{power:{value:0}},
  vertexShader:`
   varying vec2 coord;
   void main(){
    coord=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec2 coord;
   uniform float power;
   void main(){
    float r=length(coord);
    float bloom=exp(-abs(r-.38)*8.)+.34*exp(-abs(r-.7)*28.);
    gl_FragColor=vec4(.08,1.,.58,bloom*power);
    #include <colorspace_fragment>
   }`
 }))
 halo.position.z=4.4
 root.add(halo)
 root.visible=false
 return {root,shell,ring,halo}
}

export function createSupply(scene,g,onPickup){
 // Never register a pickup as a weapon target or a collision obstacle.
 const sites=stations.map((s,i)=>{
  const center=line(1,s)
  center.x+=i===1?-12:12
  center.y+=8
  return center
 })
 const {root,shell,ring,halo}=makeCapsule(scene)
 root.rotation.order='YXZ'
 const previous=new T.Vector3(),travel=new T.Vector3(),offset=new T.Vector3()
 let closed=0,running=false
 function draw(){
  root.visible=false
  if(!running)return
  for(let i=0;i<sites.length;i++){
   if(closed&(1<<i))continue
   const center=sites[i],ahead=g.p.z-center.z
   if(ahead<0||ahead>700)continue
   const phase=(g.time||0)*1.75+i*2.1
   const distance=g.p.distanceTo(center)
   const proximity=1-smoothstep(distance,magnet,135)
   root.visible=true
   root.position.copy(center)
   root.position.y+=sin(phase)*.82
   root.rotation.y=Math.atan2(g.p.x-center.x,ahead)
   root.rotation.x=-Math.atan2(g.p.y-center.y,Math.hypot(g.p.x-center.x,ahead))
   // Keep the close pass small enough to leave the reticle clear.
   root.scale.setScalar((.72+.98*smoothstep(distance,90,380))*(1-smoothstep(ahead,580,700)))
   shell.rotation.y=phase
   ring.rotation.z=-.76*phase
   ring.rotation.x=.22*cos(phase)
   ring.scale.setScalar(1+.055*sin(2*phase)+proximity*.14)
   halo.material.uniforms.power.value=.2+.06*sin(2*phase)+.12*proximity
   return
  }
 }
 function stop(){
  running=false
  root.visible=false
 }
 function reset(){
  closed=0
  running=true
  previous.copy(g.p)
  draw()
 }
 function step(dt){
  if(!running)return
  travel.subVectors(g.p,previous)
  const lengthSq=travel.lengthSq()
  // A lab seek is a discontinuity. For a physical step, sweep the full
  // segment so even a long frame at maximum boost cannot skip a capsule.
  const reach=8+max(600,g.speed||0)*dt
  const physical=dt>0&&lengthSq<=reach*reach&&travel.z<=0
  for(let i=0;i<sites.length;i++){
   const bit=1<<i
   if(closed&bit)continue
   const center=sites[i]
   if(physical&&previous.z>=center.z&&g.p.z-center.z<=magnet){
    offset.subVectors(center,previous)
    const u=lengthSq?clamp(offset.dot(travel)/lengthSq,0,1):0
    if(offset.addScaledVector(travel,-u).lengthSq()<=magnet*magnet){
     closed|=bit
     onPickup()
     continue
    }
   }
   // A missed or skipped station stays behind us, even after reversing.
   if(g.p.z<center.z)closed|=bit
  }
  previous.copy(g.p)
  draw()
 }
 function snapshot(){return {closed,running}}
 function restore(data){
  closed=data?.closed??0
  running=data?.running??true
  previous.copy(g.p)
  for(let i=0;i<sites.length;i++)if(g.p.z<sites[i].z)closed|=1<<i
  draw()
 }
 return {reset,step,stop,snapshot,restore}
}
