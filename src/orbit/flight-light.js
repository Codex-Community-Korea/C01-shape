import * as T from 'three'

// Two narrow reflections on the canopy arch and a few peripheral glints
// share one transparent draw. Nothing is added to the scene's light list.
function reflections(low){
 const xyz=[],uv=[],kind=[],indices=[]
 function pair(a,b,u,trail){
  const i=xyz.length/3
  xyz.push(...a,...b)
  uv.push(u,-1,u,1)
  kind.push(trail,trail)
  if(u>0)indices.push(i-2,i-1,i,i,i-1,i+1)
 }
 for(const side of [-1,1]){
  // Follow the inner lip from the side console towards the overhead bow.
  const arch=new T.CatmullRomCurve3([
   [.88,-.39,-.845],[.884,.04,-.963],[.657,.44,-.982],[.34,.745,-.982]
  ].map(([x,y,z])=>new T.Vector3(side*x,y,z)))
  for(let j=0;j<=24;j++){
   const u=j/24,p=arch.getPointAt(u),n=arch.getTangentAt(u)
   n.set(-n.y,n.x,0).normalize()
   pair(p.clone().addScaledVector(n,-.075).toArray(),p.addScaledVector(n,.075).toArray(),u,0)
  }
  const count=low?5:10
  for(let j=0;j<count;j++){
   const ray=[side,-.51+1.33*(j+.5)/count,(.618*j+(side<0 ? .27 : .73))%1]
   pair(ray,ray,0,1)
   pair(ray,ray,1,1)
  }
 }
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geometry.setAttribute('trail',new T.Float32BufferAttribute(kind,1))
 geometry.setIndex(indices)
 const material=new T.ShaderMaterial({
  uniforms:{levels:{value:new T.Vector4()},motion:{value:new T.Vector4()}},
  side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
  blending:T.AdditiveBlending,toneMapped:false,
  vertexShader:`
   attribute float trail;
   uniform vec4 levels,motion;
   varying vec2 edge;
   varying vec3 tint;
   void main(){
    edge=uv;
    float side=sign(position.x);
    float brake=levels.z;
    float impact=levels.w*clamp(.69+.62*side*motion.z+.24*position.y*motion.w,.04,1.);
    vec3 power=levels.x*vec3(.08,.59,1.)+levels.y*vec3(1.,.54,.14);
    if(trail>.5){
     float seed=position.z;
     float phase=fract(motion.x*(1.12+seed*.72)+seed);
     float lengthX=.057+.071*motion.y+.067*levels.y;
     float x=.65+phase*(.36+lengthX)-uv.x*lengthX;
     float y=position.y*x+uv.y*(.0017+.0022*seed);
     // Clip-space motion, with actual depth behind the instruments.
     vec4 eye=projectionMatrix*vec4(0.,0.,-1.21,1.);
     gl_Position=vec4(vec2(side*x,y)*eye.w,eye.zw);
     float fade=smoothstep(.0,.21,phase)*(1.-smoothstep(.74,1.,phase));
     tint=(power+vec3(.32,.76,1.)*motion.y*.12)*motion.y*fade*(1.-brake);
    }else{
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     tint=power*.6+brake*vec3(.36,.19,.77)+impact*vec3(1.22,.145,.045);
    }
   }`,
  fragmentShader:`
   varying vec2 edge;
   varying vec3 tint;
   void main(){
    float lip=1.-abs(edge.y);
    float ends=smoothstep(0.,.16,edge.x)*(1.-smoothstep(.78,1.,edge.x));
    float shine=lip*lip*(.23+.77*smoothstep(.8,1.,lip));
    gl_FragColor=vec4(tint,ends*shine);
   }`
 })
 const mesh=new T.Mesh(geometry,material)
 mesh.name='Flight canopy reflections'
 mesh.frustumCulled=false
 mesh.renderOrder=81
 return mesh
}

export function flightLight(g,low){
 let mesh,braking=false,brakeAt=0
 function reset(){
  if(mesh)mesh.visible=false
  braking=false
 }
 function update(pilot,visible,boostAge){
  if(!visible)return reset()
  const speed=T.MathUtils.smoothstep(g.speed,15,230)
  const slowing=g.brake||(g.reverse&&g.deltaV>0)
  if(slowing&&!braking)brakeAt=g.time
  braking=slowing
  const brake=slowing?Math.min(1,g.speed/25)*(.19+.81*Math.exp(-6*(g.time-brakeAt))):0
  const power=g.thrust>0&&!g.boost?g.power*(.23+2.5*(1-g.power))*g.engineOutput:0
  const boost=g.boost ? .56+.44*Math.exp(-6*boostAge) : .35*Math.exp(-10*boostAge)
  const age=g.time-g.lastStrike
  const hit=g.scar&&age>=0&&age<.42 ? (1-age/.42)**2 : 0
  if(!brake&&!power&&boost<.006&&!hit&&speed<.23)return reset()
  if(!mesh){
   mesh=reflections(low)
   pilot.add(mesh)
  }
  mesh.visible=true
  const {levels,motion}=mesh.material.uniforms
  levels.value.set(power,boost,brake,hit)
  motion.value.set(g.time,speed,g.scar?.direction?.x||0,g.scar?.direction?.y||0)
 }
 function dispose(){
  if(!mesh)return
  mesh.removeFromParent()
  mesh.geometry.dispose()
  mesh.material.dispose()
  mesh=null
 }
 return {update,reset,dispose}
}
