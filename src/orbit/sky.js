import {prominences} from './space-weather.js'
import {G} from '../core/state.js'
import * as T from 'three'
const V=(...p)=>new T.Vector3(...p)
export const solar=V(.77,.51,-.72).normalize()
const orbitVS=`varying vec3 v,n,p; varying vec2 st;
void main(){
 vec4 wp=modelMatrix*vec4(position,1.);
 v=cameraPosition-wp.xyz; n=mat3(modelMatrix)*normal; p=position; st=uv;
 gl_Position=projectionMatrix*viewMatrix*wp;
}`

// The shell follows the eye. A turn changes which bodies are on screen,
// but not which side of each triangle faces the eye. Partition once in
// local space (including Saturn's flattening), keeping a rim for rounding.
function visibleFaces(mesh){
 const {geometry,material}=mesh,side=material.side,sign=side===T.BackSide?-1:1
 const eye=mesh.worldToLocal(V()),a=V(),b=V(),c=V()
 const pos=geometry.attributes.position,indices=geometry.index.array
 const hidden=new indices.constructor(indices.length)
 let count=0
 for(let i=0;i<indices.length;i+=3){
  const ia=indices[i],ib=indices[i+1],ic=indices[i+2]
  a.fromBufferAttribute(pos,ia)
  b.fromBufferAttribute(pos,ib).sub(a)
  c.fromBufferAttribute(pos,ic).sub(a)
  const n=b.cross(c)
  const keep=sign*(n.dot(eye)-n.dot(a))>=-128*n.length()
  const dest=keep?indices:hidden,j=keep?count:i-count
  dest[j]=ia;dest[j+1]=ib;dest[j+2]=ic
  if(keep)count+=3
 }
 indices.set(hidden.subarray(0,indices.length-count),count)
 geometry.setDrawRange(0,count)
 // Restore the full sphere on approach, for an offset camera, or for
 // a different material pass. Changing the range never reuploads indices.
 const inverse=new T.Matrix4(),local=V()
 mesh.onBeforeRender=(_,scene,camera,geo,mat)=>{
  local.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert())
  const near=camera.isPerspectiveCamera&&mat.side===side&&!mat.wireframe&&local.distanceToSquared(eye)<64*64
  geo.setDrawRange(0,near?count:indices.length)
 }
}

// Keep the dust lanes fixed to the catalogue, but the last band of
// upper-atmosphere light level with the flight horizon. Both use the
// original sky draw and its existing, tier-sized Milky Way texture.
function flightSky(material,air) {
 material.onBeforeCompile=shader=>{
  shader.uniforms.airColumn=air
  shader.vertexShader='varying vec3 flightRay,galactic;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   galactic=normalize(position);
   flightRay=mat3(modelMatrix)*galactic;
  `)
  shader.fragmentShader='varying vec3 flightRay,galactic; uniform float airColumn;\n'+
   shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec3 ray=normalize(flightRay),axis=normalize(galactic);
    float dust=dot(diffuseColor.rgb,vec3(.25,.62,.13));
    float latitude=axis.y+.032*sin(axis.x*7.+axis.z*3.);
    float band=exp(-8.5*abs(latitude));
    float lane=exp(-50.*abs(latitude+.025*sin(14.*axis.z)));
    float knots=smoothstep(.001,.047,dust);
    vec3 nebula=mix(vec3(.21,.43,.88),vec3(.89,.43,.28),smoothstep(-.3,.6,axis.x));
    diffuseColor.rgb*=1.07+band*(.27+knots*.36)-lane*.32;
    diffuseColor.rgb+=nebula*band*(.005+.046*knots)*(1.-lane*.68);
    float limb=ray.y+.16-.082*ray.x*ray.x;
    float grazing=exp(-9.*abs(limb));
    float dawn=max(0.,dot(ray,vec3(.75,.12,-.64)));
    vec3 air=vec3(.045,.099,.25)*grazing+vec3(.49,.168,.066)*grazing*grazing*(.41+dawn);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.058,.055),airColumn*(1.-smoothstep(-.31,.02,limb)));
    diffuseColor.rgb+=air*airColumn;
   `)
 }
}

