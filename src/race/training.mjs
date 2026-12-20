import {tracks} from './tracks.mjs'

const gateCount = 20
const base = tracks[0].id
const validDistance = distance => distance === 2000 || distance === 5160
const totalTime = receipt => receipt.elapsed + (receipt.penalty ?? 0)

// One training session. Only the host ledger can persist results or unlock the ending.
export function createTraining() {
  let startGate = 0, selected = 0, distance = null, track = base, rehearsing = false
  const bests = new Map(), stats=new Map()
  const seen = new Set()
  const bestKey = () => JSON.stringify([track,distance ?? 5160,startGate])

  function prepare(length,route = base) {
    if (!validDistance(length)) throw new RangeError('Invalid training distance')
    if (!tracks.some(entry => entry.id === route)) throw new RangeError('Unknown training track')
    if (length !== distance || route !== track) {
      distance = length
      track = route
      restart()
    }
    return distance
  }

  function select(index) {
    if (!Number.isInteger(index) || index < 0 || index >= gateCount)
      throw new RangeError('Expected a gate index from 0 to 19')
    selected = startGate = index
    rehearsing = false
    return startGate
  }

  function move(delta) {
    if (!Number.isSafeInteger(delta)) throw new RangeError('Expected an integer offset')
    return select((startGate + delta % gateCount + gateCount) % gateCount)
  }

  // A checkpoint spawns at gates[next-1], facing the first unpassed gate.
  // Repeated segment attempts must not move the user's original start.
  function rewind(race) {
    const length = race?.distance ?? distance ?? 5160
    if (race?.practice !== true || race.escape || race.result || (race.track ?? base) !== track ||
        !validDistance(length) || (distance !== null && distance !== length) ||
        race.startGate !== startGate || !Number.isInteger(race.next) ||
        race.next < startGate || race.next >= gateCount)
      throw new RangeError('Expected an active training run')
    distance = length
    startGate = race.next
    rehearsing = true
    return startGate
  }

  // R restores the selected start. Explicit indices retain the old selection API.
  function restart(next) {
    if (next === undefined) return select(selected)
    if (!Number.isInteger(next) || next < 0 || next > gateCount)
      throw new RangeError('Invalid course progress')
    return select(Math.min(next,gateCount-1))
  }

  // Cancelling a hangar edit restores the current segment and the original R start.
  function captureSelection() {
    const before = {startGate,selected,distance,track,rehearsing}
    return () => { ({startGate,selected,distance,track,rehearsing}=before) }
  }

  function replay(receipt){
    if(!receipt?.practice||receipt.track!==track||receipt.distance!==distance||
       receipt.startGate!==startGate||receipt.outcome!=='failure'||
       !Number.isInteger(receipt.passed)||receipt.passed<startGate||receipt.passed>=gateCount)return false
    startGate=receipt.passed
    rehearsing=true
    return true
  }

  function record(receipt) {
    const length = receipt?.distance ?? distance ?? 5160
    if (receipt?.practice !== true || receipt.escape || (receipt.track ?? base) !== track || receipt.startGate !== startGate ||
        !validDistance(length) || (distance !== null && distance !== length) ||
        !Number.isInteger(receipt.passed)||receipt.passed<startGate||receipt.passed>gateCount||
        !(receipt.outcome==='success'&&receipt.passed===gateCount||
          receipt.outcome==='failure'&&receipt.passed<gateCount))return false
    const {id,score,elapsed,penalty=0} = receipt
    if (typeof id !== 'string' || !id.trim() || seen.has(id) ||
        !Number.isSafeInteger(score) || score < 0 ||
        !Number.isFinite(elapsed) || elapsed <= 0 ||
        !Number.isFinite(penalty) || penalty < 0 || receipt.outcome==='success'&&elapsed + penalty > 36 + 1e-8) return false
    seen.add(id)
    // A replayed receipt from an excluded attempt stays excluded after R.
    if (rehearsing) return false
    distance = length
    const data=stats.get(bestKey())??{attempts:0,wins:0,fastest:null,furthest:0}
    data.attempts++
    data.furthest=Math.max(data.furthest,receipt.passed-startGate)
    stats.set(bestKey(),data)
    if(receipt.outcome!=='success')return false
    data.wins++
    data.fastest=Math.min(data.fastest??Infinity,totalTime(receipt))
    const best = bests.get(bestKey())
    if (best && (score < best.score ||
        (score === best.score && totalTime(receipt) >= totalTime(best)))) return false
    bests.set(bestKey(),structuredClone(receipt))
    return true
  }

  return {
    select,move,prepare,rewind,restart,replay,record,captureSelection,
    get stats(){return {...stats.get(bestKey()),score:bests.get(bestKey())?.score}},
    get startGate(){ return startGate },
    get distance(){ return distance ?? 5160 },
    get track(){ return track },
    get rehearsing(){ return rehearsing },
    get best(){ return structuredClone(bests.get(bestKey()) ?? null) }
  }
}
