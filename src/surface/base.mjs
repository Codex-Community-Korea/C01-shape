import {BoxGeometry, InstancedMesh, MeshBasicMaterial, Object3D, ConeGeometry, MeshStandardMaterial, Color} from 'three'
import {build, costs, labels, resources, tickBase} from './economy.mjs'
import {affordable} from './work.mjs'
import {baseMenu,createGardenHud} from '../interface/terraform.mjs'
import {breathable,cultivate,gardenAction,gardenMenu,gardenState,lifeLevel,restoreGarden} from './terraform.mjs'
import {createTerraformView,treeCount,treeOffsets} from '../art/terraform.mjs'
import {createFirstBreath} from '../art/first-breath.mjs'
import {createBiosphere} from '../art/biosphere.mjs'
import {createSettlers,settlementSites} from '../art/settlers.mjs'
import {createTerraCamera,shotDuration} from '../art/terra-camera.mjs'
import {createGlasshouse,glasshouseSite} from '../art/terra-garden.mjs'
import {createTerraAtmosphere,createTerraSound} from '../art/terra-atmosphere.mjs'
import {createTerraEvents} from '../art/terra-events.mjs'
import {createUtilityView,utilityPlots,utilitySites} from '../art/terra-utilities.mjs'
import {stepEvents,eventState,eventActions,actEvent} from './terra-events.mjs'
import {stepUtilities,utilityState,utilityActions,actUtility,oxygenActive,packActions,packSupply} from './terra-utilities.mjs'
import {eventMenu,createEventHud} from '../interface/terra-events.mjs'
import {utilityMenu} from '../interface/terra-utilities.mjs'
import {distance, random} from '../planet/terrain.mjs'

export const plots = Object.freeze({
  solar:{x:151,z:145}, hab:{x:152,z:140}, greenhouse:{x:147,z:136}
})
const order=Object.keys(plots)
const descriptions=['발전 6 kW · 축전지 충전','주민 2명 · 전력 2 kW','주민 1명 추가 · 전력 3 kW']
const loads=[0,0,2,5]
const capacity=150 // kJ, 30 s of essential loads with both buildings at night
const daylight=h=>h>=6&&h<18
const residents=e=>[0,0,2,3][e.buildings.length]
const reducedMotion=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function occupied(site,{player,park,posts=[]},radius=1.5){
  if(player&&distance(site,player)<radius+.45)return '추천 부지에서 두 걸음 물러나세요.'
  if(park&&distance(site,park)<radius+(site===glasshouseSite?1.2:1.7))return '추천 부지의 로버를 옮겨 주세요.'
  const post=posts.find(post=>distance(site,post)<radius+.6)
  if(post)return 'connected' in post?'X로 추천 부지의 산소 중계기를 회수하세요.':'U로 추천 부지의 보급소를 먼저 회수하세요.'
}
function placementError(ground,site,occupants){
  const blocked=occupied(site,occupants)
  if(blocked)return blocked
  let low=Infinity,high=-Infinity
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const h=ground.height(site.x+i*.5,site.z+j*.5)
    low=Math.min(low,h)
    high=Math.max(high,h)
  }
  if(!Number.isFinite(high-low)||high-low>=.55)return '추천 부지의 경사가 너무 가파릅니다.'
}

