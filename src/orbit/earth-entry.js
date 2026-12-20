import * as T from 'three'
import {createEarthAtlas} from './earth-atlas.js'

const {smoothstep}=T.MathUtils
const shellVertex=`
 varying vec3 ray;
 void main(){
   ray=position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`
const air=`
 uniform sampler2D weather;
 uniform float clock,descent;
 float cloud(vec2 p){
   return .52*texture2D(weather,p).r+.26*texture2D(weather,p*2.13).r+
          .14*texture2D(weather,p*4.39).r+.08*texture2D(weather,p*9.05).r;
 }`
const skyFragment=air+`
 varying vec3 ray;
 uniform sampler2D continent,coast;
 uniform float entry,tilt;
 vec3 orbit(vec3 d,float arc){
   // Perspective view in the local east/north frame. Both equirectangular
   // sheets are metrically registered at Yeongjong, even during crossfade.
   vec3 north=vec3(0.,cos(tilt),-sin(tilt));
   vec3 ahead=vec3(0.,-sin(tilt),-cos(tilt));
   vec2 q=vec2(d.x,dot(d,north))/max(dot(d,ahead),.1);
   float down=smoothstep(1.5,7.1,entry);
   float h=q.y-.095-.79*down+.31*q.x*q.x*(1.-down);
   float edge=abs(h);
   vec3 ink=vec3(.0007,.002,.013);
   if(h>0.){
     vec2 s=d.xy*168.;
     vec2 cell=floor(s);
     vec2 star=texture2D(weather,(cell+.5)/256.).rg;
     float point=1.-smoothstep(.01,.127,length(fract(s)-.25-.5*star.yx));
     ink+=vec3(.69,.83,1.)*smoothstep(.94,1.,star.r)*point;
     ink+=vec3(.013,.027,.052)*cloud(d.xy*.06)*exp(-abs(d.y-.19*d.x)*6.);
     float band=exp(-abs(h-.034-.009*sin(d.x*13.))*105.);
     ink+=vec3(.024,.24,.12)*band*(.42+.72*cloud(d.xy*.19));
   }else{
     float zone=exp2(-.434*entry-.0153*entry*entry);
     float km=2880.*zone;
     vec2 geo=(q-vec2(.064+.09*(1.-down),.06))*km/max(.52,1.-q.y*(1.-down)*1.3);
     float inside=max(abs(geo.x),abs(geo.y));
     float detail=(1.-smoothstep(112.,156.,inside))*smoothstep(4.7,7.2,entry);
     vec3 land=texture2D(continent,.5+geo/6000.).rgb;
     vec3 port=texture2D(coast,.5+geo/320.).rgb;
     vec3 base=mix(land,port,detail);
     base=mix(base,vec3(.004,.037,.105),smoothstep(2550.,2980.,inside));
     // Parallax and separate shadow UVs for the two weather decks. Thin
     // cirrus parts over the visible approach before passing into cumulus.
     vec2 p=geo*.000076+vec2(.41,.61)+vec2(.00031,.00011)*entry;
     vec2 drift=p+.013*vec2(cloud(p*.55),cloud(p*.66+.3));
     float deck=cloud(drift);
     float ice=smoothstep(.527,.753,deck)*(.25+.75*smoothstep(.06,.6,length(q-.1)));
     float shade=smoothstep(.49,.77,cloud(drift+.0013));
     float penumbra=1.-smoothstep(5.7,9.35,entry);
     base*=vec3(1.16,1.08,.97)*(1.-.42*shade*penumbra);
     ink=mix(base,vec3(.69,.86,.98)*(.23+.89*deck),ice*penumbra);
     vec2 w=geo*.00126+vec2(.187,.863)+vec2(.00075,-.00028)*entry;
     float low=cloud(w+.017*cloud(w*.8));
     float local=smoothstep(.54,.75,low)*smoothstep(5.,9.,entry);
     ink=mix(ink,vec3(.98,.83,.73)*low,local*(.34+.6*smoothstep(.17,.47,length(q))));
     ink=mix(ink,vec3(.112,.37,.84),.74*exp(5.8*h));
     ink+=vec3(.017,.038,.069)*(.3+.66*down);
   }
   return ink+vec3(.02,.17,.61)*exp(-edge*13.)
     +vec3(.04,.63,.98)*exp(-edge*87.)+vec3(.97,1.,1.)*exp(-edge*510.);
 }
 vec3 sunset(vec3 d){
   float y=max(d.y,0.);
   vec3 sky=mix(vec3(1.,.59,.32),vec3(.98,.40,.28),smoothstep(.0,.085,y));
   sky=mix(sky,vec3(.156,.463,.83),smoothstep(.055,.35,y));
   sky=mix(sky,vec3(.026,.109,.37),smoothstep(.27,.92,y));
   vec2 p=d.xz/(y+.125)*vec2(.022,.046)+vec2(.00063*clock,.61);
   float silk=cloud(p+vec2(.021*cloud(p*.71),0.));
   float haze=smoothstep(.50,.83,silk)*smoothstep(.0,.13,y);
   return mix(sky,vec3(1.,.84,.71),.61*haze);
 }
 void main(){
   vec3 d=normalize(ray);
   float arc=smoothstep(.2,6.2,entry);
   vec3 sun=normalize(vec3(-.36,.033+.147*arc,-1.));
   float r=length(d-sun);
   vec3 col=vec3(0.);
   if(descent<1.)col=orbit(d,arc);
   if(descent>0.)col=mix(col,sunset(d),descent);
   vec3 light=mix(vec3(.84,.9,1.),vec3(1.,.66,.24),arc);
   float disc=1.-smoothstep(.026,.029,r);
   col+=light*(.34*exp(-r*5.)+1.23*exp(-r*31.)+.55*exp(-r*9.-abs(d.y-sun.y)*440.));
   col+=vec3(1.4,1.22,.99)*disc;
   gl_FragColor=vec4(col,1.);
   #include <colorspace_fragment>
 }`

