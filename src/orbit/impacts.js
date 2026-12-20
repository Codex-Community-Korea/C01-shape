import * as T from 'three'

// Color of the incandescent filings, the broken surface, and the flash.
const palette={
 metal:[0xff8123,0xa8bad7,0xffb96d],
 rock:[0xff9739,0x927461,0xffc598],
 ice:[0x5cdbff,0x8ad8ff,0xcfefff],
 lava:[0xff4708,0x6e3a24,0xff802e]
}
const V=(...a)=>new T.Vector3(...a)
const {sin,cos,PI,exp,min}=Math
const sparkCount=208, dustCount=30, chipCount=38

// Camera-facing quads are extruded along the projected velocity in view space.
// The hot core and falloff share one draw call with the softer ejecta.
function spray(scene){
 const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1))
 const count=sparkCount+dustCount+1
 for(const key of ['originLife','motionSize','tintType']){
  const attr=new T.InstancedBufferAttribute(new Float32Array(4*count),4)
  geo.setAttribute(key,attr.setUsage(T.DynamicDrawUsage))
 }
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{age:{value:0},gravity:{value:0},observer:{value:V()}},
  vertexShader:`
  attribute vec4 originLife,motionSize,tintType;
  uniform float age,gravity;
  uniform vec3 observer;
  varying vec2 vUv;
  varying vec3 light;
  varying float kind;
  void main(){
   kind=tintType.w;
   float f=min(1.,age/originLife.w);
   float drag=kind==1.?2.6:.52;
   float decay=exp(-age*drag);
   vec3 velocity=motionSize.xyz;
   vec3 world=originLife.xyz+velocity*((1.-decay)/drag);
   world.y-=gravity*.5*age*age;
   vec4 p=viewMatrix*vec4(world,1.);
   float fade=smoothstep(.45,2.4,-p.z)*(1.-f);
   if(fade<.001){gl_Position=vec4(0.,0.,2.,1.);return;}
   vec3 v=mat3(viewMatrix)*(velocity*decay-observer-vec3(0.,gravity*age,0.));
   vec2 direction=v.xy+v.z*p.xy/max(.5,-p.z);
   float size=motionSize.w;
   if(kind==0.){
    float len=length(direction);
    vec2 a=len>.001?direction/len:vec2(0.,1.);
    vec2 b=vec2(-a.y,a.x);
    float width=max(size,.0017*(-p.z));
    float exposure=.016+min(.018,size*.146);
    float extent=width+min(2.3,len*min(exposure,age+.006));
    p.xy+=a*(position.y*extent)-b*position.x*width;
    light=tintType.rgb*fade*fade*min(1.,size/width);
   }else{
    p.xy+=position.xy*size*(kind==1.?.28+1.55*f:.67+.69*f);
    light=tintType.rgb*fade*fade;
   }
   vUv=uv;
   gl_Position=projectionMatrix*p;
  }`,
  fragmentShader:`
  varying vec2 vUv;
  varying vec3 light;
  varying float kind;
  void main(){
   vec2 q=2.*vUv-1.;
   float r=dot(q,q);
   float alpha;
   if(kind==0.){
    float w=q.x*q.x;
    alpha=(exp(-w*18.)+.24*exp(-w*3.5))*(1.-smoothstep(.3,1.,abs(q.y)))*(.65+.35*q.y);
   }else if(kind==1.){
    alpha=exp(-r*4.)*(1.-smoothstep(.53,1.,r));
   }else{
    alpha=exp(-r*150.)*2.+.45*exp(-r*10.)+.27*exp(-abs(q.y)*86.-q.x*q.x*4.);
   }
   gl_FragColor=vec4(light,alpha);
  }`
 })
 const obj=new T.Mesh(geo,mat)
 obj.frustumCulled=false;obj.visible=false;scene.add(obj)
 return obj
}

