import * as T from 'three'
import { loadHull, raster } from '../fleet.js'
import { makeFracture } from '../fracture.js'
import { lostMotor } from '../damage.mjs'
import { plume, jetColors } from '../exhaust.js'
import { makeImpacts } from '../impacts.js'
import { orbitSize } from '../render-budget.mjs'
import { RenderBudget } from '../../core/render-budget.js'
import { studioMap } from '../studio-map.js'
import { bin } from '../binary.js'
import jets from '../engines.json'
import { makeLandscape } from './visuals-land.js'
import { makeSky } from './visuals-sky.js'
import { createEarthArrival, ARRIVAL_TIME } from '../earth-arrival.js'

const { PI, exp, sin, min, max } = Math
const { smoothstep, damp, clamp } = T.MathUtils
const V = (...p) => new T.Vector3(...p)

function spareHull(index) {
  const group = new T.Group()
  const part = (geometry, color, x,y,z) => {
    const m = new T.Mesh(geometry, new T.MeshStandardMaterial({color,metalness:.47,roughness:.38}))
    m.position.set(x,y,z)
    group.add(m)
    return m
  }
  part(new T.CylinderGeometry(.36,1,7,8).rotateX(-PI/2),0xc3c7ce,0,0,0)
  part(new T.SphereGeometry(.7,12,8),0x143355,0,.36,-1.4).scale.z=2
  for(const s of [-1,1]){
    part(new T.BoxGeometry(4,.32,2),0xe4802c,s*1.85,0,1.44).rotation.y=-s*.36
    part(new T.BoxGeometry(.22,1.1,1.55),0x424858,s*2.7,.48,2.43).rotation.z=-s*.3
  }
  for(const [x,y,z,r] of jets[index]) part(new T.CylinderGeometry(r,r*1.12,2.4,12).rotateX(PI/2),0x243449,x,y,z-1.2)
  return group
}

function haloTexture() {
  return raster(96,96,ctx => {
    const glow=ctx.createRadialGradient(48,48,0,48,48,48)
    for (const [r,a] of [[0,1],[.16,.61],[.35,.19],[1,0]]) {
      glow.addColorStop(r,'rgba(255,255,255,'+a+')')
    }
    ctx.fillStyle=glow
    ctx.fillRect(0,0,96,96)
  })
}

function flare(root,map,color,size) {
  const glow = new T.Sprite(new T.SpriteMaterial({
    map,color,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
  }))
  glow.scale.setScalar(size)
  root.add(glow)
  return glow
}

