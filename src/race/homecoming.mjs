import * as T from 'three'

// One waterline for the last descent frames and the result screen. Keep the
// view out of the race state so neither recordings nor receipts retain it.
const approaches=new WeakMap()
export function approachWater(race,age,craft,camera) {
  const approach=approaches.get(race)
  if(!approach)return false
  approach(age,craft,camera)
  return true
}

// The near water and the distant horizon use the same view ray. A small, opaque
// sky dome screens out the orbital backdrop without changing its lights or state.
const vertexShader = `
  varying vec3 ray;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.);
    ray = p.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`
const fragmentShader = `
  varying vec3 ray;
  uniform float age;
  uniform float heading;
  uniform vec3 origin;
  uniform vec2 cutter;
  uniform float beacon;
  uniform float approach;
  float hash(vec2 p) {
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float noise(vec2 p) {
    vec2 f=fract(p), i=floor(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
  }
  void main() {
    vec3 d=normalize(ray);
    vec3 sun=normalize(vec3(-.49,.093,-.87));
    float dist=length(d-sun);
    vec3 amber=vec3(1.,.51,.21);
    vec3 horizon=vec3(.97,.55,.31)+amber*.42*exp(-3.5*dist);
    vec3 col;
    if (d.y>=0.) {
      col=mix(horizon,vec3(.18,.46,.78),smoothstep(.008,.32,d.y));
      col=mix(col,vec3(.045,.18,.46),smoothstep(.27,.85,d.y));
      vec2 uv=vec2(d.x-d.z,d.y)*vec2(4.,29.)+vec2(age*.018,0.);
      float cloud=noise(uv)*.62+noise(uv*2.3)*.26+noise(uv*5.2)*.12;
      col=mix(col,vec3(1.,.81,.63),smoothstep(.51,.75,cloud)*.6*smoothstep(.018,.12,d.y));
      col+=amber*exp(-dist*15.)*1.4+vec3(2.,1.85,1.37)*(1.-smoothstep(.031,.034,dist));
    } else {
      vec2 p=(cameraPosition-origin).xz+d.xz*((cameraPosition.y-origin.y)/max(.001,-d.y));
      float r=length(p);
      vec2 u=vec2(dot(p,vec2(.75,-.66)),dot(p,vec2(.66,.75)));
      float wave=noise(u*vec2(.7,4.)+vec2(.13,-.82)*age);
      float chop=noise(u*vec2(1.9,13.)+wave+vec2(-.22,1.6)*age);
      float ripple=.6*wave+.4*chop;
      col=mix(vec3(.009,.075,.16),vec3(.054,.38,.46),ripple);
      col+=vec3(.09,.15,.19)*pow(1.+d.y,4.);
      float glare=length(normalize(d.xz)-normalize(sun.xz));
      col+=amber*exp(-glare*6.)*pow(1.+d.y,4.)*.55;
      col+=vec3(2.2,1.37,.61)*smoothstep(.31,.68,ripple-glare*1.65+d.y*.51);
      col=mix(horizon,col,smoothstep(0.,.057,-d.y));
      vec2 trail=p-cutter;
      float run=-dot(trail,vec2(.35,.937));
      float beam=dot(trail,vec2(.937,-.35));
      float wash=abs(abs(beam)-.71-max(0.,run)*.22+.36*(chop-.5));
      float wake=(1.-smoothstep(.05,.5,wash))*smoothstep(-2.,.8,run)*(1.-smoothstep(2.,9.,run));
      col=mix(col,vec3(.85,.96,1.),wake*chop);
      float reflection=abs(beam+.55*(chop-.5));
      col+=vec3(1.,.21,.035)*beacon*exp(-reflection*4.-abs(run)*.48)*ripple;
      if (r<13.) {
        float c=cos(heading), s=sin(heading);
        vec2 q=mat2(c,-s,s,c)*p;
        float hull=length(q/vec2(1.05,3.12));
        float wing=length(vec2(abs(q.x)-1.65,q.y-.48)/vec2(.66,1.62));
        float footprint=min(hull,wing);
        col*=1.-.71*(1.-smoothstep(.60,1.49,footprint))*exp(-approach*2.);
        float rim=abs(footprint-1.08+.28*(chop-.5));
        float foam=(1.-smoothstep(.02,.33,rim))*smoothstep(.17,.64,ripple);
        float ring=length(q*vec2(1.,.82))+wave*.48+chop*.18;
        float crest=abs(ring-3.34-.42*sin(age*1.9));
        foam+=.76*(1.-smoothstep(.02,.35,crest))*smoothstep(.24,.64,chop);
        foam+=(1.-smoothstep(.02,.52,abs(ring-2.2-age*4.8)))*exp(-age*.62);
        foam+=.65*(1.-smoothstep(.03,.35,abs(ring-1.6-age*3.6)))*exp(-age*.83);
        col=mix(col,vec3(.87,1.,1.),min(1.,foam)*smoothstep(-.06,.035,age));
      }
    }
    gl_FragColor=vec4(mix(col,vec3(.80,.91,1.),smoothstep(.44,1.,approach)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function recoveryCutter() {
  const vessel=new T.Group()
  vessel.name='recovery-cutter'
  // The flared bow and deckhouse share one batch, with a separate mast light.
  const parts=[],piece=new T.Object3D()
  function rail(x,y,z,w,h,l,colour,tilt=0) {
    piece.position.set(x,y,z)
    piece.scale.set(w,h,l)
    piece.rotation.set(0,0,tilt)
    piece.updateMatrix()
    parts.push([piece.matrix.clone(),new T.Color(colour)])
  }
  const white=0xe4edf0,steel=0x18293a,orange=0xf45d19
  rail(0,.09,-.32,1.58,.58,3.56,steel)
  rail(0,.37,-.32,1.64,.19,3.61,orange)
  for(let i=0;i<6;i++) {
    const width=1.6-.041*i*i
    rail(0,.09+i*.019,1.54+i*.145,width,.59,.16,steel)
    rail(0,.37+i*.019,1.54+i*.145,width+.04,.19,.16,orange)
  }
  rail(0,.65,.1,1.28,.44,1.95,white)
  rail(0,1.01,.35,1.15,.34,1.21,0x174158)
  rail(0,1.2,.35,1.34,.09,1.4,white)
  rail(0,1.63,.12,.068,.88,.068,steel)
  rail(0,1.8,.12,.88,.05,.06,steel)
  rail(0,1.46,.12,.44,.11,.16,white)
  for(const side of [-1,1]) {
    rail(side*.78,.55,-1.44,.13,.16,1.07,orange)
    rail(side*.58,1.02,.35,.045,.35,.057,white)
    rail(side*.58,1.02,.94,.045,.35,.057,white)
    rail(side*.58,1.29,.77,.14,.11,.11,side<0?0xff2d19:0x12f1a8)
    rail(side*.81,.29,.58,.09,.4,.43,white,side*.13)
  }
  const deck=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.64,fog:false}),parts.length)
  parts.forEach(([matrix,colour],i)=>{deck.setMatrixAt(i,matrix);deck.setColorAt(i,colour)})
  const lamp=new T.Mesh(new T.SphereGeometry(.095,8,6),new T.MeshBasicMaterial({color:0xff4214,fog:false}))
  lamp.position.set(0,2.13,.12)
  vessel.add(deck,lamp)
  return {vessel,lamp,deck}
}

export function createHomecoming(scene,race) {
  const group=new T.Group()
  group.name='homecoming'
  const uniforms={origin:{value:group.position},age:{value:0},heading:{value:0},
    cutter:{value:new T.Vector2()},beacon:{value:0},approach:{value:0}}
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide})
  const dome=new T.Mesh(new T.SphereGeometry(28,36,20),material)
  const surface=new T.Mesh(new T.PlaneGeometry(64,64),material)
  surface.rotation.x=-Math.PI/2
  const mist=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xe6ffff,transparent:true,opacity:.8,depthWrite:false}),56)
  mist.name='contact-spray'
  mist.frustumCulled=false
  const {vessel,lamp,deck}=recoveryCutter()
  group.add(dome,surface,mist,vessel)
  scene.add(group)
  const drop=new T.Object3D()
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let disposed=false,elapsed=0
  function update(r,dt=0,craft,camera) {
    if(disposed)return
    group.visible=r.result?.outcome==='success'
    if(!group.visible) {
      elapsed=uniforms.age.value=0
      return
    }
    const ship=r.ship
    group.position.set(ship.x,ship.y-1.035,ship.z)
    uniforms.heading.value=ship.bearing || 0
    elapsed+=Math.max(0,dt)
    const age=uniforms.age.value=still?6:elapsed
    const approach=uniforms.approach.value=Math.min(1,Math.max(0,-age/.98))
    dome.scale.setScalar(1+approach)
    const t=Math.max(0,age),surge=Math.exp(-t*1.61)
    const travel=Math.exp(-.14*t)
    const flash=Math.pow(Math.max(0,Math.cos(6.4*t)),12)
    vessel.position.set(-1.8-3.35*travel,.065*Math.sin(t*2.2),-8.4-8.98*travel)
    vessel.rotation.set(.028*Math.sin(t*1.4),.358,.044*Math.sin(t*1.92))
    lamp.material.color.setRGB(1+6*flash,.09+1.8*flash,.015+.1*flash)
    lamp.scale.setScalar(1+flash*.52)
    uniforms.cutter.value.set(vessel.position.x,vessel.position.z)
    uniforms.beacon.value=flash
    if(craft && camera) {
      const portrait=camera.aspect<.82
      const splash=Math.sin(6.4*t)*surge
      const height=.34+4.8*approach+2.2*approach**2-.82*splash+.065*Math.sin(t*2.4)
      const drift=approach*8.6+1.42*surge
      const bearing=uniforms.heading.value
      const root=craft.root
      root.position.set(ship.x-Math.sin(bearing)*drift,group.position.y+height,ship.z+Math.cos(bearing)*drift)
      root.rotation.set(-.16*approach-.13*splash+.018*Math.sin(t*2.2),-bearing,
        .072*surge*Math.sin(7.3*t)+.04*Math.sin(t*1.73),'YXZ')
      craft.update({speed:approach*103})
      const settle=T.MathUtils.smoothstep(t,.17,2.42)
      const lift=portrait?17:9
      camera.position.set(ship.x+8-4.2*approach+1.1*(1-settle),
        ship.y+3.5+5.9*approach-1.5*(1-settle)-.23*splash,
        ship.z+lift+9*approach+1.7*(1-settle))
      camera.lookAt(root.position.x-(portrait?0:3.4*settle),
        root.position.y+.55-(portrait?4.8*settle:0),root.position.z+settle)
    }
    mist.visible=age>=0
    for(let i=0;i<56;i++) {
      const phase=(t*(1.24+(i%5)*.15)+i*.618034)%1
      const a=i*2.39996
      const arc=Math.min(1,t/(.62+.065*(i%7)))
      const reach=1.5+phase*.7+arc*(2.3+i%5*.32)*(1-T.MathUtils.smoothstep(t,1.05,1.86))
      const h=4*phase*(1-phase)*(.12+(i%7)*.036)+4*arc*(1-arc)*(1.25+i%6*.32)
      drop.position.set(Math.cos(a)*reach,h,Math.sin(a)*reach*1.06+1.42*surge)
      drop.rotation.set(0,-a,Math.atan2(1-2*(arc<1?arc:phase),.64))
      const size=.024+.041*surge
      drop.scale.set(size*2.2,size,size)
      drop.updateMatrix()
      mist.setMatrixAt(i,drop.matrix)
    }
    mist.rotation.y=-uniforms.heading.value
    mist.instanceMatrix.needsUpdate=true
  }
  approaches.set(race,(age,craft,camera)=>{
    elapsed=age
    update(race,0,craft,camera)
  })
  function dispose() {
    if(disposed)return
    disposed=true
    approaches.delete(race)
    group.removeFromParent()
    for(const child of [dome,surface,mist,deck,lamp])child.geometry.dispose()
    deck.dispose()
    deck.material.dispose()
    lamp.material.dispose()
    mist.dispose()
    mist.material.dispose()
    material.dispose()
  }
  update(race)
  return {update,dispose}
}
