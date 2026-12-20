import {launch, ships} from './flight.mjs'

// Costs per installation, matched to the on-site 08.5 workshop. A preview
// never spends materials or writes to a campaign slot.
const parts = {
  engine: ['플라스마 엔진', {iron:2}, {titanium:3, iron:2}],
  gyro: ['항법 자이로', {quartz:2}, {aurorite:3, quartz:2}],
  shield: ['빙결 방어막', {ice:3}, {iridium:2, ice:3}],
  missile: ['유도 미사일', {iron:2, quartz:2}, {aurorite:2, iridium:2}]
}
const names = {iron:'철', quartz:'규사', ice:'얼음', titanium:'티타늄', aurorite:'오로라이트', iridium:'이리듐'}
const ores = {...names,iron:'철광석',quartz:'규사 결정',titanium:'티타늄 광석'}
const fittings = {
  engine:['플라스마 엔진','철광석 노즐','티타늄 노즐'],
  gyro:['항법 자이로','규사 안정판','오로라이트 안정판'],
  shield:['방어막','빙결 방어막','이리듐 고정부'],
  missile:['무기 시스템','유도탄 발사대','이리듐 발사대']
}
const keys = Object.keys(parts)
const empty = () => Object.fromEntries(keys.map(key=>[key,0]))
const bill = (items,labels) => Object.entries(items).map(([key,n])=>labels[key]+' '+n).join(' · ')
const ready = modules => keys.filter(key=>modules[key]>0).length>=2
const validIndex = i => Number.isInteger(i) && i>=0 && i<ships.length

function materialsFor(modules) {
  const result = {}
  for (const key of keys) for (let level=1;level<=modules[key];level++) {
    for (const [id,n] of Object.entries(parts[key][level])) result[id]=(result[id]??0)+n
  }
  return result
}

// KITE's standard instrument readings are distinct from the shared race
// physics. A frame-aware host can supply its own six dial values instead.
function standardKite({engine,gyro,shield,missile}) {
  return [244*(1+.18*engine),67*(1+.30*engine),79*(1+.24*gyro),98*(1+.40*gyro),2*shield,4*missile]
}

function change(readings,modules,key,level) {
  const before = readings({...modules,[key]:level-1})
  const after = readings({...modules,[key]:level})
  const delta = i => Math.round(before[i])+' → '+Math.round(after[i])
  switch (key) {
    case 'engine': return '최고 속도 '+delta(0)+' m/s · 가속 '+delta(1)
    case 'gyro': return '선회 '+delta(2)+' · 안정성 '+delta(3)
    case 'shield': return '충돌 '+delta(4)+'회 흡수'
    case 'missile': return '탄약 '+delta(5)+'발 · K 요격'
  }
}

// Show cumulative performance at the indicated tier, using the flight model
// itself so changes to the six hulls or their modifiers also reach the tree.
function effect(index,key,level) {
  const base = ships[index]
  const ship = launch({index,modules:{[key]:level}})
  const gain = stat => '+'+Math.round(100*(ship[stat]/base[stat]-1))+'%'
  switch (key) {
    case 'engine': return '속도 '+gain('maxSpeed')+' · 가속 '+gain('acceleration')
    case 'gyro': return '선회 '+gain('turn')+' · 측면 제어 '+gain('grip')
    case 'shield': return '충돌 '+ship.shield+'회 흡수'
    case 'missile': return '유도탄 '+ship.ammo+'발 · K 발사'
  }
}

export function createRefit(index=0) {
  return preview(index)
}

// With no bag, the standalone hangar plans any build. Supplying a bag caps
// the whole plan at the available stock, including both tiers of each part.
export function createKiteRefit({bag,readings=standardKite}={}) {
  const stock = bag===undefined ? null : {...bag}
  return preview(0,{stock,readings})
}

function preview(index,kite) {
  if (!validIndex(index)) throw new RangeError('Invalid ship index')
  let modules = empty()
  const labels = kite ? ores : names

  function allowed(key,level) {
    if (!keys.includes(key) || !Number.isInteger(level) || level<0 || level>2 ||
        Math.abs(modules[key]-level)>1) return false
    const next = {...modules,[key]:level}
    // The shared workshop gates all second tiers behind two different parts.
    // KITE only needs the minerals. Its drill unlocks after any two levels.
    if (!kite) return ready(next) || !keys.some(k=>next[k]===2)
    if (!kite.stock || modules[key]>=level) return true
    return Object.entries(materialsFor(next)).every(([id,n])=>
      Number.isSafeInteger(kite.stock[id]) && kite.stock[id]>=n)
  }

  return {
    select(i) {
      if (!validIndex(i) || (kite && i!==0)) return false
      index=i
      return true
    },
    set(key,level) {
      if (!allowed(key,level)) return false
      modules[key]=level
      return true
    },
    reset() { modules=empty() },
    get state() {
      const materials = materialsFor(modules)
      const nodes = keys.flatMap(key=>[1,2].map(level=>{
        const active = modules[key]>=level
        const locked = !allowed(key,active?level-1:level)
        const node = {key,level,active,locked,cost:bill(parts[key][level],labels)}
        if (kite) return {...node,branch:fittings[key][0],name:fittings[key][level],
          effect:change(kite.readings,modules,key,level)}
        return {...node,name:parts[key][0],effect:effect(index,key,level)}
      }))
      const drill = kite ? Object.values(modules).reduce((a,b)=>a+b,0)>=2 : ready(modules)
      return {index,modules:{...modules},ship:launch({index,modules}),drill,
        nodes,materials,totalCost:bill(materials,labels)}
    }
  }
}
