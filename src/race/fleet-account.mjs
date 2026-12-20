// The training hangar owns its purchases and times. Campaign equipment,
// escape receipts and unlocks are never read or written by this account.
export const prices=Object.freeze([0,42000,68500,75000,89500,99000])
const startingCash=125000
const ship=index=>Number.isInteger(index)&&index>=0&&index<prices.length
const course=route=>Number.isInteger(route)&&route>=0&&route<10
const positive=n=>Number.isFinite(n)&&n>0
const runId=id=>typeof id==='string'&&id.trim().length>0
const category=(route,index)=>route+':'+index
const initial=()=>({version:1,owned:[0],pick:0,best:{},completed:[]})

// There is no cash prize. Derive the balance from the fleet so buying the
// same hull twice can never spend the price of a second hull.
const balance=s=>startingCash-s.owned.reduce((sum,i)=>sum+prices[i],0)
function decode(raw) {
  if (raw==null) return initial()
  try {
    const s=JSON.parse(raw)
    if (s.version!==1 || !Array.isArray(s.owned) || !s.owned.includes(0) ||
        !s.owned.every(ship) || new Set(s.owned).size!==s.owned.length ||
        !s.owned.includes(s.pick) || balance(s)<0 ||
        !Array.isArray(s.completed) || !s.completed.every(runId) ||
        !s.best || typeof s.best!=='object' || Array.isArray(s.best)) return null
    for (const [k,time] of Object.entries(s.best)) {
      if (!/^[0-9]:[0-5]$/.test(k) || !positive(time)) return null
    }
    return s
  } catch { return null }
}

export function createFleetAccount(storage,key='starfall.training.fleet.v1') {
  // Security settings can block access even to the localStorage getter.
  if (storage===undefined) {
    try { storage=globalThis.localStorage } catch { storage=null }
  }
  let memory=null
  function load() {
    if (storage) {
      try { memory=storage.getItem(key) } catch { storage=null }
    }
    return decode(memory)
  }
  function save(s) {
    memory=JSON.stringify(s)
    if (storage) {
      try { storage.setItem(key,memory) } catch { storage=null }
    }
  }
  function view(s) {
    const {owned,pick,best}=s??initial()
    return {cash:s?balance(s):startingCash,owned:[...owned],pick,best:{...best},
      status:!s?'corrupt':storage?'ready':'memory'}
  }
  const summary=()=>view(load())
  function change(edit) {
    const s=load()
    if (!s) return {...view(s),ok:false,reason:'corrupt'}
    const reason=edit(s)
    if (!reason) save(s)
    return {...view(s),ok:!reason,reason:reason||null}
  }
  function choose(index,purchase) {
    return change(s=>{
      if (!ship(index)) return 'index'
      if (!s.owned.includes(index)) {
        if (!purchase) return 'unowned'
        if (balance(s)<prices[index]) return 'funds'
        s.owned.push(index)
      }
      s.pick=index
    })
  }
  function best(route,index) {
    if (!course(route)||!ship(index)) return null
    return load()?.best[category(route,index)]??null
  }
  function record(run) {
    const {id,route,index,elapsed,penalty=0,startGate=0}=run??{}
    const time=elapsed+penalty
    const k=category(route,index)
    let personalBest=false
    const result=change(s=>{
      if (!runId(id)||!course(route)||!ship(index)||!positive(elapsed)||
          !Number.isFinite(penalty)||penalty<0||!positive(time)) return 'invalid'
      if (run.outcome!=='success'||run.passed!==20||startGate!==0||
          run.retried||run.free||run.practice||run.story||run.mission||run.kiteFit) return 'excluded'
      if (run.fresh===false||s.completed.includes(id)) return 'duplicate'
      s.completed.push(id)
      personalBest=s.best[k]===undefined||time<s.best[k]
      if (personalBest) s.best[k]=time
    })
    return {...result,fresh:result.ok,reward:0,personalBest,bestTime:result.best[k]??null}
  }
  // C01 calls every simulator race "practice". Only a full 5.16 km race
  // from gate one qualifies here. Never reinterpret a campaign receipt.
  function recordCourse(receipt,route,rehearsing){
    if(receipt?.practice!==true||receipt.escape||receipt.distance!==5160||
      rehearsing||receipt.startGate!==0||receipt.outcome!=='success')return null
    return record({...receipt,route,practice:false})
  }
  const owns=index=>ship(index)&&summary().owned.includes(index)
  function trial(index) {
    if (!ship(index)) return null
    const owned=owns(index)
    return {index,owned,trial:!owned}
  }
  function reset() {
    // Keep personal times and the identities of finished runs.
    return change(s=>{
      s.owned=[0]
      s.pick=0
    })
  }
  return {summary,owns,best,trial,buy:index=>choose(index,true),select:index=>choose(index,false),record,recordCourse,reset}
}
