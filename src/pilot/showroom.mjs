import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {createCraft} from './craft.mjs'
import {addAirframeDetail} from './airframe-detail.mjs'
import {createFittings} from './fittings.mjs'
import {createDockKit} from './dock-kit.mjs'
import {createBerthExit} from './berth-exit.mjs'

const tau=Math.PI*2
const iron=0x172c38, steel=0x48616c, edge=0x789099, slot=0x07141d
const paint=0xe38334, ice=0xbafaff, ember=0xff9d43

// Make repeating fine streaks in linear light. The larger panels each get
// their own finish, while the floor, hoists and ribs share a single draw.
function brushedMetal() {
  const data=new Uint8Array(256*256*4)
  let seed=3543
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)>>>24)/256
  for(let y=0;y<256;y++) {
    const row=190+noise()*38
    for(let x=0;x<256;x++) {
      const n=row+noise()*26
      data.set([n,n,n,255],(y*256+x)*4)
    }
  }
  const map=new T.DataTexture(data,256,256)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

function fixture(parent,metal,light) {
  const parts=[[],[]]
  const meshes=[]
  function part(geo,tint,lit=false) {
    const g=geo.index?geo.toNonIndexed():geo
    if(g!==geo) geo.dispose()
    const color=new T.Color(tint)
    const rgb=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3) color.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts[Number(lit)].push(g)
  }
  function box(tint,x,y,z,w,h,d,rotate=0,lit=false) {
    part(new T.BoxGeometry(w,h,d).rotateY(rotate).translate(x,y,z),tint,lit)
  }
  // Work in local tangent / radius, then swing the section around the lift.
  function radial(angle,tint,r,y,w,h,d,lit=false) {
    box(tint,r*Math.sin(angle),y,r*Math.cos(angle),w,h,d,angle,lit)
  }
  function arc(tint,r,y,w,start=0,length=tau,lit=false) {
    const g=new T.RingGeometry(r,r+w,Math.ceil(length*20),1,start,length)
    part(g.rotateX(-Math.PI/2).translate(0,y,0),tint,lit)
  }
  // Keep the clamp jaws and the two doors batched while parked. During
  // release, move only the vertex ranges captured at construction time.
  function carriage(axis,draw) {
    const offsets=()=>parts.map(list=>list.reduce((n,g)=>n+g.attributes.position.count,0))
    const start=offsets()
    draw()
    const end=offsets(), rest=[]
    return delta=>{
      for(let i=0;i<2;i++) {
        if(start[i]===end[i]) continue
        const position=meshes[i].geometry.attributes.position
        const a=3*start[i], b=3*end[i]
        rest[i]??=position.array.slice(a,b)
        for(let j=a+axis;j<b;j+=3) position.array[j]=rest[i][j-a]+delta
        position.needsUpdate=true
      }
    }
  }
  function build() {
    for(const [index,list] of parts.entries()) {
      if(!list.length) continue
      const mesh=new T.Mesh(mergeGeometries(list),index?light:metal)
      for(const g of list) g.dispose()
      mesh.receiveShadow=!index
      meshes[index]=mesh
      parent.add(mesh)
    }
  }
  return {box,radial,arc,part,build,carriage}
}

