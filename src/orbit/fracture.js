import * as T from 'three'
import jets from './engines.json'
const V=(...v)=>new T.Vector3(...v)
const {sin,cos,max,min,abs,exp}=Math
// Break stations measured in the exported ship coordinate system, in metres.
// Half span at break, wing pressure line, aft spar centre, spar depth and length.
const spars=[
 [.74,0,1.91,.65,2.8],[1.56,.015,1.21,.17,2.15],[1.59,.065,1.23,.92,2.3],
 [2.03,.04,.98,.23,2.33],[1.85,.04,1.28,.65,2.9],[2.35,-.13,1.53,.1,1.67]
]

// Identical cut function on both halves preserves the original UVs, surface
// detail and ragged outline of the fracture while the two halves separate.
const cut=`
 varying vec4 cutPos;
 uniform vec4 failures;
 uniform vec3 station;
 uniform vec2 edgeHeat;
 uniform float coreZ;
 uniform vec4 scar;
 uniform float ember;
 float crack(vec3 p){
  return .55*sin(dot(p,vec3(11.,51.,27.)))+.31*sin(dot(p,vec3(41.,43.,99.)))+.14*cos(p.z*188.+p.y*61.);
 }
 // Hull-local value noise. Separate the scoring along the airflow from the
 // high-frequency tear boundary, which must stay identical on both wings.
 vec4 burnHash(float seed){
  vec4 a=fract((seed+vec4(0.,1.,41.,42.))*.1031);
  a*=a+33.33;
  return fract(a*(a+19.19));
 }
 float scorch(vec3 p){
  float n=dot(floor(p),vec3(1.,41.,113.));
  vec3 f=fract(p);
  f=f*f*(3.-2.*f);
  vec4 h=mix(burnHash(n),burnHash(n+113.),f.z);
  vec2 pair=mix(h.xz,h.yw,f.x);
  return mix(pair.x,pair.y,f.y)*2.-1.;
 }
 void charHull(inout vec3 light){
  if(dot(failures,vec4(1.))<.001)return;
  vec3 p=cutPos.xyz;
  float side=step(0.,p.x);
  float dmg=mix(failures.x,failures.y,side);
  float heat=mix(edgeHeat.x,edgeHeat.y,side);
  float soot=scorch(2.6*p);
  float noise=.7*soot+.3*scorch(p*8.1);
  float edge=abs(p.x)-station.x+.132*crack(vec3(0.,p.y,p.z))+.052*sin(p.z*7.);
  if(cutPos.w==0.){
   if(dmg>=.75 && edge>0.)discard;
  }else{
   if(p.x*cutPos.w<0. || edge<=0.)discard;
   light*=.34;
  }
  float burnt=(1.-smoothstep(.0,.57,abs(edge)+noise*.095))*smoothstep(.03,.59,dmg);
  float aft=smoothstep(coreZ-1.6,coreZ,p.z+noise*.075);
  float engineDark=aft*smoothstep(.15,.87,failures.z);
  float hull=smoothstep(.07,.9,failures.w)*(.12+.42*smoothstep(-.3,.62,noise));
  float hot=exp(-abs(edge)*32.)*smoothstep(.27,.78,dmg)*(.48+heat*3.);
  light*=1.-max(max(.925*burnt,.96*engineDark),hull);
  // Impact-facing abrasion follows the skin while the craft rolls, including
  // any detached pieces. The glow cools but the scrape remains until repaired.
  vec3 radial=p*vec3(.45,1.15,.27);
  float facing=dot(radial,scar.xyz);
  float extent=smoothstep(.17,.81,facing+.06*noise);
  vec3 lines=p*vec3(22.,26.,2.)+soot*.58;
  vec3 footprint=fwidth(lines);
  float detail=1.-smoothstep(.45,1.45,max(footprint.x,footprint.y));
  float groove=mix(.08,smoothstep(.38,.84,scorch(lines)),detail)*smoothstep(-.36,.49,noise);
  float scuff=min(1.,scar.w*1.63)*extent;
  light*=1.-scuff*(.39+.24*noise);
  light+=scuff*groove*(vec3(.24,.21,.19)+vec3(4.3,.69,.073)*ember);
  light+=scuff*vec3(1.92,.25,.015)*ember*smoothstep(.24,.71,noise);
  light+=vec3(1.,.138,.008)*(hot+.21*burnt*max(0.,noise)+.11*engineDark);
 }
`
function panelBreaks(ship,rig,groups,uniforms){
 const saved=new Map(),original=[],temp=[]
 // Use the same tear boundary for the ship's near shadow and colour passes.
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
 depth.onBeforeCompile=s=>{
  Object.assign(s.uniforms,uniforms)
  s.vertexShader='attribute vec4 broken;varying vec4 cutPos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncutPos=broken;')
  s.fragmentShader=cut+s.fragmentShader.replace('void main() {','void main() { vec3 unusedLight=vec3(0.);charHull(unusedLight);')
 }
 depth.customProgramCacheKey=()=>'zenith-cut-depth-v1'
 rig.updateWorldMatrix(true,true)
 const inverse=rig.matrixWorld.clone().invert()
 ship.traverse(o=>{
  if(!o.isMesh||!o.geometry.attributes.position||!o.material||Array.isArray(o.material))return
  const source=o.material
  if(!(source.isMeshStandardMaterial||source.isMeshBasicMaterial))return
  // Re-entering the same course may reuse the compiled program. Keep its
  // uniform bindings private to this sortie, not attached to the hangar hull.
  if(!saved.has(source)){
   const mat=source.clone()
   const hook=source.onBeforeCompile,base=source.customProgramCacheKey()
   saved.set(source,mat)
   mat.customProgramCacheKey=()=>base+'/fracture'
   mat.onBeforeCompile=function(s,r){
    hook.call(this,s,r)
    Object.assign(s.uniforms,uniforms)
    s.vertexShader='attribute vec4 broken;varying vec4 cutPos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncutPos=broken;')
    s.fragmentShader=cut+s.fragmentShader.replace('#include <opaque_fragment>','charHull(outgoingLight);\n#include <opaque_fragment>')
   }
   mat.needsUpdate=true
  }
  const mat=o.material=saved.get(source)
  const mtx=inverse.clone().multiply(o.matrixWorld)
  const xyz=o.geometry.attributes.position,u=new Float32Array(xyz.count*4)
  const p=V()
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<xyz.count;i++){
   p.fromBufferAttribute(xyz,i).applyMatrix4(mtx)
   p.toArray(u,i*4);lo=min(lo,p.x);hi=max(hi,p.x)
  }
  // Flight-only buffers. Never write into a geometry cached by the hangar.
  original.push([o,o.geometry,source,o.customDepthMaterial])
  o.customDepthMaterial=depth
  const geometry=side=>{
   const geom=o.geometry.clone()
   const attr=new T.BufferAttribute(u.slice(),4)
   if(side)for(let j=3;j<u.length;j+=4)attr.array[j]=side
   geom.setAttribute('broken',attr)
   temp.push(geom);return geom
  }
  for(const {side,parts} of groups){
   if((side<0?-lo:hi)<uniforms.station.value.x-.19)continue
   const wing=new T.Mesh(geometry(side),mat)
   wing.applyMatrix4(mtx);wing.renderOrder=o.renderOrder
   parts.add(wing)
  }
  o.geometry=geometry(0)
 })
 return ()=>{
  original.forEach(([o,geometry,material,previous])=>{o.geometry=geometry;o.material=material;o.customDepthMaterial=previous})
  depth.dispose()
  for(const mat of saved.values())mat.dispose()
  temp.forEach(g=>g.dispose())
 }
}

