import * as T from 'three'

// The camera never carries the particles. Their coordinates are periodic in
// world space. Only the shutter's trailing edge depends on relative velocity.
export function wake(scene,g,xyz){
 const positions=[],ends=[]
 for(let i=0;i<xyz.length;i+=3){
  const p=xyz.slice(i,i+3)
  positions.push(...p,...p);ends.push(0,1)
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geometry.setAttribute('tail',new T.Float32BufferAttribute(ends,1))
 const tint=[0xbeefff,0xffe8ce,0xffbb74,0xff9f45,0xb6deff,0xd4ffff,0xafd6ff,0xff6118,0xffdfbf,0xffc8fa][g.route]
 const wind=new T.Vector3()
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{drift:{value:wind},dustTint:{value:new T.Color(tint)},t:{value:0},rise:{value:g.route===7?9:g.route===4?-5:0}},
  vertexShader:`uniform vec3 drift; uniform float t,rise; attribute float tail; varying float glow;
  void main(){
   vec3 d=mod(position+vec3(0.,t*rise,0.)-cameraPosition+85.,170.)-85.;
   float l=length(d);
   float size=fract(dot(position,vec3(13.3,7.2,4.2)));
   glow=(1.-smoothstep(34.,82.,l))*smoothstep(5.,14.,l)*(1.-tail)*(.04+.61*size*size);
   vec3 q=d+cameraPosition+tail*drift*(.005+.009*size);
   gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
  }`,
  fragmentShader:`uniform vec3 dustTint;varying float glow;void main(){gl_FragColor=vec4(dustTint,glow);}`})
 g.dust=new T.LineSegments(geometry,mat);g.dust.frustumCulled=false;scene.add(g.dust)
 g.animate.push(()=>{
  wind.copy(g.v);wind.y-=mat.uniforms.rise.value
  if(g.route===8)wind.sub(g.wind)
  mat.uniforms.t.value=g.time
 })
}

// Vary strata and mineral inclusion colours across the belt. The same
// positions drive the day and night sides, including tumbling fragments.
export function minerals(m,route){
 if(![0,1,3].includes(route))return
 m.customProgramCacheKey=()=>'mineral'+route
 const ice=route===0,hot=route===3
 if(ice){m.roughness=.34;m.metalness=.17}
 m.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 crystal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncrystal=position;')
  s.fragmentShader='varying vec3 crystal;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   float ore=texture2D(map,vMapUv*2.15+vec2(.31,.48)).r;
   float layer=dot(crystal,vec3(13.,24.,4.))+ore*3.+sin(crystal.z*14.);
   float pores=smoothstep(.21,.63,ore);
   ${ice?`
    vec3 water=mix(vec3(.048,.14,.21),vec3(.84,.96,1.),pores);
    diffuseColor.rgb=water*(.17+diffuseColor.rgb*1.16);
    float edge=pow(1.-clamp(dot(normalize(vViewPosition),normalize(vNormal)),0.,1.),3.);
    totalEmissiveRadiance+=vec3(.045,.19,.29)*(.58*edge+pores*.14);
   `:hot?`
    float lava=pow(clamp(1.-abs(sin(layer*.55)),0.,1.),11.)*pores;
    totalEmissiveRadiance+=vec3(2.,.12,.005)*lava;
    diffuseColor.rgb*=vec3(.61,.45,.36);
   `:`
    float band=smoothstep(.52,.88,sin(layer));
    diffuseColor.rgb*=mix(vec3(.51,.56,.67),vec3(1.52,1.02,.68),pores*.84+band*.16);
    diffuseColor.rgb*=.86+.14*cos(3.*layer);
   `}
  `)
 }
}

// Flowing prominences skimming the solar limb, drawn as twisted strands.
// No billboards. Every arch is tangent to the photosphere at its two feet.
export function prominences(parent,radius,g){
 // Each strand shares its interior endpoints. Keep strands disconnected,
 // including where the next one begins at the same foot of an arch.
 const arches=37,threads=32,segments=40,count=arches*threads*(segments+1)
 const points=new Float32Array(count*3),hues=new Float32Array(count*3),phase=new Float32Array(count*2)
 const indices=new Uint16Array(arches*threads*segments*2)
 let vertex=0,index=0
 let seed=65
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const view=parent.position.clone().negate().normalize()
 const axis=new T.Vector3(0,1,0).cross(view).normalize(),up=view.clone().cross(axis)
 const p=new T.Vector3()
 const angle=Math.acos(radius/parent.position.length())
 for(let arch=0;arch<arches;arch++){
  const theta=rand()*Math.PI*2
  const outward=axis.clone().multiplyScalar(Math.cos(theta)).addScaledVector(up,Math.sin(theta))
  const tangent=view.clone().cross(outward)
  const normal=outward.clone().multiplyScalar(Math.sin(angle)).addScaledVector(view,Math.cos(angle))
  const width=.017+rand()**2*.087,height=.012+rand()**3*.142
  for(let thread=0;thread<threads;thread++){
   const pitch=rand(),tilt=rand()*.48-.24
   const green=.097+.42*pitch**4,offsetPhase=thread*2.31+arch*.35
   for(let j=0;j<=segments;j++){
    const u=j/segments,a=Math.PI*u,arc=Math.sin(a),offset=width*Math.cos(a)*(.74+pitch*.33)
    p.copy(normal).multiplyScalar(1+arc*height*(.79+.29*pitch)-.005)
    p.addScaledVector(tangent,offset+tilt*arc*height)
    p.addScaledVector(view,Math.sin(a*3)*width*.19+pitch*.009)
    p.multiplyScalar(radius).toArray(points,vertex*3)
    hues[vertex*3]=1.8;hues[vertex*3+1]=green;hues[vertex*3+2]=.004
    phase[vertex*2]=u;phase[vertex*2+1]=offsetPhase
    if(j){indices[index++]=vertex-1;indices[index++]=vertex}
    vertex++
   }
  }
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(new T.BufferAttribute(indices,1))
 for(const [name,a,n] of [['position',points,3],['tint',hues,3],['phase',phase,2]])geo.setAttribute(name,new T.BufferAttribute(a,n))
 const time={value:0}
 parent.add(new T.LineSegments(geo,new T.ShaderMaterial({
  uniforms:{time},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`attribute vec3 tint;attribute vec2 phase;varying vec3 fire;uniform float time;
  void main(){
   float f=.5+.5*sin(phase.x*27.+phase.y-time*3.7);
   fire=tint*(.041+.37*f*f);
   vec3 q=position*(1.+.0018*sin(phase.x*21.+.1*phase.y+time*1.6));
   gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
  }`,fragmentShader:`varying vec3 fire;void main(){gl_FragColor=vec4(fire,1.);}`
 })))
 g.animate.push(()=>time.value=g.time)
}
