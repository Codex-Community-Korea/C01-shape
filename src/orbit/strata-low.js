import * as T from 'three'
import {line} from './circuits.mjs'
import {hullRadius} from './kite-barrier.mjs'

const {sin,cos,abs,min,max,floor}=Math
const {smoothstep,lerp,clamp}=T.MathUtils
const start=-240,step=8,end=1840
const still=new T.Vector3()
const falls=[[480,1,11],[888,-1,13],[1376,1,12]]
const gusts=[362,1110]
// The two towers at the first bend and the broad mesa before the ice shelf.
const mesas=[[-1,312,52,156],[1,624,43,204],[1,720,35,155],[-1,1200,96,196]]

// A continuous strip from the left mesa, down the scarp and across the wash.
// Keep every station on a fixed z plane so contact only needs adjacent rows.
function ravine(group,maps){
 const positions=[],uv=[],colors=[],indices=[]
 const tint=new T.Color()
 const layers=[0x97462d,0xc56944,0x9d4933,0xda8357,0xa55236,0x863d30,0xd67a4c,0xeea26e]
 const footing=[]
 const washCells=28
 let stride,washStart
 for(let s=start;s<=end;s+=step){
  const p=line(1,s),open=smoothstep(s,1376,1744)
  const bed=p.y-82+6*sin(s*.014)-open*185
  const bank=side=>{
   const t=s+side*127
   const toe=92+12*cos(.012*t)+9*sin(.027*t)+4*sin(.079*t)+open*168
   const crown=max(92,169+47*cos(.009*t)+42*sin(.021*t)+25*sin(.041*t)+12*cos(.15*t))
   const face=[]
   for(let band=0;band<8;band++){
    // Recess the friable beds under harder ledges. Vertical joints line up
    // between layers and disappear into the apron of scree at the foot.
    const joint=sin(t*.057+band*.25)+.42*cos(t*.121)+.23*sin(t*.341+band)
    for(const f of [0,.16,.86,1]){
     // Keep shelf heights strictly increasing. Overlapping lips can catch
     // the hull between triangles whose outward normals oppose each other.
     const h=(band+f*.92)/8
     const y=bed+143*h+(crown-143)*h**3*.56+10*h*sin(.027*t+h*3.2)
     const x=toe+21*h+17*h**4+joint*(4+7*h)+6*sin(band*2.28)+(f===.16?4:0)
     face.push({x,y,c:layers[band],light:(f===0?.59:f===1?1.27:.94)*(.94+joint*.085)})
    }
   }
   const rim=face.at(-1)
   let height=0
   for(const [sign,z,width,rise] of mesas)if(side===sign){
    height+=rise*(1-smoothstep(abs(s-z),width*.65,width))*(1-open)
   }
   for(const d of [12,38,56,67,74,84,113,122,139,177,260,432]){
    const ridge=sin(t*.007+d*.01)+.43*sin(t*.031)+.18*cos(t*.074)
    const cap=smoothstep(d,38,80)*(1-smoothstep(d,113,139))
    const y=lerp(rim.y+min(d,130)*(.51+.68*ridge),bed+208+height+6*ridge,cap*min(1,height/44))
    face.push({x:rim.x+d,y,c:cap>.88?0xe08a58:0xbc6344,light:.95})
   }
   // Anchor UVs at the foot so high ridges don't stretch the wash texture.
   face[0].u=face[0].x
   for(let i=1;i<face.length;i++){
    const a=face[i-1],b=face[i]
    b.u=a.u+Math.hypot(b.x-a.x,b.y-a.y)
   }
   // Launch stones from an actual shelf, never from the middle of the pass.
   if(falls.some(([z,sign])=>s===z&&side===sign)){
    const shelf=face[27]
    footing.push(new T.Vector3(p.x+side*shelf.x,shelf.y,-s))
   }
   return face
  }
  const left=bank(-1),right=bank(1)
  const first=positions.length/3
  function put(x,y,c,light,u){
   positions.push(p.x+x,y,-s)
   uv.push(u/62,s/62)
   tint.setHex(c).multiplyScalar(light*(maps.map?1.77:1))
   colors.push(tint.r,tint.g,tint.b)
  }
  for(const a of left.reverse())put(-a.x,a.y,a.c,a.light,-a.u)
  washStart=left.length-1
  for(let i=1;i<washCells;i++){
   const x=lerp(-left.at(-1).x,right[0].x,i/washCells)
   const rim=abs(2*i/washCells-1)
   const channel=cos(x*.083+1.7*sin(s*.021))
   const y=bed+3.2*channel+1.9*sin(x*.14+s*.12)+9*rim**4
   put(x,y,channel<-.5?0xbd6841:0xe9a170,(1-rim**3*.49)*(.95+.07*sin(s*.24+x*.13)),x)
  }
  for(const a of right)put(a.x,a.y,a.c,a.light,a.u)
  stride=positions.length/3-first
  if(first)for(let j=first;j<first+stride-1;j++){
   const a=j-stride
   indices.push(a,a+1,j,j,a+1,j+1)
  }
 }
 const geo=new T.BufferGeometry()
 const points=new T.Float32BufferAttribute(positions,3)
 geo.setAttribute('position',points)
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(indices)
 geo.computeVertexNormals()
 const material=new T.MeshStandardMaterial({...maps,vertexColors:true,roughness:.95,
  normalScale:new T.Vector2(.82,.82),emissive:0x210c07})
 const terrain=new T.Mesh(geo,material)
 terrain.name='Valles · ironstone'
 group.add(terrain)

 const tri=new T.Triangle(),closest=new T.Vector3(),normal=new T.Vector3(),delta=new T.Vector3()
 const up=new T.Ray(new T.Vector3(),new T.Vector3(0,1,0))
 function readFace(i){
  tri.a.fromBufferAttribute(points,indices[i])
  tri.b.fromBufferAttribute(points,indices[i+1])
  tri.c.fromBufferAttribute(points,indices[i+2])
 }
 // A restored or deeply buried hull may have no face within one step.
 // Lift it vertically from the wash, without changing its course progress.
 function recoverFloor(g,hull,row,n){
  const p=g.p
  up.origin.copy(p)
  let height=-Infinity,ny=1
  // Use the steepest slope under the hull. A vertical ray through its centre
  // alone can miss a steeper neighbouring triangle at an edge or a corner.
  for(let r=max(0,row-1);r<=row+1&&r*n<indices.length;r++){
   const from=r*n+washStart*6
   for(let i=from;i<from+washCells*6;i+=3){
    readFace(i)
    const {a,b,c}=tri
    if(min(a.x,b.x,c.x)>p.x+hull||max(a.x,b.x,c.x)<p.x-hull)continue
    if(min(a.z,b.z,c.z)>p.z+hull||max(a.z,b.z,c.z)<p.z-hull)continue
    ny=min(ny,tri.getNormal(normal).y)
    if(up.intersectTriangle(a,b,c,false,closest))height=closest.y
   }
  }
  if(height>p.y&&ny>0)g.zoneHit?.({
   normal:up.direction.clone(),depth:height-p.y+hull/ny,kind:'rock',velocity:still
  })
 }
 function contact(g,s,hull){
  const p=g.p,center=line(1,s)
  if(abs(p.x-center.x)<54&&p.y>center.y-62)return
  const row=floor((s-start)/step),n=(stride-1)*6
  let best=(hull+step)**2
  for(let i=max(0,row-1)*n;i<min(indices.length,(row+2)*n);i+=3){
   readFace(i)
   tri.closestPointToPoint(p,closest)
   const d=p.distanceToSquared(closest)
   if(d>=best)continue
   best=d
   tri.getNormal(normal)
   delta.subVectors(p,closest)
  }
  if(best>=(hull+step)**2){
   if(p.y<=center.y-62)recoverFloor(g,hull,row,n)
   return
  }
  const gap=Math.sqrt(best)*(normal.dot(delta)<0?-1:1)
  if(gap>=hull)return
  if(abs(gap)>1e-5)normal.copy(delta).divideScalar(gap)
  g.zoneHit?.({normal:normal.clone(),depth:hull-gap,kind:'rock',velocity:still})
 }
 return {contact,footing}
}