function exposedSpar(rig,side,[x,y,z,h,w]){
 const geo=new T.BoxGeometry(),mat=new T.MeshStandardMaterial({roughness:.58,metalness:.69})
 const cut=new T.InstancedMesh(geo,mat,23),obj=new T.Object3D()
 cut.position.set(side*x,y,z)
 let i=0
 function add(dx,dy,dz,sx,sy,sz,color,angle=0){
  obj.position.set(dx*side,dy,dz)
  obj.scale.set(sx,sy,sz);obj.rotation.y=angle*side;obj.updateMatrix()
  cut.setMatrixAt(i,obj.matrix);cut.setColorAt(i++,new T.Color(color))
 }
 add(-.067,0,0,.18,h,w,0x171318)
 for(let k=0;k<11;k++){
  const f=k/10-.5
  add(.03,.007,f*w,.16+.15*sin(k*37)**2,h*.88,.041,0x92887b,sin(k*78)*.23)
  add(.052,sin(k*27)*h*.3,f*w,.21+.22*sin(k*23)**2,.023,.024,k%3?0xdb5a1b:0x867c70,cos(k*42)*.49)
 }
 rig.add(cut);cut.visible=false;return cut
}

function ejecta(rig,ix,station,damage){
 const geo=new T.BufferGeometry()
 const origin=[],seed=[]
 let s=643
 const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
 const [x,y,z]=station
 function puff(point,id,n){
  for(let i=0;i<n;i++){
   origin.push(...point)
   seed.push(id,rnd(),rnd(),rnd())
  }
 }
 for(const sign of [-1,1])puff([x*sign,y,z+.48],sign,56)
 const center=jets[ix].reduce((a,b)=>abs(a[0])<=abs(b[0])?a:b)
 puff([center[0],center[1]+center[3]*.85,center[2]],0,84)
 puff([0,0,0],2,430)
 geo.setAttribute('position',new T.Float32BufferAttribute(origin,3))
 geo.setAttribute('particle',new T.Float32BufferAttribute(seed,4))
 const u={failures:damage,clock:{value:0},blast:{value:-1},pixels:{value:800}}
 const mat=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 vertexShader:`
  attribute vec4 particle;uniform vec4 failures;uniform float clock,blast,pixels;
  varying vec4 tint;
  void main(){
   float id=particle.x,a=particle.y*6.283,b=particle.z,c=particle.w;
   float power=id<0.?failures.x:id>0.?failures.y:failures.z;
   float age=fract(b+clock*(1.8+1.5*c));
   vec3 p=position;
   bool dust=c>.78;
   float radius=dust?.23+age*.71:.014+c*.042;
   float alpha=(1.-age)*(dust?.245:3.2);
   if(id==2.){
    if(blast<0.){gl_Position=vec4(0.,0.,2.,1.);return;}
    float v=b*2.-1.,r=sqrt(1.-v*v);
    p+=vec3(cos(a)*r,v,sin(a)*r)*(1.-exp(-blast*1.6))*(dust?4.+c*3.:5.+c*25.);
    age=clamp(blast*(.63+c*.55),0.,1.);
    radius=dust?1.5+age*2.6:.04+c*.115;
    alpha=(dust?.064:6.)*pow(1.-age,2.);
   }else{
    if(blast>=0. || power<.12 || c>power+.28){gl_Position=vec4(0.,0.,2.,1.);return;}
    p+=vec3((cos(a)+id*.62)*age*1.45,.18+sin(a)*age*.88,age*(4.+c*2.7));
    alpha*=power*(.73+.27*sin(clock*37.+b));
   }
   vec4 eye=modelViewMatrix*vec4(p,1.);
   tint=vec4(mix(vec3(1.,.92,.56),vec3(1.,.109,.012),smoothstep(0.,.63,age+.19*b)),alpha*smoothstep(1.1,4.,-eye.z));
   gl_Position=projectionMatrix*eye;
   gl_PointSize=clamp(pixels*radius/max(1.,-eye.z),1.,250.);
  }`,
 fragmentShader:`
  varying vec4 tint;
  void main(){
   vec2 p=gl_PointCoord*2.-1.;
   float r=dot(p,p);
   gl_FragColor=vec4(tint.rgb,tint.a*(exp(-6.*r)+.072*exp(-2.*r))*(1.-smoothstep(.8,1.,r)));
  }`})
 const obj=new T.Points(geo,mat)
 obj.frustumCulled=false
 const size=new T.Vector2()
 obj.onBeforeRender=r=>u.pixels.value=r.getDrawingBufferSize(size).y
 rig.add(obj);return obj
}

