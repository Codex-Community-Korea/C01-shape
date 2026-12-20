const gateCount = 20
const totalTime = receipt => receipt.elapsed + (receipt.penalty ?? 0)

// One training session. Only the host ledger can persist results or unlock the ending.
export function createTraining() {
  let startGate = 0
  const bests = new Map()
  const seen = new Set()

  function select(index) {
    if (!Number.isInteger(index) || index < 0 || index >= gateCount)
      throw new RangeError('Expected a gate index from 0 to 19')
    startGate = index
    return startGate
  }

  function move(delta) {
    if (!Number.isSafeInteger(delta)) throw new RangeError('Expected an integer offset')
    return select((startGate + delta % gateCount + gateCount) % gateCount)
  }

  // createRace spawns at gates[startGate-1], aiming at the next unpassed gate.
  function restart(next) {
    if (!Number.isInteger(next) || next < 0 || next > gateCount)
      throw new RangeError('Invalid course progress')
    return select(Math.min(next,gateCount-1))
  }

  function record(receipt) {
    if (receipt?.practice !== true || receipt.startGate !== startGate ||
        receipt.outcome !== 'success' || receipt.passed !== gateCount) return false
    const {id,score,elapsed,penalty=0} = receipt
    if (typeof id !== 'string' || !id.trim() || seen.has(id) ||
        !Number.isSafeInteger(score) || score < 0 ||
        !Number.isFinite(elapsed) || elapsed <= 0 ||
        !Number.isFinite(penalty) || penalty < 0 || elapsed + penalty > 36 + 1e-8) return false
    seen.add(id)
    const best = bests.get(startGate)
    if (best && (score < best.score ||
        (score === best.score && totalTime(receipt) >= totalTime(best)))) return false
    bests.set(startGate,structuredClone(receipt))
    return true
  }

  return {
    select,move,restart,record,
    get startGate(){ return startGate },
    get best(){ return structuredClone(bests.get(startGate) ?? null) }
  }
}