// Thin grains and broad, translucent eddies share one draw. The leading edge
// of each sheet is visible before the acceleration starts at that station.
function sand(group,targets){
 let seed=473
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const centers=[],params=[]
 for(const [i,from] of gusts.entries()){
  for(let j=0;j<600;j++){
   const sheet=j<58
   const s=from+random()*249-56
   const p=line(1,s)
   centers.push(p.x,p.y-58+random()**1.5*133,p.z,i?-1:1)
   params.push(random(),.09+random()*.13,sheet?36+74*random():.7+5*random(),
    sheet?7+random()*24:.07+random()*.22)
  }
 }
 // The same pass carries a short trail of powder behind each falling stone.
 const plumes=targets.map(({rock},i)=>{
  for(let j=0;j<24;j++){
   centers.push((random()-.5)*rock.rad*2,(random()-.5)*rock.rad*2,(random()-.5)*rock.rad*2,i+2)
   params.push(random(),1.3+random()*.6,13+random()*12,9+random()*9)
  }
  return new T.Vector4()
 })
 const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1))
 geometry.instanceCount=params.length/4
 geometry.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(centers),4))
 geometry.setAttribute('grain',new T.InstancedBufferAttribute(new Float32Array(params),4))
 const uniforms={time:{value:0},direction:{value:1},opacity:{value:0},
  plumes:{value:plumes},velocity:{value:targets.map(({rock})=>rock.velocity)}}
 const material=new T.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,
  vertexShader:`
   uniform float time,direction,opacity;
   uniform vec4 plumes[${targets.length}];
   uniform vec3 velocity[${targets.length}];
   attribute vec4 origin,grain;
   varying vec2 q;
   varying float density;
   void main(){
    float side=direction*origin.w;
    float f=fract(grain.x+time*grain.y);
    vec3 p=origin.xyz;
    float strength=1.;
    if(origin.w>1.){
     int i=int(origin.w)-2;
     strength=plumes[i].w;
     p=p*(.75+f)+plumes[i].xyz-velocity[i]*(.49*f);
     side=1.;
    }else{
     p.x+=side*(f-.5)*244.;
     p.y+=5.*sin(f*7.+origin.z);
    }
    vec4 view=modelViewMatrix*vec4(p,1.);
    view.xy+=position.xy*grain.zw;
    view.y+=position.x*grain.z*side*.084*cos(f*7.+origin.z);
    q=position.xy*2.;
    q.x*=side;
    float depth=-view.z;
    density=strength*opacity*smoothstep(4.,24.,depth)*(1.-smoothstep(190.,590.,depth))
     *smoothstep(0.,.17,min(f,1.-f))*(grain.w>1.?.115:.61);
    gl_Position=projectionMatrix*view;
   }`,
  fragmentShader:`
   varying vec2 q;
   varying float density;
   void main(){
    float edge=max(0.,1.-dot(q,q));
    gl_FragColor=vec4(1.26,.67,.32,edge*edge*(1.+.6*q.x)*density);
   }`
 })
 const dust=new T.Mesh(geometry,material)
 dust.frustumCulled=false
 dust.name='Valles · drifting sand'
 group.add(dust)
 return uniforms
}

