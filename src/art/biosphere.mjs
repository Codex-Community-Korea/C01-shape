import * as T from 'three'
import {delta,random} from '../planet/terrain.mjs'

// The hollow west of the landing site has a continuous rim above its spillway.
const basin={x:116,z:134}
const smooth=T.MathUtils.smoothstep
const daylight=hour=>smooth(Math.sin((hour-6)*Math.PI/12),-.2,.22)

// Scenery writes fresh colours every frame, including local habitat weather.
// Keep its sun, cloud layers and stars, and leave the next save's sky untouched.
function climate(scene){
  const sky=scene.children.find(o=>o.material?.uniforms?.haze?.value?.isColor)?.material.uniforms
  const swatches=[
    [sky?.haze.value,0x303e78,0xa1e4ff],
    [sky?.zenith?.value,0x06162f,0x2074c7],
    [scene.fog?.color,0x263764,0x93c9e5]
  ].filter(([c])=>c?.isColor).map(([color,night,day])=>({
    color,night:new T.Color(night),day:new T.Color(day),before:color.clone(),after:color.clone()
  }))
  const target=new T.Color(),cloud=new T.Color(0x92adc4),flash=new T.Color(0xcaffff)
  function reset(){
    for(const s of swatches)if(s.color.equals(s.after))s.color.copy(s.before)
  }
  function tint(t,day,burst){
    const strength=smooth(t.air,0,1)*(.55+.37*day)*(.86+.14*t.warmth)
    for(const s of swatches){
      s.before.copy(s.color)
      target.copy(s.night).lerp(s.day,day).lerp(cloud,t.rain*day*.67)
      s.color.lerp(target,strength).lerp(flash,burst)
      s.after.copy(s.color)
    }
  }
  return {reset,tint,sun:sky?.sun,haze:sky?.haze,zenith:sky?.zenith}
}

function veil(geometry,uniforms,vertexShader,fragmentShader){
  return new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,side:T.DoubleSide,forceSinglePass:true,
    transparent:true,depthWrite:false
  }))
}

// One distant band around the observer. Leave the local polar curtains free
// to fill the sky when the player is on the northern survey route.
function aurora(clock){
  const strength={value:0}
  const mesh=veil(new T.PlaneGeometry(1,1,160,1),{clock,strength},`
    uniform float clock;
    varying vec2 ribbon;
    void main(){
      float a=(uv.x-.5)*6.283185;
      float fold=sin(5.*a+clock*.09)+.47*sin(11.*a-clock*.15);
      float r=77.+fold*8.-13.*uv.y;
      float y=14.+fold*4.3+uv.y*(31.+7.*sin(8.*a));
      ribbon=vec2(a,uv.y);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(sin(a)*r,y,-cos(a)*r,1.);
    }`,`
    varying vec2 ribbon;
    uniform float clock,strength;
    void main(){
      float u=ribbon.x,v=ribbon.y;
      float a=133.*u+2.5*sin(8.*u+clock*.17)+.4*clock;
      float beams=.75+.16*sin(a)+.09*sin(3.*a);
      float body=smoothstep(.0,.105,v)*pow(1.-v,2.3);
      float lace=1.-smoothstep(.0,.073,abs(v-.11));
      float gap=.28+.72*smoothstep(-.7,.35,cos(3.*u+clock*.042)+.5*cos(7.*u));
      float echo=1.-smoothstep(.0,.11,abs(v-.58-.085*cos(6.*u-clock*.08)));
      vec3 light=mix(vec3(.04,.94,.63),vec3(.56,.22,1.),smoothstep(.12,.57,v));
      gl_FragColor=vec4(light,strength*gap*beams*(.78*body+.23*lace+.105*echo));
      #include <colorspace_fragment>
    }`)
  mesh.name='Biosphere · lights'
  mesh.frustumCulled=false
  mesh.renderOrder=-4
  mesh.material.blending=T.AdditiveBlending
  return {mesh,strength}
}

