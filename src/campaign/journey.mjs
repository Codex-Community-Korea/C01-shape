import {createSave, defaultPlanetSize} from './save.mjs'

// Each mode owns its two generations. Keep the original campaign and exploration keys.
const keys={campaign:'shape.onsite.save.v1',explore:'shape.onsite.explore.v1',settlement:'shape.onsite.settlement.v1'}
const modes=Object.keys(keys)
const fresh={new:'campaign',quick:'explore',settle:'settlement'}
const stages=new Set(['surface','launch','return'])
const order=entry=>entry?._journey?.order??0
// Check both incoming objects and decoded saves without invoking caller accessors.
const field=(state,key)=>state==null?undefined:Object.getOwnPropertyDescriptor(state,key)?.value
function compatible(state,mode){
  if(field(state,'seed')!==1220||!stages.has(field(state,'stage')))return false
  const colony=field(state,'colony')
  if(field(colony,'demo')===true)return false
  if(mode!=='settlement')return true
  const chapter=field(colony,'chapter')
  return Number.isInteger(chapter)&&chapter>=1&&chapter<=5
}

function read(store,mode){
  const entry=store.load()
  if(!entry)return null
  if(!compatible(entry,mode))return null
  if(!Object.hasOwn(entry,'_journey'))return mode==='campaign'?entry:null
  const stamp=entry._journey
  return stamp?.mode===mode&&Number.isSafeInteger(stamp.order)&&stamp.order>0?entry:null
}

// Neither a mutable world nor a menu preview may share objects with the checkpoint.
function copy(entry){
  if(!entry)return null
  const state=JSON.parse(JSON.stringify(entry))
  delete state._journey
  return state
}

export function createJourney(storage,planetSize=defaultPlanetSize){
  // Capture one planet for both the writable slots and read-only peer probes.
  const open=id=>createSave(storage,keys[id],planetSize)
  const slots=Object.fromEntries(modes.map(id=>[id,open(id)]))
  const records={}
  let initialized=false,mode=null,message='저장 대기'
  function latest(){
    let best=null
    for(const id of modes){
      if(records[id]&&(!best||order(records[id])>order(records[best])))best=id
    }
    return best
  }
  function load(){
    mode=null
    for(const id of modes)records[id]=read(slots[id],id)
    initialized=true
    const id=latest()
    if(id)message=slots[id].status()
    else {
      const results=Object.values(slots).map(s=>s.status())
      message=results.find(s=>s==='저장소 접근 불가'||s==='저장 기록 손상')??
        (results.every(s=>s==='저장 기록 없음')?'저장 기록 없음':'호환되지 않는 저장 기록')
    }
    return copy(records[id])
  }
  function start(action){
    if(!initialized)load()
    // Do not clear or replace either generation on a menu choice or during descent.
    if(typeof action==='string'&&Object.hasOwn(fresh,action)){
      mode=fresh[action]
      message='저장 대기'
      return null
    }
    const id=action==='continue'?latest():action
    if(typeof id!=='string'||!Object.hasOwn(slots,id)||!records[id]){
      mode=null
      message='이어갈 기록 없음'
      return null
    }
    mode=id
    message=slots[id].status()
    return copy(records[id])
  }
  function save(state){
    if(!mode){message='여정을 먼저 시작하세요.';return false}
    try{
      if(!compatible(state,mode)||Object.hasOwn(state,'_journey')){
        message='진행 정보 확인 필요'
        return false
      }
      // Observe peer orders without acknowledging their changes for this tab.
      // A stale tab must still fail if it later tries to write one of those slots.
      let newest=Math.max(...modes.map(id=>order(records[id])))
      for(const id of modes){
        if(id===mode)continue
        const peer=open(id)
        const current=read(peer,id)
        if(peer.status()==='저장소 접근 불가'){message=peer.status();return false}
        newest=Math.max(newest,order(current))
      }
      const n=newest+1
      if(!Number.isSafeInteger(n)){message='저장 순서 확인 필요';return false}
      // Keep order and mode inside the checked payload, in one atomic write.
      // Preserve property descriptors so the save validator can reject accessors.
      const entry=Object.create(Object.getPrototypeOf(state),Object.getOwnPropertyDescriptors(state))
      entry._journey={mode,order:n}
      const ok=slots[mode].save(entry)
      message=slots[mode].status()
      if(ok)records[mode]=JSON.parse(JSON.stringify(entry))
      return ok
    }catch{
      message='진행 정보 확인 필요'
      return false
    }
  }
  return {
    load,start,save,status:()=>message,
    get mode(){return mode},
    get active(){return mode!==null},
    get available(){return latest()!==null},
    get count(){return modes.filter(id=>records[id]).length},
    get campaign(){return copy(records.campaign)},
    get explore(){return copy(records.explore)},
    get settlement(){return copy(records.settlement)}
  }
}
