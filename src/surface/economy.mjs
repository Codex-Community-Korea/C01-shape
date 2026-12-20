import { SIZE, distance } from '../planet/terrain.mjs'

export const labels = Object.freeze({
  scrap: '고철', dust: '레골리스', iron: '철광석', quartz: '규사 결정', ice: '얼음',
  repair: '응급 수리', engine: '플라스마 엔진', gyro: '항법 자이로', shield: '빙결 방어막',
  solar: '태양광 발전기', hab: '거주동', greenhouse: '온실'
})
export const costs = Object.freeze({
  repair: Object.freeze({scrap:2, dust:1}),
  engine: Object.freeze({iron:2}),
  gyro: Object.freeze({quartz:2}),
  shield: Object.freeze({ice:3}),
  solar: Object.freeze({iron:1, quartz:1}),
  hab: Object.freeze({iron:2, dust:1}),
  greenhouse: Object.freeze({quartz:1, ice:2})
})

// Stable IDs let a save refer to a vein even if its position is adjusted.
export const resources = Object.freeze([
  ['scrap-1',142.2,148], ['scrap-2',140.3,146.4], ['dust-1',140.3,143.7],
  ['iron-1',139.1,141.4], ['iron-2',138.1,139.7],
  ['quartz-1',140.6,138], ['quartz-2',142.2,136.5],
  ['ice-1',137.7,145.3], ['ice-2',136.4,143.45], ['ice-3',137.25,141.05],
  ['iron-3',136.3,148], ['iron-4',138.3,149.5], ['iron-5',140.3,151.4],
  ['dust-2',141.3,153.6], ['quartz-3',144.4,155.8], ['quartz-4',145.2,153],
  ['iron-6',147.1,154], ['ice-4',149.7,152.8], ['ice-5',151,151.3],
  ['ice-6',152.2,149.6], ['quartz-5',154.4,147.5], ['dust-3',155,145.5],
  ['iron-7',154.6,143.1], ['iron-8',155.3,141.3]
].map(([id,x,z]) => Object.freeze({id,kind:id.split('-')[0],x,z})))

const byId = new Map(resources.map(node => [node.id,node]))
const modules = ['engine','gyro','shield']
const order = ['solar','hab','greenhouse']
const supply = [0,6,4,1] // Net kW after housing and the water cycle.
const lander = {x:144,z:144}
const ok = message => ({ok:true,message})
const fail = message => ({ok:false,message})
const validCount = n => Number.isSafeInteger(n) && n >= 0

export function createEconomy() {
  return {
    bag:{scrap:0,dust:0,iron:0,quartz:0,ice:0},
    repaired:false, upgrades:{engine:0,gyro:0,shield:0},
    depleted:[], buildings:[], power:0, water:0, green:0
  }
}

export function collect(state,id) {
  const node = byId.get(id)
  if (!node) return fail('채취할 자원을 찾을 수 없습니다.')
  if (state.depleted.includes(id)) return fail('이미 채취한 자원입니다.')
  const n = state.bag[node.kind]
  if (!validCount(n) || !validCount(n+1)) return fail('가방 수량을 확인하세요.')
  state.depleted.push(id)
  state.bag[node.kind] = n + 1
  return ok(labels[node.kind]+' +1')
}

// Check the entire bill before deducting any material.
function pay(state,kind) {
  const bill = Object.entries(costs[kind])
  const missing = []
  for (const [key,n] of bill) {
    const have = state.bag[key]
    if (!validCount(have)) return fail('가방 수량을 확인하세요.')
    if (have < n) missing.push(labels[key]+' '+(n-have)+'개')
  }
  if (missing.length) return fail(missing.join(', ')+' 더 필요합니다.')
  for (const [key,n] of bill) state.bag[key] -= n
}

export function repair(state) {
  if (state.repaired) return fail('이미 수리한 기체입니다.')
  const error = pay(state,'repair')
  if (error) return error
  state.repaired = true
  return ok('응급 수리 완료 · M으로 기체 정비')
}

export function upgrade(state,kind) {
  if (!modules.includes(kind)) return fail('모듈을 선택하세요.')
  if (!state.repaired) return fail('먼저 기체를 수리하세요.')
  if (state.upgrades[kind] !== 0) return fail('이미 장착한 모듈입니다.')
  const error = pay(state,kind)
  if (error) return error
  state.upgrades[kind] = 1
  return ok(labels[kind]+' 장착 완료')
}

export function build(state,kind,x,z) {
  if (!order.includes(kind)) return fail('건설할 시설을 선택하세요.')
  if (!state.repaired) return fail('먼저 기체를 수리하세요.')
  if (state.buildings.some(b => b.kind===kind)) return fail('이미 지은 시설입니다.')
  const next = order[state.buildings.length]
  if (kind !== next) return fail('먼저 '+labels[next]+' 건설이 필요합니다.')
  if (![x,z].every(v => Number.isFinite(v) && v >= 0 && v < SIZE)) return fail('건설 위치를 확인하세요.')
  const site = {kind,x,z}
  if (distance(site,lander)<5) return fail('기체에서 5m 이상 떨어져 설치하세요.')
  if (state.buildings.some(b => distance(site,b)<4)) return fail('시설 사이에 4m 이상 공간이 필요합니다.')
  if (resources.some(r => distance(site,r)<2 && !state.depleted.includes(r.id))) {
    return fail('먼저 이곳의 자원을 채취하세요.')
  }
  const error = pay(state,kind)
  if (error) return error
  state.buildings.push(site)
  state.power = supply[state.buildings.length]
  return ok(labels[kind]+' 건설 완료 · 잔여 전력 '+state.power+' kW')
}

export function tickBase(state,dt) {
  if (!Number.isFinite(dt) || dt<=0) return
  // The save reader accepts early profiles which predate power and reservoirs.
  state.power ??= supply[state.buildings.length] ?? 0
  state.water ??= 0
  if (!(state.power>0) || state.buildings[2]?.kind!=='greenhouse') return
  // Ice melts over 8 s. Count only the portion of dt after irrigation reaches 25%.
  const irrigatedSeconds = Math.max(0,dt - Math.max(0,.25-state.water)*8)
  state.water = Math.min(1,state.water+dt/8)
  state.green = Math.min(1,state.green+irrigatedSeconds/20)
}