function weather(g,dt,s,weight,dust){
 const direction=g.attempt%2?-1:1
 dust.direction.value=direction
 dust.time.value=g.time
 dust.opacity.value=weight
 let gust=0
 for(const [i,from] of gusts.entries()){
  const d=s-from,sign=i?-direction:direction
  gust+=sign*smoothstep(d,0,52)*(1-smoothstep(d,132,226))
  if(weight>.5&&g.surveyStarted!==false&&d<0&&d>g.v.z*1.25)g.warnZone?.('횡풍',d/g.v.z,-sign)
 }
 const force=gust*weight*(18+3*sin(g.time*5))/(1+.65*(g.trial?.levels?.trim||0))
 g.wind?.set(force,0,0)
 g.turbulence=abs(gust)*weight*.6
 if(g.surveyStarted!==false)g.v.x+=dt*force
 g.zoneFog=max(g.zoneFog||0,abs(gust)*weight*.52)
}

function rockfalls(group,g,maps,footing){
 const geometry=new T.IcosahedronGeometry(1,2)
 const pos=geometry.attributes.position
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
  const r=1+.085*sin(7*x+4*y)*cos(z*5)+.05*sin(11*y-z*4)
  pos.setXYZ(i,x*r,y*r*.95,z*r)
 }
 geometry.computeVertexNormals()
 const material=new T.MeshStandardMaterial({...maps,color:0xba7555,flatShading:true,roughness:.89})
 const stones=new T.InstancedMesh(geometry,material,falls.length)
 stones.name='Valles · rockfall'
 stones.frustumCulled=false
 stones.instanceMatrix.setUsage(T.DynamicDrawUsage)
 group.add(stones)
 const object=new T.Object3D(),normal=new T.Vector3()
 const targets=falls.map(([z,side,rad],i)=>{
  const origin=footing[i]
  origin.x-=side*rad*.85
  const center=line(1,z)
  // Launch time and duration travel with the target in PLAY LAB snapshots.
  const rock={i,rad,kind:'rock',pos:origin.clone(),velocity:new T.Vector3(),
   active:false,destroyed:false,released:null,duration:0}
  g.zoneTargets.push(rock)
  return {rock,z,side,origin,center}
 })
 function reset(){
  for(const {rock,origin} of targets){
   rock.released=null
   rock.duration=0
   rock.destroyed=false
   rock.active=false
   rock.pos.copy(origin)
   rock.velocity.set(0,0,0)
  }
  stones.count=0
 }
 function update(s,active,hull,dt){
  let count=0
  for(const {rock,z,side,origin,center} of targets){
   rock.active=false
   if(rock.destroyed)continue
   const eta=g.v.z<0?(z-s)/-g.v.z:Infinity
   if(dt>0&&active&&rock.released===null&&eta>0&&eta<=2.05&&z-s<=620){
    rock.released=g.time
    rock.duration=clamp(eta,1.45,2.05)/.66
   }
   const falling=rock.released!==null&&g.time>=rock.released&&rock.duration>0
   const u=falling?(g.time-rock.released)/rock.duration:0
   if(u>=1)continue
   // Stay on the launch side. At route height the inside edge still leaves
   // a central corridor, even if the pilot brakes during the fall.
   const dx=center.x+side*12-origin.x,drop=origin.y-center.y+129
   rock.pos.set(origin.x+dx*u,origin.y+24*u-drop*u*u,-z)
   if(falling)rock.velocity.set(dx,24-2*drop*u,0).divideScalar(rock.duration)
   else rock.velocity.set(0,0,0)
   rock.active=active&&abs(z-s)<740
   object.position.copy(rock.pos)
   object.rotation.set(rock.i+u*3.4,u*2.5,side*u*5)
   object.scale.setScalar(rock.rad)
   if(rock.active){
    if(eta>0&&eta<=2.05&&falling)g.warnZone?.('낙석',eta,side)
    const distance=normal.subVectors(g.p,rock.pos).length()
    if(dt>0&&distance<rock.rad*1.14+hull){
     if(distance>0)normal.divideScalar(distance)
     else normal.set(-side,0,0)
     const depth=surfaceRadius(normal,object.quaternion)*rock.rad+hull-distance
     if(depth>0)g.zoneHit?.({normal:normal.clone(),depth,kind:'rock',velocity:rock.velocity,rock})
    }
   }
   if(rock.destroyed){rock.active=false;continue}
   object.updateMatrix()
   stones.setMatrixAt(count++,object.matrix)
  }
  stones.count=count
  stones.instanceMatrix.needsUpdate=true
 }
 // Query the rotating surface along the contact normal, using the same
 // irregular facets as the visible stone rather than a larger sphere.
 const ray=new T.Ray(),inverse=new T.Quaternion(),triangle=new T.Triangle(),hit=new T.Vector3()
 function surfaceRadius(n,q){
  ray.direction.copy(n).applyQuaternion(inverse.copy(q).invert())
  for(let i=0;i<pos.count;i+=3){
   triangle.a.fromBufferAttribute(pos,i)
   triangle.b.fromBufferAttribute(pos,i+1)
   triangle.c.fromBufferAttribute(pos,i+2)
   if(ray.intersectTriangle(triangle.a,triangle.b,triangle.c,false,hit))return hit.length()
  }
  return 1
 }
 return {update,reset,targets}
}

