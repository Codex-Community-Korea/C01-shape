import {modules,recipe,resources} from './economy.mjs'
import {restoreEvents} from './terra-events.mjs'
import {restoreUtilities} from './terra-utilities.mjs'

// The original three buildings and their irrigation remain a complete first garden.
// The wider biosphere has its own clocks, all measured in active simulation seconds.
const harvest=7, firstDelay=1.65, impactTime=18, crossing=14, stable=111.25
const wetlandTime=20,filterPeriod=12,festivalTime=11
const supplyLimit=99
const EPS=1e-8
const clamp=(n,max=1)=>Number.isFinite(n)?Math.max(0,Math.min(n,max)):0
const stock=n=>Number.isSafeInteger(n)?clamp(n,supplyLimit):0
const advance=(n,dt,limit)=>n+dt+EPS>=limit?limit:n+dt
const beds=homes=>[0,4,7][homes]
const landed=s=>s.comet!==null&&s.comet>=impactTime
export const breathable=e=>e.terra?.growth>=stable&&landed(e.terra)&&e.terra.seeded===true
export function lifeLevel(s){
  const progress=s.growth/stable
  // A tree only takes root above the threshold, including on high refresh rates.
  return Math.abs(progress-.45)<1e-10 ? .45 : Math.min(landed(s)?1:.62,progress)
}

// Old checkpoints only knew the greenhouse. Do not re-award harvested produce on load.
export function restoreGarden(e,stage){
  if(e.buildings[2]?.kind!=='greenhouse'){
    delete e.terra
    return
  }
  const ready=stage==='escape'&&!e.terra
  const s=e.terra??(ready?{seeded:true,elapsed:stable,growth:stable,comet:impactTime+4,rainStart:18,
    food:6,stockWater:2,glass:3,harvested:2,crop:5.7,seen:true}:{})
  const seeded=s.seeded===true
  const station=seeded&&s.station===true
  const homes=station?Math.min(2,stock(s.homes)):0
  const capacity=Math.min(beds(homes),stage==='escape'?6:7)
  const settlers=Math.min(capacity,stock(s.settlers))
  const incoming=Math.min(capacity-settlers,4,stock(s.incoming))
  const harvested=Math.min(2,stock(s.harvested))
  const wetland=seeded&&landed(s)&&Number.isFinite(s.wetland)?clamp(s.wetland,wetlandTime):null
  const celebrating=homes===2&&settlers===capacity&&Number.isFinite(s.celebration)&&s.celebration<festivalTime
  e.terra={
    ...(stage==='upgrade'&&stock(s.checkpoint)>0&&s.checkpoint<=5?{checkpoint:s.checkpoint}:{}),
    harvested,food:stock(s.food),stockWater:stock(s.stockWater),glass:stock(s.glass),wood:stock(s.wood),
    delay:harvested?0:clamp(s.delay??firstDelay,firstDelay),crop:clamp(s.crop,harvest),
    seeded,elapsed:seeded?clamp(s.elapsed,1e9):0,growth:seeded?clamp(s.growth,stable):0,
    comet:seeded&&Number.isFinite(s.comet)?clamp(s.comet,impactTime+4):null,
    rainStart:clamp(s.rainStart,1e9),
    wetland,filter:wetland===wetlandTime?clamp(s.filter,filterPeriod)%filterPeriod:0,
    celebration:celebrating?clamp(s.celebration,festivalTime):null,
    cut:seeded&&Array.isArray(s.cut)?[...new Set(s.cut.filter(i=>Number.isInteger(i)&&i>=0&&i<12))]:[],
    station,homes,settlers,incoming,arrival:incoming?clamp(s.arrival,crossing):null,
    lab:station&&s.lab===true,factory:station&&s.factory===true,seen:seeded&&s.seen===true
  }
  restoreEvents(e.terra,s.events)
  restoreUtilities(e.terra,s.utilities)
}

