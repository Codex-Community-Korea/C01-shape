import {PerspectiveCamera,Scene,MathUtils} from 'three'
import {createLander} from '../art/lander.mjs'
import {createTerrain} from '../planet/terrain.mjs'
import {createScenery} from '../planet/scenery.mjs'
import {el,show} from '../interface/ui.mjs'

const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>x*x*(3-2*x)
export function createWorld(){
  const scene=new Scene(), camera=new PerspectiveCamera(58,1,.06,180)
  const ground=createTerrain(1220), scenery=createScenery(scene,ground)
  const kite=createLander()
  scene.add(kite.root)
  const pad=ground.height(144,144)
  let hour=7.7, yaw=-.66, pitch=.29, height=0
  function reset(){
    hour=7.7
    yaw=-.66
    pitch=.29
    height=0
    el('missionNo').textContent='MARS   /   SOL 01'
    el('headline').textContent='화성 착륙지'
    el('goals').textContent='주변 지형을 살펴보세요'
    el('tips').textContent='드래그　시점 회전　　 T　낮과 밤'
    show('nearby',false)
  }
  function frameCamera(){
    const r=camera.aspect<1?14:10
    camera.position.set(144+Math.sin(yaw)*r,pad+height*.82+pitch*r,144+Math.cos(yaw)*r)
    camera.lookAt(144,pad+height+1.1,144)
  }
  function descent(t){
    const f=clamp(t/3.6)
    height=26*(1-f)**2
    yaw=1.08+1.45*smooth(f)
    pitch=.08+.35*(1-f)+.15*f
    frameCamera()
    el('cineText').textContent=f<.5?'루미　/　좌측 엔진 이상. 충격에 대비하세요.':'루미　/　화성 표면까지 '+Math.ceil(height)+' m'
  }
  function land(){
    height=0
    frameCamera()
  }
  function step(input,dt){
    hour=(hour+dt/60+(input.pressed.has('KeyT')?12:0))%24
    yaw+=input.dx*.005+input.x*dt
    pitch=MathUtils.clamp(pitch+input.dy*.003+input.z*dt,.13,1.1)
    frameCamera()
  }
  function render(time){
    scenery.update(camera,hour,.016)
    kite.root.position.set(144,pad+height,144)
    kite.update({time,gear:1-clamp(height/12),repaired:height>6,thrust:clamp(height*.1)})
    el('clock').textContent=String(Math.floor(hour)).padStart(2,'0')+':'+String(Math.floor(hour*60)%60).padStart(2,'0')
    el('north').style.transform='rotate('+yaw+'rad)'
    el('bearing').textContent=String((Math.round(-yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°'
  }
  return {scene,camera,reset,descent,land,step,render,snapshot:()=>({hour,height})}
}
