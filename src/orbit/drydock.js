import * as T from 'three'
import {impact} from './flight.mjs'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// A mothballed orbital foundry. Building the two dry docks out of separate
// pressure hulls leaves a navigable central slip all the way down the ship.
export function drydock(scene,g,raster,glow){
 if(g.route!==6)return
 const body=new T.Group()
 body.position.set(433,62,-1075)
 body.rotation.set(.025,-.045,-.26)
 scene.add(body)
 let seed=21107
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const tile=raster(1024,1024,c=>{
  c.fillStyle='#363b40';c.fillRect(0,0,1024,1024)
  for(let row=0;row<24;row++){
   let x=0
   const y=row*42.666
   while(x<1024){
    const w=30+Math.floor(rand()*10)*12
    const shade=153+Math.floor(rand()*75)
    c.fillStyle='rgb('+[shade,shade,shade].join()+')'
    c.fillRect(x+1,y+1,w-2,40)
    c.fillStyle='#f4f4ec';c.fillRect(x+1,y+1,w-2,1)
    c.fillStyle='#30373b'
    if(rand()<.34)for(let j=0;j<6;j++)c.fillRect(x+4+j*4,y+7,2,12)
    if(rand()<.31)c.fillRect(x+w-19,y+28,11,8)
    x+=w
   }
  }
  for(let i=0;i<6700;i++){
   c.fillStyle=i%2?'#11182022':'#eee9d619'
   c.fillRect(rand()*1024,rand()*1024,1,rand()**4*150)
  }
 })
 tile.wrapS=tile.wrapT=T.RepeatWrapping;tile.anisotropy=8
 const steel=new T.MeshStandardMaterial({map:tile,bumpMap:tile,bumpScale:.15,roughness:.61,metalness:.43})
 const accent=new T.MeshBasicMaterial()
 const blocks=[],lights=[],colliders=[]
 const o=new T.Object3D()
 function part(x,y,z,w,h,d,color,solid=false,tilt=0,lit=false){
  o.position.set(x,y,z);o.rotation.set(tilt,0,0);o.scale.set(w,h,d);o.updateMatrix()
  const c=new T.Color(color)
  if(lit)c.multiplyScalar(3.8)
  ;(lit?lights:blocks).push([o.matrix.clone(),c])
  if(solid)colliders.push({x,y,z,w:w/2+1.8,h:h/2+1.8,d:d/2+1.8})
 }
 const lamp=(x,y,z,w,h,d,color)=>part(x,y,z,w,h,d,color,false,0,true)
 const coal=0x334151,metal=0x97a4af,white=0xe2dfd5,oxide=0xbf5325
 // A beam connects the rails beneath the player-accessible transit slot.
 part(0,-82,0,240,34,1140,coal,true)
 for(let i=0;i<14;i++){
  const z=-528+i*80
  part(0,-62,z,118,8,74,metal,true)
  part(0,-56,z,42,4,54,coal)
  for(const s of [-1,1])lamp(s*32,-56,z,1.6,1.4,63,0x8fdfff)
 }
 const rings=[]
 for(const side of [-1,1]){
  const x=side*101
  part(x,0,0,86,134,1190,coal,true)
  for(let i=0;i<15;i++){
   const z=560-i*80,h=74+rand()*21
   part(x,3,z,96,h*2,71,i===3||i===11?oxide:white,true)
   part(x,0,z,110,43,76,coal,true)
   part(x,0,z,111,23,71,metal)
   part(x,0,z,112,11,65,coal)
   part(x,h+9,z,66,13,64,metal,true)
   for(const s of [-1,1]){
    for(let j=0;j<7;j++){
     const a=x+54*s,v=z-27+9*j
     part(a,33,v,9,20,5,metal)
     part(a,-36,v,9,26,4,coal)
     if(rand()>.26)lamp(x+56.5*s,1,v,1.5,2,6,i%4?0xffc687:0x83dbff)
    }
    part(x+46*s,48,z,7,6,65,oxide)
    lamp(x+49*s,-22,z,1.5,2,36,0x74c9ff)
   }
   for(let j=0;j<12;j++){
    const w=6+rand()*12,d=5+rand()*9
    part(x+rand()*56-28,h+16+rand()*4,z+rand()*53-26,w,6,d,rand()<.35?white:coal)
   }
  }
  for(const s of [-1,1]){
   const y=s*40
   part(x,y,602,92,72,49,coal,true)
   // Circular engine armour, staggered cooling vanes and exposed conduits.
   for(let j=0;j<40;j++){
    const a=Math.PI*j/20
    const r=36+((j+1)%5===0?3:0)
    for(const [size,depth,col] of [[8,11,metal],[5,17,coal],[2.8,18,j%5?metal:oxide]]){
     o.position.set(x+Math.cos(a)*r,y+Math.sin(a)*r,624)
     o.scale.set(size,4.7,depth);o.rotation.set(0,0,a);o.updateMatrix()
     blocks.push([o.matrix.clone(),new T.Color(col)])
    }
   }
   for(const sign of [-1,1]){
    part(x+42*sign,y,604,7,60,35,metal)
    for(let k=0;k<12;k++)part(x+42*sign,y-26+k*4.7,622,5,2,4,coal)
   }
   for(let j=0;j<5;j++){
    const r=32-j*4.5
    rings.push(new T.TorusGeometry(r,j===4?2:3.1,8,48).translate(x,y,630-j*.46))
   }
   for(let i=0;i<28;i++){
    const a=i*Math.PI/14
    lamp(x+33*Math.cos(a),y+33*Math.sin(a),632,2.4,2.4,1.3,0xff6827)
   }
   part(x,y,627,30,30,6,coal)
   glow(body,x,y,637,0xff5c1a,76,.42)
  }
  for(let i=0;i<14;i++){
   const z=520-i*80
   const height=i%4===2?60:47
   for(const s of [-1,1]){
    const face=x+s*49
    for(let j=0;j<4;j++)part(face,height+j*3,z,5,1.1,63,j%2?coal:metal)
    for(let j=0;j<6;j++)part(face,-62+j*4,z,6,2,41,metal)
    for(let j=0;j<9;j++){
     const pos=z+(j-4)*7
     if(rand()>.26)lamp(face+3*s,height+13,pos,.42,.91,3.6,rand()<.84?0xe6f3ff:0xffab55)
    }
    for(let j=0;j<2;j++)part(face+3*s,26,z+(2*j-1)*20,2.5,51,2.6,metal,(2*j-1)*.68)
   }
  }
  // Trusses across the roof have a clear 120 m vertical opening.
  for(let i=0;i<5;i++){
   const z=395-200*i
   part(x,109,z,47,72,29,metal,true)
   part(x,146,z,62,8,40,oxide,true)
   part(x,174,z,4,56,4,white,true)
   lamp(x,203,z,4,4,4,0xff2613)
   glow(body,x,204,z,0xff3411,32,1.25)
   if(side<0){
    part(0,134,z,210,17,24,coal,true)
    for(let k=-5;k<=5;k++){
     part(k*17,142,z,15,7,25,white)
     lamp(k*17,131,z+13,11,2,1,0x8feeff)
    }
   }
  }
 }
 const ringGeo=mergeGeometries(rings)
 rings.forEach(s=>s.dispose())
 body.add(new T.Mesh(ringGeo,new T.MeshStandardMaterial({color:0x798088,metalness:.68,roughness:.41})))
 for(const [list,mat] of [[blocks,steel],[lights,accent]]){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,list.length)
  list.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)})
  body.add(mesh)
 }
 const logo=raster(1024,288,c=>{
  c.fillStyle='#1b2833';c.fillRect(0,0,1024,288)
  c.fillStyle='#edede6';c.font='202px grid';c.fillText('KEPLER   71',33,200,870)
  c.fillStyle='#ff6734';c.fillRect(36,225,911,31)
  c.fillStyle='#192634'
  for(let i=0;i<12;i++)c.fillRect(680+i*22,225,10,31)
 })
 logo.anisotropy=8
 const badge=new T.Mesh(new T.PlaneGeometry(146,40),new T.MeshStandardMaterial({map:logo,roughness:.66}))
 badge.rotation.y=-Math.PI/2;badge.position.set(-150,55,304);body.add(badge)
 // Back the nameplate with a rigid attachment that also stops the pilot.
 const backing=new T.Mesh(new T.BoxGeometry(9,43,150),new T.MeshStandardMaterial({color:coal}))
 backing.position.set(-145,55,304);body.add(backing)
 colliders.push({x:-145,y:55,z:304,w:6.3,h:23.3,d:76.8})
 g.kepler=body
 g.startSlip=()=>{
  g.attitude.copy(body.quaternion)
  g.p.set(0,0,950).applyQuaternion(body.quaternion).add(body.position)
  g.msg='KEPLER 71  /  중앙 통로';g.flash=1.8
 }
 const local=new T.Vector3(),n=new T.Vector3(),inv=body.quaternion.clone().invert()
 g.inSlip=p=>{
  local.copy(p).sub(body.position).applyQuaternion(inv)
  return Math.abs(local.x)<170&&Math.abs(local.z)<985&&Math.abs(local.y)<165
 }
 const spill=new T.PointLight(0x6fcdff,0,85,1.55)
 scene.add(spill)
 g.animate.push(()=>{
  local.copy(g.p).sub(body.position).applyQuaternion(inv)
  const near=(1-T.MathUtils.smoothstep(Math.abs(local.x),29,81))*(1-T.MathUtils.smoothstep(Math.abs(local.y),52,112))*(1-T.MathUtils.smoothstep(Math.abs(local.z),550,623))
  const light=Math.pow(.5+.5*Math.cos(local.z*Math.PI/40),4)
  g.fx.shade=near*(.84-.42*light)
  spill.position.set(18*Math.sin(local.z*.038),11,5).applyQuaternion(body.quaternion).add(g.p)
  spill.intensity=near*(80+410*light)
 })
 g.structureContact=()=>{
  if(g.p.distanceToSquared(body.position)>720**2)return
  local.copy(g.p).sub(body.position).applyQuaternion(inv)
  for(const b of colliders){
   const x=local.x-b.x,y=local.y-b.y,z=local.z-b.z
   const dx=b.w-Math.abs(x),dy=b.h-Math.abs(y),dz=b.d-Math.abs(z)
   const depth=Math.min(dx,dy,dz)
   if(depth<=0)continue
   n.set(depth===dx?Math.sign(x)||1:0,depth===dy?Math.sign(y)||1:0,depth===dz?Math.sign(z)||1:0).normalize()
   impact(g,n.applyQuaternion(body.quaternion),depth)
   break
  }
 }
}
