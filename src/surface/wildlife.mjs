import {createEncounter} from '../planet/encounter.mjs'
import {createGrazer} from '../planet/fauna.mjs'

function hint({anchor,pose,range,observed},riding,grounded){
  if(observed)return '두 겹의 허물 · 깨진 바깥 판 아래 두 줄의 무늬가 남아 있다.'
  if(!anchor)return '붉은판등이 잠시 자취를 감췄습니다.'
  if(range>7)return '지도에서 붉은판등의 서식지를 찾으세요.'
  if(riding)return '로버에서 내려 붉은판등을 관찰하세요.'
  if(!grounded)return '땅에 발을 붙이고 기다리세요.'
  if(range<1.65)return '등판을 접었습니다. 조금 물러나세요.'
  if(range>5.5)return '붉은판등에게 조금 더 다가가세요.'
  if(pose==='shelter')return '붉은판등 앞에서 걸음을 멈추세요.'
  if(pose==='reveal')return 'L로 등판의 두 줄을 기록하세요.'
  return '더듬이가 움직입니다. 잠시 기다리세요.'
}

export function createWildlife(scene,ground,radio){
  const grazer=createGrazer(scene,ground)
  const chime=typeof Audio==='function'
    ? new Audio(new URL('../planet/audio/shell.wav',import.meta.url).href) : null
  let encounter,state

  function step(player,dt,riding=false){
    const grounded=player.grounded!==false
    // Irrigation is local to the greenhouse. No global flood plane is present.
    state=encounter.update(player,player.speed??0,dt)
    state.hint=hint(state,riding,grounded)
    return state
  }
  function reset(saved){
    chime?.pause()
    encounter=createEncounter(ground,undefined,saved)
    const origin={x:144,z:144}
    step(origin,0)
    grazer.update(state,origin,0,1)
  }
  function render(player,time,dt){
    if(chime)chime.muted=!!radio.muted
    grazer.update(state,player,time,dt)
  }
  function observe(player,riding=false){
    // Recheck range after dismounts and teleports without adding a simulation tick.
    step(player,0,riding)
    if(state.observed)return {ok:false,message:'이미 기록한 흔적입니다.'}
    if(riding||player.grounded===false)return {ok:false,message:state.hint}
    const event=encounter.examine()
    if(!event)return {ok:false,message:state.hint}
    step(player,0)
    if(chime&&!radio.muted){
      chime.muted=false
      chime.currentTime=0
      chime.play().catch(()=>{}) // Playback restrictions must not undo an observation.
    }
    return {ok:true,message:'관찰 기록 · '+event.clue}
  }
  reset()
  return {reset,step,render,observe,save:()=>encounter.save(),get state(){return state}}
}