// Walk the shoreline in a scrambled angular order. The low preset keeps
// complete islands around the basin instead of clipping one side of the lake.
function marsh(ground,level,points,colors){
  const rng=random(ground.seed+820),pivots=[],islands=[]
  const bed=(x,z)=>ground.height(basin.x+x,basin.z+z)-level
  const color=n=>new T.Color(n).toArray()
  const root=color(0x144d40),vein=color(0x9bca63),edge=color(0x3e9f6b)
  const olive=color(0x568552),lime=color(0xc5dc6e),gold=color(0xffae36)
  const husk=color(0x984e2e),cream=color(0xfff8db),pink=color(0xff81ac),rose=color(0xc42b60)
  function tri(a,b,c,p,q,r){
    points.push(...a,...b,...c)
    colors.push(...p,...q,...r)
  }
  // Integral part selects reeds, pads or petals. The fraction is their
  // individual germination time, preserved across saves and quality changes.
  function mark(x,y,z,code){
    while(pivots.length<points.length/3*4)pivots.push(x,y,z,code)
  }
  function reeds(x,z,start){
    for(let i=0;i<6;i++){
      const a=x+rng()*.97-.485,b=z+rng()*.97-.485,y=bed(a,b)-.025
      const h=.46+rng()*.66
      for(let j=0;j<7;j++){
        const angle=j*2.4+i,dx=Math.cos(angle),dz=Math.sin(angle)
        const reach=.13+.32*rng(),lift=h*(.48+.38*rng())
        const u=[a,y,b],v=[a+dx*reach*.44,y+lift*.67,b+dz*reach*.44]
        const p=[v[0]+.04*dz,v[1],v[2]-.04*dx],q=[v[0]-.04*dz,v[1],v[2]+.04*dx]
        tri(u,p,q,root,olive,edge)
        tri(q,p,[a+dx*reach,y+lift,b+dz*reach],edge,olive,j%3?vein:lime)
      }
      if(i%2===0)for(const [dx,dz] of [[.015,0],[0,.015]]){
        const head=[a,y+h,b]
        tri([a-dx,y,b-dz],[a+dx,y,b+dz],head,root,root,vein)
        tri([a,y+h-.19,b],[a+dx*2,y+h-.11,b+dz*2],[a-dx*2,y+h-.11,b-dz*2],husk,husk,gold)
        tri([a-dx*2,y+h-.11,b-dz*2],[a+dx*2,y+h-.11,b+dz*2],head,gold,husk,cream)
      }
      mark(a,y,b,1+start+i*.009)
    }
  }
  function lily(x,z,r,angle,start,blossom){
    const y=.031+.014*rng(),core=[x,y,z]
    const lip=a=>[x+r*Math.cos(a),y+.018+.011*Math.sin(4*a),z+.85*r*Math.sin(a)]
    for(let j=0;j<11;j++){
      const a=angle+j*.52
      tri(core,lip(a+.52),lip(a),root,j%3?edge:vein,j%2?olive:edge)
    }
    mark(x,0,z,2+start)
    if(!blossom)return
    const white=rng()<.46
    for(let j=0;j<13;j++){
      const a=angle+2.4*j,dx=Math.cos(a),dz=Math.sin(a)
      const w=r*(j<8?.56:.36),tip=y+r*(j<8?.32:.49)
      const m=[x+dx*w*.52,y+.068,z+dz*w*.52],p=[m[0]+w*.32*dz,m[1],m[2]-w*.32*dx]
      const q=[m[0]-w*.32*dz,m[1],m[2]+w*.32*dx]
      const petal=white?cream:pink
      tri(core,p,q,white?gold:rose,petal,petal)
      tri(q,p,[x+dx*w,tip,z+dz*w],petal,petal,cream)
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,b=a+Math.PI/3
      tri([x,y+.165,z],[x+.065*Math.cos(a),y+.05,z+.065*Math.sin(a)],
        [x+.065*Math.cos(b),y+.05,z+.065*Math.sin(b)],lime,gold,gold)
    }
    mark(x,0,z,3+start+.083)
  }
  function plant(i){
    mark(0,0,0,0)
    const a=((i*7+17)%24+rng()*.27)*Math.PI/12,dx=Math.cos(a),dz=Math.sin(a)
    let r=0
    while(r<10.75&&bed(dx*r,dz*r)<-.025)r+=.125
    if(r<3.5)return
    const start=.72*(i*.382%1)
    reeds(dx*r,dz*r,start)
    r-=.7
    while(r>3.6&&bed(dx*r,dz*r)>-.135)r-=.125
    const x=dx*r,z=dz*r
    islands.push([x,z,start])
    for(let j=0;j<5;j++){
      const angle=a+j*2.4,d=j?.54+.108*j:0
      const px=x+d*Math.cos(angle),pz=z+d*Math.sin(angle)
      const size=j?.17+rng()*.15:.37+rng()*.1
      if(Math.hypot(px,pz)<3||bed(px,pz)>-.077)continue
      lily(px,pz,size,angle,start+.028+j*.012,j===0||j===2&&i%3===0)
    }
  }
  return {plant,islands,attribute(){
    mark(0,0,0,0)
    return new T.Float32BufferAttribute(pivots,4)
  }}
}

