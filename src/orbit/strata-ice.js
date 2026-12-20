import * as T from 'three'
import { line } from './circuits.mjs'
import { hullRadius } from './kite-barrier.mjs'

const banks=[1910,2280,2670,3090]
const {sin,cos,abs,max}=Math, smooth=T.MathUtils.smoothstep

// The paired faces pull apart across the route. A smaller chip sweeps the
// lower part of the opening. Its upper edge never reaches the high bypass.
function locate(m,time,attempt,pos,velocity){
 const phase=m.bank*2.16+attempt*.83
 const rate=.94+m.bank*.074,a=phase+time*rate,b=.68*a+m.bank
 const chip=m.side===0
 const x=chip?10*sin(b):m.side*(m.rad+14+19*(1-cos(a)))+4*sin(b)
 const y=chip?-26+23*sin(a):m.side*(7+5*sin(b))*(m.bank%2?1:-1)
 pos.copy(m.center)
 pos.x+=x;pos.y+=y
 if(velocity){
  const dx=chip?6.8*cos(b):m.side*19*sin(a)+2.72*cos(b)
  const dy=chip?23*cos(a):m.side*3.4*cos(b)*(m.bank%2?1:-1)
  velocity.set(dx*rate,dy*rate,0)
 }
}

// One tile of wind-sheared noise supplies both the cloud wisps and inclusions.
// Build it without touching the route RNG or a browser canvas.
function frost(){
 const n=128,data=new Uint8Array(n*n)
 let seed=871
 const ease=x=>x*x*(3-2*x)
 for(let f=4;f<=64;f*=2){
  const grid=Float32Array.from({length:f*f},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296))
  const cell=(x,y)=>grid[(x%f)+f*(y%f)]
  for(let i=0;i<data.length;i++){
   const x=(i%n)*f/n,y=(i>>7)*f/n,ix=x|0,iy=y|0,u=ease(x-ix),v=ease(y-iy)
   const lo=cell(ix,iy)*(1-u)+cell(ix+1,iy)*u,hi=cell(ix,iy+1)*(1-u)+cell(ix+1,iy+1)*u
   data[i]+=Math.round((lo*(1-v)+hi*v)*512/f)
  }
 }
 const map=new T.DataTexture(data,n,n,T.RedFormat)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
 map.needsUpdate=true
 return map
}

function crystals(count,map){
 const shape=new T.DodecahedronGeometry(1,0),p=shape.attributes.position
 // Keep fractured facets close to the contact sphere. Cut two unequal
 // bevels and skew the crest without opening the shared triangle edges.
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const f=1.08+.048*sin(6*x+3*y-z)
  p.setXYZ(i,x*f+.09*y,Math.min(1.09,y*1.16-.055*x),Math.max(-.91,z*f-.06*x))
 }
 shape.computeVertexNormals()
 const material=new T.MeshStandardMaterial({color:0x80bacc,roughness:.26,metalness:.09,flatShading:true})
 material.onBeforeCompile=shader=>{
  shader.uniforms.frostField={value:map}
  shader.vertexShader='varying vec3 cut;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\ncut=position;')
  shader.fragmentShader='varying vec3 cut;uniform sampler2D frostField;\n'+shader.fragmentShader.replace(
   '#include <emissivemap_fragment>',`
   vec2 sheet=vec2(cut.x+.57*cut.z,cut.y-.36*cut.z);
   float frost=texture2D(frostField,sheet*vec2(.61,1.52)).r;
   float fault=cut.y+.44*cut.x-.33*cut.z+.23*abs(cut.x+.31*cut.z)+.055*(frost-.5);
   float split=1.-smoothstep(.002,.016+fwidth(fault),abs(fault-.09));
   float band=1.-smoothstep(.002,.008+fwidth(fault),abs(fault+.075+.17*cut.x));
   float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   float gleam=smoothstep(.95,1.,dot(normal,normalize(vec3(-.58,.59,.56))));
   diffuseColor.rgb*=.21+.89*smoothstep(.3,.74,frost+.19*cut.y);
   totalEmissiveRadiance+=vec3(.41,.78,.96)*(.037+.7*rim*rim+split*.76+band*.23)
    +vec3(.85,.96,1.)*(gleam*gleam*2.1);
  `)
 }
 const mesh=new T.InstancedMesh(shape,material,count)
 mesh.frustumCulled=false
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 return mesh
}

