import {geological,outcrops} from './geology.js'
import {avenue} from './avenue.js'
import * as T from 'three'
import {section,line,vents,eruption} from './circuits.mjs'
const {sin,cos,PI,abs,max,min}=Math
const V=(...p)=>new T.Vector3(...p)
const solid=(c,m=.34,r=.55)=>new T.MeshStandardMaterial({color:c,metalness:m,roughness:r})
const lit=(c,k=1)=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k)})
function batch(scene,geom=new T.BoxGeometry()){
 const mats=new Map(),o=new T.Object3D()
 return {
  put(m,x,y,z,w,h,d,rx=0,ry=0,rz=0){
   if(!mats.has(m))mats.set(m,[])
   o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.scale.set(w,h,d);o.updateMatrix()
   mats.get(m).push(o.matrix.clone())
  },
  end(){for(const [m,instances] of mats){
   const mesh=new T.InstancedMesh(geom,m,instances.length)
   instances.forEach((mx,i)=>mesh.setMatrixAt(i,mx));scene.add(mesh)
  }}
 }
}
export {city} from './lumen.js'
function surface(scene,mat,slices,steps,sample){
 const pos=[],uv=[],idx=[]
 for(let i=0;i<=slices;i++)for(let j=0;j<=steps;j++){
  const a=i*(steps+1)+j,b=a+steps+1
  const [x,y,z,u,v]=sample(i/slices,j/steps)
  pos.push(x,y,z);uv.push(u,v)
  if(i<slices&&j<steps)idx.push(a,b,a+1,b,b+1,a+1)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(idx);geo.computeVertexNormals()
 mat.side=T.DoubleSide;scene.add(new T.Mesh(geo,mat))
}
export function landscape(scene,g,tex,rand,glow){
 const k=g.route,ice=k===5,fire=k===7,urban=k===4
 const diffuse=tex('diff.jpg'),normal=tex('nor_gl.jpg',false)
 for(const t of [diffuse,normal]){
  if(t.wrapS===T.RepeatWrapping&&t.wrapT===T.RepeatWrapping)continue
  t.wrapS=t.wrapT=T.RepeatWrapping
  if(t.image)t.needsUpdate=true
 }
 const face=new T.MeshStandardMaterial({map:diffuse,normalMap:normal,normalScale:new T.Vector2(1.55,1.55),
  color:ice?0x6fcdfd:fire?0x635156:0xf9975f,emissive:ice?0x063555:fire?0x230300:0x30110a,roughness:ice?.47:.84,metalness:ice?.29:.085})
 if(!urban)geological(face,g,ice?'glacier':fire?'basalt':'sediment')
 face.metalness=ice?.09:.01;face.roughness=ice?.26:.94
 face.normalScale.setScalar(ice?.52:.92)
 if(ice){
  surface(scene,face,740,64,(a,b)=>{
   const z=a*6000-280,p=section(g,z),ang=2*PI*b
   const ridge=2+sin(ang*8+z*.045)*1.6+cos(13*ang-z*.052)*1.26+2*sin(ang*4-z*.016)
   return [p.x+(p.w+ridge)*cos(ang),p.y+(p.h+ridge)*sin(ang),-z,z/71,6*b]
  })
  const pale=lit(0x5beaff,2.7),crystal=solid(0x6dbeda,.18,.21)
  const shards=batch(scene,new T.CylinderGeometry(.22,1,1,6,2)),strips=batch(scene)
  for(let i=0;i<515;i++){
   const z=i*11,p=section(g,z),a=rand()*PI*2
   const ridge=2+sin(a*8+z*.045)*1.6+cos(13*a-z*.052)*1.26+2*sin(a*4-z*.016)
   const x=p.x+(p.w+ridge+2)*cos(a),y=p.y+(p.h+ridge+2)*sin(a)
   shards.put(crystal,x,y,-z,2+rand()*7,6+rand()*8,6,.14*sin(i),.37*cos(i),a+PI/2)
   if(i%6===0)strips.put(pale,x-cos(a)*3,y-sin(a)*3,-z,.67,1.5,17,0,0,a)
   if(i%9===0)glow(scene,x-cos(a)*4,y-sin(a)*4,-z,0x5ceeff,25,1.9)
  }
  strips.end();shards.end()
  return
 }
 const base=urban?avenue(g):geological(face.clone(),g,fire?'molten':'sand')
 if(!urban)base.normalScale.setScalar(fire?.84:.36)
 surface(scene,base,urban?430:640,urban?36:84,(a,b)=>{
  const z=a*6000-280,p=section(g,z)
  return [p.x+(b-.5)*2200,p.y-p.h+(urban?0:1.1*sin(z*.092+b*92)),-z,28*b,z/83]
 })
 if(urban)return
 const wall=(sign,z,b)=>{
  const p=section(g,z),limit=fire?149:215
  const y=b*(limit+p.h+15)-p.h-8
  const relief=3.5*sin(z*.046+3*b)+1.9*cos(z*.086-6*b)+1.6*sin(y*.24)+1.3*cos(y*.089)
  const x=p.w+max(0,y)*.12+relief+9*smoothEdge(b)+31*b**6
  const ridge=sin(z*.006+sign*3)+.4*cos(z*.037)
  return [p.x+sign*x,p.y+y+b**3*49*ridge,-z,z/91,y/87]
 }
 for(const sign of [-1,1])surface(scene,face,730,68,(a,b)=>wall(sign,a*6000-280,b))
 outcrops(scene,g,tex,wall)
 const buttes=batch(scene,new T.CylinderGeometry(.64,1,1,14,12))
 const stone=solid(fire?0x4a2d2c:0xb2593a,.09,.86);stone.map=diffuse
 stone.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 float n=instanceMatrix[3].z;
 transformed.xz*=.92+.18*sin(n+position.x*9.+position.z*8.)+.055*cos(position.y*45.+n)+.029*sin(position.y*94.+n);
 transformed.y+=.097*cos(n+position.z*3.1+position.x*3.);`)}
 for(let i=0;i<520;i++){
  const z=rand()*6000,p=section(g,z),r=30+rand()*89,h=199+rand()*345
  buttes.put(stone,p.x+(i%2?1:-1)*(p.w+r+24+rand()*610),p.y+h*.44-90,-z,r,h,r,0,rand(),0)
 }
 buttes.end()
}
function smoothEdge(x){return T.MathUtils.smoothstep(x,.46,.54)+T.MathUtils.smoothstep(x,.69,.75)}
export function geysers(scene,g,glow){
 for(const [i,z] of vents.entries()){
  if(g.free&&z<820)continue
  const p=line(g.route,z,g.free)
  const jet=new T.Group()
  scene.add(jet);jet.position.set(p.x+sin(i*31)*16,p.y-57,-z)
  const mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{t:{value:0}},vertexShader:`varying vec2 st;uniform float t;void main(){
    st=uv; vec3 p=position;p.xz*=1.+.13*sin(p.y*31.+uv.x*18.-t*7.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
   fragmentShader:`varying vec2 st;uniform float t;void main(){
    float n=.5+.27*sin(st.x*75.+st.y*16.-t*3.)+.22*cos(183.*st.x-st.y*47.+t*21.);
    gl_FragColor=vec4(5.,.16+n*n*1.5,.018,smoothstep(st.y-.09,st.y+.16,n));}`})
  const cone=new T.Mesh(new T.CylinderGeometry(9,20,1,32,20,true).translate(0,.5,0),mat)
  jet.add(cone)
  const light=glow(jet,0,8,0,0xff420c,135,2)
  const rim=new T.Mesh(new T.TorusGeometry(22,1,8,48),lit(0xff7f16,5))
  jet.add(rim);rim.rotation.x=PI/2;rim.position.y=3
  g.animate.push(()=>{
   const t=g.time,e=eruption(i,t)
   cone.scale.y=1+e.fire*177;mat.uniforms.t.value=t+i
   light.position.y=e.fire*67+6;light.scale.setScalar(50+e.fire*160+(e.warning?40:0))
   rim.visible=e.warning||e.fire>.1;rim.scale.setScalar(e.warning?1.24+.19*sin(t*24):1)
  })
 }
}