export function makeFracture(scene,g,ship,rig,ix){
 const station=spars[ix],[x,y,z]=station
 const uniforms=breakUniforms(ix)
 const groups=[-1,1].map(side=>{
  const root=new T.Group(),parts=new T.Group()
  const pivot=V(side*(x+.5),y,z)
  parts.position.copy(pivot).negate()
  root.add(parts);root.visible=false;scene.add(root)
  return {side,root,parts,pivot,age:-1,cap:exposedSpar(rig,side,station),velocity:V()}
 })
 const restore=panelBreaks(ship,rig,groups,uniforms)
 const motes=ejecta(rig,ix,station,uniforms.failures)
 const u=motes.material.uniforms
 const globe=fireball(rig,u.blast)
 motes.renderOrder=3
 let blast=-1,disposed=false
 function reset(){
  blast=-1;ship.visible=true;motes.visible=globe.visible=false
  uniforms.failures.value.set(0,0,0,0)
  uniforms.edgeHeat.value.set(0,0)
  uniforms.scar.value.set(0,0,0,0);uniforms.ember.value=0
  for(const q of groups){q.age=-1;q.root.scale.setScalar(1);q.root.visible=q.cap.visible=false}
 }
 function update(dt){
  if(!g.damage||disposed)return
  const {left,right,engine,hull}=g.damage
  uniforms.failures.value.set(left,right,engine,hull)
  if(g.scar){
   const {direction:d,severity}=g.scar
   uniforms.scar.value.set(d.x,d.y,d.z,min(severity,2*max(hull,left,right,engine)))
   uniforms.ember.value=exp(-max(0,g.time-g.lastStrike)*2.1)
  }
  if(hull>=1&&!g.impact)blast=blast<0?0:blast+dt
  globe.visible=blast>=0
  ship.visible=blast<.092
  u.clock.value=g.time;u.blast.value=blast
  motes.visible=!!g.impact||max(left,right,engine)>.12||blast>=0
  for(const q of groups){
   const {root,side,pivot,velocity}=q
   if((side<0?left:right)<.75)continue
   if(q.age<0){
    root.position.copy(pivot).applyQuaternion(g.attitude).add(g.p)
    root.quaternion.copy(g.attitude)
    velocity.set(side*10.8,side<0?4.8:-3.6,3.8).applyQuaternion(g.attitude).add(g.v)
    q.age=0
   }else{
    q.age+=dt
    root.position.addScaledVector(velocity,dt)
    root.rotateZ(-side*dt*4.67);root.rotateY(side*dt*2.67);root.rotateX(dt*1.97)
   }
   root.visible=q.age<2.8
   root.scale.setScalar(1-T.MathUtils.smoothstep(q.age,2.2,2.8))
   q.cap.visible=blast<.092
   uniforms.edgeHeat.value.setComponent(side<0?0:1,exp(-q.age*2.31))
  }
 }
 function dispose(){
  if(disposed)return
  disposed=true;reset();restore()
  for(const q of groups){q.root.removeFromParent();q.cap.removeFromParent();q.cap.dispose();q.cap.geometry.dispose();q.cap.material.dispose()}
  globe.removeFromParent();globe.geometry.dispose();globe.material.dispose()
  motes.removeFromParent();motes.geometry.dispose();motes.material.dispose()
 }
 reset()
 function prime(renderer,target,camera){
  const staging=new T.Scene(),last=renderer.getRenderTarget()
  staging.fog=scene.fog;staging.add(motes,globe)
  globe.visible=motes.visible=true;u.blast.value=.42
  staging.position.copy(camera.position).addScaledVector(camera.getWorldDirection(V()),25)
  try {
   renderer.setRenderTarget(target);renderer.render(staging,camera)
  } finally {
   renderer.setRenderTarget(last);rig.add(motes,globe)
   u.blast.value=-1;reset()
  }
 }
 return {update,reset,dispose,prime}
}

