import {
  BufferGeometry, Euler, Float32BufferAttribute, LineBasicMaterial, LineSegments, PointLight, Vector3
} from 'three'
import {delta,random,wrap} from '../planet/terrain.mjs'
import {campSites} from './camp.mjs'

// Distances are in metres. Both ends of each shot are relative to the local
// terrain, so the window and greenhouse stay framed when the ground changes.
const house=campSites('escape').find(site=>site.kind==='house')
const shots={
  //         eye x,z,h       subject x,z,h        field   track
  dawn:    [161,166,10,      149,140,2.8,           46,    5.4],
  rain:    [135,155,5.6,     150,141,1.7,           48,    3.4],
  window:  [house.x-1,house.z+5.8,1.54,  house.x,house.z+2.3,1.72,38,.86],
  garden:  [144,139.4,2.24,  147.12,136,.97,        41,     .91],
  harvest: [150.7,138,1.48,  147.15,136,.89,        39,     .8],
  aurora:  [143,50,2.3,      141,26,10.35,          61,    4.5]
}
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const smooth=t=>t*t*(3-2*t)
// Preserve the short-axis angle on portrait screens. Otherwise a dome that
// fits comfortably in a landscape shot loses both sides when filmed upright.
const framing=(aspect,fov)=>aspect>=1?fov:
  Math.min(94,360/Math.PI*Math.atan(Math.tan(fov*Math.PI/360)/aspect))

// A local shower uses a single line batch. It exists only while filming rain.
function shower(scene,ground){
  const rng=random(ground.seed+69)
  const drops=Array.from({length:1152},()=>{
    const x=131+36*rng(),z=127+33*rng()
    return [x,ground.height(x,z),z,rng()*14,9+rng()*4,.16+.26*rng()]
  })
  const trail=new Float32BufferAttribute(new Float32Array(drops.length*6),3)
  const mesh=new LineSegments(new BufferGeometry().setAttribute('position',trail),
    new LineBasicMaterial({color:0xbeddf5,transparent:true,opacity:.4,depthWrite:false}))
  mesh.frustumCulled=false
  scene.add(mesh)
  return {
    update(t){
      let i=0
      for(const [x,floor,z,phase,speed,length] of drops){
        const height=((phase-speed*t)%14+14)%14
        const east=x-.16*height
        trail.setXYZ(i++,east,floor+height,z)
        trail.setXYZ(i++,east-.16*length,floor+height+length,z)
      }
      trail.needsUpdate=true
    },
    dispose(){mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose()}
  }
}

