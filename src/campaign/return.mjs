import {createFlightLink} from '../race/flight-link.mjs'

// The journey slot owns durability and tab conflicts. Keep the flight ledger
// (including its temporary mirror) local to this particular checkpoint.
const key='flight'
export function createReturn(saved=null){
  const entries=new Map()
  const link=createFlightLink({
    getItem:name=>entries.get(name)??null,
    setItem:(name,value)=>entries.set(name,value),
    removeItem:name=>entries.delete(name)
  },key)

  function stage(){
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
    if(stage()!==(saved.stage==='surface'?'return':saved.stage))entries.clear()
  }

  function pack(ground){
    const next=stage()
    if(!next||ground?.stage!=='surface'||ground.seed!==1220)return null
    return {...ground,stage:next,flightLedger:entries.get(key)}
  }

  function resume(){
    if(link.race&&!link.race.result)return link.race
    if(link.pending())return link.resume()
    const outcome=link.summary().last?.outcome
    return outcome==='failure'||outcome==='abort'?link.retry():null
  }

  return {link,pack,resume,get hasFlight(){return stage()!==null}}
}
