import {button,dialog,el,show,toast} from './ui.mjs'
import {demoField} from '../campaign/demo.mjs'
import {deposits} from '../surface/economy.mjs'
import {reach} from '../surface/work.mjs'
import './demo.css'

const dust=deposits.find(item=>item.id==='dust-1')

export function demoMenu(){
  show('toast',false)
  const touch=document.body.classList.contains('touch')
  const repair=touch?'채취 → 수리 → 귀환':'E 채취 → F 수리 → Enter 귀환'
  const flight=touch?'귀환 → 출격 → 가속 + 정렬 유지':'Enter → 출격 → W + G 유지'
  dialog('STARFALL　 /　 MARS 01','게임 데모',
    `<p class="demo-intro">지상 이동은 발판 반경 ${demoField.radius}m까지입니다. 데모 진행은 저장되지 않습니다.</p>`,
    button('demo-repair','<span><i>01</i> 불시착 수리</span>',repair,'primary')+
    button('demo-launch','<span><i>02</i> 화성 탈출</span>',flight)+
    button('close','돌아가기',touch?'':'Esc'))
}

function guidance(s,touch){
  const launch=['지구 귀환 준비',touch?'귀환 → 기체 선택 → 출격':'Enter → 기체 선택 → 출격','Enter']
  if(s.phase==='seated')return s.repaired?launch:['기체에서 내리기',touch?'하선 버튼을 누르세요':'F로 하선하세요','KeyF']
  if(s.phase!=='walking')return ['발판 이동 중','잠시 기다려 주세요']
  if(s.job)return [s.job==='repair'?'기체 수리 중':'레골리스 채취 중','완료될 때까지 멈춰 계세요']

  const mining=!s.repaired&&!s.bag.dust
  const target=mining?(s.goal?.kind==='dust'?s.goal:dust):demoField
  const dx=target.x-s.x,dz=target.z-s.z
  const distance=Math.hypot(dx,dz)
  const edge=Math.hypot(s.x-demoField.x,s.z-demoField.z)>=demoField.radius-2
  if(distance>reach||edge){
    const theta=Math.atan2(dx,-dz)-s.heading
    const arrows=['↑','↗','→','↘','↓','↙','←','↖']
    const arrow=arrows[Math.round(theta*4/Math.PI)&7]
    const label=arrow+' '+(mining?'레골리스':'주황색 발판')+' '+Math.ceil(distance)+' m'
    // The demo disables target lock once the ship has been repaired.
    const move=touch?'스틱으로 이동':'WASD로 이동'
    if(edge)return [label,'데모 경계 · '+move,null,true]
    if(s.repaired)return [label,move]
    return [label,touch?'목표 → 스틱으로 전진':'Q로 목표 보기 → W로 전진','KeyQ']
  }
  if(s.repaired)return launch
  if(!s.grounded)return ['지면에 착지하기',touch?'점프 버튼을 놓으세요':'Space를 놓으세요']
  if(mining)return ['레골리스 한 번 채취',touch?'멈춘 뒤 채취를 누르세요':'멈춘 뒤 E로 채취','KeyE']
  return ['기체 수리',touch?'멈춘 뒤 수리를 누르세요':'멈춘 뒤 F로 수리','KeyE']
}

export function createDemoHud(){
  const parent=el('hud')
  const panel=document.createElement('aside')
  panel.id='demoHud'
  panel.hidden=true
  panel.setAttribute('aria-label','데모 진행')
  panel.innerHTML='<div><small></small><strong></strong><span></span></div>'+
    '<nav>'+button('demo-retry','다시')+button('demo-menu','구간 선택')+'</nav>'
  parent.append(panel)
  const [stage,title,hint]=panel.firstElementChild.children
  const write=(node,text)=>{if(node.textContent!==text)node.textContent=text}
  function hide(){
    panel.hidden=true
    delete parent.dataset.demoActive
    delete parent.dataset.demoKey
    parent.classList.remove('demo-working')
  }
  function update(id,status){
    if(!status||(id!=='repair'&&id!=='launch'))return hide()
    const touch=document.body.classList.contains('touch')
    const [label,detail,key,edge]=guidance(status,touch)
    const phase=status.repaired?'launch':'repair'
    if(parent.dataset.demoActive==='repair'&&status.repaired&&id==='repair'){
      toast(touch?'수리 완료 · 귀환 버튼으로 출격 준비':'수리 완료 · Enter로 출격 준비')
    }
    if(parent.dataset.demoActive!==phase)parent.dataset.demoActive=phase
    const active=touch&&key||''
    if(parent.dataset.demoKey!==active)parent.dataset.demoKey=active
    parent.classList.toggle('demo-working',!!status.job)
    write(stage,id==='repair'?'DEMO 01 · 불시착 수리':'DEMO 02 · 화성 탈출')
    write(title,label)
    write(hint,detail)
    panel.classList.toggle('demo-edge',!!edge)
    panel.hidden=false
  }
  return {update,hide}
}