export function celestial(scene,g,tex,glow){
 // Pick the shell once per scene. Keep the same sky rotation and star seed
 // as the full-resolution camera, including on the title and final flyby.
 const low=scene.userData.lowPower ?? G.renderTier==='low'
 const detail=!low&&!g.cover
 const air={value:0}
 const shell=g.sky=new T.Group();scene.add(shell)
 const sky=new T.Mesh(new T.SphereGeometry(63500,64,32),new T.MeshBasicMaterial({
  map:tex('8k_stars_milky_way.jpg'),color:new T.Color(.68,.77,.98),side:T.BackSide,fog:false,depthWrite:false
 }))
 if(detail)flightSky(sky.material,air)
 sky.rotation.set(.12,.42+g.route,.8);sky.renderOrder=-20;shell.add(sky)
 // Star directions are independent of camera translation.
 let seed=1724
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const count=low?3600:9600,points=new Float32Array(count*3),colors=new Float32Array(count*3),sizes=new Float32Array(count)
 const palette=[0xb9d8ff,0xffe4c9,0xcde8ff,0xf8faff].map(rgb=>new T.Color(rgb)),color=new T.Color()
 for(let i=0;i<count;i++){
  const a=random()*6.283185,z=random()*2-1,r=Math.sqrt(1-z*z),k=random()**12
  points[i*3]=58000*Math.cos(a)*r;points[i*3+1]=z*58000;points[i*3+2]=58000*Math.sin(a)*r
  color.copy(palette[i%4]).multiplyScalar(.08+k*1.85).toArray(colors,i*3)
  sizes[i]=1.32+3.1*k
 }
 const stars=new T.BufferGeometry()
 for(const [key,data,sz] of [['position',points,3],['tint',colors,3],['size',sizes,1]])stars.setAttribute(key,new T.BufferAttribute(data,sz))
 shell.add(new T.Points(stars,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{airColumn:air},
  vertexShader:`attribute vec3 tint;attribute float size;varying vec3 hue;uniform float airColumn;
   void main(){
    hue=tint;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    gl_PointSize=size;
    ${detail?`
     hue*=1.-airColumn*(1.-smoothstep(-.21,.12,position.y/58000.));
     gl_PointSize+=smoothstep(3.35,4.4,size)*3.;
    `:''}
   }`,
  fragmentShader:`varying vec3 hue;void main(){
   vec2 d=gl_PointCoord-.5;
   float alpha=exp(-dot(d,d)*23.);
   ${detail?`
    float bright=smoothstep(1.,1.84,max(hue.r,hue.b));
    alpha=mix(alpha,exp(-dot(d,d)*62.)+.14*exp(-dot(d,d)*13.),bright);
   `:''}
   gl_FragColor=vec4(hue,alpha);
  }`})))
 const sunPos=solar.clone().multiplyScalar(44500)
 const sun=new T.Group();shell.add(sun);sun.position.copy(sunPos)
 if(g.route!==3 && !g.cover){
  glow(sun,0,0,0,0xffd5a2,21300,1.23);glow(sun,0,0,0,0xffeace,2930,5.3)
  glow(sun,0,0,0,0xfff8f2,12300,2.8).scale.y=128
 }
 const k=g.story||g.route===6?2:g.route
 const planet=new T.Group();shell.add(planet)
 const pos=g.cover?[.72,-.47,-1]:g.story?[.23,.0,-1]:[[-.44,.116,-1],[.53,-.43,-1],[-.49,-.34,-1],[.71,.55,-1]][k]
 planet.position.set(...pos).multiplyScalar(24600)
 if(g.story&&!g.cover){
  // Let the horizon overtake the tumbling ship before the low-altitude cut.
  const entry=planet.position.clone(),horizon=V(1800,-11300,-11250)
  g.animate.push(()=>{
   const u=T.MathUtils.smoothstep(g.impact?.elapsed??0,.28,3.4)
   planet.position.copy(entry).lerp(horizon,u)
   planet.rotation.y=u*.17
  })
 }
 planet.rotation.set([-.15,.11,-.1,0][k],0,[.34,-.42,.6,-.24][k])
 const sat=g.route===0,hot=g.route===3
 const radius=[10600,16600,15300,18000][k]
 const light=g.cover?V(-.38,.84,-.36).normalize():g.story?V(.78,.4,.17).normalize():hot?V(...pos).normalize():solar.clone()
 g.light=light
 const local=light.clone().applyQuaternion(planet.quaternion.clone().invert())
 const clock={value:0};g.animate.push(()=>{
  clock.value=g.time
  if(detail&&g.mission==='escape')air.value=1-T.MathUtils.smoothstep(-g.p.z,0,2260)
 })
 const uniforms={clock,light:{value:light},L:{value:local},sat:{value:sat},hot:{value:hot},
  map1:{value:tex(['saturn4096.jpg','2k_jupiter.jpg','2k_mars.jpg','2k_sun.jpg'][k])},
  rings:{value:sat?tex('8k_saturn_ring_alpha.png'):null},
  atmosphere:{value:new T.Color([0xffdeaa,0xffd3ad,0xff9358,0xff8216][k])}}
 const globe=new T.Mesh(new T.SphereGeometry(radius,low?96:180,low?56:110),new T.ShaderMaterial({uniforms,vertexShader:orbitVS,
  fragmentShader:`varying vec3 v,n,p; varying vec2 st;
  uniform vec3 light,L,atmosphere;uniform float clock;uniform bool sat,hot;uniform sampler2D map1,rings;
  void main(){
   vec3 N=normalize(n),P=normalize(p),E=normalize(v);
   float d=dot(N,light),f=clamp(1.-dot(N,E),0.,1.);
   vec3 base=texture2D(map1,st).rgb;
   if(hot){
    float fine=texture2D(map1,fract(st*vec2(8.,6.)+vec2(.0009*clock,.002*base.r))).g;
    float spots=texture2D(map1,fract(st*2.+.013*fine)).g;
    vec3 fire=base*vec3(3.15,1.46,.68)*(.64+.31*spots+.67*fine);
    ${detail?'fire+=vec3(1.5,.56,.09)*smoothstep(.3,.97,spots+fine*.42)*pow(f,2.);':''}
    gl_FragColor=vec4(fire*(1.-.56*f)+atmosphere*pow(f,5.)*2.2,1.);return;
   }
   float trans=1.;
   if(sat){
    // Intersect the ray from the surface to the sun with the equatorial plane.
    P.y*=.91;
    float t=-P.y/L.y; float r=length(P+t*L);
    float a=texture2D(rings,vec2((r-1.14)/1.17,.5)).a;
    if(t>0.&&r>1.14&&r<2.31)trans=exp(-a*1.7/max(.2,abs(L.y)));
    base*=1.+.038*sin(st.y*730.+.3*cos(95.*st.x))+.047*sin(171.*st.y);
   }
   vec3 reflected=base*vec3(.034,.041,.054)*(.55+1.4*pow(max(0.,1.-abs(P.y)),5.));
   vec3 direct=base*1.63*pow(max(.0,d),.71)*trans;
   vec3 rim=mix(atmosphere,vec3(.28,.54,.95),pow(f,4.))*(.67*pow(f,4.)+.041)*smoothstep(-.34,.48,d)*(.49+.51*trans);
   ${detail?`
    float twilight=1.-smoothstep(.0,.27,abs(d+.025));
    vec3 scattered=mix(atmosphere,vec3(.37,.64,1.),smoothstep(.07,.68,d));
    rim+=scattered*(.42*pow(f,12.)+.093*twilight*(.13+f))*smoothstep(-.16,.35,d)*trans;
    reflected+=sqrt(max(base,vec3(0.)))*vec3(.013,.021,.042)*twilight;
   `:''}
   gl_FragColor=vec4(direct+reflected+rim,1.);
   ${g.cover?'#include <colorspace_fragment>':''}
  }`}))
 if(sat)globe.scale.y=.91
 if(hot)planet.rotation.set(0,0,0)
 planet.add(globe);visibleFaces(globe)
 if(!hot){
  const haze=new T.Mesh(new T.SphereGeometry(radius*1.023,low?96:180,low?56:100),new T.ShaderMaterial({
   transparent:true,side:T.BackSide,blending:T.AdditiveBlending,depthWrite:false,
   uniforms,vertexShader:orbitVS,fragmentShader:`
    varying vec3 n,v; uniform vec3 light,atmosphere;
    void main(){
     vec3 N=normalize(n);
     float path=abs(dot(N,normalize(v)));
     float fringe=pow(clamp(path/.216,0.,1.),6.);
     gl_FragColor=vec4(.39,.65,1.,fringe*.28*smoothstep(-.28,.38,dot(N,light)));
     ${detail?`
      float sun=dot(N,light);
      vec3 scatter=mix(atmosphere,vec3(.37,.65,1.),smoothstep(-.06,.46,sun));
      float falloff=.17*fringe+.32*fringe*fringe+.066*sqrt(fringe);
      gl_FragColor=vec4(scatter,falloff*smoothstep(-.33,.38,sun));
     `:''}
    }`
  }))
  haze.scale.copy(globe.scale);planet.add(haze);visibleFaces(haze)
 }
 if(sat){
  const geo=new T.RingGeometry(radius*1.14,radius*2.31,440,1)
  const ring=new T.Mesh(geo,new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms,vertexShader:orbitVS,
   fragmentShader:`varying vec3 p;uniform sampler2D rings;uniform vec3 L;
   void main(){
    vec3 q=vec3(p.x,0.,p.y)/10600.;
    float u=(length(q)-1.14)/1.17;
    vec4 c=texture2D(rings,vec2(u,.5));
    vec3 ray=normalize(L*vec3(1.,1.1,1.));
    float b=length(q-ray*min(0.,dot(q,ray)));
    float shade=smoothstep(.991,1.012,b);
    vec3 albedo=c.rgb*mix(vec3(.032,.041,.062),vec3(1.55,1.43,1.25),shade);
    gl_FragColor=vec4(albedo,1.-pow(max(0.,1.-c.a),1.55));
   }`}))
  ring.rotation.x=Math.PI/2;planet.add(ring)
 }
 if(hot){
  prominences(planet,radius,g)
  glow(planet,0,0,0,0xff3905,83000,1.15)
 }
 // Small fictional airless moons use a lunar relief texture.
 for(const [x,y,z,r] of [[15500,-4300,-24900,1590],[-8700,3800,20800,2830]]){
  const moon=new T.Mesh(new T.SphereGeometry(r,low?40:80,low?24:56),new T.ShaderMaterial({
   uniforms:{b:{value:tex('2k_moon.jpg')},l:{value:light}},vertexShader:orbitVS,
   fragmentShader:`varying vec3 n;varying vec2 st;uniform vec3 l;uniform sampler2D b;
   void main(){vec3 a=texture2D(b,st).rgb;
    vec2 d=vec2(.001,.0);
    vec2 relief=vec2(texture2D(b,st+d).r-texture2D(b,st-d).r,texture2D(b,st+d.yx).r-texture2D(b,st-d.yx).r);
    float k=max(0.,dot(normalize(n),l));
    vec3 ice=mix(vec3(.16,.195,.23),a,.74);
    gl_FragColor=vec4(ice*(k*1.14+.01+clamp(dot(relief,vec2(.91,.45)),-.2,.2)*smoothstep(0.,.22,k)),1.);}`}))
  shell.add(moon);moon.position.set(x,y,z);visibleFaces(moon)
 }
}
