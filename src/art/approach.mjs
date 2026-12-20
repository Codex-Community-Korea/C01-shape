import * as T from 'three'
import {launch,stepFlight,flightTick} from '../pilot/flight.mjs'
import {createBridge} from './bridge.mjs'
import {createSurveyHud} from '../interface/approach.mjs'

const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const relays=[
  {x:89,y:4,z:-750,side:1},
  {x:-94,y:-7,z:-1660,side:-1},
  {x:107,y:9,z:-2680,side:1}
]
const reach=48,deadline=30,warning=1.9,fall=2.16

// The navigation computer aims at empty space beside each relay's solar array.
// A flyby counts once, regardless of whether the pilot had guidance switched on.
function begin(index){
  return {ship:launch({index,phase:'entry'}),phase:'ready',elapsed:0,clock:0,age:0,
    signals:0,mask:0,next:0,last:-Infinity,received:false,assisted:false,steer:0,throttle:0}
}
function advance(state,controls,dt,radio){
  const {ship:s}=state
  if(state.phase==='ready'){
    if(controls.z<=0&&!controls.boost)return
    state.phase='scan'
    radio?.play('launch')
  }
  if(state.phase==='done')return
  state.elapsed+=dt
  state.age+=dt
  if(state.phase==='strike'){
    s.boosting=false
    s.speed*=Math.exp(-1.88*dt)
    s.z-=s.speed*dt
    s.y-=dt*state.age*17
    if(state.age>=fall)state.phase='done'
    return
  }
  const gate=relays[state.next]
  const dx=gate?gate.x-s.x:0,remaining=gate?s.z-gate.z:0
  // Direct steering has priority. Releasing a turn straightens the craft;
  // guidance chooses a new intercept instead, never a bearing behind the pilot.
  const guide=controls.align&&!controls.x&&gate&&remaining>0
  const heading=guide?clamp(Math.atan2(dx,Math.max(remaining,55)),-.56,.56):controls.x*.49
  const steer=clamp((heading-s.bearing)*8/s.turn,-1,1)
  stepFlight(s,{...controls,x:steer,align:false},dt,gate)
  if(state.phase==='scan'){
    if(gate){
      const dist=Math.hypot(gate.x-s.x,gate.y-s.y,gate.z-s.z)
      if(dist<=reach||s.z<gate.z-reach){
        state.received=dist<=reach
        state.last=state.elapsed
        if(state.received){
          state.mask|=1<<state.next
          state.signals++
          radio?.play('scan')
        }else radio?.play('error')
        state.next++
      }
    }
    if(state.elapsed>=deadline-warning||(!relays[state.next]&&state.elapsed-state.last>=1.36)){
      state.phase='alarm'
      state.age=0
      radio?.play('error')
    }
  }else if(state.phase==='alarm'&&state.age>=warning){
    state.phase='strike'
    state.age=0
    radio?.play('land')
  }
}

