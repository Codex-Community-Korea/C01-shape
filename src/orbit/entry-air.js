import * as T from 'three'

const smooth=T.MathUtils.smoothstep
const handoff=3.4
// The incoming ship and its nozzles fit within 23 m of the final camera.
// Keep depth testing against the real hull, including in the manual views.
const radius=34

// Same world rays, lattice and descending wind as render/sky.js. Evaluate
// the broad dust banks at the shell vertices instead of every screen pixel.
const vertexShader=`
uniform float depth,drop;
uniform bool low;
varying vec4 scatter;
float h31(vec3 p){
 p=fract(p*.3183099+.1);p*=17.;
 return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
float n3(vec3 x){
 vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float bank(vec3 p){
 float a=.5,s=0.;
 for(int i=0;i<5;i++){
  if(low&&i==3)return s+.046875; // mean of the two omitted octaves
  s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;
 }
 return s;
}
void main(){
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 vec3 d=normalize(mat3(modelMatrix)*position);
 vec3 coord=vec3(d.x*3.8+drop*.18,d.y*10.+drop*.5,d.z*3.8);
 float field=bank(coord)+.3*bank(coord*2.8+vec3(2.,0.,drop*.21));
 float air=smoothstep(-.26,.54,-d.y+.30*field);
 vec3 dust=mix(vec3(.18,.059,.035),vec3(.95,.48,.235),clamp(field,0.,1.));
 float horizon=pow(max(0.,1.-max(d.y,-d.y*.19)),16.);
 vec3 sky=mix(vec3(.075,.167,.39),vec3(.62,.336,.357),horizon);
 // The flight buffer runs through a cooler grade, different exposure and
 // optional mip glow. Match the sunlit surface dust in display space.
 vec3 gain=low?vec3(1.88,1.23,.85):vec3(1.46,1.12,.835);
 vec3 light=mix(sky,dust,.93*air)*gain;
 float column=.35+.54*air+.32*field;
 scatter=vec4(light,1.-exp(-depth*column));
}`
const fragmentShader=`
varying vec4 scatter;
void main(){gl_FragColor=scatter;}`

// The first landing starts at dayTime .065. The surface sky does not
// advance while orbit owns the renderer, so derive its sunrise here.
const angle=.065*Math.PI*2
const sunDir=new T.Vector3(.82*Math.cos(angle),Math.sin(angle),.25*Math.cos(angle)+.3).normalize()
const noon=smooth(sunDir.y,.15,.86)
const sunColor=new T.Color(1,.72+.18*noon,.49+.31*noon)
const skyColor=new T.Color(.62,.336,.357).lerp(new T.Color(.075,.167,.39),.55)
  .lerp(new T.Color(.42,.58,1.09),.88)
const groundColor=new T.Color(.39,.215,.215)
const dustColor=new T.Color(.66,.32,.16)
const surfaceEnv=.55

