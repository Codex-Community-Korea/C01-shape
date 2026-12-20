import {PerspectiveCamera,Scene,HemisphereLight} from 'three'
import {createLander} from '../art/lander.mjs'
import {createDust} from '../art/touchdown.mjs'
import {createCrew} from '../art/crew.mjs'
import {createRamp} from '../art/ramp.mjs'
import {createTerrain,wrap,SIZE} from '../planet/terrain.mjs'
import {createScenery} from '../planet/scenery.mjs'
import {createBoarding,stepBoarding} from '../pilot/boarding.mjs'
import {chase} from '../pilot/controls.mjs'
import {el,show,toast} from '../interface/ui.mjs'

const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>x*x*(3-2*x)
const empty={x:0,z:0,dx:0,dy:0,pressed:new Set()}
const disembark={...empty,pressed:new Set(['KeyF'])}
function text(id,value){
  if(el(id).textContent!==value)el(id).textContent=value
}
function html(id,value){
  if(el(id).dataset.last===value)return
  el(id).innerHTML=value
  el(id).dataset.last=value
}
function keys(items){
  html('tapkeys',items.map(([code,label])=>'<button data-key="'+code+'">'+label+'</button>').join(''))
}
export function createWorld({radio,tune}){
  const scene=new Scene(), camera=new PerspectiveCamera(58,1,.06,180)
  const ground=createTerrain(1220), scenery=createScenery(scene,ground)
  const kite=createLander(),crew=createCrew(),rig=chase(camera)
  const dust=createDust(scene,ground)
  const pad=ground.height(144,144)
  function dock(){
    return createBoarding({floor:ground.height,ship:{x:144,z:144,y:pad+1.3}})
  }
  let boarding=dock(),hour,yaw,pitch,height
  const ramp=createRamp(boarding.ramp), fill=new HemisphereLight(0xcbdfff,0x904877,.3)
  scene.add(kite.root,crew.pilot,crew.lumi,ramp,fill)
  function reset(){
    dust.reset()
    boarding=dock()
    hour=7.7
    yaw=-.66
    pitch=.29
    height=0
    rig.reset()
    text('missionNo','MARS   /   SOL 01')
    text('headline','화성 착륙지')
    html('goals','<span>루미와 주변 탐사</span>')
    text('tips','WASD 이동　 Shift 달리기　 드래그 시점')
    show('nearby',false)
    show('pin',false)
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
    text('cineText',f<.5?'루미　/　좌측 엔진 이상. 충격에 대비하세요.':'루미　/　화성 표면까지 '+Math.ceil(height)+' m')
  }
  function land(quick){
    height=0
    yaw=boarding.ramp.side*.77
    pitch=.38
    stepBoarding(boarding,disembark,1/60)
    if(quick){
      for(let i=0;i<141;i++)stepBoarding(boarding,empty,1/60)
      follow(empty,1/60)
    }else frameCamera()
  }
  function follow(input,dt){
    const p=boarding.pilot
    // At a tile boundary translate all moving actors together.
    const dx=wrap(p.x)-p.x,dz=wrap(p.z)-p.z
    if(Math.abs(dx)>=SIZE-1||Math.abs(dz)>=SIZE-1){
      for(const body of [p,boarding.lumi,camera.position]){body.x+=dx;body.z+=dz}
    }
    rig.update(p,0,input,dt,tune.response,false,ground.height)
    yaw=-rig.heading
  }
  function step(input,dt){
    hour=(hour+dt/60+(input.pressed.has('KeyT')?12:0))%24
    const prev=boarding.phase,p=boarding.pilot
    if(input.pressed.has('Space')&&p.grounded&&prev==='walking')radio.play('jump')
    if(input.pressed.has('KeyF')&&prev==='walking'&&!boarding.canBoard)toast('탑승하려면 기체 옆 주황색 발판으로 돌아오세요.')
    stepBoarding(boarding,input,dt,rig.heading)
    if(boarding.phase!==prev){
      rig.reset()
      radio.play('select')
      yaw=boarding.ramp.side*.7
      pitch=.4
    }
    if(boarding.phase==='walking')follow(input,dt)
    else{
      yaw+=input.dx*.005+input.x*dt
      pitch=Math.min(1.1,Math.max(.14,pitch+input.dy*.003))
      frameCamera()
    }
  }
  function instruments(){
    const p=boarding.pilot, walking=boarding.phase==='walking',seated=boarding.phase==='seated'
    text('clock',String(Math.floor(hour)).padStart(2,'0')+':'+String(Math.floor(hour*60)%60).padStart(2,'0'))
    el('north').style.transform='rotate('+yaw+'rad)'
    text('bearing',String((Math.round(-yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°')
    text('telemetry',Math.round(p.x)+' E   /   '+Math.round(p.z)+' S   ·   '+p.speed.toFixed(1)+' m/s')
    text('headline',walking?'착륙지 탐사':seated?'KITE 01':'승하선 중')
    show('nearby',walking||seated)
    html('prompt',seated?'<kbd>F</kbd> 하선':boarding.canBoard?'<kbd>F</kbd> 기체 탑승':'<kbd>Space</kbd> 점프')
    el('progress').style.width='0%'
    keys(walking?[['Space','점프'],['KeyF','탑승']]:seated?[['KeyF','하선']]:[])
  }
  function render(time){
    scenery.update(camera,hour,.016)
    fill.intensity=hour>18||hour<6?.72:.23
    kite.root.position.set(144,pad+height,144)
    kite.update({time,gear:1-clamp(height/12),repaired:height>6,thrust:clamp(height*.1)})
    const p=boarding.pilot,l=boarding.lumi
    ramp.visible=height<=0
    crew.pilot.visible=crew.lumi.visible=boarding.phase!=='seated'
    crew.pilot.position.set(p.x,p.y,p.z)
    crew.pilot.rotation.y=-p.heading
    crew.lumi.position.set(l.x,l.y+.064*Math.sin(time*3.5),l.z)
    crew.lumi.rotation.y=yaw+Math.PI
    dust.update({time,height,player:p,walking:boarding.phase==='walking'})
    crew.update({time,speed:p.speed,grounded:p.grounded})
    instruments()
  }
  function snapshot(){
    const {phase,canBoard,pilot:{x,y,z,grounded}}=boarding
    return {hour,height,x,y,z,grounded,canBoard,phase,heading:rig.heading}
  }
  return {scene,camera,reset,descent,land,step,render,snapshot,audio:()=>({speed:boarding.pilot.speed})}
}