function produce(s,dt,active,sun){
  if(s.food>=supplyLimit)return
  // The nursery keeps just the first two fruit warm through a blackout.
  // Spending them, changing the time of day or reloading cannot renew that allowance.
  let seconds=s.harvested<2?dt:active
  const wait=Math.min(seconds,s.delay)
  s.delay-=wait
  seconds-=wait
  while(seconds>0&&s.food<supplyLimit){
    const rate=(sun?1:.5)*(s.factory?2:1)
    const need=(harvest-s.crop)/rate
    if(seconds+EPS<need){
      s.crop+=seconds*rate
      break
    }
    seconds-=need
    s.crop=0
    s.food++
    if(s.harvested<2){
      s.harvested++
      if(s.harvested===2)seconds=Math.min(seconds,active-(dt-seconds))
    }
  }
}

function growWetland(s,dt,notify){
  // Roots take hold in the meltwater and then filter it without drawing power.
  // Only seconds after the last patch has opened count towards a bottle.
  if(s.wetland===null)return
  if(s.wetland<wetlandTime){
    const before=s.wetland
    s.wetland=advance(s.wetland,dt,wetlandTime)
    if(s.wetland<wetlandTime)return
    dt=Math.max(0,dt-(wetlandTime-before))
    notify('수생원 복원 완료 · 갈대가 12초마다 물 하나를 정화합니다.')
  }
  if(s.stockWater>=supplyLimit)return
  const total=s.filter+dt,n=Math.floor((total+EPS)/filterPeriod)
  s.stockWater=Math.min(supplyLimit,s.stockWater+n)
  s.filter=s.stockWater===supplyLimit?0:Math.max(0,total-n*filterPeriod)
}

export function cultivate(e,dt,active,sun,notify,stage){
  const s=e.terra
  if(!s)return
  const before=s.harvested,hit=landed(s),air=breathable(e)
  const hasTrees=lifeLevel(s)>.45
  produce(s,dt,active,sun)
  if(!s.seeded){
    if(before<2&&s.harvested===2)notify('온실 수확 완료 · B에서 생명 파종기를 설치하세요.')
    else if(!before&&s.harvested)notify('첫 수확 · 식량 +1　한 번 더 수확하면 파종할 수 있습니다.')
    return
  }
  s.elapsed+=dt
  s.growth=advance(s.growth,active*(s.lab?1.25:1),stable)
  growWetland(s,dt,notify)
  if(s.celebration!==null){
    s.celebration=advance(s.celebration,dt,festivalTime)
    if(s.celebration===festivalTime)s.celebration=null
  }
  if(s.comet!==null){
    s.comet=advance(s.comet,dt,impactTime+4)
    if(Math.abs(s.comet-impactTime)<EPS)s.comet=impactTime
  }
  if(s.arrival!==null){
    const beforeLanding=s.arrival
    s.arrival=advance(s.arrival,dt,crossing)
    if(s.arrival===crossing){
      s.settlers+=s.incoming
      if(s.homes===2&&s.settlers===(stage==='escape'?6:7)){
        const age=Math.max(0,dt-(crossing-beforeLanding))
        s.celebration=age<festivalTime?age:null
        notify('열 번째 주민이 도착했습니다. 착륙장 위에서 드론이 인사합니다.')
      }else notify('착륙 완료 · 이주민 '+s.incoming+'명이 새집에 도착했습니다.')
      s.incoming=0
      s.arrival=null
    }
  }
  if(!hit&&landed(s))notify('얼음 혜성이 녹아 호수가 생겼습니다. 물 +65%')
  else if(!hasTrees&&lifeLevel(s)>.45)notify('별꽃나무가 자랐습니다. B에서 목재를 마련하세요.')
  if(!air&&breathable(e))notify('대기가 안정됐습니다. 걸음을 멈추고 첫 숨을 쉬어 보세요.')
}

