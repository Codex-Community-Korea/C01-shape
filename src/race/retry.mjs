import {tracks} from './tracks.mjs'
import {matchesFit} from '../pilot/kite-fit.mjs'

// Keep the ground snapshot outside the live flight. Never spend materials here.
const base = tracks[0].id
const trackIds = new Set(tracks.map(route=>route.id))
// Retain the original gate keys for existing base-course callers.
const practiceKey = r => (r.track??base)===base ? String(r.startGate) :
  JSON.stringify([r.track,r.distance,r.startGate])
const slots = ['engine','gyro','shield','missile']
const object = value => value !== null && typeof value==='object' && !Array.isArray(value)
const count = n => Number.isSafeInteger(n) && n>=0
const gate = n => count(n) && n<20
const elapsed = n => Number.isFinite(n) && n>=0
const total = r => r.elapsed+r.penalty
const better = (r,prev) => !prev || r.score>prev.score || (r.score===prev.score && total(r)<total(prev))
const levels = modules => object(modules) && slots.every(k=>count(modules[k]) && modules[k]<=2)

// Playtest hosts on a local network may lack crypto.randomUUID.
function launchId(){
  if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID()
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}

const parts=['left','right','engine','hull']
const vector=v=>Array.isArray(v) && v.length===3 && [0,1,2].every(i=>Number.isFinite(v[i]))
const unit=v=>vector(v) && Math.abs(Math.hypot(...v)-1)<1e-6

// Share the same compact result format with personal records. Older flights
// had no damage report. A wreck, however, must explain the fatal contact.
export function kiteReport(r) {
  const wreck=r.reason==='wreck'
  if (r.kiteFit===undefined) return wreck || r.damage!==undefined ? null : {}
  if (r.index!==0 || r.practice || r.distance!==5160 ||
      typeof r.kiteFit!=='string' || !/^0[0-2]{6}[0-4]$/.test(r.kiteFit)) return null
  if (r.damage===undefined && !wreck) return {}
  if (!object(r.damage) || !parts.every(k=>elapsed(r.damage[k]) && r.damage[k]<=1)) return null
  const damage=Object.fromEntries(parts.map(k=>[k,r.damage[k]]))
  if (!wreck) return damage.hull<1 ? {damage} : null
  if (r.outcome!=='failure' || damage.hull!==1 || !parts.includes(r.part) ||
      !['암석','얼음','금속 잔해','잔해'].includes(r.hazard) || !elapsed(r.speed) ||
      !unit(r.direction) || !unit(r.normal) || !vector(r.velocity)) return null
  return {damage,part:r.part,hazard:r.hazard,speed:r.speed,
    direction:[...r.direction],normal:[...r.normal],velocity:[...r.velocity]}
}

function snapshot(value) {
  // Reject lossy JSON conversions instead of silently dropping part of a bag or save.
  return JSON.parse(JSON.stringify(value,(_,v)=>{
    if (v===null || ['string','boolean'].includes(typeof v) || Number.isFinite(v) ||
        Array.isArray(v) || (object(v) && Object.getPrototypeOf(v)===Object.prototype)) return v
    throw new TypeError('Expected a plain JSON launch snapshot')
  }))
}

function validLaunch(t) {
  return object(t) && typeof t.id==='string' && t.id.length>0 &&
    count(t.index) && t.index<6 && levels(t.modules) && [2000,5160].includes(t.distance) &&
    (t.kiteFit===undefined || (t.index===0 && t.escape===true && matchesFit(t.kiteFit,t.modules))) &&
    Number.isFinite(t.radius) && t.radius>0 && t.phase==='escape' && t.seed===1220 &&
    typeof t.repaired==='boolean' && typeof t.practice==='boolean' &&
    (t.track===undefined || (t.practice ? trackIds.has(t.track) : t.track===base)) &&
    (t.escape===undefined || (t.escape===true && !t.practice && t.distance===5160 && t.radius===18)) &&
    gate(t.startGate) && (t.practice || (t.repaired && t.startGate===0))
}

