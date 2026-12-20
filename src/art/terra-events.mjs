import * as T from 'three'
import {delta,random} from '../planet/terrain.mjs'
import {herdPoint} from '../surface/terra-events.mjs'

const kinds=['storm','meteor','supply','geyser','vortex','herd']
const tau=2*Math.PI
const {smoothstep}=T.MathUtils

// Bake each rigid assembly into one draw, including the ropes and trim.
function model(name,assemble){
  const points=[],colors=[],v=new T.Vector3(),tint=new T.Color()
  function face(color,a,b,c){
    tint.set(color)
    points.push(...a,...b,...c)
    for(let j=0;j<3;j++)colors.push(tint.r,tint.g,tint.b)
  }
  function solid(color,g,x,y,z,yaw=0){
    g.rotateY(yaw).translate(x,y,z)
    const p=g.attributes.position
    tint.set(color)
    for(let i=0;i<(g.index?.count??p.count);i++){
      v.fromBufferAttribute(p,g.index?g.index.getX(i):i)
      points.push(v.x,v.y,v.z)
      colors.push(tint.r,tint.g,tint.b)
    }
    g.dispose()
  }
  const box=(color,x,y,z,w,h,d,yaw)=>solid(color,new T.BoxGeometry(w,h,d),x,y,z,yaw)
  const ring=(color,y,top,bottom,h,n=12)=>solid(color,new T.CylinderGeometry(top,bottom,h,n),0,y,0)
  assemble({face,solid,box,ring})
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshLambertMaterial({
    side:T.DoubleSide,vertexColors:true,emissive:0x13111b
  }))
  mesh.name=name
  return mesh
}

function capsule(){
  const dark=0x293947,ivory=0xffefd2,orange=0xff682b
  const pod=model('Orbital supply · recovery case',({box,ring})=>{
    ring(dark,.12,.8,.68,.25,8)
    ring(orange,.63,.63,.7,.91,8)
    ring(dark,1.12,.67,.74,.2,8)
    ring(ivory,1.29,.41,.64,.19,8)
    ring(0x70ffdf,1.43,.19,.27,.14)
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2,x=Math.sin(a),z=Math.cos(a)
      box(dark,x*.64,.6,z*.64,.54,.65,.105,a)
      box(ivory,x*.704,.61,z*.704,.34,.105,.03,a)
      box(ivory,x*.706,.61,z*.706,.105,.34,.032,a)
      box(dark,(x+z)*.48,.61,(z-x)*.48,.13,1,.13,a+.79)
      box(ivory,(x+z)*.49,.84,(z-x)*.49,.15,.13,.15,a+.79)
    }
  })
  const canopy=model('Orbital supply · canopy',({face})=>{
    const point=(a,j)=>{
      const f=j/5,r=.21+2.34*Math.sin(f*1.43)
      return [r*Math.sin(a),7.9-1.79*(1-Math.cos(f*1.5))+.13*f*Math.sin(6*a)**2,r*Math.cos(a)]
    }
    for(let i=0;i<36;i++){
      const a=tau*i/36,b=tau*(i+1)/36
      for(let j=0;j<5;j++){
        const color=j===0?dark:Math.floor(i/3)%2?ivory:orange
        const p=point(a,j),q=point(b,j),r=point(b,j+1),s=point(a,j+1)
        face(color,p,s,r)
        face(color,p,r,q)
      }
      if(i%3===0){
        const p=point(a,5),q=[.43*Math.sin(a),1.16,.43*Math.cos(a)]
        face(ivory,p,q,[p[0]+.032,p[1],p[2]])
        face(dark,p,q,[p[0],p[1],p[2]+.033])
      }
    }
  })
  pod.add(canopy)
  return {pod,canopy}
}

function spring(){
  return model('Fumarole · mineral lip',({ring,solid})=>{
    ring(0x356d7e,.04,.96,1.26,.27)
    ring(0xa7fcff,.19,.84,.88,.08)
    for(let i=0;i<23;i++){
      const a=i*tau/23,d=1.06+.18*Math.sin(i*9)
      solid([0x5d4750,0x7eaba9,0x417d86,0xc1ecfd][i%4],
        new T.OctahedronGeometry(.26+.13*Math.cos(i*1.3)).scale(1,1.34,1),
        d*Math.sin(a),.1,d*Math.cos(a),a)
    }
  })
}

