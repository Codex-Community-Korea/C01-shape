import {costs,labels,resources,deposits,collect,repair,upgrade,createEconomy,
  modules,recipe,drillReady,needsDrill,restoreEquipment} from './economy.mjs'
import {distance,delta} from '../planet/terrain.mjs'

const colours={scrap:'#f6b66c',dust:'#f68665',iron:'#dcc4a4',quartz:'#adabfd',ice:'#86e9ff',
  titanium:'#acdef7',aurorite:'#73ffd9',iridium:'#f38af1'}
export const reach=2.85

export function affordable(e,id){
  const items=recipe(e,id)
  if(!items||needsDrill(e,id))return false
  return e.unlimited===true||Object.entries(items).every(([k,n])=>e.bag[k]>=n)
}
export function bill(id,e,names=labels){
  const items=e?recipe(e,id):costs[id]
  if(items&&e?.unlimited===true)return '자재 소모 없음'
  return Object.entries(items??{}).map(([k,n])=>(names[k]??labels[k])+' '+(e?(e.bag[k]??0)+'/':'')+n).join(' · ')
}
const byId=new Map(deposits.map(item=>[item.id,item]))
// Mine a single exposed layer. The surface model has metre positions rather
// than unit voxels, so map the nearest vein to each neighbouring drill cell.
export const drillSpacing=1.8
export function drillPattern(center,candidates){
  const cells=new Map()
  for(const item of candidates){
    if((item.depth??0)!==(center.depth??0))continue
    const x=delta(item.x-center.x)/drillSpacing,z=delta(item.z-center.z)/drillSpacing
    if(Math.abs(x)>=1.5||Math.abs(z)>=1.5)continue
    const col=Math.round(x),row=Math.round(z),key=3*row+col
    if(!key)continue
    const error=(x-col)**2+(z-row)**2
    if(!cells.has(key)||error<cells.get(key).error)cells.set(key,{item,error})
  }
  return [center,...Array.from(cells.values(),cell=>cell.item)]
}
function describe(item,d){
  const depth=item.depth?' · 지하 '+item.depth+' m':''
  return {...item,d,near:d<=reach,label:labels[item.kind]+depth}
}
export function chooseTarget(e,p,ramp,tracking){
  const nearRamp=distance(p,ramp)<=reach
  // The polar survey needs a real ice sample even before the ship is repaired.
  if(!e.repaired){
    const ice=byId.get('ice-10')
    const d=ice?distance(p,ice):Infinity
    if(d<=reach&&!e.depleted.includes(ice.id))return describe(ice,d)
  }
  if(!e.repaired&&affordable(e,'repair'))return {...ramp,id:'repair',label:'기체 수리',near:nearRamp}
  const next=e.repaired?tracking:'repair'
  if(e.repaired&&next&&affordable(e,next)){
    if(!modules.includes(next))return {...ramp,id:'construct',label:labels[next]+' 건설',near:true}
    return {...ramp,id:'install',label:labels[next]+' '+(e.upgrades[next]+1)+'단계 장착',near:nearRamp}
  }
  const items=next&&recipe(e,next)
  // Keep the tracked recipe ahead of a closer unrelated vein. Avoid sorting every frame.
  let focus,nearest=Infinity
  const spent=new Set(e.depleted)
  for(const node of drillReady(e)?deposits:resources){
    if(spent.has(node.id))continue
    if(items&&!(items[node.kind]>(e.bag[node.kind]??0)))continue
    const d=distance(p,node)
    if(d<nearest){nearest=d;focus=node}
  }
  if(!focus)return {...ramp,id:'dock',label:'기체 탑승',near:nearRamp}
  return describe(focus,nearest)
}
export function cargo(e){
  return Object.keys(colours).filter(key=>e.bag[key]||(!e.repaired&&key in costs.repair)).map(key=>
    '<span><i style="--tint:'+colours[key]+'"></i>'+labels[key]+' <b>'+e.bag[key]+'</b></span>').join('')
}
export function checklist(e,id){
  const items=recipe(e,id)
  if(items&&e.unlimited===true)return '<span class="done">자원 무제한</span>'
  return Object.entries(items??{}).map(([key,n])=>
    '<span class="'+(e.bag[key]>=n?'done':'')+'">'+labels[key]+' <b>'+(e.bag[key]??0)+'/'+n+'</b></span>').join('')
}
export function createWork({radio,toast}){
  let economy,target,job,tracking,aimed,holding,lastBoard
  function canMine(id){
    const node=byId.get(id)
    return !!node&&(!node.depth||drillReady(economy))&&!economy.depleted.includes(id)
  }
  const wide=()=>drillReady(economy)&&economy.drillWide
  function preview(id){
    if(!canMine(id))return []
    const center=byId.get(id)
    if(!wide())return [center]
    const spent=new Set(economy.depleted)
    return drillPattern(center,deposits.filter(r=>!spent.has(r.id)))
  }
  function harvest(id){
    const veins=preview(id)
    if(veins.length<=1)return collect(economy,id)
    // Don't partially consume the seam if any count fails validation.
    const next={...economy,bag:{...economy.bag},depleted:[...economy.depleted]}
    const loot=new Map()
    for(const item of veins){
      const result=collect(next,item.id)
      if(!result.ok)return result
      loot.set(item.kind,(loot.get(item.kind)??0)+1)
    }
    Object.assign(economy.bag,next.bag)
    economy.depleted.push(...veins.map(node=>node.id))
    return {ok:true,message:Array.from(loot,([kind,n])=>labels[kind]+' +'+n).join(' · ')}
  }
  function toggleDrill(){
    if(!drillReady(economy)){toast('부품을 두 번 장착하면 드릴 Mk.III가 열립니다.');return false}
    cancel()
    economy.drillWide=!wide()
    if(lastBoard)focus(lastBoard)
    radio.play('select')
    toast(wide()?'드릴 Mk.III · 같은 깊이 3×3':'드릴 Mk.III · 한 칸')
    return true
  }
  function aim(id,held=false){
    aimed=canMine(id)?byId.get(id):null
    holding=!!aimed&&held
    if(job?.mouse&&(!holding||job.id!==aimed.id))job=null
    return !!aimed
  }
  function cancel(){
    job=aimed=null
    holding=false
  }
  function reset(saved){
    economy=saved?restoreEquipment(saved):createEconomy()
    economy.drillWide??=true
    lastBoard=target=tracking=null
    cancel()
  }
  function focus(board){
    lastBoard=board
    // A single E press commits to its original vein. Pointer work requires
    // continuous contact, and must never spill over to an automatic target.
    const item=job&&!job.mouse?byId.get(job.id):aimed
    target=item&&canMine(item.id)?describe(item,distance(board.pilot,item)):
      chooseTarget(economy,board.pilot,board.ramp.end,tracking)
    if(target.kind&&wide()){
      target.area=preview(target.id).map(r=>r.id)
      if(target.area.length>1)target.label+=' · '+target.area.length+'곳'
    }
    return target
  }
  function result(res,sound){
    radio.play(res.ok?sound:'error')
    toast(res.message)
    if(res.ok&&sound!=='mine')tracking=null
    return res.ok
  }
  function track(id){
    tracking=economy.repaired&&recipe(economy,id)&&!needsDrill(economy,id)?id:null
    cancel()
    if(lastBoard)focus(lastBoard)
  }
  function setUnlimited(on){
    const enabled=on===true
    if(economy.unlimited!==enabled){
      economy.unlimited=enabled
      // Re-evaluate an active route against the real bag as soon as supply changes.
      track(tracking)
    }
    return enabled
  }
  function install(id){
    if(!modules.includes(id))return false
    const res=upgrade(economy,id)
    if(!res.ok)track(id)
    const done=result(res,'build')
    if(done&&lastBoard)focus(lastBoard)
    return done
  }
  function step(board,input,dt){
    if(board.phase!=='walking'){cancel();return false}
    const p=board.pilot
    if(input.pressed.has('KeyC')&&toggleDrill())return false
    focus(board)
    if(job&&(!p.grounded||p.speed>.05||!target.near||target.id!==job.id))job=null
    if(target.id==='construct'){job=null;return false}
    if(target.id==='install'){
      job=null
      if(input.pressed.has('KeyE')){
        if(target.near)return install(tracking)
        toast('기체 발판에서 장착할 수 있습니다.')
      }
      return false
    }
    const mouse=holding&&target.id===aimed?.id
    if(!job&&(mouse||input.pressed.has('KeyE')||input.held?.has('KeyE'))){
      if(p.grounded&&target.near&&target.id!=='dock'&&p.speed<.05){
        job={id:target.id,mouse,progress:0,repairing:target.id==='repair'}
        radio.play('scan')
      }else if(input.pressed.has('KeyE')){
        toast(!target.near?'표시된 지점에서 2.8 m 안으로 접근하세요.':'발을 땅에 붙이고 멈춰 주세요.')
      }
    }
    if(!job)return false
    p.heading=Math.atan2(delta(target.x-p.x),delta(p.z-target.z))
    job.progress+=dt/(job.repairing?1.45:.66+.2*(target.depth??0))
    if(job.progress<1)return false
    const done=job.repairing?result(repair(economy),'repair'):result(harvest(job.id),'mine')
    cancel()
    focus(board)
    return done
  }
  reset()
  return {reset,focus,step,install,cancel,track,aim,canMine,preview,toggleDrill,setUnlimited,
    get wide(){return wide()},
    get economy(){return economy},get target(){return target},get job(){return job},get tracking(){return tracking}}
}