function dock(scene,platter,metal,light) {
  const {box,radial,arc,part,build,carriage}=fixture(scene,metal,light)
  box(slot,0,-.4,0,34,.3,24)
  for(let z=-4;z<=4;z++) for(let x=-5;x<=5;x++) {
    box((x+z)%2?iron:0x253b44,x*2,-.24,z*2,1.98,.13,1.98)
  }
  part(new T.CylinderGeometry(4.53,4.64,.21,100).translate(0,-.075,0),iron)
  part(new T.CylinderGeometry(3.94,4.02,.16,100).translate(0,.05,0),0x344951)
  for(const [r,y,w,c] of [[1.62,.14,.055,iron],[2.72,.14,.022,edge],[3.25,.14,.066,slot],
    [3.67,.14,.016,edge],[3.86,.14,.055,steel],[4.03,.04,.21,slot],[4.42,.04,.048,paint]]) arc(c,r,y,w)
  for(let i=0;i<24;i++) {
    const a=i*tau/24
    radial(a,slot,2.78,.135,.021,.012,2.26)
    radial(a,steel,3.51,.153,.115,.033,.19)
    radial(a,slot,3.51,.172,.072,.015,.11)
    if(i%3===0) {
      arc(ice,4.12,.047,.043,a+.017,.211,true)
      for(let j=0;j<5;j++) {
        const angle=a+.022+j*.045
        box(paint,3.44*Math.sin(angle),.149,3.44*Math.cos(angle),.074,.016,.26,angle-.48)
      }
    } else arc(steel,4.09,.05,.105,a+.012,.236)
  }
  // Recessed upper gallery, heavy side columns and an open centre bay.
  box(slot,0,7,9,26,1.6,.3)
  for(let i=-5;i<=5;i++) {
    if(Math.abs(i)<3) continue
    const x=i*1.9
    box(iron,x,1.82,8.6,1.86,4,.36)
    box(steel,x,.33,8.36,1.84,.91,.09)
    for(let n=0;n<5;n++) box(slot,x,1.35+n*.09,8.35,1.5,.051,.12)
    box(0x61a5aa,x,2.52,8.37,1.48,.055,.14,0,true)
  }
  const doors=[-1,1].map(s=>{
    box(slot,8.5*s,3,9,9,8,.3)
    box(steel,4.14*s,3.03,8.02,.4,6.4,.48)
    box(ice,3.96*s,3.1,7.82,.042,5.98,.06,0,true)
    return carriage(0,()=>{
      box(iron,s*2,3,8.6,4,6.6,.35)
      box(steel,s*.11,3,8.36,.21,6.5,.18)
      box(ember,s*.033,3,8.24,.045,5.36,.08,0,true)
      for(let j=0;j<4;j++) {
        const y=.54+j*1.52
        box(slot,s*2.14,y,8.34,3.65,1.48,.14)
        box(0x233b47,s*2.14,y,8.24,3.53,1.34,.1)
        box(steel,s*2.14,y-.54,8.15,3.36,.08,.09)
        box(j===1?ember:ice,s*.6,y+.36,8.14,.38,.048,.07,0,true)
      }
    })
  })
  box(iron,0,.17,5.74,16,.7,1.35)
  box(slot,0,.29,5.02,15,.22,.16)
  for(let i=-3;i<=3;i++) box(i===0?ember:ice,i*2,.29,4.93,1.46,.041,.04,0,true)
  for(const s of [-1,1]) {
    box(steel,s*5.69,2.4,4.9,3.7,5,.56)
    box(iron,s*5.86,2.34,4.55,3.63,4.9,.25)
    box(slot,s*5.94,1.76,4.38,2.98,2.9,.13)
    for(let j=0;j<8;j++) box(iron,s*5.94,.62+j*.3,4.26,2.52,.18,.26)
    box(slot,s*4.1,1.82,4.23,.76,3.85,.61)
    box(steel,s*4.1,1.82,3.88,.59,3.77,.22)
    box(iron,s*4.1,1.76,3.73,.45,3.6,.14)
    box(ice,s*4.1,2.18,3.64,.061,1.84,.06,0,true)
    for(let j=0;j<3;j++) box(ember,s*4.1,.67+j*.13,3.63,.25,.064,.04,0,true)
    box(iron,s*5.64,.38,1.3,1,1.08,4.48)
    box(slot,s*5.14,.66,1.3,.1,.2,4.14)
    for(let j=0;j<4;j++) box(ice,s*5.07,.66,-.26+j*1.04,.06,.05,.88,0,true)
    for(let j=0;j<10;j++) box(steel,s*5.64,.935,-.51+j*.401,.68,.04,.22)
    for(let j=0;j<6;j++) box(steel,s*(.3+j*.56),.88,5.15,.042,.72,.042)
    box(paint,s*1.68,1.24,5.15,3.35,.054,.054)
    box(steel,s*1.68,.93,5.15,3.35,.035,.035)
  }
  build()

  const lift=fixture(platter,metal,light)
  lift.part(new T.CylinderGeometry(1.5,1.59,.14,64).translate(0,.21,0),iron)
  lift.arc(steel,1.31,.29,.12)
  const jaws=[]
  for(const s of [-1,1]) {
    lift.box(slot,0,.39,s*.99,1.19,.27,.47)
    lift.box(steel,0,.45,s*.99,1.28,.12,.51)
    lift.box(ember,0,.41,s*1.25,.42,.03,.03,0,true)
    for(const side of [-1,1]) {
      const x=side*.71, z=s*.96
      const move=lift.carriage(0,()=>{
        lift.box(iron,x,.41,z,.3,.43,.74)
        lift.box(paint,x,.55,z,.317,.14,.76)
        lift.box(slot,x,.66,z,.28,.091,.67)
        lift.box(steel,x,.32,z,.49,.18,.92)
      })
      jaws.push(delta=>move(side*delta))
    }
  }
  lift.build()
  return (opened,release)=>{
    doors[0](-4.04*opened)
    doors[1](4.04*opened)
    for(const jaw of jaws) jaw(.42*release)
  }
}

