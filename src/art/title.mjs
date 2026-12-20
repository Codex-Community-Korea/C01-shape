import {Scene,Group,PerspectiveCamera,DirectionalLight,HemisphereLight,AdditiveBlending} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {createOrbit} from './orbit.mjs'
import {createLander} from './lander.mjs'
import {createReentry} from './reentry.mjs'

// Both plumes pulse via the shared parent. Bake their fixed nozzle offsets
// once, leaving all of the lander's dynamic damage and cockpit parts alone.
function joinPlumes(kite){
  for(const group of kite.root.children){
    if(!group.isGroup||group.children.length!==2)continue
    const [a,b]=group.children
    if(!a.isMesh||!b.isMesh||a.geometry!==b.geometry||a.material!==b.material||
      a.material.blending!==AdditiveBlending)continue
    a.updateMatrix()
    b.updateMatrix()
    const left=a.geometry.clone().applyMatrix4(a.matrix)
    const right=b.geometry.clone().applyMatrix4(b.matrix)
    a.geometry=mergeGeometries([left,right])
    a.position.set(0,0,0)
    group.remove(b)
    b.geometry.dispose()
    left.dispose()
    right.dispose()
  }
}

export function createTitle() {
  const scene=new Scene(), camera=new PerspectiveCamera(36,1,.1,100)
  const orbit=createOrbit(scene), kite=createLander(), pivot=new Group()
  joinPlumes(kite)
  kite.root.position.set(0,-1.32,0)
  pivot.add(kite.root)
  const sun=new DirectionalLight(0xffd4ac,3.3)
  sun.position.set(4,3,-4)
  const fill=new DirectionalLight(0xb3ddff,1.9)
  fill.position.set(-4,4,4)
  scene.add(new HemisphereLight(0xdceaff,0xee8367,1.18),sun,fill,pivot)
  let aspect
  const pose={time:0,repaired:true,thrust:.17,gear:0}
  function fit(){
    const ratio=camera.aspect, portrait=ratio<=1
    const height=portrait ? 11.9/ratio : Math.max(8.95,17.6/ratio)
    camera.position.z=height/(2*Math.tan(Math.PI/10))
    const cx=portrait ? .548 : .695
    const cy=portrait ? .423 : .498
    camera.setViewOffset(ratio*1000,1000,(.5-cx)*ratio*1000,(.5-cy)*1000,ratio*1000,1000)
    aspect=camera.aspect
  }
  function update(time,fall=0) {
    if(aspect!==camera.aspect)fit()
    orbit.update(time)
    pivot.rotation.set(.42+.055*Math.sin(time*.46),2.29+.095*Math.sin(time*.31)+fall*.72,.15+.055*Math.cos(time*.45)+fall*.64,'ZXY')
    pivot.position.set(-fall*3,.085*Math.sin(time*.83)-fall*5,-fall*10)
    pose.time=time
    pose.thrust=.17+fall*.82
    kite.update(pose)
  }
  let entry
  function reentry(progress,time,low=false){
    entry??=createReentry(scene,camera,kite)
    update(time)
    entry.render(progress,time,low)
  }
  function reset(){entry?.reset()}
  return {scene,camera,kite,update,reentry,reset}
}
