import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {line} from './circuits.mjs'
import {hullRadius} from './kite-barrier.mjs'
import {minerals} from './space-weather.js'

const {sin,cos,abs,max,min,PI}=Math
const V=(...args)=>new T.Vector3(...args)
const steel=0x819198,ivory=0xe4ddc9,carbon=0x273038,foil=0xc18b4d,orange=0xec702b
const hinge=9,tip=48,height=6,up=V(0,1,0)

// Bake all fixed parts of each articulated section into one draw.
function section(){
 const pieces=[]
 function add(geo,tint,x,y,z){
  geo.translate(x,y,z)
  const color=new T.Color(tint),n=geo.attributes.position.count
  const colors=new Float32Array(3*n)
  for(let i=0;i<n;i++)color.toArray(colors,i*3)
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  pieces.push(geo)
 }
 function box(tint,x,y,z,w,h,d,roll=0){
  add(new T.BoxGeometry(w,h,d).rotateZ(roll),tint,x,y,z)
 }
 return {box,add,finish:()=>mergeGeometries(pieces)}
}

function satelliteParts(){
 const bus=section()
 const drum=(color,top,base,h,y)=>bus.add(new T.CylinderGeometry(top,base,h,12),color,0,y,0)
 drum(foil,5.45,5.45,10,0)
 for(const y of [-4.85,-3.8,.45,4.8])drum(y===.45?orange:steel,5.61,5.61,.56,y)
 drum(carbon,3.8,4.6,1.7,-5.8)
 drum(steel,2.9,3.2,.6,-6.82)
 drum(carbon,2.6,2.65,.7,-6.85)
 // Dish, feed horn and three high-contrast struts above the gold insulation.
 drum(carbon,1.2,2,1.9,5.9)
 const dish=new T.LatheGeometry([[.05,-.36],[3.9,.5],[6,1.65],[5.9,1.94],[3.8,.77],[2,.22],[.05,0]].map(p=>new T.Vector2(...p)),24)
 bus.add(dish,ivory,0,6.5,0)
 drum(steel,.17,.17,4.3,8.4)
 drum(orange,.54,.37,.78,10.64)
 for(const side of [-1,1]){
  bus.box(steel,side*2.6,9.25,0,.14,5.35,.14,-side*1.93)
  bus.box(carbon,side*7,0,0,5,1.65,1.72)
  bus.box(steel,side*7,.28,.8,5,.34,.4)
  bus.box(orange,side*8.6,0,0,.87,2.4,2.2)
  bus.box(ivory,side*3.48,.28,3.82,2.2,7.65,1.47)
  for(let j=0;j<7;j++)bus.box(steel,side*3.48,j*.38-2.95,4.59,1.65,.17,.12)
 }
 bus.box(carbon,0,.25,5.28,4.8,5.9,.8)
 for(const [r,z,c] of [[2.04,5.96,steel],[1.79,6.28,carbon],[1.29,6.47,0x397489]]){
  bus.add(new T.CylinderGeometry(r,r,.41,16).rotateX(PI/2),c,0,.75,z)
 }
 const wing=section(),span=tip-hinge
 for(const y of [-height,height])wing.box(ivory,span/2,y,0,span,.32,.59)
 wing.box(steel,span/2,0,-.4,span,.81,.51)
 for(let i=0;i<=4;i++)wing.box(i===4?orange:ivory,i*span/4,0,0,.38,12,.76)
 // Unevenly weathered runs of cells. Exposed backing and a torn corner
 // interrupt the regular busbars, leaving the orange end spar intact.
 const cells=[0x244d79,0x305780,0x203854,0x38678c,0x203952,0x375376]
 for(let i=0;i<16;i++)for(let j=0;j<6;j++){
  const x=(i+.5)*span/16,y=(j-2.5)*1.94
  if(i+j>19)continue
  const burnt=(i===10&&j===4)||(i===11&&j===3)||i+j===19
  wing.box(burnt?carbon:cells[(i*17+j*7+i*j)%cells.length],x,y,0,2.34,1.84,.35)
  if(!burnt)wing.box(0x8ba9bb,x-.54,y,.19,.055,1.8,.04)
 }
 for(let i=0;i<4;i++)wing.box(foil,10.8+i*6,-3,-.58,.23,8.36,.24,.78)
 return {bus:bus.finish(),wing:wing.finish(),lamp:new T.SphereGeometry(.76,8,6),
  skin:new T.MeshStandardMaterial({vertexColors:true,metalness:.4,roughness:.42,emissive:0x0c1116})}
}

