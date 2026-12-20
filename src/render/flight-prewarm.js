// Queue ground shaders while the ship is still in orbit. The target scene,
// HDR colour space, PMREM face width, shadow and light counts are all part
// of the program key. Only the final grade targets the canvas.
import * as T from 'three'
import {curveMaterial} from './curve.js'

const warmups=new WeakMap()
const entryCopies=new WeakMap()

export function releaseEntry(scene){
 const old=entryCopies.get(scene)
 if(!old)return
 for(const mat of old.values())mat.dispose()
 entryCopies.delete(scene)
}

function materials(G,game,Expedition){
 const queue=[],seen=new Set()
 function sample(mesh,variant){
  if(!mesh?.isMesh||!mesh.geometry||!mesh.material)return
  // Only a lightweight shape for the compile traversal. Never detach an
  // actual mesh, clone its GPU buffers or visit additional light children.
  const geo=mesh.geometry
  for(const mat of variant?[variant]:Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   if(!mat||mat.visible===false)continue
   const key=[mat.id,!!mesh.isSkinnedMesh,!!mesh.isInstancedMesh,!!mesh.instanceColor,!!geo.attributes.tangent,
    geo.attributes.color?.itemSize||0,!!geo.attributes.normal].join('/')
   if(seen.has(key))continue
   seen.add(key)
   const shape=new T.Mesh(geo,mat)
   if(mesh.isSkinnedMesh){shape.isSkinnedMesh=true;shape.skeleton=mesh.skeleton}
   if(mesh.isInstancedMesh){
    shape.isInstancedMesh=true
    shape.instanceColor=mesh.instanceColor
    shape.morphTexture=mesh.morphTexture
   }
   queue.push(shape)
  }
 }
 const terrain=G.chunks.mats.terrain
 G.chunks.root.traverse(obj=>{if(obj.material===terrain)sample(obj)})
 sample(G.sky.dome)
 G.chunks.root.traverse(sample)
 G.sky.giant?.traverse(sample)
 G.player?.model?.group?.traverse(sample)
 G.player?.drone?.group?.traverse(sample)
 Expedition?.prepareModel?.(G.scene).traverse(sample)
 G.scene.traverseVisible(sample)
 // The same fracture hook is used on both sides of the handoff. Keep a
 // private curved variant until the transferred hull owns its program.
 // Disposing an orbital material earlier must not evict the linked program.
 if(game.entryShell){
  const hold=new Map()
  entryCopies.set(G.scene,hold)
  game.entryShell.traverse(obj=>{
   const src=obj.material
   if(!obj.isMesh||!src?.isMeshStandardMaterial||!obj.geometry.attributes.broken)return
   if(!hold.has(src)){
    const mat=src.clone()
    mat.onBeforeCompile=src.onBeforeCompile
    mat.customProgramCacheKey=src.customProgramCacheKey
    hold.set(src,curveMaterial(mat))
   }
   sample(obj,hold.get(src))
  })
 }
 return queue
}

// Match ShaderPass's fullscreen triangle (position + uv, no normals).
// The ground camera, fog, lights and HDR target would all be wrong here.
function prepareGrade(renderer,material,tier){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([-1,3,0,-1,-1,0,3,-1,0],3))
 geometry.setAttribute('uv',new T.Float32BufferAttribute([0,2,0,0,2,0],2))
 scene.add(new T.Mesh(geometry,material))
 // Post.setSize may still reflect the orbit profile. Compile on the real
 // material so it owns the program, without resizing or touching uniforms.
 const {defines,depthTest,depthWrite}=material
 try{
  material.defines={...defines}
  if(tier==='low')material.defines.LOW_TIER=1
  else delete material.defines.LOW_TIER
  material.depthTest=material.depthWrite=tier!=='low'
  renderer.setRenderTarget(null)
  renderer.compile(scene,camera)
 }finally{
  material.defines=defines
  material.depthTest=depthTest
  material.depthWrite=depthWrite
 }
}

export function prepareEntry(G,game,Expedition){
 const {scene,camera,renderer,sky,post}=G
 if(game?.mission!=='survey'||!game.viewsReady||G.mode!=='orbit')return
 const tier=G.settings.quality==='auto'?G.renderBudget.surfaceTier:G.renderTier
 let plan=warmups.get(game)
 if(!plan||tier!==plan.tier){
  releaseEntry(scene)
  plan={tier,queue:[],index:0,done:false}
  warmups.set(game,plan)
  try{plan.queue=materials(G,game,Expedition)}
  catch(error){plan.done=true;releaseEntry(scene);console.warn('Entry materials unavailable',error);return}
 }
 if(plan.done)return
 const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel()
 const env=scene.environment,shadows=sky.sun.castShadow
 try{
  // One dedicated flight frame after the last ground batch and probe.
  if(plan.groundReady){
   plan.done=true
   if(post.grade?.renderToScreen&&post.grade.material?.isShaderMaterial)
    prepareGrade(renderer,post.grade.material,tier)
   return
  }
  const small=sky.useSmallProbe(tier)
  scene.environment=sky.entryEnvironment(small)
  sky.sun.castShadow=tier==='high'
  renderer.setRenderTarget(post.beauty)
  const group=new T.Group()
  // Spread JS work across presented frames. No synchronous uniform or
  // link-status queries: the driver can translate between flight frames.
  const end=Math.min(plan.queue.length,plan.index+(plan.index===0?1:6))
  while(plan.index<end)group.add(plan.queue[plan.index++])
  if(group.children.length)renderer.compile(group,camera,scene)
  if(plan.index===plan.queue.length){
   plan.groundReady=true
   plan.queue.length=0
   if(small&&!sky.envRT&&!sky.probe&&renderer.extensions.has('KHR_parallel_shader_compile'))sky.prepareProbe(renderer)
   renderer.getContext().flush()
  }
 }catch(error){
  plan.done=true
  plan.queue.length=0
  console.warn('Entry precompile skipped',error)
 }finally{
  sky.sun.castShadow=shadows
  scene.environment=env
  renderer.setRenderTarget(target,face,mip)
 }
}
