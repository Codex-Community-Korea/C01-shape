import * as T from 'three'
import {createCraft} from '../pilot/craft.mjs'
import {random} from '../planet/terrain.mjs'

const ease=T.MathUtils.smoothstep
const unit=x=>Math.max(0,Math.min(1,x))
const tau=Math.PI*2

function batch(root,name,geometry,material,capacity){
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.name=name
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(mesh)
  return mesh
}

// Four belly jets share a mesh. They fade as the aft engines take over.
function liftEngines(root){
  const fire=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{heat:{value:0},clock:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float heat,clock;
      void main(){
        float z=1.-coord.y;
        float pulse=.78+.22*cos(44.*z-clock*34.+.57*sin(coord.x*31.416));
        float energy=(1.-z)*pulse;
        vec3 light=mix(vec3(.003,.26,.96),vec3(.22,.97,1.),energy*energy);
        gl_FragColor=vec4(light,heat*energy*.64);
        #include <colorspace_fragment>
      }`
  })
  fire.forceSinglePass=true
  const cones=batch(root,'lift jets',new T.CylinderGeometry(.21,.047,1,14,1,true).translate(0,-.5,0),fire,4)
  const legs=batch(root,'landing struts',new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({
    color:0x374253,metalness:.62,roughness:.42
  }),6)
  const sockets=[[-.46,-1.12],[.46,-1.12],[-1.12,1.28],[1.12,1.28]]
  const stands=[[0,-1.88],[-1.32,1.43],[1.32,1.43]]
  const matrix=new T.Matrix4()
  return (clock,heat,gear,alt,alternate)=>{
    cones.visible=heat>.005
    if(cones.visible){
      fire.uniforms.clock.value=clock
      fire.uniforms.heat.value=Math.sqrt(heat)
      const length=Math.min(.89+alt,heat*4.8)
      for(let i=0;i<4;i++){
        const [x,z]=sockets[i]
        const span=heat*(i<2?.85:1.38)
        cones.setMatrixAt(i,matrix.makeScale(span,length*(1+.07*Math.sin(i*4+clock*49)),span)
          .setPosition(x,-.31,z))
      }
      cones.instanceMatrix.needsUpdate=true
    }
    legs.visible=alternate&&gear>.01
    if(legs.visible){
      for(let i=0;i<3;i++){
        const [x,z]=stands[i]
        legs.setMatrixAt(i,matrix.makeScale(.15,1.09*gear,.18).setPosition(x,-.11-.54*gear,z))
        legs.setMatrixAt(i+3,matrix.makeScale(.44,.14*gear,.74).setPosition(x,-.11-1.1*gear,z))
      }
      legs.instanceMatrix.needsUpdate=true
    }
  }
}

// Analytic particle ages make pause, skipping and resizing independent of FPS.
function blast(root,ground){
  const rand=random(7214)
  const clouds=Array.from({length:152},(_,i)=>{
    const a=i*2.39996
    return {dx:Math.cos(a),dz:Math.sin(a),at:.08+.41*rand(),
      width:.6+1.3*rand(),reach:3.6+7.3*rand(),rise:.36+1.85*rand(),life:.22+.27*rand()}
  })
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 haze;
      void main(){
        vec4 eye=modelViewMatrix*instanceMatrix[3];
        eye.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        haze=vec3(position.xy,instanceMatrix[2].z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 haze;
      void main(){
        float w=max(0.,1.-dot(haze.xy,haze.xy));
        gl_FragColor=vec4(mix(vec3(.58,.17,.07),vec3(1.,.55,.29),w),w*w*haze.z);
        #include <colorspace_fragment>
      }`
  })
  const dust=batch(root,'blast dust',new T.PlaneGeometry(2,2),material,clouds.length)
  const matrix=new T.Matrix4()
  const glow=new T.Mesh(new T.PlaneGeometry(7,7).rotateX(-Math.PI/2),
    new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{power:{value:0}},
      vertexShader:`
        varying vec2 pos;
        void main(){
          pos=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 pos;
        uniform float power;
        void main(){
          float r=length(pos);
          gl_FragColor=vec4(.46,.72,1.,power*(exp(-6.*r*r)+.21*exp(-30.*abs(.44-r))));
        }`
    }))
  glow.position.set(144,ground.height(144,144)+.095,144)
  root.add(glow)
  return (t,heat,alt,low)=>{
    glow.visible=alt<5&&heat>.01
    glow.material.uniforms.power.value=heat*.62/(1+alt*.9)
    let n=0
    const total=low?90:clouds.length
    for(let i=0;i<total;i++){
      const c=clouds[i],u=(t-c.at)/c.life
      if(u<=0||u>=1)continue
      const d=.8+u*(2-u)*c.reach
      const x=144+d*c.dx,z=144+d*c.dz
      const y=ground.height(x,z)+.08+c.rise*u*(1.14-u)*2.1
      const size=c.width*(.42+1.42*u)
      const alpha=(low?.76:.55)*ease(u,0,.09)*(1-u)**1.5
      dust.setMatrixAt(n++,matrix.makeScale(size*1.45,size,alpha).setPosition(x,y,z))
    }
    dust.count=n
    dust.visible=n>0
    if(n)dust.instanceMatrix.needsUpdate=true
  }
}