// Integrate a turbulent, expanding gas volume in view space. Hot inner gas
// remains visible through the gaps of the cooling outer shell.
function fireball(rig,blast){
 const bytes=new Uint8Array(32**3)
 let seed=6857
 for(let i=0;i<bytes.length;i++)bytes[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)>>>24
 const tex=new T.Data3DTexture(bytes,32,32,32)
 tex.format=T.RedFormat;tex.minFilter=tex.magFilter=T.LinearFilter
 tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;tex.needsUpdate=true
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{field:{value:tex},blast},
 vertexShader:`
  uniform float blast;
  varying vec2 plane;
  void main(){
   plane=position.xy*2.;
   vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
   center.xy+=plane*(1.5+5.4*(1.-exp(-4.2*blast))+blast*2.3);
   gl_Position=projectionMatrix*center;
  }`,
 fragmentShader:`
  uniform highp sampler3D field;
  uniform float blast;
  varying vec2 plane;
  float density(vec3 p){return texture(field,p).r-.5;}
  void main(){
   float d=dot(plane,plane);if(d>1.)discard;
   float depth=sqrt(1.-d), trans=1.;
   float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   vec3 col=vec3(0.);
   for(int i=0;i<22;i++){
    float z=depth*(1.-2.*(float(i)+jitter)/22.);
    vec3 p=vec3(plane,z);
    float r=length(p);
    vec3 q=p*(.21-.051*blast)+vec3(.21,.442-.057*blast,.5);
    float churn=density(q)+.52*density(q*2.28)+.27*density(q*4.59)+.13*density(q*10.3);
    float mass=.64-r+.68*churn;
    float alpha=.66*smoothstep(0.,.24,mass)*(1.-smoothstep(.77,1.,r));
    float temp=clamp(1.61-blast*1.09-r*.98+churn*.72,0.,1.);
    vec3 fire=vec3(4.2*temp*temp,1.42*pow(temp,4.),.37*pow(temp,9.));
    vec3 smoke=vec3(.028,.025,.035)*(.59+churn);
    col+=trans*alpha*(smoke+fire);trans*=1.-alpha;
    if(trans<.025)break;
   }
   gl_FragColor=vec4(col/max(1.-trans,.0001),(1.-trans)*(1.-smoothstep(1.03,1.77,blast)));
  }`})
 mat.addEventListener('dispose',()=>tex.dispose())
 const globe=new T.Mesh(new T.PlaneGeometry(1,1),mat)
 globe.frustumCulled=false;globe.visible=false
 rig.add(globe)
 return globe
}

