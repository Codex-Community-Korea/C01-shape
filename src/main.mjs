import {WebGLRenderer} from 'three'
import {bindings,connect,fitView} from './pilot/controls.mjs'
import {createRadio} from './art/radio.mjs'
import {createWorld} from './surface/world.mjs'
import {createTitle} from './art/title.mjs'
import {el,show,button,dialog,icon,bindMenu,toast} from './interface/ui.mjs'
import {maintenance} from './interface/maintenance.mjs'
import {createJourney} from './campaign/journey.mjs'
import {slots} from './interface/slots.mjs'
import {createTouch} from './interface/touch.mjs'
import './interface/game.css'
import './interface/hud.css'

const canvas=el('universe'), radio=createRadio(), touch=createTouch()
const codes=[...bindings,'KeyE','KeyQ','KeyY','KeyN','KeyU','KeyL','KeyB','KeyM','KeyP','KeyH','KeyV','KeyT','KeyX','ArrowRight','ArrowLeft','ArrowUp','ArrowDown']
const tune={response:8}
const title=createTitle()
let world, storage
try{storage=window.localStorage}catch{}
const journey=createJourney(storage)
let lastSave=-Infinity,lastStamp='',saveWarning=''
function checkpoint(manual=false){
  if(stage!=='surface'||!journey.active)return
  lastSave=time
  lastStamp=world.stamp()
  const ok=journey.save(world.checkpoint())
  const msg=journey.status()
  if(manual||(!ok&&saveWarning!==msg))toast(msg)
  saveWarning=ok?'':msg
  return ok
}
function enter(mode){
  close()
  const saved=journey.start(mode)
  world??=createWorld({radio,tune,open})
  saveWarning=''
  if(saved){
    change('surface',world)
    world.restore(saved)
    lastSave=time
    lastStamp=world.stamp()
    toast(journey.status())
    return
  }
  if(!journey.active){home();return}
  world.reset()
  if(mode==='quick'){act('skip');return}
  change('descent',title)
  el('cineText').textContent='루미　/　대기권 진입. 착륙 지점을 탐색합니다.'
  radio.play('launch')
}
const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false})
let stage='intro', screen=title, modal='', low=matchMedia('(pointer:coarse)').matches
let time=0,elapsed=0,acc=0,last=performance.now(),ready=false
const choose=bindMenu(act,radio)
const controls=connect(canvas,paused=>{
  if(paused && !modal && stage!=='intro') open('pause')
  else if(paused && stage==='intro')controls.pause(false)
  else if(!paused && modal==='pause')close()
},codes)
function fit(){
  renderer.shadowMap.enabled=screen!==title&&!low
  fitView(renderer,screen.camera,innerWidth,innerHeight,low)
  document.body.classList.toggle('touch',navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches)
}
function change(next,target){
  stage=next
  screen=target
  elapsed=acc=0
  controls.clear()
  touch.clear()
  show('intro',stage==='intro')
  show('hud',stage==='surface'||stage==='flight')
  show('cine',stage==='descent')
  show('system',stage!=='descent')
  show('pause',stage!=='intro')
  show('toast',false)
  fit()
  canvas.focus({preventScroll:true})
}
function home(){
  close()
  change('intro',title)
  journey.load()
  choose(journey.available)
}
function close(){
  modal=''
  show('sheet',false)
  el('sheet').replaceChildren()
  controls.pause(false)
  touch.clear()
  canvas.focus({preventScroll:true})
}
function rows(items){
  return items.map(([k,v])=>'<div class="row"><span>'+k+'</span><strong>'+v+'</strong></div>').join('')
}
function open(name){
  modal=name
  show('toast',false)
  controls.pause(true)
  touch.clear()
  const back=button('close','돌아가기','Esc')
  if(name==='slots')slots(journey)
  if(name==='new'||name==='quick')slots(journey,name)
  if(name==='base')world.base.menu(world.work)
  if(name==='chart')world.chart()
  if(name==='maintenance')maintenance(world.work,world.nearShip())
  if(name==='guide')dialog('FLIGHT MANUAL','조작법',rows([['이동 · 달리기','W A S D · Shift'],['시점 회전','마우스 드래그'],['점프 · 승하선','Space · F'],['목표 보기 · 채취와 수리','Q · E'],['기체 정비','M'],['로버 승하차 · 시추','R · E'],['제동 · 보급소 설치 및 회수','Space · U'],['탐사 지도 · 경로 기록','N · Y'],['기지 건설 · 생물 관찰','B · L'],['낮과 밤 전환','T'],['항목 선택','↑ ↓ · Enter'],['일시정지','Esc']]),back)
  if(name==='pause')dialog('MISSION PAUSED','일시정지','',button('close','계속하기','Esc','primary')+(stage==='surface'?button('save','진행 저장',journey.mode==='campaign'?'여정':'탐사'):'')+button('guide','조작법')+button('settings','설정')+button('home','제목 화면'))
  if(name==='settings')dialog('SYSTEM','설정','',button('quality','화질',low?'성능 우선':'선명하게')+button('sound','음향',radio.muted?'꺼짐':'켜짐')+back)
}
function act(action){
  radio.unlock()
  radio.play('select')
  if(action.startsWith('fresh-')||action.startsWith('load-')){enter(action.split('-')[1]);return}
  if(action.startsWith('base-')){close();world.buildAction(action);return}
  if(action.startsWith('install-')||action.startsWith('find-')){
    const [kind,id]=action.split('-')
    close()
    if(kind==='install'&&world.nearShip())world.work.install(id)
    else {world.work.track(id);toast('루미가 필요한 재료를 표시합니다.')}
    return
  }
  switch(action){
    case 'base':case 'maintenance':open(action);break
    case 'recover':close();world.recover();break
    case 'record':world.trip.survey.toggle();world.chart();break
    case 'settings':case 'guide':case 'pause':open(action);break
    case 'close':close();break
    case 'save':close();checkpoint(true);break
    case 'home':checkpoint();home();break
    case 'quality':low=!low;fit();open('settings');break
    case 'sound':
      icon('volume',radio.toggle()?'mute':'volume')
      el('volume').setAttribute('aria-pressed',String(!radio.muted))
      if(modal==='settings')open('settings')
      break
    case 'continue':
      if(journey.campaign&&journey.explore)open('slots')
      else enter('continue')
      break
    case 'start':journey.campaign?open('new'):enter('new');break
    case 'quick':journey.explore?open('quick'):enter('quick');break
    case 'skip':
      change('surface',world)
      world.land(true)
      checkpoint()
      radio.play('land')
      break
  }
}
function input(){
  const f=controls.read(), pad=touch.read()
  for(const code of pad.pressed)f.pressed.add(code)
  for(const code of pad.held)f.held.add(code)
  f.x=pad.x||f.x||Number(f.held.has('ArrowRight'))-Number(f.held.has('ArrowLeft'))
  f.z=pad.z||f.z||Number(f.held.has('ArrowUp'))-Number(f.held.has('ArrowDown'))
  f.boost||=pad.boost
  return f
}
function tick(dt){
  const f=input()
  elapsed+=dt
  time+=dt
  if(stage==='descent'){
    if(f.pressed.has('Space'))act('skip')
    else if(elapsed>=5.6){change('surface',world);world.land(false);checkpoint();radio.play('land')}
    else if(elapsed>=2){
      if(screen!==world){ screen=world; fit() }
      world.descent(elapsed-2)
    }
  }else if(stage==='surface'){
    world.step(f,dt)
    if(stage==='surface'&&(lastStamp!==world.stamp()||time-lastSave>=12))checkpoint()
  }
}
function render(){
  if(screen===title)title.update(time,stage==='descent'?(elapsed/2)**2:0)
  else world.render(time)
  renderer.render(screen.scene,screen.camera)
  radio.update({stage,time,paused:!!modal,thrust:stage==='descent'?1:0,...(stage==='surface'?world.audio():{})})
}
function frame(now){
  const dt=Math.min(.15,(now-last)/1000)
  last=now
  if(!modal&&!document.hidden){
    acc+=dt
    while(acc>=1/60 && !modal){acc-=1/60;tick(1/60)}
    render()
  }else{
    acc=0
    radio.update({stage,time,paused:true})
  }
  requestAnimationFrame(frame)
}
function snapshot(){
  return {ready,stage,modal,low,mode:journey.mode,saveStatus:journey.status(),paused:!!modal,response:tune.response,...world?.snapshot()}
}
window.addEventListener('pagehide',()=>checkpoint())
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()})
window.addEventListener('resize',()=>{fit();render()})
window.addEventListener('pointerdown',radio.unlock,{once:true})
window.addEventListener('keydown',radio.unlock,{once:true,capture:true})
canvas.addEventListener('contextmenu',e=>e.preventDefault())
home()
render()
ready=true
show('loading',false)
if(import.meta.env.DEV) import('./dev.mjs').then(({attachPanel})=>attachPanel(tune,codes,snapshot))
requestAnimationFrame(frame)