// Survey and escape share the same silhouette. Only the survey folds the
// starboard wing. The caller owns placement, scale and the mission clock.
export function makeSatellite(parts=satelliteParts()){
 const root=new T.Group(),light=new T.MeshBasicMaterial()
 root.name='Lost relay'
 root.add(new T.Mesh(parts.bus,parts.skin))
 function array(side){
  const panel=new T.Mesh(parts.wing,parts.skin)
  panel.position.x=side*hinge
  panel.scale.x=side
  const beacon=new T.Mesh(parts.lamp,light)
  beacon.position.x=tip-hinge
  panel.add(beacon);root.add(panel)
  return panel
 }
 array(-1)
 const right=array(1)
 root.userData.animate=(time,open=1)=>{
  right.rotation.y=(1-T.MathUtils.clamp(open,0,1))*1.52
  const phase=time%1.44
  const pulse=phase<.15||(phase>.27&&phase<.39)
  light.color.setRGB(pulse?10:1.45,pulse?2.8:.18,pulse?.45:.03)
 }
 const inverse=new T.Matrix4(),local=V()
 root.userData.contact=(position,radius)=>{
  root.updateWorldMatrix(true,false)
  const scale=local.setFromMatrixScale(root.matrixWorld).x
  if(!scale||local.setFromMatrixPosition(root.matrixWorld).distanceToSquared(position)>(51*scale+radius)**2)return null
  local.copy(position).applyMatrix4(inverse.copy(root.matrixWorld).invert())
  const hit=panelContact(local,radius/scale,right.rotation.y)
  if(hit){
   hit.normal.transformDirection(root.matrixWorld)
   hit.depth*=scale
  }
  return hit
 }
 root.userData.animate(0)
 return root
}

// Boxes in the relay's own coordinates. Check the actual thin arrays rather
// than filling the disk they sweep. The arms remain separate from the bus.
const volumes=[
 [0,0,0,5.45,6.5,5.45],[0,7.6,0,5.5,1,5.5],[0,.75,6,2,2,.68],
 [0,0,0,hinge,1,1],...[-1,1].map(side=>[side*(tip+hinge)/2,0,0,(tip-hinge)/2,height,.52])
]
function panelContact(local,radius,fold=0){
 let hit=null
 for(const [cx,cy,cz,w,h,d] of volumes){
  const folded=cx>hinge&&fold
  let x=local.x-cx,z=local.z-cz
  const y=local.y-cy
  if(folded){
   const dx=local.x-hinge
   x=dx*cos(fold)-local.z*sin(fold)-(cx-hinge)
   z=dx*sin(fold)+local.z*cos(fold)
  }
  const a=abs(x)-w,b=abs(y)-h,c=abs(z)-d
  const outside=max(a,b,c)
  if(outside>=radius)continue
  const n=V(Math.sign(x)*max(a,0),Math.sign(y)*max(b,0),Math.sign(z)*max(c,0))
  const gap=outside>0?n.length():outside
  if(gap>=radius||hit&&hit.depth>=radius-gap)continue
  if(gap>0)n.divideScalar(gap)
  else if(a===gap)n.set(Math.sign(x)||1,0,0)
  else if(b===gap)n.set(0,Math.sign(y)||1,0)
  else n.set(0,0,Math.sign(z)||1)
  if(folded)n.applyAxisAngle(up,fold)
  hit={normal:n,depth:radius-gap}
 }
 return hit
}

// The silhouette and contact surface sample the same chipped crust. Keep
// the radius close to the nominal sphere used by missile acquisition.
function crust(x,y,z){
 const split=abs(y+.27*x+.07*sin(z*11+x*4))
 return 1+.038*sin(4*x+3*z)*cos(7*y)+.035*cos(6*z-5*x)+.016*sin(y*17+x*8)-.065*max(0,1-split*8)
}
function fragment(detail){
 const geo=new T.IcosahedronGeometry(1,detail),p=geo.attributes.position
 const colors=new Float32Array(p.count*3),color=new T.Color()
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=crust(x,y,z)
  p.setXYZ(i,x*r,y*r,z*r)
  const seam=abs(y+.27*x+.07*sin(z*11+x*4))
  color.set(seam<.075?0xcc7039:0xb9aca0).multiplyScalar(.76+.19*sin(x*20+z*8)+.17*cos(y*34-x*6)).toArray(colors,i*3)
 }
 geo.setAttribute('color',new T.BufferAttribute(colors,3))
 geo.computeVertexNormals()
 return geo
}

