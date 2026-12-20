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
  for(let i=0;i<144;i++) seeds.push(i*2.399963, (i*.75487766)%1, (i*.331133)%1)
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(seeds,3))
  const dust=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{time:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time;
      varying float opacity;
      void main(){
        float age=clamp((time-.15-.86*position.y)/2.12,0.,1.);
        vec2 dir=vec2(cos(position.x),sin(position.x));
        float radius=(1.-pow(1.-age,3.))*(2.9+position.z*5.6);
        vec3 p=vec3(dir.x*(.72+radius),.08+(1.35+position.z)*age,
                    dir.y*radius*.68+age*3.2-position.y*2.);
        vec4 view=modelViewMatrix*vec4(p,1.);
        opacity=.21*smoothstep(0.,.16,age)*(1.-smoothstep(.24,1.,age));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((245.+725.*age)/max(1.,-view.z),1.,175.);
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

export function createIgnition(scene,race) {
  if(race.distance!==5160 || race.startGate>0) return {update(){return true},dispose(){}}
  const root=new T.Group()
  root.name='ignition'
  const {mesh:shadow,floor}=contact(scene)
  const dust=downwash()
  dust.position.set(0,floor,7.9)
  const light=new T.PointLight(0x45cfff,0,6)
  root.add(shadow,dust,light)
  scene.add(root)
  let actor, lens
  function update(seconds,craft,camera) {
    const t=T.MathUtils.clamp(seconds,0,duration)
    actor=craft
    lens=camera
    const lift=smooth(t,.48,2.76)
    const pitch=.32*smooth(t,1.02,2.63)*(1-smooth(t,2.63,3.85))
    const chase=smooth(t,1.8,3.85)
    const thrust=smooth(t,.08,.54)*(1-smooth(t,2.74,4.21))
    const power=thrust*(.93+.05*Math.sin(34*t)+.02*Math.sin(63*t))
    const y=(floor+.69)*(1-lift)+.26*lift*(1-chase)
    const z=5*(1-smooth(t,.54,3.85))
    craft.root.position.set(0,y,z)
    craft.root.rotation.set(pitch,0,0)
    craft.update({speed:power*320,bank:0,canopy:0,boosting:false})

    // Orbit at a nearly level angle first. Once the tail drops, swing behind
    // the craft on an arc, keeping its body at the look target throughout.
    const angle=(1.04-.15*smooth(t,0,1.8))*(1-chase)
    const radius=T.MathUtils.lerp(9.45*Math.max(1,.93/camera.aspect),12,chase)
    const height=T.MathUtils.lerp(.77-.82*lift,4.1,chase)
    camera.position.set(Math.sin(angle)*radius,y+height,z+Math.cos(angle)*radius)
    camera.lookAt(0,y+.16+.64*chase,z)
    camera.fov=48+14*smooth(t,.48,2.63)-10*smooth(t,2.63,duration)
    camera.updateProjectionMatrix()

    const u=shadow.material.uniforms
    u.center.value=z
    u.lift.value=lift
    u.power.value=power
    u.fade.value=1-smooth(t,3.25,duration)
    light.position.set(0,y-3.8*Math.sin(pitch),z+3.8*Math.cos(pitch))
    light.intensity=power*13
    dust.visible=t>.15 && t<3.14
    dust.material.uniforms.time.value=t
    root.visible=t<duration
    return !root.visible
  }
  return {update,dispose(){
    if(!root.parent) return
    if(root.visible && actor) update(duration,actor,lens)
    root.removeFromParent()
    for(const mesh of [dust,shadow]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    light.dispose()
    root.clear()
    actor=lens=null
  }}
}