// Ground-level conduit segments, lit windows, and low grass beyond the dome's planter.
// Matrices are rebuilt only on a change of layout. Growth reveals the same seeded meadow.
function infrastructure(scene,ground){
  function batch(geometry,material,n){
    const m=new InstancedMesh(geometry,material,n)
    m.count=0
    m.visible=false
    scene.add(m)
    return m
  }
  const box=new BoxGeometry()
  const pipes=batch(box,new MeshStandardMaterial({color:0x384550,metalness:.15}),128)
  const guides=batch(box,new MeshBasicMaterial({color:0xffebaa}),144)
  const grass=batch(new ConeGeometry(.09,1,4),new MeshStandardMaterial({flatShading:true}),768)
  const pose=new Object3D(),tint=new Color()
  let signature='',blades=0
  function place(batch,x,y,z,w,h,d,yaw,tilt=0){
    pose.position.set(x,y,z)
    pose.rotation.set(0,yaw,tilt,'YXZ')
    pose.scale.set(w,h,d)
    pose.updateMatrix()
    batch.setMatrixAt(batch.count++,pose.matrix)
  }
  function layout(sites){
    pipes.count=guides.count=grass.count=0
    for(let i=1;i<sites.length;i++){
      const a=sites[i-1],b=sites[i]
      const length=distance(a,b),angle=Math.atan2(b.x-a.x,b.z-a.z)
      const n=Math.min(64,Math.ceil(length/.36))
      for(let j=0;j<n;j++){
        const f=(j+.5)/n
        const x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f
        const y=ground.height(x,z)
        place(pipes,x,y+.04,z,.12,.09,length/n+.025,angle)
        if(j%3===0)place(guides,x,y+.091,z,.06,.012,.105,angle)
      }
    }
    const hab=sites[1],dome=sites[2]
    if(hab){
      for(let i=1;i<12;i++){
        const angle=i*Math.PI/6
        place(guides,hab.x+1.21*Math.sin(angle),ground.height(hab.x,hab.z)+1.27,
          hab.z+1.21*Math.cos(angle),.37,.41,.027,angle)
      }
    }
    if(dome){
      const rng=random(ground.seed+711)
      for(let i=0;i<256;i++){
        const a=i*2.4,r=3.28+Math.sqrt(i/256)*4.5+rng()*.5
        const x=dome.x+Math.cos(a)*r,z=dome.z+Math.sin(a)*r
        if(sites.some(s=>distance(s,{x,z})<2)||resources.some(s=>distance(s,{x,z})<1))continue
        if(distance({x,z},{x:144,z:144})<5||ground.slope(x,z)>.28)continue
        const y=ground.height(x,z),h=.14+rng()*.37
        for(let k=0;k<3;k++){
          const tilt=(k-1)*.64
          place(grass,x,y+h*.31,z,1,h,1,a,tilt)
          grass.setColorAt(grass.count-1,tint.setHSL(.22+rng()*.18,.6,.25+rng()*.23))
        }
      }
      if(grass.instanceColor)grass.instanceColor.needsUpdate=true
    }
    blades=grass.count
    for(const mesh of [pipes,guides,grass]){
      mesh.instanceMatrix.needsUpdate=true
      mesh.computeBoundingSphere()
    }
  }
  function reset(){
    signature=''
    pipes.visible=guides.visible=grass.visible=false
    pipes.count=guides.count=grass.count=blades=0
  }
  function render(e,time,hour){
    const key=e.buildings.map(b=>[b.kind,b.x,b.z].join('/')).join(',')
    if(signature!==key){layout(e.buildings);signature=key}
    pipes.visible=pipes.count>0
    guides.visible=guides.count>0&&e.power>0
    guides.material.color.set(daylight(hour)?0x74e3dc:0xffc275).multiplyScalar(.98+.055*Math.cos(time*2))
    grass.count=3*Math.floor(e.green*blades/3)
    grass.visible=grass.count>0
  }
  return {reset,render}
}

