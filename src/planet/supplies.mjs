// Keep field materials separate from raw ore. Equipment and suit inventories
// are included in the same checkpoint as these receipts.
const awards={
  polar:['oxygen',2,'비상 산소'],sea:['water',4,'물'],storm:['kit',2,'응급 키트'],
  volcano:['plate',3,'철판'],basalt:['fuel',2,'수소 연료'],
  red:['panel',4,'금속 패널'],lava:['lamp',3,'조명 블록'],
  archive:['clamp',8,'결정 조명']
}
const count=v=>Number.isSafeInteger(v)&&v>=0
export const supplyName=id=>{
  if(!Object.hasOwn(awards,id))return ''
  const [,n,name]=awards[id]
  return name+' ×'+n
}
export function createSupplies(){
  const paid=new Set()
  function reset(saved){
    paid.clear()
    if(Array.isArray(saved))for(const id of saved){
      if(typeof id==='string'&&Object.hasOwn(awards,id))paid.add(id)
    }
  }
  function receive(records,suit,bag){
    const completed=new Set(records.map(r=>r.id))
    const taken=[]
    for(const [id,[item,n]] of Object.entries(awards)){
      if(paid.has(id))continue
      if(id==='archive'){
        if(!Object.keys(awards).every(k=>k==='archive'||completed.has(k)))continue
      }else if(!completed.has(id))continue
      if(['water','oxygen','kit'].includes(item)){
        if(!suit.give(item,n).ok)continue
      }else{
        const held=bag[item]??0
        if(!count(held)||!count(held+n))continue
        bag[item]=held+n
      }
      paid.add(id)
      taken.push(supplyName(id))
    }
    return taken
  }
  return {receive,reset,save:()=>[...paid]}
}

// A field station needs two scrap and one plate. Refine one spare ore into
// three plates only when no plate remains and all other checks have passed.
export function makeStation(e){
  const bag=e.bag
  const plates=bag.plate??0
  if(!count(bag.scrap)||bag.scrap<(e.repaired?2:4)||!count(plates))return false
  if(!plates&&(!count(bag.iron)||bag.iron<1))return false
  bag.scrap-=2
  if(!plates)bag.iron--
  bag.plate=(plates||3)-1
  return true
}