function sheet(name,g,uniforms,vertexShader,fragmentShader){
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
  const mesh=new T.Mesh(g,material)
  mesh.name=name
  mesh.frustumCulled=false
  return mesh
}

function funnel(uniforms){
  return sheet('Dust devil · mantle',new T.PlaneGeometry(1,1,48,16),uniforms,`
    uniform float clock,blocked;
    varying vec2 wall;
    void main(){
      float h=uv.y,a=uv.x*6.283185;
      float w=a+clock*1.93-9.*h;
      float r=.68+4.6*h*h+.17*sin(4.*w)+.12*cos(w*7.)+.93*exp(-h*28.);
      vec3 p=vec3(r*cos(a),14.*h,r*sin(a));
      p.x+=1.45*sin(clock*.6+4.*h)*h+2.2*h-7.*blocked;
      p.z+=.76*cos(clock*.82+h*8.)*h;
      wall=vec2(w,h);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    uniform float fade,day;
    varying vec2 wall;
    void main(){
      float a=wall.x,h=wall.y;
      float streak=sin(a*4.+h*13.)+.52*sin(a*9.+h*7.)+.3*cos(a*15.-h*28.);
      float edge=smoothstep(0.,.06,h)*(1.-smoothstep(.52,1.,h));
      vec3 dust=mix(vec3(.34,.083,.026),vec3(1.,.52,.14),.46+.21*streak);
      gl_FragColor=vec4(dust*(.32+.68*day),fade*edge*(.42+.16*streak));
      #include <colorspace_fragment>
    }`)
}

function screen(uniforms){
  return sheet('Weather defense · shield',new T.SphereGeometry(1,36,12,0,tau,0,Math.PI/2),uniforms,`
    varying vec2 panel;
    varying float rim;
    void main(){
      vec4 p=modelViewMatrix*vec4(position*vec3(8.5,6.,8.5),1.);
      panel=uv*vec2(30.,8.);
      rim=1.-abs(dot(normalize(p.xyz),normalize(normalMatrix*normal)));
      gl_Position=projectionMatrix*p;
    }`,`
    varying vec2 panel;
    varying float rim;
    uniform float clock,fade,age,kind;
    void main(){
      vec2 edge=abs(fract(panel)-.5);
      float lattice=smoothstep(.47,.5,max(edge.x,edge.y));
      float sweep=1.-smoothstep(.0,.72,abs(panel.y-mod(clock*1.88,9.)));
      float flash=kind==1.?1.-smoothstep(0.,.58,abs(age-18.)):0.;
      float glow=.055+.33*rim*rim+.16*lattice+.12*sweep+.4*flash;
      gl_FragColor=vec4(.09,.95,.87,fade*glow);
      #include <colorspace_fragment>
    }`)
}

