import {WebGLRenderer} from 'three'
import {bindings,connect,fitView} from './pilot/controls.mjs'
import {createRadio} from './art/radio.mjs'
import {createWorld} from './surface/world.mjs'
import {createTitle} from './art/title.mjs'
import {el,show,button,dialog,icon,bindMenu,toast} from './interface/ui.mjs'
import {createHotbar} from './interface/hotbar.mjs'
import {lumi} from './interface/lumi.mjs'
import {workbench} from './interface/workbench.mjs'
import {maintenance} from './interface/maintenance.mjs'
import {createJourney} from './campaign/journey.mjs'
import {createReturn} from './campaign/return.mjs'
import {createTraining} from './race/training.mjs'
import {createFlightAudio} from './race/audio.mjs'
import {createOrbit} from './art/earth.mjs'
import {createApproach} from './art/approach.mjs'
import {createFlightHud} from './interface/flight-hud.mjs'
import {hangar} from './interface/hangar.mjs'
import {debrief} from './interface/debrief.mjs'
import {slots} from './interface/slots.mjs'
import {createTouch} from './interface/touch.mjs'
import './interface/game.css'
import './interface/hud.css'
import './interface/suit.css'
import './interface/chart.css'

const canvas=el('universe'), radio=createRadio(), touch=createTouch()
const codes=[...bindings,'KeyE','KeyO','KeyI','KeyQ','KeyY','KeyN','KeyU','KeyL','KeyB','KeyM','KeyJ','KeyP','KeyH','KeyV','KeyT','KeyX','ArrowRight','ArrowLeft','ArrowUp','ArrowDown']
const tune={response:8}
const title=createTitle()
let world, hotbar, storage
try{storage=window.localStorage}catch{}
const journey=createJourney(storage)
const hud=createFlightHud(), training=createTraining()
const cockpit=createFlightAudio()
let aligned=false
let approach,signals=0
let voyage=createReturn(), orbit, selected=0, practice=false, arrival=0, fromResult=false
const loadout=()=>practice?{engine:0,gyro:0,shield:0,missile:1}:world.work.economy.upgrades
let lastSave=-Infinity,lastStamp='',saveWarning=''
function saveProgress(data,manual=false){
  const ok=journey.save(data&&{...data,signals})
  const msg=journey.status()
  if(manual||(!ok&&saveWarning!==msg))toast(msg)
  saveWarning=ok?'':msg
  return ok
}
function checkpoint(manual=false){
  if(!journey.active||practice)return
  if(stage==='flight')return saveProgress(voyage.pack(world.checkpoint()),manual)
  if(stage!=='surface')return
  lastSave=time
  lastStamp=world.stamp()
  const ground=world.checkpoint()
  const history=voyage.pack(ground)
  // Keep the flight record after choosing to explore Mars again.
  return saveProgress(history?{...history,stage:'surface'}:ground,manual)
}
function enter(mode){
  close()
  const saved=journey.start(mode)
  signals=Number.isInteger(saved?.signals)&&saved.signals>=0&&saved.signals<=3?saved.signals:0
  voyage=createReturn(saved)
  practice=fromResult=false
  selected=voyage.link.summary().last?.index??0
  world??=createWorld({radio,tune,open,canvas})
  hotbar??=createHotbar(world.work,world.suit,act)
  saveWarning=''
  if(saved){
    change('surface',world)
    world.restore(saved)
    lastSave=time
    lastStamp=world.stamp()
    if(voyage.hasFlight&&saved.stage==='launch'){
      selected=voyage.resume().ship.index
      fly()
      render()
      open('pause')
      return
    }
    if(voyage.hasFlight&&saved.stage==='return'){
      // The result remains pending until the player chooses to return to Mars.
      change('summary',world)
      render()
      open('result')
      return
    }
    toast(journey.status())
    return
  }
  if(!journey.active){home();return}
  world.reset()
  if(mode==='quick'){act('skip');return}
  approach??=createApproach({radio})
  approach.reset(selected)
  change('approach',approach)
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
  renderer.shadowMap.enabled=screen===world&&!low
  fitView(renderer,screen.camera,innerWidth,innerHeight,low)
  document.body.classList.toggle('touch',navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches)
}
function change(next,target){
  world?.clearInput()
  stage=next
  screen=target
  elapsed=acc=0
  controls.clear()
  touch.clear()
  hud.show(stage==='flight')
  approach?.show(stage==='approach')
  if(stage!=='flight')cockpit.update(null)
  show('intro',stage==='intro')
  show('hud',stage==='surface')
  show('cine',stage==='descent')
  show('system',stage!=='descent')
  show('pause',stage!=='intro')
  show('toast',false)
  fit()
  canvas.focus({preventScroll:true})
}
function home(){
  close()
  practice=fromResult=false
  voyage=createReturn()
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
  hud.clear()
  approach?.clear()
  canvas.focus({preventScroll:true})
}
function rows(items){
  return items.map(([k,v])=>'<div class="row"><span>'+k+'</span><strong>'+v+'</strong></div>').join('')
}
function open(name){
  world?.clearInput()
  modal=name
  show('toast',false)
  controls.pause(true)
  touch.clear()
  hud.clear()
  approach?.clear()
  const back=button('close','돌아가기','Esc')
  if(name==='hangar')hangar(selected,loadout(),practice,training.startGate)
  if(name==='result'){
    const summary=voyage.link.summary()
    debrief(summary.last,summary,practice?null:{...world.checkpoint(),signals},practice?'':saveWarning)
  }
  if(name==='slots')slots(journey)
  if(name==='new'||name==='quick')slots(journey,name)
  if(name==='lumi')lumi(world.work,world.snapshot())
  if(name==='workbench')workbench(world.work,world.suit)
  if(name==='base')world.base.menu(world.work)
  if(name==='chart')world.chart()
  if(name==='maintenance')maintenance(world.work,world.nearShip())
  if(name==='guide')dialog('FLIGHT MANUAL','조작법',rows([['이동 · 달리기','W A S D · Shift'],['시점 회전','마우스 드래그'],['점프 · 추진팩 · 승하선','Space 길게 · F'],['루미 · 제작과 가방','V · I'],['목표 · 수리 · 탐사 채취','Q · F · E'],['비상 산소 · 응급 키트 · 물','2 / O · 3 / H · 4'],['정밀 · 범위 채굴 전환','C'],['드릴 조준 · 채굴','1 · 좌클릭 유지'],['기체 정비 · 발판에서 귀환','J · Enter'],['비행 가속과 정렬','W + G'],['선회 · 제동 · 부스트','A D · S · Shift'],['좌우 롤 · 미사일','Q E · K'],['비행 중단 · 재출격','C · R'],['로버 승하차 · 시추 · 원정','R · E · Q'],['제동 · 보급소 설치 및 회수','Space · U'],['탐사 지도 · 경로 기록','N · Y'],['기지 건설 · 생물 관찰','B · L'],['낮과 밤 전환','T'],['항목 선택','↑ ↓ · Enter'],['일시정지','Esc']]),back)
  if(name==='pause')dialog('MISSION PAUSED','일시정지','',button('close','계속하기','Esc','primary')+
    (stage==='flight'&&!voyage.link.race.result?button('abort','비행 중단','C'):'')+
    (stage==='surface'?button('save','진행 저장',journey.mode==='campaign'?'여정':'탐사'):'')+button('guide','조작법')+button('settings','설정')+button('home','제목 화면'))
  if(name==='settings')dialog('SYSTEM','설정','',button('quality','화질',low?'성능 우선':'선명하게')+button('sound','음향',radio.muted?'꺼짐':'켜짐')+back)
}
function fly(){
  close()
  cockpit.unlock()
  aligned=false
  fromResult=false
  arrival=0
  orbit??=createOrbit()
  change('flight',orbit)
  checkpoint()
  radio.play('launch')
}
function finishFlight(receipt){
  if(!receipt?.fresh)return
  if(practice)training.record(receipt)
  else checkpoint()
  if(receipt.outcome!=='success'){
    radio.play('error')
    open('result')
  }
}
function returnToMars(){
  close()
  fromResult=false
  change('surface',world)
  checkpoint()
}
function act(action){
  radio.unlock()
  radio.play('select')
  if(action.startsWith('ship-')){selected=Number(action.slice(-1));open('hangar');return}
  if(action.startsWith('gate-')){training.move(action==='gate-prev'?-1:1);open('hangar');return}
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
    case 'practice':
      practice=true
      selected=0
      training.select(0)
      voyage=createReturn()
      open('hangar')
      break
    case 'reselect':fromResult=true;open('hangar');break
    case 'hangar':open('hangar');break
    case 'launch':
      if(!practice&&(!world.work.economy.repaired||!world.nearShip()))return
      voyage.link.launch({repaired:!practice,upgrades:loadout()},{
        index:selected,practice,startGate:practice?training.startGate:0,distance:5160,progress:{seed:1220}
      })
      fly()
      break
    case 'retry':voyage.link.retry();fly();break
    case 'abort':finishFlight(voyage.link.abort());break
    case 'surface':returnToMars();break
    case 'point':case 'scan':close();world.point(action==='point');break
    case 'tool-1':world.work.toggleDrill();break
    case 'tool-2':case 'tool-3':case 'tool-4':
      toast(world.suit.use(['oxygen','kit','water'][Number(action.at(-1))-2]).message)
      break
    case 'chart':case 'lumi':case 'workbench':case 'base':case 'maintenance':open(action);break
    case 'recover':close();world.recover();break
    case 'record':world.trip.survey.toggle();world.chart();break
    case 'settings':case 'guide':case 'pause':open(action);break
    case 'close':
      if(modal==='result'){if(practice)home();else returnToMars()}
      else if(modal==='hangar'&&fromResult)open('result')
      else if(modal==='hangar'&&practice)home()
      else close()
      break
    case 'save':close();checkpoint(true);break
    case 'home':checkpoint();home();break
    case 'quality':low=!low;fit();open('settings');break
    case 'sound':
      icon('volume',radio.toggle()?'mute':'volume')
      if(cockpit.muted!==radio.muted)cockpit.toggle()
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
  if(stage==='flight'){
    const flightPad=hud.read()
    f.x=flightPad.x||f.x
    f.z=flightPad.z||f.z
    f.align||=flightPad.align
    f.boost||=flightPad.boost
    f.fire||=flightPad.fire
    f.roll=flightPad.roll||Number(f.held.has('KeyE'))-Number(f.held.has('KeyQ'))
  }
  return f
}
function tick(dt){
  const f=input()
  elapsed+=dt
  time+=dt
  if(stage==='approach'){
    const result=approach.step(f,dt)
    signals=result.signals
    if(f.pressed.has('Space'))act('skip')
    else if(result.done){
      change('descent',title)
      el('cineText').textContent='루미　/　궤도 신호 '+signals+'개 수신. 비상 착륙 지점을 탐색합니다.'
      radio.play('launch')
    }
  }else if(stage==='descent'){
    if(f.pressed.has('Space'))act('skip')
    else if(elapsed>=5.6){change('surface',world);world.land(false);checkpoint();radio.play('land')}
    else if(elapsed>=2){
      if(screen!==world){ screen=world; fit() }
      world.descent(elapsed-2)
    }
  }else if(stage==='surface'){
    f.story=journey.mode!=='explore'
    world.step(f,dt)
    if(stage==='surface'&&(lastStamp!==world.stamp()||time-lastSave>=12))checkpoint()
  }else if(stage==='flight'){
    const {link}=voyage
    const race=link.race
    if(race.result){
      arrival=Math.min(3,arrival+dt)
      if(arrival>=3){radio.play('land');open('result')}
    }else{
      aligned=!!f.align&&!f.x
      const result=f.pressed.has('KeyC')?link.abort():link.step(f,dt)
      if(result)finishFlight(result)
    }
  }
}
function render(){
  if(screen===title)title.update(time,stage==='descent'?(elapsed/2)**2:0)
  else if(screen===approach)approach.render(time,low)
  else if(screen===orbit){
    orbit.render(voyage.link,time,low,arrival/3)
    hud.update(voyage.link,practice,arrival)
    cockpit.update(voyage.link.race,!!modal,aligned)
  }
  else {world.render(time,low);hotbar?.update(stage==='surface'&&world.onFoot)}
  renderer.render(screen.scene,screen.camera)
  radio.update({stage:stage==='flight'||stage==='approach'?'orbit':stage,time,paused:!!modal,
    thrust:stage==='descent'?1:stage==='approach'?Math.min(approach.snapshot().speed/190,1):0,
    ...(stage==='surface'?world.audio():{})})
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
    if(stage==='flight')cockpit.update(voyage.link.race,true)
  }
  requestAnimationFrame(frame)
}
function snapshot(){
  const r=voyage.link.race
  return {ready,stage,modal,low,mode:journey.mode,saveStatus:journey.status(),paused:!!modal,response:tune.response,...world?.snapshot(),
    practice,selected,arrival,flight:r&&{gate:r.next,elapsed:r.elapsed,speed:r.ship.speed,score:r.score,hits:r.hits,ammo:r.ship.ammo,startGate:r.startGate,result:r.result},
    signals,approach:stage==='approach'?approach.snapshot():null,wins:voyage.link.summary().wins}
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
