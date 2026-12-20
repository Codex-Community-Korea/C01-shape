import {createRace, stepRace, abortRace} from './race.mjs'
import {createLedger} from './retry.mjs'
import {encodeFit} from '../pilot/kite-fit.mjs'

export class FlightReplacedError extends Error {
  constructor() {
    super('This flight was replaced in another window')
    this.name='FlightReplacedError'
  }
}

// The campaign owns the economy. A launch consumes no resources, and a
// receipt never mutates the host save. Keep its id alongside any granted reward.
export function createFlightLink(storage,key,onReceipt) {
  const mission=createLedger(storage,key)
  let ledger=mission
  let ticket=null, race=null, receipt=null
  function load(t) {
    if(!t) throw new Error('No launch to resume')
    race=createRace(t)
    ticket=t
    receipt=null
    return race
  }
  function launch(economy,{index=0,practice=false,kiteFit,escape=kiteFit!==undefined,sandbox=false,startGate=0,distance=5160,track,radius=18,phase='escape',seed=1220,progress}={}) {
    if(!economy || (!practice && economy.repaired!==true)) throw new Error('Repair the ship before launch')
    if(!Number.isFinite(radius)||radius<=0) throw new RangeError('Invalid gate radius')
    // The bay may request a frame, weapon and barrier. Only the ground
    // workshop owns part levels. Keep the trial ledger out of the save slot.
    let target=mission
    if(sandbox===true) {
      const trial=new Map()
      target=createLedger({
        getItem:k=>trial.get(k)??null,
        setItem:(k,v)=>trial.set(k,v),
        removeItem:k=>trial.delete(k)
      },key)
    } else if(escape && index===0 && !practice && economy.upgrades) {
      kiteFit=encodeFit(economy.upgrades,kiteFit??economy.kite)
    }
    const options={index,modules:economy.upgrades,repaired:economy.repaired,practice,escape,startGate,distance,track,radius,phase,seed,
      progress:progress??economy,kiteFit,sandbox}
    const next=target.begin(options)
    ledger=target
    return load(next)
  }
  function settle() {
    if(race?.result && !receipt) {
      // The crossing time may precede the end of the enclosing render frame.
      receipt=ledger.settle(ticket.id,race.result)
      if(!receipt) throw new FlightReplacedError()
      const first=structuredClone(receipt)
      receipt.fresh=false
      if(ledger===mission && first.fresh)onReceipt?.(first)
      return first
    }
    return structuredClone(receipt)
  }
  return {
    launch,
    resume(expectedId){
      const pending=ledger.pending()
      if(expectedId!==undefined && pending?.id!==expectedId) throw new FlightReplacedError()
      return load(pending)
    },
    retry(){
      const next=ledger.retry(ticket?.id)
      if(ticket && !next) throw new FlightReplacedError()
      return load(next)
    },
    pending:()=>ledger.pending(),summary:()=>ledger.summary(),
    get sandbox(){ return ledger!==mission },
    step(input,dt){ stepRace(race,input,dt); return settle() },
    abort(){ abortRace(race); return settle() },
    get ticket(){ return structuredClone(ticket) },
    get race(){ return race },
    get receipt(){ return structuredClone(receipt) }
  }
}
