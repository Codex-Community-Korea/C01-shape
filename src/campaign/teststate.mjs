import {build,costs,createEconomy,modules,restoreEquipment,tickBase} from '../surface/economy.mjs'
import {plots} from '../surface/base.mjs'
import {restoreGarden} from '../surface/terraform.mjs'

const catalogue=items=>Object.freeze(items.map(item=>Object.freeze(item)))
export const testStages=catalogue([
  {id:'egress',label:'불시착 현장',detail:'해치에서 내려 첫 광물 채굴',facilities:0,residents:0},
  {id:'repair',label:'임시 기지',detail:'F로 선체 수리 후 이륙',facilities:4,residents:0},
  {id:'upgrade',label:'광물 가공 기지',detail:'J로 첫 기체 부품 선택',facilities:9,residents:2},
  {id:'escape',label:'발사 준비 기지',detail:'8단계 강화 완료 · 지구 귀환',facilities:17,residents:4}
])
export const terraStages=catalogue([
  {id:1,label:'온실 수확',detail:'열매가 익고 식량 두 개가 쌓입니다.'},
  {id:2,label:'첫 파종',detail:'B에서 생명 파종기를 설치하세요.'},
  {id:3,label:'혜성 착수',detail:'얼음 혜성이 호수와 첫 비를 만듭니다.'},
  {id:4,label:'첫 호흡',detail:'잠시 멈춰 헬멧을 벗는 모습을 보세요.'},
  {id:5,label:'이주 도시',detail:'착륙장에서 이주민 세 명을 맞이합니다.'}
])
export const testShots=catalogue([
  {id:'free',label:'자유 촬영'},
  {id:'dawn',label:'기지의 새벽'},
  {id:'rain',label:'비 오는 기지'},
  {id:'window',label:'주거 돔 창가'},
  {id:'garden',label:'온실 정원'},
  {id:'harvest',label:'온실 수확'},
  {id:'aurora',label:'오로라'}
])

const aliases=new Map([['ground','egress'],['descent','egress'],['impact','egress'],['reflight','repair']])
const stageOf=id=>aliases.get(id)??id
const sceneHour={dawn:5.6,rain:8,window:19.5,garden:9,harvest:21,aurora:.5}
const defaultURL=()=>globalThis.location?.href??'http://localhost/'

function options(value){
  const id=value?.id, stage=stageOf(id)
  if(!testStages.some(s=>s.id===stage))return null
  const flag=v=>v===true||v==='1'||v===1
  const number=typeof value.terra==='string'&&/^[1-5]$/.test(value.terra)?Number(value.terra):value.terra
  const terra=stage==='upgrade'&&terraStages.some(s=>s.id===number)?number:undefined
  const film=!terra&&flag(value.film)
  const ship=typeof value.ship==='string'&&/^[0-5]$/.test(value.ship)?Number(value.ship):value.ship
  return {
    id,ship:Number.isInteger(ship)&&ship>=0&&ship<6?ship:1,
    resources:flag(value.resources),film,
    ...(terra?{terra}:{}),
    shot:film&&stage==='escape'&&testShots.some(s=>s.id===value.shot)?value.shot:'free'
  }
}

function address(input){
  try{
    const url=new URL(input,defaultURL())
    if(['file:','http:','https:'].includes(url.protocol))return url
  }catch{}
  return null
}

export function readTest(url=defaultURL()){
  const query=url instanceof URLSearchParams?url:address(url)?.searchParams
  if(!query)return null
  return options({id:query.get('test'),ship:query.get('ship'),resources:query.get('resources'),
    film:query.get('film'),shot:query.get('shot'),terra:query.get('terra')})
}