function burst(scene){
 const sparks=spray(scene)
 const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
  new T.ShaderMaterial({
   uniforms:{age:{value:0},glint:{value:new T.Color()}},
   vertexShader:`
    varying vec3 tint,eye;
    void main(){
     vec4 center=viewMatrix*instanceMatrix[3];
     // Suppress fly-throughs of near-field shards without clipping the vessel.
     float depth=smoothstep(1.1,5.4,-center.z);
     vec4 p=center+viewMatrix*instanceMatrix*vec4(position*depth,0.);
     eye=-p.xyz;
     tint=instanceColor;
     gl_Position=projectionMatrix*p;
    }`,
   fragmentShader:`
    uniform float age;
    uniform vec3 glint;
    varying vec3 tint,eye;
    void main(){
     vec3 N=normalize(cross(dFdx(eye),dFdy(eye)));
     vec3 E=normalize(eye);
     vec3 key=normalize(vec3(.22,.78,.53));
     float lambert=max(0.,dot(N,key));
     float rim=pow(max(0.,1.-abs(dot(E,N))),2.);
     float spec=pow(max(0.,dot(reflect(-E,N),key)),9.);
     vec3 rgb=tint*(.12+lambert*.96)+vec3(.64,.79,1.)*(rim*.8+spec*2.5);
     rgb+=glint*(.13+rim*1.7+spec*2.)*exp(-age*6.);
     gl_FragColor=vec4(rgb,1.);
    }`
  }),chipCount)
 chips.frustumCulled=false;chips.visible=false
 chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
 scene.add(chips)
 const pieces=Array.from({length:chipCount},()=>({p:V(),v:V(),scale:V(),spin:V()}))
 return {sparks,chips,pieces,t:0,alive:false}
}