// Render actual banks down both sides of the flight path. Keep the opening
// between the banks clear for the hull, even at the bottom of a dive.
function cumulus(root,random,uniforms){
 const banks=[]
 for(let i=0;i<11;i++){
   const angle=i*2.4,dist=820+random()*650
   banks.push([Math.sin(angle)*dist,86+random()*180,-Math.cos(angle)*dist,52+random()*53])
 }
 banks.push([-620,158,-890,80],[330,105,-850,58],[630,234,-940,91],[35,229,-1440,42])
 for(let i=0;i<16;i++){
   const s=i%2?1:-1, k=i/16
   const size=11+random()*21
   banks.push([s*(size*2.6+10+random()*36),262-155*k+random()*20,647-266*k,size])
 }
 const mat=new T.ShaderMaterial({
   uniforms,vertexShader:`
     varying vec3 normalW,eye;
     varying float altitude;
     void main(){
       vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
       vec3 scale=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
       normalW=normal/scale;
       eye=cameraPosition-world.xyz;
       altitude=position.y;
       gl_Position=projectionMatrix*viewMatrix*world;
     }`,fragmentShader:`
     varying vec3 normalW,eye;
     varying float altitude;
     uniform float cover;
     void main(){
       vec3 n=normalize(normalW),v=normalize(eye),sun=normalize(vec3(-.36,.18,-1.));
       float wrap=clamp(dot(n,sun)*.52+.54+altitude*.21,0.,1.);
       float silver=pow(1.-max(0.,dot(n,v)),3.);
       vec3 col=mix(vec3(.29,.32,.53),vec3(1.,.79,.64),wrap);
       col+=vec3(1.,.58,.25)*silver*(.15+.86*wrap);
       float farBank=smoothstep(300.,1450.,length(eye));
       col=mix(col,vec3(.99,.73,.57),.38*farBank);
       // Reveal using a soft screen-door fade while the entry mist is thick.
       float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
       if(cover<grain)discard;
       gl_FragColor=vec4(col,1.);
       #include <colorspace_fragment>
     }`
 })
 const puffs=new T.InstancedMesh(new T.IcosahedronGeometry(1,2),mat,banks.length*10)
 const matrix=new T.Matrix4()
 let i=0
 for(const [x,y,z,r] of banks){
   for(let j=0;j<10;j++){
     const u=j===0?0:(j-5)/4
     const radius=r*(j===0?1.06:(.38+.6*random())*(1-.36*Math.abs(u)))
     const height=radius*(.63+.38*random())
     matrix.makeScale(radius*1.18,height,radius*.88)
     matrix.setPosition(x+u*1.68*r,y+height*.7,z+(.5-random())*r*1.29)
     puffs.setMatrixAt(i++,matrix)
   }
 }
 root.add(puffs)
 return puffs
}

