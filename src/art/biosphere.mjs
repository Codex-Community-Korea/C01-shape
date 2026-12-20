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
  return {reset,tint,sun:sky?.sun}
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

// Low tufts grow only on dry sand just above the waterline. Bake the leaves
// in a single buffer, so vegetation can grow by changing the draw range.
function shore(ground,level){
  const rng=random(ground.seed+130),points=[],colors=[],ends=[0]
  const tint=new T.Color()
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
    ends.push(points.length/3)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  mesh.name='Biosphere · rushes'
  mesh.position.y=level
  return {mesh,ends}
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

function meltwater(ground,clock,sun){
  const level=ground.height(basin.x,basin.z)+.28
  // Match the same metre grid and triangle diagonal as the ground. Signed
  // depth interpolates to the true shoreline, even while the lake is rising.
  const geo=new T.PlaneGeometry(24,22,24,22).rotateX(-Math.PI/2)
  const p=geo.attributes.position,depth=new T.BufferAttribute(new Float32Array(p.count),1)
  for(let i=0;i<p.count;i++){
    depth.setX(i,level-ground.height(basin.x+p.getX(i),basin.z+p.getZ(i)))
  }
  geo.setAttribute('bed',depth)
  const u={clock,rim:{value:ridgeline(ground,level)},sun:sun??{value:new T.Vector3(-.32,.85,-.4).normalize()},
    day:{value:0},drop:{value:0},impact:{value:0},rain:{value:0}}
  const water=veil(geo,u,`
    attribute float bed;
    uniform float drop;
    varying float depth;
    varying vec2 cell;
    varying vec3 eye;
    void main(){
      cell=position.xz;
      depth=bed-drop;
      vec4 world=modelMatrix*vec4(position,1.);
      eye=cameraPosition-world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,`
    varying float depth;
    varying vec2 cell;
    varying vec3 eye;
    uniform vec3 sun;
    uniform sampler2D rim;
    uniform float day,clock,impact,rain;
    void main(){
      if(depth<=.0)discard;
      float r=length(cell);
      float wave=r-11.*(1.-impact);
      float swell=impact*exp(-.48*wave*wave);
      // Curl the long waves before adding capillary ripples. A single regular
      // slope can reflect the whole ridge in parallel stripes at grazing angles.
      vec2 flow=sin(vec2(dot(cell,vec2(.76,-.43)),dot(cell,vec2(.54,1.04)))+clock*vec2(.27,-.32));
      vec2 drift=sin(vec2(dot(cell,vec2(1.21,2.27)),dot(cell,vec2(-1.5,1.82)))+flow.yx*2.1+clock*vec2(.8,-.93));
      vec2 ripple=sin(cell*vec2(7.,9.)+flow+drift.yx*2.8+clock*vec2(1.6,-1.14));
      vec2 w=.52*drift+.46*ripple+.25*sin(cell.yx*vec2(20.,17.)+ripple*2.2+1.9*clock);
      vec3 normal=normalize(vec3(w.x,0.,w.y)*(.042+.012*rain)+vec3(0.,1.,0.));
      vec3 view=normalize(eye);
      vec3 ray=reflect(-view,normal);
      vec2 mixAt=clamp(cell*.1+.5,0.,1.);
      float direction=atan(ray.x,ray.z)*.15915494;
      vec4 ridge=texture2D(rim,vec2(direction,.5));
      vec2 edges=mix(ridge.xz,ridge.yw,mixAt.x);
      float hill=mix(edges.x,edges.y,mixAt.y);
      float sky=smoothstep(hill-.17,hill+.13,ray.y);
      float fresnel=pow(1.-clamp(dot(view,normal),0.,1.),3.);
      float gleam=pow(max(0.,dot(ray,sun)),122.)*day*.62;
      float wash=depth+.007*drift.y+.003*ripple.y;
      float shore=1.-smoothstep(.013,.055,wash);
      vec3 col=mix(vec3(.079,.56,.46),vec3(.006,.15,.27),smoothstep(.015,.36,depth));
      vec3 reflection=mix(vec3(.072,.13,.18),vec3(.28,.69,.94),sky);
      col=mix(col,reflection,.14+.47*fresnel);
      col*=.19+.81*day;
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
      col+=vec3(.36,.86,1.)*(.15*shore+.71*swell*(.7+.3*cos(11.*wave)));
      col+=vec3(1.,.93,.76)*gleam;
      float alpha=(.81+.1*fresnel)*smoothstep(.0,.031,wash);
      gl_FragColor=vec4(col,alpha*(1.-smoothstep(72.,105.,length(eye))));
      #include <colorspace_fragment>
    }`)
  water.name='Biosphere · meltwater'
  water.renderOrder=-1
  const {mesh:rushes,ends}=shore(ground,level)
  const group=new T.Group()
  group.add(water,rushes)
  function update(t,day,low){
    const fill=smooth(t.impact,.05,1)
    const drop=.31*fill+.095*(1-fill)*(1-smooth(t.water,.65,1))
    water.position.y=level-drop
    u.drop.value=drop
    u.day.value=day
    u.impact.value=t.impact
    u.rain.value=t.rain
    const growth=smooth(t.life,.08,.83)*(1-smooth(t.impact,0,.3))
    const leaves=ends[Math.floor((ends.length-1)*growth*(low?.46:1))]
    rushes.visible=leaves>0
    rushes.geometry.setDrawRange(0,leaves)
  }
  return {group,update}
}

// Follow a curved approach from the northern sky. The ion tail samples the
// same trajectory as the nucleus, so reloading mid-flight needs no history.
function comet(ground,clock){
  const group=new T.Group(),q={value:0},impact={value:0}
  group.position.y=ground.height(basin.x,basin.z)
  const path=`uniform float q;
    vec3 pointAt(float s){return vec3(42.*s,20.*s+9.*s*(1.-s),-83.*s);}`
  const tail=veil(new T.PlaneGeometry(2,2,48,1),{q,clock,impact},path+`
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
    uniform float clock,impact;
    void main(){
      float x=trail.x,y=trail.y;
      float flow=14.*x-3.*clock;
      float spine=y+.088*sin(flow)*x;
      float gas=exp(-4.8*spine*spine);
      float core=exp(-69.*spine*spine);
      float thread=exp(-200.*pow(abs(y-.32*x+.074*sin(flow*.7)),2.));
      vec3 color=mix(vec3(.026,.31,1.),vec3(.65,1.,1.),core);
      float alpha=(.68*gas+.53*core+.25*thread)*pow(1.-x,1.36);
      gl_FragColor=vec4(color,alpha*(impact>0.?smoothstep(.6,1.,impact):1.));
      #include <colorspace_fragment>
    }`)
  tail.name='Biosphere · ion tail'
  const nucleus=veil(new T.PlaneGeometry(2,2),{q,impact},path+`
    uniform float impact;
    varying vec2 disc;
    void main(){
      vec4 p=modelViewMatrix*vec4(pointAt(q),1.);
      disc=position.xy;
      float radius=impact>0.?1.6+18.*(1.-impact):1.65+1.47*q;
      p.xy+=disc*radius;
      gl_Position=projectionMatrix*p;
    }`,`
    varying vec2 disc;
    uniform float impact;
    void main(){
      float d=length(disc);
      float flare=exp(-abs(disc.y)*70.-abs(disc.x)*3.);
      float a=exp(-d*d*9.)*.54+exp(-d*d*65.)+flare;
      vec3 c=mix(vec3(.07,.63,1.),vec3(1.),1.-smoothstep(.035,.24,d));
      gl_FragColor=vec4(c,a*(impact>0.?smoothstep(.48,.98,impact):1.));
      #include <colorspace_fragment>
    }`)
  nucleus.name='Biosphere · ice'
  nucleus.material.blending=T.AdditiveBlending
  nucleus.renderOrder=1
  const shards=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.ShaderMaterial({
    uniforms:{impact},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float impact;
      varying float shade;
      varying float alpha;
      void main(){
        float id=float(gl_InstanceID);
        float a=id*2.4;
        float fraction=(1.-impact)*4./(1.43+2.*fract(id*.297));
        float t=min(1.,fraction);
        float arc=4.*t*(1.-t);
        vec3 p=vec3(cos(a),0.,sin(a))*t*(1.+6.5*fract(id*.719));
        p.y=arc*(1.7+4.5*fract(id*.423));
        float spin=id+t*7.;
        vec3 v=position*vec3(.09,.26,.085)*(.62+.58*fract(id*.16));
        v.xy=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*v.xy;
        p+=v;
        shade=.54+.42*sin(id+normal.x+spin);
        alpha=1.-smoothstep(.66,1.,t);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float shade;
      varying float alpha;
      void main(){
        gl_FragColor=vec4(mix(vec3(.08,.45,.95),vec3(.94,1.,1.),shade),alpha);
        #include <colorspace_fragment>
      }`
  }),72)
  shards.name='Biosphere · ice spray'
  group.add(nucleus,tail,shards)
  for(const mesh of group.children)mesh.frustumCulled=false
  function update(t,low){
    q.value=1-t.comet*(.69+.31*t.comet)
    impact.value=t.impact
    tail.visible=t.comet<1||t.impact>.6
    nucleus.visible=t.comet<1||t.impact>.48
    shards.visible=t.impact>.14
    shards.count=low?30:72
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
      flight.update(t,low)
    }
    if(flight)flight.group.visible=flying
    if(t.comet===1){
      if(!water){
        water=meltwater(ground,clock,sky.sun)
        landing.add(water.group)
      }
      water.update(t,day,low)
    }
    if(water)water.group.visible=t.comet===1
  }
  return {reset,render}
}