function shore(ground,level,u){
  const rng=random(ground.seed+130),points=[],colors=[],ends=[0]
  const tint=new T.Color(),garden=marsh(ground,level,points,colors)
  for(let i=0;i<1150;i++){
    const x=rng()*20-10,z=rng()*18-9
    const y=ground.height(basin.x+x,basin.z+z)-level
    if(y<.008||y>.082)continue
    const angle=rng()*6.28,scale=.2+rng()*.4
    for(let j=0;j<7;j++){
      const a=angle+j*2.4,d=.065*scale,h=scale*(.4+rng()*.6)
      const dx=Math.cos(a),dz=Math.sin(a),bend=scale*(.2+rng()*.45)
      points.push(x-dz*d,y-.027,z+dx*d,x+dz*d,y-.027,z-dx*d,x+dx*bend,y+h,z+dz*bend)
      tint.setHSL(.31+rng()*.12,.56,.41)
      for(const b of [.36,.53,1.8])colors.push(tint.r*b,tint.g*b,tint.b*b)
    }
    if(rng()<.34){
      const top=y+scale*1.24
      for(const [dx,dz] of [[.017,0],[0,.017]]){
        points.push(x-dx,y-.03,z-dz,x+dx,y-.03,z+dz,x,top,z)
        colors.push(.03,.16,.05,.04,.21,.09,.68,.8,.25)
      }
      for(let j=0;j<5;j++){
        const a=angle+j*1.2566,dx=Math.cos(a),dz=Math.sin(a)
        const px=x+dx*.085,pz=z+dz*.085
        points.push(x,top-.05,z,px-.055*dz,top+.05,pz+.055*dx,px+.055*dz,top+.05,pz-.055*dx)
        colors.push(.97,.23,.12,1,.92,.43,1,.64,.15)
      }
    }
    // Small clusters of blue stone and glacial glass break the shallows.
    const px=rng()*15-7.5,pz=rng()*13-6.5
    const base=ground.height(basin.x+px,basin.z+pz)-level
    if(base<-.072&&base>-.27){
      const width=.07+.17*rng(),height=.5+rng()*.65
      for(let j=0;j<5;j++){
        const a=j*1.25664,b=a+1.25664
        points.push(px+width*Math.cos(a),base-.028,pz+width*Math.sin(a),
          px+width*.38,base+width*height,pz-width*.1,
          px+width*Math.cos(b),base-.028,pz+width*Math.sin(b))
        tint.set(j%2?0x428ea3:0x26587a)
        colors.push(tint.r,tint.g,tint.b,.61,.94,.93,tint.r,tint.g,tint.b)
      }
    }
    const group=ends.length-1
    if(group%4===0&&group<96)garden.plant(group/4)
    ends.push(points.length/3)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('sprout',garden.attribute())
  geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  mesh.material.onBeforeCompile=shader=>{
    const {wetland,clock,rain,drop,day}=u
    Object.assign(shader.uniforms,{wetland,clock,rain,drop,day})
    shader.vertexShader='attribute vec4 sprout; uniform float wetland,clock,rain,drop,day;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(sprout.w>0.){
          float start=fract(sprout.w);
          float growth=smoothstep(start,start+.16,wetland);
          vec3 offset=position-sprout.xyz;
          float a=dot(sprout.xz,vec2(.82,1.73));
          transformed=sprout.xyz+offset*growth;
          if(sprout.w<2.){
            float wind=sin(a+1.62*clock)+.32*sin(2.7*a-3.8*clock);
            transformed.x+=growth*offset.y*offset.y*(.043+.066*rain)*wind;
          }else{
            float bob=sin(a+clock*1.26)+rain*.54*sin(a*3.-clock*3.6);
            transformed.y-=drop;
            transformed.y+=growth*bob*(.005+.013*offset.x);
            transformed.xz+=growth*.018*vec2(sin(clock*.64+a),cos(clock*.47+a));
            if(sprout.w>3.){
              float fold=.52*(1.-day)+.19*rain+.64*(1.-growth);
              transformed.xz-=offset.xz*growth*fold*.48;
              transformed.y+=length(offset.xz)*growth*fold*.57;
            }
          }
        }
      `)
  }
  mesh.name='Biosphere · rushes'
  mesh.position.y=level
  return {mesh,ends,islands:garden.islands}
}

// One texel holds the ridge elevation in a given direction from four
// places on the water. Reflections use this 512-byte map, no second camera.
function ridgeline(ground,level){
  const width=128,data=new Uint8Array(width*4)
  for(let i=0;i<width;i++){
    const a=(i+.5)*Math.PI*2,dx=Math.sin(a),dz=Math.cos(a)
    for(let side=0;side<4;side++){
      const x=basin.x+(side%2?5:-5),z=basin.z+(side<2?-5:5)
      let slope=0
      for(let r=3;r<=47;r+=2){
        slope=Math.max(slope,(ground.height(x+r*dx,z+r*dz)-level)/r)
      }
      data[4*i+side]=Math.round(255*slope/Math.hypot(1,slope))
    }
  }
  const texture=new T.DataTexture(data,width,1)
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.wrapS=T.RepeatWrapping
  texture.needsUpdate=true
  return texture
}

// Low vapour settles back onto the lake after the initial impact plume.
function mist(u,islands){
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  // Two drifting patches, then a mote keyed to one of the growing islands.
  // The existing vapour batch carries pollen by day and fireflies at night.
  const home=new T.InstancedBufferAttribute(new Float32Array(96*3),3)
  for(let i=0;i<home.count;i++){
    const patch=islands.length&&i%3===2?islands[Math.floor(i/3)%islands.length]:null
    if(patch)home.setXYZ(i,...patch)
    else home.setXYZ(i,0,0,-1)
  }
  geo.setAttribute('island',home)
  const mesh=veil(geo,u,`
      attribute vec3 island;
      uniform float clock,day,front,impact,wetland,rain;
      varying vec2 uvMist;
      varying vec4 vapor;
      varying float mote;
      void main(){
        float id=float(gl_InstanceID),s=fract(id*.618),rise=fract(id*.732);
        uvMist=position.xy;
        mote=step(0.,island.z);
        if(mote>.5){
          float growth=smoothstep(island.z+.08,island.z+.24,wetland);
          float phase=id*1.77+clock*(.58+.32*s);
          float flicker=pow(max(0.,sin(phase*1.71)),3.);
          float h=.36+.28*rise+.19*sin(phase*.71);
          vec3 pos=vec3(island.x+.56*cos(phase),h,island.y+.58*sin(phase*1.38));
          vec4 v=modelViewMatrix*vec4(pos,1.);
          v.xy+=position.xy*growth*mix(.146,.046,day)*(.6+.4*flicker);
          float alpha=growth*(.19+.8*flicker)*(1.-.85*rain)*smoothstep(.54,2.,-v.z);
          vapor=vec4(mix(vec3(.59,1.,.22),vec3(1.,.83,.34),day),alpha);
          gl_Position=projectionMatrix*v;
          return;
        }
        float a=id*2.4+.14*sin(clock*.27+id);
        float t=4.*(1.-impact);
        float plume=smoothstep(.0,.24,t)*(1.-smoothstep(.53,3.2,t));
        float r=min(front*.87,3.3+s*3.2);
        float y=.037+rise*.32+plume*(.32+1.6*rise);
        vec3 p=vec3(cos(a)*r,y,sin(a)*r*.76);
        vec4 v=modelViewMatrix*vec4(p,1.);
        v.xy+=position.xy*vec2(1.2+rise*1.45,.25+.32*s+plume*1.09);
        float alpha=(.041+.126*plume)*smoothstep(1.,3.,-v.z)*smoothstep(.0,.42,t);
        vapor=vec4(mix(vec3(.14,.38,.57),vec3(.73,.92,1.),day),alpha);
        gl_Position=projectionMatrix*v;
      }`,`
      varying vec2 uvMist;
      varying vec4 vapor;
      varying float mote;
      void main(){
        float d=dot(uvMist,uvMist);
        float f=max(0.,1.-d);
        float core=mote*(1.-smoothstep(.0,.085,d));
        float intensity=f*f*(1.-.76*mote)+.76*core;
        gl_FragColor=vec4(mix(vapor.rgb,vec3(1.,1.,.81),core),vapor.a*intensity);
        #include <colorspace_fragment>
      }`)
  mesh.name='Biosphere · vapor'
  mesh.renderOrder=2
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),11)
  return mesh
}

// Small bathymetry map sampled along the refracted ray. The other channels
// hold mottled silt and gravel, so the floor stays still as the surface moves.
function lakebed(ground,level){
  const n=128,data=new Uint8Array(n*n*4),rng=random(ground.seed+411)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)*24/n-12,z=(j+.5)*24/n-12,k=(j*n+i)*4
    const d=level-ground.height(basin.x+x,basin.z+z)
    const drift=Math.sin(z*1.53+x*.91)+Math.cos(x*1.91-z*.76)
    const seam=Math.sin(5*x+drift)+Math.cos(6.2*z+drift*2)
    data[k]=Math.round(255*T.MathUtils.clamp(.5+d,0,1))
    data[k+1]=128+37*drift+29*seam*.5
    data[k+2]=rng()*255
    data[k+3]=255*(1-smooth(Math.abs(seam),.01,.26))
  }
  const map=new T.DataTexture(data,n,n)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function meltwater(ground,clock,sky){
  const level=ground.height(basin.x,basin.z)+.28
  // Match the same metre grid and triangle diagonal as the ground. Signed
  // depth interpolates to the true shoreline, even while the lake is rising.
  const geo=new T.PlaneGeometry(24,22,48,44).rotateX(-Math.PI/2)
  const p=geo.attributes.position,depth=new T.BufferAttribute(new Float32Array(p.count),1)
  for(let i=0;i<p.count;i++){
    depth.setX(i,level-ground.height(basin.x+p.getX(i),basin.z+p.getZ(i)))
  }
  geo.setAttribute('bed',depth)
  const u={clock,rim:{value:ridgeline(ground,level)},floorMap:{value:lakebed(ground,level)},
    sun:sky.sun??{value:new T.Vector3(-.32,.85,-.4).normalize()},
    haze:sky.haze??{value:new T.Color(0x79b9d8)},zenith:sky.zenith??{value:new T.Color(0x4a72be)},
    front:{value:0},day:{value:0},drop:{value:0},impact:{value:0},rain:{value:0},wetland:{value:0}}
  const water=veil(geo,u,`
    attribute float bed;
    uniform float drop;
    varying float depth;
    varying vec2 cell;
    varying vec3 eye;
    void main(){
      cell=position.xz;
      depth=bed-drop;
      // Drape the damp sand outside the waterline over the actual terrain.
      vec4 world=modelMatrix*vec4(position+vec3(0.,max(0.,.008-depth),0.),1.);
      eye=cameraPosition-world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,`
    varying float depth;
    varying vec2 cell;
    varying vec3 eye;
    uniform vec3 sun,haze,zenith;
    uniform sampler2D rim,floorMap;
    uniform float day,clock,impact,rain,drop,front;
    void main(){
      float r=length(cell);
      if(depth<-.082||r>front+.37)discard;
      float seconds=4.*(1.-impact);
      float wave=r-3.9*seconds;
      float train=impact*smoothstep(-3.3,-.42,wave)*(1.-smoothstep(.32,1.25,wave));
      float radial=sin(wave*6.7+.18*sin(cell.x*4.))*train;
      // Curl the long waves before adding capillary ripples. A single regular
      // slope can reflect the whole ridge in parallel stripes at grazing angles.
      vec2 flow=sin(vec2(dot(cell,vec2(.76,-.43)),dot(cell,vec2(.54,1.04)))+clock*vec2(.27,-.32));
      vec2 drift=sin(vec2(dot(cell,vec2(1.21,2.27)),dot(cell,vec2(-1.5,1.82)))+flow.yx*2.1+clock*vec2(.8,-.93));
      vec2 ripple=sin(cell*vec2(7.,9.)+flow+drift.yx*2.8+clock*vec2(1.6,-1.14));
      vec2 w=.52*drift+.46*ripple+.25*sin(cell.yx*vec2(20.,17.)+ripple*2.2+1.9*clock);
      vec2 slope=w*(.042+.012*rain)+.146*radial*cell/max(r,.01);
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      vec3 view=normalize(eye);
      vec3 bent=refract(-view,normal,.75);
      vec2 bottom=cell+bent.xz*max(depth,0.)/max(.42,-bent.y);
      vec4 soil=texture2D(floorMap,.5+bottom/24.);
      float path=max(0.,soil.r-.5-drop)/max(.42,-bent.y);
      float silt=.57*soil.g+.43*soil.b;
      float wash=depth+.008*drift.y+.004*ripple.y;
      float gap=front-r+.085*flow.x+.038*drift.y;
      float wetness=smoothstep(-.08,-.004,wash)*smoothstep(-.33,.01,gap);
      float edge=smoothstep(.0,.036,wash)*smoothstep(.0,.19,gap);
      vec3 sand=mix(vec3(.059,.033,.038),vec3(.29,.132,.082),silt)*(.27+.73*day);
      float damp=.42*wetness;
      if(edge<=0.){
        gl_FragColor=vec4(sand,damp);
        #include <colorspace_fragment>
        return;
      }
      vec3 ray=reflect(-view,normal);
      vec2 mixAt=clamp(cell*.1+.5,0.,1.);
      float direction=atan(ray.x,ray.z)*.15915494;
      vec4 ridge=texture2D(rim,vec2(direction,.5));
      vec2 edges=mix(ridge.xz,ridge.yw,mixAt.x);
      float hill=mix(edges.x,edges.y,mixAt.y);
      float sky=smoothstep(hill-.17,hill+.13,ray.y);
      float fresnel=pow(1.-clamp(dot(view,normal),0.,1.),3.);
      float gleam=pow(max(0.,dot(ray,sun)),122.)*day*.62;
      float shore=1.-smoothstep(.014,.051,wash);
      vec3 floorColor=mix(vec3(.008,.19,.22),vec3(.19,.76,.60),silt);
      floorColor+=vec3(.07,.16,.16)*soil.a;
      vec3 col=mix(floorColor,vec3(.004,.115,.246),1.-exp(-5.2*path));
      col*=.14+.86*day;
      vec3 clouds=mix(haze,zenith,smoothstep(.0,.77,ray.y));
      vec3 blue=mix(vec3(.23,.61,.91)*(.18+.82*day),clouds,.47);
      vec3 reflection=mix(vec3(.05,.147,.196)*(.17+.83*day),blue,sky);
      col=mix(col,reflection,.11+.5*fresnel);
      float flake=sin(dot(cell,vec2(16.7,12.3))+ripple.y+flow.x+clock);
      float glint=smoothstep(1.16,1.58,w.x-.52*w.y+.39*flake);
      col+=vec3(.58,.87,1.)*glint*(.03+.22*day)*(.3+.7*sky);
      col+=vec3(.03,.68,.86)*(1.-day)*sky*fresnel*(.24+.16*sin(15.*direction+clock*.28));
      if(rain>.0){
        vec2 grid=cell*1.25;
        float seed=fract(sin(dot(floor(grid),vec2(31.61,53.97)))*4171.7);
        float phase=fract(clock*1.6+seed*9.);
        vec2 origin=.33+.34*fract(seed*vec2(13.,17.));
        float ring=abs(length(fract(grid)-origin)-phase*.31);
        col+=vec3(.14,.35,.49)*rain*(1.-phase)*(.27+.73*day)*(1.-smoothstep(.0,.024,ring));
      }
      float lap=1.-smoothstep(.001,.014,abs(wash-.018));
      float foam=1.-smoothstep(.04,.26,abs(gap-.22));
      float crest=smoothstep(.60,.99,radial);
      float echo=1.-smoothstep(.0,.095,abs(gap-1.24-.04*w.y));
      col+=vec3(.22,.68,.86)*(.077*shore+.13*lap*(.6+.4*ripple.x));
      col+=vec3(.54,.9,1.)*(.54*foam+.5*crest+.29*impact*echo)*(.68+.29*ripple.y);
      col+=vec3(1.,.93,.76)*gleam;
      col=mix(sand,col,edge);
      float alpha=mix(damp,.78+.105*fresnel+.09*smoothstep(.01,.23,path),edge);
      gl_FragColor=vec4(col,alpha*(1.-smoothstep(72.,105.,length(eye))));
      #include <colorspace_fragment>
    }`)
  water.name='Biosphere · meltwater'
  water.renderOrder=-1
  const {mesh:rushes,ends,islands}=shore(ground,level,u)
  const group=new T.Group()
  const vapor=mist(u,islands)
  group.add(water,rushes,vapor)
  function update(t,day,low){
    // The centre is a saddle between two hollows. Flood outward from it
    // rather than exposing two low puddles before the impact point is wet.
    const seconds=4*(1-t.impact)
    const drop=.06*(1-smooth(t.water,.65,1))+.055*Math.exp(-2.5*seconds)
    u.front.value=.52+12.2*(1-Math.exp(-.94*seconds))
    vapor.position.y=water.position.y=level-drop
    vapor.geometry.instanceCount=low?45:96
    u.drop.value=drop
    u.day.value=day
    u.impact.value=t.impact
    u.rain.value=t.rain
    const restored=T.MathUtils.clamp(t.wetland??0,0,1)
    const pioneers=.17*smooth(t.life,.1,.72)+.024*t.rain
    u.wetland.value=(pioneers+(1-pioneers)*restored)*(1-smooth(t.impact,0,.1))
    const growth=Math.max(restored,smooth(t.life,.08,.83))*(1-smooth(t.impact,0,.3))
    const leaves=ends[Math.floor((ends.length-1)*growth*(low?.46:1))]
    rushes.visible=leaves>0
    rushes.geometry.setDrawRange(0,leaves)
  }
  return {group,update}
}

function crown(impact,day){
  const mesh=veil(new T.PlaneGeometry(1,1,112,6),{impact,day},`
    uniform float impact;
    varying vec3 surface;
    void main(){
      float t=4.*(1.-impact),v=uv.y,a=uv.x*6.283185;
      float arc=smoothstep(.0,.48,t)*(1.-smoothstep(.67,1.76,t));
      float teeth=.5+.5*sin(a*13.+1.6*sin(5.*a)+.6*cos(17.*a));
      float fold=sin(a*7.+cos(a*3.)+1.3*t);
      float rim=.53+.23*fold+1.02*teeth*teeth+.17*sin(9.*a);
      float r=.12+2.6*t+.13*fold+.62*v*v*arc;
      float h=.14+arc*rim*v+.26*arc*sin(v*3.14159);
      surface=vec3(a,v,fold);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(cos(a)*r,h,sin(a)*r,1.);
    }`,`
    uniform float day,impact;
    varying vec3 surface;
    void main(){
      float t=4.*(1.-impact);
      float a=surface.x,v=surface.y;
      float foam=smoothstep(.56,.98,v);
      float spray=.5+.5*sin(a*85.+sin(a*31.)*2.8+v*2.);
      float fade=smoothstep(.0,.12,t)*(1.-smoothstep(.95,1.76,t));
      vec3 body=mix(vec3(.013,.21,.49),vec3(.064,.8,.86),.5+.5*surface.z);
      vec3 color=mix(body,vec3(.87,.99,1.),foam*.91+spray*.09)*(.52+.48*day);
      float fringe=1.-smoothstep(.84+.145*spray,1.,v);
      gl_FragColor=vec4(color,fade*(.38+.42*foam+.12*spray)*fringe*smoothstep(.0,.12,v));
      #include <colorspace_fragment>
    }`)
  mesh.name='Biosphere · impact crown'
  return mesh
}

// Follow a curved approach from the northern sky. The ion tail samples the
// same trajectory as the nucleus, so reloading mid-flight needs no history.
function comet(ground,clock){
  const group=new T.Group(),q={value:0},impact={value:0},light={value:1}
  group.position.y=ground.height(basin.x,basin.z)
  const path=`uniform float q;
    vec3 pointAt(float s){return vec3(42.*s,20.*s+9.*s*(1.-s),-83.*s);}`
  const tail=veil(new T.PlaneGeometry(2,2,48,1),{q,clock},path+`
    varying vec2 trail;
    void main(){
      float s=q+uv.x*.33;
      vec4 a=modelViewMatrix*vec4(pointAt(s),1.);
      vec3 b=(modelViewMatrix*vec4(pointAt(s+.01),1.)).xyz;
      vec3 side=cross(a.xyz,b-a.xyz);
      float width=(1.1+2.9*uv.x)*mix(.55,1.,smoothstep(.0,.22,s));
      a.xyz+=side/max(length(side),.0001)*position.y*width;
      trail=vec2(uv.x,position.y);
      gl_Position=projectionMatrix*a;
    }`,`
    varying vec2 trail;
    uniform float clock;
    void main(){
      float x=trail.x,y=trail.y;
      float flow=14.*x-3.*clock;
      float spine=y+.088*sin(flow)*x;
      float gas=exp(-4.8*spine*spine);
      float core=exp(-69.*spine*spine);
      float thread=exp(-200.*pow(abs(y-.32*x+.074*sin(flow*.7)),2.));
      vec3 color=mix(vec3(.026,.31,1.),vec3(.65,1.,1.),core);
      float alpha=(.68*gas+.53*core+.25*thread)*pow(1.-x,1.36);
      gl_FragColor=vec4(color,alpha);
      #include <colorspace_fragment>
    }`)
  tail.name='Biosphere · ion tail'
  const nucleus=veil(new T.PlaneGeometry(2,2),{q},path+`
    varying vec2 disc;
    void main(){
      vec4 p=modelViewMatrix*vec4(pointAt(q),1.);
      disc=position.xy;
      float radius=1.65+1.47*q;
      p.xy+=disc*radius;
      gl_Position=projectionMatrix*p;
    }`,`
    varying vec2 disc;
    void main(){
      float d=length(disc);
      float flare=exp(-abs(disc.y)*70.-abs(disc.x)*3.);
      float a=exp(-d*d*9.)*.54+exp(-d*d*65.)+flare;
      vec3 c=mix(vec3(.07,.63,1.),vec3(1.),1.-smoothstep(.035,.24,d));
      gl_FragColor=vec4(c,a);
      #include <colorspace_fragment>
    }`)
  nucleus.name='Biosphere · ice'
  nucleus.material.blending=T.AdditiveBlending
  nucleus.renderOrder=1
  const crest=crown(impact,light)
  const shards=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.ShaderMaterial({
    uniforms:{impact,day:light},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float impact;
      varying vec3 facet;
      varying float alpha;
      void main(){
        float id=float(gl_InstanceID);
        float a=id*2.4;
        float seed=fract(id*.719),chunk=step(.72,fract(id*.431));
        float seconds=4.*(1.-impact);
        float fraction=seconds/(1.1+2.25*fract(id*.297));
        float t=min(1.,fraction);
        float arc=4.*t*(1.-t);
        vec3 p=vec3(cos(a),0.,sin(a))*(.1+t*(2.3+4.1*seed));
        p.y=.21+arc*(1.03+3.83*fract(id*.423));
        float spin=id+t*(6.+4.*seed);
        mat2 tilt=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
        vec3 n=normal,v=position;
        v.x+=.27*v.y;
        v*=mix(vec3(.033,.082,.032),vec3(.15,.074+.15*seed,.12),chunk);
        v.xy=tilt*v.xy;
        n.xy=tilt*n.xy;
        v.yz=tilt*v.yz;
        n.yz=tilt*n.yz;
        p+=v*(.62+fract(id*.297));
        facet=n;
        alpha=smoothstep(.0,.11,seconds)*(1.-smoothstep(.81,1.,t));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float day;
      varying vec3 facet;
      varying float alpha;
      void main(){
        float shade=.5+.5*dot(facet,vec3(.41,.84,-.35));
        vec3 c=mix(vec3(.018,.12,.36),vec3(.14,.75,.94),shade);
        c=mix(c,vec3(.99,1.,1.),smoothstep(.56,.89,shade));
        gl_FragColor=vec4(c*(.48+.52*day),alpha);
        #include <colorspace_fragment>
      }`
  }),128)
  shards.name='Biosphere · ice spray'
  group.add(nucleus,tail,shards,crest)
  for(const mesh of group.children)mesh.frustumCulled=false
  function update(t,low,day){
    q.value=1-t.comet*(.69+.31*t.comet)
    impact.value=t.impact
    light.value=day
    tail.visible=nucleus.visible=t.comet<1
    crest.visible=t.impact>.56
    shards.visible=t.impact>.14
    shards.count=low?60:128
  }
  return {group,update}
}

export function createBiosphere(scene,ground){
  const sky=climate(scene),clock={value:0}
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const landing=new T.Group()
  landing.name='Biosphere · west basin'
  let water,flight,curtain
  function reset(){
    sky.reset()
    landing.visible=false
    if(curtain)curtain.mesh.visible=false
  }
  function render(e,t,time,hour,low=false,context={}){
    reset()
    if(!t||(!t.seeded&&t.comet==null))return
    const eye=context.camera?.position??context.pilot??basin
    const day=daylight(hour)
    clock.value=still?0:time
    sky.tint(t,day,still?0:.35*smooth(t.impact,.72,.98))
    const glow=t.breathable&&day<.98&&context.shot!=='aurora'?
      (1-day)*smooth(Math.hypot(delta(eye.x-142),delta(eye.z-40)),31,52):0
    if(glow>0){
      if(!curtain){
        curtain=aurora(clock)
        scene.add(curtain.mesh)
      }
      curtain.mesh.visible=true
      curtain.mesh.position.set(eye.x,eye.y??5,eye.z)
      curtain.strength.value=glow*(1-.72*t.rain)
    }
    if(t.comet==null)return
    const dx=delta(basin.x-eye.x),dz=delta(basin.z-eye.z)
    const flying=t.comet<1||t.impact>.14
    if(!flying&&Math.hypot(dx,dz)>116)return
    if(!landing.parent)scene.add(landing)
    landing.visible=true
    landing.position.set(eye.x+dx,0,eye.z+dz)
    if(flying){
      if(!flight){
        flight=comet(ground,clock)
        landing.add(flight.group)
      }
      flight.update(t,low,day)
    }
    if(flight)flight.group.visible=flying
    if(t.comet===1){
      if(!water){
        water=meltwater(ground,clock,sky)
        landing.add(water.group)
      }
      water.update(t,day,low)
    }
    if(water)water.group.visible=t.comet===1
  }
  return {reset,render}
}