export function testUrl(config,base=defaultURL()){
  const url=address(base),test=options(config)
  if(!url||!test)return null
  // A shared checkpoint is self-contained. Omit credentials and unrelated launch parameters.
  const planet=url.searchParams.get('planet')
  url.username=url.password=url.search=url.hash=''
  const q=url.searchParams
  q.set('test',test.id)
  if(planet==='1536'||planet==='288')q.set('planet',planet)
  q.set('ship',String(test.ship))
  q.set('resources',test.resources?'1':'0')
  if(test.terra)q.set('terra',String(test.terra))
  if(test.film){
    q.set('film','1')
    q.set('shot',test.shot)
  }
  return url.href
}

// A rehearsal owns its entire world. No journey slot, inventory or live pilot is reused.
export function testCheckpoint(config){
  const test=options(config)
  if(!test)return null
  const source=test.id
  test.id=stageOf(source)
  const index=testStages.findIndex(s=>s.id===test.id)
  const economy=createEconomy()
  // The solar station predates the damaged ship at the repair checkpoint.
  economy.repaired=true
  for(const kind of ['solar','hab','greenhouse'].slice(0,index)){
    const {x,z}=plots[kind]
    Object.assign(economy.bag,costs[kind])
    const result=build(economy,kind,x,z)
    if(!result.ok)throw new Error(result.message)
  }
  economy.repaired=index>=2||source==='reflight'
  if(index)economy.reserve=150
  if(index===1&&!economy.repaired)Object.assign(economy.bag,costs.repair)
  if(index===2)Object.assign(economy.bag,{iron:4,quartz:2,ice:3})
  if(index===3){
    for(const id of modules)economy.upgrades[id]=2
    restoreEquipment(economy)
    economy.bag.titanium=4
    tickBase(economy,22)
  }
  // Prepare the same stock on either setting so switching back restores real costs.
  economy.unlimited=test.resources
  const checkpoint={
    seed:1220,stage:'surface',test,economy,
    hour:sceneHour[test.shot]??[7.7,8.5,10.5,14.5][index],
    player:{x:138.35,z:143.15,yaw:0,seated:index===0&&source!=='ground'},
    suit:{health:100,oxygen:100,jet:100,items:{oxygen:2,kit:2,water:0}},
    expedition:{upgraded:index===3}
  }
  if(test.terra)prepareGarden(checkpoint,test.terra)
  return checkpoint
}

// Stage the next visible event, not its outcome. Each replay starts from a new
// working economy. Nothing here reads or writes a journey slot.
function prepareGarden(checkpoint,n){
  const {economy:e,player}=checkpoint
  const {x,z}=plots.greenhouse
  const free=e.unlimited
  e.unlimited=false
  const result=build(e,'greenhouse',x,z)
  if(!result.ok)throw new Error(result.message)
  e.unlimited=free
  tickBase(e,n===1?12:22)
  restoreGarden(e,'upgrade')
  const s=e.terra
  Object.assign(s,{checkpoint:n,delay:0,crop:4.2,food:2,harvested:2})
  if(n===1){
    Object.assign(player,{x:129.3,z:142.2,yaw:.68})
    Object.assign(s,{food:1,harvested:1})
  }
  if(n===2)Object.assign(player,{x:146.8,z:133.75,yaw:2.86})
  if(n<3)return
  Object.assign(s,{seeded:true,elapsed:60,growth:60,comet:15.6,rainStart:62.4,food:6})
  e.bag.quartz=e.bag.ice=0
  if(n===3){
    Object.assign(player,{x:124.1,z:139.4,yaw:-.42})
    return
  }
  Object.assign(s,{elapsed:109,growth:109,comet:22,food:10,wetland:10})
  if(n===4){
    Object.assign(player,{x:143.15,z:124.6,yaw:.21})
    checkpoint.hour=8
    return
  }
  Object.assign(s,{elapsed:160,growth:111.25,seen:true,station:true,homes:2,lab:true,factory:true,
    settlers:4,incoming:3,arrival:0,stockWater:6,glass:3,wood:2,wetland:20})
  Object.assign(s.utilities,{water:true,oxygen:true,refinery:true,buffer:10,fuel:2})
  Object.assign(player,{x:151.8,z:158.1,yaw:2.04})
  checkpoint.hour=16
}