export function makeLow(scene,g,tex=g.zoneTex){
 const group=new T.Group()
 group.name='strata-low'
 group.visible=false
 scene.add(group)
 const maps={}
 if(tex){
  maps.map=tex('diff.jpg')
  maps.normalMap=tex('nor_gl.jpg',false)
  for(const texture of Object.values(maps)){
   if(texture.wrapS===T.RepeatWrapping&&texture.wrapT===T.RepeatWrapping)continue
   texture.wrapS=texture.wrapT=T.RepeatWrapping
   // TextureLoader schedules the first upload when the image arrives.
   if(texture.image&&texture.image.complete!==false)texture.needsUpdate=true
  }
 }
 g.zoneTargets??=[]
 const terrain=ravine(group,maps)
 const debris=rockfalls(group,g,maps,terrain.footing)
 const dust=sand(group,debris.targets)
 function update(dt,weight,s){
  if(g.mission!=='escape'||weight<=0){
   if(group.visible){
    group.visible=false
    g.wind?.set(0,0,0)
    g.turbulence=0
    for(const {rock} of debris.targets)rock.active=false
   }
   return
  }
  group.visible=true
  const hull=hullRadius(g)
  const active=weight>.5&&g.surveyStarted!==false
  weather(g,dt,s,weight,dust)
  if(dt>0&&active)terrain.contact(g,s,hull)
  debris.update(s,active,hull,dt)
  for(const {rock} of debris.targets){
   const alpha=rock.active&&rock.released!==null?smoothstep(g.time-rock.released,0,.35):0
   dust.plumes.value[rock.i].set(rock.pos.x,rock.pos.y,rock.pos.z,alpha)
  }
 }
 function reset(){
  group.visible=false
  debris.reset()
 }
 return {update,reset}
}
