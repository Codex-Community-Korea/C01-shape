const stages = [
  {title:'가속',hint:'W를 길게 눌러 속도를 올리세요.',seconds:.8},
  {title:'선회',hint:'A나 D를 길게 눌러 기수를 돌리세요.',seconds:.4},
  {title:'제동',hint:'W를 놓고 S를 길게 눌러 감속하세요.',seconds:.4},
  {title:'정렬',hint:'A와 D를 놓고 G를 길게 눌러 정렬 보조를 켜세요.',seconds:.6},
  {title:'부스트',hint:'S를 놓고 Shift를 길게 눌러 가속하세요.',seconds:.4}
]

// Call after the pilot update. The host owns the ship, alignment target and
// pause state. index is zero-based, progress is the current hold fraction.
export function createLessons() {
  const state = {}
  let held, previousSpeed

  function enter(index) {
    held = 0
    const done = index === stages.length
    const {title,hint} = stages[index] ?? {title:'자유비행',hint:'J로 선도기 추격을 시작하세요.'}
    return Object.assign(state,{index,title,hint,progress:done ? 1 : 0,done})
  }
  function reset() {
    previousSpeed = 0
    return enter(0)
  }
  function skip() {
    return enter(stages.length)
  }

  function step(input={},ship,dt) {
    if (state.done || !ship || ship.result || !Number.isFinite(dt) || dt<=0) return state
    const {index} = state
    const stage = stages[index]
    state.hint = stage.hint
    let active
    switch (index) {
      case 0:
        active = input.z>0 && ship.speed>0
        break
      case 1:
        active = Math.abs(input.x)>.1 && input.x*ship.bank<0
        break
      case 2:
        // A slow ship may come to a full stop before the hold ends.
        active = input.z<0 && (ship.speed<previousSpeed || (held>0 && ship.speed===previousSpeed))
        if (!active && ship.speed===0) state.hint = 'W로 먼저 가속한 뒤 S를 길게 누르세요.'
        break
      case 3:
        // Manual steering overrides G in the pilot. The free-flight host
        // may have no target, so there is no absolute heading to require.
        active = input.align && !input.x
        break
      case 4:
        active = input.boost && ship.boosting
        if (!ship.boost) state.hint = '부스트가 비었습니다. R로 다시 시작하거나 안내를 건너뛰세요.'
        break
    }
    previousSpeed = ship.speed
    held = active ? held + Math.min(dt,.25) : 0
    if (held + 1e-9 >= stage.seconds) return enter(index+1)
    state.progress = held/stage.seconds
    return state
  }

  reset()
  return {step,reset,skip,state}
}
