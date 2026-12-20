import {distance} from '../planet/terrain.mjs'

export const suitMax=100, suitWarning=25, supplyLimit=99
const jetCost=48
const supplies={
  oxygen:{name:'비상 산소',gauge:'oxygen',amount:60,start:2},
  kit:{name:'응급 키트',gauge:'health',amount:45,start:1},
  water:{name:'물',gauge:'health',amount:12,start:0}
}
const warnings={
  health:'체력 25% 미만 · H 응급 키트 또는 N 지도에서 복귀',
  oxygen:'산소 25% 미만 · O 비상 산소 또는 N 지도에서 복귀',
  jet:'추진팩 25% 미만 · 착지하면 충전됩니다.'
}
const warningOrder=Object.keys(warnings)
const clamp=(value,max)=>Math.max(0,Math.min(value,max))
const gauge=value=>Number.isFinite(value)?clamp(value,suitMax):suitMax

export function createSuit(notify=()=>{}){
  let state,revision,cutoff
  const warned=new Set()

  function reset(saved){
    const items={}
    for(const [kind,item] of Object.entries(supplies)){
      const count=saved?.items?.[kind]
      items[kind]=Number.isSafeInteger(count)?clamp(count,supplyLimit):item.start
    }
    state={health:gauge(saved?.health),oxygen:gauge(saved?.oxygen),jet:gauge(saved?.jet),
      items,source:'',thrusting:false,chargingJet:false}
    cutoff=false
    revision=0
    warned.clear()
  }
  function save(){
    const {health,oxygen,jet,items}=state
    return {health,oxygen,jet,items:{...items}}
  }
  function recover(){
    const rescued=state.health<=0
    state.health=state.oxygen=state.jet=suitMax
    state.source='기체'
    state.thrusting=state.chargingJet=cutoff=false
    warned.clear()
    revision++
    if(rescued)notify('루미가 착륙지로 구조했습니다. 우주복 충전 완료')
  }

  // Inventory transfers are all-or-nothing so a caller can charge materials on success.
  function give(kind,count=1){
    if(typeof kind!=='string'||!Object.hasOwn(supplies,kind)||!Number.isSafeInteger(count)||count<=0)
      return {ok:false,message:'품목과 수량을 확인하세요.'}
    const {name}=supplies[kind]
    if(state.items[kind]+count>supplyLimit)return {ok:false,message:name+' 보유 한도는 '+supplyLimit+'개입니다.'}
    state.items[kind]+=count
    revision++
    return {ok:true,message:name+' +'+count}
  }
  function use(kind){
    if(typeof kind!=='string'||!Object.hasOwn(supplies,kind))return {ok:false,message:'사용할 수 없는 품목입니다.'}
    if(state.health<=0)return {ok:false,message:'구조 중에는 보급품을 사용할 수 없습니다.'}
    const {name,gauge:key,amount}=supplies[kind]
    const label=key==='oxygen'?'산소':'체력'
    if(!state.items[kind])return {ok:false,message:name+' 보유량이 없습니다.'}
    if(state[key]>=suitMax)return {ok:false,message:label+' 수치가 이미 최대입니다.'}
    state.items[kind]--
    state[key]=gauge(state[key]+amount)
    revision++
    return {ok:true,message:name+' 사용 · '+label+' '+Math.floor(state[key])+'/'+suitMax}
  }

  function source(board,trip){
    const p=board.pilot
    if(board.phase!=='walking'||distance(p,board.ship)<=10)return '기체'
    if(trip.survey.active(p))return '보급소'
    if(trip.riding||distance(p,trip.park)<=7)return '로버'
    if(trip.relays?.active(p))return '중계기'
    return ''
  }
  function checkWarnings(){
    let message
    for(const key of warningOrder){
      if(state[key]>=suitWarning+5)warned.delete(key)
      if(state[key]<suitWarning&&!warned.has(key)){
        warned.add(key)
        message??=warnings[key]
      }
    }
    if(message)notify(message)
  }
  function step(board,trip,input,dt,region,breathable=false){
    if(!Number.isFinite(dt)||dt<=0||input.paused||globalThis.document?.hidden)return false
    // A checkpoint may resume between losing the last HP and the world rescuing the pilot.
    if(state.health<=0)return true
    const p=board.pilot,walking=board.phase==='walking'&&!trip.riding
    if(board.phase==='walking'){
      if(input.pressed?.has('KeyO'))notify(use('oxygen').message)
      if(input.pressed?.has('KeyH'))notify(use('kit').message)
    }
    state.source=source(board,trip)||(breathable===true?'대기':breathable==='산소 발생기'?breathable:'')
    const station=state.source==='기체'||state.source==='보급소'

    // Boarding owns jump, gravity and ground contact. Only add the powered
    // part of this tick, including a partial tick when fuel runs out.
    const extra=Number.isFinite(region?.jet)?clamp(region.jet,26):0
    const held=walking&&!p.grounded&&input.held?.has('Space')
    // Once empty, coast until release or landing. Aurora recharge alone
    // must not keep the pilot ascending with an empty tank.
    if(!held)cutoff=false
    else if(state.jet===0)cutoff=true
    const available=state.jet+extra*dt
    const used=held&&!cutoff?Math.min(available,dt*jetCost):0
    const burn=used/jetCost
    state.thrusting=burn>0
    if(burn&&p.vy<5.6)p.vy=Math.min(5.6,p.vy+16*burn)
    const refill=(!walking||p.grounded)?(station?28:10):0
    state.chargingJet=!burn&&(refill+extra)>0&&state.jet<suitMax
    state.jet=gauge(available-used+refill*dt)

    if(state.source){
      state.oxygen=gauge(state.oxygen+14*dt)
      if(station)state.health=gauge(state.health+6*dt)
    }else{
      const rate=(p.speed>.1 ? (input.boost ? .5 : .35) : .2)+.2*burn/dt
      // Only the fraction of the tick spent without air costs health.
      const exposed=Math.max(0,dt-state.oxygen/rate)
      state.oxygen=gauge(state.oxygen-rate*dt)
      state.health=gauge(state.health-2.5*exposed)
    }
    if(state.health<=0)return true
    checkWarnings()
    return false
  }
  reset()
  return {reset,save,recover,step,use,give,stamp:()=>revision,get state(){return state}}
}
