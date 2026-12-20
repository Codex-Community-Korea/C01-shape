import * as T from 'three'

const {sin,cos,exp,PI,max,min}=Math
const smooth=T.MathUtils.smoothstep
const contact=5.9, slide=1.5, stop=contact+slide, duration=8
const coast=44, runout=coast*slide/2
const depth=t=>t<contact?runout+(contact-t)*(coast+14*(contact-t)):
  runout*(1-min(1,(t-contact)/slide))**2
const fract=n=>n-Math.floor(n)
const random=i=>fract(sin(i*63.814+.423)*7435.53)

function place(parent,geometry,material,name) {
  const o=new T.Mesh(geometry,material)
  o.name=name
  parent.add(o)
  return o
}
const output=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
const noise=`
  float h(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    p3+=dot(p3,p3.yzx+19.19);
    return fract((p3.x+p3.y)*p3.z);
  }
  float entryNoise(vec2 p){
    vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
    return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);
  }
`

function dome(root,uniforms) {
  const dome=place(root,new T.SphereGeometry(1850,40,24),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 vRay;
      void main(){vRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec3 vRay;
      uniform float air,heat;
      ${noise}
      void main(){
        vec3 d=normalize(vRay);
        float sun=max(0.,dot(d,normalize(vec3(-.68,.19,-.74))));
        float sky=smoothstep(-.04,.52,d.y);
        vec3 high=mix(vec3(.004,.008,.024),vec3(.25,.108,.067),air);
        vec3 rim=mix(vec3(.89,.24,.08),vec3(1.2,.735,.4),air);
        vec3 color=mix(rim,high,sky);
        vec2 skyUV=d.xz/(.12+abs(d.y));
        float dust=entryNoise(skyUV*vec2(1.,5.))*.7+entryNoise(22.*skyUV)*.3;
        color+=vec3(.23,.15,.08)*smoothstep(.4,.86,dust)*air*sky;
        vec2 grid=d.xy/(1.03+abs(d.z))*210.;
        color+=step(.998,h(floor(grid)))*(1.-air)*sky;
        color+=vec3(1.,.66,.31)*(.66*pow(sun,10.)+1.3*pow(sun,110.)+5.*smoothstep(.998,.999,sun));
        color+=heat*vec3(.19,.03,.008);
        gl_FragColor=vec4(color,1.);
        ${output}
      }
    `
  }),'entry-sky')
  dome.renderOrder=-4
  return dome
}

// Keep the middle of the basin level along the entire skid. The belt around
// it rises in fractured shelves with a separate distant ridge.
function elevation(x,z){
  const r=Math.hypot(x,z*.85)
  const ridge=sin(.054*z+.031*x)+.45*cos(.128*x-.021*z)+.13*sin(.4*x+.27*z)
  const terrace=3.8*smooth(ridge,-.8,-.1)+7*smooth(ridge,.25,.8)
  const shoulder=x>0?24:9
  return smooth(Math.abs(x),shoulder,shoulder+21)*smooth(r,10,36)*(1.7+terrace+ridge)+
    smooth(r,70,220)*(22+14*ridge+15*sin(r*.013))+smooth(r,350,900)*57
}
function basin(root,uniforms) {
  const geo=new T.PlaneGeometry(2,2,138,126)
  const pos=geo.attributes.position
  const curve=v=>v*(93+1270*v**4)
  for(let i=0;i<pos.count;i++){
    const x=curve(pos.getX(i)),z=-curve(pos.getY(i))
    pos.setXYZ(i,x,elevation(x,z),z)
  }
  geo.computeVertexNormals()
  place(root,geo,new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec3 p,n;
      void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
    `,
    fragmentShader:`
      varying vec3 p,n;
      uniform float air,heat,trail;
      ${noise}
      void main(){
        float cameraDist=distance(p,cameraPosition);
        vec2 q=p.xz;
        float base=entryNoise(q*.044),grain=entryNoise(q*7.);
        float ripple=entryNoise(vec2(q.x+.4*q.y,q.y*2.)+base*11.);
        float bands=sin(p.y*1.9+base*3.+ripple*.6)*.5+.5;
        vec3 sand=mix(vec3(.34,.103,.045),vec3(.82,.318,.105),base*.65+ripple*.35);
        vec3 rock=mix(vec3(.24,.052,.022),vec3(.48,.15,.056),bands);
        float wall=1.-smoothstep(.52,.94,n.y);
        vec3 color=mix(sand,rock,wall);
        color*=.79+grain*.43;
        color*=.52+.55*max(0.,dot(normalize(n),normalize(vec3(-.78,.55,-.4))));
        float track=1.-smoothstep(.12,.42,abs(abs(q.x)-1.48)+.11*ripple);
        float trench=(.25*(1.-smoothstep(.7,2.,abs(q.x)))+.54*track)*smoothstep(trail,trail+2.,q.y)*(1.-smoothstep(31.,34.,q.y));
        color*=1.-trench;
        float fog=1.-exp(-cameraDist*mix(.0019,.008,air));
        color=mix(color,mix(vec3(.76,.19,.06),vec3(1.1,.58,.27),air),fog);
        color+=vec3(.2,.04,0.)*heat;
        gl_FragColor=vec4(color,1.);
        ${output}
      }
    `
  }),'entry-basin')
  const rock=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),
    new T.MeshStandardMaterial({flatShading:true,roughness:1}),360)
  const at=new T.Object3D(),tint=new T.Color()
  for(let i=0;i<rock.count;i++){
    const x=(i%2?-1:1)*(5.9+random(i)**2*66)
    const z=random(i+1401)*129-48
    const size=(.09+random(i+890)**3)*(.21+Math.abs(x)*.068)*(x>0&&x<28?.54:1)
    at.position.set(x,elevation(x,z),z)
    at.rotation.set(i,i*.516,i*.482)
    at.scale.set(size,size*(.3+random(i+17)*.6),size*.82)
    at.updateMatrix()
    rock.setMatrixAt(i,at.matrix)
    rock.setColorAt(i,tint.setHex(0xab5b37).multiplyScalar(.35+.6*random(i+122)))
  }
  root.add(rock)
  return rock
}

