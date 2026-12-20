// Personal flight history only. This store cannot settle a ticket or unlock a campaign.
import {kiteReport} from './retry.mjs'

const count = n => Number.isSafeInteger(n) && n >= 0
const seconds = n => Number.isFinite(n) && n >= 0
const total = r => r.elapsed + r.penalty
const limit = 36
const epsilon = 1e-8

function category({index,distance,practice=false,startGate=0}) {
  if (!count(index) || index >= 6 || ![2000,5160].includes(distance) ||
      typeof practice !== 'boolean' || !count(startGate) || startGate >= 20 ||
      (!practice && startGate !== 0)) return null
  return [index,distance,practice,startGate].join('/')
}

// Keep just the fields the results screen uses, never a launch snapshot or reward flag.
function entry(r) {
  if (!r || typeof r.id !== 'string' || !r.id.trim() || !category(r) ||
      typeof r.practice !== 'boolean' || !count(r.startGate) ||
      !count(r.score) || !count(r.passed) || r.passed < r.startGate ||
      !seconds(r.elapsed) || !seconds(r.penalty) || !seconds(total(r)) ||
      (r.hits !== undefined && !count(r.hits))) return null
  const report=kiteReport(r)
  if (!report) return null
  if (r.outcome === 'success') {
    const kite=r.kiteFit!==undefined
    if (r.reason !== 'landed' || r.passed !== 20 || !r.elapsed || (!kite && total(r) > limit + epsilon)) return null
  } else if (r.outcome !== 'failure' || r.passed >= 20 ||
      !(r.reason === 'wreck' ||
        r.reason === 'missed' && total(r) <= limit + epsilon ||
        r.reason === 'timeout' && total(r) >= limit - epsilon)) return null
  const {id,index,distance,practice,startGate,outcome,reason,passed,score,hits=0,elapsed,penalty} = r
  return {id,index,distance,practice,startGate,outcome,reason,passed,score,hits,elapsed,penalty,
    ...(r.kiteFit?{kiteFit:r.kiteFit}:{}),...report}
}

function empty() {
  return {best:null,fastest:null,last:null,previous:null,furthest:null,
    attempts:0,wins:0,failures:0,hits:0,newBest:false,newFastest:false,advice:''}
}

function add(p,r) {
  p.previous = p.last
  p.last = r
  p.attempts++
  p.hits += r.hits
  p.newBest = p.newFastest = false
  p.advice = ''
  if (r.outcome === 'failure') {
    p.failures++
    if (!p.furthest || r.passed > p.furthest.passed ||
        (r.passed === p.furthest.passed && total(r) < total(p.furthest))) p.furthest = r
    if (r.reason==='wreck') {
      const part={left:'왼쪽 날개',right:'오른쪽 날개',engine:'엔진',hull:'선체'}[r.part]
      p.advice = r.hazard+' 충돌 · '+part+' · '+Math.round(r.speed)+' m/s. '+
        (r.part==='engine' ? '후진할 때 뒤쪽을 확인하세요.'
          : r.part==='hull' ? '정면 충돌 전에 S로 감속하세요.'
          : '날개 끝까지 장애물을 벗어난 뒤 선회하세요.')
      return
    }
    p.advice = r.reason === 'missed'
      ? (r.passed + 1) + '번 게이트 앞에서 G로 항로에 맞추세요.'
      : r.penalty > 0 ? '충돌로 ' + r.penalty + '초가 추가됐습니다. K로 소행성을 격추하세요.'
      : 'W로 전진하고 직선 구간에서 Shift로 가속하세요.'
    return
  }
  p.wins++
  if (!p.best || r.score > p.best.score || (r.score === p.best.score && total(r) < total(p.best))) {
    p.best = r
    p.newBest = true
  }
  if (!p.fastest || total(r) < total(p.fastest)) {
    p.fastest = r
    p.newFastest = true
  }
}

// Check for accidental edits even when the changed value still looks plausible.
function checksum(results) {
  const text = JSON.stringify(results)
  let hash = 2166136261
  for (let i=0;i<text.length;i++) hash = Math.imul(hash ^ text.charCodeAt(i),16777619)
  return hash >>> 0
}

// Derive every counter from validated results. No independently editable win count.
function decode(raw) {
  if (raw == null) return null
  try {
    const data = JSON.parse(raw)
    if (data.version > 1) return 'newer'
    if (data.version !== 1 || !Array.isArray(data.results) || data.check !== checksum(data.results)) return null
    const ids = new Set()
    for (const r of data.results) {
      if (!entry(r) || ids.has(r.id)) return null
      ids.add(r.id)
    }
    return data.results
  } catch { return null }
}

export function createRecords(storage,key='starfall.escape.records.v1') {
  const backup = key + '.backup'
  function read() {
    try {
      const raw = storage.getItem(key)
      const results = decode(raw)
      if (Array.isArray(results)) return {results,status:'ready'}
      const copy = storage.getItem(backup)
      const mirror = decode(copy)
      if (results === 'newer' || mirror === 'newer') return {results:[],status:'newer'}
      if (mirror) return {results:mirror,status:'backup'}
      return {results:[],status:raw == null && copy == null ? 'empty' : 'corrupt'}
    } catch { return {results:[],status:'unavailable'} }
  }

  function summarize(results,query) {
    const p = empty()
    const target = category(query)
    for (const r of results) if (category(r) === target) add(p,r)
    return p
  }
  function progress(query) {
    const {results,status} = read()
    return {...summarize(results,query),status}
  }
  function record(receipt) {
    const rejected = {accepted:false,previous:null,newBest:false,newFastest:false}
    const r = entry(receipt)
    if (!r || receipt.fresh === false) return rejected
    const {results,status} = read()
    if (!['empty','ready','backup'].includes(status) || results.some(x => x.id === r.id)) return rejected
    const p = summarize(results,r)
    add(p,r)
    results.push(r)
    const data = JSON.stringify({version:1,results,check:checksum(results)})
    try { storage.setItem(key,data) }
    catch { return rejected }
    try { storage.setItem(backup,data) }
    catch { try { storage.removeItem?.(backup) } catch { /* Primary already committed. */ } }
    return {accepted:true,previous:p.previous,newBest:p.newBest,newFastest:p.newFastest}
  }
  return {record,best:query => progress(query).best,progress}
}
