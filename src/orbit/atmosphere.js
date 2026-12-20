import * as T from 'three'
import {jovian} from './jovian.js'
import {hole} from './circuits.mjs'
const noise=`
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
 float a=.51,s=0.;
 for(int i=0;i<5;i++){s+=a*noise(p);a*=.5;p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;}
 return s;
}
`
const skyVS=`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const blackHole=`
uniform sampler2D stars;
uniform vec3 centre;
uniform float t;
varying vec3 ray;
const float PI=3.14159265;
void main(){
 vec3 rd=normalize(ray),to=centre-cameraPosition;
 float size=171./length(to);
 vec3 f=normalize(to),right=normalize(cross(f,vec3(.25,1.,-.22))),up=cross(right,f);
 vec2 uv=vec2(dot(rd,right),dot(rd,up))/size;
 float r=length(uv),a=atan(uv.y,uv.x),depth=dot(rd,f);
 float warp=size*1.7/max(.32,r)*smoothstep(.0,.98,depth);
 vec3 n=normalize(rd-(rd-depth*f)*warp/max(.01,size*r));
 vec3 col=texture2D(stars,vec2(atan(n.z,n.x)/6.283+.5,asin(clamp(n.y,-1.,1.))/PI+.5)).rgb*1.3;
 float dust=fbm(n.xy*4.+n.z*3.8);
 col+=vec3(.043,.017,.078)*smoothstep(.37,.9,dust)*(.51+fbm(n.yz*24.+dust*2.));
 if(depth>0.){
  float doppler=.52+1.18*smoothstep(-2.,1.6,-uv.x);
  float bend=exp(-abs(uv.x)*.84);
  float projected=uv.y*5.7;
  float disc=length(vec2(uv.x,projected));
  // The upper and lower arcs approximate secondary images of the disc.
  float arc=abs(uv.y)-1.24*sqrt(max(0.,1.-uv.x*uv.x/3.1));
  float ring=length(vec2(uv.x,arc*5.8));
  float primary=exp(-max(0.,disc-1.35)*.46)*smoothstep(1.03,1.6,disc);
  float back=exp(-abs(arc)*5.7)*(1.-smoothstep(.95,1.78,abs(uv.x)))*(uv.y>0.?1.2:.32);
  float radius=mix(disc,ring,clamp(back,0.,1.));
  float flow=fbm(vec2(radius*8.+sin(a*5.-t)*.26,3.*sin(a-t*.54)+cos(a*.5)*1.5));
  float speed=1.15/pow(max(1.,radius),1.5);
  float phase=a-t*speed;
  float filaments=fbm(vec2(43.*radius+flow*4.,sin(phase)*7.+cos(phase*2.)));
  float bands=.19+.57*flow+.66*filaments+.061*sin(radius*121.+sin(a*4.)-t);
  float whirl=fbm(vec2(12.*radius+filaments,sin(phase)*2.));
  primary*=smoothstep(.14,.61,whirl+.17)*(1.-smoothstep(5.,11.,radius));
  float bloom=exp(-abs(r-1.)*3.);
  vec3 gas=mix(vec3(1.,.16,.05),vec3(1.,.72,.39),smoothstep(.2,1.05,bands)*exp(-abs(radius-1.5)*.29));
  col+=gas*doppler*(primary+back)*bands*bands*3.1;
  col+=vec3(.7,.22,.084)*bloom*.54;
  col+=vec3(1.,.58,.26)*(9.*exp(-abs(r-1.014)*113.)+1.3*exp(-abs(r-1.05)*20.));
  col*=smoothstep(.974,1.014,r);
 }
 gl_FragColor=vec4(col,1.);
}`
const atmosphere=`
uniform float t,flash;
uniform vec3 sun,base,high,shine;
varying vec3 ray;
void main(){
 vec3 d=normalize(ray);float mu=max(0.,dot(d,sun));
 vec3 col=mix(base,high,smoothstep(-.12,.62,d.y));

 float horizon=exp(-abs(d.y)*5.);
 vec2 uv=d.xz/(abs(d.y)+.16);
 float a=fbm(uv*1.36+vec2(.018*t,.004*t));
 float b=fbm(uv*3.1+vec2(a*3.2,.015*t));
 float cloud=smoothstep(.39,.8,a*.6+b*.52);
 col=mix(col,col*.29+shine*.17,cloud*.84);
 #ifdef FLIGHT_SCATTER
 // Reuse the two cloud fields for a thin sunward rim and a cooler
 // upper deck. The edge follows the wind without another noise pass.
 float altitude=smoothstep(.02,.82,d.y);
 float veil=smoothstep(.36,.71,b)*smoothstep(.23,.72,a);
 float rim=4.*cloud*(1.-cloud);
 float glow=pow(mu,8.);
 vec3 twilight=mix(high,vec3(.034,.086,.22),.32);
 col=mix(col,twilight,.31*altitude*(1.-cloud));
 col+=shine*(rim*(.036+.23*glow)+veil*.047*altitude);
 col+=mix(high,shine,.42)*exp(-abs(d.y-.018)*24.)*(.067+.17*mu);
 col+=shine*.68*pow(mu,270.)*(1.-cloud*.88);
 #endif
 col+=shine*(.1*horizon+.28*pow(mu,5.)+.51*pow(mu,45.)+10.*pow(mu,2600.))*(1.-cloud*.63);
 col+=vec3(.38,.57,1.)*flash*(.35+b)*cloud;
 gl_FragColor=vec4(col,1.);
}`
export function skyline(scene,g,tex){
 const k=g.route,black=k===9
 const shell=g.sky=new T.Group();scene.add(shell)
 const palette={
 2:[0xffae78,0x633329,0xffebbe],4:[0x361e55,0x040b20,0x57b3ff],
 5:[0x82d8ef,0x175cb0,0xc7fbff],7:[0xb13b21,0x1b121f,0xff7f39],
 8:[0xbd795c,0x211529,0xffbc64],9:[0,0,0]
 }[k]
 g.light=new T.Vector3(k===2?-.47:.51,k===2?.29:.32,-1).normalize()
 if(k===8)return
 const [base,high,shine]=palette.map(c=>({value:new T.Color(c)}))
 const uniforms={t:{value:0},flash:{value:0},sun:{value:g.light},base,high,shine,centre:{value:hole},stars:{value:black?tex('8k_stars_milky_way.jpg'):null}}
 // Keep the original low-altitude Mars canyon and black-hole passes.
 const defines=k!==2&&!black&&!scene.userData.lowPower&&!g.cover?{FLIGHT_SCATTER:1}:{}
 const sky=new T.Mesh(new T.SphereGeometry(49000,56,34),new T.ShaderMaterial({defines,uniforms,side:T.BackSide,vertexShader:skyVS,fragmentShader:noise+(black?blackHole:atmosphere),depthWrite:false}))
 sky.renderOrder=-20;shell.add(sky)
 g.animate.push(()=>{uniforms.t.value=g.time;uniforms.flash.value=g.lightning||0})
}
export function cloudBanks(scene,g,raster,rand){jovian(scene,g,rand)}