export function gardenState(e,stage,night){
  const s=e.terra
  if(!s)return null
  const struck=landed(s),fraction=s.growth/stable
  const powered=e.power>0
  const canGrow=s.food<supplyLimit&&(powered||s.harvested<2)
  const harvestIn=canGrow?Math.ceil(s.delay+(harvest-s.crop)*(night?2:1)/(s.factory?2:1)-EPS):null
  const shower=struck?Math.max(0,s.elapsed-s.rainStart)%120:0
  const rain=struck?clamp(Math.min(shower/3,(21-shower)/5)):0
  return {
    seeded:s.seeded,elapsed:s.elapsed,powered,food:s.food,crop:s.crop/harvest,harvestIn,
    glass:s.glass,stockWater:s.stockWater,wood:s.wood,cut:s.cut,
    comet:s.comet===null?null:clamp(s.comet/impactTime),
    impact:struck?clamp(1-(s.comet-impactTime)/4):0,rain,
    wetland:(s.wetland??0)/wetlandTime,planted:s.wetland!==null,celebration:s.celebration,
    air:Math.min(struck?1:.83,fraction),warmth:clamp(s.growth/62),
    water:clamp(.35*clamp(s.growth/68)+(struck ? .65 : 0)),life:lifeLevel(s),
    breathable:breathable(e),station:s.station,homes:s.homes,lab:s.lab,factory:s.factory,
    settlers:s.settlers,capacity:Math.min(beds(s.homes),stage==='escape'?6:7),
    incoming:s.incoming,arrival:s.arrival===null?null:s.arrival/crossing
  }
}

// The depot can mill one spare crystal or melt one spare ice block at installation.
// Always reserve enough ore for the pilot's unfinished upgrades, even if the
// pilot has already consumed the material that would normally be spare.
const materials={food:'식량',wood:'목재',glass:'유리',stockWater:'물'}
const raw={glass:['quartz',3],stockWater:['ice',2]}
function available(e,key){
  const [kind]=raw[key]
  const spent=new Set(e.depleted)
  const unmined=resources.filter(r=>r.kind===kind&&!spent.has(r.id)).length
  let needed=0
  for(const id of modules){
    for(const level of [0,1])if(level>=(e.upgrades[id]??0))
      needed+=recipe({upgrades:{[id]:level}},id)[kind]??0
  }
  const have=e.bag[kind]??0
  return Number.isSafeInteger(have)&&have>0&&have+unmined>needed
}

function order(e,kind,label,detail,bill={},reason=''){
  const free=e.unlimited===true
  const lines=Object.entries(bill).map(([key,need])=>{
    const saved=e.terra[key],refine=saved<need&&raw[key]&&available(e,key)
    const have=saved+(refine?raw[key][1]:0)
    const stockLabel=refine?(key==='glass'?'유리 · 규사 가공':'물 · 얼음 가공'):materials[key]
    return {label:stockLabel,key,have,need,ore:refine?raw[key][0]:null}
  })
  const short=lines.find(line=>line.have<line.need)
  const error=reason||(!free&&short?materials[short.key]+' '+(short.need-short.have)+'개가 더 필요합니다.':'')
  return {id:'base-'+kind,label,detail,lines,error,disabled:!!error}
}

