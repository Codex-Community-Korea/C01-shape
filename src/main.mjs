import {WebGLRenderer} from 'three'
import {bindings,connect,fitView} from './pilot/controls.mjs'
import {createRadio} from './art/radio.mjs'
import {createWorld} from './surface/world.mjs'
import {createTitle} from './art/title.mjs'
import {el,show,button,dialog,icon,bindMenu,toast} from './interface/ui.mjs'
import {manual} from './interface/manual.mjs'
import {createHotbar} from './interface/hotbar.mjs'
import {lumi} from './interface/lumi.mjs'
import {workbench} from './interface/workbench.mjs'
import {maintenance} from './interface/maintenance.mjs'
import {saveConflict} from './campaign/save.mjs'
import {demoStart} from './campaign/demo.mjs'
import {createDemoHud,demoMenu} from './interface/demo.mjs'
import {createTrial} from './campaign/trial.mjs'
import {createJourney} from './campaign/journey.mjs'
import {createReturn} from './campaign/return.mjs'
import {createPursuit} from './race/pursuit.mjs'
import {createPursuitView} from './art/pursuit.mjs'
import {createPursuitHud,pursuitDebrief} from './interface/pursuit.mjs'
import {tracks} from './race/tracks.mjs'
import {createLessons} from './race/lessons.mjs'
import {createRace} from './race/race.mjs'
import {createTraining} from './race/training.mjs'
import {createFlightAudio} from './race/audio.mjs'
import {createOrbit} from './art/earth.mjs'
import {createApproach} from './art/kite-approach.mjs'
import {createKiteFlight} from './art/kite-flight.mjs'
import {kiteBay} from './interface/kite-bay.mjs'
import {createKiteDeck} from './interface/kite-deck.mjs'
import {encodeFit} from './pilot/kite-fit.mjs'
import {createFlightHud} from './interface/flight-hud.mjs'
import {hangar} from './interface/hangar.mjs'
import {debrief} from './interface/debrief.mjs'
import {slots} from './interface/slots.mjs'
import {createTouch} from './interface/touch.mjs'
import './interface/game.css'
import './interface/terraform.css'
import './interface/hud.css'
import './interface/suit.css'
import './interface/chart.css'
import {mountSortie} from './sortie/index.mjs'
import {createCraft} from './pilot/craft.mjs'
import * as pilot from './pilot/flight.mjs'
import * as intercept from './race/intercept.mjs'
import './interface/sortie.css'

const canvas=el('universe'), radio=createRadio(), touch=createTouch()
const codes=[...bindings,'Backspace','KeyE','KeyO','KeyI','KeyQ','KeyY','KeyN','KeyU','KeyL','KeyB','KeyM','KeyJ','KeyP','KeyH','KeyV','KeyT','KeyX','KeyZ','ArrowRight','ArrowLeft','ArrowUp','ArrowDown']
const tune={response:8}
const title=createTitle()
const demoParam=new URLSearchParams(location.search).get('demo')
const demoOnly=['1','repair','launch'].includes(demoParam)
let demoId='',demoHud
const demoActions=new Set(['demo-menu','demo-retry','demo-repair','demo-launch','close','sound',
  'settings','quality','pause','home','launch','abort','retry','reselect','surface','skip'])
