import * as T from 'three'
import {delta,random} from '../planet/terrain.mjs'

const kinds=['storm','meteor','supply','geyser']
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
    uniform float kind,clock,age,still,blocked,fade,day;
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

export function createTerraEvents(scene,ground){
  const still=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const root=new T.Group()
  root.name='Outpost · weather and drops'
  const u={clock:{value:0},still:{value:+still},age:{value:0},fade:{value:0},
    kind:{value:0},blocked:{value:0},day:{value:1}}
  let dust,shield,vent,crate,stream,site
  function reset(){
    root.visible=false
    site=null
  }
  function place(kind,x,z){
    site={kind,x,z,y:ground.height(x,z)}
    if(!stream){
      stream=particles(u)
      root.add(stream.mesh)
      scene.add(root)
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
  }
  function render(e,t,time,hour,low=false,context={}){
    const event=t?.event
    if(!event){reset();return}
    const {x,z,age,duration,countered}=event,kind=kinds.indexOf(event.kind)
    if(kind<0||age>=duration||kind===2&&countered){reset();return}
    if(!site||site.kind!==kind||site.x!==x||site.z!==z)place(kind,x,z)
    const p=context.camera?.position??context.pilot??site
    root.position.set(p.x+delta(x-p.x),site.y,p.z+delta(z-p.z))
    root.visible=true
    u.kind.value=kind
    u.age.value=age
    u.clock.value=still?0:age
    u.blocked.value=countered?1:0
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
    stream.mesh.visible=kind!==2||age>=6
    stream.mesh.geometry.instanceCount=kind===2?34:low?96:240
  }
  return {reset,render}
}