function propulsion(rig,index,map) {
  const motors = jets[index].map(([x,y,z,r]) => {
    const root = new T.Group()
    root.position.set(x,y,z)
    rig.add(root)
    plume(root,r,jetColors[index])
    const light = flare(root,map,0x6dcfff,6*r)
    light.position.z = .66*r
    return {root,light}
  })
  const barrier = new T.Mesh(new T.SphereGeometry(1,26,15),new T.MeshBasicMaterial({
    color:0x65edff,wireframe:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  barrier.scale.set(4.9,2.3,5.6)
  rig.add(barrier)
  return (g,drive) => {
    const flicker = .96+.04*sin(g.t*39)
    for (const {root,light} of motors) {
      const thrust=drive*flicker*(1-.83*g.damage.engine)
      root.visible = thrust>.04 && !lostMotor(g,root.position.x) && g.damage.hull<1
      root.scale.z=thrust
      root.userData.drive.clock.value=g.t
      root.userData.drive.power.value=thrust
      light.material.opacity=min(1,thrust*.75)
    }
    barrier.visible = g.protection>0 && g.phase==='play'
    barrier.material.opacity = min(.22,g.protection)*(.8+.2*sin(g.t*32))
  }
}

function feedback(art,g,map) {
  const impacts = makeImpacts(art,g)
  const flashes = Array.from({length:8},() => {
    const lamp = flare(art,map,0xffffff,1)
    lamp.visible=false
    return lamp
  })
  let cursor=0, victoryTime=0
  function burst(pos,color=0x43e8ff,r=1) {
    const lamp=flashes[cursor++%flashes.length]
    lamp.visible=true
    lamp.position.copy(pos)
    lamp.scale.setScalar(8*r)
    lamp.material.opacity=1
    lamp.material.color.set(color)
    const c=lamp.material.color
    impacts.hit(pos,V(0,0,1),min(180,60+r*18),c.b>c.r?'ice':'rock',V(0,0,-3))
  }
  return {
    burst,
    reset() {
      impacts.reset()
      for (const lamp of flashes) lamp.visible=false
      cursor=victoryTime=0
    },
    update(dt) {
      if(g.phase==='victory' && g.stage===1){
        // Slow the final crystal burst for two seconds on the cinematic
        // clock. Camera motion begins only after the delayed detonation.
        if(victoryTime<2 && g.phaseTime>=2 && cursor){
          const origin=flashes[(cursor-1)%flashes.length].position
          burst(origin,0xff8ecf,12)
        }
        if(g.phaseTime<2) dt=max(0,g.phaseTime-victoryTime)*.18
        victoryTime=g.phaseTime
      } else victoryTime=0
      impacts.update(dt)
      for (const lamp of flashes) {
        if (!lamp.visible) continue
        lamp.material.opacity*=exp(-dt*10)
        lamp.visible=lamp.material.opacity>.025
      }
    }
  }
}

// Thin peripheral streaks make the difference between a comet's wake and a
// gravity assist readable even when the steering target is stationary.
function drift(art,random) {
  const count=120, vertices=new Float32Array(count*6)
  const dust=Array.from({length:count},() => {
    const x=(random()<.5 ? -1 : 1)*(15+random()*30)
    return {x,y:random()*40-20,z:random()*120}
  })
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({
    color:0xafdfff,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  lines.frustumCulled=false
  art.add(lines)
  return (g,dt,drive) => {
    lines.visible=g.phase==='play' && (g.stage===2 || g.t>100 || g.boost)
    if (!lines.visible) return
    lines.material.opacity=.09+.08*drive
    for(let i=0; i<count; i++) {
      const p=dust[i]
      p.z=(p.z+dt*31*drive)%120
      position.setXYZ(i*2,p.x,p.y,p.z-100)
      position.setXYZ(i*2+1,p.x,p.y,p.z-100+1.7*drive*drive)
    }
    position.needsUpdate=true
  }
}

export function stageContext({renderTier,settings}) {
  // MSAA cannot be turned off later if the device struggles. Reserve it
  // for explicit quality choices and the fastest automatic profile.
  const antialias=renderTier!=='low' && (settings?.quality!=='auto' || renderTier==='high')
  return {powerPreference:'high-performance',alpha:false,antialias}
}

// Direct stage links skip the surface renderer. Sample this context locally
// and never change the suspended campaign's profile or the separate HUD.
export function stageSizing(renderer,{renderTier,renderScale=1,settings}) {
  const budget=settings?.quality==='auto' ? new RenderBudget(globalThis.navigator) : null
  budget?.configureRenderer(renderer)
  const limit=renderer.capabilities.maxTextureSize
  let width,height,ratio
  return (w,h,dpr,now,playing)=>{
    const resized=w!==width || h!==height || dpr!==ratio
    if(resized || !playing)budget?.reset()
    const adjusted=playing && budget?.frame(now)
    if(!resized && !adjusted)return null
    width=w
    height=h
    ratio=dpr
    const tier=renderTier==='low' || budget?.tier==='low' ? 'low':'medium'
    // Retain the 1080p ceiling. Avoid supersampling on automatic medium.
    const cap=budget && renderTier!=='high' ? 1 : 1.5
    // Scales are relative to their tier. A medium 0.87 step must not
    // shrink an inherited low 1.0 cap as frame times recover.
    const scale=min(renderTier===tier ? renderScale:1,budget?.tier===tier ? budget.scale:1)
    return orbitSize(w,h,min(dpr,cap),tier,scale,limit)
  }
}

// Independent renderer: never resize, clear, or dispose the suspended
// campaign's drawing buffer or any ground alien's shared model resources.
export async function createView(root,g,state={}) {
  const index=g.shipIndex??0
  let seed = 4212
  const random = () => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34,1,.2,1070)
  const art = new T.Group(), rig = new T.Group()
  const model = await loadHull(index).catch(() => spareHull(index))
  scene.add(art)
  art.add(rig)
  rig.add(model)
  // Retain the unmodified hull hierarchy before adding fracture cuts,
  // exhaust sprites and the combat shield. The stage still owns its assets.
  const arrivalRig=rig.clone()
  scene.environment=studioMap(bin('studio'))
  scene.environmentIntensity=.47
  const sun = new T.DirectionalLight(0xffe5ce,4.1)
  const fill = new T.DirectionalLight(0x93caff,1.7)
  const skyLight = new T.HemisphereLight(0xd6dfff,0xcc846d,.83)
  sun.position.set(-7,7,-4)
  fill.position.set(4,2,3)
  art.add(sun,fill,skyLight)
  scene.fog = new T.FogExp2(0xf1a486,.008)
  const dusk = new T.Color(0xee9e76), dark = new T.Color(0x111631)
  const halo = haloTexture()
  const fracture = makeFracture(art,g,model,rig,index)
  const thrust = propulsion(rig,index,halo)
  const fx = feedback(art,g,halo)
  const landscape = makeLandscape(art,random)
  const sky = makeSky(art,random)
  const streaks = drift(art,random)
  const renderer = new T.WebGLRenderer(stageContext(state))
  const sizeFor = stageSizing(renderer,state)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.06
  const canvas=renderer.domElement
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block'
  let z=31,heading=0,bank=0,pitch=0
  let lastPhase, lastTime=-1, lastStage, movie
  function resize(playing=false){
    const w=root.clientWidth||innerWidth,h=root.clientHeight||innerHeight
    const size=sizeFor(w,h,devicePixelRatio,performance.now(),playing)
    if (!size) return
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    z=max(31,44/camera.aspect)
    if (canvas.width!==size.w || canvas.height!==size.h) renderer.setSize(size.w,size.h,false)
  }
  function chase(dt,orbit) {
    const alpha=1-exp(-dt*8)
    const dx = .54*g.p.x
    const dy = .61*g.p.y + z*.223
    const roll = clamp(-g.v.x*.017,-.43,.43)
    bank=damp(bank,roll,7,dt)
    pitch=damp(pitch,clamp(g.v.y*.009,-.21,.21),7,dt)
    rig.position.copy(g.p)
    rig.rotation.set(pitch,bank*.24,bank)
    const width = min(z*.267*camera.aspect,17.25)
    // Allow for a banking TALON's wing tips and OFFSET's tail at peak pitch,
    // even when the ship dashes ahead of the camera on a slow frame.
    heading=clamp(heading+(dx-heading)*alpha, g.p.x-width+5.75, g.p.x+width-5.75)
    camera.position.set(heading,clamp(camera.position.y+(dy-camera.position.y)*alpha,
      g.p.y+z*.045,g.p.y+z*.265),z)
    camera.rotation.set(-.105,0,0)
    if (orbit>0) {
      const focus=V(heading,dy-z*.105,0)
      camera.position.sub(focus).applyAxisAngle(T.Object3D.DEFAULT_UP,orbit).add(focus)
      camera.lookAt(focus)
    }
    camera.updateMatrixWorld()
  }
  function render(dt=0) {
    resize(dt>0 && !g.paused && g.phase==='play')
    if(g.phase==='ending'||g.phase==='complete'){
      movie??=createEarthArrival(arrivalRig,index)
      movie.render(renderer,g.phase==='complete'?ARRIVAL_TIME:g.phaseTime,camera.aspect)
      return
    }
    const orbit = g.phase==='victory' ? 2*PI*smoothstep(g.phaseTime,2,6) : 0
    if (g.stage!==lastStage || g.t<lastTime || (lastPhase==='lost' && g.phase==='play')) {
      fracture.reset()
      camera.position.y=.61*g.p.y+z*.223
      heading=.54*g.p.x
    }
    lastPhase=g.phase
    lastStage=g.stage
    lastTime=g.t
    const ground=landscape(g.stage,g.t,true)
    const drive = g.boost || g.sling>0 ? 1.63 : g.slow>0 ? .48 : .78
    chase(dt,orbit)
    const air=sky.update(g,camera,orbit)
    sun.intensity=3.85+air*.53
    skyLight.intensity=.46+air*.43
    scene.fog.density=.0026 + .0045*ground
    scene.fog.color.copy(dark).lerp(dusk,air)
    fracture.update(dt)
    thrust(g,drive)
    streaks(g,dt,drive)
    fx.update(dt)
    renderer.render(scene,camera)
  }
  function dispose(){
    movie?.dispose()
    fracture.dispose()
    sky.dispose()
    halo.dispose()
    scene.environment.dispose()
    const resources = new Set()
    art.traverse(obj => {
      // Three shares one quad between sprites, including the suspended game.
      if (obj.geometry && !obj.isSprite) resources.add(obj.geometry)
      if (obj.isInstancedMesh) resources.add(obj)
      if (obj.material) for (const mat of [obj.material].flat()) resources.add(mat)
    })
    for (const resource of resources) resource.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }
  try {
    root.prepend(canvas)
    resize()
    camera.position.y=z*.223
    chase(0,0)
  } catch (error) {
    dispose()
    throw error
  }
  return {scene,camera,render,dispose,burst:fx.burst,resetFX:fx.reset}
}
