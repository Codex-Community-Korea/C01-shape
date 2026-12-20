import {createKiteRefit} from '../pilot/refit.mjs'

const ores={
  iron:['철',0xe69a76],quartz:['규사',0xc4e8fb],ice:['얼음',0x63e7ff],
  titanium:['티타늄',0x94b9f2],aurorite:['오로라이트',0x76ffbd],iridium:['이리듐',0xdc96ff]
}
const drops={
  drone:['iron','quartz'],sentry:['ice','iridium'],ace:['titanium','aurorite'],
  pod:['aurorite','iridium'],queen:['titanium','iridium'],rock:['iron'],ice:['ice','quartz']
}
const effects={
  engine:'기동 속도와 사격 에너지 회복 증가',gyro:'선회 반응 개선 · 노바 충전 증가',
  shield:'보호막 2회 추가 · 선체 피해 감소',missile:'유도탄 4발 추가 · 화력과 관통 사격 강화'
}

// Read each marginal cost from the same KITE workshop as the surface game.
const tiers=Object.keys(effects).map(key=>{
  const refit=createKiteRefit()
  return [1,2].map(level=>{
    const before=refit.state.materials
    refit.set(key,level)
    const {materials,nodes}=refit.state
    const node=nodes.find(n=>n.key===key&&n.level===level)
    const parts=Object.entries(materials).map(([id,n])=>[id,n-(before[id]??0)]).filter(([,n])=>n>0)
    return {key,name:node.branch,detail:effects[key],cost:node.cost,parts}
  })
})
export function manifest(bag){
  return Object.fromEntries(Object.keys(ores).map(id=>[id,
    Number.isSafeInteger(bag?.[id])&&bag[id]>0?bag[id]:0]))
}
export function loadout(g){
  const {engine,gyro,shield,missile}=g.ship.modules
  g.build={power:(1+.1*missile)*(g.upgrade?1.4:1),recharge:[9,12,17][engine],spreadCost:gyro===2?9:12,
    novaGain:[.9,1,1.25][gyro],defense:shield*.1}
  g.offers=tiers.map(row=>{
    const level=g.ship.modules[row[0].key]
    const item=row[Math.min(1,level)]
    return {...item,available:level<2&&item.parts.every(([id,n])=>g.stock[id]>=n)}
  })
  g.available=g.offers.filter(item=>item.available).length
  g.barriers=['ice']
  if(shield>=2)g.barriers.push('reflect')
  if(shield&&gyro)g.barriers.push('pulse')
  if(!g.barriers.includes(g.barrier))g.barrier='ice'
}
export function refit(g,i,pilot){
  const {key,name,available,cost,parts}=g.offers[i]
  const p=g.ship
  if(p.modules[key]>=2)return name+' 최대 단계'
  if(!available)return '재료 부족   ·   '+cost
  const next=pilot.launch({index:p.index,modules:{...p.modules,[key]:p.modules[key]+1}})
  for(const [id,n] of parts)g.stock[id]-=n
  if(key==='shield')p.shield+=2
  if(key==='missile')p.ammo+=4
  for(const field of ['modules','maxSpeed','acceleration','grip','turn'])p[field]=next[field]
  loadout(g)
  return name+' '+p.modules[key]+'단계 장착 완료'
}
export function switchBarrier(g,requested){
  const {barriers}=g
  if(requested&&!barriers.includes(requested))
    return requested==='reflect'?'반사 방어막에는 방어막 2단계가 필요합니다':'펄스에는 방어막과 자이로가 필요합니다'
  if(!requested&&barriers.length===1)return '방어막 2단계 또는 방어막과 자이로가 필요합니다'
  g.barrier=requested??barriers[(barriers.indexOf(g.barrier)+1)%barriers.length]
  return {ice:'빙결   ·   주변 탄 소거',reflect:'반사   ·   공격자에게 반격',pulse:'펄스   ·   2초간 무적'}[g.barrier]
}
export function collect(g,o){
  const ids=o.kind==='rock'&&o.max>=3?['iron','titanium']:drops[o.kind]
  if(!ids)return
  const qty=o.kind==='queen'?2:1
  for(const id of ids){
    g.stock[id]=Math.min(Number.MAX_SAFE_INTEGER,g.stock[id]+qty)
    g.salvage.push({x:o.x,y:o.y,z:o.z,tone:ores[id][1],life:.68})
  }
  g.lootText=ids.map(id=>ores[id][0]+' +'+qty).join('  ·  ')
  g.lootUntil=g.t+1.35
  loadout(g)
}