function validResult(r) {
  if (!validLaunch(r) || !count(r.passed) || r.passed<r.startGate || r.passed>20 ||
      !count(r.score) || !elapsed(r.elapsed) || !elapsed(r.penalty) || !kiteReport(r) ||
      !['hits','kills','perfect','shots'].every(k=>r[k]===undefined || count(r[k]))) return false
  if (r.escape && (!count(r.centered) || r.centered>r.passed || r.perfect>r.centered)) return false
  if (r.outcome==='success') {
    return r.reason==='landed' && r.passed===20 && r.elapsed>0 && (r.escape || total(r)<=36+1e-8)
  }
  if (r.passed===20) return false
  if (r.outcome==='abort') return r.reason==='abort'
  if (r.reason==='wreck') return r.outcome==='failure' && r.kiteFit!==undefined
  return !r.escape && r.outcome==='failure' &&
    (r.reason==='missed' || (r.reason==='timeout' && total(r)>=36-1e-8))
}

function validRecord(s) {
  if (!object(s) || !count(s.wins) || !object(s.practiceBest)) return false
  if (s.ticket!==null && (!validLaunch(s.ticket) || !Object.hasOwn(s.ticket,'progress'))) return false
  if (s.last!==null && (!validResult(s.last) || !s.ticket || s.ticket.id!==s.last.id ||
      s.ticket.kiteFit!==s.last.kiteFit || s.ticket.escape!==s.last.escape ||
      (s.ticket.track??base)!==(s.last.track??base))) return false
  if (s.wins===0 ? s.best!==null : !validResult(s.best) || s.best.practice || s.best.outcome!=='success') return false
  return Object.entries(s.practiceBest).every(([start,r])=>
    validResult(r) && r.outcome==='success' && r.practice && practiceKey(r)===start)
}

// A local corruption check, independent of the flight and campaign save formats.
function checksum(body) {
  let value = 2166136261
  for (let i=0;i<body.length;i++) value=Math.imul(value^body.charCodeAt(i),16777619)
  return value>>>0
}

function decode(raw) {
  if (raw===null) return null
  try {
    const save=JSON.parse(raw)
    if (save.version>1) return 'newer'
    if (save.version===1 && checksum(JSON.stringify(save.state))===save.check && validRecord(save.state)) {
      const state=save.state
      // Normalize only in memory, after checking the legacy bytes.
      if (state.ticket) state.ticket.track??=base
      if (state.last?.practice) state.last.track??=base
      for (const best of Object.values(state.practiceBest)) best.track??=base
      return state
    }
  } catch { /* Truncated or malformed storage. */ }
  return null
}