// Broad phase uses the outermost vertex. Resolve a nearby ship against
// the actual rotating facets, including the beveled edges it can graze.
function collision(shape){
 shape.computeBoundingSphere()
 const bound=shape.boundingSphere.radius+shape.boundingSphere.center.length()
 const vertices=shape.attributes.position,tri=new T.Triangle(),inverse=new T.Quaternion()
 const local=new T.Vector3(),closest=new T.Vector3(),delta=new T.Vector3(),normal=new T.Vector3()
 return (g,pose,m,hull)=>{
  const radius=m.rad
  local.subVectors(g.p,m.pos)
  if(local.lengthSq()>(bound*radius+hull)**2)return
  local.applyQuaternion(inverse.copy(pose.quaternion).invert()).divideScalar(radius)
  let best=Infinity
  for(let i=0;i<vertices.count;i+=3){
   tri.setFromAttributeAndIndices(vertices,i,i+1,i+2)
   tri.closestPointToPoint(local,closest)
   const d=local.distanceToSquared(closest)
   if(d>=best)continue
   best=d
   delta.subVectors(local,closest)
   tri.getNormal(normal)
  }
  const gap=Math.sqrt(best)*(normal.dot(delta)<0?-1:1)
  const depth=hull-gap*radius
  if(depth<=0)return
  if(abs(gap)>1e-6)normal.copy(delta).divideScalar(gap)
  g.zoneHit?.({normal:normal.clone().applyQuaternion(pose.quaternion),depth,kind:'ice',velocity:m.velocity,rock:m})
 }
}

// A few pinpricks catch the light before the full silhouette resolves.
// Transform real corners so a glint cannot float free of a shot-down shard.
function glints(ice,count){
 const geo=new T.BufferGeometry(),corners=ice.geometry.attributes.position
 const points=new T.BufferAttribute(new Float32Array(count*4*3),3).setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',points)
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:{value:0},weight:{value:0}},
  vertexShader:`
   uniform float t,weight;
   varying float light;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    float flash=smoothstep(.81,1.,sin(t*4.1+float(gl_VertexID)*2.37));
    light=weight*flash*smoothstep(18.,75.,-p.z)*(1.-smoothstep(365.,625.,-p.z));
    gl_PointSize=3.+19.*light;
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   varying float light;
   void main(){
    vec2 p=abs(gl_PointCoord*2.-1.);
    float star=max(0.,1.-length(p)) / (1.+130.*p.x*p.y);
    gl_FragColor=vec4(vec3(.72,1.,1.22),star*star*light*2.8);
   }`
 })
 const mesh=new T.Points(geo,material),v=new T.Vector3()
 mesh.frustumCulled=false
 return {mesh,place(index,matrix){
  for(let j=0;j<4;j++){
   v.fromBufferAttribute(corners,27*j).multiplyScalar(1.015).applyMatrix4(matrix)
   points.setXYZ(index*4+j,v.x,v.y,v.z)
  }
 },refresh(count,t,weight){
  material.uniforms.t.value=t;material.uniforms.weight.value=weight
  geo.setDrawRange(0,count*4)
  points.needsUpdate=true
 }}
}

