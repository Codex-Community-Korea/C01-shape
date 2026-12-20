import {createFlightLink} from '../race/flight-link.mjs'
import {createRecords} from '../race/records.mjs'
import {partKeys} from '../pilot/kite-fit.mjs'

// The journey slot owns durability and tab conflicts. Keep the flight ledger
// (including its temporary mirror) local to this particular checkpoint.
const key='flight'
function installed(ground,flight){
  if(!flight?.kiteFit)return true
  const {repaired,upgrades}=ground.economy??{}
  if(repaired!==true||!upgrades)return false
  // A historical receipt can predate further purchases on the surface.
  return partKeys.every(part=>{
    const level=upgrades[part]??0
    return Number.isInteger(level)&&level<=2&&level>=flight.modules[part]
  })
}
export function createReturn(saved=null){
  const entries=new Map()
  const memory={
    getItem:name=>entries.get(name)??null,
    setItem:(name,value)=>entries.set(name,value),
    removeItem:name=>entries.delete(name)
  }
  const records=createRecords(memory,'records')
  const link=createFlightLink(memory,key,receipt=>{
    if(receipt.kiteFit && receipt.outcome!=='abort')records.record(receipt)
  })

  function stage(){
    if(link.sandbox)return null
    const {status,last}=link.summary()
    if(status!=='ready')return null
    if(last)return 'return'
    return link.pending()?'launch':null
  }

  if(saved?.seed===1220 && typeof saved.flightLedger==='string' &&
     ['surface','launch','return'].includes(saved.stage)){
    entries.set(key,saved.flightLedger)
    // Let the ledger check its own version, checksum, ticket and receipt.
    // A damaged entry must not block a later launch from the ground.
    if(stage()!==(saved.stage==='surface'?'return':saved.stage)||
       !installed(saved,link.pending()??link.summary().last))entries.clear()
    else if(typeof saved.flightRecords==='string')entries.set('records',saved.flightRecords)
  }

  function pack(ground){
    const next=stage()
    if(!next||ground?.stage!=='surface'||ground.seed!==1220)return null
    if(!installed(ground,link.ticket??link.pending()??link.summary().last))return null
    const state={...ground,stage:next,flightLedger:entries.get(key)}
    if(entries.has('records'))state.flightRecords=entries.get('records')
    return state
  }

  function resume(){
    if(link.race&&!link.race.result)return link.race
    const pending=link.pending()
    if(pending)return link.resume(pending.id)
    const outcome=link.summary().last?.outcome
    return outcome==='failure'||outcome==='abort'?link.retry():null
  }

  return {link,records,pack,resume,get hasFlight(){return stage()!==null}}
}
