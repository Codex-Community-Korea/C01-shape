import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const tau=Math.PI*2
const sun=new T.Vector3(-.52,.23,-1).normalize()
const planet=new T.Vector3(.19,-1,-.48)
const radius=.94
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
      horizon:{value:tangent},drift:{value:new T.Vector2()}},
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
      uniform float horizon;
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
        float light=1./(1.+separation*separation*16.);
        vec2 nebula=vec2(ray.x-.6*ray.z,ray.y+.31*ray.x)*3.5;
        float band=exp(-7.*abs(ray.y+.29*ray.x-.21*ray.z-.39));
        float starDust=grain(nebula)*.68+.32*grain(nebula*4.);
        vec3 colour=vec3(.002,.004,.013)+vec3(.013,.025,.053)*starDust;
        colour+=band*starDust*starDust*vec3(.12,.15,.27);
        vec3 sunlight=vec3(1.,.66,.33);
        colour+=sunlight*(.19*light+.35*exp(-separation*7.)+
          2.8*exp(-separation*32.)+8.*(1.-smoothstep(.035,.037,separation)));
        colour+=vec3(.47,.69,1.)*.11*exp(-abs(ray.y-sunDir.y)*350.-separation*8.);
        if(edge>0.){
          float d=h-sqrt(max(0.,h*h-horizon*horizon));
          vec3 normal=normalize(d*ray-centre);
          vec2 pos=vec2(normal.x,normal.z+.2*normal.y)*18.+drift;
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
          vec2 valley=fract(cell)-.5;
          float crater=length(valley)-(.03+.20*seed);
          float wall=(1.-smoothstep(.0,.04,abs(crater)))*smoothstep(.58,.81,seed);
          ground*=1.-wall*(valley.x*1.6+valley.y);
          ground*=.83+.34*grain(pos*65.);
          float day=smoothstep(-.17,.65,dot(normal,sunDir));
          float haze=exp(-3.8*abs(dot(normal,ray)));
          colour=mix(ground*(.041+day*1.25)+vec3(.006,.005,.012),
                     vec3(1.,.43,.16)*(.17+.83*day),haze);
        }
        float rim=exp(-abs(edge)*47.)+.42*exp(-abs(edge)*170.);
        colour+=mix(vec3(.16,.33,.61),vec3(1.7,.95,.48),light)*rim;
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
  const total=stars?8500:630
  for(let i=0;i<total;i++){
    if(stars){
      const y=random()*2-1, az=random()*tau, r=Math.sqrt(1-y*y)
      point.set(Math.cos(az)*r,y,Math.sin(az)*r)
      if(point.dot(planet)>tangent-.036 || point.distanceTo(sun)<.055)continue
      point.multiplyScalar(4210+random()*240)
    }else point.set(random()*380,random()*380,random()*380)
    point.toArray(coords,coords.length)
    colour.setHex(i%5===0?0xffc29a:i%3===0?0x89afff:0xe4f4ff)
    colour.multiplyScalar(stars ? .18+random()**5*2.9 : .15+random()*.65)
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

// Merge the hinges, cells, foil bands and dish. All three probes share the
// resulting buffers. The long solar wings lie tangent to the collection area.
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
  const size=broken?1:3.7
  box(rail,5,2*size,4,0,0,0)
  for(const sign of [-1,1]){
    const n=broken?(sign<0?1:3):7
    const y=sign*(size+1+n*1.03)
    box(casing,.7,3,.7,0,sign*size,0)
    box(rail,6.45,n*2.06+.28,.35,0,y,0)
    for(let i=0;i<n;i++)for(let j=-1;j<2;j++){
      if(broken && i===n-1 && j===1)continue
      const row=sign*(size+2+i*2.06)
      box((i+j)%2?0x235688:0x294071,1.94,1.91,.52,j*2.09,row,0)
      box(0x8ab1c9,1.94,.035,.54,j*2.09,row,0)
    }
    for(const side of [-1,1])box(casing,.18,n*2.06+.35,.41,3.22*side,y,0)
    box(foil,5.35,.43,4.38,0,sign*(size-.15),0)
    box(foil,.6,2*size-.9,4.05,sign*2.25,0,0)
  }
  if(!broken){
    const dish=new T.LatheGeometry([new T.Vector2(.1,0),new T.Vector2(1.42,.23),
      new T.Vector2(2.9,1.1),new T.Vector2(2.94,1.22),new T.Vector2(1.34,.32),new T.Vector2(.1,.1)],20)
    add(dish,casing,0,0,2,Math.PI/2)
    add(new T.CylinderGeometry(.12,.2,2.3,8),rail,0,0,3.2,Math.PI/2)
    box(foil,.67,.67,.7,0,0,4.4)
  }else{
    box(foil,7.9,.23,.6,1.2,-.12,2.3,.17,.28,.41)
    box(casing,3.3,1,.15,-1.3,.55,2.2,.19,.31,-.51)
  }
  const result=mergeGeometries(pieces)
  for(const part of pieces)part.dispose()
  return result
}

function beaconMaterial(){
  return new T.ShaderMaterial({
    uniforms:{time:{value:0},strength:{value:1},pickup:{value:0}},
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
      void main(){
        float r=length(plane);
        float angle=atan(plane.y,plane.x);
        float ticks=step(.92,fract(angle*7.6394));
        float arc=step(.13,fract(angle*1.90986-time*.075));
        float hot=exp(-abs(r-66.)*.77);
        float guide=exp(-abs(r-66.)*.16);
        float pulse=exp(-abs(r-51.-mod(time*13.,15.))*.9);
        float ink=.08*guide+arc*(hot*.92+.19*guide)+ticks*step(abs(r-72.),3.)*.8+.34*pulse;
        vec3 lamp=mix(vec3(.03,1.9,2.5),vec3(.46,3.4,1.35),step(.001,pickup));
        gl_FragColor=vec4(lamp,clamp(ink*strength*(1.-pickup),0.,1.));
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
  const key=new T.DirectionalLight(0xffdebb,2.8)
  key.position.copy(sun)
  skybox.add(key,key.target)
  const probeGeometry=hardware(false)
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.54,side:T.DoubleSide})
  const halo=new T.RingGeometry(48,80,112)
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
    if(!root.visible)return
    const {ship,signals,elapsed}=state
    const time=Number.isFinite(clock)?clock:elapsed
    skybox.position.copy(ship)
    dust.material.uniforms.origin.value.copy(ship)
    sky.material.uniforms.drift.value.set(ship.x*.000067,-ship.z*.000067)
    for(const [i,{probe,ring}] of probes.entries()){
      const signal=signals[i]
      probe.visible=!!signal
      if(!signal){ring.visible=false;continue}
      const side=i===1?-1:1
      probe.position.set(signal.x+side*64,signal.y-14,signal.z)
      probe.rotation.set(.13*Math.sin(.19*time+i),.32*side+.15*Math.cos(.17*time+i),-.2*side)
      const age=signal.taken && state.lastSignalIndex===i ? elapsed-state.lastSignalTime : Infinity
      ring.visible=!signal.taken || (age>=0 && age<.65)
      const pickup=signal.taken && ring.visible?age/.65:0
      ring.position.copy(signal)
      ring.scale.setScalar(1+pickup*.68)
      const uniforms=ring.material.uniforms
      uniforms.strength.value=state.signalIndex===i || signal.taken?1:.54
      uniforms.time.value=time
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
