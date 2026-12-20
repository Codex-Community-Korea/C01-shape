import * as T from 'three'
import {line} from './circuits.mjs'

// Seamless cellular field and a softer shaping channel, packed in a single 3D lookup.
function volume(rand){
 const n=64,cells=8,data=new Uint8Array(n**3*2),features=Float32Array.from({length:cells**3*4},rand)
 let idx=0
 for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=i/8,y=j/8,z=k/8,a=x|0,b=y|0,c=z|0
  let d=5,f=0,weight=0
  for(let w=c-1;w<=c+1;w++)for(let v=b-1;v<=b+1;v++)for(let u=a-1;u<=a+1;u++){
   const h=4*((u&7)+8*(v&7)+64*(w&7))
   const dx=x-u-features[h],dy=y-v-features[h+1],dz=z-w-features[h+2]
   const r=dx*dx+dy*dy+dz*dz
   d=Math.min(d,r)
   const frac=Math.max(0,1-r*.48)**3
   weight+=frac;f+=frac*features[h+3]
  }
  data[idx++]=Math.max(0,255*(1-Math.sqrt(d)))
  data[idx++]=255*f/Math.max(.001,weight)
 }
 const tex=new T.Data3DTexture(data,n,n,n)
 tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
 tex.format=T.RGFormat;tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true
 return tex
}
const vs=`
varying vec3 viewRay;
void main(){
 viewRay=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
 gl_Position=vec4(position.xy,0.,1.);
}`
const fs=`
uniform highp sampler3D field;
uniform vec3 sun,discharge;
uniform float t,flash,freeMode;
varying vec3 viewRay;
vec2 sampleCell(vec3 p){return texture(field,p).rg;}
float shape(vec3 p){
 float z=-p.z;
 float shelter=freeMode*(1.-smoothstep(735.,1430.,z));
 vec2 axis=vec2(152.*sin(.00206*z),98.*sin(.00297*z)-36.*sin(.00469*z))*(1.-shelter);
 vec2 offset=(p.xy-axis)*vec2(.67,1.);
 float st=.5+.5*cos((z-335.)*.0114+t*.43);
 float gap=length(offset)-157.-shelter*128.+st*st*st*55.;
 float band=smoothstep(-80.,98.,gap);
 return band;
}
vec3 drift(vec3 p){
 vec2 ctr=vec2(380.,-840.);
 vec2 q=p.xz-ctr;
 float r2=dot(q,q);
 float a=(1.32+.18*sin(t*.19)) * exp(-r2*.0000085);
 p.xz=ctr+mat2(cos(a),sin(a),-sin(a),cos(a))*q;
 return p+vec3(-t*12.4+12.*sin(p.y*.019+t*.128),-t*2.1,t*5.5);
}
float mass(vec3 p){
 vec2 a=sampleCell(drift(p)*.00087);
 return (a.x*.77+a.y*.83+shape(p)*1.01-1.409);
}
float density(vec3 p){
 float a=mass(p);
 if(a<-.30)return 0.;
 vec3 q=drift(p)*.00316;
 vec2 b=sampleCell(q.yzx+vec3(0.,t*.011,0.));
 vec2 c=sampleCell(q*3.57);
 return clamp((a+.41*(b.x-.47)+.19*(c.x-.48)+.13*(b.y-.45))*4.5,0.,1.);
}
void main(){
 vec3 dir=normalize(viewRay);
 float mu=max(0.,dot(dir,sun)),halo=pow(mu,10.);
 vec3 sky=mix(vec3(.093,.036,.031),vec3(.037,.019,.06),smoothstep(-.14,.67,dir.y));
 sky+=vec3(1.,.53,.22)*(.033+.6*halo+4.3*pow(mu,99.)+13.*pow(mu,1570.));
 vec3 col=vec3(0.);float trans=1.,depth=0.;
 float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float shaft=0.;
 float dst=34.+jitter*7.;
 for(int i=0;i<53;i++){
  float ds=6.+.035*dst;
  vec3 p=cameraPosition+dst*dir;
  float a=density(p)*smoothstep(35.,113.,dst);
  if(i%4==0 && halo>.01){
   float cover=max(mass(p+sun*109.)+.17,0.);
   shaft+=trans*exp(-cover*8.)*.014;
  }
  if(a>.001){
   float l1=mass(p+sun*21.);
   float l2=mass(p+sun*80.);
   float l3=mass(p+sun*171.);
   float sunlight=exp(-7.8*max(l1+.085,0.)-4.3*max(l2+.14,0.)-2.4*max(l3+.114,0.));
   float scatter=exp(-2.2*max(l1,0.)-1.6*max(l2,0.)-1.2*max(l3,0.));
   float rim=pow(max(0.,1.-a),3.);
   vec3 skylight=mix(vec3(.007,.005,.014),vec3(.034,.035,.076),smoothstep(-230.,130.,p.y));
   vec3 direct=vec3(1.,.429,.156)*sunlight*(.54+halo*1.04+rim*.95);
   vec3 bounce=vec3(.112,.034,.012)*(.55*exp(-a*1.8)+.3*(1.-smoothstep(-290.,105.,p.y)));
   vec3 radiance=skylight+direct+bounce;
   radiance+=vec3(.156,.09,.072)*scatter*(.43+halo*1.7);
   radiance+=vec3(1.,.65,.36)*sunlight*pow(mu,42.)*(.25+rim*1.9);
   vec3 delta=(p-discharge)*vec3(1.,.44,1.);
   radiance+=vec3(.34,.63,1.)*flash*(.042+1.38*exp(-dot(delta,delta)*.000225));
   radiance=mix(radiance,sky,.24*smoothstep(390.,1140.,dst));
   float opacity=1.-exp(-ds*a*.071);
   depth+=trans*opacity*dst;
   col+=trans*opacity*radiance;trans*=1.-opacity;
   if(trans<.015)break;
  }
  dst+=ds;
 }
 gl_FragColor=vec4(col+sky*trans+vec3(1.,.54,.21)*shaft*halo,depth/1200.+trans);
}`