let world, hotbar, storage
try{storage=window.localStorage}catch{}
const journey=createJourney(storage)
const hud=createFlightHud(), training=createTraining()
const cockpit=createFlightAudio(), deck=createKiteDeck()
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let bay,kiteScene
const kiteActive=()=>!!kiteScene&&screen===kiteScene
let aligned=false
let approach,signals=0,pursuit,pursuitView,pursuitHud,lessons,splash
let voyage=createReturn(), orbit, selected=0, practice=false, arrival=0, fromResult=false
const loadout=()=>practice?{engine:0,gyro:0,shield:0,missile:1}:world.work.economy.upgrades
let lastSave=-Infinity,lastStamp='',saveWarning=''
function saveProgress(data,manual=false){
  if(trial.active||demoId||demoOnly)return false
  const ok=journey.save(data&&{...data,signals})
  const msg=journey.status()
  if(!ok&&msg===saveConflict){
    // Stop this tab before it can launch or settle another copy of the old flight.
    home()
    toast(msg)
    return false
  }
  if(manual||(!ok&&saveWarning!==msg))toast(msg)
  saveWarning=ok?'':msg
  return ok
}
function checkpoint(manual=false){
  if(trial.active||demoId||demoOnly||!journey.active||practice||modal==='sortie')return
  if(stage==='flight'||stage==='liftoff'||stage==='summary'&&modal==='hangar')return saveProgress(voyage.pack(world.checkpoint()),manual)
  if(stage!=='surface')return
  lastSave=time
  lastStamp=world.stamp()
  const ground=world.checkpoint()
  const history=voyage.pack(ground)
  // Keep the flight record after choosing to explore Mars again.
  return saveProgress(history?{...history,stage:'surface'}:ground,manual)
}
function enterDemo(id){
  if(trial.active||(!demoId&&stage!=='intro'))return
  const saved=demoStart(id)
  if(!saved)return
  close()
  demoId=id
  practice=fromResult=false
  selected=signals=arrival=0
  saveWarning=''
  voyage=createReturn()
  world??=createWorld({radio,tune,open,canvas})
  demoHud??=createDemoHud()
  change('surface',world)
  world.restore(saved)
  last=performance.now()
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
      if(stage==='intro')return
      render()
      open('pause')
      return
    }
    if(voyage.hasFlight&&saved.stage==='return'){
      // The result remains pending until the player chooses to return to Mars.
      const last=voyage.link.summary().last
      if(last?.outcome==='success'){
        // Reconstruct only the view. Never settle a restored ticket again.
        const view=last.kiteFit?(kiteScene??=createKiteFlight()):(orbit??=createOrbit())
        const race=createRace({...last})
        Object.assign(race,{next:race.gates.length,elapsed:last.elapsed,rocks:[],result:last})
        Object.assign(race.ship,{z:-last.distance,x:0,y:0,speed:0})
        splash={race}
        change('summary',view)
      }else change('summary',world)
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
  else if(paused && stage==='intro' && modal!=='sortie')controls.pause(false)
  else if(!paused && modal==='pause')close()
},codes)
// The two public slices never inherit the lab or the field panel.
const demoRestricted=()=>demoOnly||!!demoId||modal==='demo-menu'
const labKeys=new Set(['F2','F4','F6','F8','PageUp','PageDown','Backquote','IntlBackslash'])
window.addEventListener('keydown',event=>{
  if(!demoRestricted()||!labKeys.has(event.code)&&event.key!=='₩'&&event.key!=='`')return
  event.preventDefault()
  event.stopImmediatePropagation()
},true)
function restrictPanel(){
  const panel=document.querySelector('[data-debug="true"]')
  if(panel)panel.hidden=panel.inert=demoRestricted()
}
const trial=createTrial({
  read:()=>({world,stage,modal}),home,open,close,redraw:render,
  clear(){controls.clear();touch.clear();world?.clearInput();acc=0},
  begin(saved,config){
    close()
    practice=fromResult=false
    signals=arrival=0
    saveWarning=''
    selected=config.ship
    voyage=createReturn()
    world??=createWorld({radio,tune,open,canvas})
    hotbar??=createHotbar(world.work,world.suit,act)
    change('surface',world)
    world.restore(saved)
    if(saved.player.seated)world.land(false)
    last=performance.now()
  }
})
function fit(){
  renderer.shadowMap.enabled=screen===world&&!low
  fitView(renderer,screen.camera,innerWidth,innerHeight,low)
  document.body.classList.toggle('touch',navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches)
}
function change(next,target){
  if(next!=='summary')splash=null
  if(stage==='descent')title.reset()
  if(kiteActive()&&target!==kiteScene)kiteScene.silence()
  if(stage==='liftoff'&&screen===world)world.endLiftoff()
  if(stage==='pursuit')pursuitView.reset()
  world?.clearInput()
  stage=next
  screen=target
  elapsed=acc=0
  controls.clear()
  touch.clear()
  hud.show(stage==='flight')
  deck.show(stage==='flight'&&kiteActive())
  pursuitHud?.show(stage==='pursuit')
  approach?.show(stage==='approach')
  if(stage!=='flight')cockpit.update(null)
  show('intro',stage==='intro')
  show('hud',stage==='surface')
  if(stage!=='surface'||!demoId)demoHud?.hide()
  const cinematic=stage==='descent'||stage==='liftoff'
  show('cine',cinematic)
  show('system',!cinematic)
  show('pause',stage!=='intro')
  trial.visibility()
  restrictPanel()
  show('toast',false)
  fit()
  canvas.focus({preventScroll:true})
}
function home(){
  if(trial.active||demoId){
    trial.stop()
    world.reset()
  }
  close()
  demoId=''
  practice=fromResult=false
  voyage=createReturn()
  change('intro',title)
  if(demoOnly){
    show('menu',false)
    open('demo-menu')
    return
  }
  journey.load()
  choose(journey.available)
}
function closeBay(){
  bay?.dispose()
  bay=null
}
function close(){
  closeBay()
  const leavingDemoMenu=modal==='demo-menu'
  modal=''
  if(leavingDemoMenu)restrictPanel()
  show('sheet',false)
  el('sheet').replaceChildren()
  controls.pause(false)
  touch.clear()
  hud.clear()
  pursuitHud?.clear()
  approach?.clear()
  canvas.focus({preventScroll:true})
}
function open(name){
  if((demoOnly||demoId)&&!['demo-menu','pause','settings','hangar','result'].includes(name))return
  deck.clear()
  closeBay()
  if(kiteActive())kiteScene.silence()
  world?.clearInput()
  modal=name
  show('toast',false)
  controls.pause(true)
  touch.clear()
  hud.clear()
  pursuitHud?.clear()
  approach?.clear()
  const back=button('close','돌아가기','Esc')
  if(name==='demo-menu'){
    restrictPanel()
    demoMenu()
    if(demoOnly&&stage==='intro')el('sheet').querySelector('[data-act="close"]').remove()
    return
  }
  if(demoId&&name==='pause'){
    dialog('STARFALL　 /　 DEMO','데모 일시정지','',
      button('close','계속하기','Esc','primary')+
      (stage==='flight'&&!voyage.link.race.result?button('abort','비행 중단','C'):'')+
      button('demo-retry','이 구간 다시 시작')+button('demo-menu','구간 선택')+
      button('settings','설정')+(demoOnly?'':button('home','데모 종료')))
    return
  }
  if(name==='testdeck')trial.deck()
  if(name==='hangar'){
    if(practice||trial.active||demoId)hangar(selected,loadout(),practice,training.startGate,{distance:training.distance,track:training.track})
    else{
      selected=0
      const economy=world.work.economy
      bay=kiteBay({economy,muted:radio.muted,low,ground:stage==='surface'&&!fromResult,
        onInstall(id){
          if(stage!=='surface'||fromResult||!world.nearShip()||!world.work.install(id))return false
          checkpoint()
          return true
        },
        onChange(next){
          economy.kite={frame:next.frame,weapon:next.weapon,barrier:next.barrier}
          checkpoint()
        }
      })
    }
  }
  if(demoId&&name==='hangar')el('sheet').querySelector('[data-act="sortie"]')?.remove()
  if(name==='pursuit-result')pursuitDebrief(pursuit)
  if(name==='result'){
    const summary=voyage.link.summary()
    if(practice){
      summary.practiceBest={[training.startGate]:training.best}
      summary.rehearsing=training.rehearsing
    }
    debrief(summary.last,summary,practice?null:{...world.checkpoint(),signals},practice?'':saveWarning)
    if(!practice&&!trial.active&&!demoId){
      const reselect=el('sheet').querySelector('[data-act="reselect"]')
      if(reselect)reselect.textContent='KITE 01 정비창'
      if(summary.last?.kiteFit)deck.record(voyage.records.progress(summary.last),summary.last)
    }
    if(demoId){
      const actions=el('sheet').querySelector('.actions')
      actions.querySelector('[data-act="sortie"]')?.remove()
      const again=actions.querySelector('[data-act="surface"]')
      again.dataset.act='demo-retry'
      again.textContent='이 구간 다시 시작'
      const exit=actions.querySelector('[data-act="home"]')
      exit.dataset.act='demo-menu'
      exit.textContent='구간 선택'
    }
  }
  if(name==='slots')slots(journey)
  if(name==='new'||name==='quick')slots(journey,name)
  if(name==='lumi')lumi(world.work,world.snapshot())
  if(name==='workbench')workbench(world.work,world.suit)
  if(name==='base')world.base.menu(world.work)
  if(name==='chart')world.chart()
  if(name==='maintenance')maintenance(world.work,world.nearShip())
  if(name==='guide')manual(stage,stage==='surface'&&world.trip.riding)
  if(name==='pause')dialog('MISSION PAUSED','일시정지','',button('close','계속하기','Esc','primary')+
    (practice&&stage==='flight'&&!voyage.link.race.result?
      button('practice-rewind',voyage.link.race.next?'직전 게이트로':'출발점에서 연습','기록 제외')+
      button('practice-restart','선택 구간 재시작','R'):'')+
    (stage==='flight'&&!voyage.link.race.result?button('abort','비행 중단',kiteActive()?'Backspace':'C'):'')+
    (stage==='pursuit'?button('pursuit-retry','훈련 다시 시작','R')+button('end-pursuit','훈련 중단','C'):'')+
    (stage==='surface'&&!trial.active?button('save','진행 저장',journey.mode==='campaign'?'여정':'탐사'):'')+
    (trial.camera||trial.hidden?button('lab-return','촬영 종료','₩'):'')+
    button('testdeck','테스트 모드',trial.active?'₩':'새 탭')+
    (trial.active?button('lab-retry','현재 단계 다시','Shift + ₩'):'')+
    button('guide','조작법')+button('settings','설정')+button('home',trial.active?'테스트 종료':'제목 화면'))
  if(name==='save-exit')dialog('CHECKPOINT','저장하지 못했습니다',
    '<p>'+journey.status()+'<br>지금 나가면 마지막 저장 이후의 진행을 잃습니다.</p>',
    button('home','다시 저장하고 나가기','','primary')+
    button('close',voyage.link.race?.result&&stage==='flight'?'결과로 돌아가기':'게임으로 돌아가기','Esc')+
    button('discard','저장 없이 나가기'))
  if(name==='settings')dialog('SYSTEM','설정','',button('quality','화질',low?'성능 우선':'선명하게')+button('sound','음향',radio.muted?'꺼짐':'켜짐')+back)
}
function flightPractice(rewind=false){
  const startGate=rewind?training.rewind(voyage.link.race):training.restart()
  voyage=createReturn()
  voyage.link.launch({repaired:false,upgrades:loadout()},{
    index:selected,practice:true,startGate,distance:training.distance,track:training.track,progress:{seed:1220}
  })
  fly()
  if(rewind)toast('게이트 '+(startGate+1)+'부터 연습 · 기록 제외')
}
function freeFlight(retry=false,teach=false){
  close()
  if(!retry)lessons=teach?createLessons():null
  else if(!lessons?.state.done)lessons?.reset()
  if(retry)pursuit.restart()
  else pursuit=createPursuit({index:selected,modules:loadout(),seed:1220})
  pursuitView??=createPursuitView()
  pursuitHud??=createPursuitHud()
  pursuitView.reset()
  change('pursuit',pursuitView)
  radio.play('launch')
}
async function launchKite(){
  const source=bay
  if(!source||!world.work.economy.repaired||!world.nearShip())return
  // Unlock the sound while the original click still counts as a user gesture.
  kiteScene??=createKiteFlight()
  kiteScene.unlock()
  if(!await source.depart()||source!==bay||modal!=='hangar')return
  const e=world.work.economy
  selected=0
  voyage.link.launch(e,{index:0,escape:true,distance:5160,
    kiteFit:encodeFit(e.upgrades,e.kite),progress:{seed:1220,surveySignals:signals}})
  fly(true)
}
function fly(launchScene=false){
  close()
  cockpit.unlock()
  aligned=false
  fromResult=false
  arrival=0
  const kite=!!voyage.link.race.kiteFit
  const view=kite?(kiteScene??=createKiteFlight()):(orbit??=createOrbit())
  if(kite)kiteScene.unlock()
  if(launchScene&&!reduced.matches){
    change('liftoff',kite?view:world)
    el('cineText').textContent='루미　/　주 엔진 점화. 지구로 돌아갑니다.'
  }else change('flight',view)
  checkpoint()
  if(stage!=='intro')radio.play('launch')
}
function finishFlight(receipt){
  if(!receipt?.fresh)return
  if(practice)training.record(receipt)
  else checkpoint()
  if(stage==='intro')return
  if(kiteActive()&&(receipt.outcome==='success'||voyage.link.race.wreck)){
    hud.show(false)
    deck.show(false)
    show('cine')
    show('system',false)
    el('cineText').textContent=voyage.link.race.wreck?'루미　/　기체 파손. 비상 신호 송신 중.':'루미　/　지구 재진입. 착수 준비하세요.'
  }else if(receipt.outcome!=='success'){
    radio.play('error')
    open('result')
  }
}
function finishLanding(){
  const wreck=!!voyage.link.race.wreck
  arrival=wreck?3.6:kiteActive()?10:3
  show('cine',false)
  show('system')
  radio.play(wreck?'error':'land')
  open('result')
}
function returnToMars(){
  close()
  fromResult=false
  change('surface',world)
  checkpoint()
}
// Combat owns its canvas and input. Leave the underlying dialog, scroll
// position, flight receipt and save slot untouched while it is active.
let sortie
function combat(){
  if(modal==='sortie')return
  const origin=modal
  const restoreBay=!!bay
  closeBay()
  const titleEntry=stage==='intro'&&!origin
  const receipt=origin==='result'?voyage.link.summary().last:null
  const game=el('game')
  const trigger=(origin?el('sheet'):el('menu')).querySelector('[data-act="sortie"]')
  const root=document.createElement('div')
  root.id='sortie'
  root.setAttribute('aria-label','화성 돌파전')
  root.tabIndex=-1
  document.body.append(root)
  modal='sortie'
  world?.clearInput()
  controls.pause(true)
  touch.clear()
  hud.clear()
  game.inert=canvas.inert=true
  root.focus({preventScroll:true})
  // A touch release may synthesize a click on the control revealed beneath
  // this canvas. Consume only that click, never a fresh key or pointer press.
  let touching=false
  root.addEventListener('pointerdown',e=>{touching=e.pointerType==='touch'},true)
  root.addEventListener('pointerup',()=>{touching=false},true)
  root.addEventListener('pointercancel',()=>{touching=false},true)
  function onFinish(report){
    if(!root.isConnected)return
    if(touching){
      const release=new AbortController()
      const opts={capture:true,signal:release.signal}
      const clear=()=>release.abort()
      window.addEventListener('pointerdown',clear,opts)
      window.addEventListener('keydown',clear,opts)
      const block=e=>{e.preventDefault();e.stopImmediatePropagation()}
      window.addEventListener('pointerover',e=>{if(e.pointerType==='touch')block(e)},opts)
      window.addEventListener('mousedown',block,opts)
      window.addEventListener('click',e=>{clear();if(e.detail)block(e)},opts)
    }
    root.remove()
    sortie=null
    game.inert=canvas.inert=false
    modal=origin
    last=performance.now()
    acc=0
    controls.pause(!!origin&&stage!=='intro')
    if(restoreBay)open('hangar')
    const focus=(restoreBay?el('sheet').querySelector('[data-act="sortie"]'):trigger)??canvas
    focus.focus({preventScroll:true})
    if(report?.status==='clear')toast('돌파 성공　·　'+report.score.toLocaleString('ko-KR')+'점　·　'+report.kills+'격파')
  }
  try{
    sortie=mountSortie(root,{pilot,intercept,createCraft},{
      index:titleEntry?1:receipt?.index??selected,
      modules:titleEntry?undefined:{...(receipt?.modules??loadout())},
      selectable:titleEntry,low,muted:radio.muted,onFinish
    })
  }catch(error){
    onFinish()
    toast('전투 화면을 열지 못했습니다.')
    console.error(error)
  }
}
function act(action){
  if(trial.active&&action.startsWith('demo-'))return
  if(demoRestricted()&&!demoActions.has(action)&&!/^ship-[0-5]$/.test(action))return
  radio.unlock()
  radio.play('select')
  if(!demoRestricted()&&trial.handle(action))return
  if(action.startsWith('route-')){close();world.route(action.slice(6));checkpoint();return}
  if(action.startsWith('ship-')&&(practice||trial.active||demoId)){selected=Number(action.slice(-1));open('hangar');return}
  if(action.startsWith('track-')){
    const i=tracks.findIndex(t=>t.id===training.track)
    const next=(i+(action==='track-prev'?-1:1)+tracks.length)%tracks.length
    training.prepare(training.distance,tracks.find(t=>t.id===action.slice(6))?.id??tracks[next].id)
    open('hangar')
    return
  }
  if(action.startsWith('distance-')){training.prepare(Number(action.slice(9)),training.track);open('hangar');return}
  if(action.startsWith('gate-')){training.move(action==='gate-prev'?-1:1);open('hangar');return}
  if(action.startsWith('fresh-')||action.startsWith('load-')){enter(action.split('-')[1]);return}
  if(action.startsWith('base-')){close();world.buildAction(action);return}
  if(action.startsWith('install-')||action.startsWith('find-')){
    const [kind,id]=action.split('-')
    if(bay&&stage!=='surface')returnToMars()
    else close()
    if(kind==='install'&&world.nearShip())world.work.install(id)
    else {world.work.track(id);toast('루미가 필요한 재료를 표시합니다.')}
    return
  }
  switch(action){
    case 'sortie':combat();break
    case 'demo-menu':open('demo-menu');break
    case 'demo-repair':case 'demo-launch':enterDemo(action.slice(5));break
    case 'demo-retry':if(demoId)enterDemo(demoId);break
    case 'lessons':if(practice)freeFlight(false,true);break
    case 'skip-lessons':lessons?.skip();break
    case 'freeflight':if(practice)freeFlight();break
    case 'pursuit-retry':freeFlight(true);break
    case 'end-pursuit':pursuit.abort();open('pursuit-result');break
    case 'practice-restart':case 'practice-rewind':
      if(modal==='pause'&&practice&&stage==='flight'&&!voyage.link.race.result)flightPractice(action==='practice-rewind')
      break
    case 'practice':
      if(stage==='pursuit')change('intro',title)
      practice=true
      fromResult=false
      selected=0
      training.select(0)
      voyage=createReturn()
      open('hangar')
      break
    case 'reselect':
      fromResult={selected,restore:training.captureSelection()}
      if(practice)training.restart()
      open('hangar')
      break
    case 'hangar':open('hangar');break
    case 'launch':
      if(practice){flightPractice();break}
      if(trial.active||demoId){
        if(!world.work.economy.repaired||!world.nearShip())return
        voyage.link.launch({repaired:true,upgrades:loadout()},{
          index:selected,sandbox:true,escape:true,distance:5160,progress:{seed:1220}
        })
        fly(true)
        break
      }
      launchKite().catch(error=>{
        console.error(error)
        if(modal==='hangar')open('hangar')
        toast('출격 준비를 완료하지 못했습니다.')
      })
      break
    case 'retry':
      if(practice)flightPractice()
      else {voyage.link.retry();fly()}
      break
    case 'abort':finishFlight(voyage.link.abort());break
    case 'surface':returnToMars();break
    case 'point':case 'scan':close();world.point(action==='point');break
    case 'tool-1':world.work.toggleDrill();break
    case 'tool-2':case 'tool-3':case 'tool-4':
      toast(world.suit.use(['oxygen','kit','water'][Number(action.at(-1))-2]).message)
      break
    case 'chart':case 'lumi':case 'workbench':case 'base':case 'maintenance':open(action);break
    case 'relay':case 'tow':close();world.service(action);checkpoint();break
    case 'recover':close();world.recover();checkpoint();break
    case 'record':world.trip.survey.toggle();world.chart();break
    case 'settings':case 'guide':case 'pause':open(action);break
    case 'close':
      if(modal==='demo-menu'&&demoOnly&&stage==='intro')break
      if(modal==='demo-menu'&&stage==='flight'&&voyage.link.race.result){open('result');break}
      if(modal==='testdeck'&&!trial.active&&stage!=='intro'){open('pause');break}
      if(modal==='pursuit-result'){home();break}
      if(modal==='result'){if(practice)home();else returnToMars()}
      else if(modal==='save-exit'&&stage==='flight'&&voyage.link.race?.result)open('result')
      else if(modal==='hangar'&&fromResult){
        selected=fromResult.selected
        fromResult.restore()
        fromResult=false
        open('result')
      }
      else if(modal==='hangar'&&practice)home()
      else close()
      break
    case 'save':close();checkpoint(true);break
    case 'home':
      if(checkpoint()!==false)home()
      // A tab conflict already sent us home with its own warning.
      else if(stage!=='intro')open('save-exit')
      break
    case 'discard':if(modal==='save-exit')home();break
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
      if(stage==='liftoff'){change('flight',kiteActive()?kiteScene:orbit);break}
      if(stage==='flight'&&kiteActive()&&voyage.link.race.result){finishLanding();break}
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
  if(stage==='pursuit'){
    const keys= pursuitHud.read()
    f.x=keys.x||f.x
    f.z=keys.z||Number(f.held.has('KeyW'))-Number(f.held.has('KeyS'))
    f.rise=keys.rise||Number(f.held.has('ArrowUp'))-Number(f.held.has('ArrowDown'))
    f.roll=Number(f.held.has('KeyE'))-Number(f.held.has('KeyQ'))
    f.align||=keys.align
    f.boost||=keys.boost
    if(keys.challenge)f.pressed.add('KeyJ')
    if(keys.abort)f.pressed.add('KeyC')
    if(keys.restart)f.pressed.add('KeyR')
  }
  if(stage==='flight'){
    const flightPad=hud.read()
    f.x=flightPad.x||f.x
    f.z=flightPad.z||f.z
    f.align||=flightPad.align
    f.boost||=flightPad.boost
    f.fire||=flightPad.fire
    f.roll=flightPad.roll||Number(f.held.has('KeyE'))-Number(f.held.has('KeyQ'))
    if(kiteActive()&&!voyage.link.race.result)deck.input(f)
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
    else if(result.landed){
      change('surface',world)
      world.land(false)
      checkpoint()
      radio.play('land')
    }else if(result.done){
      change('descent',title)
      el('cineText').textContent='루미　/　궤도 신호 '+signals+'개 수신. 비상 착륙 지점을 탐색합니다.'
      radio.play('launch')
    }
  }else if(stage==='descent'){
    if(f.pressed.has('Space'))act('skip')
    else if(elapsed>=6.4){change('surface',world);world.land(false);checkpoint();radio.play('land')}
    else if(elapsed>=2.8){
      if(screen!==world){title.reset();screen=world;fit()}
      world.descent(elapsed-2.8)
    }
  }else if(stage==='liftoff'){
    if(kiteActive()&&f.pressed.has('Backspace')){
      change('flight',kiteScene)
      finishFlight(voyage.link.abort())
    }else if(f.pressed.has('Space')||elapsed>=(kiteActive()?4.25:3))act('skip')
  }else if(stage==='pursuit'){
    if(f.pressed.has('KeyC')){pursuit.abort();open('pursuit-result');return}
    if(f.pressed.has('KeyR')){freeFlight(true);return}
    const learning=lessons&&!lessons.state.done
    if(learning){
      if(f.pressed.has('Space'))lessons.skip()
      if(f.align&&!f.x)f.guide={x:pursuit.ship.x,y:0,z:pursuit.ship.z-210}
    }
    if(!learning&&f.pressed.has('KeyJ')&&pursuit.mode==='free'){pursuit.challenge();pursuitView.reset();radio.play('scan')}
    if(pursuit.step(f,dt))open('pursuit-result')
    else if(learning&&lessons.step(f,pursuit.ship,dt).done){
      radio.play('scan')
      toast('조종 교습 완료')
    }
  }else if(stage==='surface'){
    f.story=journey.mode!=='explore'
    world.step(f,dt)
    if(!trial.active&&!demoId&&stage==='surface'&&(lastStamp!==world.stamp()||time-lastSave>=12))checkpoint()
  }else if(stage==='flight'){
    const {link}=voyage
    const race=link.race
    if(practice&&!race.result){
      if(f.pressed.has('Backspace')){flightPractice(true);return}
      if(f.pressed.has('KeyR')){flightPractice();return}
    }
    if(race.result){
      const duration=race.wreck?3.6:kiteActive()?10:3
      arrival=Math.min(duration,arrival+dt)
      if(arrival>=duration||kiteActive()&&(f.pressed.has('Space')||reduced.matches))finishLanding()
    }else{
      aligned=!!f.align&&!f.x
      const result=f.pressed.has(kiteActive()?'Backspace':'KeyC')?link.abort():link.step(f,dt)
      if(result)finishFlight(result)
    }
  }
}
function render(){
  if(screen===title){
    if(stage==='descent')title.reentry(elapsed/2.8,time,low)
    else title.update(time)
  }else if(kiteActive()){
    const link=splash??voyage.link
    const ignition=stage==='liftoff'
    const descent=link.race.result?.outcome==='success'
    const phase=ignition?'ignition':descent?'descent':'flight'
    const progress=splash?1:ignition?elapsed/4.25:arrival/(link.race.wreck?3.6:10)
    kiteScene.render(link,time,low,progress,phase,{view:deck.view,muted:radio.muted,paused:!!modal||!!splash})
    if(!ignition&&!link.race.result){
      hud.update(link,false,0)
      deck.update(link.race)
      cockpit.update(link.race,!!modal,aligned)
    }else cockpit.update(null)
  }else if(stage==='liftoff')world.liftoff(elapsed/3,time,selected,low)
  else if(stage==='pursuit'){
    pursuitView.render(pursuit,time,low)
    pursuitHud.update(pursuit,lessons?.state)
  }
  else if(screen===approach)approach.render(time,low)
  else if(screen===orbit&&splash)orbit.render(splash,time,low,1)
  else if(screen===orbit){
    orbit.render(voyage.link,time,low,arrival/3)
    hud.update(voyage.link,practice,arrival,training.rehearsing)
    cockpit.update(voyage.link.race,!!modal,aligned)
  }
  else {
    world.render(time,low)
    hotbar?.update(!demoId&&stage==='surface'&&world.onFoot)
    if(demoId&&stage==='surface')demoHud.update(demoId,world.snapshot())
  }
  renderer.render(screen.scene,screen.camera)
  radio.update({stage:stage==='flight'||stage==='approach'||stage==='pursuit'?'orbit':stage,time,paused:!!modal,
    thrust:stage==='descent'||stage==='liftoff'?1:stage==='pursuit'?Math.min(1,pursuit.ship.speed/250):stage==='approach'?Math.min(approach.snapshot().speed/190,1):0,
    ...(stage==='surface'?world.audio():{})})
}
function frame(now){
  const dt=Math.min(.15,(now-last)/1000)
  last=now
  const budget=!modal&&!document.hidden?trial.slice(dt):0
  if(budget>0){
    if(trial.paused)acc=0
    acc+=budget
    while(acc>=1/60 && !modal){acc-=1/60;tick(1/60)}
    render()
  }else{
    acc=0
    radio.update({stage,time,paused:true})
    if(stage==='flight')cockpit.update(voyage.link.race,true)
    if(kiteActive())kiteScene.silence()
  }
  trial.update(dt)
  requestAnimationFrame(frame)
}
function snapshot(){
  const r=voyage.link.race
  const mode=demoId||demoOnly?'demo':trial.active?'test':journey.mode
  const saveStatus=mode==='demo'?'데모 · 저장 안 함':trial.active?'테스트 · 저장 안 함':journey.status()
  return {ready,stage,modal,low,demoId,mode,trial:trial.snapshot(),saveStatus,paused:!!modal||trial.paused,response:tune.response,...world?.snapshot(),
    kite:kiteActive()?{...deck.snapshot(),fit:(splash?.race??r)?.kiteFit}:world?.work.economy.kite,
    sortie:sortie?.snapshot(),practice,selected,arrival,rehearsing:practice&&training.rehearsing,
    splashdown:!!splash,lesson:stage==='pursuit'?lessons?.state:null,
    pursuit:stage==='pursuit'?{mode:pursuit.mode,elapsed:pursuit.elapsed,target:pursuit.target,score:pursuit.score,result:pursuit.result}:null,
    flight:r&&{track:r.track,distance:r.distance,escape:r.escape,centered:r.centered,offCourse:r.offCourse,gate:r.next,elapsed:r.elapsed,speed:r.ship.speed,score:r.score,hits:r.hits,ammo:r.ship.ammo,startGate:r.startGate,result:r.result},
    signals,approach:stage==='approach'?approach.snapshot():null,wins:voyage.link.summary().wins}
}
window.addEventListener('pagehide',()=>checkpoint())
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()})
window.addEventListener('resize',()=>{fit();render()})
window.addEventListener('pointerdown',radio.unlock,{once:true})
window.addEventListener('keydown',radio.unlock,{once:true,capture:true})
canvas.addEventListener('contextmenu',e=>e.preventDefault())
if(demoOnly&&demoParam!=='1')enterDemo(demoParam)
else{
  home()
  if(!demoOnly)trial.boot()
}
render()
ready=true
show('loading',false)
if(import.meta.env.DEV){
  if(demoOnly)window.render_game_to_text=()=>JSON.stringify(snapshot())
  else import('./dev.mjs').then(({attachPanel})=>attachPanel(tune,codes,snapshot)).then(restrictPanel)
}
requestAnimationFrame(frame)