export function makeImpacts(scene,g){
 const pool=[burst(scene),burst(scene)],o=new T.Object3D()
 const lamp=new T.PointLight(0xffffff,0,27,2)
 scene.add(lamp)
 let cursor=0,flash=0,seed=99
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 function reset(){
  for(const b of pool)b.alive=b.chips.visible=b.sparks.visible=false
  cursor=flash=lamp.intensity=0;seed=99
 }
 function hit(point,normal,speed,kind,velocity){
  const b=pool[cursor++%pool.length]
  const [hot,surface,white]=palette[kind]||palette.metal
  const bright=new T.Color(white)
  const metal=kind==='metal'
  // The aft strike starts behind the pilot. Carry a few torn strips past
  // the canopy with the initial ship velocity, then let them coast freely.
  const aft=metal&&g.mission==='survey'&&g.impact?.elapsed===0
  const forward=aft&&V(0,0,-1).applyQuaternion(g.attitude)
  const wing=aft&&V(1,0,0).applyQuaternion(g.attitude)
  const lift=aft&&V(0,1,0).applyQuaternion(g.attitude)
  const hitSide=aft&&g.scar.direction.x<0?-1:1
  const n=normal.clone().normalize()
  const tangent=velocity.clone().addScaledVector(n,-velocity.dot(n))
  const strength=min(1,Math.sqrt((speed+.022*tangent.length())/134))
  const origin=point.clone().addScaledVector(n,.23)
  const right=V().crossVectors(n,Math.abs(n.y)>.9?V(1,0,0):V(0,1,0)).normalize()
  const up=V().crossVectors(n,right),dir=V(),pos=V(),vel=V(),col=new T.Color()
  const gravity=[2,4,5,7].includes(g.route)?13:0
  const {sparks,chips,pieces}=b,geo=sparks.geometry
  Object.assign(b,{t:0,alive:true,gravity})
  sparks.material.uniforms.gravity.value=gravity
  sparks.material.uniforms.age.value=0
  chips.material.uniforms.glint.value.copy(bright)
  sparks.visible=chips.visible=true
  lamp.position.copy(origin).addScaledVector(n,1.6)
  lamp.color.set(white)
  lamp.intensity=flash=28+230*strength
  const streaks=Math.round(sparkCount*(.22+.78*strength))
  const dust=Math.round(dustCount*(.34+.66*strength))
  geo.instanceCount=streaks+dust+1
  chips.count=Math.round(chipCount*(.18+.82*strength))
  const {originLife,motionSize,tintType}=geo.attributes
  for(let i=0;i<geo.instanceCount;i++){
   const type=i<streaks?0:i<streaks+dust?1:2
   const a=rand()*PI*2
   dir.copy(right).multiplyScalar(cos(a)).addScaledVector(up,sin(a))
   pos.copy(origin).addScaledVector(dir,rand()*.8)
   let size,life
   if(type===0){
    const speedOut=(7+59*rand()**2)*(.47+strength*.68)
    vel.copy(dir).multiplyScalar(speedOut).addScaledVector(n,speedOut*(.05+.63*rand()))
    vel.addScaledVector(tangent,.37+rand()*.8)
    if(aft&&i<chips.count){
     const side=i%4?hitSide:-hitSide
     vel.copy(velocity).addScaledVector(forward,48+rand()*69)
       .addScaledVector(wing,side*(13+rand()*38)).addScaledVector(lift,rand()*45-16)
    }
    size=(.041+.123*rand()**2)*(.6+.5*strength)
    life=.26+rand()*.55
    col.set(metal&&i%7===0?0x6abfff:hot).lerp(bright,rand()**4).multiplyScalar((metal?5:3)+rand()*18)
   }else if(type===1){
    vel.copy(dir).multiplyScalar(6+rand()*15).addScaledVector(n,2+rand()*12)
    vel.addScaledVector(tangent,rand()*.77)
    size=(2+rand()*6)*(.54+.62*strength)
    life=.5+rand()*.62
    col.set(white).multiplyScalar((metal?.051:.092)*strength)
   }else{
    pos.copy(origin);vel.copy(tangent).multiplyScalar(.6)
    size=5+strength*10;life=.16
    col.set(white).multiplyScalar(.49+strength*2.45)
   }
   originLife.setXYZW(i,pos.x,pos.y,pos.z,life)
   motionSize.setXYZW(i,vel.x,vel.y,vel.z,size)
   tintType.setXYZW(i,col.r,col.g,col.b,type)
   if(i<chips.count){
    const piece=pieces[i]
    piece.p.copy(pos)
    if(aft)piece.v.copy(vel).lerp(velocity,.12+.31*rand())
    else piece.v.copy(vel).multiplyScalar(.35+.45*rand()).addScaledVector(tangent,.24)
    const scale=(.048+rand()**3*.32)*(.4+.77*strength)
    piece.scale.set(scale*(.57+rand()),scale*(metal?.1:.42),scale*1.5)
    piece.spin.set(7+12*rand(),9+11*rand(),-10+rand()*20)
    chips.setColorAt(i,col.set(surface).multiplyScalar(.42+rand()*1.8))
   }
  }
  chips.instanceColor.needsUpdate=true
  originLife.needsUpdate=motionSize.needsUpdate=tintType.needsUpdate=true
  moveChips(b)
 }
 function moveChips(b){
  const t=b.t,mesh=b.chips
  mesh.material.uniforms.age.value=t
  for(let i=0;i<mesh.count;i++){
   const p=b.pieces[i]
   o.position.copy(p.p).addScaledVector(p.v,t)
   o.position.y-=.5*b.gravity*t*t
   o.rotation.set(i+p.spin.x*t,p.spin.y*t,i+p.spin.z*t)
   o.scale.copy(p.scale).multiplyScalar(1-T.MathUtils.smoothstep(t,.56,1.18))
   o.updateMatrix();mesh.setMatrixAt(i,o.matrix)
  }
  mesh.instanceMatrix.needsUpdate=true
 }
 function update(dt){
  if(dt<=0)return
  if(flash>0){flash*=exp(-dt*14);if(flash<.05)flash=0;lamp.intensity=flash}
  for(const b of pool)if(b.alive){
   b.t+=dt
   if(b.t>=1.18){b.alive=b.chips.visible=b.sparks.visible=false;continue}
   b.sparks.material.uniforms.age.value=b.t
   b.sparks.material.uniforms.observer.value.copy(g.v)
   moveChips(b)
  }
 }
 // Warm both rendering pipelines in the offscreen buffer while loading.
 // Real hits use the same instanced attributes, lights and target format.
 function prime(renderer,target,camera){
  hit(V(0,0,-12),V(0,0,1),32,'ice',V(0,0,-12))
  const staging=new T.Scene()
  staging.fog=scene.fog
  const {sparks,chips}=pool[0]
  const lastTarget=renderer.getRenderTarget()
  staging.add(sparks,chips)
  try {
   renderer.setRenderTarget(target);renderer.render(staging,camera)
  } finally {
   scene.add(sparks,chips);renderer.setRenderTarget(lastTarget);reset()
  }
 }
 return {hit,update,reset,prime}
}