// A shared quad stream. Every eighth meteor is the nucleus of the same
// shower as its seven sparks, with a common time and terrain contact.
function particles(uniforms){
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const targets=new T.InstancedBufferAttribute(new Float32Array(240*3),3)
  geo.setAttribute('target',targets)
  const mesh=sheet('Planetary events · particles',geo,uniforms,`
    attribute vec3 target;
    uniform float kind,clock,age,still,blocked,fade,day,launched;
    varying vec2 uvAt;
    varying vec4 tint;
    void main(){
      float i=float(gl_InstanceID),slot=mod(i,8.);
      vec3 seed=fract((i+.61)*vec3(.618034,.34238,.71357));
      float phase=fract(seed.y+clock*(.21+.13*seed.z));
      float angle=6.283185*seed.x,alpha=1.;
      vec2 size=vec2(.1),dir=vec2(0.,1.);
      vec3 p=vec3(0.),col=vec3(1.);
      if(kind==0.){
        float swirl=angle+clock*(2.25-seed.y)-phase*4.;
        float radius=.8+phase*phase*5.+seed.z;
        p=vec3(cos(swirl)*radius+phase*2.-7.*blocked,phase*12.,sin(swirl)*radius);
        size=vec2(1.3,1.)*(.32+phase);
        if(slot>=3.){
          p=vec3((phase-.5)*43.-6.*blocked,.32+seed.x*seed.x*4.8,(seed.z-.5)*25.);
          size=vec2(3.4,1.33);
        }
        if(slot==0.||slot==7.)size=vec2(.16,.052);
        col=mix(vec3(.57,.16,.05),vec3(.98,.62,.24),seed.x)*(.22+.78*day);
        alpha=phase*(1.-phase)*(size.x<.2?4.:.9)*(1.-.5*blocked);
      }else if(kind==1.){
        float group=floor(i/8.);
        float strike=group==0.?18.:1.+22.*fract(group*.618034);
        float dt=age-strike;
        if(still>.5)dt=-.28-1.5*fract(group*.243);
        float scale=group==0.?2.6:1.;
        float intercept=6.*sqrt(max(0.,1.-dot(target.xz,target.xz)/72.25));
        p=target;
        if(blocked>.5&&intercept>0.)p.y=intercept;
        col=mix(vec3(1.,.22,.04),vec3(1.,.95,.51),seed.x);
        if(dt<0.){
          vec3 incoming=vec3(-10.,17.,-6.);
          p-=incoming*dt;
          vec2 axis=(mat3(modelViewMatrix)*incoming).xy;
          dir=axis/max(.001,length(axis));
          size=scale*(slot==0.?vec2(.39,.39):vec2(.14,1.38));
          if(slot>0.)p+=incoming*slot*.059;
          else col=vec3(1.,1.,.83);
          alpha=smoothstep(-2.36,-1.4,dt)*(1.-slot*.106);
        }else{
          float f=clamp(dt/(.65+.65*seed.z),0.,1.);
          p+=vec3(cos(angle)*f,2.8*f*(1.-f),sin(angle)*f)*(1.5+2.8*seed.y)*scale;
          if(blocked>.5)col=vec3(.19,.95,1.);
          size=vec2(slot==0.?1.65:.19)*scale;
          alpha=slot==0.?1.-smoothstep(.0,.38,dt):1.-f;
        }
      }else if(kind==2.){
        if(i<1.){
          p.y=4.7;
          size=vec2(.18,4.6);
        }else{
          float r=.95+.72*phase;
          p=vec3(cos(angle)*r,.16+phase*.71,sin(angle)*r);
          size=vec2(.063,.17);
          alpha=1.-phase;
        }
        col=vec3(.14,1.,.84);
      }else if(kind==4.){
        float lift=smoothstep(.5,4.,age);
        float a=angle+clock*3.1-21.*phase;
        float r=.42+seed.z+.57*phase;
        p=vec3(r*sin(a),.13+phase*(1.24+10.3*lift),r*cos(a));
        p.xz+=vec2(cos(clock*.8+phase*4.),sin(clock+phase*4.))*.51*phase;
        col=mix(vec3(1.,.49,.18),vec3(.42,.91,1.),launched)*(.43+.57*day);
        size=slot<2.?vec2(.027,.28):vec2(.27+.69*seed.y,.14+.65*seed.y);
        alpha=(slot<2.?.78:.18)*(1.-smoothstep(.63,1.,phase));
      }else{
        float burst=smoothstep(2.,4.,age);
        float f=fract(seed.z+clock*(.49+.17*seed.x));
        float power=.72+.23*sin(2.1*clock+seed.y)+.12*seed.y;
        float r=.18+f*(1.+seed.y*2.);
        p=vec3(r*cos(angle),.22+burst*power*40.*f*(1.-f),r*sin(angle));
        col=mix(vec3(.08,.56,1.),vec3(.83,1.,1.),seed.y);
        if(slot<3.){
          p.y=.41+f*(1.4+10.*burst);
          size=vec2(.62+f*1.46);
          alpha=.34*(1.-f);
          col=vec3(.73,.93,1.);
        }else{
          size=vec2(.08,.17+abs(.5-f)*.77);
          alpha=burst*(1.-smoothstep(.75,1.,f));
        }
        if(blocked>.5)col=mix(col,vec3(.25,1.,.65),.49);
      }
      vec4 v=modelViewMatrix*vec4(p,1.);
      v.xy+=vec2(dir.y,-dir.x)*position.x*size.x+dir*position.y*size.y;
      uvAt=position.xy;
      tint=vec4(col,alpha*fade*smoothstep(.35,2.4,-v.z));
      gl_Position=projectionMatrix*v;
    }`,`
    varying vec2 uvAt;
    varying vec4 tint;
    void main(){
      float f=max(0.,1.-dot(uvAt,uvAt));
      gl_FragColor=vec4(tint.rgb,tint.a*f*f);
      #include <colorspace_fragment>
    }`)
  return {mesh,targets}
}

