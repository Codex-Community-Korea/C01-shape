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
      uniform float trail;
      void main(){
        p=position;n=normal;
        float scored=smoothstep(trail,trail+1.9,p.z)*(1.-smoothstep(31.,34.,p.z));
        float edge=abs(p.x);
        p.y+=scored*(.195*exp(-pow(abs(edge-2.5)*1.43,2.))-.085*(1.-smoothstep(.85,2.0,edge)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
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

// The cockpit mesh belongs to the flight host. Move the actual instrument
// cluster out of frame while the camera clears the canopy, then give it back.
function exitCamera(root,craft,camera,side){
  const shell=camera.getObjectByName('pilot-cockpit')
  const offset=camera.position.clone().sub(craft.root.position)
  const cabin=!!shell&&offset.length()<3
  const previous=camera.quaternion.clone(),eye=new T.Vector3(),target=new T.Vector3()
  const initialFov=camera.fov,base=shell?.position.clone(),scale=shell?.scale.clone()
  const alpha=shell?.material.opacity
  const external=!cabin && offset.length()>4 && offset.length()<65
  const screen=place(root,new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
    uniforms:{flare:{value:0},bars:{value:0},shock:{value:0},side:{value:side}},
    vertexShader:`varying vec2 xy;
      void main(){xy=position.xy;gl_Position=vec4(xy,0.,1.);}`,
    fragmentShader:`
      uniform float flare,bars,shock,side;
      varying vec2 xy;
      void main(){
        float edge=smoothstep(.56,1.34,length(xy));
        float flash=shock*smoothstep(.23,1.23,xy.x*side+.35*xy.y);
        float bar=step(1.-bars,abs(xy.y));
        gl_FragColor=vec4(mix(vec3(1.,.59,.25),vec3(.009,.006,.008),bar),
          max(bar,clamp(edge*flare*.88+flash*.70,0.,1.)));
      }`
  }),'entry-visor')
  screen.renderOrder=10001
  screen.frustumCulled=false
  const fx=screen.material.uniforms
  const q=new T.Quaternion()
  const kick=(t,at)=>t<at?0:exp(-8*(t-at))
  function update(t,p,bank){
    const shock=.6*kick(t,.5)+kick(t,1.42)
    fx.shock.value=shock
    fx.flare.value=(cabin?smooth(t,2.4,2.79)*(1-smooth(t,2.79,3.1)):0)+.32*kick(t,contact)
    fx.bars.value=.22*smooth(t,cabin?2.79:0,cabin?3.22:.75)*(1-smooth(t,7.15,8))
    if(cabin){
      const pull=smooth(t,2.33,2.66),rise=smooth(t,2.66,2.81)
      const blend=smooth(t,2.70,3.20)
      const elevated=smooth(t,2.39,2.79)
      shell.visible=t<2.79
      shell.position.copy(base)
      shell.position.y-=.048*pull+1.6*rise
      shell.position.z-=.112*pull+.16*rise
      shell.position.x+=side*shock*.025
      shell.material.opacity=alpha*(1-.27*shock)
      craft.root.visible=t>=2.71
      if(blend<1){
        const vertical=(11.9*max(1,1.08/camera.aspect))*elevated
        eye.set(p.x+side*(.14*shock+.38*elevated),p.y+.86+vertical,p.z+1.35*elevated)
        target.set(p.x,p.y-.4,p.z-16*(1-elevated))
        eye.lerp(camera.position,blend)
        camera.position.copy(eye)
        camera.quaternion.copy(craft.root.quaternion)
        camera.rotateZ(bank+.075*shock*side)
        q.copy(camera.quaternion)
        target.lerp(p,blend)
        camera.lookAt(target)
        camera.quaternion.slerp(q,1-smooth(t,2.34,2.78))
        camera.fov=T.MathUtils.lerp(initialFov+shock*5,camera.fov,blend)
      }
      const halfHeight=Math.tan(camera.fov*PI/360)
      shell.scale.set(halfHeight*camera.aspect,halfHeight,1)
    }else if(external&&t<3.4){
      const fade=smooth(t,.05,3.4)
      eye.copy(camera.position).sub(p)
      const boom=T.MathUtils.lerp(offset.length(),eye.length(),fade)
      // Rotate the saved camera-local boom so that opposite headings never
      // interpolate through the engine block.
      eye.applyQuaternion(q.copy(camera.quaternion).invert()).normalize()
      camera.quaternion.slerp(previous,1-fade)
      target.copy(offset).applyQuaternion(q.copy(previous).invert()).normalize()
      eye.lerp(target,1-fade).setLength(boom).applyQuaternion(camera.quaternion)
      camera.position.copy(p).add(eye)
      camera.fov=T.MathUtils.lerp(initialFov,camera.fov,fade)
    }
  }
  function release(){
    if(!cabin)return
    shell.position.copy(base)
    shell.scale.copy(scale)
    shell.material.opacity=alpha
    shell.visible=false
    craft.root.visible=true
  }
  return {update,release}
}

// Two pressure releases from the struck nacelle and a last short flare when
// the skid tears through the hot casing. Each puff ages in local wind space.
function breach(root,side){
  const burst=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({
    vertexColors:false,transparent:true,opacity:.76,depthWrite:false,blending:T.AdditiveBlending
  }),44)
  burst.name='entry-engine-burst'
  burst.renderOrder=3
  burst.frustumCulled=false
  const splinters=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:0x683721,metalness:.52,roughness:.64,emissive:0x421604}),24)
  splinters.frustumCulled=false
  const smoke=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    depthWrite:false,transparent:true,
    vertexShader:`
      varying vec2 vUv;varying float fade;
      void main(){
        vUv=uv;fade=instanceMatrix[1][1];
        vec4 pos=modelViewMatrix*instanceMatrix[3];
        pos.xy+=position.xy*instanceMatrix[0][0];
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`varying vec2 vUv;varying float fade;
      ${noise}
      void main(){
        float n=entryNoise(vUv*6.+fade)+.4*entryNoise(vUv*17.);
        float mask=1.-smoothstep(.08,.46,length(vUv-.5)+.15*(.63-n));
        gl_FragColor=vec4(mix(vec3(.025,.014,.013),vec3(.25,.135,.088),n*.57),mask*fade*.43);
        ${output}
      }`
  }),38)
  smoke.name='entry-engine-smoke'
  smoke.frustumCulled=false
  root.add(burst,splinters,smoke)
  const anchor=new T.Vector3(),pose=new T.Object3D(),color=new T.Color(),m=new T.Matrix4()
  return (t,p,rotation,bank)=>{
    anchor.set(side*1.98,.19,1.7)
    anchor.applyAxisAngle(axis,bank).applyQuaternion(rotation).add(p)
    burst.count=splinters.count=smoke.count=0
    let glow=0
    for(const [at,power] of [[.5,.63],[1.42,1],[contact,.7]]){
      const a=t-at
      if(a<0||a>1.17)continue
      const fading=1-smooth(a,.11,.65)
      glow+=power*exp(-7*a)
      for(let i=0;i<21;i++){
        const k=random(i+681),r=random(i+522),theta=i*2.4
        const travel=power*(1-exp(-6*a))
        pose.position.set(side*(.34+1.7*k)*travel,
          cos(theta)*travel+.66*a,1.65*travel*sin(theta)+a*(t<contact?11:2))
        pose.position.add(anchor)
        if(fading>0){
          const size=(.23+.76*r)*power*fading*(.22+travel)
          pose.scale.setScalar(size)
          pose.rotation.set(theta,9*a,i)
          pose.updateMatrix()
          burst.setMatrixAt(burst.count,pose.matrix)
          burst.setColorAt(burst.count++,color.setRGB(2.6,.14+.81*k*fading,.024+.17*r))
        }
        if(i>=11)continue
        pose.position.set(side*(2.3+3.1*k)*a,(1+sin(theta)*4)*a-1.7*a*a,
          (r*6+(t<contact?7:1))*a).add(anchor)
        pose.position.y=max(.052,pose.position.y)
        pose.scale.set(.05+.18*k,.045,.12+.21*r).multiplyScalar(1-smooth(a,.66,1.17))
        pose.rotation.set(17*a,theta+8*a,21*a)
        pose.updateMatrix()
        splinters.setMatrixAt(splinters.count++,pose.matrix)
      }
    }
    for(let i=0;i<38;i++){
      const a=fract(t*.87+i/38),born=t-1.15*a
      if(born<.5)continue
      const s=smooth(t,5.45,6.41),swell=.45+a*(3.1+random(i)*1.7)
      m.makeScale(swell,(1-smooth(a,.16,1))*(.95-.36*s),1)
      m.setPosition(anchor.x+side*(.2+.74*a*sin(i)),anchor.y+a*(2.5+s*1.75),
        anchor.z+1.4+a*(12-10*s))
      smoke.setMatrixAt(smoke.count++,m)
    }
    for(const group of [burst,splinters,smoke]){
      group.visible=group.count>0
      group.instanceMatrix.needsUpdate=true
    }
    if(burst.instanceColor)burst.instanceColor.needsUpdate=true
    return glow
  }
}
const axis=new T.Vector3(0,0,1)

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
  const lens=exitCamera(root,craft,camera,side),blowout=breach(root,side)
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
    const power=state?.impact?.damage?1-smooth(t,1.42,2.2):1-smooth(t,4.8,contact)
    craft.update({speed:(125+61*fall)*power,bank,canopy:smooth(t,7.42,8)*.72})
    for(const jet of jets) if(jet.position.x*side>1) jet.visible=false
    flame.position.copy(p)
    flame.rotation.copy(craft.root.rotation)
    flame.rotation.z=bank
    flame.visible=heat>0
    hot.position.set(x+side*1.8,h-.6,z-1)
    const burst=blowout(t,p,craft.root.quaternion,bank)
    hot.intensity=heat*(62+12*sin(t*52))+140*exp(-9*t)+thump*28+burst*128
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
    lens.update(t,p,bank)
    camera.far=max(saved.far,2400)
    camera.updateProjectionMatrix()
    sky.position.copy(camera.position)
    return t>=duration
  }
  function dispose(){
    if(disposed)return
    disposed=true
    lens.release()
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
