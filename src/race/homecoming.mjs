import * as T from 'three'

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
      if (r<13.) {
        float c=cos(heading), s=sin(heading);
        vec2 q=mat2(c,-s,s,c)*p;
        float hull=length(q/vec2(1.05,3.12));
        float wing=length(vec2(abs(q.x)-1.65,q.y-.48)/vec2(.66,1.62));
        float footprint=min(hull,wing);
        col*=.29+.71*smoothstep(.60,1.49,footprint);
        float rim=abs(footprint-1.08+.28*(chop-.5));
        float foam=(1.-smoothstep(.02,.33,rim))*smoothstep(.17,.64,ripple);
        float ring=length(q*vec2(1.,.82))+wave*.48+chop*.18;
        float crest=abs(ring-3.34-.42*sin(age*1.9));
        foam+=.76*(1.-smoothstep(.02,.35,crest))*smoothstep(.24,.64,chop);
        foam+=(1.-smoothstep(.02,.39,abs(ring-2.2-age*3.1)))*exp(-age*.62);
        col=mix(col,vec3(.87,1.,1.),min(1.,foam));
      }
    }
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createHomecoming(scene,race) {
  const group=new T.Group()
  group.name='homecoming'
  const uniforms={origin:{value:group.position},age:{value:0},heading:{value:0}}
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide})
  const dome=new T.Mesh(new T.SphereGeometry(28,36,20),material)
  const surface=new T.Mesh(new T.PlaneGeometry(64,64),material)
  surface.rotation.x=-Math.PI/2
  const mist=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xe6ffff,transparent:true,opacity:.8,depthWrite:false}),56)
  mist.name='contact-spray'
  mist.frustumCulled=false
  group.add(dome,surface,mist)
  scene.add(group)
  const drop=new T.Object3D()
  let disposed=false
  function update(r,dt=0) {
    if(disposed)return
    group.visible=r.result?.outcome==='success'
    if(!group.visible) {
      uniforms.age.value=0
      return
    }
    const ship=r.ship
    group.position.set(ship.x,ship.y-1.035,ship.z)
    uniforms.heading.value=ship.bearing || 0
    const age=uniforms.age.value+=Math.max(0,dt)
    const surge=Math.exp(-age*.95)
    for(let i=0;i<56;i++) {
      const t=(age*(1.24+(i%5)*.15)+i*.618034)%1
      const a=i*2.39996
      const reach=1.5+t*(.7+1.8*surge)
      const h=4*t*(1-t)*(.12+(i%7)*.036+.8*surge)
      drop.position.set(Math.cos(a)*reach,h,Math.sin(a)*reach*1.36)
      drop.rotation.set(0,-a,Math.atan2(1-2*t,.64))
      const size=.024+.041*surge
      drop.scale.set(size*2.2,size,size)
      drop.updateMatrix()
      mist.setMatrixAt(i,drop.matrix)
    }
    mist.rotation.y=-uniforms.heading.value
    mist.instanceMatrix.needsUpdate=true
  }
  function dispose() {
    if(disposed)return
    disposed=true
    group.removeFromParent()
    for(const child of group.children)child.geometry.dispose()
    mist.dispose()
    mist.material.dispose()
    material.dispose()
  }
  update(race)
  return {update,dispose}
}
