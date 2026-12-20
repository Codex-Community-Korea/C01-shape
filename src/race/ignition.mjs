import * as T from 'three'

const smooth=T.MathUtils.smoothstep
const duration=4.25

// Keep the contact shadow on the actual triangles under the launch site. The
// valley remains owned by createAscent and is never moved or released here.
function contact(scene) {
  const valley=scene.getObjectByName('ascent-valley')
  const vertices=valley?.geometry?.attributes.position
  const patch=[]
  if(vertices && !valley.geometry.index) {
    for(let i=0;i<vertices.count;i+=3) {
      const x=vertices.getX(i), z=vertices.getZ(i)
      if(Math.abs(x)>15 || z < -18 || z>28) continue
      for(let j=i;j<i+3;j++) patch.push(vertices.getX(j),vertices.getY(j),vertices.getZ(j))
    }
  }
  const geo=patch.length ? new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(patch,3)) :
    new T.PlaneGeometry(18,24).rotateX(-Math.PI/2).translate(0,-2.6,5)
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{center:{value:0},lift:{value:0},power:{value:0},fade:{value:1}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec2 ground;
      void main(){
        ground=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float center,lift,power,fade;
      varying vec2 ground;
      void main(){
        vec2 q=ground-vec2(-.23*lift,center+.48*lift);
        float body=length(q/vec2(1.24,3.86));
        float wings=length((q-vec2(0.,.57))/vec2(3.18,1.46));
        float shade=(1.-smoothstep(.56,1.14+.64*lift,min(body,wings)))*(.82-.44*lift);
        float heat=power*exp(-.26*dot(q-vec2(0.,4.2),q-vec2(0.,4.2)))*.5;
        gl_FragColor=vec4(mix(vec3(.035,.009,.018),vec3(.17,.64,1.),heat*1.9),fade*max(shade,heat));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  mesh.name='launch-shadow'
  mesh.renderOrder=-6
  if(patch.length) mesh.position.copy(valley.position)
  mesh.updateMatrixWorld()
  const probe=new T.Raycaster(new T.Vector3(0,5,5),new T.Vector3(0,-1,0))
  return {mesh,floor:probe.intersectObject(mesh)[0]?.point.y ?? -2.6}
}

// Analytic particles, evaluated from shot time so pausing, seeking and skipping
// never require a warm-up pass. The wake rolls outwards and away from the tail.
function downwash() {
  const seeds=[]
  for(let i=0;i<208;i++) seeds.push(i*2.399963, (i*.75487766)%1, (i*.331133)%1)
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(seeds,3))
  const dust=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{time:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time;
      varying float opacity;
      void main(){
        float delay=.12+1.9*pow(position.y,1.45);
        float life=.74+.78*position.z;
        float age=clamp((time-delay)/life,0.,1.);
        float seconds=age*life;
        float reach=1.-exp(-1.7*seconds);
        float theta=position.x+.21*age;
        float speed=3.1+5.2*fract(position.z*13.5);
        float distanceOut=1.4+speed*reach;
        float height=seconds*(1.14+2.15*position.z-1.855*seconds);
        vec3 p=vec3(cos(theta)*distanceOut,.14+max(0.,height),
                    sin(theta)*distanceOut+2.38*(1.-smoothstep(.9,1.87,delay)));
        vec4 view=modelViewMatrix*vec4(p,1.);
        opacity=.36*smoothstep(.0,.13,age)*(1.-smoothstep(.27,1.,age));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((260.+1290.*reach)/max(1.,-view.z),1.,213.);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(.98,.38,.14,opacity*(1.-smoothstep(.02,1.,dot(q,q))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  dust.name='launch-dust'
  dust.frustumCulled=false
  return dust
}

function plumeLight() {
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3))
  const jets=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{power:{value:0}},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float power;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((365.+1010.*power)/max(1.,-eye.z),1.,208.);
      }`,
    fragmentShader:`
      uniform float power;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        float aura=exp(-5.8*r)+.85*exp(-34.*r);
        gl_FragColor=vec4(.45,.77,1.,power*aura*.64);
      }`
  }))
  jets.name='launch-pressure-glow'
  jets.frustumCulled=false
  return jets
}

export function createIgnition(scene,race) {
  if(race.distance!==5160 || race.startGate>0) return {update(){return true},dispose(){}}
  const root=new T.Group()
  root.name='ignition'
  const {mesh:shadow,floor}=contact(scene)
  const valley=scene.getObjectByName('ascent-valley')
  const dust=downwash(), jets=plumeLight()
  const light=new T.PointLight(0x45cfff,0,6)
  root.add(shadow,dust,jets,light)
  scene.add(root)
  let actor, lens
  function update(seconds,craft,camera) {
    const t=T.MathUtils.clamp(seconds,0,duration)
    if(actor!==craft) {
      const nozzles=craft.nozzles??craft.root.getObjectsByProperty('name','exhaust')
      const p=jets.geometry.attributes.position
      nozzles.slice(0,p.count).forEach(({position:v},i)=>p.setXYZ(i,v.x,v.y,v.z+.24))
      jets.geometry.setDrawRange(0,Math.min(p.count,nozzles.length))
      p.needsUpdate=true
    }
    actor=craft
    lens=camera
    const lift=smooth(t,.48,2.63)
    const rise=smooth(t,1.02,2.63)
    const level=smooth(t,2.63,3.85)
    const pitch=Math.PI*.5*rise*(1-level)
    const chase=smooth(t,1.8,3.85)
    const thrust=smooth(t,.1,.74)*(.32+.68*rise)*(1-smooth(t,3.44,4.21))
    const power=thrust*(.93+.05*Math.sin(34*t)+.02*Math.sin(63*t))
    // The horizon falls away in the camera frame as the nose rises vertically.
    // Match the course's -Z axis before handing back to the racing camera.
    const y=T.MathUtils.lerp(floor+.69,2.2,lift)*(1-level)
    const z=1.2*(1-smooth(t,.48,3.85))
    const airborne=Math.max(0,t-.48)
    const drop=31*(1-Math.exp(-.083*airborne**3))
    if(valley) valley.userData.launchDrop=drop
    shadow.position.y=-drop
    dust.position.set(0,floor-drop,1.2)
    craft.root.position.set(0,y,z)
    craft.root.rotation.set(pitch,0,0)
    craft.update({speed:power*320,bank:0,canopy:0,boosting:false})

    jets.position.copy(craft.root.position)
    jets.quaternion.copy(craft.root.quaternion)
    jets.material.uniforms.power.value=power

    // Keep the ignition point in frame until liftoff, then pass under the tail.
    const angle=(1.04-.15*smooth(t,0,1.8))*(1-chase)
    const radius=T.MathUtils.lerp(9.45*Math.max(1,.93/camera.aspect),12,chase)
    const height=T.MathUtils.lerp(1.42,4.1,chase)-5.5*rise*(1-level)+.021*power*Math.sin(t*47)
    camera.position.set(Math.sin(angle)*radius,y+height,z+Math.cos(angle)*radius)
    camera.lookAt(-.47*(1-chase),y+.16+.64*chase-.65*lift*(1-chase),z)
    camera.fov=48+14*rise-10*smooth(t,2.63,duration)
    camera.updateProjectionMatrix()

    const u=shadow.material.uniforms
    u.center.value=z
    u.lift.value=lift
    u.power.value=power
    u.fade.value=1-smooth(t,3.25,duration)
    light.position.set(0,y-3.8*Math.sin(pitch),z+3.8*Math.cos(pitch))
    light.intensity=power*31
    dust.visible=t>.12 && t<3.55
    dust.material.uniforms.time.value=t
    root.visible=t<duration
    return !root.visible
  }
  return {update,dispose(){
    if(!root.parent) return
    if(root.visible && actor) update(duration,actor,lens)
    root.removeFromParent()
    for(const mesh of [dust,shadow,jets]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    light.dispose()
    root.clear()
    actor=lens=null
  }}
}
