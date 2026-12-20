import {coachwork} from './coachwork.js'
import {bakeHull} from './illumination.js'
import * as T from 'three'
import {DecalGeometry} from 'three/addons/geometries/DecalGeometry.js'
import {outfit} from './outfit.js'

// Shared 2k paint relief and separate roughness mask, tiled at metre scale.
let plating
function makeFinish(raster,rand){
 const surface=raster(2048,2048,(c,w,h)=>{
  c.fillStyle='#ededed';c.fillRect(0,0,w,h)
  for(let j=0;j<6;j++)for(let i=0;i<4;i++){
   const step=2048/6
   c.save();c.translate(512*i+(j%2)*113,step*j)
   for(const offset of [0,-2048]){
    c.save();c.translate(offset,0)
    const shade=201+Math.floor(rand()*53)
    c.lineJoin='round'
    const path=new Path2D('M 3 47 L 48 3 L 481 3 L 509 31 L 509 337 L 363 337 L 341 315 L 231 315 L 209 337 L 3 337 Z')
    c.fillStyle='rgb('+[shade,shade,shade].join()+')';c.fill(path)
    c.strokeStyle='#ffffff';c.lineWidth=13;c.stroke(path)
    c.strokeStyle='#252525';c.lineWidth=6;c.stroke(path)
    for(const x of [21,490])for(const y of [61,181,317]){
     c.fillStyle='#666';c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill()
     c.fillStyle='#ddd';c.fillRect(x-3,y-3,6,6)
    }
    if(rand()<.3){
     c.fillStyle='#3a3a3a'
     for(let k=0;k<6;k++)c.fillRect(316+k*20,29,12,77)
     c.fillStyle='#777';c.fillRect(310,114,137,4)
    }else if(rand()<.5){
     c.strokeStyle='#676767';c.lineWidth=3;c.strokeRect(40,32,146,48)
     c.fillStyle='#646464';c.font='bold 22px monospace';c.fillText('NO STEP',61,64)
     for(let k=0;k<12;k++)c.fillRect(48+11*k,87,3+rand()*5,13)
    }
    c.fillStyle='#454545';c.fillRect(245,321,81,11)
    c.restore()
   }
   c.restore()
  }
  for(let i=0;i<2500;i++){
   const x=rand()*2048,y=rand()*2048
   c.strokeStyle=i%2?'#22222254':'#ffffffcc';c.lineWidth=.5+rand()*2
   c.beginPath();c.moveTo(x,y);c.lineTo(x+rand()*13,y+rand()**5*117);c.stroke()
  }
 })
 const roughness=raster(1024,1024,(c,w,h)=>{
  c.drawImage(surface.image,0,0,w,h)
  const data=c.getImageData(0,0,w,h),p=data.data
  for(let i=0;i<p.length;i+=4){
   const v=230-p[i]*.42+91*rand()
   p[i]=p[i+1]=p[i+2]=v
  }
  c.putImageData(data,0,0)
 })
 for(const t of [surface,roughness]){
  t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.NoColorSpace;t.anisotropy=8
 }
 return {surface,roughness}
}
export function finishHull(model,id,ship,raster){
 const number=ship[1]
 let seed=12545
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const {surface,roughness}=plating??=makeFinish(raster,rand)
 model.updateMatrixWorld(true)
 const panels=[]
 model.traverse(m=>{
  if(!m.isMesh||!m.material.isMeshStandardMaterial)return
  const mat=m.material,name=mat.name,body=name===ship[0]
  bakeHull(m,id)
  if(body){
   panels.push(m)
   mat.color.set([0xede8df,0xa80b19,0x651cc3,0x515661,0xfae3cb,0xc3be19][id])
   mat.metalness=[.59,.56,.65,.74,.72,.58][id]
  }
  if(name==='canopy'||name==='amber'){
   mat.roughness=.092;mat.metalness=.58;mat.envMapIntensity=2.12
   mat.color.set(name==='canopy'?0x122744:0x9a460d)
   mat.transparent=true;mat.opacity=.48;mat.depthWrite=false
   m.renderOrder=3
   mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>', `
     float fresnel=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),3.);
     diffuseColor.a=clamp(.41+.52*fresnel+min(.21,length(outgoingLight)*.2),.4,.97);
     outgoingLight+=vec3(.032,.059,.095)*fresnel;
     #include <opaque_fragment>`)
   }
   return
  }
  if(['fabric','display','visor','seal'].includes(name))return
  if(name.includes('plasma'))mat.emissiveIntensity*=.72
  if(mat.emissiveIntensity>1||name==='headlamp'||name==='signal'||name.includes('plasma'))return
  const a=m.geometry.attributes.position,uv=[]
  for(let i=0;i<a.count;i++){
   let x=a.getX(i),y=a.getY(i),z=a.getZ(i)
   uv.push((x+.76*y+.05*z)/3.1,(z+.48*y)/3.65)
  }
  m.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  mat.map=surface;mat.bumpMap=surface;mat.bumpScale=body?(id===4?.005:.011):.006
  mat.roughnessMap=roughness;mat.roughness=body?[.48,.33,.3,.455,.275,.41][id]:Math.min(mat.roughness*1.38,.7)
  mat.needsUpdate=true
 })
 const label=raster(512,640,c=>{
  c.fillStyle=id===0||id===4||id===5?'#212125':'#fff6e8'
  c.textAlign='center';c.font='405px grid';c.fillText(number,256,415,450)
  c.fillRect(46,454,420,10);c.font='bold 52px monospace';c.fillText('ORBIT GRID',256,530)
  for(let i=0;i<51;i++)c.fillRect(50+i*8,565,rand()*6+1,31)
 })
 label.anisotropy=8
 const ray=new T.Raycaster()
 const plane=new T.MeshStandardMaterial({map:label,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,metalness:.28,roughness:.29})
 const put=(x,z,w,l)=>{
  ray.set(new T.Vector3(x,4,z),new T.Vector3(0,-1,0))
  const hit=ray.intersectObjects(panels)[0];if(!hit)return
  const geo=new DecalGeometry(hit.object,hit.point,new T.Euler(-Math.PI/2,0,0),new T.Vector3(w,l,.7))
  const m=new T.Mesh(geo,plane);m.renderOrder=2;model.add(m)
 }
 if(id===1){put(0,-2.62,.679,1.15);put(0,2.31,.88,1.03);put(-2.43,-.43,.59,.8);put(2.43,-.43,.59,.8)}
 if(id===2)for(let s of [-1,1])put(1.59*s,-.16,.77,1.24)
 if(id===3)put(-2.75,1.26,.8,1.03)
 if(id===4)put(0,2.69,.69,.9)
 if(id===0)put(1.05,-.58,.36,.56)
 if(id===5)put(-1.25,-.38,.5,.64)
 // Project registry marks onto the actual port/starboard skin. The two
 // orientations have independent reading directions, including the offset pod.
 const stripe=raster(768,224,(c,w,h)=>{
  c.fillStyle=['#f45a18','#fbf7ec','#45ecff','#ffab32','#b98458','#20252b'][id]
  c.beginPath();c.moveTo(0,0);c.lineTo(670,0);c.lineTo(594,h);c.lineTo(0,h);c.fill()
  for(let n=0;n<2;n++){
   const x=633+n*52
   c.beginPath();c.moveTo(x,h);c.lineTo(x+67,0);c.lineTo(x+91,0);c.lineTo(x+24,h);c.fill()
  }
  c.fillStyle=id===5?'#ffecbf':'#131624';c.font='154px grid';c.fillText(ship[0]+'  '+number,36,160,546)
 })
 stripe.anisotropy=8
 const registry=plane.clone();registry.map=stripe
 for(const side of [-1,1]){
  const [y,z,length,height]=[[.007,-.878,1.32,.48],[.017,.81,1.24,.346],[-.034,.26,1.41,.496],[1.03,3.018,.779,.254],[.062,1.144,1.3,.246],[.024,-1.164,1.07,.304]][id]
  ray.set(new T.Vector3(side*6,y,z),new T.Vector3(-side,0,0))
  const hit=ray.intersectObjects(panels)[0]
  if(!hit)continue
  const geo=new DecalGeometry(hit.object,hit.point,new T.Euler(0,side*Math.PI/2,0),new T.Vector3(length,height,id===3?.156:.48))
  // On thin fins the projection volume can reach the reverse side as well.
  const faces=[]
  for(let j=0;j<geo.attributes.normal.count;j+=3){
   if(geo.attributes.normal.getX(j)*side>.35)faces.push(j,j+1,j+2)
  }
  geo.setIndex(faces)
  const m=new T.Mesh(geo,registry);m.renderOrder=2;model.add(m)
 }
 outfit(model,id);coachwork(model,id)
 return model
}