function curtains(map){
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{mist:{value:map},t:{value:0},weight:{value:0}},
  vertexShader:`
   varying vec2 st;varying float opacity,phase;
   uniform float weight,t;
   void main(){
    vec4 p=instanceMatrix*vec4(position,1.);
    phase=instanceMatrix[3].z*.073;
    p.x+=12.*sin(phase+t*.27);
    float d=cameraPosition.z-p.z;
    opacity=weight*smoothstep(30.,100.,d)*(1.-smoothstep(305.,535.,d));
    st=uv;
    gl_Position=projectionMatrix*modelViewMatrix*p;
    if(opacity<=0.)gl_Position=vec4(2.,2.,2.,1.);
   }`,
  fragmentShader:`
   varying vec2 st;varying float opacity,phase;
   uniform sampler2D mist;uniform float t;
   void main(){
    vec2 q=2.*st-1.;
    vec2 uv=st*vec2(.64,1.3)+vec2(phase-.014*t,.3*phase);
    float curl=texture2D(mist,uv).r;
    float wisp=texture2D(mist,uv*vec2(1.73,2.37)+vec2(.009*t,.29*curl)).r;
    float cloud=.69*curl+.31*wisp;
    float feather=1.-smoothstep(.07,1.,dot(q,q));
    float alpha=feather*smoothstep(.23,.72,cloud);
    vec3 lit=mix(vec3(.045,.10,.18),vec3(.52,.72,.86),smoothstep(.26,.84,cloud+.14*q.y));
    gl_FragColor=vec4(lit,.62*opacity*alpha);
   }`
 })
 material.addEventListener('dispose',()=>map.dispose())
 const mesh=new T.InstancedMesh(new T.PlaneGeometry(),material,banks.length*4)
 const pose=new T.Object3D()
 // Far to near. Leave the middle of the approach open between wisps.
 let i=0
 for(let b=banks.length-1;b>=0;b--)for(let j=0;j<4;j++){
  const side=(b+j)%2?1:-1,s=banks[b]+68-j*86
  pose.position.copy(line(1,s))
  pose.position.x+=side*(68+23*cos(i*2.3));pose.position.y+=48*sin(i*1.13)
  pose.rotation.z=.46*sin(i*2.37)
  pose.scale.set(244+59*sin(i),125+32*cos(i*2.1),1)
  pose.updateMatrix();mesh.setMatrixAt(i++,pose.matrix)
 }
 return mesh
}

export function makeIce(scene,g){
 const layer=new T.Group(),targets=[],map=frost(),mist=curtains(map)
 layer.name='strata-ice';layer.visible=false;scene.add(layer)
 for(const [bank,s] of banks.entries())for(const side of [-1,1,0]){
  const center=line(1,s+(side?side*5:32))
  targets.push({i:targets.length,bank,side,center,kind:'ice',rad:side?12+((bank+side+1)%3)*2:6,
   pos:center.clone(),velocity:new T.Vector3(),active:false,destroyed:false})
 }
 ;(g.zoneTargets??=[]).push(...targets)
 const ice=crystals(targets.length,map),pose=new T.Object3D(),future=new T.Vector3()
 const contact=collision(ice.geometry),spark=glints(ice,targets.length)
 layer.add(ice,mist,spark.mesh)
 function reset(){
  layer.visible=false
  for(const m of targets){m.active=false;m.destroyed=false}
 }
 function update(dt,weight,s){
  const show=g.mission==='escape' && weight>0
  if(!show){
   if(layer.visible)for(const m of targets)m.active=false
   layer.visible=false
   return
  }
  layer.visible=true
  const t=g.time,attempt=g.attempt||0,hull=hullRadius(g)
  mist.material.uniforms.t.value=t
  mist.material.uniforms.weight.value=weight
  let density=.10
  for(const z of banks)density=max(density,.76*(1-smooth(abs(s-z+175),10,163)))
  const route=line(1,s),off=Math.hypot(g.p.x-route.x,g.p.y-route.y)
  g.zoneFog=max(g.zoneFog||0,weight*density*(1-.8*smooth(off,30,126)))
  const lead=2.3+.35*Math.min(2,g.signalCount||0)
  let count=0
  for(const m of targets){
   const distance=-m.center.z-s
   m.active=!m.destroyed && weight>.5 && abs(distance)<740
   if(m.destroyed || abs(distance)>=850)continue
   locate(m,t,attempt,m.pos,m.velocity)
   pose.rotation.set(m.i*1.31+t*.17,m.bank+t*(m.side||2)*.21,m.i*2.4+t*.12)
   if(m.active){
    const eta=distance/-g.v.z
    if(g.v.z<0 && eta>0 && eta<lead){
     locate(m,t+eta,attempt,future)
     future.sub(g.p).addScaledVector(g.v,-eta)
     if(future.lengthSq()<(m.rad+hull+8)**2)
      g.warnZone?.('얼음 파편',eta,abs(future.x)<3?0:Math.sign(future.x))
    }
    contact(g,pose,m,hull)
    if(m.destroyed){m.active=false;continue}
   }
   const fade=smooth(weight,0,.5)*(1-smooth(abs(distance),740,850))
   pose.position.copy(m.pos)
   pose.scale.setScalar(fade*m.rad)
   pose.updateMatrix();spark.place(count,pose.matrix);ice.setMatrixAt(count++,pose.matrix)
  }
  spark.refresh(count,t,weight)
  ice.count=count;ice.instanceMatrix.needsUpdate=true
 }
 return {update,reset}
}
