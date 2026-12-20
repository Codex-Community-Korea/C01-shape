import * as T from 'three'

// The ground mesh's UVs follow the bend of the valley. Model the light pools of
// individual vehicles in that same space so the road stays registered on hills.
export function avenue(g){
 const time={value:0}
 g.animate.push(()=>time.value=g.time)
 return new T.ShaderMaterial({
  uniforms:{clock:time},
  vertexShader:`
   varying vec2 street;
   varying float depth;
   void main(){
    street=vec2((uv.x-14.)*2200./28.,uv.y*83.);
    vec4 eye=modelViewMatrix*vec4(position,1.);
    depth=length(eye.xyz);
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`
   uniform float clock;
   varying vec2 street;
   varying float depth;
   float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
   float stripe(float a,float radius,float filterWidth){
    float f=max(filterWidth,.01);
    return clamp(.5+(radius-abs(a))/f,0.,1.)*min(1.,2.*radius/f);
   }
   vec3 freeway(vec2 st,vec2 footprint){
    float x=abs(st.x),lane=floor(x/6.);
    float across=mod(x,6.)-3.;
    float direction=sign(st.x);
    float speed=19.+hash(vec2(lane,direction))*17.;
    float travel=st.y*direction-speed*clock;
    float cell=floor(travel/24.);
    float scalar=hash(vec2(lane*17.25+direction,cell*1.73));
    float p=mod(travel,24.)-11.+4.*(scalar-.5);
    vec3 lamp=direction<0.?vec3(.84,2.8,4.6):vec3(3.7,.143,.034);
    vec2 f=min(footprint,vec2(8.,14.));
    float laneLine=stripe(abs(across)-3.,.105,f.x)*stripe(mod(st.y,11.)-5.,2.2,f.y);
    vec3 col=vec3(.008,.017,.034)+laneLine*.32;
    float activeLane=1.-smoothstep(23.,24.,x);
    float body=stripe(across,1.6,f.x)*stripe(p,3.8,f.y);
    float beams=stripe(abs(across)-1.,.58,f.x)*stripe(p+direction*2.6,2.1,f.y);
    col+=step(.24,scalar)*(.046*body+lamp*(beams+.13*exp(-.24*across*across-.024*p*p)));
    col*=activeLane;
    col+=vec3(.25,.57,1.)*(stripe(x-26.,.42,f.x)+.034*exp(-.21*abs(x-26.)));
    col+=vec3(1.,.46,.13)*stripe(x-.85,.52,f.x);
    return col;
   }
   void main(){
    vec2 f=fwidth(street);
    vec2 district=vec2(mod(street.x+86.,172.)-86.,mod(street.y+129.,258.)-129.);
    vec3 vertical=freeway(vec2(district.x,street.y),f);
    vec3 crossing=freeway(vec2(district.y,street.x),f.yx);
    vec3 col=mix(vertical,crossing,1.-smoothstep(25.,29.,abs(district.y)));
    float tile=hash(floor(street/vec2(11.,9.)));
    vec2 edge=abs(fract(street/vec2(11.,9.))-.5);
    col+=vec3(.012,.023,.058)*tile+vec3(.023,.048,.1)*step(.465,max(edge.x,edge.y));
    float curb=abs(district.x)-38.;
    float pool=exp(-.082*abs(curb))*(.24+.76*pow(.5+.5*sin(street.y*.18),6.));
    col+=vec3(1.,.31,.088)*(pool*.48+stripe(curb,.61,f.x)*stripe(mod(street.y,35.)-8.7,1.3,f.y)*4.);
    float fog=1.-exp(-depth*depth*.0000016);
    gl_FragColor=vec4(mix(col,vec3(.063,.034,.091),fog),1.);
   }`
 })
}
