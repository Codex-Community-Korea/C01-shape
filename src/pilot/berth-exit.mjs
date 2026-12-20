import * as T from 'three'

// The bay faces +Z. The exterior follows the eye, not the aircraft, so the
// sun and the limb of Mars stay fixed while the threshold races past.
function exterior() {
  let state=7351
  const grain=new Uint8Array(128*128)
  for(let i=0;i<grain.length;i++) {
    state=(Math.imul(1664525,state)+1013904223)>>>0
    grain[i]=state>>>24
  }
  const map=new T.DataTexture(grain,128,128,T.RedFormat)
  map.magFilter=map.minFilter=T.LinearFilter
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.needsUpdate=true
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,toneMapped:false,
    uniforms:{grain:{value:map},exposure:{value:1}},
    vertexShader:`
      varying vec3 direction;
      void main() {
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float exposure;
      varying vec3 direction;
      float n(vec2 q){return texture2D(grain,q/128.).r;}
      float cloud(vec2 q){
        mat2 rot=mat2(1.6,1.24,-1.24,1.6);
        float f=0.;
        float weight=.54;
        for(int i=0;i<4;i++){f+=weight*n(q);q=rot*q;weight*=.5;}
        return f;
      }
      float stars(vec2 grid){
        vec2 id=floor(grid)+.5;
        float value=n(id);
        vec2 center=.18+.64*vec2(n(id+9.),n(id-17.));
        float dist=length(fract(grid)-center);
        float width=max(.06,fwidth(grid.x)*.6);
        return smoothstep(.974,1.,value)*(1.-smoothstep(.0,width,dist));
      }
      void main(){
        vec3 ray=normalize(direction);
        vec2 p=ray.xy/max(.24,ray.z);
        vec3 sun=normalize(vec3(-.158,.065,1.));
        float d=length(ray-sun);
        vec3 red=vec3(1.,.55,.25);
        float lane=exp(-11.*abs(p.y-.43*p.x+.10));
        vec3 col=vec3(.0016,.004,.015)+lane*cloud(p*11.)*vec3(.032,.05,.114);
        col+=stars(p*152.)*vec3(1.4,1.72,2.25)+stars(p*80.+23.)*vec3(1.35,1.1,.94);
        col+=red*(.17*exp(-d*7.)+1.7*exp(-d*42.)+6.*(1.-smoothstep(.018,.019,d)));
        col+=vec3(.95,.82,.59)*.29*exp(-abs(ray.y-sun.y)*480.-18.*d);
        vec3 centre=vec3(-.21,-1.,.51);
        float h=dot(centre,ray);
        const float radius=.955;
        float tangent2=dot(centre,centre)-radius*radius;
        float edge=h-sqrt(tangent2);
        if(edge>0.){
          float t=h-sqrt(max(0.,h*h-tangent2));
          vec3 normal=normalize(t*ray-centre);
          vec2 soil=normal.xz*34.;
          float strata=cloud(soil);
          float ripples=cloud((soil+vec2(1.,-1.)*strata)*vec2(2.6,7.2));
          float fault=abs(strata+.1*ripples-.52);
          vec3 rock=mix(vec3(.128,.025,.019),vec3(.79,.23,.078),smoothstep(.22,.67,strata));
          rock*=.58+.5*ripples+.36*smoothstep(.01,.045,fault);
          float haze=exp(-4.5*abs(dot(normal,ray)));
          col=mix(rock,vec3(1.,.48,.187),haze)*(.65+.48*exp(-d*3.1));
        }
        col+=mix(vec3(.21,.45,.93),red*1.9,exp(-d*3.))*
          (exp(-abs(edge)*62.)+.74*exp(-abs(edge)*290.));
        gl_FragColor=vec4(col*exposure,1.);
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(39,36,22),material)
  sky.name='berth-orbit'
  sky.renderOrder=-1000
  sky.frustumCulled=false
  return sky
}

// A second row near the tips sweeps in the direction of travel. The lights
// sit above the maintenance railing so they remain legible from the low chase
// camera. Their ends pass the eye just before the craft enters free flight.
function approachLights() {
  const rows=14
  const mesh=new T.InstancedMesh(new T.BoxGeometry(.045,.082,.34),
    new T.MeshBasicMaterial({toneMapped:false,fog:false}),rows*2)
  mesh.name='berth-clearance'
  const transform=new T.Matrix4()
  for(let i=0;i<rows;i++){
    const z=4.05+i*.63
    for(let s=0;s<2;s++){
      transform.makeTranslation((s?1:-1)*(i<8?3.72:3.98),1.43,z)
      mesh.setMatrixAt(i*2+s,transform)
    }
  }
  return mesh
}

function streamers() {
  const offsets=[]
  for(let i=0;i<86;i++){
    const a=i*2.399963
    const r=4.5+3.4*Math.sin(7.31*i)**2
    const x=Math.cos(a)*r, y=3.6+Math.sin(a)*r
    const z=12+(13.21*i)%19
    offsets.push(x,y,z,x,y,z+.12+.46*((i*1.38)%1))
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(offsets,3))
  const trails=new T.LineSegments(geometry,new T.LineBasicMaterial({
    color:0xd9f8ff,transparent:true,depthWrite:false,opacity:0,
    blending:T.AdditiveBlending,toneMapped:false,fog:false
  }))
  trails.name='berth-slipstream'
  return trails
}

export function createBerthExit(scene) {
  const sky=exterior(), lights=approachLights(), trails=streamers()
  const root=new T.Group()
  root.name='berth-exit'
  root.add(sky,lights,trails)
  scene.add(root)
  const closed=new T.Color(0xff751d), clear=new T.Color(0x77edff)
  const tint=new T.Color(), skyTint=new T.Color(0x0e243d)
  const indoor=new T.Color(0x0b2230), dust=new T.Color(0xe99963)
  const initialFog=scene.fog?.clone()
  let disposed=false, backdrop, priorVisible
  function update(time,craft,camera){
    if(disposed || !camera) return
    const t=T.MathUtils.clamp(time,0,2.35)
    if(!backdrop) {
      backdrop=scene.getObjectByName('departure-horizon')
      if(backdrop) {
        priorVisible=backdrop.visible
        backdrop.visible=false
      }
    }
    const free=T.MathUtils.smoothstep(t,1.86,2.35)
    const ready=T.MathUtils.smoothstep(t,.37,.89)
    const acceleration=T.MathUtils.smoothstep(t,1.06,2.1)
    sky.position.copy(camera.position)
    // The eye briefly overexposes at the opening, then resolves stars and
    // terrain. Keep the airframe and its fitted equipment fully opaque.
    sky.material.uniforms.exposure.value=1.04+.97*ready-.89*free+
      .73*Math.exp(-(((t-2.12)/.091)**2))
    if(scene.fog?.isFog) {
      const hatch=T.MathUtils.smoothstep(t,.25,1.05)
      scene.fog.near=13+2*hatch+free*17
      scene.fog.far=25+10*hatch+free*14
      scene.fog.color.lerpColors(indoor,dust,hatch).lerp(skyTint,free)
    }
    for(let i=0;i<lights.count/2;i++){
      const beat=(.5+.5*Math.cos(12.3*t+acceleration*7-i*1.1))**5
      tint.lerpColors(closed,clear,ready).multiplyScalar(.13+1.64*beat)
      lights.setColorAt(2*i,tint)
      lights.setColorAt(2*i+1,tint)
    }
    lights.instanceColor.needsUpdate=true
    trails.position.z=-free*6
    trails.material.opacity=.42*acceleration*(1-.72*free)
    trails.visible=trails.material.opacity>.001
  }
  function dispose(){
    if(disposed)return
    disposed=true
    if(backdrop)backdrop.visible=priorVisible
    if(initialFog && scene.fog?.isFog){
      scene.fog.near=initialFog.near
      scene.fog.far=initialFog.far
      scene.fog.color.copy(initialFog.color)
    }
    root.removeFromParent()
    lights.dispose()
    sky.material.uniforms.grain.value.dispose()
    for(const mesh of root.children){
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
  return {update,dispose}
}
