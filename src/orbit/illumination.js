import * as T from 'three'
import bakes from './occlusion.json'

// Short-range crevices are fixed to the actual Blender mesh. Keep this on the
// geometry so separated wings inherit it and paint never swims during a roll.
export function bakeHull(mesh,id){
 const mat=mesh.material,bytes=bakes[id][mat.name]
 if(!bytes)return
 const coverage=atob(bytes)
 if(coverage.length!==mesh.geometry.attributes.position.count){
  console.warn('기체의 음영 데이터와 정점 수가 달라 음영 보정을 건너뜁니다.',id,mat.name)
  return
 }
 const colors=new Uint8Array(coverage.length*3)
 for(let i=0;i<coverage.length;i++){
  const a=coverage.charCodeAt(i)
  colors.fill(a,i*3,i*3+3)
 }
 mesh.geometry.setAttribute('color',new T.BufferAttribute(colors,3,true))
 mat.vertexColors=true
}

// The key light follows only the translation of the ship. A ten-metre local
// shadow frustum retains detail even at the far end of a 5 km run.
export function hullShadows(scene,ship,renderer){
 const sun=scene.children.find(o=>o.isDirectionalLight)
 if(!sun||!renderer.capabilities.isWebGL2)return
 const direction=sun.position.clone().setLength(14)
 const shadow=sun.shadow
 Object.assign(shadow.camera,{left:-5.75,right:5.75,top:5.75,bottom:-5.75,near:6,far:22})
 shadow.camera.updateProjectionMatrix()
 shadow.mapSize.set(1024,1024)
 shadow.normalBias=.014;shadow.bias=-.00041;shadow.radius=1.65
 sun.castShadow=true
 scene.add(sun.target)
 ship.traverse(o=>{
  if(!o.isMesh||!o.material.isMeshStandardMaterial||o.material.transparent)return
  o.castShadow=true;o.receiveShadow=true
 })
 scene.userData.followKey=p=>{
  sun.position.copy(direction).add(p);sun.target.position.copy(p)
 }
 scene.userData.followKey(new T.Vector3())
}

// Tint the bounce light individually for rock, atmosphere and ice. Probe the
// actual surroundings once per launch once all celestial textures have loaded.
// The cached hangar model keeps its studio map. Only flight material clones
// reference the location probe, whose target is released on leaving the scene.
const settings=[
 [0xffebe0,0x9ab8f1,0x667996,.67,1.05],
 [0xffe0bb,0x91aff3,0xa86648,.62,.88],
 [0xffe6c4,0xffd4b4,0xce6241,.56,.51],
 [0xffc07f,0x728bb2,0xff5214,.71,.22],
 [0xd3dcff,0x8fb5ff,0xc6408c,.72,1.22],
 [0xcdefff,0x8fd6ff,0x3aaaff,.68,.72],
 [0xffe2c5,0x93bcf8,0xb1604a,.64,1.14],
 [0xffcf89,0xcd8281,0xff450a,1.03,.78],
 [0xffddb6,0xe1b7c0,0xb86340,.61,.59],
 [0xffdda5,0xa1a0ff,0xdb5474,.64,1.12]
]
export function localLight(scene,game,rig,pilot,renderer,pmrem,textures){
 const [sun,sky,ground,ambient,strength]=settings[game.route]
 game.fx.sun.color.set(sun)
 const hemi=scene.children.find(o=>o.isHemisphereLight)
 hemi.color.set(sky);hemi.groundColor.set(ground);hemi.intensity=ambient
 const rim=scene.children.filter(o=>o.isDirectionalLight)[1]
 rim.position.set(-.65,.64,.8);rim.color.set(sky);rim.intensity=[2.1,2.15,1.45,2.35,1.72,1.32,2.08,1.52,1.85,2.24][game.route]
 if(!renderer.extensions.has('EXT_color_buffer_float'))return
 const required=Object.values(textures)
 const hull=new Set()
 rig.children[0].traverse(o=>{if(o.material?.isMeshStandardMaterial)hull.add(o.material)})
 let pending=true
 game.captureEnvironment=()=>{
  if(!pending||!required.every(t=>t.image?.width))return
  pending=false
  const buffer=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType})
  const eye=new T.CubeCamera(1.5,85000,buffer)
  eye.position.copy(game.p)
  // Keep the camera's light in the scene with no output. Hiding the camera
  // would compile every probe material again for one fewer point light.
  const lamp=game.panel.lamp
  const visible=rig.visible,cockpit=pilot.visible,intensity=lamp.intensity,shadow=renderer.shadowMap.autoUpdate
  const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),xr=renderer.xr.enabled
  rig.visible=false;pilot.visible=false;lamp.intensity=0
  renderer.shadowMap.autoUpdate=false
  try{
   eye.update(renderer,scene)
   const probe=pmrem.fromCubemap(buffer.texture)
   scene.userData.probe=probe
   for(const m of hull){
    m.envMap=probe.texture
    m.envMapIntensity=strength*(m.name==='canopy'||m.name==='amber'?2.35:1)
    m.needsUpdate=true
   }
  }finally{
   rig.visible=visible;pilot.visible=cockpit;lamp.intensity=intensity
   renderer.shadowMap.autoUpdate=shadow
   // CubeCamera restores these after face six only. Do not leave a disposed
   // cube face bound if any of the six draws or the PMREM pass throws.
   renderer.xr.enabled=xr
   try{
    if(renderer.getRenderTarget()!==target||renderer.getActiveCubeFace()!==face||renderer.getActiveMipmapLevel()!==mip)
     renderer.setRenderTarget(target,face,mip)
   }finally{buffer.dispose()}
  }
 }
}
