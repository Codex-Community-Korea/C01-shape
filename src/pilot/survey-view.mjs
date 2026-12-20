import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const tau=Math.PI*2
const sun=new T.Vector3(.77,.51,-.72).normalize()
const planet=new T.Vector3(.23,0,-1)
const radius=15300/24600
const tangent=Math.sqrt(planet.lengthSq()-radius*radius)

function randomStream(){
  let n=1220
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
}

// The visible edge is a ray/sphere intersection. The inner glow follows the
// planet even when the pilot rolls upside down or flies back to a missed probe.
function orbitalSky(random){
  const data=new Uint8Array(128*128)
  for(let i=0;i<data.length;i++)data[i]=random()*256
  const grains=new T.DataTexture(data,128,128,T.RedFormat)
  grains.wrapS=grains.wrapT=T.RepeatWrapping
  grains.minFilter=grains.magFilter=T.LinearFilter
  grains.needsUpdate=true
  const material=new T.ShaderMaterial({
    uniforms:{grains:{value:grains},sunDir:{value:sun},centre:{value:planet},
      horizon:{value:tangent},drift:{value:new T.Vector2()},frost:{value:0}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vRay=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 vRay;
      uniform sampler2D grains;
      uniform vec3 sunDir,centre;
      uniform vec2 drift;
      uniform float horizon,frost;
      float grain(vec2 p){return texture2D(grains,p/128.).r;}
      float clouds(vec2 p){
        mat2 spin=mat2(1.74,1.12,-1.12,1.74);
        float v=0.;
        float w=.53;
        for(int i=0;i<5;i++){v+=w*grain(p);p=spin*p;w*=.49;}
        return v;
      }
      void main(){
        vec3 ray=normalize(vRay);
        float h=dot(ray,centre);
        float edge=h-horizon;
        float separation=length(ray-sunDir);
        vec3 daylight=normalize(vec3(.78,.4,.17));
        vec2 nebula=vec2(ray.x-.6*ray.z,ray.y+.31*ray.x)*3.5;
        float band=exp(-7.*abs(ray.y+.29*ray.x-.21*ray.z-.39));
        float starDust=grain(nebula)*.68+.32*grain(nebula*4.);
        vec3 colour=vec3(.002,.004,.013)+vec3(.013,.025,.053)*starDust;
        colour+=band*starDust*starDust*vec3(.12,.15,.27)*(.45+clouds(nebula*6.));
        vec3 sunlight=vec3(1.,.66,.33);
        float bloom=exp(-separation*separation*47.);
        colour+=sunlight*(.89*bloom+4.5*exp(-separation*separation*2110.));
        colour+=vec3(1.,.91,.81)*2.1*exp(-abs(ray.y-sunDir.y)*720.-separation*11.);
        if(edge>0.){
          float d=h-sqrt(max(0.,h*h-horizon*horizon));
          vec3 normal=normalize(d*ray-centre);
          vec2 pos=mat2(.825,-.565,.565,.825)*normal.xy*10.+drift;
          float ridge=clouds(pos);
          vec2 bend=vec2(ridge,grain(pos*.8))*1.7;
          float dunes=clouds((pos+bend)*vec2(2.8,6.1));
          float canyon=abs(ridge-.45+.03*(dunes-.5));
          float shadow=1.-smoothstep(.012,.042,canyon);
          vec3 ground=mix(vec3(.105,.022,.018),vec3(1.,.39,.16),smoothstep(.2,.78,ridge+.45*(dunes-.5)));
          ground*=1.-.28*shadow;
          ground+=vec3(.51,.31,.17)*smoothstep(.65,.81,dunes);
          vec2 cell=pos*1.7;
          vec2 index=floor(cell);
          float seed=grain(index+vec2(.5));
          vec2 valley=fract(cell)-.5+.4*(vec2(grain(index+12.),grain(index-19.))-.5);
          float crater=length(valley)-(.03+.18*seed);
          float wall=(1.-smoothstep(.0,.038,abs(crater)))*smoothstep(.64,.91,seed);
          ground*=1.-wall*(valley.x*1.6+valley.y);
          ground*=.83+.34*grain(pos*65.);
          float day=dot(normal,daylight);
          float haze=pow(1.-clamp(-dot(normal,ray),0.,1.),4.);
          colour=ground*(vec3(.035,.042,.06)+1.53*pow(max(day,0.),.74));
          colour+=mix(vec3(1.,.34,.11),vec3(.25,.52,1.),haze)*
            (.04+.62*haze)*smoothstep(-.32,.42,day);
        }
        float lit=smoothstep(-.3,.45,dot(normalize(h*ray-centre-.00001*ray),daylight));
        float rim=exp(-abs(edge)*240.)+.32*exp(-abs(edge)*80.);
        colour+=vec3(.21,.43,.86)*lit*rim;
        colour=mix(colour,vec3(.144,.251,.345),frost*.36);
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(4600,32,18),material)
  sky.renderOrder=-1000
  sky.name='mars-atmosphere'
  return sky
}

function motes(random,stars){
  const coords=[],rgb=[],point=new T.Vector3()
  const colour=new T.Color()
  const total=stars?9600:630
  for(let i=0;i<total;i++){
    if(stars){
      const y=random()*2-1, az=random()*tau, r=Math.sqrt(1-y*y)
      point.set(Math.cos(az)*r,y,Math.sin(az)*r)
      if(point.dot(planet)>tangent-.036 || point.distanceTo(sun)<.055){i--;continue}
      point.multiplyScalar(4210+random()*240)
    }else point.set(random()*380,random()*380,random()*380)
    point.toArray(coords,coords.length)
    colour.setHex(i%5===0?0xffc29a:i%3===0?0x89afff:0xe4f4ff)
    colour.multiplyScalar(stars ? .10+random()**12*1.93 : .15+random()*.65)
    colour.toArray(rgb,rgb.length)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const points=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{origin:{value:new T.Vector3()}},
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,vertexColors:true,
    vertexShader:`
      varying vec3 vTint;
      uniform vec3 origin;
      void main(){
        vec3 p=${stars?'position':'mod(position-origin,380.)-190.'};
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=${stars?'1.2+min(2.9,color.b*1.4)':'clamp(150./max(1.,-eye.z),1.,3.)'};
        vTint=color*${stars?'1.':'(1.-smoothstep(120.,187.,length(p)))*smoothstep(3.,18.,length(p))'};
      }`,
    fragmentShader:`
      varying vec3 vTint;
      void main(){
        float f=1.-smoothstep(.01,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vTint,f*f);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  points.name=stars?'deep-stars':'local-dust'
  points.frustumCulled=false
  return points
}

// The right panel pivots about its own hinge. Two displacement fields encode
// the sine and cosine of a rigid rotation without rebuilding any buffers.
function hinges(g){
  const {position,normal,color}=g.attributes
  const attributes=[position,normal,color]
  const [p,n,c]=attributes.map(a=>Array.from({length:3},
    ()=>new T.Float32BufferAttribute(new Float32Array(a.count*3),3)))
  for(let i=0;i<position.count;i++){
    const x=position.getX(i)
    if(x>=9){
      const dx=x-9,z=position.getZ(i),nx=normal.getX(i),nz=normal.getZ(i)
      p[0].setXYZ(i,dx,0,z)
      p[1].setXYZ(i,z,0,-dx)
      n[0].setXYZ(i,nx,0,nz)
      n[1].setXYZ(i,nz,0,-nx)
    }
    if(Math.abs(x)>47 && color.getR(i)>.98)c[2].setXYZ(i,8.6,2.4,.32)
  }
  g.morphTargetsRelative=true
  g.morphAttributes={position:p,normal:n,color:c}
}

function hardware(broken){
  const pieces=[],pose=new T.Object3D(),tint=new T.Color()
  function add(shape,colour,x,y,z,rx=0,ry=0,rz=0){
    pose.position.set(x,y,z)
    pose.rotation.set(rx,ry,rz)
    pose.updateMatrix()
    shape.applyMatrix4(pose.matrix)
    const colors=new Float32Array(shape.attributes.position.count*3)
    tint.setHex(colour)
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i)
    shape.setAttribute('color',new T.BufferAttribute(colors,3))
    pieces.push(shape)
  }
  const box=(c,w,h,d,...p)=>add(new T.BoxGeometry(w,h,d),c,...p)
  const foil=0xe4a04b, casing=0xe5e3d8,rail=0x293948
  if(!broken){
    box(rail,10.5,13,10.5,0,0,0)
    box(casing,17.9,1.65,1.65,0,0,0)
    box(casing,11,1.9,11,0,7.55,0)
    for(const sign of [-1,1]){
      box(foil,10.9,.7,10.9,0,sign*5.6,0)
      box(foil,1.1,10.6,10.65,sign*4.42,0,0)
      const centre=sign*28.5
      box(rail,39,12,.65,centre,0,0)
      for(const side of [-1,1])box(casing,39,.22,.99,centre,side*5.92,0)
      for(let k=0;k<10;k++){
        const x=sign*(11+k*3.88)
        for(const side of [-1,1]){
          box((k+side)%3?0x235688:0x294071,3.7,5.52,.78,x,side*2.93,0)
          box(0x7fa9c4,3.7,.055,.81,x,side*2.93,0)
        }
      }
      box(0xff7021,.98,1.3,1.38,47.76*sign,0,0)
    }
    const dish=new T.LatheGeometry([new T.Vector2(.1,0),new T.Vector2(1.42,.23),
      new T.Vector2(2.9,1.1),new T.Vector2(2.94,1.22),new T.Vector2(1.34,.32),new T.Vector2(.1,.1)],20)
    add(dish,casing,0,.75,5.25,Math.PI/2)
    add(new T.CylinderGeometry(.12,.2,2.3,8),rail,0,.75,6.45,Math.PI/2)
    box(foil,.67,.67,.7,0,.75,7.65)
  }else{
    box(rail,5,2,4,0,0,0)
    for(const sign of [-1,1]){
      const count=sign<0?1:3
      box(casing,.7,3,.7,0,sign,0)
      box(rail,6.45,count*2.06+.28,.35,0,sign*(2+count*1.03),0)
      for(let i=0;i<count;i++)for(let j=-1;j<2;j++){
        if(i===count-1 && j===1)continue
        box((i+j)%2?0x235688:0x294071,1.94,1.91,.52,j*2.09,sign*(3+i*2.06),0)
      }
      box(foil,5.35,.43,4.38,0,sign*.85,0)
    }
    box(foil,7.9,.23,.6,1.2,-.12,2.3,.17,.28,.41)
    box(casing,3.3,1,.15,-1.3,.55,2.2,.19,.31,-.51)
  }
  const result=mergeGeometries(pieces)
  for(const part of pieces)part.dispose()
  if(!broken)hinges(result)
  return result
}

function beaconMaterial(){
  return new T.ShaderMaterial({
    uniforms:{time:{value:0},strength:{value:1},pickup:{value:0},collect:{value:false}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 plane;
      void main(){
        plane=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 plane;
      uniform float time,strength,pickup;
      uniform bool collect;
      void main(){
        if(strength<.9)discard;
        float alpha=0.;
        vec3 tint=vec3(.46,1.32,1.26);
        if(collect){
          float d=2.+16.*pickup*(2.-pickup);
          float w=max(.075,fwidth(length(plane))*.75);
          for(int i=0;i<12;i++){
            float a=float(i)*2.4;
            float v=(float(i)-5.5)/6.;
            vec2 ray=vec2(cos(a)*sqrt(1.-v*v),v)*d;
            float along=clamp(dot(plane,ray)/dot(ray,ray),1.,1.75);
            float stroke=length(plane-ray*along);
            alpha=max(alpha,1.-smoothstep(w*.18,w,stroke));
          }
          alpha*=.95*(1.-pickup)*(1.-pickup);
        }else{
          float yaw=.7*time;
          vec2 q=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*plane;
          float edge=abs(q.x)/(.76+.24*abs(cos(time)))+abs(q.y);
          alpha=1.-smoothstep(1.55,1.6+fwidth(edge),edge);
          tint*=q.x<0. ? .7 : 1.6;
        }
        if(alpha<.002)discard;
        gl_FragColor=vec4(tint,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

export function createSurveyView(scene){
  const random=randomStream()
  const root=new T.Group(),skybox=new T.Group()
  root.name='orbital-survey'
  root.visible=false
  root.add(skybox)
  scene.add(root)
  const sky=orbitalSky(random),dust=motes(random,false)
  skybox.add(sky,dust,motes(random,true))
  const key=new T.DirectionalLight(0xffecd8,4.7)
  key.position.set(-7,5,-4)
  skybox.add(key,key.target)
  const originalFog=scene.fog
  const frost=new T.FogExp2(0x839eb0,0)
  const probeGeometry=hardware(false)
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.54,side:T.DoubleSide})
  const halo=new T.RingGeometry(.001,80,64)
  const probes=Array.from({length:3},(_,i)=>{
    const probe=new T.Mesh(probeGeometry,metal)
    const ring=new T.Mesh(halo,beaconMaterial())
    probe.name='survey-probe-'+i
    ring.name='survey-signal-'+i
    root.add(probe,ring)
    return {probe,ring}
  })
  const shard=new T.Mesh(hardware(true),metal)
  shard.name='starboard-debris'
  shard.scale.setScalar(.38)
  root.add(shard)
  let disposed=false
  function update(state,clock=state?.elapsed??0){
    if(disposed)return
    root.visible=!!state?.ship
    if(!root.visible){
      if(scene.fog===frost)scene.fog=originalFog
      return
    }
    const {ship,signals,elapsed}=state
    skybox.position.copy(ship)
    dust.material.uniforms.origin.value.copy(ship)
    sky.material.uniforms.drift.value.set(ship.x*.000067,-ship.z*.000067)
    const mist=T.MathUtils.smoothstep(-ship.z,1760,2140)*
      (1-T.MathUtils.smoothstep(-ship.z,2460,2880))
    sky.material.uniforms.frost.value=mist
    frost.density=.00168*mist
    if(scene.fog===originalFog && !originalFog)scene.fog=frost
    for(const [i,{probe,ring}] of probes.entries()){
      const signal=signals[i]
      probe.visible=!!signal
      if(!signal){ring.visible=false;continue}
      const side=i===1?-1:1
      const dz=ship.z-signal.z
      probe.visible=dz<1580 && dz>-440
      probe.position.set(signal.x+side*64,signal.y-14,signal.z)
      probe.rotation.set(.23*side,-.13,.12+i*.53+.35*Math.sin(elapsed*.49+i))
      const fold=i===0?1.52*(1-T.MathUtils.smoothstep(elapsed,1.8,4.5)):0
      const phase=(elapsed+i)%1.44
      const weights=probe.morphTargetInfluences
      weights[0]=Math.cos(fold)-1
      weights[1]=Math.sin(fold)
      weights[2]=phase<.15 || (phase>.27 && phase<.39) ? 1:0
      const age=signal.taken && state.lastSignalIndex===i ? elapsed-state.lastSignalTime : Infinity
      ring.visible=!signal.taken || (age>=0 && age<.62)
      const pickup=signal.taken && ring.visible?age/.62:0
      ring.position.copy(signal)
      ring.scale.setScalar(1+pickup*.68)
      const uniforms=ring.material.uniforms
      uniforms.strength.value=state.signalIndex===i || signal.taken?1:.54
      ring.layers.mask=probe.visible && uniforms.strength.value===1 ? 1 : 0
      uniforms.time.value=elapsed+i
      uniforms.collect.value=signal.taken
      uniforms.pickup.value=pickup
    }
    shard.visible=!!state.warning && !state.hit
    if(shard.visible){
      const remain=Math.max(0,30-elapsed)
      const distance=4.1+remain*124
      // The normal points from the incoming fragment into the hull. Use the
      // same vector as the impact simulation, including turns and inversions.
      const n=state.incoming?.normal
      if(n)shard.position.fromArray(n).multiplyScalar(-distance)
      else shard.position.set(.47,-.23,.85).setLength(distance)
        .applyAxisAngle(T.Object3D.DEFAULT_UP,-(ship.bearing||0))
      shard.position.add(ship)
      shard.rotation.set(remain*2.2,remain*3.11,.63+remain)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    if(scene.fog===frost)scene.fog=originalFog
    scene.remove(root)
    const resources=new Set()
    root.traverse(o=>{
      if(o.geometry)resources.add(o.geometry)
      if(o.material)resources.add(o.material)
    })
    for(const resource of resources)resource.dispose()
    sky.material.uniforms.grains.value.dispose()
    key.dispose()
  }
  return {update,dispose}
}