// March at a bounded resolution before opaque geometry. Gates, lighting filaments
// and the ship still render at full screen resolution.
export function jovian(scene,g,rand){
 const uniforms={field:{value:volume(rand)},sun:{value:g.light},discharge:{value:new T.Vector3()},t:{value:0},flash:{value:0},freeMode:{value:+g.free}}
 const pass=new T.Scene()
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs,depthTest:false,depthWrite:false}))
 quad.frustumCulled=false;pass.add(quad)
 // Narrow reconstruction kernel filters the ray sample offsets before the bloom pass.
 const resolve=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:{sky:{value:null}},
  vertexShader:`varying vec2 f;void main(){f=uv;gl_Position=vec4(position.xy,1.,1.);}`,
  fragmentShader:`
   varying vec2 f;uniform sampler2D sky;
   void main(){
    vec2 d=.73/vec2(textureSize(sky,0));
    vec3 a=texture2D(sky,f+d).rgb+texture2D(sky,f-d).rgb;
    vec3 b=texture2D(sky,f+vec2(-d.x,d.y)).rgb+texture2D(sky,f+vec2(d.x,-d.y)).rgb;
    gl_FragColor=vec4((a+b)*.25,1.);
   }`, depthWrite:false
 }))
 resolve.frustumCulled=false;resolve.renderOrder=-20;scene.add(resolve)
 // The volume stores its opacity-weighted distance in alpha. Distant gate
 // structures disappear into their actual local cloud colour, not a flat fog tint.
 const extent={value:new T.Vector2()}
 function haze(o){
  const mat=o.material
  if(!mat||!mat.fog)return
  const additive=mat.blending===T.AdditiveBlending
  mat.customProgramCacheKey=()=>additive?'storm-glow':'storm-solid'
  mat.onBeforeCompile=shader=>{
   shader.uniforms.cloudMap=resolve.material.uniforms.sky
   shader.uniforms.extent=extent
   shader.fragmentShader='uniform sampler2D cloudMap;uniform vec2 extent;\n'+shader.fragmentShader.replace('#include <fog_fragment>',`
    vec4 storm=texture2D(cloudMap,gl_FragCoord.xy/extent);
    float cover=smoothstep(230.,980.,vFogDepth);
    cover=max(cover,smoothstep(0.,220.,vFogDepth-max(245.,storm.a*1200.-75.))*.92);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,${additive?'vec3(0.)':'storm.rgb'},cover);
   `)
  }
 }
 if(!g.free)for(const gate of g.gates)gate.traverse(haze)
 let rt
 scene.onBeforeRender=(renderer,_,camera,target)=>{
  if(!target)return
  extent.value.set(target.width,target.height)
  if(!rt){
   rt=new T.WebGLRenderTarget(2,2,{type:target.texture.type,depthBuffer:false})
   resolve.material.uniforms.sky.value=rt.texture
  }
  const budget=scene.userData.lowPower?220000:680000
  const scale=Math.min(.85,Math.sqrt(budget/(target.width*target.height)))
  rt.setSize(Math.max(1,Math.round(target.width*scale)),Math.max(1,Math.round(target.height*scale)))
  const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
  renderer.setRenderTarget(rt)
  renderer.render(pass,camera)
  renderer.setRenderTarget(target,face,level)
 }
 const bolts=[]
 for(let i=0;i<15;i++){
  const points=[],light=[],z=290+i*358
  // Subdivide the main discharge into a bright filament with thinner leaders.
  let seed=i+27
  const wobble=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5
  function segment(a,b,power,n){
   if(n>0){
    const mid=a.clone().lerp(b,.46).add(new T.Vector3(wobble()*n*2,wobble()*n,wobble()*n))
    segment(a,mid,power,n-1);segment(mid,b,power,n-1)
   }else{
    points.push(a,b)
    for(let v=0;v<2;v++)light.push(power*.46,power*.74,power*1.48)
   }
  }
  const center=line(8,z,g.free)
  center.x+=(i%2?1:-1)*(116+rand()*115)
  let a=center.clone().add(new T.Vector3(0,295,0))
  for(let j=0;j<59;j++){
   const b=a.clone().add(new T.Vector3((rand()-.5)*30,-10,(rand()-.5)*21))
   const strength=(1.55+.7*wobble())*Math.sin(Math.PI*(j+.5)/59)
   segment(a,b,strength,2)
   if(j%4===1){
    let tip=b
    const s=rand()-.5
    for(let k=0;k<7;k++){
     const fork=tip.clone().add(new T.Vector3(s*25+18*(rand()-.5),-rand()*14,(rand()-.5)*16))
     segment(tip,fork,strength*.19*(1.-k/7),1)
     if(k===2||k===4){
      const leader=fork.clone().add(new T.Vector3(wobble()*54,-16+wobble()*10,wobble()*18))
      segment(fork,leader,strength*.027,2)
     }
     tip=fork
    }
   }
   a=b
  }
  const geometry=new T.BufferGeometry().setFromPoints(points)
  geometry.setAttribute('color',new T.Float32BufferAttribute(light,3))
  const bolt=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,color:new T.Color(33,33,33),transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  bolts.push({bolt,center});scene.add(bolt);haze(bolt)
 }
 resolve.material.addEventListener('dispose',()=>{
  quad.geometry.dispose();quad.material.dispose();uniforms.field.value.dispose();rt?.dispose()
 })
 const fill=new T.PointLight(0x99bcff,0,600,1.2);scene.add(fill)
 g.animate.push(()=>{
  if(!g.free)for(const gate of g.gates)gate.visible=gate.position.distanceToSquared(g.p)<1200**2
  let flash=0
  bolts.forEach(({bolt,center},i)=>{
   const phase=(g.time*1.31+i*.42+1.451)%2.42
   const power=phase<.13?1-phase*4:phase>.18&&phase<.32?.67-(phase-.18)*4.7:0
   const intensity=power*(1-T.MathUtils.smoothstep(g.p.distanceTo(center),180,890))
   bolt.visible=intensity>.01
   bolt.material.opacity=Math.max(0,intensity)
   if(intensity>flash){flash=intensity;uniforms.discharge.value.copy(center)}
  })
  fill.position.copy(uniforms.discharge.value);fill.intensity=flash*4900
  uniforms.t.value=g.time;uniforms.flash.value=g.lightning=flash
 })
}