// Both the dialog and the transaction use this list. A stale or edited command
// must still meet the current placement, capacity and production requirements.
function orders(e,t,trees){
  const list=[]
  const add=(...args)=>list.push(order(e,...args))
  const offline=t.powered?'':'전력이 부족합니다. 아침까지 기다리세요.'
  if(!t.seeded){
    add('seed','생명 파종기 설치','온실 북쪽',{food:2,stockWater:2,glass:3})
  }else{
    if(t.comet===null)add('comet','얼음 혜성 유도','18초 후 착수',{},offline)
    if(t.station&&t.breathable&&t.arrival===null&&t.capacity>t.settlers){
      const n=Math.min(t.capacity-t.settlers,4)
      add('invite','이주민 '+n+'명 초대','식량 '+n+' · 14초',{food:n},offline)
    }
    if(!t.station){
      add('station','통신 기지 건설','안테나와 착륙장',{wood:1,food:2})
    }else{
      if(t.homes<2)add('home','주거 돔 '+(t.homes+1)+'호 건설','목재 2 · 유리 3',{wood:2,glass:3})
      if(!t.lab)add('lab','연구소 건설','목재 2 · 식량 2',{wood:2,food:2})
      if(!t.factory)add('factory','자동화 공장 건설','목재 3 · 유리 3',{wood:3,glass:3})
    }
    if(t.wood<3&&trees.length&&e.unlimited!==true)add('lumber','별꽃나무 수확','목재 +3')
    if(landed(e.terra)&&!t.planted)add('wetland','호숫가 수생원 조성','식량 2 · 20초 뒤 물 정화',{food:2})
    if(t.homes===2&&t.settlers===t.capacity&&t.celebration===null)
      add('festival','입주 기념 공연','식량 1 · 드론 11초',{food:1},offline)
  }
  if(e.unlimited!==true){
    const missing=key=>list.some(a=>a.lines.some(l=>l.key===key&&l.have<l.need))
    if(missing('stockWater'))add('water','응축수 모으기','식량 1 → 물 2',{food:1})
    if(missing('glass'))add('glass','유리 재생','식량 2 → 유리 3',{food:2})
  }
  return list
}

export function gardenMenu(e,t,trees){
  const actions=orders(e,t,trees)
  let stage='기지 정원',headline,hint
  const first=actions[0]
  const shortage=first?.lines.find(line=>line.have<line.need)
  if(!t.seeded){
    headline='온실 수확물로 생명 파종기를 만드세요'
    hint='설치할 때 얼음 1개는 물 2개로, 규사 결정 1개는 유리 3개로 가공합니다.'
    if(t.food<2&&e.unlimited!==true){
      stage=t.food?'두 번째 수확':'첫 수확'
      headline='식량 두 개를 수확하세요'
      hint='창을 닫으면 '+t.harvestIn+'초 뒤 식량 하나를 거둡니다. 첫 두 열매는 정전 중에도 자랍니다.'
    }else if(shortage&&e.unlimited!==true){
      hint='기체 강화에 쓸 광물은 남겨 둡니다. 추가로 수확한 식량을 써서 부족한 재료를 얻으세요.'
    }
  }else if(t.comet===null){
    stage='혜성 유도'
    headline='서북서쪽 분지로 물을 보내세요'
    hint='얼음 혜성이 착수하면 물이 65%p 늘어납니다. 호수는 기체 서북서쪽 30 m에 생깁니다.'
  }else if(t.comet<1){
    stage='혜성 접근'
    headline='북쪽 하늘에서 왼쪽으로 따라가세요'
    hint='창을 닫으면 약 '+Math.ceil((1-t.comet)*impactTime)+'초 뒤 얼음 혜성이 분지에 도착합니다.'
  }else if(t.arrival!==null){
    stage='이주선 접근'
    headline='남동쪽 착륙장으로 가세요'
    hint=(t.arrival<.26?'이주선이 내려오고 있습니다. ':t.arrival<.46?'수송선 문이 열리고 있습니다. ':
      t.arrival<.75?'이주민 '+t.incoming+'명이 내리고 있습니다. ':'새 주민이 마을로 가고 있습니다. ')+
      '착륙장 위치는 156 E / 162 S입니다.'
  }else if(t.celebration!==null){
    stage='입주 기념 공연'
    headline='열 번째 이웃을 맞이합니다'
    hint='착륙장 위 작은 불빛들을 따라가 보세요. 저녁빛 아래에서도 공연을 다시 열 수 있습니다.'
  }else if(!t.station){
    stage='첫 숲'
    headline=t.life<=.45?'별꽃나무가 자라고 있습니다':'통신 기지를 세우세요'
    hint=t.life<=.45?'생명이 45%를 넘으면 별꽃나무가 자랍니다. 목재로 통신 안테나와 착륙장을 만드세요.':
      '나무 한 그루에서 목재 3개를 얻습니다. 통신 기지로 이주민을 초대할 수 있습니다.'
  }else if(first?.id==='base-invite'){
    stage='지구 교신'
    headline='새 이웃을 맞을 준비가 됐습니다'
    hint='이주민 한 명당 식량 하나를 준비하세요. 수송선은 남동쪽 착륙장으로 내려옵니다.'
  }else if(t.homes<2){
    stage='정착지 확장'
    headline='이주민의 집을 지으세요'
    hint='통신 기지 옆에 주거 돔을 세우세요. 대기와 물, 온도, 생명 모두 100%가 되면 초대할 수 있습니다.'
  }else if(!t.breathable){
    stage='대기 안정화'
    headline='네 지표가 모두 100%가 되면 숨을 쉴 수 있습니다'
    hint='연구소는 대기 안정 속도를 25% 높이고, 공장은 식량 생산 속도를 두 배로 높입니다.'
  }else{
    stage='이주 도시'
    headline='화성에 열 명이 살고 있습니다'
    hint=!t.planted?'서쪽 호수에 수생원을 조성하면 전력 없이 물을 얻습니다.':
      t.wetland<1?'수생원이 자라고 있습니다. '+Math.ceil((1-t.wetland)*wetlandTime)+'초 뒤 물을 정화하기 시작합니다.':
      '수생원이 12초마다 물 하나를 정화합니다. 설비·보급에서 물병을 챙기세요.'
  }
  if(!t.powered&&t.harvestIn===null&&!t.breathable){
    headline='축전지가 소진됐습니다'
    hint='아침까지 대기하면 태양광 발전이 재개됩니다. 창을 닫아야 시간이 흐릅니다.'
  }
  const primary=actions.find(a=>!a.disabled)
  if(primary)primary.primary=true
  return {stage,headline,hint,actions,materials:first?.lines??[]}
}

