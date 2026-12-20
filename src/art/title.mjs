import {Scene,Group,PerspectiveCamera,DirectionalLight,HemisphereLight} from 'three'
import {createOrbit} from './orbit.mjs'
import {createLander} from './lander.mjs'
import {createReentry} from './reentry.mjs'

export function createTitle() {
  const scene=new Scene(), camera=new PerspectiveCamera(36,1,.1,100)
  const orbit=createOrbit(scene), kite=createLander(), pivot=new Group()
  kite.root.position.set(0,-1.32,0)
  pivot.add(kite.root)
  const sun=new DirectionalLight(0xffd4ac,3.3)
  sun.position.set(4,3,-4)
  const fill=new DirectionalLight(0xb3ddff,1.9)
  fill.position.set(-4,4,4)
  scene.add(new HemisphereLight(0xdceaff,0xee8367,1.18),sun,fill,pivot)
  function update(time,fall=0) {
    const ratio=camera.aspect, portrait=ratio<=1
    const height=portrait ? 11.9/ratio : Math.max(8.95,17.6/ratio)
    camera.position.z=height/(2*Math.tan(Math.PI/10))
    const cx=portrait ? .548 : .695
    const cy=portrait ? .423 : .498
    camera.setViewOffset(ratio*1000,1000,(.5-cx)*ratio*1000,(.5-cy)*1000,ratio*1000,1000)
    orbit.update(time)
    pivot.rotation.set(.42+.055*Math.sin(time*.46),2.29+.095*Math.sin(time*.31)+fall*.72,.15+.055*Math.cos(time*.45)+fall*.64,'ZXY')
    pivot.position.set(-fall*3,.085*Math.sin(time*.83)-fall*5,-fall*10)
    kite.update({time,repaired:true,thrust:.17+fall*.82,gear:0})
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