export function entryAir(scene,g,camera){
 if(g.mission!=='survey'){
  const off=()=>{}
  off.dispose=off
  return off
 }
 const uniforms={depth:{value:0},drop:{value:0},low:{value:false}}
 const geometry=new T.SphereGeometry(radius,160,120)
 const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
  transparent:true,side:T.BackSide,depthTest:true,depthWrite:false,fog:false})
 const shell=new T.Mesh(geometry,material)
 shell.name='Entry dust'
 shell.frustumCulled=false
 shell.renderOrder=-1 // behind the sparks, exhaust, canopy and wing rupture
 scene.add(shell)
 // prepareFlight compiles the visible shell. On drivers without parallel
 // compilation, submit just one zero-alpha triangle during the warm view.
 let primed=false,active=false,disposed=false
 geometry.setDrawRange(0,3)
 shell.onAfterRender=(_renderer,_scene,view)=>{if(view===camera)primed=true}

 // The transparent planetary limb, stars and distant glints must be behind
 // the dust. Leave all pilot, vehicle and contact effects in their own order.
 const far=[]
 g.sky?.traverse(o=>{if(o.material?.transparent)far.push([o,o.renderOrder])})
 for(const o of scene.children)if(o.isPoints&&o.material.isPointsMaterial&&!o.material.fog&&
   o.material.vertexColors&&o.material.blending===T.AdditiveBlending)far.push([o,o.renderOrder])
 const fog=scene.fog,sun=g.fx?.sun
 const rim=scene.children.find(o=>o.isDirectionalLight&&o!==sun)
 const hemi=scene.children.find(o=>o.isHemisphereLight)
 const target=new T.Vector3()
 const base={fog:new T.Color(),sun:new T.Color(),sky:new T.Color(),ground:new T.Color(),
  offset:new T.Vector3()}
 let lastDensity,probe
 const reflections=new Map()
 function reflectHull(u){
  // Explicit flight probes bypass scene.environmentIntensity. A probe
  // can arrive after the impact if the last sky texture loads late.
  const texture=u>0?scene.userData.probe?.texture:undefined
  if(texture!==probe){
   for(const [m,value] of reflections)if(m.envMap===probe)m.envMapIntensity=value
   reflections.clear()
   probe=texture
   base.paint=0
   if(probe)g.entryShell?.traverse(o=>{
    const m=o.material
    if(!m?.isMeshStandardMaterial||m.envMap!==probe||reflections.has(m))return
    reflections.set(m,m.envMapIntensity)
    if(m.name!=='canopy'&&m.name!=='amber')base.paint=m.envMapIntensity
   })
  }
  if(!base.paint)return
  // Preserve the stronger response of the glass relative to the paint.
  const scale=T.MathUtils.lerp(1,surfaceEnv/base.paint,u)
  for(const [m,value] of reflections)if(m.envMap===probe)m.envMapIntensity=value*scale
 }
 function begin(){
  active=true
  for(const [o] of far)o.renderOrder=-2
  // localLight runs after makeGame. Capture only after those settings and
  // the pilot's last patch of survey mist have been applied.
  if(fog?.isFogExp2){base.fog.copy(fog.color);base.density=fog.density}
  if(sun){
   base.sun.copy(sun.color);base.key=sun.intensity
   base.offset.subVectors(sun.position,sun.target.position)
   base.length=base.offset.length()
   target.copy(sunDir).multiplyScalar(base.length)
  }
  if(rim)base.rim=rim.intensity
  if(hemi){base.sky.copy(hemi.color);base.ground.copy(hemi.groundColor);base.fill=hemi.intensity}
  base.env=scene.environmentIntensity
 }
 function lighting(u){
  if(sun){
   sun.position.copy(base.offset).lerp(target,u).normalize().multiplyScalar(base.length).add(sun.target.position)
   sun.color.copy(base.sun).lerp(sunColor,u)
   sun.intensity=T.MathUtils.lerp(base.key,3.4+.89*(1-noon),u)
  }
  if(rim)rim.intensity=base.rim*(1-u)
  if(hemi){
   hemi.color.copy(base.sky).lerp(skyColor,u)
   hemi.groundColor.copy(base.ground).lerp(groundColor,u)
   hemi.intensity=T.MathUtils.lerp(base.fill,1.39,u)
  }
  scene.environmentIntensity=T.MathUtils.lerp(base.env,surfaceEnv,u)
  reflectHull(u)
 }
 function reset(){
  if(!active)return
  active=false
  for(const [o,order] of far)o.renderOrder=order
  if(fog?.isFogExp2&&fog.density===lastDensity){
   fog.color.copy(base.fog);fog.density=base.density
  }
  lighting(0)
  uniforms.depth.value=uniforms.drop.value=0
  geometry.setDrawRange(0,3)
 }
 function update(){
  if(disposed)return
  const t=g.mission==='survey'?Math.min(handoff,g.impact?.elapsed??0):0
  if(!(t>1.95)){
   reset()
   shell.visible=!primed
   return
  }
  if(!active)begin()
  // At peak density the distance fog absorbs less than 1% of the light
  // from the ship at 17 m, versus 95% from distant rocks at 300 m.
  if(fog?.isFogExp2){
   const mist=smooth(t,1.95,3.13)
   fog.color.copy(base.fog).lerp(dustColor,mist)
   lastDensity=fog.density=T.MathUtils.lerp(base.density,.0058,mist)
  }
  lighting(smooth(t,2.53,3.36))
  shell.position.copy(camera.position)
  shell.visible=true
  uniforms.low.value=!!scene.userData.lowPower
  uniforms.drop.value=t-handoff
  const u=smooth(t,2.25,3.36)
  uniforms.depth.value=.85*u+6.4*u*u*u*u
  geometry.setDrawRange(0,u>0?Infinity:3)
 }
 update.dispose=()=>{
  if(disposed)return
  reset()
  disposed=true
  shell.removeFromParent()
  geometry.dispose();material.dispose()
 }
 return update
}