export function gardenAction(e,t,trees,action,placement){
  const fail=message=>({ok:false,changed:false,message})
  const command=orders(e,t,trees).find(a=>a.id===action)
  if(!command)return fail('현재 기지에서 할 수 없는 작업입니다.')
  if(command.error)return fail(command.error)
  const s=e.terra,next={...s}
  let message=command.label+' 완료'
  switch(action){
    case 'base-seed':
      next.seeded=true
      message='첫 파종 · B에서 얼음 혜성을 유도하세요.'
      break
    case 'base-comet':
      next.comet=0
      next.rainStart=s.elapsed+impactTime
      message='북쪽 하늘에서 서북서쪽으로 · 18초 뒤 착수'
      break
    case 'base-station':next.station=true;break
    case 'base-home':next.homes++;break
    case 'base-lab':next.lab=true;message='연구소 가동 · 대기 안정 속도 +25%';break
    case 'base-factory':next.factory=true;message='자동화 공장 가동 · 식량 생산 속도 두 배';break
    case 'base-wetland':
      next.wetland=next.filter=0
      message='수생원 조성 · 20초 뒤부터 서쪽 호수의 갈대가 물을 정화합니다.'
      break
    case 'base-festival':
      next.celebration=0
      message='입주 기념 공연 · 남동쪽 착륙장 위를 보세요.'
      break
    case 'base-invite':
      next.incoming=Math.min(4,t.capacity-s.settlers)
      next.arrival=0
      message='이주선 접근 · 남동쪽 착륙장까지 14초'
      break
    case 'base-lumber':
      next.cut=[...s.cut,trees[0].id]
      next.wood+=3
      message='루미가 별꽃나무를 수확했습니다. 목재 +3'
      break
    case 'base-water':next.stockWater+=2;message='응축수 수집 · 물 +2';break
    case 'base-glass':next.glass+=3;message='유리 재생 · 유리 +3';break
  }
  const blocked=placement(next)
  if(blocked)return fail(blocked)
  if(e.unlimited!==true)for(const line of command.lines){
    if(line.ore)e.bag[line.ore]--
    next[line.key]=line.have-line.need
  }
  e.terra=next
  return {ok:true,changed:true,message}
}
