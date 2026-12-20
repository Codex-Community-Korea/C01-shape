import {createEncounter} from './encounter.mjs'
import {createGrazer} from './fauna.mjs'
import {createReplySound} from './reply-sound.mjs'
import {species} from './fieldguide.mjs'

function hint(s,riding,grounded){
  if(s.canGreet)return 'L로 다시 인사하세요.'
  if(s.observed)return s.clue+' · '+s.detail
  if(!s.anchor)return s.name+'의 흔적이 잠시 사라졌습니다.'
  if(s.range>7)return 'N 지도에서 생물의 위치를 확인하세요.'
  if(riding)return '로버에서 내려 관찰하세요.'
  if(!grounded)return '땅에 발을 붙이고 기다리세요.'
  if(s.range<1.65)return '너무 가깝습니다. 조금 물러나세요.'
  if(s.range>5.5)return '조금 더 다가가세요.'
  if(s.pose==='shelter')return '걸음을 멈추고 기다리세요.'
  if(s.pose==='reveal')return s.feature+' 관찰 준비 완료 · L로 기록하세요.'
  return '움직임이 잦아들고 있어요. 잠시 기다리세요.'
}

export function createWildlife(scene,ground,radio){
  const views=species.map(a=>createGrazer(scene,ground,a.key))
  const chime=typeof Audio==='function'
    ?new Audio(new URL('./audio/shell.wav',import.meta.url).href.replace('data:audio/wave;','data:audio/wav;')):null
  const replySound=createReplySound(radio)
  let encounters,state
  function reset(saved,trip,player){
    replySound.stop()
    chime?.pause()
    // Old saves contain just the original shell encounter. Only restore known IDs.
    const records=Array.isArray(saved?.records)?saved.records:[]
    const occupied=[]
    if(trip?.park)occupied.push({...trip.park,clearance:2.8})
    if(trip?.survey?.state)for(const post of trip.survey.state.posts)occupied.push({...post,clearance:1.8})
    if(player)occupied.push({...player,clearance:trip?.riding?2.8:1.4})
    encounters=species.map((animal,i)=>{
      const {x,z}=animal
      const prior=i===0?saved:records.find(r=>r?.id===animal.key+':'+ground.seed+':'+x+':'+z)
      return createEncounter(ground,{x,z},prior,animal,occupied)
    })
    const origin=player??{x:144,z:144}
    step(origin,0,trip?.riding)
    render(origin,0,1)
  }
  function step(player,dt,riding=false,water=-Infinity){
    const grounded=player.grounded!==false
    const speed=riding||!grounded?Infinity:player.speed??0
    let nearest=0,observedCount=0
    const animals=[]
    for(let i=0;i<encounters.length;i++){
      const sample=encounters[i].update(player,speed,dt,water)
      if(sample.observed)observedCount++
      if(i&&sample.range<animals[nearest].range)nearest=i
      animals.push({...species[i],...sample,riding})
    }
    state={...animals[nearest],nearest,animals,observedCount}
    state.hint=hint(state,riding,grounded)
    return state
  }
  function render(player,time,dt,filming=false){
    if(chime)chime.muted=!!radio.muted
    for(let i=0;i<views.length;i++)views[i].update(state.animals[i],player,time,dt,filming)
  }
  function observe(player,riding=false,water=-Infinity){
    step(player,0,riding,water)
    if(state.canGreet&&encounters[state.nearest].greet()){
      step(player,0,false,water)
      replySound.play(state.key)
      return {ok:true,greeted:true,message:state.name+' · 인사에 답했어요.'}
    }
    if(state.observed)return {ok:false,message:'이미 기록한 흔적입니다.'}
    if(riding||player.grounded===false)return {ok:false,message:state.hint}
    const event=encounters[state.nearest].examine()
    if(!event)return {ok:false,message:state.hint}
    step(player,0,false,water)
    if(chime&&!radio.muted){
      chime.muted=false
      chime.currentTime=0
      chime.play().catch(()=>{})
    }
    return {ok:true,message:'관찰 기록 · '+event.clue+' — '+event.detail}
  }
  function save(){
    const [shell,...rest]=encounters.map(e=>e.save())
    return {...shell,records:rest.filter(r=>r.observed)}
  }
  reset()
  return {reset,step,render,observe,save,get state(){return state},dispose(){replySound.dispose();chime?.pause();views.forEach(v=>v.dispose())}}
}