// A rounded shock front splits into ragged wingtip trails. The geometry is
// in metres relative to the hull so a scaled ship never scales the wake.
function plasma(root,uniforms,random){
 const wake=new T.Group()
 root.add(wake)
 // Window footage from Orion EFT-1 shows a pale leading glow, a hot
 // yellow-white front, violet and magenta filaments, then a fading veil.
 // Recreate that progression procedurally around the player's own hull.
 const spectrum=`
   uniform float entry;
   vec3 plasmaTint(float edge){
     vec3 col=mix(vec3(.83,.93,1.),vec3(1.,.62,.13),smoothstep(1.1,2.15,entry));
     col=mix(col,vec3(.62,.36,1.),smoothstep(2.24,3.25,entry));
     col=mix(col,vec3(1.,.045,.35),smoothstep(3.4,4.36,entry));
     col=mix(col,vec3(1.,.56,.086),smoothstep(5.,6.25,entry));
     return mix(col,vec3(1.,.95,.89),edge);
   }`
 const fire={uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending}
 const shell=new T.Mesh(new T.PlaneGeometry(1,1,60,30),new T.ShaderMaterial({
   ...fire,side:T.DoubleSide,forceSinglePass:true,
   vertexShader:`
     varying vec2 st;
     uniform float clock,heat;
     void main(){
       st=uv;
       float a=uv.x*6.2831853,f=uv.y;
       float edge=abs(cos(a));
       float bow=smoothstep(0.,.28,f);
       float shiver=.035*sin(a*11.+clock*14.-f*19.)+.044*sin(a*5.-clock*18.-f*26.);
       float w=sqrt(max(0.,1.-(1.-bow)*(1.-bow)))+.42*f+shiver*bow;
       float z=-2.56+4.24*f+f*f*(2.+heat*(5.+edge*4.8));
       vec3 p=vec3(cos(a)*w*2.52,sin(a)*w*.99-.16,z);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,
   fragmentShader:air+spectrum+`
     varying vec2 st;
     uniform float heat;
     void main(){
       float edge=pow(abs(cos(st.x*6.2831853)),6.);
       float f=st.y;
       float jitter=cloud(vec2(st.x*.19,f*.041-clock*.078));
       float tail=1.-smoothstep(.24,.92,f+.37*(.55-jitter));
       float stream=smoothstep(.34,.8,jitter);
       float lip=exp(-abs(f-.21)*28.);
       float glow=tail*(.098+.71*edge+.32*lip)*(.5+stream*1.7);
       vec3 col=plasmaTint(clamp(.87*lip+.51*stream-.37*f,0.,1.));
       gl_FragColor=vec4(col,heat*glow*smoothstep(0.,.12,f));
       #include <colorspace_fragment>
     }`
 }))
 shell.frustumCulled=false
 wake.add(shell)
 const points=[],seeds=[]
 for(let i=0;i<140;i++){
   const phase=random(),length=random(),angle=random()*Math.PI*2
   for(let j=0;j<2;j++){
     points.push(j,0,0)
     seeds.push(phase,length,angle)
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,3))
 const embers=new T.LineSegments(geo,new T.ShaderMaterial({
   ...fire,vertexShader:`
     attribute vec3 seed;
     uniform float clock;
     varying float fade;
     void main(){
       float age=fract(seed.x+clock*(.83+.57*seed.y));
       float a=seed.z, f=age+position.x*(.012+.055*seed.y);
       vec3 p=vec3(cos(a)*(2.59+f*(1.+3.1*seed.y)),sin(a)*(1.1+2.5*f)-.1,
                   -.65+f*(8.+seed.y*12.));
       fade=(1.-position.x*.96)*smoothstep(0.,.08,age)*(1.-age);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,fragmentShader:spectrum+`
       varying float fade;
       uniform float heat;
       void main(){
         gl_FragColor=vec4(plasmaTint(.53*fade),fade*heat);
         #include <colorspace_fragment>
       }`
 }))
 embers.frustumCulled=false
 wake.add(embers)
 return wake
}

export function makeEarthEntry(scene){
 const root=new T.Group()
 scene.add(root)
 let seed=9213
 function random(){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   return seed/4294967296
 }
 const pixels=new Uint8Array(256*256*2)
 for(let i=0;i<pixels.length;i++)pixels[i]=random()*256
 const texture=new T.DataTexture(pixels,256,256,T.RGFormat)
 texture.wrapS=texture.wrapT=T.RepeatWrapping
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 let atlas
 const uniforms={continent:{value:null},coast:{value:null},entry:{value:0},tilt:{value:0},clock:{value:0},heat:{value:0},descent:{value:0},weather:{value:texture},
   cover:{value:0},mist:{value:0}}
 function prepareAtlas(){
   if(atlas)return
   atlas=createEarthAtlas()
   uniforms.continent.value=atlas.world
   uniforms.coast.value=atlas.coast
 }
 function releaseAtlas(){
   if(!atlas)return
   uniforms.continent.value=uniforms.coast.value=null
   atlas.dispose()
   atlas=null
 }
 const sphere=new T.SphereGeometry(4300,40,24)
 function skyLayer(fragmentShader,transparent,order){
   const layer=new T.Mesh(sphere,new T.ShaderMaterial({
     uniforms,vertexShader:shellVertex,fragmentShader,side:T.BackSide,
     transparent,depthTest:false,depthWrite:false
   }))
   layer.renderOrder=order
   root.add(layer)
   return layer
 }
 const sky=skyLayer(skyFragment,false,-100)
 // A separate translucent wisp crosses the lens and masks the handoff from
 // orbital weather to local geometry without a full white flash.
 const mist=skyLayer(air+`
   varying vec3 ray;
   uniform float mist;
   void main(){
     vec3 d=normalize(ray);
     vec2 p=d.xy*.029+vec2(.017*clock,.021*clock);
     float n=cloud(p+.019*cloud(p*.47));
     vec3 color=mix(vec3(.55,.72,.94),vec3(1.,.88,.75),n);
     gl_FragColor=vec4(color,mist*(.91+.09*smoothstep(.19,.84,n)));
     #include <colorspace_fragment>
   }`,true,900)
 const clouds=cumulus(root,random,uniforms)
 const wake=plasma(root,uniforms,random)
 return {
   prepareAtlas,
   update(t,ship,camera,seconds,elapsed=seconds){
     uniforms.entry.value=seconds
     uniforms.tilt.value=-camera.rotation.x
     uniforms.clock.value=elapsed
     uniforms.heat.value=smoothstep(seconds,1.05,3.2)*(1-smoothstep(seconds,5.15,7.13))
     uniforms.descent.value=smoothstep(seconds,11.82,12.39)
     // Only orbit() reads the maps. A skipped entry starts in sunset().
     if(uniforms.descent.value<1)prepareAtlas()
     else releaseAtlas()
     uniforms.cover.value=smoothstep(seconds,11.8,12.25)
     uniforms.mist.value=smoothstep(seconds,10.95,11.96)*(1-smoothstep(seconds,12.09,13.65))
     sky.position.copy(camera.position)
     mist.position.copy(camera.position)
     mist.visible=uniforms.mist.value>0
     clouds.visible=uniforms.cover.value>0
     clouds.position.x=t*1.34-8
     wake.visible=uniforms.heat.value>0
     if(wake.visible){
       wake.position.copy(ship.position)
       wake.quaternion.copy(ship.quaternion)
     }
   },
   dispose(){
     root.removeFromParent()
     root.traverse(obj=>{
       if(obj.isInstancedMesh)obj.dispose()
       if(obj.geometry&&obj.geometry!==sphere)obj.geometry.dispose()
       obj.material?.dispose()
     })
     sphere.dispose()
     texture.dispose()
     releaseAtlas()
   }
 }
}
