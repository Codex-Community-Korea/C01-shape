import * as T from 'three'
import {createFittings} from '../pilot/fittings.mjs'
import {createWorld} from './world.mjs'
import {createCreature} from './creatures.mjs'
import {createObstacle} from './obstacles.mjs'
import {createHUD} from './hud.mjs'
import {createReentry} from './reentry.mjs'
import {createLight} from './light.mjs'
import {createLaser} from './laser.mjs'

const {min,max,sin,cos,PI,abs}=Math
const V=T.Vector3
const obstacle=new Set(['rock','ice','gate','exit','heart'])
const axis=new V(0,0,1)
const vec=new V()
const dummy=new T.Object3D()

// An embedded game may supply its own model or own the equipment mount.
function freeFittings(craft,index) {
  const root=craft.root,bank=root.getObjectByName('bank')
  if(!Number.isInteger(index)||index<0||index>5||root.getObjectByName('fittings')||
    bank?.parent!==root||!bank.children.some(o=>o.name==='canopy')||
    bank.children.filter(o=>o.name==='exhaust').length!==4)return null
  return createFittings(craft,index)
}

// A small number of dynamic batches handle projectiles, sparks and tells.
// Simulation objects have no renderer state and are safe to replay headlessly.
function batch(scene,shape,opacity=1) {
  const mat=new T.MeshBasicMaterial({transparent:opacity<1,opacity,depthWrite:opacity===1,
    blending:opacity<1?T.AdditiveBlending:T.NormalBlending})
  const mesh=new T.InstancedMesh(shape,mat,620)
  mesh.count=0
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  const c=new T.Color()
  function point(x,y,z,width,length,color,dx=0,dy=0,dz=1) {
    if(mesh.count>=620)return
    dummy.position.set(x,y,z)
    dummy.scale.set(width,width,length)
    dummy.quaternion.setFromUnitVectors(axis,vec.set(dx,dy,dz).normalize())
    dummy.updateMatrix()
    mesh.setColorAt(mesh.count,c.setHex(color))
    mesh.setMatrixAt(mesh.count++,dummy.matrix)
  }
  return {mesh,point,flush(){
    mesh.instanceMatrix.needsUpdate=true
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
  }}
}
function shield(scene){
  const group=new T.Group()
  const glass=new T.MeshBasicMaterial({color:0x8751fe,side:T.DoubleSide,transparent:true,opacity:.53,depthWrite:false})
  const edge=new T.MeshBasicMaterial({color:0xffb5fa,side:T.DoubleSide})
  for(const a of [0,PI]){
    for(const [r1,r2,m] of [[.23,4.4,glass],[4.39,4.47,edge],[3.8,3.84,edge]]){
      group.add(new T.Mesh(new T.RingGeometry(r1,r2,42,1,a+.86,PI-1.72),m))
    }
  }
  scene.add(group)
  return group
}
export function createView(root,g,createCraft,low){
  const scene=new T.Scene()
  const renderer=new T.WebGLRenderer({alpha:false,antialias:!low,powerPreference:'high-performance'})
  const canvas=renderer.domElement
  root.append(canvas)
  const camera=new T.PerspectiveCamera(44,1,.18,950)
  scene.add(new T.HemisphereLight(0xe4edff,0xf5ae9c,1.65))
  const key=new T.DirectionalLight(0xffebd4,3.25)
  key.position.set(-6,9,4)
  const rim=new T.DirectionalLight(0x93cfff,2.45)
  rim.position.set(5,3,-8)
  scene.add(key,rim)
  const world=createWorld(scene, {ground:g.ground,landing:g.landing})
  const reentry=createReentry(scene)
  const corridor=scene.getObjectByName('Return corridor')
  let current=g.ship.index,craft=createCraft(current)
  let fittings=freeFittings(craft,current)
  scene.add(craft.root)
  const hud=createHUD(root,g,camera)
  const models=new Map()
  const sparks=[]
  const shaft=new T.BoxGeometry(1,1,1)
  const solid=batch(scene,shaft)
  const aura=batch(scene,shaft,.32)
  const ball=batch(scene,new T.IcosahedronGeometry(1,1))
  const shieldFan=shield(scene)
  const light=createLight(scene)
  const laser=createLaser(scene)
  let engines=[]
  function exhaust(){
    engines=[]
    craft.root.traverse(o=>{if(o.name==='exhaust')engines.push(o)})
  }
  exhaust()
  const streaks=Array.from({length:low?42:105},(_,i)=>{
    const a=i*2.4,r=10+(i*17.295)%14
    return [r*cos(a),r*sin(a),i*23.39%99]
  })
  function effect(type,p){
    light.burst(type,p)
    if(type==='reset'){sparks.length=0;return}
    if(!p)return
    const big=type==='break'||type==='loss'
    const tint=type==='shield'?0x71faff:type==='hit'?0xffefd5:0xff812a
    const n=big?95:type==='hit'?4:30
    for(let i=0;i<n;i++){
      const a=i*2.4,z=sin(i*17.89),r=(1+(i*27.6)%8)*(big?2.7:1)
      sparks.push({...p,vx:r*cos(a),vy:r*sin(a),vz:r*z,life:(big?1:.42)*(.42+.56*abs(z)),
        color:i%4===0?0xfff4b3:tint})
    }
  }
  function projectiles(dt){
    solid.mesh.count=aura.mesh.count=ball.mesh.count=0
    if(g.nova){
      const size=min(1,g.nova*5)
      solid.point(g.ship.x,g.ship.y,-51,.64*size,100,0xfaffff)
      aura.point(g.ship.x,g.ship.y,-51,1.75*size,100,0x2bdcff)
      for(let i=0;i<64;i++){
        const a=i*.55-g.t*29
        solid.point(g.ship.x+cos(a)*1.38*size,g.ship.y+sin(a)*1.38*size,-1-i*1.4,
          .1,1.7,0x5dffff,-sin(a)*.7,cos(a)*.7,-1.4)
      }
    }
    for(const [x,y,u] of streaks){
      const z=-92+(u+g.elapsed*33)%99
      aura.point(x,y,z,.028,g.dash?11:2.1,0xa4dfff)
    }
    for(const b of g.bolts){
      const tint=b.spread?0xffba40:0x19faff
      solid.point(b.x,b.y,b.z,.105,2.15,0xe4fffa,b.vx,b.vy,b.vz)
      aura.point(b.x,b.y,b.z,.32,2.55,tint,b.vx,b.vy,b.vz)
    }
    for(const b of g.missiles){
      solid.point(b.x,b.y,b.z,.34,2.4,0xffed88,b.vx,b.vy,b.vz)
      aura.point(b.x,b.y,b.z+2,.54,6,0xff8a00,b.vx,b.vy,b.vz)
    }
    for(const b of g.dangers){
      if(b.warn>0){
        const dx=b.dx-b.x,dy=b.dy-b.y,dz=-b.z
        solid.point(b.x+dx*.5,b.y+dy*.5,b.z*.5,.032,Math.hypot(dx,dy,dz),0xff516d,dx,dy,dz)
        continue
      }
      ball.point(b.x,b.y,b.z,.46,.65,0xff3154,b.vx,b.vy,b.vz)
      ball.point(b.x,b.y,b.z+.42,.29,.32,0xffedb8,b.vx,b.vy,b.vz)
      aura.point(b.x,b.y,b.z-.55,.68,2.6,0xff1535,b.vx,b.vy,b.vz)
    }
    for(let i=sparks.length-1;i>=0;i--){
      const p=sparks[i]
      p.life-=dt
      if(p.life<=0){sparks.splice(i,1);continue}
      p.x+=dt*p.vx;p.y+=dt*p.vy;p.z+=dt*p.vz
      solid.point(p.x,p.y,p.z,min(.13,p.life*.58),p.life*1.6,p.color,p.vx,p.vy,p.vz)
    }
    solid.flush();aura.flush();ball.flush()
  }
  function sync(){
    const alive=new Set(g.enemies)
    for(const [e,m] of models)if(!alive.has(e)){
      m.root.removeFromParent()
      m.dispose()
      models.delete(e)
    }
    for(const e of alive){
      const rock=obstacle.has(e.kind)
      if(!models.has(e)){
        const next=rock?createObstacle(e.kind):createCreature(e.kind,g.chapter,!!e.armored)
        if(['ice','rock'].includes(e.kind))next.root.scale.setScalar(e.radius)
        scene.add(next.root)
        models.set(e,next)
      }
      const m=models.get(e)
      m.root.position.set(e.x,e.y,e.z)
      if(rock)m.update(e.age,e.max?e.hp/e.max:1,e.flash/.11)
      else m.update(e.age,min(1,e.charge*2),g.phase,e.flash/.11)
      if(e.kind==='ice')m.root.quaternion.setFromUnitVectors(axis,vec.set(e.vx||0,e.vy||0,e.vz).normalize())
    }
    shieldFan.visible=g.chapter===3&&g.phase===2
    if(shieldFan.visible){
      shieldFan.position.set(g.boss.x,g.boss.y,g.boss.z+4)
      shieldFan.rotation.z=g.boss.rotation
    }
  }
  let width,height,z=18
  function draw(dt,time){
    if(current!==g.ship.index){
      fittings?.dispose()
      craft.dispose()
      current=g.ship.index
      craft=createCraft(current)
      fittings=freeFittings(craft,current)
      exhaust()
      scene.add(craft.root)
    }
    fittings?.setModules({...g.ship.modules,barrier:g.barrier,
      weapon:g.weapon===3?'laser':g.weapon===1?'scatter':'guided'})
    const w=root.clientWidth,h=root.clientHeight
    if(w<1||h<1)return
    if(width!==w||height!==h){
      width=w;height=h
      const ratio=min(devicePixelRatio,Math.sqrt((low?850000:2080000)/(w*h)))
      renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false)
      camera.aspect=w/h
      z=max(18,21/camera.aspect)
      camera.updateProjectionMatrix()
    }
    const landing=g.mode==='ending'?g.clock:g.mode==='complete'?6:-1
    const ready=g.mode==='ready'
    const p=g.ship
    const bob=sin(time*1.35)
    const shake=g.mode==='play'?g.shock*.42:0
    const descent=landing<0?0:T.MathUtils.smoothstep(landing,.25,5.15)
    const py=p.y*(1-descent)
    camera.position.set(ready?0:p.x*.64+shake*cos(g.t*140),ready?z*.235:
      py*.63+z*.222+shake*sin(g.t*102)-descent*3.1,z+(g.dash||0)*5)
    camera.rotation.set(-.092,0,0)
    camera.updateMatrixWorld()
    craft.root.position.set(ready?(camera.aspect>1?3.45:0):p.x,ready?.62+bob*.16:
      py-3.4*descent,ready?1.7:0)
    craft.root.scale.setScalar(ready?1.2:.61)
    craft.root.rotation.set(ready?.08:.008*g.vy*(1-descent),ready?-.52+sin(time*.48)*.18:-g.vx*.006*(1-descent),0)
    craft.update({speed:landing<0?270:275*(1-descent),boosting:!!g.dash,
      bank:ready?-.26:T.MathUtils.clamp(-g.vx*.025,-.67,.67)*(1-descent)})
    world.update(camera,ready?0:g.chapter,ready?.5+.3*sin(time*.16):g.t,ready?time:g.elapsed+max(0,landing),landing,low)
    if(corridor)corridor.visible=!(g.chapter===7&&landing<0)
    reentry.update(g)
    sync()
    projectiles(dt)
    laser.update(g,dt)
    light.update(g,engines,dt,landing)
    renderer.render(scene,camera)
    hud.draw(time)
  }
  function dispose(){
    for(const m of models.values()){m.root.removeFromParent();m.dispose()}
    fittings?.dispose()
    craft.dispose();world.dispose();reentry.dispose();laser.dispose();hud.dispose()
    scene.traverse(o=>{
      o.geometry?.dispose()
      if(o.material)for(const m of [o.material].flat())m.dispose()
      if(o.isInstancedMesh)o.dispose()
    })
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }
  return {draw,effect,dispose,actionAt:hud.actionAt}
}
