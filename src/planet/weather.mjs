import * as T from 'three'

// One batch of soft wind-blown grains, ice crystals and hot sparks.
// Dimensions are half-extents in metres, even at low viewport resolutions.
const vertexShader=`
attribute vec4 origin;
attribute vec4 shape;
uniform vec3 pilot;
varying vec2 local;
varying vec2 appearance;
void main(){
  local=position.xy;
  vec3 center=origin.xyz;
  vec3 sight=pilot-cameraPosition;
  float u=clamp(dot(center-cameraPosition,sight)/max(.01,dot(sight,sight)),0.,1.);
  float gap=distance(center,cameraPosition+u*sight);
  float visibility=smoothstep(.65,2.4,distance(center,cameraPosition));
  if(shape.w<.5) visibility*=smoothstep(.9,2.5,gap);
  appearance=vec2(shape.y*visibility,shape.z);
  vec4 eye=viewMatrix*vec4(center,1.);
  eye.xy+=local*vec2(origin.w,shape.x);
  gl_Position=projectionMatrix*eye;
}`

const fragmentShader=`
uniform float daylight;
varying vec2 local;
varying vec2 appearance;
void main(){
  float r=dot(local,local);
  if(r>=1.) discard;
  float a=appearance.x*(1.-r)*(1.-r);
  float kind=appearance.y;
  vec3 color=mix(vec3(.16,.092,.105),vec3(1.,.53,.19),daylight);
  if(kind>.5) color=mix(vec3(.14,.37,.66),vec3(.65,1.1,1.65),daylight);
  if(kind>1.5){
    a*=.55+2.*exp(-12.*r);
    color=kind>2.5 ? mix(vec3(3.,1.22,.24),vec3(1.8,.105,.008),sqrt(r)) : color*1.5;
  }
  gl_FragColor=vec4(color,min(1.,a));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const fract=n=>n-Math.floor(n)
const clamp=n=>Math.min(1,Math.max(0,n))
const sand=0,mist=1,ice=2,ember=3
const vortices=[[-9,-8],[17,-19],[-15,22],[26,7]]

export function createWeather(scene,ground){
  const site=id=>ground.districts?.find(d=>d.id===id)
  const storm=site('storm'),polar=site('polar'),volcano=site('volcano')
  const delta=d=>d-ground.size*Math.round(d/ground.size)
  const strength=(p,d,r)=>d?clamp(2-2*Math.hypot(delta(p.x-d.x),delta(p.z-d.z))/r):0
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  // 15² ambient cells, four columns of 48, up to 32 contact particles.
  const buffer=()=>new T.InstancedBufferAttribute(new Float32Array(450*4),4).setUsage(T.DynamicDrawUsage)
  const origin=buffer(),shape=buffer()
  geometry.setAttribute('origin',origin)
  geometry.setAttribute('shape',shape)
  const pilot=new T.Vector3()
  const daylight={value:1}
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,
    uniforms:{pilot:{value:pilot},daylight},transparent:true,depthWrite:false})
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.name='Frontier weather'
  scene.add(mesh)

  let count
  function emit(x,y,z,w,h,a,kind,contact=0){
    if(a<.003)return
    origin.setXYZW(count,x,y,z,w)
    shape.setXYZW(count++,h,a,kind,contact)
  }
  // Advect the lattice itself so walking through a flurry doesn't drag it
  // along with the camera. Both pitches divide the wrapped world.
  function drift(p,time,low,kind,power){
    const dusty=kind===sand,cold=kind===ice
    const pitch=low?4:3,n=low?5:7
    const wind=time*(dusty?7.6:cold?1.4:.32)
    const ix=Math.floor((p.x-wind)/pitch),iz=Math.floor(p.z/pitch)
    for(let i=ix-n;i<=ix+n;i++)for(let j=iz-n;j<=iz+n;j++){
      const a=fract((delta(i*pitch)*113+delta(j*pitch)*293)/512)
      const b=fract(a*31.73)
      const t=fract(time*(.23+.16*b)+a*7)
      const x=(i+a)*pitch+wind,z=(j+b)*pitch+.4*Math.sin(a*17+time)
      const fade=power*clamp((n*pitch-Math.hypot(x-p.x,z-p.z))/6)
      if(!fade)continue
      const y=ground.height(x,z)
      if(dusty){
        const size=.4+b*2.4
        emit(x,y+.13+a*a*1.5,z,size,size*(.09+.18*a),fade*(.18+.24*b),sand)
      }else if(cold&&a<.2){
        emit(x,y+.25+.28*b,z,2.7,.54,fade*.22,mist)
      }else{
        const h=cold?3.8*(1-t):4.8*t
        const s=.045+.107*b
        emit(x,y+h,z,s,s*(cold?1.1:1.8),fade*Math.sin(t*Math.PI),kind)
      }
    }
  }
  function columns(p,time,low,power){
    const n=low?24:48
    for(let i=0;i<vortices.length;i++){
      const x=storm.x+vortices[i][0]+1.8*Math.sin(.53*time+i)
      const z=storm.z+vortices[i][1]+Math.cos(.68*time+i)
      const fade=power*clamp((53-Math.hypot(x-p.x,z-p.z))/18)
      if(!fade)continue
      const y=ground.height(x,z)
      for(let k=0;k<n;k++){
        const t=fract(k/n+time*.18)
        const angle=17*t-6*time+i+(k%2)*Math.PI
        const r=.24+1.5*t*t+.9*Math.exp(-18*t)
        const w=(.55+.6*r)*(low?1.21:1)
        const dx=r*Math.cos(angle)+t*(1.2+Math.sin(7*t+time))
        emit(x+dx,y+t*(7+i),z+r*Math.sin(angle),w,w*.63,
          fade*(1-t*t)*.54,sand)
      }
    }
  }
  function lift(p,time,low,riding,yaw,speed,frost){
    const drive=Math.abs(speed)
    if(!p.grounded||drive<.18||Math.abs(p.y-ground.height(p.x,p.z))>.1)return
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    const n=(low?4:8)*(riding?4:2)
    const power=clamp(drive/(riding?9:3))
    for(let i=0;i<n;i++){
      const a=fract(.618*i),t=fract(time*(riding?2.3:3.6)+a)
      const side=(i%2?1:-1)*((riding?.94:.12)+t*(.1+.38*a))
      const rear=riding?(i%4<2?-.95:.95):0
      const back=rear+speed*t*(riding?.19:.09)
      const x=p.x+side*cos-back*sin,z=p.z+side*sin+back*cos
      const w=(riding?.28:.1)*(1+1.4*t)
      const h=.04+w*(.3+.68*Math.sin(t*Math.PI))
      emit(x,ground.height(x,z)+h*.77,z,w,h,power*(1-t)*.56,frost>.5?mist:sand,1)
    }
  }
  function reset(){
    count=geometry.instanceCount=0
    mesh.visible=false
  }
  function update({time,player:p,walking,riding,yaw=p.heading??0,speed=p.speed??0,low,hour=12,gust}){
    reset()
    if(!ground.districts||(!walking&&!riding))return
    pilot.set(p.x,p.y+.92,p.z)
    daylight.value=clamp(.5+1.9*Math.cos((hour-12)*Math.PI/12))
    const storminess=strength(p,storm,244),frost=strength(p,polar,264),heat=strength(p,volcano,108)
    if(storminess){
      // The field instrument provides the actual wind level during K surveys.
      const wind=gust??(.5-.5*Math.cos(2.15*time))
      drift(p,time,low,sand,storminess*(.28+.96*wind))
      columns(p,time,low,storminess*(.62+.58*wind))
    }else if(frost)drift(p,time,low,ice,frost)
    else if(heat)drift(p,time,low,ember,heat)
    lift(p,time,low,riding,yaw,speed,frost)
    if(!count)return
    geometry.instanceCount=count
    origin.needsUpdate=shape.needsUpdate=true
    mesh.visible=true
  }
  function dispose(){
    scene.remove(mesh)
    geometry.dispose()
    material.dispose()
  }
  reset()
  return {update,reset,dispose}
}