// A narrow lifting column with three corkscrew bands. Its luminous foot
// follows the terrain at the same 2.2 m radius as the jump trigger.
function whirlwind(u,ground){
  const position=[],ribbon=[],indices=[],segments=88
  for(let band=0;band<4;band++){
    for(let j=0;j<=segments;j++){
      const t=j/segments,a=t*tau,start=position.length/3
      for(let side=0;side<=1;side++){
        const r=2.2+(side-.5)*.16
        position.push(r*Math.sin(a),.041,r*Math.cos(a))
        ribbon.push(band,t,side)
      }
      if(j<segments)indices.push(start,start+1,start+2,start+1,start+3,start+2)
    }
  }
  const geo=new T.BufferGeometry()
  const points=new T.Float32BufferAttribute(position,3)
  geo.setAttribute('position',points)
  geo.setAttribute('strip',new T.Float32BufferAttribute(ribbon,3))
  geo.setIndex(indices)
  const shell=sheet('Thermal · lifting currents',geo,u,`
    attribute vec3 strip;
    uniform float age,clock;
    varying vec3 part;
    void main(){
      vec3 p=position;
      part=strip;
      if(strip.x>.5){
        float h=strip.y,side=strip.z-.5;
        float a=2.0944*strip.x+clock*3.3-h*22.+.15*sin(h*18.+clock)+side*.71;
        float r=.66+.75*h+.85*exp(-h*17.)+.18*sin(h*7.-clock);
        p=vec3(r*sin(a),h*(1.1+10.7*smoothstep(.5,4.,age)),r*cos(a));
        p.xz+=vec2(cos(clock*.8+h*4.),sin(clock+h*4.))*.51*h;
      }
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    varying vec3 part;
    uniform float clock,age,fade,launched;
    void main(){
      vec3 c=mix(vec3(1.,.465,.105),vec3(.155,.985,1.),launched);
      float alpha;
      if(part.x<.5){
        float sparks=step(.19,fract(18.*part.y-clock*.77));
        float core=1.-smoothstep(.12,.45,abs(part.z-.5));
        float ready=smoothstep(3.6,4.,age);
        alpha=(.18+.76*core)*mix(sparks,1.,ready*.74);
        c=mix(c,vec3(1.,.952,.651),sparks*ready*.46);
      }else{
        float h=part.y;
        float line=1.-smoothstep(.01,.53,abs(part.z-.5));
        float spiral=.65+.35*sin(h*32.+part.x*2.-clock*4.);
        alpha=(.085+.47*line)*spiral*(1.-smoothstep(.62,1.,h));
        c=mix(c,vec3(.87,.96,1.),h);
      }
      gl_FragColor=vec4(c,fade*alpha);
      #include <colorspace_fragment>
    }`)
  const grit=new T.InstancedBufferGeometry().copy(new T.OctahedronGeometry(1))
  const stones=sheet('Thermal · airborne shale',grit,u,`
    uniform float clock,age,day,fade;
    varying vec4 mineral;
    void main(){
      float i=float(gl_InstanceID);
      vec3 seed=fract((i+.38)*vec3(.612,.349,.793));
      float t=fract(seed.y+clock*(.21+.11*seed.x));
      float a=clock*(2.67+seed.z)+seed.x*6.283-21.*t;
      float r=.58+.82*seed.z+.72*t;
      float lift=smoothstep(.5,4.,age);
      float roll=clock*(3.4+seed.y*3.)+i;
      vec3 p=position;
      p.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p.xy;
      p.z*=.57;
      p*=.021+.091*seed.z*seed.z;
      p+=vec3(r*sin(a),.12+t*(1.19+10.1*lift),r*cos(a));
      float shade=(.71+.29*normal.y)*(.49+.51*day);
      mineral=vec4(mix(vec3(.34,.088,.026),vec3(1.,.67,.24),seed.x)*shade,
        fade*(1.-smoothstep(.69,1.,t)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,`
    varying vec4 mineral;
    void main(){
      gl_FragColor=mineral;
      #include <colorspace_fragment>
    }`)
  const root=new T.Group()
  root.add(shell,stones)
  function place(site){
    for(let i=0;i<2*(segments+1);i++){
      const h=ground.height(site.x+points.getX(i),site.z+points.getZ(i))
      points.setY(i,h-site.y+.043)
    }
    points.needsUpdate=true
  }
  return {root,place,update(low){grit.instanceCount=low?36:84}}
}

// The simulation owns each horizontal position. Only squash, bounce and gaze
// are visual, so a saved herd can be approached at its exact old coordinates.
function jellySchool(u,ground){
  const group=new T.Group()
  const at=Array.from({length:6},()=>new T.Vector4())
  const mood=Array.from({length:6},()=>new T.Vector4())
  const uniforms={...u,herdAt:{value:at},herdMotion:{value:mood}}
  const geo=new T.InstancedBufferGeometry().copy(new T.SphereGeometry(1,20,14))
  geo.instanceCount=6
  const body=sheet('Drifters · glass jellies',geo,uniforms,`
    uniform vec4 herdAt[6],herdMotion[6];
    uniform float clock;
    varying vec3 skin,paint;
    varying float rim,contented,blink;
    void main(){
      int k=gl_InstanceID;
      vec4 a=herdAt[k],m=herdMotion[k];
      float id=float(k),c=cos(a.w),s=sin(a.w);
      skin=position;
      float ear=abs(abs(skin.x)-.46);
      float tip=.158*exp(-47.*ear*ear-13.*skin.z*skin.z)*smoothstep(.48,.76,skin.y);
      float spread=(1.-.24*skin.y)/sqrt(m.y);
      vec3 p=vec3(skin.x*.405*spread,(.314+.313*skin.y+tip)*m.y,skin.z*.357*spread);
      p.xz=mat2(c,-s,s,c)*p.xz;
      p+=a.xyz;
      p.y+=m.x;
      vec4 view=modelViewMatrix*vec4(p,1.);
      vec3 norm=normal;
      norm.xz=mat2(c,-s,s,c)*norm.xz;
      rim=1.-clamp(dot(normalize(normalMatrix*norm),normalize(-view.xyz)),0.,1.);
      vec3 pigment=.57+.405*cos(id*2.39+vec3(2.89,.68,-.74));
      paint=mix(pigment,vec3(.99,.33,.55),m.z*.78);
      contented=m.z;
      blink=smoothstep(.982,.999,cos(clock*2.31+id*2.81+1.4));
      gl_Position=projectionMatrix*view;
    }`,`
    uniform float fade,day;
    varying vec3 skin,paint;
    varying float rim,contented,blink;
    void main(){
      vec3 n=normalize(skin);
      vec3 color=paint*(.39+.23*day+.36*n.y)+vec3(.045,.072,.117);
      float edge=rim*rim;
      color+=vec3(.44,.81,.92)*(.085+.71*edge);
      color+=vec3(.82,.95,1.)*pow(max(0.,dot(n,normalize(vec3(-.53,.76,.43)))),36.);
      color+=vec3(.28,.65,.72)*exp(-52.*(n.y+.6)*(n.y+.6));
      float opacity=.68+.29*edge;
      if(n.z>.1){
        vec2 uv=vec2(abs(n.x),n.y);
        vec2 eye=uv-vec2(.32,.122);
        float tall=mix(.17,.034,blink);
        float pupil=1.-smoothstep(.81,1.,length(eye/vec2(.101,tall)));
        float shine=(1.-blink)*(1.-smoothstep(.028,.046,length(eye-vec2(.021,.067))));
        float smile=abs(uv.y+.092-3.5*uv.x*uv.x);
        float mouth=(1.-smoothstep(.018,.037,smile))*(1.-smoothstep(.114,.144,uv.x));
        float blush=1.-smoothstep(.04,.167,length((uv-vec2(.5,-.081))*vec2(.87,1.53)));
        color=mix(color,vec3(1.,.162,.274),blush*(.42+.42*contented));
        color=mix(color,vec3(.008,.016,.049),max(pupil,mouth));
        color+=vec3(.989,1.,1.)*shine;
        opacity=max(opacity,max(pupil,mouth));
      }
      gl_FragColor=vec4(color,opacity*fade);
      #include <colorspace_fragment>
    }`)
  body.material.side=T.FrontSide
  group.add(body)

  // One shared billboard stream includes contact shadows and the selection
  // circle. Every marked jelly releases oxygen bubbles around a small heart.
  const quads=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  quads.instanceCount=36
  const signs=sheet('Drifters · greeting bubbles',quads,uniforms,`
    uniform vec4 herdAt[6],herdMotion[6];
    uniform float clock;
    varying vec2 corner;
    varying vec4 marker;
    void main(){
      int k=gl_InstanceID/6;
      float slot=float(gl_InstanceID-k*6);
      vec3 p=herdAt[k].xyz;
      vec4 m=herdMotion[k],view;
      corner=position.xy;
      float f=fract(clock*.61+float(k)*.19+slot*.277);
      if(slot==0.){
        p.xz+=corner*.51;
        p.y+=.032;
        view=modelViewMatrix*vec4(p,1.);
      }else{
        float a=float(k)+slot*2.36;
        float r=.116;
        p.y+=m.x+.96*m.y;
        if(slot>1.){
          p.xz+=vec2(sin(a),cos(a))*(.253+.21*f);
          p.y+=.73*f-.32;
          r=.038+.021*sin(a);
        }else p.y+=.037*sin(a+clock*3.);
        view=modelViewMatrix*vec4(p,1.);
        view.xy+=r*corner;
      }
      marker=vec4(slot,m.z,m.w,f);
      gl_Position=projectionMatrix*view;
    }`,`
    uniform float fade;
    varying vec2 corner;
    varying vec4 marker;
    void main(){
      float d=length(corner);
      vec3 col=vec3(.037,.019,.056);
      float alpha=.39*(1.-smoothstep(.18,.93,d));
      if(marker.x<.5){
        if(marker.z>.5&&d>.78){
          col=vec3(1.,.855,.357);
          alpha=.83*(1.-smoothstep(.024,.061,abs(d-.893)));
        }
      }else if(marker.x<1.5){
        vec2 h=corner*1.34;
        h.y+=.16-.73*sqrt(abs(h.x));
        col=vec3(1.,.061,.239);
        alpha=marker.y*(1.-smoothstep(.83,.93,length(h)));
      }else{
        float edge=1.-smoothstep(.046,.15,abs(d-.81));
        float flash=1.-smoothstep(.093,.275,length(corner-vec2(-.26,.31)));
        col=vec3(.41,.96,1.)+flash;
        alpha=marker.y*(.16*step(d,.81)+.65*edge+flash)*(1.-marker.w);
      }
      gl_FragColor=vec4(col,fade*alpha);
      #include <colorspace_fragment>
    }`)
  signs.renderOrder=1
  group.add(signs)
  function update(event,center,observer){
    const clock=u.clock.value
    for(let i=0;i<6;i++){
      const p=herdPoint(event,i)
      const phase=(clock*(.85+.054*i)+i*.417)%1
      const f=Math.max(0,Math.min(1,(phase-.14)/.72))
      const greeted=!!(event.greeted&(1<<i))
      const marked=!greeted&&Math.hypot(delta(event.x-p.x),delta(event.z-p.z))<.05
      const lift=u.still.value?0:4*f*(1-f)*(.292+.039*i)
      const stretch=u.still.value?1:1+.145*Math.sin(f*Math.PI)-.196*Math.exp(-(((phase-.1)/.082)**2))
      const angle=Math.atan2(delta(observer.x-p.x),delta(observer.z-p.z))
      at[i].set(delta(p.x-center.x),ground.height(p.x,p.z)-center.y,delta(p.z-center.z),angle)
      mood[i].set(lift,stretch,+greeted,+marked)
    }
  }
  return {group,update}
}

export function createTerraEvents(scene,ground){
  const still=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const root=new T.Group()
  root.name='Outpost · weather and drops'
  const u={clock:{value:0},still:{value:+still},age:{value:0},fade:{value:0},
    kind:{value:0},blocked:{value:0},day:{value:1},launched:{value:0}}
  let dust,shield,vent,crate,stream,site,spiral,jellies
  function reset(){
    root.visible=false
    site=null
  }
  function place(kind,x,z){
    site={kind,x,z,y:ground.height(x,z)}
    if(!root.parent)scene.add(root)
    if(!stream&&kind!==5){
      stream=particles(u)
      root.add(stream.mesh)
    }
    if(kind===0&&!dust){dust=funnel(u);root.add(dust)}
    if(kind<2&&!shield){shield=screen(u);root.add(shield)}
    if(kind===1){
      const rng=random(ground.seed+3001)
      for(let i=0;i<stream.targets.count;i+=8){
        const a=rng()*tau,r=i?Math.sqrt(rng())*8.2:0
        const dx=r*Math.sin(a),dz=r*Math.cos(a),dy=ground.height(x+dx,z+dz)-site.y
        for(let j=i;j<i+8;j++)stream.targets.setXYZ(j,dx,dy,dz)
      }
      stream.targets.needsUpdate=true
    }
    if(kind===2&&!crate){crate=capsule();root.add(crate.pod)}
    if(kind===3&&!vent){vent=spring();root.add(vent)}
    if(kind===4){
      if(!spiral){spiral=whirlwind(u,ground);root.add(spiral.root)}
      spiral.place(site)
    }
    if(kind===5&&!jellies){jellies=jellySchool(u,ground);root.add(jellies.group)}
  }
  function render(e,t,time,hour,low=false,context={}){
    const event=t?.event
    if(!event){reset();return}
    const {age,duration,countered}=event,kind=kinds.indexOf(event.kind)
    // For the herd, x/z tracks the nearest unpetted creature and can change
    // every frame. Keep the model at the fixed group origin instead.
    const x=event.groupX??event.x,z=event.groupZ??event.z
    if(kind<0||age>=duration||kind===2&&countered){reset();return}
    if(!site||site.kind!==kind||site.x!==x||site.z!==z)place(kind,x,z)
    const p=context.camera?.position??context.pilot??site
    root.position.set(p.x+delta(x-p.x),site.y,p.z+delta(z-p.z))
    root.visible=true
    u.kind.value=kind
    u.age.value=age
    u.clock.value=still?0:age
    u.blocked.value=countered?1:0
    u.launched.value=event.launched?1:0
    u.fade.value=smoothstep(age,0,.67)*smoothstep(duration-age,0,1.5)
    u.day.value=smoothstep(Math.sin((hour-6)*Math.PI/12),-.2,.22)
    if(dust)dust.visible=kind===0
    if(shield)shield.visible=kind<2&&countered
    if(vent)vent.visible=kind===3
    if(crate){
      const {pod,canopy}=crate
      pod.visible=kind===2
      if(pod.visible){
        const h=still?0:Math.max(0,1-age/6)
        pod.position.set(h*3*Math.sin(age*1.8),h*(14+5*h),h*2)
        pod.rotation.z=h*.15*Math.sin(age*1.8)
        canopy.visible=h>0
        canopy.scale.setScalar(smoothstep(h,0,.1))
      }
    }
    if(spiral){
      spiral.root.visible=kind===4
      if(spiral.root.visible)spiral.update(low)
    }
    if(jellies){
      jellies.group.visible=kind===5
      if(jellies.group.visible)jellies.update(event,site,context.director?p:context.pilot??p)
    }
    if(stream){
      stream.mesh.visible=kind!==5&&(kind!==2||age>=6)
      stream.mesh.geometry.instanceCount=kind===2?34:low?96:240
    }
  }
  return {reset,render}
}
