import {minerals} from './space-weather.js'
import * as T from 'three'
import {line} from './circuits.mjs'
const {PI,sin,cos}=Math,V=(...v)=>new T.Vector3(...v)
const metal=(color,m=.65,r=.32)=>new T.MeshStandardMaterial({color,metalness:m,roughness:r})
const lit=(color,k=1)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(k)})
function put(root,geo,mat,...p){
 const mesh=new T.Mesh(geo,mat);mesh.position.set(...p);root.add(mesh);return mesh
}
export function traffic(scene,g,tex,rand,raster,glow){
 if(!g.movers.length)return
 const junk=g.route===6,ice=g.route===0,unit=V(1,0,0)
 const hull=new T.Group(),silver=metal(0xc3cfd3),gold=metal(0xaf6c24),dark=metal(0x253040)
 if(junk){
  const cells=raster(512,256,c=>{
   c.fillStyle='#cbdbea';c.fillRect(0,0,512,256)
   for(let i=0;i<12;i++)for(let j=0;j<8;j++){
    c.fillStyle=['#103983','#212c50','#174187'][Math.floor(rand()*3)]
    c.fillRect(i*42.6+1,j*32+1,40,29)
    c.fillStyle='#668eda';c.fillRect(i*42.6+7,j*32+2,1,28)
   }
  })
  cells.anisotropy=4
  const film=new T.MeshStandardMaterial({map:cells,emissiveMap:cells,emissive:0x759fff,emissiveIntensity:.64,roughness:.24,metalness:.65})
  put(hull,new T.CylinderGeometry(4.6,4.6,9,12),gold,0,0,0)
  put(hull,new T.CylinderGeometry(4.83,4.83,2.4,12),silver,0,1,0)
  put(hull,new T.CylinderGeometry(5.2,.7,2,24),silver,0,6.2,0)
  put(hull,new T.CylinderGeometry(.18,.18,5,8),silver,0,8,0)
  put(hull,new T.CylinderGeometry(1.8,3,2,12),dark,0,-5.5,0)
  put(hull,new T.BoxGeometry(29,.67,.65),silver,0,0,0)
  for(const s of [-1,1]){
   put(hull,new T.BoxGeometry(14,.4,8),silver,s*14,0,0)
   put(hull,new T.BoxGeometry(13.7,.53,7.5),film,s*14,0,0)
   put(hull,new T.BoxGeometry(.49,.58,8),gold,s*14,0,0)
   put(hull,new T.SphereGeometry(.48,8,6),lit(0xff4011,6),s*21,0,0)
  }
  // Abandoned spinning components, clustered outside the racing lane.
  const geo=new T.BoxGeometry(),inst=new T.InstancedMesh(geo,silver,1270),o=new T.Object3D()
  for(let i=0;i<inst.count;i++){
   const z=rand()*5900,a=rand()*2*PI,r=(g.free&&z<850?245:80)+rand()*460
   o.position.copy(line(6,z,g.free)).add(V(r*cos(a),r*sin(a),0))
   if(g.inSlip?.(o.position))o.position.x+=390
   o.rotation.set(rand()*6,rand()*6,rand()*6);o.scale.set(2+rand()*8,1+rand(),3+rand()*12)
   o.updateMatrix();inst.setMatrixAt(i,o.matrix)
   inst.setColorAt(i,new T.Color([0xe4b878,0x8795b3,0xeeeeff,0x54677a][i%4]))
  }
  scene.add(inst)
 }
 const asteroid=new T.IcosahedronGeometry(1,5),p=asteroid.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=1+.09*sin(7*x+5*y)+.084*cos(3*z-7*x)+.044*sin(y*14)
  p.setXYZ(i,x*r,y*r,z*r)
 }
 asteroid.computeVertexNormals()
 const material=new T.MeshStandardMaterial({color:ice?0xb8efff:0xcba17f,metalness:ice?.33:.12,roughness:ice?.24:.89,map:tex('diff.jpg'),normalMap:tex('nor_gl.jpg',false),emissive:ice?0x103044:0x130c06})
 minerals(material,g.route)
 const objects=g.movers.map(m=>{
  const o=junk?hull.clone():new T.Mesh(asteroid,material)
  if(!junk)o.scale.setScalar(m.rad)
  scene.add(o)
  if(junk&&m.i<19)glow(o,21,0,0,0xff7032,8,3)
  return o
 })
 g.animate.push(()=>{
  for(const [i,m] of g.movers.entries()){
   const o=objects[i]
   o.position.copy(m.pos)
   if(junk){
    o.quaternion.setFromUnitVectors(unit,m.axis);o.rotateX(.98+m.phase+g.time*.46)
   }else o.rotation.set(m.phase+g.time*.32,m.phase*.55+g.time*.14,m.omega*g.time)
   o.visible=!m.destroyed&&o.position.distanceToSquared(g.p)<5700000
  }
 })
}
export function solarFlares(scene,g,glow){
 const heat=new T.PointLight(0xff580c,0,60,1.5);scene.add(heat)
 const ribbons=[]
 for(let i=0;i<16;i++){
  const z=155+i*341,p=line(3,z,g.free),r=97+i%4*16+(g.free&&z<875?195:0)
  const root=new T.Group();scene.add(root);root.position.copy(p)
  for(let n=0;n<4;n++){
   const points=[]
   for(let k=0;k<=64;k++){
    const a=PI*(k/64-.5),q=r+sin(a*6+i+n)*13+n*5
    points.push(V((i%2?-1:1)*(2*r-q*cos(a)),q*sin(a),sin(a*4+n)*30))
   }
   put(root,new T.TubeGeometry(new T.CatmullRomCurve3(points),90,n?.52:2.6,7),lit(n?0xff4907:0xff8c0f,4),0,0,0)
  }
  glow(root,i%2?-r:r,0,0,0xff6610,270,2)
  ribbons.push(root)
 }
 g.animate.push(()=>{
  ribbons.forEach((o,i)=>o.rotation.z=.36*sin(g.time*.61+i)+i*1.2)
  heat.position.copy(g.p).add(V(4,4,0))
  heat.intensity=140*g.flares+g.heat*.68
 })
}
