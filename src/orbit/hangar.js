import * as T from 'three'
import {Reflector} from 'three/addons/objects/Reflector.js'
import {serviceHangar} from './hangar-service.js'

// Shallow metallic inspection deck with a filtered reflection and radial seams.
const floorShader={
 ...Reflector.ReflectorShader,
 vertexShader:`uniform mat4 textureMatrix;varying vec4 vUv;varying vec2 deck;
 void main(){
  deck=position.xy;
  vUv=textureMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
 fragmentShader:`
 varying vec4 vUv;varying vec2 deck;
 uniform bool reflected;
 uniform sampler2D tDiffuse;
 uniform vec3 color;
 void main(){
  vec2 uv=vUv.xy/vUv.w;
  float r=length(deck),a=atan(deck.y,deck.x);
  float grain=fract(sin(dot(floor(deck*133.),vec2(12.9898,78.233)))*43758.5453);
  vec3 light=vec3(0.);
  if(reflected)for(int i=0;i<12;i++){
   float angle=float(i)*2.4;
   vec2 delta=vec2(cos(angle),sin(angle)*2.3)*(.0022+.002*grain)*sqrt(float(i));
   light+=min(vec3(2.),texture2D(tDiffuse,uv+delta).rgb);
  }
  vec3 coat=vec3(.022,.036,.054)*(1.+.13*grain);
  float seam=min(abs(fract(r*.68)-.5),abs(fract(a*3.81972)-.5)*min(1.,r*.25));
  coat*=.46+.54*smoothstep(.001,.016,seam);
  vec3 outputRGB=coat+clamp(light,0.,14.)*.018;
  outputRGB*=.24+.76*smoothstep(.35,4.65,r);
  outputRGB+=color*.21*exp(-abs(r-5.14)*4.);
  gl_FragColor=vec4(clamp(outputRGB,.001,.46),1.);
 }`
}
export function hangar(scene,accent,renderer,raster,code,tex){
 const floor=new Reflector(new T.CircleGeometry(tex?5.39:38,144),{shader:floorShader,color:tex?0x775236:accent,textureWidth:820,textureHeight:410,multisample:0})
 floor.position.y=-1.8;floor.rotation.x=-Math.PI*.5;scene.add(floor)
 const mirror=floor.getRenderTarget(),reflect=floor.onBeforeRender
 mirror.texture.type=T.UnsignedByteType
 const uniforms=floor.material.uniforms
 uniforms.reflected={value:true}
 // Keep the turntable, alignment marks and seams without a second scene pass.
 scene.userData.deckReflection=enabled=>{
  if(uniforms.reflected.value===enabled)return
  uniforms.reflected.value=enabled
  uniforms.tDiffuse.value=enabled?mirror.texture:null
  floor.onBeforeRender=enabled?reflect:()=>{}
  if(!enabled)mirror.dispose()
 }
 const strip=new T.DirectionalLight(0x89caff,2.35);strip.position.set(-1,2,6);scene.add(strip)
 if(tex)return serviceHangar(scene,accent,raster,code,tex)
 const C=(v,gain=1)=>new T.Color(v).multiplyScalar(gain)
 const blue=C(0xbde9ff,2.7),dim=C(0x4a6687),black=C(0x0a111b),steel=C(0x202d3e),amber=C(0xff842e,3),paint=C(accent,1.7)
 const o=new T.Object3D(),pieces=[]
 function section(a,r,y,w,h,d,c){
  o.position.set(r*Math.sin(a),y,r*Math.cos(a));o.rotation.y=a;o.scale.set(w,h,d);o.updateMatrix()
  pieces.push([o.matrix.clone(),c])
 }
 const pi=Math.PI
 for(let i=0;i<48;i++){
  const a=i*pi/24
  section(a,19,1,2.6,18,.6,black)
  section(a,18.65,1.68,2.35,4.78,.45,steel)
  section(a,18.34,1.85,2.12,4,.25,black)
  section(a,17.82,3.9,2.5,.13,.2,dim)
  section(a,18,4.25,2.6,.15,.86,steel)
  section(a,17.8,5.4,2.1,.39,.32,blue)
  section(a,17.82,.02,2.34,.05,.12,i%4?dim:blue)
  section(a,18.13,-.71,2.6,.32,.55,steel)
  for(let n=0;n<4;n++)section(a+(n-1.5)*.022,18.1,2.23,.28,.063,.17,(i+n)%7===0?amber:dim)
  if(i%4===0){
   section(a,14.5,2.7,1.04,9,.74,black)
   section(a,14.12,2.7,.69,8.7,.12,steel)
   section(a,14.02,3,.12,4.8,.16,blue)
   section(a,13.94,.09,.3,.095,.15,amber)
   section(a,14.01,-.63,1.08,.32,.32,dim)
   section(a,9.3,-1.76,.84,.035,4.7,steel)
  }
  section(a,5.52,-1.774,i%4?.05:.12,.017,i%4?.28:.51,i%4?dim:blue)
  section(a,6.16,-1.781,.72,.016,.14,i%4?steel:paint)
  section(a,4.91,-1.776,.44,.018,.062,i%3?paint:dim)
 }
 const instances=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),pieces.length)
 pieces.forEach(([matrix,c],i)=>{instances.setMatrixAt(i,matrix);instances.setColorAt(i,c)})
 scene.add(instances)
 for(const [r,t,c] of [[5.15,.018,paint],[5.28,.01,dim],[5.91,.022,steel],[8.45,.026,dim]]){
  const ring=new T.Mesh(new T.TorusGeometry(r,t,6,180),new T.MeshBasicMaterial({color:c}))
  ring.position.y=-1.77;ring.rotation.x=-pi*.5;scene.add(ring)
 }
 const map=raster(768,256,c=>{
  c.textAlign='center';c.fillStyle='#9ab2cc';c.font='170px grid';c.fillText(code,384,171)
  c.fillStyle=accent;c.fillRect(145,198,478,8)
 })
 const signs=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
 for(let i=0;i<6;i++){
  const sign=new T.Mesh(new T.PlaneGeometry(6.2,2.06),signs)
  const a=(i+.5)*pi/3
  sign.position.set(17.2*Math.sin(a),1.55,17.2*Math.cos(a));sign.rotation.y=a+pi;scene.add(sign)
 }
 scene.fog=new T.FogExp2(0x050b16,.04)
}