const distance=Math.hypot(11,4.56)
const overview={x:0,y:1.08,z:0,tilt:Math.atan2(4.56,11),zoom:1,yaw:-1.03}
const departureSeconds=2.35

// The portal, pulsing runway lights and the exhaust light exist only for
// launch. The bay can stay open indefinitely without a sky or plume pass.
function openRunway(scene) {
  const sky=new T.Mesh(new T.PlaneGeometry(52,24),new T.ShaderMaterial({
    vertexShader:`varying vec2 point;
      void main(){
        point=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 point;
      void main(){
        float x=point.x;
        float y=point.y;
        float ridge=-2.+.56*sin(x*1.4)+.25*sin(x*2.6)+.045*sin(x*12.);
        float d=length(point-vec2(3.8,1.65));
        vec3 dust=mix(vec3(1.,.49,.19),vec3(.33,.11,.086),smoothstep(-2.,9.,y));
        dust+=vec3(1.45,.87,.41)*exp(-.42*d)+vec3(1.,.72,.53)*(1.-smoothstep(.74,.78,d));
        dust=mix(vec3(.54,.18,.07),dust,smoothstep(ridge-.03,ridge+.1,y));
        dust*=.57+.43*smoothstep(-4.8,-4.64,y+.65*sin(.6*x)+.21*sin(2.4*x));
        gl_FragColor=vec4(dust,1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.position.set(0,3.45,31)
  sky.rotation.y=Math.PI
  sky.name='departure-horizon'
  const lamps=new T.InstancedMesh(new T.BoxGeometry(.065,.054,.52),
    new T.MeshBasicMaterial({toneMapped:false}),20)
  lamps.name='runway-sequence'
  const matrix=new T.Matrix4(), color=new T.Color()
  for(let i=0;i<20;i++) {
    lamps.setMatrixAt(i,matrix.makeTranslation(i%2?3.55:-3.55,.575,4.45+Math.floor(i/2)*.72))
  }
  const exhaust=new T.PointLight(0x46bbff,0,6)
  scene.add(sky,lamps,exhaust)
  const dawn=new T.Color(0xffc080), cool=new T.Color(0x8bdcff)
  const fog=new T.Color(0x0b2230), haze=new T.Color(0xe99963)
  return {
    light(t,rim,open,ship,power) {
      rim.color.lerpColors(cool,dawn,open)
      rim.intensity=3.7+open*3
      scene.fog.near=13+open*2
      scene.fog.far=25+open*10
      scene.fog.color.lerpColors(fog,haze,open)
      exhaust.position.set(0,ship.y,ship.z-3.35)
      exhaust.intensity=power*28
      for(let i=0;i<20;i++){
        const beat=(1+Math.cos(14*t-Math.floor(i/2)*.93))*.5
        lamps.setColorAt(i,color.setHex(ice).multiplyScalar(.07+.93*beat**4))
      }
      lamps.instanceColor.needsUpdate=true
    },
    dispose(){
      lamps.dispose()
      lamps.material.dispose()
      sky.material.dispose()
    }
  }
}

// Targets are in turntable coordinates. Track the port fittings even while
// the user rotates the ship. In particular the missile rack sits below a wing.
function viewFor(craft,index,part) {
  const centre=craft.root.getObjectByName('canopy').position.x
  const port=craft.root.getObjectByName('bank').children
    .find(o=>o.name==='exhaust' && o.position.x<centre-1).position.x
  const pose=(x,y,z,tilt,zoom,yaw)=>({x,y:craft.root.position.y+y,z,tilt,zoom,yaw})
  switch(part) {
    case 'front':return pose(centre,.19,-1.35,.42,1.85,-.69)
    case 'rear':return pose(0,.28,2.63,.21,1.34,-3.02)
    case 'engine':return pose(port,.19,2.7,.24,2.6,-2.63)
    case 'gyro':return pose(centre,.85,1.22,.73,2.44,-1.97)
    case 'shield':return pose(port,.19,index===3?-1.49:index===4?-1.25:-.76,.31,2.62,-.78)
    case 'missile':return pose(port-.33,-.59,0,.062,2.33,-1.19)
    case 'all':return overview
    default:throw new RangeError('Unknown showroom focus')
  }
}

// Let the host own the frame clock. A renderer can be supplied for headless
// projection and lifetime checks, never a second canvas or animation loop.
export function createShowroom(canvas,renderer=new T.WebGLRenderer({canvas,antialias:true})) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(25,1,.15,50)
  scene.background=new T.Color(0x071721)
  scene.fog=new T.Fog(0x0b2230,13,25)
  const platter=new T.Group()
  scene.add(platter)
  const map=brushedMetal()
  const metal=new T.MeshStandardMaterial({vertexColors:true,map,roughness:.47,metalness:.43})
  const light=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const moveDock=dock(scene,platter,metal,light)
  const kit=createDockKit(scene)
  const key=new T.DirectionalLight(0xfff0da,3.1)
  key.position.set(3,8,-3)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{left:-5,right:5,bottom:-5,top:5,near:.5,far:18})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias=.024
  key.shadow.bias=-.00025
  key.shadow.radius=2
  const rim=new T.DirectionalLight(0x8bdcff,3.7)
  rim.position.set(-3,2,5)
  const fill=new T.PointLight(0xff9b4c,36,7)
  fill.position.set(-4,2,-1)
  scene.add(key,rim,fill,new T.HemisphereLight(0xd3efff,0x50647e,1.55))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap

  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const oldTouchAction=canvas.style.touchAction
  canvas.style.touchAction='pan-y'
  let craft,detail,fittings,index,disposed=false,drag=null,dirty=true
  let modules={}
  const pose={...overview}, aim=new T.Vector3()
  let part='all',transition=null,clock=0,departure=null,auto=false
  let width,height,dpr
  function setModules(next={}) {
    if(disposed || departure) return
    const levels={...next}
    fittings.setModules(levels)
    modules=levels
    dirty=true
  }
  function focus(nextPart='all') {
    if(disposed || departure) return
    const target=viewFor(craft,index,nextPart)
    auto=false
    // Cross the wrap at the shortest angle, including after manual rotation.
    const delta=target.yaw-pose.yaw
    const yaw=pose.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))
    transition={from:{...pose},to:{...target,yaw},started:clock}
    part=nextPart
    dirty=true
  }
  function select(i) {
    if(disposed || departure || index===i) return
    const next=createCraft(i)
    fittings?.dispose()
    detail?.dispose()
    craft?.dispose()
    craft=next
    index=i
    detail=addAirframeDetail(craft,i)
    fittings=createFittings(craft,i)
    fittings.setModules(modules)
    craft.root.position.y=1.115
    platter.add(craft.root)
    if(part!=='all') focus(part)
    dirty=true
  }
  function setAuto(on) {
    auto=!!on && !disposed && !departure && !drag
    return auto
  }
  function rotate(radians) {
    if(disposed || departure || !Number.isFinite(radians)) return
    auto=false
    pose.yaw=(pose.yaw+radians)%tau
    // A manual turn takes over immediately without cancelling the zoom.
    if(transition) transition.from.yaw=transition.to.yaw=pose.yaw
    dirty=true
  }
  function down(e) {
    if(departure || e.button!==0 || drag) return
    auto=false
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX}
  }
  function move(e) {
    if(e.pointerId!==drag?.id) return
    rotate((e.clientX-drag.x)*tau/Math.max(1,canvas.clientWidth))
    drag.x=e.clientX
  }
  function up(e) {
    if(e.pointerId!==drag?.id) return
    drag=null
    if(canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
  }
  const input={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up,
    webglcontextrestored:()=>{dirty=true}}
  for(const [name,fn] of Object.entries(input)) canvas.addEventListener(name,fn)
  select(0)

  function depart() {
    auto=false
    if(disposed || reduced?.matches) return 0
    if(!departure) {
      if(drag) up({pointerId:drag.id})
      const yaw=platter.rotation.y
      const turn=Math.PI-yaw
      const delta=Math.atan2(Math.sin(turn),Math.cos(turn))
      transition=null
      departure={started:clock,yaw,delta,from:{...pose},runway:openRunway(scene),exit:createBerthExit(scene)}
    }
    return Math.max(0,departureSeconds-(clock-departure.started))
  }
  function launchFrame(time) {
    const {started,yaw,delta,from,runway}=departure
    const t=T.MathUtils.clamp(time-started,0,departureSeconds)
    const ease=(a,b)=>T.MathUtils.smoothstep(t,a,b)
    const turn=ease(0,.65), rise=ease(.44,1.12), open=ease(.25,1.05)
    const travel=Math.max(0,t-1.06)
    const z=9.4*travel**2, y=1.115+1.55*rise+.004*z*z
    const power=.26*ease(.75,1.06)+.74*ease(1.06,1.44)
    moveDock(open,ease(.17,.48))
    platter.rotation.y=yaw+turn*delta
    craft.root.position.set(0,y,-z)
    craft.root.rotation.x=Math.atan(.008*z)
    const engines={speed:320*power,boosting:t>=1.44}
    craft.update(engines)
    detail.update(engines,t)
    runway.light(t,rim,open,{y,z},power)

    // Ease out of the current inspection pose, then leave the camera
    // behind the departing ship so the open door keeps a stable silhouette.
    aim.set(from.x,from.y,from.z).applyQuaternion(platter.quaternion)
    camera.position.set(0,distance*Math.sin(from.tilt),-distance*Math.cos(from.tilt)).add(aim)
    const move=ease(0,.69)
    camera.position.lerp(new T.Vector3(0,4.84-.95*rise,-11.25+.57*z),move)
    aim.lerp(new T.Vector3(0,y+.11,z),move)
    camera.lookAt(aim)
    camera.zoom=T.MathUtils.lerp(from.zoom,.88,move)*Math.min(1,camera.aspect/1.85)
    camera.updateProjectionMatrix()
    departure.exit.update(t,craft,camera)
    renderer.render(scene,camera)
  }
  function update(time=0) {
    if(disposed) return
    const dt=T.MathUtils.clamp(time-clock,0,1)
    clock=time
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w || !h) return
    const scale=Math.min(globalThis.devicePixelRatio||1,w<640?1.25:1.5,Math.sqrt(1800000/(w*h)))
    if(w!==width || h!==height || dpr!==scale) {
      width=w; height=h; dpr=scale
      camera.aspect=w/h
      renderer.setPixelRatio(dpr)
      renderer.setSize(w,h,false)
      dirty=true
    }
    kit.update(time)
    if(departure) return launchFrame(time)
    if(transition) {
      const {from,to,started}=transition
      const t=reduced?.matches?1:T.MathUtils.smoothstep(time-started,0,.62)
      for(const key in pose) pose[key]=T.MathUtils.lerp(from[key],to[key],t)
      if(t===1) transition=null
      dirty=true
    } else if(auto) pose.yaw=(pose.yaw+dt*tau/18)%tau
    if(!dirty && platter.rotation.y===pose.yaw) return
    platter.rotation.y=pose.yaw
    aim.set(pose.x,pose.y,pose.z).applyQuaternion(platter.quaternion)
    camera.position.set(0,distance*Math.sin(pose.tilt),-distance*Math.cos(pose.tilt)).add(aim)
    camera.lookAt(aim)
    camera.zoom=pose.zoom*Math.min(1,camera.aspect/1.85)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    dirty=false
  }
  function dispose() {
    if(disposed) return
    disposed=true
    auto=false
    if(drag) up({pointerId:drag.id})
    for(const [name,fn] of Object.entries(input)) canvas.removeEventListener(name,fn)
    canvas.style.touchAction=oldTouchAction
    departure?.exit.dispose()
    departure?.runway.dispose()
    kit.dispose()
    fittings.dispose()
    detail.dispose()
    craft.dispose()
    scene.traverse(o=>o.geometry?.dispose())
    map.dispose()
    metal.dispose()
    light.dispose()
    key.shadow.dispose()
    renderer.dispose()
  }
  return {select,setModules,focus,rotate,setAuto,get auto(){return auto},depart,update,dispose}
}
