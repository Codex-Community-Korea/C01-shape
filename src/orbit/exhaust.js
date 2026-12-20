import * as T from 'three'

export const jetColors=[0x647eff,0x34aaff,0xff1ab4,0xff680e,0x4fffff,0xaa75ff]

const hot=new T.Color(0xb4eaff)
const restingTint=new WeakMap()

// flyCam owns length, visibility, motor loss and the starting power each frame.
// Keep even the widest bell clear of the chase camera. Only the throat opens.
export function pressureGlow(flames,heat,kick){
 for(const tail of flames){
  const u=tail.userData.drive
  const base=restingTint.get(tail)
  if(!tail.visible||!heat){
   u.tint.value.copy(base)
   continue
  }
  u.tint.value.copy(base).lerp(hot,.32*heat)
  u.power.value*=1+.32*heat+.22*kick
  const width=1+.054*heat+.062*kick
  tail.scale.x*=width
  tail.scale.y*=width
 }
}

// Integrate a short, transparent column of ionised gas in nozzle space. The
// optical path length changes with viewpoint, throttle and engine condition.
// A single back-facing box bounds the work; there are no intersecting cards.
export function plume(root,r,tint,ring=false){
 const mat=new T.ShaderMaterial({
  transparent:true,depthTest:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,
  uniforms:{clock:{value:0},tint:{value:new T.Color(tint)},power:{value:0},annular:{value:+ring}},
  vertexShader:`
  varying vec3 eye,exitPos;
  void main(){
   exitPos=position;
   eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:`
  uniform float clock,power,annular;
  uniform vec3 tint;
  varying vec3 eye,exitPos;
  void main(){
   vec3 ray=normalize(exitPos-eye);
   vec3 reciprocal=sign(ray)/max(abs(ray),vec3(.00001));
   vec3 nearV=min((vec3(-1.,-1.,0.)-eye)*reciprocal,(vec3(1.)-eye)*reciprocal);
   float start=max(0.,max(max(nearV.x,nearV.y),nearV.z));
   float path=length(exitPos-eye)-start;
   if(path<=0.)discard;
   vec3 stride=ray*(path/20.);
   vec3 p=eye+ray*start+stride*.5;
   vec3 result=vec3(0.);
   for(int j=0;j<20;j++){
    float t=clamp(p.z,0.,1.);
    float turbulence=sin(t*39.-clock*17.+p.x*6.)*.055+cos(t*76.-clock*28.+p.y*9.)*.027;
    float focus=cos(32.*sqrt(.1+t)+clock*1.9);
    float diameter=.46+.23*t+.063*focus+turbulence*t;
    float radius=length(p.xy);
    float edge=mix(radius,abs(radius-.69*exp(-t*1.9))*1.71,annular)/diameter;
    float density=exp(-edge*edge*3.6)*(1.-t)*(1.-t);
    float diamonds=pow(max(0.,.5+.5*focus),4.);
    float core=exp(-edge*edge*11.)*(.67+.6*diamonds);
    float fringe=exp(-edge*edge*1.45)*.095;
    result+=(tint*(density*1.41+fringe*(1.-t)*(1.-t))+vec3(.76,.91,1.)*core*pow(max(0.,1.-t),3.1))*(.83+turbulence*1.94);
    p+=stride;
   }
   float optical=min(1.33,2.35*path);
   gl_FragColor=vec4(result*(.16+.23*power)*optical*(1.-annular*.47),1.);
  }`
 })
 const box=new T.BoxGeometry(2,2,1).translate(0,0,.5)
 const gas=new T.Mesh(box,mat)
 const width=r*(ring?2.3:1.61)
 gas.scale.set(width,width,r*(ring?8.6:10.7))
 root.add(gas);root.userData.drive=mat.uniforms
 // Keep the original even when a lab comparison changes tint mid-burn.
 restingTint.set(root,mat.uniforms.tint.value.clone())
}
