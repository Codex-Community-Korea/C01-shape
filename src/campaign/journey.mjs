import {createSave} from './save.mjs'

// The campaign retains the original key. Only exploration uses a new pair.
const keys={campaign:'shape.onsite.save.v1',explore:'shape.onsite.explore.v1'}
const stages=new Set(['surface','launch','return'])
const order=entry=>entry?._journey?.order??0
// Check both incoming objects and decoded saves without invoking caller accessors.
const field=(state,key)=>Object.getOwnPropertyDescriptor(state,key)?.value
const compatible=state=>state!=null&&field(state,'seed')===1220&&stages.has(field(state,'stage'))

function read(store,mode){
  const entry=store.load()
  if(!entry)return null
  if(!compatible(entry))return null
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

export function createJourney(storage){
  const slots={campaign:createSave(storage,keys.campaign),explore:createSave(storage,keys.explore)}
  const records={campaign:null,explore:null}
  let initialized=false,mode=null,message='저장 대기'
  function latest(){
    if(!records.campaign)return records.explore?'explore':null
    return order(records.explore)>order(records.campaign)?'explore':'campaign'
  }
  function load(){
    mode=null
    for(const id of Object.keys(slots))records[id]=read(slots[id],id)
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
    if(action==='new'||action==='quick'){
      mode=action==='new'?'campaign':'explore'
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
      if(!compatible(state)||Object.hasOwn(state,'_journey')){
        message='진행 정보 확인 필요'
        return false
      }
      // Observe the other slot's order without acknowledging any external changes
      // to its contents. A stale tab must still fail if it later writes that slot.
      const other=mode==='campaign'?'explore':'campaign'
      const peer=createSave(storage,keys[other])
      const current=read(peer,other)
      if(peer.status()==='저장소 접근 불가'){message=peer.status();return false}
      const n=Math.max(order(current),order(records.campaign),order(records.explore))+1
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
    get campaign(){return copy(records.campaign)},
    get explore(){return copy(records.explore)}
  }
}
