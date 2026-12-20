import {chargeBoost,flightTick} from '../pilot/flight.mjs'
import {createLessons} from './lessons.mjs'

export const hoopRadius=23
export function hoop(n){
  const depth=165+n*225,t=Math.max(0,depth-500)
  return {x:54*Math.sin(t/460)*Math.sin(t/800),y:12*Math.sin(t/375),z:-depth}
}

// The free-flight integrator owns the ship. The academy only observes each
// 120 Hz step, including the fraction where the hull crosses a hoop plane.
export function createAcademy(){
  const lesson=createLessons(),state={}
  let ticks,budget,braking,held,forward
  function reset(practice=false){
    lesson.reset()
    ticks=budget=braking=held=0
    forward=false
    Object.assign(state,lesson.state,{phase:practice?'practice':'lesson',task:0,elapsed:0,
      next:0,target:hoop(0),passed:0,missed:0,completed:0,goals:[false,false,false,false],
      notice:'',noticeLeft:0,done:practice})
  }
  function notify(message){
    state.notice=message
    state.noticeLeft=1.15
  }
  function cross(x,y,z,s){
    const g=state.target
    if(z<g.z||s.z>g.z||z===s.z)return false
    const t=(z-g.z)/(z-s.z)
    const passed=Math.hypot(x+(s.x-x)*t-g.x,y+(s.y-y)*t-g.y)<=hoopRadius
    state.target=hoop(++state.next)
    if(state.phase!=='lesson'){
      if(passed){state.passed++;notify('통과 '+state.passed)}
      else{state.missed++;notify('이탈 · 다음 링 정렬')}
    }
    return passed
  }
  function grade(input,s,speed,passed){
    const task=state.task
    if(!state.goals[task]){
      if(task===0)state.progress=state.passed/2
      if(task===1){
        braking=input.z<0?braking+Math.max(0,speed-s.speed):0
        state.progress=braking/30
      }
      if(task===2)state.progress=passed&&Math.abs(s.bank)>.065?1:0
      if(task===3){
        held=s.boosting&&!input.x&&Math.abs(s.bank)<.06?held+flightTick:0
        state.progress=held
      }
      if(state.progress>=1-1e-8){
        state.progress=1
        state.goals[task]=true
        state.completed++
        notify('과제 완료')
      }
    }
    state.elapsed=++ticks*flightTick
    if(state.elapsed>=60){
      state.phase='free'
      notify('60초 실습 종료')
    }else if(state.elapsed>=15*(task+1)){
      state.task++
      state.progress=braking=held=0
    }
  }
  function start(p){
    p.restart()
    reset(true)
  }
  function step(p,input,dt){
    const rising=input.z>0&&!forward
    forward=input.z>0
    if(state.phase==='ready'){
      if(rising||input.pressed?.has('KeyW'))start(p)
      else return
    }
    budget+=Math.min(.25,dt)
    while(budget+1e-9>=flightTick){
      budget-=flightTick
      const s=p.ship,{x,y,z,speed}=s
      input.guide=state.target
      p.step(input,flightTick)
      if(!input.boost)chargeBoost(s,12*flightTick)
      state.noticeLeft=Math.max(0,state.noticeLeft-flightTick)
      const passed=cross(x,y,z,s)
      if(state.phase==='lesson'){
        Object.assign(state,lesson.step(input,s,flightTick))
        if(state.done){state.phase='ready';budget=0;return}
      }else if(state.phase==='practice')grade(input,s,speed,passed)
    }
  }
  reset()
  return {step,start,state,reset:()=>reset(state.phase==='practice'||state.phase==='free')}
}