export function createDirector(camera,ground,canvas,scene){
  const eye=new Vector3(),target=new Vector3(),velocity=new Vector3(),direction=new Vector3()
  const turns=new Euler(0,0,0,'YXZ')
  const anchor={x:0,y:0,z:0,heading:0,speed:0,grounded:true}
  let saved,mode,shot,elapsed,still,cut,rain,fill
  let yaw,pitch,fov,lens
  function project(fov,zoom=1){
    if(fov===camera.fov&&zoom===camera.zoom)return
    camera.fov=fov
    camera.zoom=zoom
    camera.updateProjectionMatrix()
  }
  function stop(){
    if(!saved)return false
    canvas?.removeEventListener('wheel',wheel)
    canvas?.removeEventListener('pointerdown',skip)
    rain?.dispose()
    fill?.removeFromParent()
    rain=fill=null
    camera.position.copy(saved.position)
    camera.quaternion.copy(saved.rotation)
    project(saved.fov,saved.zoom)
    camera.updateMatrixWorld()
    mode=shot=saved=null
    return false
  }
  function skip(e){if(e.button===0&&e.isPrimary!==false)cut=true}
  function wheel(e){
    if(e.ctrlKey||e.metaKey)return
    e.preventDefault()
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1)
    lens=clamp(lens*Math.exp(clamp(pixels,-400,400)*.0014),16,92)
  }
  function start(config,player){
    stop()
    if(!config?.film)return false
    still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false
    shot=config.id==='escape'&&Object.hasOwn(shots,config.shot)?config.shot:null
    mode=config.shot==='free'?'free':shot?'preset':'overview'
    if(mode==='overview'&&(still||config.id==='egress')){mode=null;return false}
    saved={position:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,zoom:camera.zoom}
    elapsed=0
    cut=false
    velocity.set(0,0,0)
    const p=player??saved.position
    target.set(p.x,ground.height(p.x,p.z)+1.25,p.z)
    if(mode==='free'){
      eye.copy(camera.position)
      eye.set(wrap(eye.x),eye.y,wrap(eye.z))
      eye.y=Math.max(eye.y,ground.height(eye.x,eye.z)+.42)
      camera.getWorldDirection(direction)
      yaw=Math.atan2(direction.x,-direction.z)
      pitch=Math.asin(clamp(direction.y,-1,1))
      lens=fov=clamp(camera.getEffectiveFOV(),16,92)
      canvas?.addEventListener('wheel',wheel,{passive:false})
    }else{
      canvas?.addEventListener('pointerdown',skip)
      if(scene&&shot==='rain')rain=shower(scene,ground)
      if(scene&&(shot==='harvest'||shot==='window')){
        const garden=shot==='harvest'
        fill=new PointLight(garden?0xffc67b:0xffaf66,garden?4:2.6,5)
        const x=garden?147.8:house.x,z=garden?136.8:house.z+2.9
        fill.position.set(x,ground.height(x,z)+1.65,z)
        scene.add(fill)
      }
    }
    render()
    return true
  }
  function move(input,dt){
    const pressed=code=>Number(input.held?.has(code)||input.pressed?.has(code)||false)
    const sensitivity=2*Math.tan(fov*Math.PI/360)/Math.max(180,canvas?.clientHeight||720)
    yaw+=(input.dx||0)*sensitivity
    pitch=clamp(pitch-(input.dy||0)*sensitivity,-1.56,1.56)
    const x=input.x??pressed('KeyD')-pressed('KeyA')
    const z=input.z??pressed('KeyW')-pressed('KeyS')
    const y=pressed('KeyE')-pressed('KeyQ')
    const speed=pressed('Space')?1.1:input.boost||pressed('ShiftLeft')||pressed('ShiftRight')?34:8
    const scale=speed/Math.max(1,Math.hypot(x,y,z))
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    direction.set(x*cos+z*sin,y,x*sin-z*cos).multiplyScalar(scale)
    // Integrate a damped velocity analytically for the same travel at 30/60/120 Hz.
    const gain=1-Math.exp(-12*dt)
    eye.addScaledVector(velocity,gain/12).addScaledVector(direction,dt-gain/12)
    velocity.lerp(direction,gain)
    eye.x=wrap(eye.x)
    eye.z=wrap(eye.z)
    const floor=ground.height(eye.x,eye.z)+.42
    if(eye.y<floor&&velocity.y<0||eye.y>110&&velocity.y>0)velocity.y=0
    eye.y=clamp(eye.y,floor,110)
    fov+=(lens-fov)*gain
    if(Math.abs(fov-lens)<.001)fov=lens
  }
  function step(input={},dt=1/60){
    if(!saved)return false
    if(input.paused||!(dt>0))return true
    dt=Math.min(.25,dt)
    elapsed+=dt
    if(mode==='free')move(input,dt)
    else if(cut||input.x||input.z||input.boost||mode==='overview'&&elapsed>=9||
      ['KeyW','KeyA','KeyS','KeyD','KeyF','KeyR','Space'].some(k=>input.pressed?.has(k)))return stop()
    return true
  }
  function panorama(){
    const [x,z,h,tx,tz,th,field,width]=shots[shot]
    const slide=still?0:Math.sin(elapsed*.22)*width*Math.min(1,camera.aspect)
    const distance=Math.hypot(x-tx,z-tz)
    eye.set(x+slide*(z-tz)/distance,ground.height(x,z)+h,z-slide*(x-tx)/distance)
    eye.y=Math.max(eye.y,ground.height(eye.x,eye.z)+.45)
    camera.position.copy(eye)
    camera.lookAt(tx,ground.height(tx,tz)+th,tz)
    project(framing(camera.aspect,field))
    rain?.update(still?0:elapsed)
  }
  function overview(){
    // Finish with exactly the live chase pose, including its heading and zoom.
    const t=smooth(elapsed/9),u=1-t
    const home=saved.position
    const dx=delta(122-home.x),dz=delta(164-home.z)
    eye.set(home.x+u*dx,home.y+16*u,home.z+u*dz)
    eye.y=Math.max(eye.y,ground.height(eye.x,eye.z)+.42)
    camera.position.copy(eye)
    camera.lookAt(target.x+12*u,target.y+u,target.z-4*u)
    camera.quaternion.slerp(saved.rotation,t*t)
    project(framing(camera.aspect,49)*u+saved.fov*t,1+(saved.zoom-1)*t)
  }
  function render(){
    if(!saved)return
    if(mode==='free'){
      camera.position.copy(eye)
      camera.quaternion.setFromEuler(turns.set(pitch,-yaw,0))
      project(fov)
    }else if(mode==='preset')panorama()
    else overview()
    camera.updateMatrixWorld()
    camera.getWorldDirection(direction)
    anchor.x=eye.x
    anchor.z=eye.z
    anchor.y=ground.height(eye.x,eye.z)
    anchor.heading=Math.atan2(direction.x,-direction.z)
    anchor.speed=velocity.length()
  }
  return {start,step,render,stop,reset:stop,
    get active(){return !!saved},get free(){return mode==='free'},
    get anchor(){return saved?anchor:null},
    // The dust is densest at ground level. Lose it on high downward shots
    // without exposing the tile boundary when looking at the horizon.
    get density(){
      if(mode!=='free')return .016
      const down=smooth(clamp((-Math.sin(pitch)-.18)/.6,0,1))
      return .016/(1+down*.018*Math.max(0,eye.y-anchor.y-9))
    }}
}