function plasma(root,uniforms){
  const geo=new T.CylinderGeometry(1,1,1,40,18,true)
  const pos=geo.attributes.position
  for(let i=0;i<pos.count;i++){
    const u=pos.getY(i)+.5
    const r=Math.sqrt(u)*(1.24-.24*u)
    pos.setXYZ(i,pos.getX(i)*r*4.7,pos.getZ(i)*r*2.52,-4.1+u*15)
  }
  const mesh=place(root,geo,new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform float time,heat;
      varying vec2 vUv;
      ${noise}
      void main(){
        float flow=entryNoise(vUv*vec2(65.,4.)-vec2(0.,time*6.));
        float wave=entryNoise(vUv*vec2(21.,8.)-vec2(0.,time*8.));
        float hot=.65*flow+.35*wave;
        float alpha=(1.-smoothstep(.03,.9,vUv.y))*heat*(.17+.65*smoothstep(.47,.92,hot));
        vec3 col=mix(vec3(1.,.081,.005),vec3(2.,1.1,.29),hot*hot);
        gl_FragColor=vec4(col,alpha);
        ${output}
      }
    `
  }),'entry-plasma')
  mesh.material.forceSinglePass=true
  return mesh
}

// Slivers stripped by the hot airflow, then a fan of metal scraping the basin.
// Evaluate these from birth time, including after a seek or a dropped frame.
function embers(root){
  const sparks=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial({color:0xffb23d,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false}),84)
  sparks.name='entry-sparks'
  sparks.frustumCulled=false
  sparks.renderOrder=1
  root.add(sparks)
  const pose=new T.Object3D()
  return (t,p,heat,pitch)=>{
    const onGround=t>=contact
    sparks.visible=heat>.04 || (onGround&&t<stop+.16)
    if(!sparks.visible)return
    sparks.count=0
    for(let i=0;i<84;i++){
      const k=random(i+48),j=random(i+720),side=i%2?1:-1
      const a=fract(t*(2.4+j*1.2)+random(i+213))
      let length
      if(onGround){
        const born=t-a*.31
        if(born<contact || born>=stop)continue
        const power=1-smooth(born,contact,stop)
        pose.position.set(side*(1.25+a*(.5+1.95*k)),.1+power*a*(1-a)*(1+2*j),
          depth(born)+.55+1.6*a)
        pose.rotation.set((a-.5)*1.1,side*(.09+k*.37),0)
        length=(.17+power*.64)*(1-a)
      }else{
        const z=12*a-1.1
        pose.position.set(p.x+side*(.8+j*2.2+a*2.1),p.y+.9*(k-.5)-sin(pitch)*z,p.z+z*cos(pitch))
        pose.rotation.set(pitch,side*.13,0)
        length=(.23+k)*heat*(1-a)
      }
      pose.scale.set(.038*(1-a),.036*(1-a),length)
      pose.updateMatrix()
      sparks.setMatrixAt(sparks.count++,pose.matrix)
    }
    sparks.instanceMatrix.needsUpdate=true
  }
}

function skid(root){
  const shadow=place(root,new T.PlaneGeometry(9,10),new T.ShaderMaterial({
    uniforms:{opacity:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;uniform float opacity;
    void main(){gl_FragColor=vec4(.056,.013,.006,opacity*(1.-smoothstep(.1,.5,length(vUv-.5))));${output}}`
  }),'entry-shadow')
  shadow.rotation.x=-PI/2
  const dust=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{time:{value:0}},depthWrite:false,transparent:true,
    vertexShader:`
      varying vec2 vUv;
      varying float age;
      uniform float time;
      void main(){
        vUv=uv;
        age=time-instanceMatrix[0][1];
        float size=instanceMatrix[0][0];
        vec4 p=modelViewMatrix*instanceMatrix[3];
        p.xy+=position.xy*size;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 vUv;
      varying float age;
      ${noise}
      void main(){
        float grit=entryNoise(vUv*5.+age)*.72+entryNoise(vUv*17.-age)*.28;
        float radius=length(vUv-.5)+.13*(.6-grit);
        float a=(1.-smoothstep(.12,.49,radius))*(1.-smoothstep(.24,1.6,age));
        gl_FragColor=vec4(mix(vec3(.43,.13,.05),vec3(.99,.52,.22),grit),a*.46);
        ${output}
      }
    `
  }),92)
  dust.frustumCulled=false
  dust.name='entry-dust'
  dust.renderOrder=2
  root.add(dust)
  const m=new T.Matrix4()
  return (t,z,height)=>{
    shadow.position.set(.5,.028,z+.5)
    shadow.material.uniforms.opacity.value=.81*exp(-height*.08)
    shadow.visible=height<48
    dust.visible=t>=contact
    if(!dust.visible)return
    dust.material.uniforms.time.value=t
    dust.count=0
    for(let i=0;i<92;i++){
      const born=contact+slide*(i/92)**1.45
      const age=t-born
      if(age<0||age>1.6)continue
      const side=i%2===0?1:-1
      const size=(.8+age*5)*(.74+.6*random(i+880))
      m.makeScale(size,size,1)
      m.elements[1]=born
      m.setPosition(side*(.7+age*(2+random(i)*5)),.28+age*(.62+random(i+566)*1.9),
        depth(born)+.7+age*(2+random(i+99)*2))
      dust.setMatrixAt(dust.count++,m)
    }
    dust.instanceMatrix.needsUpdate=true
  }
}

