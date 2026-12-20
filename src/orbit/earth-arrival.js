import * as T from 'three'
import {createEarthCity} from './earth-city.js'
import {makeEarthPort} from './earth-port.js'
import {makeEarthEntry} from './earth-entry.js'
import {ARRIVAL_TIME,arrivalAltitude,arrivalZ,entryTime,approachTime,approachHeight} from './earth-arrival-time.js'
export {ARRIVAL_TIME,arrivalAltitude}

const {sin,cos,min,max,exp,PI}=Math
const {smoothstep,clamp}=T.MathUtils

// Use the ship selected at launch. The display rig never owns the real
// vehicle's geometry or textures, nor its surface curvature shader.
export function createEarthArrival(rig,index){
 const scene=new T.Scene()
 const camera=new T.PerspectiveCamera(46,1,.06,5000)
 const ship=new T.Group(),portRoot=new T.Group(),hull=rig.clone()
 const resources=new Set()
 const own=r=>{resources.add(r);return r}
 const materials=new Map()
 function flightMaterial(mat){
  if(!materials.has(mat))materials.set(mat,own(mat.clone()))
  return materials.get(mat)
 }
 hull.position.set(0,0,0)
 hull.rotation.set(0,0,0)
 hull.scale.setScalar(1)
 hull.visible=true
 hull.traverse(o=>{
  if(o.isSprite||o.isLight){o.visible=false;return}
  if(!o.isMesh)return
  o.material=Array.isArray(o.material)?o.material.map(flightMaterial):flightMaterial(o.material)
 })
 const box=new T.Box3().setFromObject(hull,true)
 const size=box.getSize(new T.Vector3())
 const scale=min(5.8/max(.01,size.x),9.6/max(.01,size.z))
 hull.scale.setScalar(scale)
 box.getCenter(hull.position).multiplyScalar(-scale)
 const belly=size.y*scale/2
 const span=min(1.42,size.x*scale*.31),length=size.z*scale
 ship.add(hull)
 scene.add(ship,portRoot)
 scene.fog=new T.FogExp2(0xffd6ad,.0021)
 const port=makeEarthPort(portRoot),city=createEarthCity(portRoot),sky=makeEarthEntry(scene)
 const sun=new T.DirectionalLight(0xffd197,3.7),rim=new T.DirectionalLight(0xc2eeff,2.6)
 const fill=new T.HemisphereLight(0xe4f5ff,0xb49b96,1.6)
 sun.position.set(-4,3,-10)
 rim.position.set(5,3,4)
 scene.add(sun,rim,fill)
 const specular=new T.PointLight(0xffb064,0,12)
 specular.position.set(0,-.5,-4)
 ship.add(specular)
 function part(parent,geo,mat,x,y,z){
  const o=new T.Mesh(own(geo),own(mat))
  o.position.set(x,y,z)
  parent.add(o)
  return o
 }
 const steel=new T.MeshStandardMaterial({color:0x9ba3a5,metalness:.45,roughness:.36})
 const rubber=new T.MeshStandardMaterial({color:0x141a23,roughness:.9})
 const gear=[]
 for(const side of [-1,0,1]){
  const leg=new T.Group()
  leg.position.set(side*span,-belly+.31,side?length*.19:-length*.29)
  ship.add(leg)
  const legBar=part(leg,new T.CylinderGeometry(.09,.065,1,8),steel,0,-.44,0)
  const hub=new T.Group()
  leg.add(hub)
  for(const x of [-.099,.099]){
   part(hub,new T.CylinderGeometry(.23,.23,.168,20),rubber,x,0,0).rotation.z=PI/2
   part(hub,new T.CylinderGeometry(.135,.135,.18,16),steel,x,0,0).rotation.z=PI/2
  }
  gear.push({leg,hub,legBar})
 }
 // Contact shadow and the landing lights follow the gear down to the deck.
 const disk=own(new T.PlaneGeometry(1,1).rotateX(-PI/2))
 function pool(color,blend){
  const mat=new T.ShaderMaterial({
   uniforms:{tint:{value:new T.Color(color)},power:{value:1}},
   transparent:true,depthWrite:false,blending:blend,
   vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 v;uniform vec3 tint;uniform float power;void main(){float d=length(2.*v-1.);gl_FragColor=vec4(tint,power*(1.-smoothstep(.15,1.,d)));}'
  })
  return part(scene,disk,mat,0,.045,0)
 }
 const shadow=pool(0x080e19,T.NormalBlending)
 const lights=[pool(0xffd586,T.AdditiveBlending),pool(0xffd586,T.AdditiveBlending)]
 const nav=[-1,1].map((s,i)=>part(ship,new T.SphereGeometry(.069,8,6),
  new T.MeshBasicMaterial({color:i?0x74ffca:0xff5b48,toneMapped:false}),s*span,-belly+.14,length*.132))
 const p=new T.Vector3()
 function render(renderer,elapsed,aspect){
  const seconds=entryTime(clamp(elapsed,0,ARRIVAL_TIME)),t=approachTime(seconds),alt=approachHeight(t),z=arrivalZ(t)
  const contact=max(0,t-12),squat=.127*exp(-contact*5)*sin(contact*13)
  const bank=1-smoothstep(t,6,11.7),dock=smoothstep(t,15.3,17.2)
  const pitch=-.295*(1-smoothstep(t,4.8,11.8))+.065*smoothstep(t,10,11.7)*(1-smoothstep(t,11.8,12.4))
  ship.position.set(4.2*sin(t*.91)*bank,alt+belly+.73-squat,z)
  ship.rotation.set(pitch,.068*sin(.71*t)*bank,.32*sin(.89*t+.8)*bank,'YXZ')
  const deploy=smoothstep(t,7.5,9.35)
  for(const {leg,hub,legBar} of gear){
   leg.visible=deploy>0
   leg.rotation.x=(1-deploy)*-1.46
   const compression=.81-squat-leg.position.z*sin(pitch)*smoothstep(t,11.65,12)
   legBar.scale.y=compression
   legBar.position.y=-compression/2
   hub.position.y=-compression
   hub.rotation.x=-z/.23
  }
  for(const lamp of nav)lamp.visible=t<18.7&&t%1.4<.23
  specular.intensity=95*smoothstep(seconds,1.35,3.55)*(1-smoothstep(seconds,5.4,7.25))
  specular.color.setRGB(1,.82-.69*smoothstep(seconds,2.2,4.6),.32+.49*smoothstep(seconds,2.6,4.1))
  shadow.position.z=z
  shadow.scale.set(6.5+alt*.33,1,1)
  shadow.scale.y=length*1.48+alt*.45
  shadow.material.uniforms.power.value=.83*exp(-alt*.21)
  lights.forEach((beam,i)=>{
   beam.position.set((i?1:-1)*span,.05,z-length*.5-2.5)
   beam.scale.set(2.8,9,1)
   beam.material.uniforms.power.value=.37*exp(-alt*.35)*(1-smoothstep(t,18,18.65))
  })
  // The final point of view is inside the open hatch, looking out.
  ship.visible=t<20
  portRoot.visible=seconds>=12
  if(portRoot.visible)city.update(t)
  sun.intensity=3.8-3.24*dock
  rim.intensity=2.2+1.15*dock
  fill.intensity=1.6+.38*dock
  scene.fog.density=.00142*smoothstep(seconds,11.8,12.5)+.00076*smoothstep(t,8,11)-.00168*dock
  camera.aspect=aspect
  const fit=max(1,1.41/aspect)
  const at=ship.position
  if(seconds<12){
   // Roll from a horizon shot into a steep over-the-wing view. The hull
   // stays below the destination so the shoreline remains legible.
   const u=smoothstep(seconds,.95,10.9)
   const pitch=.15+.84*u,dist=(15.6+u*6.2)*fit
   camera.fov=48
   camera.position.copy(at).add(p.set(0,sin(pitch)*dist,cos(pitch)*dist))
   // A shallow bank keeps the horizon moving during the plasma pass.
   camera.rotation.set(-pitch+.088+.055*u,0,.109*sin(.56*seconds),'YXZ')
  }else if(t<7.85){
   const u=smoothstep(t,3,7.85)
   camera.fov=50
   camera.position.copy(at).add(p.set(-.8+3.6*sin(u*PI),14.8-9.5*u,13.2).multiplyScalar(fit))
   camera.lookAt(at.x+1.2,at.y+.66,at.z-3.4)
  }else if(t<10.65){
   const u=smoothstep(t,7.85,10.65)
   camera.fov=48
   camera.position.copy(at).add(p.set(2.9-5.6*u,6.3-3.1*u,13.7).multiplyScalar(fit))
   camera.lookAt(0,at.y-1+u*2.2,z-2)
  }else if(t<13.75){
   const u=smoothstep(t,10.65,13.75)
   camera.fov=40
   camera.position.set((12.4+3*cos(PI*u))*fit,1.12+alt*.76,z+(u-.47)*22*fit)
   camera.lookAt(0,at.y+.6,z)
  }else if(t<16.55){
   camera.fov=47
   camera.position.set(-4.1*fit,3.1,z+11.8*fit)
   camera.lookAt(0,at.y+1.45,z-1)
  }else if(t<20){
   const u=smoothstep(t,16.55,20)
   camera.fov=40
   camera.position.set((7.6-2.1*u)*min(1.7,fit),2.35+u*1.2,-30.8-min(10,(fit-1)*14))
   camera.lookAt(0,at.y+.72,z)
  }else{
   // From the hatch, at an adult's eye height. Keep hands clear of
   // both the canopy and the subtitle margin.
   const u=smoothstep(t,20,25),d=(4.55-1.01*u)*min(fit,1.88)
   camera.fov=37
   camera.position.set(5.37-.875*d,1.48+.13*u,-20.34+.484*d)
   camera.lookAt(5.37,1.23+.19*u,-20.34)
  }
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  if(portRoot.visible)port.update(t,camera)
  sky.update(t,ship,camera,seconds,elapsed)
  renderer.setRenderTarget(null)
  renderer.render(scene,camera)
 }
 function dispose(){
  city.dispose()
  port.dispose()
  sky.dispose()
  for(const item of resources)item.dispose()
  scene.clear()
 }
 return {render,dispose,prepareAtlas:sky.prepareAtlas}
}
