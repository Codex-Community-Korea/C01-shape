import {createRace, stepRace, abortRace} from './race.mjs'
import {createLedger} from './retry.mjs'

export class FlightReplacedError extends Error {
  constructor() {
    super('This flight was replaced in another window')
    this.name='FlightReplacedError'
  }
}

// The campaign owns the economy. A launch consumes no resources, and a
// receipt never mutates the host save. Keep its id alongside any granted reward.
export function createFlightLink(storage,key) {
  const ledger=createLedger(storage,key)
  let ticket=null, race=null, receipt=null
  function load(t) {
    if(!t) throw new Error('No launch to resume')
    race=createRace(t)
    ticket=t
    receipt=null
    return race
  }
  function launch(economy,{index=0,practice=false,escape=false,startGate=0,distance=5160,track,radius=18,phase='escape',seed=1220,progress}={}) {
    if(!economy || (!practice && economy.repaired!==true)) throw new Error('Repair the ship before launch')
    if(!Number.isFinite(radius)||radius<=0) throw new RangeError('Invalid gate radius')
    const options={index,modules:economy.upgrades,repaired:economy.repaired,practice,escape,startGate,distance,track,radius,phase,seed,
      progress:progress??economy}
    return load(ledger.begin(options))
  }
  function settle() {
    if(race?.result && !receipt) {
      // The crossing time may precede the end of the enclosing render frame.
      receipt=ledger.settle(ticket.id,race.result)
      if(!receipt) throw new FlightReplacedError()
      const first=structuredClone(receipt)
      receipt.fresh=false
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
    pending:ledger.pending,summary:ledger.summary,
    step(input,dt){ stepRace(race,input,dt); return settle() },
    abort(){ abortRace(race); return settle() },
    get ticket(){ return structuredClone(ticket) },
    get race(){ return race },
    get receipt(){ return structuredClone(receipt) }
  }
}
