import {animalMotion} from './animal-motion.mjs'
import * as T from 'three'
import {delta} from './terrain.mjs'
import {makeAnimal} from './species/models.mjs'

// Shared by the game and the field harness. Distant species keep simulation state
// without building a skeleton or uploading new instance matrices every frame.
export function createGrazer(scene,ground,key='red'){
  const motion=animalMotion(key)
  const pivot=new T.Group()
  pivot.name='fauna:'+key
  pivot.scale.setScalar(key==='horn'?.79:.82)
  pivot.visible=false
  scene.add(pivot)
  let animal,far,unfold=0
  function update(state,player,time,dt,filming=false){
    const visible=pivot.visible
    pivot.visible=!!state.anchor&&state.range<46
    if(!pivot.visible){unfold=0;return}
    if(!animal){
      animal=makeAnimal(key)
      const shade=new T.Mesh(new T.CircleGeometry(1,24),new T.MeshBasicMaterial({
        color:0x271229,transparent:true,opacity:.24,depthWrite:false
      }))
      shade.rotation.x=-Math.PI/2
      shade.scale.set(1.12,1.31,1)
      shade.position.y=.018
      pivot.add(shade,animal.root)
    }
    const {x,z}=state.anchor
    const dx=delta(x-player.x),dz=delta(z-player.z)
    pivot.position.set(player.x+dx,ground.height(x,z),player.z+dz)
    // Hysteresis prevents flicker at the boundary. The director can zoom in
    // from any range, so retain the full rig for all filming shots.
    const coarse=!filming&&state.range>(far?.visible&&visible?14:16)
    animal.root.visible=!coarse
    if(coarse&&!far){
      far=animal.distant()
      pivot.add(far)
    }
    if(far)far.visible=coarse
    if(coarse){
      far.scale.y=1+.017*Math.sin(2.5*time)
      pivot.rotation.y=-.46
      unfold=0
      return
    }
    unfold=T.MathUtils.damp(unfold,Number(state.pose==='reveal'),7,dt)
    const {mode,facing}=motion(state,time,dt,unfold,dx,dz)
    const diff=facing-pivot.rotation.y
    pivot.rotation.y=visible?pivot.rotation.y+Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-6*dt)):facing
    animal.animate(time,mode,unfold,state.reply)
  }
  function dispose(){
    pivot.removeFromParent()
    const resources=new Set()
    pivot.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      if(o.isMesh){resources.add(o.geometry);resources.add(o.material)}
    })
    resources.forEach(r=>r.dispose())
    pivot.clear()
    animal=far=null
  }
  return {update,dispose}
}