function sky(rand){
  const pixels=Uint8Array.from({length:256*256*4},()=>rand()*256)
  const noise=new T.DataTexture(pixels,256,256)
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.magFilter=T.LinearFilter
  noise.minFilter=T.LinearMipmapLinearFilter
  noise.generateMipmaps=noise.needsUpdate=true
  const uniforms={field:{value:noise},view:{value:new T.Vector4()},motion:{value:new T.Vector4()}}
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 point;
      void main(){point=position.xy;gl_Position=vec4(point,.999,1.);}`,
    fragmentShader:`
      uniform sampler2D field;
      uniform vec4 view,motion;
      varying vec2 point;
      vec4 sampleAt(vec2 p){return texture2D(field,p);}
      vec3 terrain(vec2 uv){
        vec3 q=sampleAt(uv*.024).rgb*.48;
        q+=sampleAt(uv*.061).rgb*.26;
        q+=sampleAt(uv*.163).rgb*.15;
        q+=sampleAt(uv*.42).rgb*.08;
        return q;
      }
      void main(){
        vec2 p=point*view.xy;
        float bank=view.w;
        p=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*p;
        p+=vec2(view.z,-motion.z*.64);
        float dist=motion.y;
        vec2 center=vec2(.43,-2.37+.24*dist);
        float h=length(p-center)-2.17;
        vec2 sun=p-vec2(.53,-.134+.24*dist);
        float glare=length(sun);
        vec3 color;
        if(h>.0){
          vec3 dust=terrain(p*.66);
          float veil=exp(-abs(p.y-.46*p.x-.4+dust.g*.36)*6.);
          color=vec3(.011,.032,.076)+vec3(.086,.174,.34)*(veil+.33)*dust.r;
          color+=vec3(.28,.095,.19)*veil*smoothstep(.4,.81,dust.b);
          float star=sampleAt(p*1.07).a;
          color+=smoothstep(.835,.99,star)*vec3(.84,.91,1.);
          float moon=length(p-vec2(-.48,.217));
          if(moon<.064){
            vec2 m=(p-vec2(-.48,.217))/.064;
            float n=max(.0,1.-dot(m,m));
            float l=clamp(m.x*.82-m.y*.12+sqrt(n)*.36,0.,1.);
            color=vec3(.032,.066,.11)+vec3(.89,.789,.74)*l*terrain(m).g;
          }
          color+=vec3(.22,.43,.94)*exp(-h*14.);
          color+=vec3(.58,.52,.48)*exp(-h*75.);
        }else{
          float altitude=sqrt(-h);
          vec2 uv=vec2(p.x*.79,altitude*2.9-dist*.38);
          vec3 land=terrain(uv);
          vec3 detail=terrain(uv*4.+land.rg*.55);
          float rim=smoothstep(.47,.54,land.r*.71+detail.b*.29);
          float valleys=abs(land.g+detail.g*.17-.53);
          color=mix(vec3(.23,.052,.04),vec3(.94,.414,.179),land.b+.37*detail.x+.16*rim);
          color*=.63+.32*smoothstep(.01,.056,valleys);
          color*=.37+.49*smoothstep(-.74,.75,p.x);
          color+=vec3(.8,.36,.12)*exp(7.*h);
          color+=vec3(.36,.18,.14)*exp(34.*h);
        }
        color+=vec3(1.,.65,.36)*exp(-126.*abs(h));
        color+=vec3(1.,.54,.24)*(.047/(glare+.012)+1.-smoothstep(.019,.027,glare));
        color+=vec3(.78,.36,.17)*exp(-abs(sun.y)*283.-abs(sun.x)*3.);
        float edge=dot(point,point);
        color*=1.-.1*edge;
        color+=vec3(.11,.58,.78)*motion.x*edge*.49;
        color+=vec3(1.,.36,.07)*motion.z*(.16+.44*edge);
        color+=vec3(.2,1.,.83)*motion.w*edge*.28;
        gl_FragColor=vec4(color,1.);
      }`
  })
  const dome=new T.Mesh(new T.PlaneGeometry(2,2),material)
  dome.frustumCulled=false
  dome.renderOrder=-500
  function update(camera,state,yaw,bank,descent){
    const f=Math.tan(camera.fov*Math.PI/360)
    uniforms.view.value.set(camera.aspect*f,f,yaw,bank)
    uniforms.motion.value.set(state.ship.boosting?1:0,clamp(-state.ship.z/2800),descent,
      state.received?clamp(1-(state.elapsed-state.last)*2.7):0)
  }
  return {dome,update,dispose:()=>noise.dispose()}
}

function relay(){
  const root=new T.Group(),panel=new T.Group()
  const casing=new T.MeshStandardMaterial({color:0xdac6a4,metalness:.42,roughness:.38})
  const antenna=new T.MeshStandardMaterial({color:0xfef1cf,side:T.DoubleSide})
  const strip=new T.MeshBasicMaterial({color:0x85fff4})
  function add(geo,material,x=0,y=0,z=0,parent=root){
    const obj=new T.Mesh(geo,material)
    obj.position.set(x,y,z)
    parent.add(obj)
    return obj
  }
  add(new T.BoxGeometry(9,12,7),casing)
  add(new T.CylinderGeometry(3.5,3.5,10,10).rotateX(Math.PI/2),antenna)
  add(new T.SphereGeometry(7,18,8,0,Math.PI*2,0,1.29).rotateX(-Math.PI/2),antenna,0,0,10)
  add(new T.CylinderGeometry(.58,.58,10).rotateX(Math.PI/2),casing,0,0,9)
  add(new T.SphereGeometry(1.13,7,5),strip,0,0,14)
  add(new T.CylinderGeometry(.63,.63,60).rotateZ(Math.PI/2),casing)
  const tile=new T.MeshStandardMaterial({color:0x195b9d,emissive:0x092854,metalness:.5})
  const cells=new T.InstancedMesh(new T.BoxGeometry(5.9,7.6,.79),tile,16)
  const bars=new T.InstancedMesh(new T.BoxGeometry(25,.45,.37),strip,4)
  const m=new T.Matrix4()
  let i=0,j=0
  for(const side of [-1,1]){
    for(const row of [-1,1]){
      for(let n=0;n<4;n++)cells.setMatrixAt(i++,m.makeTranslation(side*(9+n*6.41),row*4.27,0))
      bars.setMatrixAt(j++,m.makeTranslation(side*18.5,row*8.27,.11))
    }
  }
  panel.add(cells,bars)
  root.add(panel)
  return {root,panel}
}

function field(scene,rand){
  const count=230
  const traces=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(count*6),3)
  traces.setAttribute('position',p)
  const dust=new T.LineSegments(traces,new T.LineBasicMaterial({color:0xfff4d1,transparent:true,depthWrite:false}))
  dust.frustumCulled=false
  const clouds=Array.from({length:count},()=>{
    const angle=rand()*Math.PI*2,r=4+rand()*81
    return [Math.cos(angle)*r,Math.sin(angle)*r,rand()*195]
  })
  const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),
    new T.MeshLambertMaterial({color:0x95827b,flatShading:true}),72)
  const data=Array.from({length:72},(_,i)=>{
    const side=i%2?1:-1
    return [(175+275*rand())*side,rand()*220-90,-rand()*3550,rand()*22+2,rand()-.5]
  })
  const chunks=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:0xafa08b,metalness:.51,roughness:.34}),36)
  rocks.frustumCulled=chunks.frustumCulled=false
  scene.add(dust,rocks,chunks)
  const temp=new T.Object3D()
  function update(state,time,low){
    const {ship:s,phase}=state
    const velocity=clamp(s.speed/180)
    dust.visible=velocity>.03
    if(dust.visible){
      let n=0
      for(const [x,y,z] of clouds){
        const depth=(z+s.z%195+195)%195
        p.setXYZ(n++,s.x+x,s.y+y,s.z-depth)
        p.setXYZ(n++,s.x+x,s.y+y,s.z-depth+velocity*(s.boosting?14:5))
      }
      p.needsUpdate=true
      dust.material.opacity=velocity*(s.boosting?.73:.47)
    }
    let i=0
    for(const [x,y,z,r,spin] of data){
      if(z>s.z+50||z<s.z-(low?1280:1950))continue
      temp.position.set(x,y,z)
      temp.scale.set(r*.9,r,r*.73)
      temp.rotation.set(spin*time,x*.05+y,spin*time*.39)
      temp.updateMatrix()
      rocks.setMatrixAt(i++,temp.matrix)
    }
    rocks.count=i
    rocks.instanceMatrix.needsUpdate=true
    chunks.visible=phase==='alarm'||phase==='strike'
    if(!chunks.visible)return
    const eta=phase==='alarm'?warning-state.age:-state.age
    for(let n=0;n<chunks.count;n++){
      const [x,y,z]=clouds[n]
      const left=eta+(z-98)*.012
      temp.position.set(s.x+x*.46+left*53,s.y+y*.42-left*22,s.z-left*176)
      temp.rotation.set(n*13+time,n*4+time*3,3*time)
      temp.scale.set(1.3+Math.abs(x)*.05,.29,1.11)
      if(!n){
        temp.position.set(s.x+eta*67,s.y-eta*13,s.z-eta*199)
        temp.scale.set(6.3,.84,2.3)
      }
      temp.updateMatrix()
      chunks.setMatrixAt(n,temp.matrix)
    }
    chunks.instanceMatrix.needsUpdate=true
  }
  return update
}

export function createApproach({radio}={}){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.05,5200)
  const hud=createSurveyHud(),bridge=createBridge(camera)
  let seed=5017
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const space=sky(rand),station=relay()
  const sun=new T.DirectionalLight(0xffd4a0,3.7)
  sun.position.set(4,3,3)
  const ambient=new T.HemisphereLight(0xcce7ff,0xd88463,1.12)
  scene.add(camera,space.dome,station.root,sun,ambient)
  const updateField=field(scene,rand)
  let state=begin(0)
  function reset(index=0){
    hud.clear()
    state=begin(index)
  }
  function step(input={},dt=1/60){
    const pad=hud.read()
    const down=code=>input.held?.has(code)||input.pressed?.has(code)
    const controls={
      x:clamp(input.x||pad.x||Number(!!down('KeyD'))-Number(!!down('KeyA')),-1,1),
      z:clamp(input.z||pad.z||Number(!!down('KeyW'))-Number(!!down('KeyS')),-1,1),
      align:!!(input.align||pad.align||down('KeyG')),
      boost:!!(input.boost||pad.boost||down('ShiftLeft')||down('ShiftRight'))
    }
    if(Number.isFinite(dt)&&dt>0){
      state.clock+=Math.min(.25,dt)
      state.assisted=controls.align&&!controls.x
      state.steer=controls.x
      state.throttle=controls.z
      while(state.clock>=flightTick-1e-10){
        advance(state,controls,flightTick,radio)
        state.clock-=flightTick
      }
    }
    return {done:state.phase==='done',signals:state.signals}
  }
  const marker=new T.Vector3()
  function render(time,low=false){
    const {ship:s,phase,next,age}=state
    const impact=phase==='strike'||phase==='done'
    const descent=impact?clamp(age/fall):0
    const shake=impact?1-descent:0
    const bank=s.bank*.43+descent*.97+shake*Math.sin(time*34)*.052
    const yaw=s.course*.75
    camera.fov=62+7*clamp(s.speed/220)+(s.boosting?5:0)
    camera.updateProjectionMatrix()
    camera.position.copy(s)
    camera.rotation.set(-descent*.64,-yaw,bank,'YXZ')
    camera.updateMatrixWorld()
    space.update(camera,state,yaw,bank,descent)
    bridge.update(state,time,shake)
    updateField(state,time,low)
    const target=relays[next]
    const current=target??relays[relays.length-1]
    station.root.visible=phase==='ready'||phase==='scan'
    station.root.position.set(current.x+current.side*55,current.y+18,current.z)
    station.root.rotation.set(.12,.36*Math.sin(time*.31),current.side*.41+.19*Math.sin(time))
    station.panel.rotation.x=.36*Math.sin(time*.44)
    const range=target?marker.copy(target).distanceTo(camera.position):0
    if(target){
      marker.copy(target).project(camera)
      if(target.z>=s.z||marker.z>1)marker.set(target.x<s.x?-2:2,0,0)
    }
    hud.update(state,marker,range,deadline,warning)
  }
  function snapshot(){
    const {phase,ship:s,signals,mask,next,elapsed,assisted,age}=state
    return {phase,index:s.index,x:s.x,y:s.y,z:s.z,speed:s.speed,boost:s.boost,boosting:s.boosting,
      bearing:s.bearing,signals,mask,next,assisted,elapsed,age,remaining:Math.max(0,deadline-elapsed),
      target:relays[next]?{...relays[next]}:null}
  }
  function dispose(){
    hud.dispose()
    bridge.dispose()
    space.dispose()
    scene.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
    scene.clear()
  }
  return {scene,camera,reset,step,render,snapshot,show:hud.show,clear:hud.clear,dispose}
}