export function createLedger(storage,key='starfall.escape.v1') {
  const backup=key+'.backup'
  function read() {
    // Read on every operation. A different tab may have completed this same ticket.
    const raw=storage.getItem(key)
    const primary=decode(raw)
    if (primary && primary!=='newer') return {state:primary,status:'ready'}
    const copy=storage.getItem(backup)
    const mirror=decode(copy)
    const newer=primary==='newer' || mirror==='newer'
    if (!newer && mirror) return {state:mirror,status:'backup'}
    return {state:{ticket:null,last:null,best:null,wins:0,practiceBest:{}},
      status:newer?'newer':raw===null && copy===null?'empty':'corrupt'}
  }
  function write(state) {
    if (!validRecord(state)) throw new TypeError('Invalid flight record')
    const data=JSON.stringify({version:1,state,check:checksum(JSON.stringify(state))})
    // One atomic primary write. Mirror the completed state, never an older unspent ticket.
    storage.setItem(key,data)
    try { storage.setItem(backup,data) }
    catch { storage.removeItem?.(backup) }
  }
  function pending() {
    const {state}=read()
    return state.last ? null : state.ticket
  }
  function begin({kiteFit,escape=kiteFit!==undefined,index=escape?0:1,modules={},repaired=false,practice=false,sandbox=false,startGate=0,track=base,
                  distance=escape?5160:2000,radius=18,phase='escape',seed=1220,progress={}}) {
    const {state,status}=read()
    if (status==='newer' || status==='corrupt') throw new Error('Cannot overwrite '+status+' flight save')
    const active=state.last ? null : state.ticket
    // Only new mission launches are restricted. A legacy ticket can still be
    // resumed or retried with its original hull and physics.
    if (!active && escape && index!==0 && sandbox!==true) throw new RangeError('A new escape requires KITE 01')
    const ticket={id:active?.id ?? launchId(),index,
      modules:Object.fromEntries(slots.map(k=>[k, Object.hasOwn(modules,k)?modules[k]:0])),
      repaired,practice,startGate,distance,radius,phase,seed,progress:snapshot(progress)}
    // The absence of this opt-in is the original timed ruleset. Keep old
    // pending tickets byte-for-byte comparable and retry them under those rules.
    if (escape!==false) ticket.escape=escape
    ticket.track=practice ? track : base
    if (kiteFit!==undefined) ticket.kiteFit=kiteFit
    if (!validLaunch(ticket)) throw new TypeError('Invalid or unrepaired launch')
    if (active) {
      if (JSON.stringify(active)!==JSON.stringify(ticket)) throw new Error('Resolve pending flight first')
      return active
    }
    state.ticket=ticket
    state.last=null
    write(state)
    return ticket
  }
  function settle(id,result) {
    const {state}=read()
    const t=state.ticket
    if (!t || t.id!==id) return null
    if (state.last) return {...state.last,fresh:false}
    if ((result.escape??false)!==(t.escape??false)) throw new TypeError('Flight mode does not match ticket')
    for (const k of ['index','startGate','practice','distance','track','radius','phase','seed','kiteFit']) {
      if (Object.hasOwn(result,k) && result[k]!==t[k]) throw new TypeError('Flight does not match ticket')
    }
    if (result.modules && slots.some(k=>result.modules[k]!==t.modules[k])) throw new TypeError('Flight modules changed')
    const {index,modules,practice,startGate,repaired,distance,radius,phase,seed}=t
    const receipt={id,index,modules,practice,startGate,repaired,distance,track:t.track,radius,phase,seed,penalty:0}
    if (t.escape) Object.assign(receipt,{escape:true,centered:result.centered})
    if (t.kiteFit) receipt.kiteFit=t.kiteFit
    for (const k of ['outcome','reason','passed','elapsed','score','penalty','hits','kills','perfect','shots']) {
      if (Object.hasOwn(result,k)) receipt[k]=result[k]
    }
    if (t.kiteFit) {
      const beforeStart=receipt.outcome==='abort' && receipt.elapsed===0
      const damage=beforeStart ? {left:0,right:0,engine:0,hull:0} : result.damage
      const report=kiteReport({...result,...receipt,damage})
      if (!report) throw new TypeError('Invalid KITE damage report')
      Object.assign(receipt,report)
    }
    if (!validResult(receipt)) throw new TypeError('Invalid flight result')
    state.last=receipt
    if (receipt.outcome==='success') {
      if (practice) {
        const slot=practiceKey(receipt)
        if (better(receipt,state.practiceBest[slot])) state.practiceBest[slot]=receipt
      } else {
        state.wins++
        if (better(receipt,state.best)) state.best=receipt
      }
    }
    write(state)
    return {...receipt,fresh:true}
  }
  function summary() {
    const {state:{best,wins,last,practiceBest},status}=read()
    return {best,wins,unlocked:best!==null,last,practiceBest,status}
  }
  function retry(expectedId) {
    // A reloaded host has no local ticket. An existing tab can only restart
    // its own launch, even if another tab chose the exact same loadout.
    const {state}=read()
    if (expectedId!==undefined && state.ticket?.id!==expectedId) return null
    if (state.last) {
      state.ticket={...state.ticket,id:launchId()}
      state.last=null
      write(state)
    }
    return state.ticket
  }
  return {begin,pending,settle,retry,summary}
}