// Reuse the exact fracture plane, impact direction and scorch pattern on Mars.
function breakUniforms(ix){
 const [x,y,z]=spars[ix]
 return {scar:{value:new T.Vector4(0,0,0,0)},ember:{value:0},station:{value:V(x,y,z)},failures:{value:new T.Vector4(0,0,0,0)},edgeHeat:{value:new T.Vector2()},coreZ:{value:max(...jets[ix].map(j=>j[2]))}}
}
export function surfaceDamage(ship,rig,ix,report){
 const u=breakUniforms(ix)
 const restorePanels=panelBreaks(ship,rig,[],u)
 let looseWing=null
 // Build the matching half only when the atmospheric rupture happens.
 // Share the curved hull material, but never edit the hull's cut attribute.
 function detachWing(side){
  const key=side<0?'left':'right'
  if(report?.mission!=='survey'||!report.damage||abs(side)!==1||report.damage[key]>=.75||looseWing)return null
  rig.updateWorldMatrix(true,true)
  const [x,y,z]=spars[ix],root=new T.Group()
  const pivot=rig.matrixWorld.clone().multiply(new T.Matrix4().makeTranslation(side*x,y,z))
  pivot.decompose(root.position,root.quaternion,root.scale)
  const inverse=pivot.invert()
  ship.traverse(o=>{
   const attr=o.geometry?.attributes.broken
   if(!o.isMesh||!attr)return
   let i=0
   while(i<attr.count&&side*attr.getX(i)<x-.19)i++
   if(i===attr.count)return
   const geo=o.geometry.clone(),cut=geo.attributes.broken
   for(let j=3;j<cut.array.length;j+=4)cut.array[j]=side
   const panel=new T.Mesh(geo,o.material)
   panel.applyMatrix4(inverse.clone().multiply(o.matrixWorld))
   panel.renderOrder=o.renderOrder
   root.add(panel)
  })
  report.damage[key]=1
  restore({},false)
  if(!root.children.length)return null
  looseWing=root
  root.dispose=()=>{
   if(looseWing!==root)return
   root.removeFromParent()
   for(const panel of root.children)panel.geometry.dispose()
   looseWing=null
  }
  return root
 }
 function dispose(){
  looseWing?.dispose()
  restorePanels()
 }
 function restore(s,patched){
  const d=report?.damage||{left:0,right:0,hull:.35,engine:.6}
  const axis=report?.direction||[0,0,1]
  u.failures.value.set(s.hull?0:d.left,s.hull?0:d.right,s.engines?0:d.engine,s.shield?0:d.hull)
  u.scar.value.set(...axis,s.shield ? 0 : patched ? .28 : .52 + .34*d.hull)
  u.ember.value=patched?0:.24
 }
 function impact(next){
  report=next
  restore({},false)
 }
 // CPU counterpart of charHull for the astronaut's contact grid. The tear
 // uses crack(vec3(0.,p.y,p.z)) in both the colour and shadow shaders.
 function contains({x,y,z}){
  const damage=x<0?u.failures.value.x:u.failures.value.y
  if(damage<.75)return true
  const tear=.55*sin(51*y+27*z)+.31*sin(43*y+99*z)+.14*cos(188*z+61*y)
  return abs(x)-u.station.value.x+.132*tear+.052*sin(z*7)<=0
 }
 return {restore,impact,contains,detachWing,dispose}
}
