import {supplyLimit} from './suit.mjs'

// Optional equipment shares the spare 1 kW bus. The greenhouse owns the
// battery, daylight and irrigation clocks, including the final partial tick.
const ids=['water','oxygen','refinery']
const names={water:'물 추출기',oxygen:'산소 발생기',refinery:'연료 정제기'}
const cost={water:1,oxygen:2,refinery:2}
const period=Object.freeze({water:4,oxygen:2,refinery:6})
const description={water:'4초에 물 +1',oxygen:'반경 10 m 산소 공급',refinery:'6초에 물 1 → 연료 1'}
const limit=99,capacity=150,bufferMax=12,eps=1e-9
const clamp=(v,max)=>Number.isFinite(v)?Math.max(0,Math.min(v,max)):0
const stock=n=>Number.isSafeInteger(n)?clamp(n,limit):0
const installed=(u,id)=>ids.includes(id)&&u[id]===true
const waterReserve=s=>s.seeded?0:2
const slice=(u,id)=>u.priority===id?4:2
const chargeLeft=e=>Number.isFinite(e.reserve)?clamp(e.reserve,capacity):capacity

export function restoreUtilities(s,stored){
  const u={paused:{},work:{},night:stored?.night===true}
  for(const id of ids){
    u[id]=stored?.[id]===true
    u.paused[id]=u[id]&&stored?.paused?.[id]===true
    const seconds=stored?.work?.[id]
    u.work[id]=u[id]&&Number.isFinite(seconds)&&seconds>=0&&seconds<period[id]?seconds:0
  }
  u.fuel=u.refinery?stock(stored?.fuel):0
  u.buffer=u.oxygen?clamp(stored?.buffer,bufferMax):0
  u.damaged=installed(u,stored?.damaged)?stored.damaged:null
  u.priority=installed(u,stored?.priority)?stored.priority:null
  u.turn=installed(u,stored?.turn)?stored.turn:null
  u.used=u.turn?clamp(stored.used,slice(u,u.turn)):0
  s.utilities=u
  return u
}

function available(e,u,id){
  if(!u[id]||u.damaged===id||u.paused[id])return false
  if(id==='water')return stock(e.terra.stockWater)<limit
  if(id==='refinery')return u.fuel<limit&&(e.unlimited===true||e.terra.stockWater>waterReserve(e.terra))
  return true
}

function select(e,u){
  if(u.turn&&u.used+eps<slice(u,u.turn)&&available(e,u,u.turn))return u.turn
  const first=ids.indexOf(u.turn)+1
  for(let i=0;i<ids.length;i++){
    const id=ids[(first+i)%ids.length]
    if(available(e,u,id))return id
  }
  return null
}

export function stepUtilities(e,dt,active,sun,notify=()=>{}){
  const s=e.terra
  if(!s||!Number.isFinite(dt)||dt<=0)return 0
  const u=s.utilities??restoreUtilities(s)
  u.night=!sun
  if(!u.water&&!u.oxygen&&!u.refinery)return 0
  // Match the event clock's catch-up limit. No production while the game is paused.
  const powered=clamp(active,Math.min(dt,600))
  let left=powered
  // A slice is two seconds, or four for the priority machine. Suspended
  // machines keep their progress without reserving power or ingredients.
  while(left>eps){
    const id=select(e,u)
    if(!id)break
    if(id!==u.turn||u.used+eps>=slice(u,id))u.used=0
    u.turn=id
    const seconds=Math.min(left,slice(u,id)-u.used,period[id]-u.work[id])
    u.used+=seconds
    left-=seconds
    // The accumulator supplies the pilot while the other machines run.
    u.buffer=clamp(u.buffer+(id==='oxygen'?5:-1)*seconds,bufferMax)
    u.work[id]+=seconds
    if(u.work[id]+eps>=period[id]){
      u.work[id]=0
      if(id==='water')s.stockWater=stock(s.stockWater)+1
      if(id==='refinery'){
        if(e.unlimited!==true)s.stockWater--
        if(++u.fuel===1)notify('첫 연료 완성 · B에서 축전지를 충전하세요.')
      }
    }
  }
  u.buffer=Math.max(0,u.buffer-left-(dt-powered))
  return powered-left
}

export const oxygenActive=u=>!!(u?.oxygen&&u.damaged!=='oxygen'&&!u.paused.oxygen&&u.buffer>eps)

export function utilityState(e){
  const s=e.terra
  if(!s)return null
  const u=s.utilities??restoreUtilities(s)
  const powered=e.power>0
  const active=powered?select(e,u):null
  const running={},progress={}
  for(const id of ids){
    running[id]=id===active
    progress[id]=id==='oxygen'?u.buffer/bufferMax:u.work[id]/period[id]
  }
  return {water:u.water,oxygen:u.oxygen,refinery:u.refinery,count:ids.filter(id=>u[id]).length,
    fuel:u.fuel,stockWater:stock(s.stockWater),damaged:u.damaged,paused:{...u.paused},priority:u.priority,
    powered,night:u.night,active,kw:active?1:0,running,progress,period,buffer:u.buffer,
    supplying:oxygenActive(u)}
}

