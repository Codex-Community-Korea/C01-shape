import {lostMotor} from './damage.mjs'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {spin} from './flight.mjs'
const {sin,cos,PI}=Math,tau=PI*2
const metal=(color,metalness=.53,roughness=.37)=>new T.MeshStandardMaterial({color,metalness,roughness})
const led=(color,k=3)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(k)})
function mesh(parent,geo,m,x,y,z){
 const o=new T.Mesh(geo,m);o.position.set(x,y,z);parent.add(o);return o
}
export function port(scene,g,glow,raster){
 const body=new T.Group()
 body.position.z=-560;scene.add(body);g.port=body
 const latch=new T.Group();scene.add(latch);latch.position.z=-533
 g.gates.push(latch)
 const silver=metal(0x9da8ae,.73),paint=metal(0xe6e2d8,.26),panel=metal(0x172235),black=metal(0x080f17,.21),brass=metal(0xdc6e26,.64)
 const cyan=led(0x4cdaff,3.7),amber=led(0xff6415,4.8),white=led(0xffe2ba,2.6)
 const groups=new Map()
 function put(m,geo){if(!groups.has(m))groups.set(m,[]);groups.get(m).push(geo)}
 function box(m,d,w,h,thick,a,z,c=0,tilt=0){
  put(m,new T.BoxGeometry(w,h,thick).rotateZ(tilt).translate(d,c,z).rotateZ(a))
 }
 function hoop(r,w,z,m,arc=tau,angle=0){
  put(m,new T.TorusGeometry(r,w,8,Math.max(8,Math.ceil(174*arc/tau)),arc).rotateZ(angle).translate(0,0,z))
 }
 for(const [r,w,z,m] of [[112,7,0,panel],[118,2.8,-6,silver],[119,1.2,6,paint],[123,.5,4,silver],[102,1.4,2,silver],[99,.23,5,cyan],[73,3.1,0,panel],[69,.8,1,silver],[77,.75,-3,brass],[27,4,-6,silver],[26,2,11,paint],[21,1.4,20,silver],[19,.34,23,cyan],[23,1,24,panel]])hoop(r,w,z,m)
 for(let i=0;i<96;i++){
  const a=tau*i/96
  const j=i%8
  box(j===2||j===5?brass:paint,111,11.6,6.6,14,a,0)
  box(panel,112,7.8,5.9,1,a,7.5)
  box(silver,116,2.2,6.5,2,a,7.4)
  box(silver,121,.7,8,.81,a,5,0,i%2?.56:-.56)
  box(black,105,2,6.45,4,a,3)
  box(j%3?white:cyan,108.4,.65,5.2,.37,a,8.2)
  for(let u=0;u<5;u++)box((u+i)%4===0?panel:white,112.1,1.1,.54,.28,a,8.1,u-2)
  box(i%4===0?brass:silver,73,5.6,4.45,7,a,0)
  box(panel,73,4.1,3.8,.6,a,3.6)
  if(i%2===0)box(white,75,.31,3.6,.5,a,4)
  if(!j){
   box(black,117,17,8.4,22,a,0)
   box(paint,119,11.6,7.9,2,a,11.2)
   box(amber,124,1.2,6,1,a,12.35)
   box(silver,129,10,.35,.35,a,5)
   glow(body,124*cos(a),124*sin(a),13,0xff590e,18,1.2)
  }
 }
 for(let i=0;i<6;i++){
  const a=i*tau/6
  box(panel,63,78,7.2,6,a,0)
  for(const s of [-1,1]){
   box(silver,63,78,.85,3,a,3,s*5)
   box(brass,57,53,.6,.94,a,4,s*3)
   box(paint,63,77,.9,.91,a,-3,s*4)
   for(let j=0;j<14;j++)box(silver,30+5*j,.6,6.9,.94,a,4.2,s*2.4,j%2?.77:-.77)
  }
  for(let j=0;j<7;j++)box(white,36+j*9,4,.37,.38,a,4.6)
  box(paint,92,14,12,11,a,0)
  box(panel,92,10,10,1,a,5.7)
  for(let k=0;k<6;k++)box(silver,88+1.5*k,.69,9,.8,a,6.4)
  hoop(77,.25,3,amber,.14,a+.08)
 }
 for(let i=0;i<36;i++){
  const a=i*tau/36
  box(i%3===0?brass:paint,24,7,3.85,33,a,4.6)
  box(panel,24,4.5,3.1,2,a,21.7)
  box(silver,25,2,2.7,2,a,23)
  box(i%3?white:cyan,22,1.12,1.65,.5,a,23.6)
  box(panel,18,1.8,3.4,29,a,7.7)
  if(i%3===0)box(cyan,17,.42,.46,17,a,10)
  box(black,29,3,3.3,16,a,1)
 }
 mesh(body,new T.CircleGeometry(22,96),black,0,0,-6)
 for(let i=0;i<7;i++)hoop(17-i*1.54,.18,-4+i*.23,i%2?silver:cyan)
 for(const s of [-1,1]){
  box(amber,14,7,.96,.65,s===1?0:PI,24)
  box(paint,16,6,2,1,s===1?0:PI,23)
  glow(body,s*15,0,25,0xff7b29,9,1.7)
 }
 for(const [m,geos] of groups){mesh(body,mergeGeometries(geos),m,0,0,0);geos.forEach(o=>o.dispose())}
 const stencil=raster(1024,144,c=>{
  c.fillStyle='#151f2a';c.fillRect(0,0,1024,144)
  c.fillStyle='#dce7ec';c.font='95px grid';c.fillText('MERIDIAN    /    PORT  07',48,106)
  c.fillStyle='#ff7337';c.fillRect(920,16,70,112)
 })
 for(const s of [-1,1]){
  const badge=mesh(body,new T.PlaneGeometry(31,4.4),new T.MeshBasicMaterial({map:stencil}),0,s*110,13)
  if(s<0)badge.rotation.z=PI
 }
 const light=new T.PointLight(0x6cdfff,380,86,1.45);body.add(light);light.position.z=34
 body.rotation.z=spin(0)
}
export function jets3D(rig,g,glow,ix){
 const x=[1.14,2.43,1.63,1.29,2.35,1.19][ix]
 const y=[.23,.07,.14,.02,.07,.14][ix],z=[-1.45,.35,-.77,.04,.02,-.55][ix]
 const lights=[]
 const nozzle=metal(0x1b2229)
 const jet=new T.ConeGeometry(.174,1.45,12,1,true).translate(0,.725,0)
 const t=new T.Vector3(0,1,0)
 for(const s of [-1,1]){
  for(const d of [[0,0,-1],[s,0,0],[0,1,0],[0,-1,0]]){
   const a=new T.Vector3(...d)
   const pair=new T.Group();rig.add(pair)
   pair.position.set(s*x,y,z).addScaledVector(a,d[2]!==0?1.57:.43)
   pair.quaternion.setFromUnitVectors(t,a)
   mesh(pair,new T.CylinderGeometry(.078,.107,.087,12),nozzle,0,0,0)
   const mist=new T.MeshBasicMaterial({color:0x92dfff,transparent:true,opacity:.28,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
   const cone=mesh(pair,jet,mist,0,.05,0)
   const flare=glow(pair,0,.2,0,0x73d5ff,1.8,2)
   lights.push({cone,flare,s,a})
  }
 }
 return ()=>{
  for(const {cone,flare,s,a} of lights){
   cone.parent.visible=!g.wreck&&!lostMotor(g,s*x)
   const thrust=a.z?(g.reverse||g.brake&&g.speed>1||g.flip&&s*g.rates.y>0):a.x?g.strafe*s<0||absYaw(g,s):a.y*(g.lift+g.rates.x)<-.03
   cone.visible=flare.visible=!!thrust&&!g.docked
   cone.scale.y=.69+.18*sin(g.time*53+s)
   flare.scale.setScalar(1.52+.3*cos(g.time*50))
  }
 }
}
function absYaw(g,s){return g.flip?sin(g.flip.t*PI)>.1:g.rates.y*s>.32}