function regolith(tex){
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,metalness:.08,
  emissive:0x180d08,map:tex?.('diff.jpg')??null,normalMap:tex?.('nor_gl.jpg',false)??null})
 if(!material.map)return material
 minerals(material,1)
 const prepare=material.onBeforeCompile
 material.customProgramCacheKey=()=>'orbital-fracture'
 material.onBeforeCompile=shader=>{
  prepare(shader)
  // Reveal the split on the unlit face, using the belt's existing rock map.
  shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   float fault=abs(crystal.y+.27*crystal.x+.07*sin(11.*crystal.z+4.*crystal.x)+.055*(ore-.45));
   float ember=(1.-smoothstep(.004,.033,fault))*smoothstep(.14,.54,ore);
   totalEmissiveRadiance+=vec3(.22,.27,.34)*rim*rim+vec3(1.65,.21,.027)*ember;
  `)
 }
 return material
}

// Time-parameterized orbits never track the ship. Slowing down changes which
// side of the path a train will occupy when it reaches the pilot.
function orbit(m,time,pos,velocity){
 const a=time*m.rate+m.phase
 pos.copy(m.origin)
 pos.x+=m.span*sin(a);pos.y+=5*cos(a);pos.z+=10*sin(a)
 if(velocity)velocity.set(m.span*cos(a),-5*sin(a),10*cos(a)).multiplyScalar(m.rate)
}

function trail(root,anchors){
 // Shreds of insulation and backing plates catch sunlight on the outer
 // side of each wreck, clear of the centerline.
 const bits=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({metalness:.58,roughness:.39}),112)
 const o=new T.Object3D(),color=new T.Color()
 for(let i=0;i<bits.count;i++){
  const anchor=anchors[i%anchors.length],side=i%2?1:-1
  o.position.copy(anchor)
  o.position.x+=side*(46+76*sin(2.36*i)**2)
  o.position.y+=74*cos(13*i)
  o.position.z+=55*sin(9*i)
  o.rotation.set(i*3.4,i*7.1,i*1.1)
  o.scale.set(.32+1.56*sin(i)**2,.18,.4+.8*cos(i*4)**2)
  o.updateMatrix()
  bits.setMatrixAt(i,o.matrix)
  bits.setColorAt(i,color.set([steel,foil,ivory,carbon,0x49638a][i%5]))
 }
 root.add(bits)
}

export function makeHigh(scene,g,tex){
 const root=new T.Group(),parts=satelliteParts()
 root.name='strata-high';root.visible=false
 scene.add(root)
 const relays=[[3595,-43,-7,.58],[4330,44,-7,-.67]].map(([s,x,y,rate],index)=>{
  const mesh=makeSatellite(parts)
  mesh.position.copy(line(1,s)).add(V(x,y,0))
  root.add(mesh)
  return {mesh,rate,tilt:index?-.18:.2,phase:index?2.14:.53}
 })
 trail(root,relays.map(a=>a.mesh.position))
 const targets=[[3845,0,8,66,.67,1],[3898,-15,5,67,.67,.51],[4080,-2,10,-74,.59,.8],
  [4125,-19,5,-74,.59,.26],[4540,-2,8,63,.77,2],[4583,-12,6,68,.77,1.49]]
  .map(([s,y,rad,span,rate,phase],index)=>({
   i:index+12,kind:'rock',rad,origin:line(1,s).add(V(0,y,0)),span,rate,phase,
   pos:V(),velocity:V(),destroyed:false,active:false
  }))
 ;(g.zoneTargets??=[]).push(...targets)
 const material=regolith(tex)
 const swarm=new T.InstancedMesh(fragment(3),material,targets.length)
 swarm.instanceMatrix.setUsage(T.DynamicDrawUsage)
 swarm.frustumCulled=false
 // Old positions of each train give a depth and direction cue before
 // crossing. These sub-meter chips vanish along with their parent.
 const flecks=new T.InstancedMesh(new T.IcosahedronGeometry(.48),new T.MeshStandardMaterial({
  color:0xc2afa2,roughness:.8,emissive:0x3f2415
 }),targets.length*7)
 flecks.instanceMatrix.setUsage(T.DynamicDrawUsage)
 flecks.frustumCulled=false
 const giant=new T.Mesh(fragment(20),material)
 giant.name='Fractured core'
 giant.position.copy(line(1,4875)).add(V(-106,6,0))
 giant.scale.setScalar(75)
 root.add(swarm,flecks,giant)

 const instance=new T.Object3D(),future=V(),offset=V(),inverse=new T.Quaternion(),angles=new T.Euler()
 function reset(){
  root.visible=false
  for(const m of targets){m.destroyed=false;m.active=false}
 }
 function update(dt,weight,s){
  root.visible=weight>0&&g.mission==='escape'
  if(!root.visible){
   for(const m of targets)m.active=false
   return
  }
  const active=weight>.5,t=g.time,radius=hullRadius(g),speed=-g.v.z
  const lead=2.3+.35*min(2,g.signalCount||0)
  for(const {mesh,rate,phase,tilt} of relays){
   const angle=phase+t*rate+(g.attempt||0)*.62
   mesh.rotation.set(tilt,.08,angle,'ZXY')
   mesh.userData.animate(t+phase)
   if(!active)continue
   const ahead=-mesh.position.z-s
   const eta=speed>0?ahead/speed:Infinity
   if(eta>0&&eta<lead){
    inverse.setFromEuler(angles.set(tilt,.08,angle+eta*rate,'ZXY')).invert()
    future.copy(g.p).addScaledVector(g.v,eta).sub(mesh.position).applyQuaternion(inverse)
    if(panelContact(future,13))g.warnZone?.('회전 전지판',eta,Math.sign(mesh.position.x-g.p.x))
   }
   if(abs(ahead)>18)continue
   const hit=mesh.userData.contact(g.p,radius)
   if(hit){
    offset.subVectors(g.p,mesh.position)
    g.zoneHit?.({...hit,kind:'metal',velocity:V(-offset.y*rate,offset.x*rate,0)})
   }
  }
  let count=0,chips=0
  for(const m of targets){
   m.active=active&&!m.destroyed&&abs(-m.origin.z-s)<750
   if(m.destroyed)continue
   orbit(m,t,m.pos,m.velocity)
   instance.position.copy(m.pos)
   instance.scale.setScalar(m.rad)
   instance.rotation.set(t*.41+m.i,t*.25,t*.21)
   instance.updateMatrix()
   if(m.active&&speed>0){
    let eta=(-m.pos.z-s)/speed
    if(eta>0&&eta<lead){
     orbit(m,t+eta,future)
     eta=(-future.z-s)/speed
     orbit(m,t+eta,future)
     if(eta>0&&eta<lead&&offset.copy(g.p).addScaledVector(g.v,eta).distanceTo(future)<m.rad+14)
      g.warnZone?.('횡단 파편',eta,Math.sign(m.pos.x-g.p.x))
    }
   }
   if(m.active&&abs(g.p.z-m.pos.z)<m.rad*1.1+radius)contact(instance,m)
   if(m.destroyed){m.active=false;continue}
   swarm.setMatrixAt(count++,instance.matrix)
   for(let j=0;j<7;j++){
    orbit(m,t-.22-j*.059,instance.position)
    instance.position.y+=sin(m.i+j*3.7)*(m.rad+j)
    instance.position.z+=cos(j*1.2)*m.rad
    instance.scale.setScalar(1-j*.09)
    instance.updateMatrix()
    flecks.setMatrixAt(chips++,instance.matrix)
   }
  }
  swarm.count=count
  swarm.instanceMatrix.needsUpdate=true
  flecks.count=chips
  flecks.instanceMatrix.needsUpdate=true
  // The core rotates slowly enough to read the split and has no escort
  // on its right. The entire centerline clears its maximum radius.
  giant.rotation.z=t*.056
  if(!active)return
  const eta=speed>0?(-giant.position.z-s)/speed:Infinity
  if(eta>0&&eta<lead+.8&&future.copy(g.p).addScaledVector(g.v,eta).distanceTo(giant.position)<145){
   const left=future.x<giant.position.x
   g.warnZone?.(left?'대형 파편 · 왼쪽 우회':'대형 파편 · 오른쪽 우회',eta,0)
  }
  if(abs(giant.position.z-g.p.z)<85)contact(giant)

  function contact(body,rock){
   const r=body.scale.x
   offset.subVectors(g.p,body.position)
   const distance=offset.length()
   if(distance>r*1.1+radius)return
   const n=distance?offset.clone().divideScalar(distance):V(0,0,1)
   const p=future.copy(n).applyQuaternion(inverse.copy(body.quaternion).invert())
   const depth=r*crust(p.x,p.y,p.z)+radius-distance
   if(depth>0)g.zoneHit?.({normal:n,depth,kind:'rock',velocity:rock?.velocity||V(-.056*offset.y,.056*offset.x,0),rock})
  }
 }
 return {update,reset}
}