export function createLiftoff(scene,ground,camera,kite){
  const root=new T.Group(),jets=new T.Group()
  root.name='Launch'
  root.visible=false
  scene.add(root)
  root.add(jets)
  const engines=liftEngines(jets),wash=blast(root,ground)
  const pad=ground.height(144,144)
  const originalEye=new T.Vector3(),originalRotation=new T.Quaternion()
  const position=new T.Vector3(),rotation=new T.Quaternion()
  const cockpit=new T.Vector3()
  let active=false,originalFov,visible,index,craft,clock

  function render(t,time,shipIndex=0,low=false){
    t=unit(t)
    if(!active){
      originalEye.copy(camera.position)
      originalRotation.copy(camera.quaternion)
      originalFov=camera.fov
      position.copy(kite.root.position)
      rotation.copy(kite.root.quaternion)
      visible=kite.root.visible
      active=root.visible=true
    }
    clock=time
    if(shipIndex!==index){
      craft?.dispose()
      index=shipIndex
      craft=index?createCraft(index):null
      if(craft)root.add(craft.root)
    }
    kite.root.visible=!craft
    const rise=ease(t,.2,.65),follow=ease(t,.45,.96)
    const alt=1.8*rise+24*unit((t-.34)/.66)**2
    const travel=26*unit((t-.56)/.44)**2.2
    const forward=ease(t,.33,.81)
    const heat=ease(t,.035,.23)*(1-ease(t,.62,.89))
    const tilt=.027*rise+.3*ease(t,.44,.82)-.28*ease(t,.82,1)
    const gear=1-ease(t,.26,.48)
    const shake=heat*.027*Math.sin(time*49)
    cockpit.set(144,pad+1.3+alt+shake*rise,144-travel)
    jets.position.copy(cockpit)
    jets.rotation.set(tilt,0,.035*Math.sin(9*t)*rise*(1-follow))
    if(craft){
      craft.root.position.copy(cockpit)
      craft.root.quaternion.copy(jets.quaternion)
      craft.update({speed:280*forward,boosting:t>.78})
    }else{
      // Rotate about the centre of the airframe, not the landing feet.
      kite.root.position.set(0,-1.3,0).applyQuaternion(jets.quaternion).add(cockpit)
      kite.root.quaternion.copy(jets.quaternion)
      kite.update({time,repaired:true,gear,thrust:forward})
    }
    engines(time,heat,gear,alt,!!craft)
    wash(t,heat,alt,low)
    const angle=-2.39*(1-ease(t,-.1,.98))
    // Widen the portrait lens before moving backwards into the west ridge.
    const portrait=1-ease(camera.aspect,.47,1.15)
    camera.fov=44+12*rise+portrait*(21-7*rise)
    const coverage=camera.aspect*Math.tan(camera.fov*Math.PI/360)
    const arm=Math.max(10.8+2.6*follow,5.45/coverage)
    const overRover=ease(t,.12,.29)*(1-ease(t,.33,.49))
    const high=(3.87-1.37*ease(t,0,.32)+1.9*follow+1.1*overRover)*arm/10.8
    const x=144+Math.sin(angle)*arm,z=cockpit.z+Math.cos(angle)*arm
    camera.position.set(x,Math.max(ground.height(x,z)+2.9,pad+high+shake+alt*(.53+.47*follow)),z)
    camera.lookAt(cockpit.x,cockpit.y-.42*rise+1.56*follow,cockpit.z)
    camera.updateProjectionMatrix()
  }
  function reset(){
    if(!active)return
    root.visible=active=false
    camera.position.copy(originalEye)
    camera.quaternion.copy(originalRotation)
    camera.fov=originalFov
    camera.updateProjectionMatrix()
    kite.root.position.copy(position)
    kite.root.quaternion.copy(rotation)
    kite.root.visible=visible
    kite.update({time:clock,repaired:true})
  }
  function dispose(){
    reset()
    craft?.dispose()
    root.removeFromParent()
    root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
  return {render,reset,dispose}
}