// Absolute time keeps impact, camera and tracks aligned on slow frames and seeks.
export function createCrashEntry(scene,craft,camera,state) {
  const root=new T.Group()
  root.name='kite-crash-entry'
  scene.add(root)
  const saved={fog:scene.fog,background:scene.background,fov:camera.fov,far:camera.far}
  const uniforms={heat:{value:0},air:{value:0},time:{value:0},trail:{value:34}}
  const sky=dome(root,uniforms),rocks=basin(root,uniforms),flame=plasma(root,uniforms)
  const sand=skid(root),streaks=embers(root)
  const hot=new T.PointLight(0xff5724,0,16)
  const sun=new T.DirectionalLight(0xffe2bd,1.72)
  sun.position.set(-16,22,-11)
  root.add(hot,sun,new T.HemisphereLight(0xffe8e2,0xf18046,.98))
  const fog=new T.FogExp2(0xe89c69,.004)
  scene.fog=fog
  scene.background=new T.Color(0xd07443)
  const jets=craft.root.getObjectsByProperty('name','exhaust')
  const side=state?.impact?.side===-1?-1:1
  // Mirror the entire approach corridor, keeping the clear camera shoulder on
  // the struck side even after the pilot turns away from the incoming shard.
  root.getObjectByName('entry-basin').scale.x=side
  rocks.scale.x=side
  const initialBank=T.MathUtils.clamp(state?.ship?.bank||0,-.65,.65)
  const aim=new T.Vector3()
  let disposed=false
  function update(elapsed) {
    if(disposed)return false
    const t=T.MathUtils.clamp(Number.isFinite(elapsed)?elapsed:0,0,duration)
    const air=smooth(t,.43,4.6),heat=smooth(t,.55,1.85)*(1-smooth(t,3.7,5.18))
    const fall=max(0,contact-t),age=max(0,t-contact)
    const braking=smooth(t,4.2,contact),land=smooth(t,contact,stop)
    const thump=t<contact?0:exp(-age*5.6)
    const x=side*(1-braking)*sin(1.48*t)*8, z=depth(t)
    const h=fall*(11+fall*(5.2+1.1*fall))+.64*exp(-age*3.7)*Math.abs(sin(12*age))
    const pitch=-(1-braking)*(.12+.57*smooth(t,.06,1.58))+.04*thump*sin(19*age)
    const bank=(1-braking)*(initialBank*(1-smooth(t,0,.6))-side*(.58*sin(2.6*t)+.22))+side*thump*.06*sin(age*18)
    const p=craft.root.position
    p.set(x,.61+h,z)
    craft.root.visible=true
    craft.root.rotation.set(pitch,side*(.11*sin(2*t)*(1-braking)+land*.14),0,'YXZ')
    craft.update({speed:t<contact?125+61*fall:0,bank})
    for(const jet of jets) if(jet.position.x*side>1) jet.visible=false
    flame.position.copy(p)
    flame.rotation.copy(craft.root.rotation)
    flame.rotation.z=bank
    flame.visible=heat>0
    hot.position.set(x+side*1.8,h-.6,z-1)
    hot.intensity=heat*(62+12*sin(t*52))+140*exp(-9*t)+thump*28
    uniforms.time.value=t
    uniforms.air.value=air
    uniforms.heat.value=heat
    uniforms.trail.value=z
    fog.density=.0009+air*.0037
    rocks.visible=h<205
    sand(t,z,h)
    streaks(t,p,heat,pitch)
    const orbit=.75+1.08*smooth(t,0,2.76)-1.16*smooth(t,2.82,5.55)+1.57*smooth(t,5.82,7.95)
    const distance=(11.8+3.4*smooth(t,.4,3.8)-4.2*land)*max(1,1.14/camera.aspect)
    const kick=.24*thump+.071*heat+.23*exp(-3*t)
    camera.position.set(x+side*(distance*sin(orbit)+kick*sin(t*71)),
      p.y+distance*(.20+.34*smooth(t,.28,2.9)-.37*smooth(t,3.25,5.84))+.46+kick*cos(t*53),
      z+distance*cos(orbit))
    aim.set(x,p.y+.27,z-.82+land*.82)
    camera.lookAt(aim)
    camera.rotateZ(.12*bank+kick*.07*sin(t*57))
    camera.fov=51+heat*10-5*land
    camera.far=max(saved.far,2400)
    camera.updateProjectionMatrix()
    sky.position.copy(camera.position)
    return t>=duration
  }
  function dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
    if(scene.fog===fog)scene.fog=saved.fog
    scene.background=saved.background
    camera.fov=saved.fov
    camera.far=saved.far
    camera.updateProjectionMatrix()
  }
  update(0)
  return {update,dispose,duration}
}
