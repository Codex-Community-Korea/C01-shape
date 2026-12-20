import {displayField} from '../planet/field-display.mjs'
import {fieldLine,fieldTitle} from '../planet/field-radio.mjs'
import {playFieldSound} from '../planet/field-sound.mjs'
import {createSupplies} from '../planet/supplies.mjs'
import {PerspectiveCamera,Scene,HemisphereLight} from 'three'
import {demoInput,demoLimit} from '../campaign/demo.mjs'
import {createLander} from '../art/lander.mjs'
import {createResidents} from '../art/residents.mjs'
import {createJellyFriend} from '../pilot/jelly-friend.mjs'
import {createGroundDetail} from '../art/ground-detail.mjs'
import {createCamp} from '../art/camp.mjs'
import {createDirector} from '../art/camera-director.mjs'
import {createBase} from './base.mjs'
import {gardenState} from './terraform.mjs'
import {setWaterline,waterAt} from '../planet/waterline.mjs'
import {createDefense} from './defense.mjs'
import {createWildlife} from './wildlife.mjs'
import {createScanner} from '../art/lumi-scan.mjs'
import {createChart} from '../interface/chart.mjs'
import {createExpedition} from './expedition.mjs'
import {createRelayView} from '../art/relays.mjs'
import {createRoutes} from '../planet/routes.mjs'
import {createGuidance} from '../planet/guidance.mjs'
import {createFieldSurvey} from './fieldwork.mjs'
import {createSuit} from './suit.mjs'
import {createSuitHud} from '../interface/suit.mjs'
import {regionAt} from './regions.mjs'
import {createRegions} from '../art/regions.mjs'
import {createJetpack} from '../art/jetpack.mjs'
import {createLiftoff} from '../art/liftoff.mjs'
import {createBeacons} from '../art/beacons.mjs'
import {createImpact} from '../art/impact.mjs'
import {createSkid} from '../planet/skid.mjs'
import {createOutcrops} from '../planet/outcrops.mjs'
import {createEnvironment} from '../art/environment.mjs'
import {createGarage} from './garage.mjs'
import {createExtractor} from '../art/extractor.mjs'
import {createOutpost} from '../art/outpost.mjs'
import {createWork,cargo,checklist,affordable} from './work.mjs'
import {createAim} from './aim.mjs'
import {labels,deposits as resources,costs,drillReady} from './economy.mjs'
import {pinpoint} from '../interface/nav.mjs'
import {createDust} from '../art/touchdown.mjs'
import {createCrew} from '../art/crew.mjs'
import {createRamp} from '../art/ramp.mjs'
import {createTerrain,wrap,SIZE,distance,delta} from '../planet/terrain.mjs'
import {createExcavation} from '../planet/excavation.mjs'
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
export function createWorld({radio,tune,open,canvas}){
  const scene=new Scene(), camera=new PerspectiveCamera(58,1,.06,180)
  const terrain=createTerrain(1220)
  const field=createFieldSurvey(terrain,resources)
  const excavation=createExcavation(terrain,resources,field.steps)
  const ground=excavation.ground, scenery=createScenery(scene,ground)
  const camp=createCamp(scene,ground), director=createDirector(camera,ground,canvas,scene)
  let test=null,shot=null,greeting=false,god=false
  let lastObstacle
  function syncSites(force=false){
    const e=work.economy,previous=waterAt(ground)
    if(force||e.terra?.comet!=null||previous!==-Infinity){
      setWaterline(ground,gardenState(e,test?.id,hour<6||hour>=18))
      if(force||previous!==waterAt(ground))trip.survey.active(trip.park)
    }
    const last=base.sites.at(-1)
    if(force||last!==lastObstacle){
      lastObstacle=last
      trip.setSites([...camp.sites,...base.sites])
    }
  }
  const kite=createLander(),crew=createCrew(),rig=chase(camera)
  const launch=createLiftoff(scene,ground,camera,kite)
  const beacons=createBeacons(scene,ground), relayView=createRelayView(scene,ground)
  const pack=createJetpack(scene,crew.pilot)
  const residents=createResidents(scene,ground)
  const base=createBase(scene,ground,{camera,pilot:crew.pilot,toast,radio,getSuit:()=>suit})
  const nature=createWildlife(scene,ground,radio)
  let previousTime=0
  const trip=createExpedition(ground,toast)
  const routes=createRoutes(ground), regions=createRegions(scene,ground)
  const guidance=createGuidance(ground)
  const extended=SIZE===1536
  const supplies=extended?createSupplies():null
  function settle(){
    if(!supplies)return ''
    const items=supplies.receive(field.state.records,suit,work.economy.bag)
    if(items.length)routeRevision++
    return items.join(' · ')
  }
  let guide=null,refreshAt=0,defending=false,settlementLocked=false
  const defense=createDefense(scene,ground,camera,radio)
  let defenseSite=null
  const impact=createSkid(scene,ground,{...createImpact(scene,ground),camera})
  const outcrops=createOutcrops(scene,ground,resources,drillReady)
  const suit=createSuit(toast), suitHud=createSuitHud(suit)
  let routeInfo,pinnedRoute,routeRevision=0
  const garage=createGarage(scene,camera,ground,trip)
  const environment=createEnvironment(scene,ground,crew.pilot,trip,garage.car)
  const chart=createChart(ground)
  const scanner=createScanner(scene,ground)
  const work=createWork({radio,toast})
  const aim=canvas&&createAim(canvas,camera,ground,resources)
  function clearInput(){
    defense.clear()
    groundDetail.endPractice()
    jelly.clear()
    field.interrupt()
    aim?.clear()
    work.aim(null)
    // A dialog can read the target before the next simulation tick.
    if(work.target&&boarding.phase==='walking'&&!trip.riding)work.focus(boarding)
  }
  const tool=createExtractor(scene)
  const outpost=createOutpost(scene,ground,resources)
  const dust=createDust(scene,ground)
  const pad=ground.height(144,144)
  function dock(){
    return createBoarding({floor:ground.height,ship:{x:144,z:144,y:pad+1.3}})
  }
  let boarding=dock(),hour,yaw,pitch,height,story=false,limited=false
  const ramp=createRamp(boarding.ramp), fill=new HemisphereLight(0xcbdfff,0x904877,.3)
  scene.add(kite.root,crew.pilot,crew.lumi,ramp,fill)
  const jelly=createJellyFriend({scene,camera,ground,suit,work,trip,radio,nature,residents,camp,base,
    blocked:()=>director.active||limited||defending||base.firstBreath>0})
  let practiceAllowed=false
  const groundDetail=createGroundDetail({scene,camera,crew,ground,work,suit,trip,director,
    restricted:()=>limited||defending||base.firstBreath>0,
    practice:{canvas,aim,nature,residents,camp,base,toast,jelly:scene.getObjectByName('Jelly'),
      allowed:()=>practiceAllowed&&!defense.active&&!settlementLocked&&!greeting&&
        !nature.state.reply&&!(nature.state.range<=6.6&&(!nature.state.observed||nature.state.canGreet))}})
  function startDefense(){
    if(defense.active||limited||director.active)return false
    const site=work.economy.buildings.find(b=>b.kind==='greenhouse')
    if(!site)return false
    clearInput()
    work.cancel()
    scanner.reset()
    if(!defense.start(work.economy))return false
    defenseSite={x:site.x,y:ground.height(site.x,site.z),z:site.z}
    defending=true
    suitHud.update(false)
    show('toast',false)
    show('pin',false)
    scenery.resetShadow()
    return true
  }
  function leaveDefense(){
    defenseSite=null
    defending=false
    clearInput()
    work.focus(boarding)
    scenery.resetShadow()
  }
  function stopDefense(){
    defense.reset()
    if(defenseSite)leaveDefense()
  }
  function reset(saved){
    practiceAllowed=false
    stopDefense()
    settlementLocked=false
    scenery.resetShadow()
    environment.reset()
    director.stop()
    shot=null
    greeting=false
    launch.reset()
    limited=saved?.demo==='repair'||saved?.demo==='launch'
    clearInput()
    test=saved?.test?{...saved.test}:null
    camp.reset(test?.id)
    work.reset(saved?.economy)
    excavation.update(work.economy.depleted)
    if(saved?.tracking&&Object.hasOwn(costs,saved.tracking))work.track(saved.tracking)
    trip.reset(saved?.expedition)
    routes.reset(saved?.routes)
    field.reset(saved?.fieldwork)
    clearPin()
    defending=false
    routeInfo=null
    pinnedRoute=routes.targets().find(r=>r.id===saved?.pinnedRoute)?.id??null
    pack.reset()
    routeRevision=0
    suit.reset(saved?.suit)
    supplies?.reset(saved?.fieldwork?.paid)
    settle()
    residents.reset()
    god=false
    base.reset(test?.id,work.economy)
    syncSites(true)
    nature.reset(saved?.nature,trip,saved?.player)
    scanner.reset()
    garage.view.reset()
    dust.reset()
    boarding=dock()
    jelly.reset(boarding,saved?.jelly)
    groundDetail.reset(boarding,saved?.escort)
    story=false
    hour=saved?.hour??7.7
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
    work.focus(boarding)
  }
  function startCamera(config){
    clearInput()
    work.cancel()
    scanner.reset()
    const active=director.start(config,boarding.pilot)
    shot=active?config.shot??null:null
    nature.step(director.anchor??boarding.pilot,0,!active&&trip.riding)
    return active
  }
  function stopCamera(){
    director.stop()
    shot=null
    clearInput()
    work.focus(boarding)
    nature.step(boarding.pilot,0,trip.riding)
    trip.setAnimal(nature.state.anchor)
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
  function clearPin(){
    guidance.clear()
    guide=null
    refreshAt=0
  }
  function updateGuide(force=false){
    const pin=guidance.state.pin
    if(!pin||pinnedRoute||boarding.phase!=='walking'){guide=null;return}
    if(!force&&guide?.target===pin&&previousTime<refreshAt&&distance(boarding.pilot,pin)>=7)return
    const survey=trip.survey.state
    guide=guidance.guide(boarding.pilot,survey.trail,{
      posts:survey.posts,targets:pin.siteId?field.targets():undefined,records:field.state.records
    })
    refreshAt=previousTime+.38
    if(guide?.mode==='cancelled'||guide?.mode==='arrived'){
      // Site progress and station recovery already provide their own notifications.
      if(guide.mode==='arrived'&&!pin.siteId)toast(pin.name+' 도착')
      guide=null
    }
  }
  function showChart(){
    settle()
    updateGuide(true)
    chart(boarding.pilot,trip,nature.state,routes.targets(),trip.relays.state.relays,pinnedRoute,{
      paid:supplies?.save()??[],signal:field.signal(boarding.pilot),pin:guidance.state.pin,guide,onPin,fieldTargets:field.targets(),records:field.state.records
    })
  }
  function onPin(point){
    if(point){
      if(!guidance.pin(point))return
      if(extended&&pinnedRoute){pinnedRoute=null;routeRevision++}
    }else clearPin()
    showChart()
  }
  function route(id){
    const active=routes.targets().find(t=>t.id===id)
    if(!active)return
    pinnedRoute=pinnedRoute===id?null:id
    if(extended&&pinnedRoute)clearPin()
    updateGuide(true)
    routeRevision++
    toast(pinnedRoute?active.name+' · 로버 목표로 지정':'가까운 목표로 자동 안내')
  }
  function service(action){
    clearInput()
    work.cancel()
    trip.service(action,boarding,work.economy)
  }
  function surveyRoute(p,pressed){
    routeInfo=routes.update({x:p.x,z:p.z,yaw:trip.yaw,speed:trip.speed,riding:trip.riding,grounded:p.grounded},pressed)
    if(!routeInfo.advanced){
      if(pressed)toast(routeInfo.hint||'모든 원정을 완료했습니다.')
      return
    }
    let report=routeInfo.hint
    if(routeInfo.reward){
      const bag=work.economy.bag
      const items=Object.entries(routeInfo.reward.items)
      for(const [id,n] of items)bag[id]=(bag[id]??0)+n
      report+=' · '+items.map(([id,n])=>labels[id]+' +'+n).join(' · ')
    }
    // The route and its cargo must land in the same checkpoint.
    pinnedRoute=routeInfo.reward?null:routeInfo.target.id
    if(extended&&pinnedRoute)clearPin()
    routeRevision++
    toast(report)
    radio.play(routeInfo.reward?'build':'scan')
  }
  function investigate(p,input,dt,minedIce){
    if(defending)return
    const survey=trip.survey.state
    let recoveredIce
    if(extended&&!trip.riding&&!minedIce&&work.economy.depleted.includes('ice-10')){
      const polar=resources.find(r=>r.id==='ice-10')
      if(polar&&distance(p,polar)<=2.85)recoveredIce=polar
    }
    const siteId=guidance.state.pin?.siteId
    const result=field.step(p,input,dt,{riding:trip.riding,heading:rig.heading,survey,minedIce,recoveredIce,siteId})
    if(result.startRecording&&!survey.recording){
      trip.survey.toggle()
      trip.survey.sample(p,true)
    }
    if(result.advanced){
      const t=result.target
      if(siteId===t.id)updateGuide(true)
      const award=result.reward?settle():''
      const complete=extended&&result.archive&&supplies.save().includes('archive')
      toast(result.reward?'루미 · '+fieldLine(t.id,complete?'archive':'finish')+(award?' · '+award:''):
        fieldTitle(t.id)+' '+t.step+'/'+t.total+' · '+result.hint)
      if(!playFieldSound(radio,result,p,rig.heading,ground.size))radio.play(result.reward?'build':'scan')
    }else if(result.discovered){
      toast('루미 · '+result.discovered+' 발견 · '+fieldLine(result.discovery,'discover'))
      radio.play('scan')
    }else if(input.pressed.has('KeyK')&&!field.state.near){
      toast(field.signal(p)||'N 지도에서 조사 지점을 확인하세요.')
    }
  }
  function step(input,dt){
    practiceAllowed=input.surfacePractice===true
    settlementLocked=!!input.settlementLocked
    if(defense.active){
      // A failed round still owns all input until retry or withdrawal.
      const won=defense.step(input,dt)
      if(!defense.active)leaveDefense()
      return won
    }
    if(limited){
      // X is now a relay command. Only the extraction button stands in for E.
      for(const keys of [input.held,input.pressed]){
        keys?.delete('KeyX')
        if(work.economy.repaired){
          keys?.delete('KeyE')
          keys?.delete('KeyQ')
        }else if(keys?.has('TouchExtract'))keys.add('KeyE')
      }
      demoInput(input)
    }
    hour=(hour+dt/60+(input.pressed.has('KeyT')?12:0))%24
    greeting=false
    const prev=boarding.phase,p=boarding.pilot
    const wasOnFoot=prev==='walking'&&!trip.riding
    const e=work.economy
    story=!!input.story
    defending=!!input.defending
    if(director.active){
      // The camera can cross the whole map without driving, spending oxygen or mining.
      base.step(e,dt,hour)
      syncSites()
      if(!director.step(input,dt))stopCamera()
      else{
        director.render()
        nature.step(director.anchor,dt,false)
      }
      return
    }
    if(e.repaired&&!trip.riding&&input.pressed.has('Enter')&&['walking','seated'].includes(prev)){
      if(nearShip()){work.cancel();open('hangar')}
      else toast(settlementLocked?'기체 옆 발판에서 교신할 수 있습니다.':'기체 옆 발판으로 돌아가면 지구로 출격할 수 있습니다.')
      return
    }
    base.step(e,dt,hour)
    syncSites()
    nature.step(p,dt,trip.riding)
    trip.setAnimal(nature.state.anchor)
    input.region=limited?{mining:1}:regionAt(p)
    const rescue=suit.step(boarding,trip,input,dt,input.region,base.breathable(e))
    if(god)Object.assign(suit.state,{health:100,oxygen:100,jet:100})
    else if(rescue){recover();return}
    if(!limited)groundDetail.command(input.pressed,input.held)
    if(prev==='walking'){
      if(!trip.riding){
        const pressed=input.pressed
        if(pressed.has('KeyV')||pressed.has('KeyI')||input.story&&pressed.has('KeyE')){
          if(pressed.has('KeyI'))work.cancel()
          open(pressed.has('KeyI')?'workbench':'lumi')
          return
        }
        if(pressed.has('KeyX')||pressed.has('KeyZ')){service(pressed.has('KeyX')?'relay':'tow');return}
        if(input.story){
          input.held?.delete('KeyE')
          if(pressed.has('TouchExtract'))pressed.add('KeyE')
          if(input.held?.has('TouchExtract'))input.held.add('KeyE')
        }
        for(const [n,item] of [[2,'oxygen'],[3,'kit'],[4,'water']]){
          if(pressed.has('Digit'+n))toast(suit.use(item).message)
        }
      }
      if(input.pressed.has('KeyL')){
        const event=nature.observe(p,trip.riding)
        // Reply progress starts at zero. Keep the pin off on that first tick too.
        greeting=!!event.greeted
        toast(event.message)
      }
      if(!trip.riding&&(input.pressed.has('KeyB')||input.pressed.has('KeyE')&&work.target?.id==='construct')){
        work.cancel()
        open('base')
        return
      }
      if(input.pressed.has('KeyN')||input.story&&input.pressed.has('KeyM')){work.cancel();open('chart');return}
      if(input.pressed.has('KeyR')&&trip.toggle(boarding,work.economy)){
        clearInput()
        work.cancel()
        rig.reset()
        garage.view.reset()
        radio.play('select')
      }
      trip.commands(boarding,work.economy,input,base.plots,rig.heading)
      if(guidance.state.pin?.postId&&input.pressed.has('KeyU'))updateGuide(true)
      if(trip.riding){
        trip.drive(boarding,work.economy,input,dt)
        surveyRoute(p,input.pressed.has('KeyQ'))
        investigate(p,input,dt)
        garage.view.follow(p,trip.yaw,trip.speed,input,dt)
        yaw=-trip.yaw
        return
      }
    }
    // Mounted ticks already charged in drive(), including the tick R was pressed.
    trip.chargeParked(dt)
    // A held cockpit or rover command must not start mining on dismount.
    if(input.story&&!wasOnFoot){
      input.pressed.delete('KeyE')
      input.held?.delete('KeyE')
    }
    if(input.pressed.has('Space')&&p.grounded&&prev==='walking')radio.play('jump')
    if(prev==='walking'&&input.pressed.has('KeyF')){
      clearInput()
      const action=work.focus(boarding)
      if(action.near&&['repair','install'].includes(action.id)){
        input.pressed.delete('KeyF')
        input.pressed.add('KeyE')
      }
    }
    jelly.step(input,dt)
    if(input.pressed.has('KeyF')&&prev==='walking'&&!boarding.canBoard)toast('탑승하려면 기체 옆 주황색 발판으로 돌아오세요.')
    const px=p.x,py=p.y,pz=p.z
    stepBoarding(boarding,input,dt,rig.heading)
    if(prev==='walking'&&boarding.phase==='walking'){
      if(limited){
        const edge=demoLimit(p)
        if(edge.outside){
          p.x=edge.x
          p.z=edge.z
          p.speed=Math.hypot(p.x-px,p.z-pz)/dt
          if(p.grounded)p.y=ground.height(p.x,p.z)
        }
      }
      const hit=(pos,r)=>distance(p,pos)<r&&distance(p,pos)<distance({x:px,z:pz},pos)
      if(e.buildings.some(b=>hit(b,1.44))||camp.sites.some(b=>hit(b,b.radius+.22))||base.sites.some(b=>hit(b,b.radius+.22))||
        (nature.state.anchor&&hit(nature.state.anchor,1.4))){
        Object.assign(p,{x:px,z:pz,speed:0})
        if(p.grounded)p.y=ground.height(px,pz)
      }
      if(extended)trip.walkPassage(p,{x:px,y:py,z:pz})
    }
    if(boarding.canBoard&&el('toast').textContent.startsWith('탑승하려면'))show('toast',false)
    if(boarding.phase!==prev){
      clearInput()
      rig.reset()
      radio.play('select')
      yaw=boarding.ramp.side*.7
      pitch=.4
    }
    if(boarding.phase==='walking'){
      if(input.pressed.has('Digit1'))toast(drillReady(e)?'드릴 Mk.III · 심층 채굴 가능':'드릴 · 광물을 조준하고 왼쪽 버튼을 길게 누르세요.')
      if(input.pressed.has('KeyQ'))clearInput()
      const pick=groundDetail.armed?null:aim?.read(p,work)
      // Once dust is in the bag, the repair prompt must win over the cursor.
      if(limited&&pick?.id&&(e.repaired||e.bag.dust||pick.id!=='dust-1'))clearInput()
      else{
        const polar=extended&&!pick?.held&&(input.held.has('KeyE')||input.pressed.has('KeyE'))&&resources.find(r=>r.id==='ice-10')
        const extract=polar&&distance(p,polar)<=2.85
        work.aim(extract?polar.id:pick?.id,pick?.held)
      }
    }
    const spent=e.depleted.length
    work.step(boarding,input,dt*(work.target?.kind?input.region.mining:1))
    if(e.depleted.length!==spent&&excavation.update(e.depleted)){
      if(p.grounded&&p.y-ground.height(p.x,p.z)<=.21)p.y=ground.height(p.x,p.z)
      scenery.resetShadow()
    }
    if(boarding.phase==='walking'){
      if(!limited){
        trip.survey.sample(p,false)
        // A wide drill can remove several veins in one tick. Only a newly
        // depleted ice deposit counts, never a sample returned by the rover.
        const minedIce=e.depleted.length>spent
          ?resources.find(r=>r.kind==='ice'&&e.depleted.includes(r.id,spent)):undefined
        investigate(p,input,dt,minedIce)
      }
      if(input.pressed.has('KeyQ'))point()
      follow(input,dt)
    }
    else{
      yaw+=input.dx*.005+input.x*dt
      pitch=Math.min(1.1,Math.max(.14,pitch+input.dy*.003))
      frameCamera()
    }
    if((input.pressed.has('KeyM')||input.pressed.has('KeyJ'))&&['walking','seated'].includes(boarding.phase)){
      if(work.economy.repaired){work.cancel();open('maintenance')}
      else toast('고철 2개와 레골리스 1개로 먼저 기체를 수리하세요.')
    }
  }
  function point(face=true){
    if(trip.riding)return
    const p=boarding.pilot,node=work.focus(boarding)
    const task=field.state.near&&(field.state.signal??(extended&&field.state.target))
    if(task&&face){
      rig.face(Math.atan2(delta(task.x-p.x),delta(p.z-task.z)))
      scanner.pulse()
      groundDetail.point(face,task)
      radio.play('scan')
      return
    }
    const target=node?.id==='construct'?base.plots[work.tracking]:node
    if(face&&target)rig.face(Math.atan2(delta(target.x-p.x),delta(p.z-target.z)))
    scanner.pulse()
    groundDetail.point(face,target)
    radio.play('scan')
  }
  function nearShip(){return boarding.phase==='seated'||distance(boarding.pilot,boarding.ramp.end)<=2.85}
  function surveyMeter(task,fallback){
    const bar=el('progress'), band=task?.window
    const measuring=task&&['hold','aim','wind','drive'].includes(task.action)
    const value=measuring?task.meter*100:fallback
    bar.style.width=value+'%'
    bar.parentElement.style.background=band?
      'linear-gradient(to right,#fff3 '+band.min*100+'%,#ffad4d '+band.min*100+'% '+band.max*100+'%,#fff3 '+band.max*100+'%)':''
    bar.style.background=band&&task.meter>=band.min&&task.meter<=band.max?'#ffe080':''
  }
  function instruments(){
    const touch=document.body.classList.contains('touch')
    const p=boarding.pilot, walking=boarding.phase==='walking',seated=boarding.phase==='seated'
    updateGuide()
    const survey=walking&&!defending&&field.state.near&&!work.job?field.state:null
    const surveyHint=touch?survey?.hint?.replace(' · K ',' · 조사 '):survey?.hint
    const nearbyTask=ground.districts&&!guide&&survey?.target
    const guideLabel=guide?guide.target.name+' · '+Math.ceil(guide.meters)+' m':''
    suitHud.update(walking&&!trip.riding)
    text('clock',String(Math.floor(hour)).padStart(2,'0')+':'+String(Math.floor(hour*60)%60).padStart(2,'0'))
    el('north').style.transform='rotate('+yaw+'rad)'
    text('bearing',String((Math.round(-yaw*180/Math.PI)%360+360)%360).padStart(3,'0')+'°')
    text('telemetry',Math.round(p.x)+' E   /   '+Math.round(p.z)+' S   ·   '+p.speed.toFixed(1)+' m/s')
    const e=work.economy, node=work.target, tracking=work.tracking
    const rec=trip.survey.state.recording?'● REC '+Math.round(trip.survey.state.meters??0)+'m　':trip.survey.state.full?'기록 한도　':''
    const region=nature.state.range<=6.6?nature.state.source:regionAt(p).name
    text('missionNo',rec+(trip.riding?'ROVER':'MARS')+'   /   '+(region||(trip.riding?'SURVEY':'SOL 01')))
    if(trip.riding){
      const normal=trip.next(p), closest=routeInfo?.target
      const pinned=pinnedRoute&&routes.targets().find(t=>t.id===pinnedRoute)
      const remote=closest&&distance(p,closest)<18&&!routeInfo.advanced?closest:pinned||closest
      const exploring=remote&&(remote===pinned||distance(p,remote)<18||trip.samples===3)
      const target=exploring?remote:normal,range=distance(p,target)
      const nearRoute=exploring&&range<18
      const marker=nearRoute?target:guide?.next??(nearbyTask||target)
      text('headline',nearbyTask?nearbyTask.name+' '+nearbyTask.step+'/'+nearbyTask.total:!nearRoute&&guide?guideLabel:exploring?target.name+' '+target.step+'/'+target.total:target.name)
      const coverage=trip.survey.state.coverage.percent
      html('goals','<span>표본 '+trip.collected+'/3</span><span>전력 '+Math.floor(trip.charge)+'%</span><span>측량 '+(extended?coverage.toFixed(1):Math.floor(coverage))+'%</span>')
      html('cargo','보급 키트 '+trip.survey.state.kits+'　'+(trip.survey.active(p)?'충전 중':''))
      text('tips','W 가속　A D 조향　Space 제동　N 지도　Q 원정')
      show('nearby')
      const sampling=distance(p,normal)<(normal.home?9:6)
      const local=nearRoute||sampling?null:survey
      const prompt=sampling?'<kbd>E</kbd> '+(normal.home?'반납':'시추'):'<kbd>R</kbd> 하차'
      html('prompt',local&&surveyHint||(exploring?(remote===closest?routeInfo.hint:target.name+' · '+Math.ceil(range)+'m'):prompt+'　<kbd>U</kbd> 보급소　<kbd>Y</kbd> 기록'))
      if(extended&&local&&!limited)displayField(local,p,true)
      surveyMeter(local,trip.charge)
      keys([['KeyR','하차'],['KeyE',normal.home?'반납':'시추'],['Space','제동'],['KeyN','지도'],local?.showKey?['KeyK','조사']:['KeyU','보급소'],exploring?['KeyQ','원정']:['KeyY','기록']])
      pinpoint(camera,ground,p,marker,marker.name,trip.yaw)
      return
    }
    const goal=node?.id==='construct'?{...base.plots[tracking],label:node.label}:node, ready=affordable(e,'repair')
    const returnLabel=settlementLocked?'교신':'귀환'
    let title=!e.repaired?(ready?'기체 수리':'수리 재료 모으기'):tracking?labels[tracking]:'기체 정비'
    let goals=!e.repaired?checklist(e,'repair'):tracking?checklist(e,tracking):''
    if(e.repaired&&!tracking){
      title=e.buildings.length===3?'화성 기지':'기지 건설과 정비'
      goals=e.buildings.length?'<span>'+(residents.count+camp.extraResidents+(e.terra?.settlers??0))+'명 · '+e.power+' kW</span><span>녹화 '+Math.floor(e.green*100)+'%</span>':touch?'<span>루미 → 기지 건설 · 정비</span>':'<span>B 기지 건설</span><span>J 정비</span>'
    }
    const wild=!limited&&walking&&!tracking&&nature.state.range<=6.6&&(!nature.state.observed||nature.state.canGreet)
    if(wild){
      title=nature.state.name
      goals=touch?nature.state.hint.replace('L로',nature.state.canGreet?'인사 버튼으로':'관찰 버튼으로'):nature.state.hint
    }
    if(e.repaired&&walking&&!tracking&&!wild)goals+='<span>발판에서 '+(touch?'':'Enter ')+returnLabel+'</span>'
    if(!walking){title=seated?'KITE 01':boarding.phase==='boarding'?'탑승 중':'하선 중';goals=e.repaired?(settlementLocked?'엔진 정상 · 발사대 교신':'엔진 정상 · 지구 귀환 가능'):'좌측 엔진 손상'}
    if(nearbyTask&&!wild&&!tracking){
      title=nearbyTask.name+' '+nearbyTask.step+'/'+nearbyTask.total
      goals='<span>'+nearbyTask.hint+'</span>'
    }
    text('headline',title)
    html('goals',goals)
    html('cargo',cargo(e))
    text('tips',groundDetail.armed?(touch?'화면을 눌러 표적 사격':'Shift+Y 무장 변경　좌클릭 사격　1 드릴 복귀'):
      walking?(work.wide?'C 범위 변경　Q 목표　좌클릭 채굴':story?'E 루미　Q 목표　좌클릭 채굴':'WASD 이동　Q 목표　좌클릭 길게 채굴'):'마우스 드래그　시점 회전')
    const action=node?.id==='repair'?'기체 수리':node?.id==='install'?node.label:node?.label+' 채취'
    const service=node?.near&&['repair','install'].includes(node.id)
    const prompt=groundDetail.armed&&!service?'연습 표적 사격 · 자원 소모 없음':
      wild&&nature.state.pose==='reveal'?'<kbd>L</kbd> '+(nature.state.canGreet?'인사':'관찰 기록'):node?.id==='construct'?'<kbd>B</kbd> '+node.label:work.job?(work.job.repairing?'수리 중':'채취 중')+'　'+Math.floor(100*work.job.progress)+'%':
      node?.near&&node.id!=='dock'?(service?'<kbd>F</kbd> ':story?'<kbd>좌클릭</kbd> ':'<kbd>E</kbd> ')+action:'<kbd>Q</kbd> 목표 보기'
    const roverNear=walking&&distance(p,trip.park)<=4
    const seat=(boarding.canBoard&&!service?'　<kbd>F</kbd> 탑승':'')+(roverNear?'　<kbd>R</kbd> 로버':'')
    show('nearby',walking||seated)
    const canLaunch=e.repaired&&nearShip()
    const local=limited||service||boarding.canBoard?null:survey
    const observe=wild&&(nature.state.pose==='reveal'||nature.state.canGreet)
    const fieldHint=local&&surveyHint?(observe?prompt+'　':'')+surveyHint:prompt
    html('prompt',(seated?'<kbd>F</kbd> 하선'+(e.repaired?'　<kbd>J</kbd> 정비':''):fieldHint+seat)+(canLaunch?'　<kbd>Enter</kbd> '+returnLabel:''))
    if(extended&&local&&!wild&&!tracking)displayField(local,p,false)
    surveyMeter(local,(work.job?.progress??0)*100)
    // Keep jump in the same slot, even beside the ship or wildlife.
    const utility=local?.showKey?['KeyK','조사']:boarding.canBoard&&!service?['KeyF','탑승']:null
    const actionKey=wild?['KeyL',nature.state.canGreet?'인사':'관찰']:canLaunch?['Enter',returnLabel]:null
    const extra=utility&&actionKey
    const extract=node?.id==='repair'?'수리':node?.id==='install'?'장착':node?.id==='construct'?'건설':'채취'
    keys(walking?[
      [story?'TouchExtract':'KeyE',extract],extra&&roverNear?extra:['KeyQ','목표'],['Space','점프'],
      utility||actionKey||['KeyJ','정비'],extra&&!roverNear?extra:['KeyR','로버'],['KeyN','지도']
    ]:seated?[['KeyF','하선'],['KeyJ','정비'],...(e.repaired?[['Enter',returnLabel]]:[])]:[])
    const marker=limited||wild||nature.state.reply||greeting?null:local?.signal?{...local.signal,name:'화구 발신점'}:guide?.target??local?.target??goal
    pinpoint(camera,ground,p,walking?marker:null,marker?.name??goal?.label??labels[goal?.kind],rig.heading)
  }
  function render(time,low=false,launching=false){
    const dt=Math.max(0,Math.min(.15,time-previousTime))
    previousTime=time
    const battle=defense.active, remote=battle||director.active
    if(director.active)director.render()
    const observer=defenseSite??director.anchor??boarding.pilot
    // Preserve the horizontal view on narrow screens during a walking approach.
    const approach=!battle&&boarding.phase==='walking'&&!trip.riding?1-smooth(clamp((nature.state.range-5.5)/4)):0
    const zoom=1-approach*(1-Math.max(.49,clamp(camera.aspect/.94)))
    if(!director.active&&camera.zoom!==zoom){
      camera.zoom=zoom
      camera.updateProjectionMatrix()
    }
    // Centre terrain streaming and shadow culling on the defence camera.
    if(battle)defense.render(time,low)
    scenery.update(camera,hour,director.density,observer,time,approach>0?nature.state.anchor:null,trip.survey.state.trail,low)
    regions.update(observer,time,hour,low)
    beacons.update(routes.targets(),observer,time,trip.riding&&!remote,low)
    camp.update(time,hour,low,!remote&&!launching&&boarding.phase==='walking'?boarding.pilot:null,camera)
    relayView.update(trip.relays.state.relays,observer,time,low)
    impact.update(height,time,work.economy.repaired,low)
    outcrops.update(work.economy,observer,time,hour,low)
    fill.intensity=hour>18||hour<6?.72:.23
    kite.root.position.set(144,pad+height,144)
    kite.update({time,gear:1-clamp(height/12),repaired:height>6||work.economy.repaired,thrust:clamp(height*.1)})
    const p=boarding.pilot,l=boarding.lumi
    ramp.visible=height<=0
    crew.pilot.visible=crew.lumi.visible=!battle&&boarding.phase!=='seated'&&!trip.riding
    crew.pilot.position.set(p.x,p.y,p.z)
    crew.pilot.rotation.y=-p.heading
    crew.lumi.position.set(l.x,l.y+.064*Math.sin(time*3.5),l.z)
    crew.lumi.rotation.y=yaw+Math.PI
    dust.update({time,height,player:p,recording:extended&&trip.survey.state.recording,walking:boarding.phase==='walking'&&!trip.riding&&!remote})
    crew.update({time,speed:remote?0:p.speed,grounded:p.grounded,mining:!!work.job,repairing:work.job?.repairing})
    groundDetail.pose(time,low,launching)
    pack.update(time,suit.state.thrusting&&crew.pilot.visible&&!remote,low)
    const target=work.target
    const point=work.job?.repairing?{x:142.75,y:pad+1.75,z:145.3}:work.job?{x:target.x,y:ground.height(target.x,target.z)+.38,z:target.z}:null
    tool.update({time,pilot:crew.pilot,target:point,progress:work.job?.progress,repairing:work.job?.repairing})
    garage.render(time,p)
    environment.update(camera,time,hour,p,boarding.phase==='walking'&&!launching&&!battle,low,field.state,observer,rig.heading)
    nature.render(observer,time,dt,remote)
    residents.update({economy:work.economy,player:{x:p.x,z:p.z,riding:trip.riding},time,dt,hour})
    jelly.update(time,low,launching)
    groundDetail.update(time,low,point)
    base.render(work.economy,time,hour,low,{pilot:p,riding:trip.riding,phase:boarding.phase,director:remote,busy:!!work.job,shot})
    const observing=battle||limited||base.firstBreath>0||greeting||nature.state.reply>0||!work.tracking&&nature.state.range<=6.6&&(!nature.state.observed||nature.state.canGreet)
    scanner.update({time,player:p,lumi:crew.lumi,target:target?.id==='construct'?base.plots[work.tracking]:target,items:resources.filter(r=>work.canMine(r.id)),visible:boarding.phase==='walking'&&!trip.riding&&!observing&&!remote})
    outpost.update(work.economy,time,trip.riding||remote||observing?null:target?.id)
    if(!low){
      const idle=!launching&&!remote&&!trip.riding&&!height&&!observing&&!work.job&&
        boarding.phase==='walking'&&p.grounded&&p.speed<.01
      scenery.updateShadow(time,hour,idle?stamp():null)
    }
    if(remote||base.firstBreath>0)show('pin',false)
    else instruments()
  }
  function liftoff(progress,time,index,low){
    render(time,low,true)
    ramp.visible=crew.pilot.visible=crew.lumi.visible=false
    scanner.reset()
    outpost.update(work.economy,time,null)
    launch.render(progress,time,index,low)
  }
  function snapshot(){
    const {phase,canBoard,pilot:{x,y,z,grounded}}=boarding
    const settlement=base.snapshot(work.economy)
    settlement.buildings+=camp.sites.length
    settlement.residents+=camp.extraResidents
    return {...settlement,practiceRange:groundDetail.practice(),defense:defense.snapshot(),extraBuildings:camp.sites.length,extraResidents:camp.extraResidents,
      test:test&&{...test,resources:!!work.economy.unlimited},
      director:{active:director.active,free:director.free,shot,anchor:director.anchor&&{...director.anchor,region:regionAt(director.anchor).name},
        x:camera.position.x,y:camera.position.y,z:camera.position.z,fov:camera.fov},
      canGreet:nature.state.canGreet,reply:nature.state.reply,observed:nature.state.observed,observedCount:nature.state.observedCount,species:nature.state.name,pose:nature.state.pose,riding:trip.riding,recording:trip.survey.state.recording,trail:trip.survey.state.trail.length,
      relays:trip.relays.state.relays,rover:trip.park,posts:trip.survey.state.posts.length,charge:trip.charge,samples:trip.samples,carried:trip.cargo,speed:trip.speed,
      hour,height,x,y,z,grounded,canBoard,phase,heading:rig.heading,suit:suit.state,
      region:regionAt(boarding.pilot),pinnedRoute,routes:routes.save(),route:trip.riding?routeInfo:null,
      coverage:trip.survey.state.coverage.percent,pin:guidance.state.pin,
      guide:guide&&{mode:guide.mode,next:guide.next,meters:guide.meters},fieldwork:field.state,
      bag:work.economy.bag,repaired:work.economy.repaired,upgrades:work.economy.upgrades,
      tracking:work.tracking,target:work.target?.id,near:!!work.target?.near,job:work.job?.id??null,drill:drillReady(work.economy)?3:1,wide:work.wide,
      goal:work.target?.id==='construct'?base.plots[work.tracking]:work.target}
  }
  // Only the campaign records victory. Restoring a checkpoint always returns
  // to the pilot's last surface position with no transient combat or inputs.
  function checkpoint(stage='surface'){
    const seated=boarding.phase==='seated'||boarding.phase==='boarding'
    const p=seated?boarding.seat:boarding.phase==='exiting'?boarding.ramp.end:boarding.pilot
    const fieldwork=field.save()
    if(supplies)fieldwork.paid=supplies.save()
    return {seed:ground.seed,stage,hour,...(extended?{planetSize:SIZE}:{}),player:{x:p.x,z:p.z,yaw:trip.riding?trip.yaw:rig.heading,seated},
      economy:work.economy,tracking:work.tracking,nature:nature.save(),expedition:trip.save(),suit:suit.save(),jelly:jelly.save(),escort:groundDetail.save(),pinnedRoute,routes:routes.save(),fieldwork}
  }
  function restore(saved){
    reset(saved)
    const p=boarding.pilot,s=saved.player
    if(!s.seated||trip.riding){
      boarding.phase='walking'
      const x=wrap(s.x),z=wrap(s.z)
      Object.assign(p,{x,z,y:ground.height(x,z),heading:s.yaw,grounded:true})
      Object.assign(boarding.lumi,{x:x+.93,y:p.y+1.65,z:z-.45})
      if(trip.riding)garage.view.follow(p,trip.yaw,0,empty)
      else{
        stepBoarding(boarding,empty,1/60,s.yaw)
        rig.update(p,s.yaw,empty,1/60,tune.response,false,ground.height)
        yaw=-rig.heading
      }
    }else frameCamera()
    work.focus(boarding)
    nature.step(p,0,trip.riding)
  }
  function stamp(){
    const e=work.economy
    return [boarding.phase,e.depleted.length,e.repaired,e.drillWide,e.buildings.length,e.upgrades.engine,e.upgrades.gyro,e.upgrades.shield,e.upgrades.missile,
      trip.survey.state.coverage.percent,trip.survey.state.recording,field.revision,base.stamp(e),
      suit.stamp(),jelly.revision,groundDetail.revision,trip.revision,routeRevision,nature.state.observedCount,trip.riding,trip.samples,trip.cargo,trip.survey.state.posts.length,work.tracking].join('/')
  }
  function recover(){
    trip.recover(boarding,work.economy)
    suit.recover()
    routeInfo=null
    clearPin()
    work.cancel()
    work.focus(boarding)
    rig.reset()
    garage.view.reset()
    follow(empty,1/60)
  }
  function debug(action,detail){
    if(!test||limited)return {ok:false,message:'테스트 모드에서만 사용할 수 있습니다.'}
    if(action==='day'||action==='night'){
      hour=action==='day'?9:22
      scenery.resetShadow()
    }else if(action==='god'){
      god=detail===true
      if(god)suit.recover()
    }else if(action==='refill'){
      suit.recover()
    }else if(action==='home'){
      boarding.phase='walking'
      recover()
    }else if(action==='warp'){
      const {x,z}=detail??{}
      if(![x,z].every(n=>Number.isFinite(n)&&n>=0&&n<SIZE))return {ok:false,message:'지도 안의 좌표를 입력하세요.'}
      const target={x,z}
      if(!trip.canStand(target,boarding,work.economy)||distance(target,trip.park)<1.55)
        return {ok:false,message:'기체나 시설이 있는 자리입니다. 가까운 빈 땅을 선택하세요.'}
      clearInput()
      work.cancel()
      if(trip.riding)trip.recover(boarding,work.economy)
      boarding.phase='walking'
      const y=ground.height(x,z)
      Object.assign(boarding.pilot,{x,y,z,vy:0,speed:0,grounded:true})
      Object.assign(boarding.lumi,{x:x+.93,y:y+1.65,z:z-.45})
      boarding.canBoard=distance(target,boarding.ramp.end)<=1.35
      clearPin()
      rig.reset()
      garage.view.reset()
      nature.step(boarding.pilot,0,false)
      trip.setAnimal(nature.state.anchor)
      work.focus(boarding)
      follow(empty,1/60)
      scenery.resetShadow()
    }else return {ok:false,message:'사용할 수 없는 명령입니다.'}
    return {ok:true}
  }
  function buildAction(action){
    const result=base.act(action,work,{player:boarding.pilot,park:trip.riding?boarding.pilot:trip.park,posts:[...trip.survey.state.posts,...trip.relays.state.relays]})
    if(result.day)hour=8
    syncSites(true)
    work.focus(boarding)
    toast(result.message)
    radio.play(result.ok?'build':'error')
    return result
  }
  // Share the measured terrain. Sortie creates its own scene and owns no ground inventory.
  function sortieSite(){
    const {x,z}=boarding.ship
    return {ground,landing:{x,z}}
  }
  return {scene,camera,sortieSite,endPractice:groundDetail.endPractice,defense,startDefense,stopDefense,debug,director,startCamera,stopCamera,liftoff,endLiftoff:launch.reset,checkpoint,restore,stamp,trip,suit,point,service,route,get onFoot(){return !defense.active&&boarding.phase==='walking'&&!trip.riding},clearInput,chart:showChart,base,buildAction,recover,reset,descent,land,step,render,snapshot,work,nearShip,audio:()=>defense.active?{thrust:0,speed:0,mining:false}:({thrust:trip.riding?Math.abs(trip.speed)/25:suit.state.thrusting?.3:0,speed:trip.riding?0:boarding.pilot.speed,mining:!!work.job})}
}
