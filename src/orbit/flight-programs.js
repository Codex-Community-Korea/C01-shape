// Keep the last presented frame on the shared canvas until both flight views
// can draw. Compile using the flight buffer's output color space, never the
// currently visible hangar or screen. Restore the target before yielding.
export function prepareFlight(renderer,scene,camera,target){
 if(typeof renderer.compileAsync!=='function'||!renderer.extensions.has('KHR_parallel_shader_compile'))return
 const previous=renderer.getRenderTarget()
 const face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel()
 try{
  renderer.setRenderTarget(target)
  return renderer.compileAsync(scene,camera)
 }finally{
  renderer.setRenderTarget(previous,face,mip)
 }
}
