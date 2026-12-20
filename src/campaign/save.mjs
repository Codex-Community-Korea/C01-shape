export const saveConflict = '다른 탭에서 진행 변경 · 다시 불러오세요'
// Each slot is a complete checkpoint. Only replace the older copy.
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const count = v => Number.isSafeInteger(v) && v >= 0
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1
const blockedKeys = new Set(['__proto__', 'prototype', 'constructor'])

function plain(value, parents = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value !== 'object') return Number.isFinite(value)
  const proto = Object.getPrototypeOf(value)
  if (parents.has(value)) return false
  const array = Array.isArray(value)
  if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) return false
  parents.add(value)
  const keys = Object.keys(value)
  if (Reflect.ownKeys(value).length !== keys.length + Number(array)) return false
  const valid = (!array || value.length === keys.length) && keys.every((key,i) =>
    !blockedKeys.has(key) && (!array || String(i) === key) &&
    plain(Object.getOwnPropertyDescriptor(value,key).value,parents))
  parents.delete(value)
  return valid
}

function validState(state) {
  if (!record(state) || !plain(state)) return false
  const {seed, player, economy:e, hour, stage} = state
  return Number.isSafeInteger(seed) && typeof stage === 'string' && stage.trim().length > 0 &&
    Number.isFinite(hour) && hour >= 0 && hour <= 24 &&
    record(player) && [player.x,player.z,player.yaw].every(Number.isFinite) &&
    record(e) && typeof e.repaired === 'boolean' && unit(e.green) &&
    (!Object.hasOwn(e, 'water') || unit(e.water)) &&
    (!Object.hasOwn(e, 'power') || Number.isFinite(e.power)) &&
    record(e.bag) && ['scrap','dust','iron','quartz','ice'].every(k => count(e.bag[k])) &&
    record(e.upgrades) && ['engine','gyro','shield'].every(k => count(e.upgrades[k])) &&
    Array.isArray(e.depleted) && e.depleted.every(id => typeof id === 'string' || count(id)) &&
    new Set(e.depleted).size === e.depleted.length &&
    Array.isArray(e.buildings) && e.buildings.every(b => record(b) &&
      typeof b.kind === 'string' && Number.isFinite(b.x) && Number.isFinite(b.z))
}

// Detect accidental edits that still parse as valid JSON, including a changed sequence.
function checksum(sequence, state) {
  const text = JSON.stringify([sequence,state])
  let result = 0
  for (let i=0; i<text.length; i++) result = (Math.imul(result,31) + text.charCodeAt(i)) >>> 0
  return result
}

function decode(raw, slot) {
  if (raw == null) return null
  try {
    const {version, sequence, state, check} = JSON.parse(raw)
    if (version === 1 && count(sequence) && sequence > 0 &&
        validState(state) && check === checksum(sequence,state)) {
      return {sequence,state,raw,slot}
    }
  } catch { /* Incomplete slot. Try the other generation. */ }
  return null
}

export function createSave(storage, key='shape.onsite.save.v1') {
  const keys = [key+'.0', key+'.1']
  let message = '저장 대기'
  let observed = null

  function read() {
    const slots = keys.map(name => storage.getItem(name))
    const copies = slots.map(decode)
    const latest = copies.filter(Boolean).sort((a,b) => b.sequence - a.sequence)[0]
    const damaged = slots.some((raw,i) => raw != null && !copies[i])
    return {latest,damaged}
  }

  function fail(reason) {
    message = reason
    return false
  }

  function load() {
    try {
      const {latest,damaged} = read()
      observed = latest?.raw ?? null
      if (!latest) {
        message = damaged ? '저장 기록 손상' : '저장 기록 없음'
        return null
      }
      message = damaged ? '이전 기록 복구' : '불러오기 완료'
      return latest.state
    } catch {
      message = '저장소 접근 불가'
      return null
    }
  }

  // A stale tab must load the current checkpoint before it can save or reset.
  function changed(latest) {
    return (latest?.raw ?? null) !== observed
  }

  function save(state) {
    try {
      if (!validState(state)) return fail('진행 정보 확인 필요')
    } catch {
      return fail('진행 정보 확인 필요')
    }
    try {
      const {latest} = read()
      if (changed(latest)) return fail(saveConflict)
      const slot = latest ? 1 - latest.slot : 0
      const sequence = (latest?.sequence ?? 0) + 1
      if (!count(sequence)) return fail('저장 순서 확인 필요')
      const check = checksum(sequence,state)
      const value = JSON.stringify({version:1,sequence,state,check})
      storage.setItem(keys[slot],value)
      if (storage.getItem(keys[slot]) !== value) return fail('저장 실패 · 이전 기록 유지')
      observed = value
      message = '저장 완료'
      return true
    } catch (error) {
      return fail(error?.name === 'QuotaExceededError' ? '저장 공간 부족' : '저장소 접근 불가')
    }
  }

  function clear() {
    try {
      const {latest} = read()
      if (changed(latest)) return fail(saveConflict)
      // If removal is interrupted, preserve the latest checkpoint until last.
      const last = latest?.slot ?? 0
      for (const slot of [1-last,last]) {
        storage.removeItem(keys[slot])
        if (storage.getItem(keys[slot]) != null) return fail('저장 기록 삭제 실패')
      }
      observed = null
      message = '저장 기록 삭제 완료'
      return true
    } catch {
      return fail('저장소 접근 불가')
    }
  }
  return {save,load,clear,status:()=>message}
}