function orders(e){
  const s=e.terra
  if(!s)return []
  const u=s.utilities??restoreUtilities(s)
  const free=e.unlimited===true
  const list=[]
  function add(op,id,label,detail,food=0,reason=''){
    const price=free?0:food
    const error=reason||(price>stock(s.food)?'식량 '+(price-stock(s.food))+'개가 더 필요합니다.':'')
    const payment=food?(free?'비용 없음':'식량 '+food)+' · ':''
    list.push({id:'base-utility-'+op+(id?'-'+id:''),label,detail:payment+detail,
      disabled:!!error,error,primary:false,op,machine:id,price})
  }
  if(u.damaged)add('repair',null,names[u.damaged]+' 수리','가동 복구',1)
  for(const id of ids)if(!u[id])add('build',id,names[id]+' 건설',description[id],cost[id])
  if(u.refinery){
    const room=capacity-chargeLeft(e)
    add('charge',null,'축전지 충전',(free?'비용 없음':'연료 1')+' · 최대 +75 kJ',0,
      room<=eps?'축전지가 가득 찼습니다.':!free&&!u.fuel?'연료 1개가 필요합니다.':'')
  }
  for(const id of ids){
    if(!u[id]||u.damaged===id)continue
    const paused=u.paused[id],priority=u.priority===id
    add('toggle',id,names[id]+(paused?' 재개':' 정지'),paused?'순환에 다시 연결':'진행률 유지')
    add('priority',id,names[id]+(priority?' 우선 해제':' 우선'),priority?'2초씩 균등 배정':'한 차례에 4초 배정',
      0,paused?'먼저 가동을 재개하세요.':'')
  }
  const primary=list.find(a=>!a.disabled&&['build','repair','charge'].includes(a.op))
  if(primary)primary.primary=true
  return list
}

export function utilityActions(e){
  return orders(e).map(({op,machine,price,...button})=>button)
}

const packs=[
  {kind:'water',label:'물병',detail:'물 1',water:1},
  {kind:'oxygen',label:'비상 산소',detail:'산소 비축 5초',oxygen:5},
  {kind:'kit',label:'응급 키트',detail:'식량 2 · 물 1',food:2,water:1}
]

// The outpost stores untreated water and an oxygen buffer. Only sealed
// supplies go into the suit. The same order is checked again on click.
export function packActions(e,suit){
  const s=e.terra,u=s?.utilities,items=suit?.state?.items
  if(!u||!items)return []
  const free=e.unlimited===true
  return packs.map(({kind,label,detail,food=0,water=0,oxygen=0})=>{
    const have=items[kind]??0
    let error=''
    if(have>=supplyLimit)error='보유 한도 '+supplyLimit+'개'
    else if(oxygen&&!u.oxygen)error='산소 발생기 필요'
    else if(oxygen&&u.damaged==='oxygen')error='산소 발생기 수리 필요'
    else if(!free){
      if(s.food<food)error='식량 '+(food-s.food)+'개 부족'
      else if(s.stockWater<water)error='물 1개 필요'
      else if(water&&s.stockWater-water<waterReserve(s))error='파종용 물 2개 보존'
      else if(u.buffer+eps<oxygen)error='산소 비축 5초 필요'
    }
    return {id:'base-pack-'+kind,kind,label,have,detail:free?'비용 없음':detail,error,disabled:!!error}
  })
}

export function packSupply(e,action,suit){
  const order=packActions(e,suit).find(row=>row.id===action)
  if(!order||order.disabled)return {ok:false,changed:false,message:order?.error||'우주복을 연결하세요.'}
  const result=suit.give(order.kind,1)
  if(result.ok&&e.unlimited!==true){
    const {food=0,water=0,oxygen=0}=packs.find(p=>p.kind===order.kind)
    e.terra.food-=food
    e.terra.stockWater-=water
    e.terra.utilities.buffer=Math.max(0,e.terra.utilities.buffer-oxygen)
  }
  return {...result,changed:result.ok}
}

export function actUtility(e,action,blocked=()=>null){
  const fail=message=>({ok:false,changed:false,message})
  const cmd=orders(e).find(row=>row.id===action)
  if(!cmd||cmd.disabled)return fail(cmd?.error||'현재 설비 상태를 확인하세요.')
  const s=e.terra,u=s.utilities,id=cmd.machine
  let message=cmd.label+' 완료'
  if(cmd.op==='build'){
    const reason=blocked(id)
    if(reason)return fail(reason)
    u[id]=true
  }else if(cmd.op==='repair'){
    u.damaged=null
  }else if(cmd.op==='charge'){
    if(e.unlimited!==true)u.fuel--
    e.reserve=Math.min(capacity,chargeLeft(e)+75)
    e.power=1
    message='축전지 충전 · '+Math.round(100*e.reserve/capacity)+'%'
  }else if(cmd.op==='toggle'){
    u.paused[id]=!u.paused[id]
    if(u.paused[id]&&u.priority===id)u.priority=null
  }else{
    u.priority=u.priority===id?null:id
    u.turn=u.priority
    u.used=0
  }
  if(cmd.price)s.food-=cmd.price
  return {ok:true,changed:true,message}
}

// A failed response may disable one optional machine, never the greenhouse.
export function damageUtility(e,kind,notify=()=>{}){
  const u=e.terra?.utilities
  if(!u||u.damaged||!['storm','meteor'].includes(kind))return false
  const id=select(e,u)??ids.find(k=>u[k])
  if(!id)return false
  u.damaged=id
  notify(names[id]+' 파손 · B에서 '+(e.unlimited===true?'':'식량 1개로 ')+'수리하세요.')
  return true
}