export function createBase(scene,ground,{camera,pilot,radio,getSuit,toast=()=>{}}={}){
  const grid=infrastructure(scene,ground)
  const hud=createGardenHud(),eventHud=createEventHud()
  const atmosphere=createTerraAtmosphere(scene,ground)
  const views=[createTerraCamera(scene,ground,{camera,pilot}),
    createTerraformView(scene,ground),createGlasshouse(scene,ground),
    createBiosphere(scene,ground),createSettlers(scene,ground),
    createUtilityView(scene,ground),atmosphere,createTerraEvents(scene,ground),createTerraSound(radio),
    createFirstBreath(scene,ground,{pilot,camera})]
  const obstacles=[]
  let current,stage,night=false,trees=[],layout,equipment,treeTotal=0,cut=0
  let firstBreath=0,canBreathe=false,shotTime,focusScene,origin,info={ground}
  function skip(){
    focusScene=shotTime=undefined
    firstBreath=0
  }
  function preview(scene,age=0){
    if(!camera?.isPerspectiveCamera||shotDuration(scene)<=age||reducedMotion())return
    focusScene=scene
    shotTime=age
  }
  function watch(s){
    if(!camera?.isPerspectiveCamera||reducedMotion())return
    if(s.events.active){
      const a=s.events.active
      if(a.kind==='supply'&&a.countered)return
      return {scene:'field',label:'현장 보기',detail:'관측 카메라'}
    }
    if(s.celebration!==null&&s.celebration<9)return {scene:'festival',label:'공연 보기',detail:'착륙장 상공',age:s.celebration}
    if(s.incoming&&s.arrival<11.9)return {scene:5,label:'이주선 따라가기',detail:'착륙장',age:s.arrival}
    if(s.comet!==null&&s.comet<21)return {scene:3,label:'혜성 따라가기',detail:'서쪽 분지',age:Math.max(0,s.comet-15.6)}
    if(s.wetland!==null)return {scene:'reeds',label:'수생원 둘러보기',detail:'서쪽 호수'}
    if(s.seeded&&s.elapsed<3.5)return {scene:2,label:'첫 파종 보기',detail:'온실 북쪽',age:s.elapsed}
    if(!s.seeded)return {scene:1,label:'작물 살펴보기',detail:'서쪽 온실'}
  }
  // Adjacent seeds can put the eastern cliff across the habitat pad.
  // Choose the backup before checking occupancy so a parked rover cannot move a blueprint.
  const sites={...plots}
  if(placementError(ground,sites.hab,{}))sites.hab={x:149,z:140}

  function syncSites(e){
    const s=e.terra
    if(!s)return
    const lots=settlementSites(s),extras=utilitySites(s.utilities),total=treeCount(lifeLevel(s))
    if(layout===lots&&equipment===extras&&treeTotal===total&&cut===s.cut.length)return
    layout=lots
    equipment=extras
    treeTotal=total
    cut=s.cut.length
    const dome=e.buildings[2]
    trees=[]
    for(let id=0;id<total;id++){
      if(s.cut.includes(id))continue
      const [dx,dz]=treeOffsets[id]
      trees.push({kind:'tree',id,x:dome.x+dx,z:dome.z+dz,radius:.22})
    }
    obstacles.length=0
    obstacles.push(glasshouseSite,...extras,...lots,...trees)
    // World notices a changed collision layout by the identity of its last site.
    // A new machine can leave the last building in exactly the same spot.
    obstacles[obstacles.length-1]={...obstacles.at(-1)}
  }

  function reset(testId,e){
    stage=testId
    current=e
    layout=equipment=origin=null
    info={ground,stage,test:stage}
    skip()
    night=canBreathe=false
    trees=[]
    obstacles.length=0
    treeTotal=cut=0
    grid.reset()
    hud.reset()
    eventHud.reset()
    for(const view of views)view.reset()
    if(e){
      restoreGarden(e,stage)
      syncSites(e)
      if(!e.terra?.events.active)preview(e.terra?.checkpoint)
    }
  }
  function ensure(e){
    if(current!==e)reset(stage,e)
    else if(!e.terra&&e.buildings[2]?.kind==='greenhouse'){
      restoreGarden(e,stage)
      syncSites(e)
    }
  }
  function step(e,dt,hour){
    const count=e.buildings.length
    if(!Number.isFinite(dt)||dt<=0||!count)return
    ensure(e)
    const load=loads[count]
    const stored=Number.isFinite(e.reserve)?Math.min(capacity,Math.max(e.reserve,0)):capacity
    const sun=daylight(hour)
    night=!sun
    // A machine uses the last 1 kW while it actually runs. Any idle time is
    // available to the battery. At night essentials can outlast the machines.
    const bus=sun?dt:Math.min(dt,stored/(load+1))
    const draw=e.terra?stepUtilities(e,dt,bus,sun,toast):0
    const active=sun?dt:load?Math.min(dt,Math.max(0,stored-draw)/load):0
    e.reserve=sun?Math.min(capacity,stored+((6-load)*dt-draw)):Math.max(0,stored-draw-load*dt)
    if(e.reserve<1e-9)e.reserve=0
    if(capacity-e.reserve<1e-9)e.reserve=capacity
    e.power=6-load
    if(active>0){
      tickBase(e,active)
      if(Math.abs(e.water-.25)<1e-10)e.water=.25
      if(e.water>1-1e-10)e.water=1
      if(e.green>1-1e-10)e.green=1
    }
    if(!sun&&(!load||e.reserve===0))e.power=0
    if(!e.terra)return
    cultivate(e,dt,active,sun,toast,stage)
    if(!info.director&&!firstBreath)stepEvents(e,dt,info,toast)
    syncSites(e)
    if(shotTime!==undefined){
      shotTime+=dt
      if(focusScene===5&&e.terra.celebration!==null)preview('festival',e.terra.celebration)
      if(shotTime>=shotDuration(focusScene)||(focusScene==='field')!==!!e.terra.events.active)skip()
    }
    if(firstBreath>0)firstBreath=canBreathe?Math.max(0,firstBreath-dt):0
    else if(breathable(e)&&!e.terra.seen&&canBreathe&&shotTime===undefined&&!e.terra.events.active){
      e.terra.seen=true
      if(!reducedMotion())firstBreath=6.5
    }
  }

  function localAir(e){
    if(breathable(e))return true
    const p=info.pilot,u=e.terra?.utilities
    return p&&oxygenActive(u)&&distance(p,utilityPlots.oxygen)<=10?'산소 발생기':false
  }
  function readGarden(e){
    const t=gardenState(e,stage,night)
    if(!t)return null
    t.firstBreath=firstBreath
    t.shotTime=shotTime
    t.focusScene=focusScene
    t.checkpoint=e.terra.checkpoint
    t.event=eventState(e,info)
    t.eventCooldown=Math.ceil(e.terra.events.cooldown)
    t.utilities=utilityState(e)
    return t
  }
  function render(e,time,hour,low=false,context={}){
    ensure(e)
    night=!daylight(hour)
    grid.render(e,time,hour)
    info={camera,ground,stage,test:stage,obstacles,skip,...context}
    if(!e.terra){
      atmosphere.render(e,null,time,hour,low,info)
      return
    }
    const p=context.pilot
    canBreathe=!!p&&context.phase==='walking'&&p.grounded&&p.speed<=.1&&
      !context.riding&&!context.director&&!context.busy
    if(!canBreathe)skip()
    if(e.terra.checkpoint&&p){
      origin??={x:p.x,z:p.z}
      info.exploring=distance(p,origin)>8
    }
    info.shotTime=shotTime
    info.firstBreath=firstBreath
    const t=readGarden(e)
    if(context.shot==='rain'&&context.director)t.rain=0
    hud.update(e.terra.checkpoint,t,info)
    eventHud.update(t.event,info)
    const viewInfo=shotTime===undefined?info:{...info,pilot:null}
    for(const view of views)view.render(e,t,time,hour,low,viewInfo)
  }

  function population(e){
    return residents(e)+(e.terra?.settlers??0)
  }
  function menu(work){
    const e=work.economy,n=e.buildings.length,id=order[n]
    ensure(e)
    skip()
    const terra=readGarden(e)
    const vm={n,terra,night,unlimited:e.unlimited===true,repaired:e.repaired,power:e.power??0,
      reserve:n?(e.reserve??capacity)/capacity:0,residents:population(e)+(stage==='escape'?1:0),
      green:e.green??0,water:e.water??0,actions:[],materials:[],admin:!!stage,checkpoint:e.terra?.checkpoint??0}
    if(!e.repaired){
      vm.stage='착륙지 복구'
      vm.headline='기체를 먼저 수리하세요'
      vm.hint='고철 2개와 레골리스 1개를 모아 주황색 발판 옆에서 F로 수리하세요.'
    }else if(id){
      const site=sites[id],canBuild=affordable(e,id)
      vm.stage='기지 건설　0'+(n+1)+' / 03'
      vm.headline=labels[id]+' 건설'
      vm.hint=descriptions[n]+'　추천 부지 '+site.x+' E / '+site.z+' S'
      vm.materials=Object.entries(costs[id]).map(([key,need])=>({label:labels[key],have:e.bag[key]??0,need}))
      vm.actions.push(canBuild?
        {id:'base-build-'+id,label:labels[id]+' 건설',detail:vm.unlimited?'비용 없음':'자재 사용',primary:true}:
        {id:'base-track-'+id,label:'부족한 재료 추적',detail:'Q 목표 보기',primary:true})
    }else if(terra){
      Object.assign(vm,gardenMenu(e,terra,trees))
      const shot=watch(e.terra)
      if(shot&&!terra.event)vm.actions.push({id:'base-watch',label:shot.label,detail:shot.detail})
      vm.operations=()=>eventMenu({...vm,event:terra.event,admin:!!terra.checkpoint,actions:eventActions(e,info),watch:!!shot})
      vm.utilities=()=>utilityMenu({...vm,utilities:terra.utilities,plots:utilityPlots,
        actions:utilityActions(e),packs:packActions(e,getSuit?.())})
      // B is also the field response key. The return button in a sub-menu
      // always goes to construction, even while the event is still active.
      if(terra.event&&!terra.event.countered&&!globalThis.document?.getElementById?.('terraEvents')&&
        !globalThis.document?.getElementById?.('terraUtilities'))return vm.operations()
    }
    if(order.includes(work.tracking))vm.actions.push({id:'base-stop',label:'건설 재료 추적 해제'})
    if(night&&n)vm.actions.push({id:'base-day',label:'아침까지 대기',detail:'08시',primary:e.power===0})
    baseMenu(vm)
  }

  function act(action,work,occupants={}){
    const e=work.economy,id=order[e.buildings.length]
    const fail=message=>({ok:false,changed:false,message})
    ensure(e)
    skip()
    if(!e.repaired)return fail('먼저 기체를 수리하세요.')
    if(action==='base-stop'){
      work.track(null)
      return {ok:true,changed:false,message:'추적을 해제했습니다.'}
    }
    if(action==='base-day'&&night&&e.buildings.length){
      night=false
      e.power=6-loads[e.buildings.length]
      return {ok:true,changed:true,day:true,message:'아침 8시 · 태양광 발전을 재개했습니다.'}
    }
    if(!id&&e.terra){
      if(action.startsWith('base-pack-'))return packSupply(e,action,getSuit?.())
      if(action==='base-watch'){
        const shot=watch(e.terra)
        if(!shot)return fail('관측할 장면이 끝났습니다.')
        preview(shot.scene,shot.age)
        return {ok:true,changed:false,message:'관측 카메라 · 움직이면 돌아갑니다.'}
      }
      if(action.startsWith('base-event-')){
        const result=actEvent(e,action,{...info,pilot:occupants.player??info.pilot})
        if(result.ok&&e.terra.checkpoint&&action.startsWith('base-event-start-'))preview('field')
        return result
      }
      if(action.startsWith('base-utility-')){
        const result=actUtility(e,action,key=>occupied(utilityPlots[key],occupants,utilityPlots[key].radius))
        if(result.ok)syncSites(e)
        return result
      }
      const t=gardenState(e,stage,night)
      const candidates=occupants.player&&action==='base-lumber'?
        [...trees].sort((a,b)=>distance(a,occupants.player)-distance(b,occupants.player)):trees
      const result=gardenAction(e,t,candidates,action,next=>{
        const old=settlementSites(t)
        for(const site of settlementSites(next)){
          if(!old.includes(site)){
            const error=occupied(site,occupants,site.radius)
            if(error)return error
          }
        }
      })
      if(result.ok){
        syncSites(e)
        if(action==='base-seed'&&e.terra.checkpoint===2)preview(2)
        if(action==='base-festival'&&!e.terra.events.active)preview('festival')
        if(action==='base-wetland'&&e.terra.checkpoint&&!e.terra.events.active)preview('reeds')
      }
      return result
    }
    if(!id)return fail('기지 건설이 완료됐습니다.')
    if(action==='base-track-'+id){
      work.track(id)
      return {ok:true,changed:false,message:labels[id]+' 재료 추적 · 준비되면 B로 건설하세요.'}
    }
    if(action!=='base-build-'+id)return fail('건설 순서를 다시 확인하세요.')
    const p=sites[id]
    const blocked=placementError(ground,p,occupants)||(id==='greenhouse'&&occupied(glasshouseSite,occupants,glasshouseSite.radius))
    if(blocked)return fail(blocked)
    const result=build(e,id,p.x,p.z)
    if(result.ok){
      e.reserve??=capacity
      work.track(null)
      ensure(e)
      if(id==='greenhouse')result.message='온실 완공 · 첫 수확 뒤 B로 기지 정원을 확인하세요.'
    }
    return {...result,changed:result.ok}
  }

  function snapshot(e){
    ensure(e)
    const terra=readGarden(e)
    if(terra){
      terra.cut=[...terra.cut]
      terra.trees=trees.length
    }
    return {buildings:e.buildings.length,residents:population(e),green:e.green,water:e.water??0,
      power:e.power??0,reserve:e.reserve??0,terra}
  }
  function stamp(e){
    const s=e.terra
    if(!s)return ''
    const a=s.events?.active,u=s.utilities
    return [s.food,s.seeded,s.comet===null?0:s.comet<18?1:2,s.wood,s.glass,s.stockWater,s.cut.length,
      s.station,s.lab,s.factory,s.homes,s.incoming,s.settlers,breathable(e),s.seen,
      s.wetland===null?0:s.wetland<20?1:2,s.celebration!==null,
      a?.kind,a?.countered,a?.launched,a?.greeted,a?.kind==='meteor'&&a.age>=18,
      u.water,u.oxygen,u.refinery,u.fuel,u.damaged,u.priority,u.paused.water,u.paused.oxygen,u.paused.refinery].join(':')
  }
  return {reset,step,render,menu,act,snapshot,stamp,breathable:localAir,plots:sites,sites:obstacles,
    get firstBreath(){return shotTime===undefined?firstBreath:1}}
}
