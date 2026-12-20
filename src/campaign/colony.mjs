import {build, collect, costs, createEconomy, labels, repair, resources, tickBase} from '../surface/economy.mjs'
import {plots} from '../surface/base.mjs'
import {delta,distance,SIZE} from '../planet/terrain.mjs'

export const chapters = [
  {title:'신호를 다시 켜다', task:'기체 수리', signal:'잡음 사이로 목소리가 들려요. 안테나부터 살려 볼까요?'},
  {title:'첫 창에 불이 켜지면', task:'발전기와 거주동', signal:'두 사람이 우리 불빛을 기다려요. 해가 지기 전에 방을 데워 줘요.'},
  {title:'붉은 들의 첫 잎', task:'온실과 녹화', signal:'얼음 속에 잠들어 있던 씨앗이에요. 물길을 내면 모래밭에서도 싹이 틀 거예요.'},
  {title:'온실을 지켜라', task:'온실 보호막 방어', signal:'온실 유리에 작은 점이 보여요. 로봇들이 이쪽으로 다가와요!'},
  {title:'마지막 발신', task:'발사대 복구와 귀환', signal:'기지에서 마지막 편지가 왔어요. 첫 수확을 지구에 전해 달래요.'}
]

// Seed 1220 places the orange boarding ramp west of the ship.
const ramp={x:138.35,z:143.15}
const atPad=s=>!s.riding&&(s.phase==='seated'||(s.grounded!==false&&
  (!s.phase||s.phase==='walking')&&(s.canBoard===true||s.nearShip===true||distance(s,ramp)<=2.85)))
const chapterNumber=value=>Number.isInteger(value)&&value>=1&&value<=chapters.length?value:1
const count=s=>Array.isArray(s.buildings)?s.buildings.length:Number.isInteger(s.buildings)?s.buildings:0
const unit=n=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):0

function padRoute(s){
  if(s.riding)return '기체 옆에 로버를 세우고 하차하세요.'
  if(!Number.isFinite(s.x)||!Number.isFinite(s.z))return '기체 서쪽의 주황색 발판으로 돌아오세요.'
  if(distance(s,ramp)<=2.85)return '기체 옆의 주황색 발판에 착지하세요.'
  const dx=delta(ramp.x-s.x),dz=delta(ramp.z-s.z)
  const route=[]
  if(Math.abs(dx)>=.5)route.push((dx<0?'서쪽':'동쪽')+' '+Math.round(Math.abs(dx))+' m')
  if(Math.abs(dz)>=.5)route.push((dz<0?'북쪽':'남쪽')+' '+Math.round(Math.abs(dz))+' m')
  return '주황색 발판까지 '+route.join(' · ')
}

function supplyGoal(s,track){
  const needs=Object.entries(costs[track])
  let have=0,total=0
  const bill=needs.map(([id,n])=>{
    const amount=Math.min(n,Math.max(0,Math.floor(s.bag?.[id]||0)))
    have+=amount
    total+=n
    return labels[id]+' '+amount+'/'+n
  }).join(' · ')
  const ready=have===total
  const fixing=track==='repair'
  const action=fixing||s.riding||s.phase==='seated'?'close':ready?'base':'base-track-'+track
  const progress=(have/(total+1)+(track==='hab'?1:0))/(fixing?1:2)
  const label=fixing?'기체 수리':labels[track]+' 건설'
  let hint=s.touch?'목표 버튼으로 위치를 확인하고 가까이에서 멈춰 채취를 누르세요.':
    'Q로 목표를 확인하고 광물을 조준해 왼쪽 버튼을 길게 누르세요.'
  if(track==='solar'&&!ready)hint+=s.touch?' 발판 옆을 돌아가세요.':' 발판 턱은 Space로 넘으세요.'
  if(ready&&!fixing)hint='기지 건설에서 추천 부지에 설치하세요.'
  if(ready&&fixing)hint=atPad(s)?'주황색 발판에서 멈춰 '+(s.touch?'수리를 누르세요.':'F로 기체를 수리하세요.'):padRoute(s)
  if(s.riding)hint='먼저 로버를 세우고 하차하세요.'+(s.touch?'':'　R')
  else if(s.phase==='seated')hint='먼저 기체에서 하선하세요.'+(s.touch?'':'　F')
  return {label,hint,bill,track,action,progress}
}

export function createColony(){
  const state={}
  function reset(saved){
    const chapter=chapterNumber(saved?.chapter)
    const pad=chapter===5&&saved?.pad===true
    Object.assign(state,{
      chapter,demo:saved?.demo===true,
      defenseWon:chapter===5||saved?.defenseWon===true,
      pad,complete:pad&&saved?.complete===true
    })
  }
  reset()

  // Read durable milestones from the world. A single frame can contain several
  // completed jobs, but only the newest transmission should interrupt play.
  function step(s={},dt){
    const before=state.chapter,wasReady=state.pad,finished=state.complete
    if(s.defenseWon===true)state.defenseWon=true
    if(state.chapter===1&&s.repaired===true)state.chapter=2
    if(state.chapter===2&&count(s)>=2)state.chapter=3
    if(state.chapter===3&&count(s)>=3&&unit(s.green)===1)state.chapter=4
    if(state.chapter===4&&state.defenseWon)state.chapter=5
    if(state.chapter===5&&s.padReady===true)state.pad=true
    if(state.pad&&s.returned===true)state.complete=true
    const chapter=state.chapter
    if(!finished&&state.complete)return {chapter,message:'지구에 도착했습니다. 화성의 첫 수확을 전달했습니다.'}
    if(!wasReady&&state.pad)return {chapter,message:'발사대 복구 완료 · 기체 옆에서 귀환을 준비하세요.'}
    if(before!==chapter)return {chapter,message:chapter+'장 · '+chapters[chapter-1].title}
    return null
  }

  function objective(s={}){
    const {chapter,pad,complete}=state
    const goal={chapter,title:chapters[chapter-1].title,action:'close',track:null,progress:0}
    const sites=count(s)
    if(chapter===1)return {...goal,...supplyGoal(s,'repair')}
    if(chapter===2)return {...goal,...supplyGoal(s,sites?'hab':'solar')}
    if(chapter===3){
      if(sites<3)return {...goal,...supplyGoal(s,'greenhouse')}
      const green=unit(s.green),water=unit(s.water)
      const seconds=Math.ceil(Math.max(0,.25-water)*8+(1-green)*20)
      return {...goal,label:'녹화 '+Math.floor(100*green)+'%',progress:(1+green)/2,
        bill:'관개 '+Math.floor(100*water)+'% · '+(s.power===0?'전력 부족':'약 '+seconds+'초 남음'),
        hint:s.power===0?'해가 뜨면 온실에 다시 전력이 공급됩니다.'+(s.touch?'':'　T 낮 전환'):
          water<.25?'교신을 닫으면 관개가 다시 시작됩니다. 25%부터 싹이 납니다.':'교신을 닫고 온실 밖에 풀이 자라는 모습을 지켜보세요.'}
    }
    if(chapter===4)return {...goal,label:'보호막 지키기',action:'colony-defense',
      hint:s.touch?'로봇 12기가 세 차례에 걸쳐 다가옵니다. 로봇을 눌러 보호막을 한 칸 이상 지키세요.':'세 차례에 걸쳐 로봇 12기가 와요. 클릭하거나 ← →로 겨냥해 Space로 쏘세요. 보호막 한 칸만 남아도 성공입니다.'}
    if(complete)return {...goal,label:'귀환 완료',progress:1,hint:'첫 수확이 지구에 도착했어요. 화성에서 다음 소식을 기다릴게요.'}
    goal.progress=pad ? .5 : 0
    if(!atPad(s))return {...goal,label:'발판으로 복귀',hint:padRoute(s)}
    if(!pad)return {...goal,label:'발사대 복구',action:'colony-align',hint:'아래의 기동 순서대로 회로를 연결하세요.'}
    return {...goal,label:'지구로 귀환',action:'hangar',hint:'발사대가 준비됐어요. KITE 01 정비창에서 출격해 귀환 비행을 완주하세요.'}
  }

  function act(action,s={}){
    if(action!=='colony-align')return {ok:false,message:'교신 명령을 확인하세요.'}
    if(state.chapter!==5)return {ok:false,message:'먼저 온실 방어를 마치세요.'}
    if(state.pad)return {ok:false,message:'발사대가 이미 준비됐습니다.'}
    if(!atPad(s))return {ok:false,message:'기체 옆 주황색 발판에서 연결하세요.'}
    state.pad=true
    return {ok:true,message:'발사대 복구 완료 · Enter로 귀환 준비'}
  }

  const stamp=()=>[state.chapter,state.demo,state.defenseWon,state.pad,state.complete].join('/')
  return {state,reset,step,objective,act,stamp,save:()=>({...state})}
}

// Rehearsals consume the same deposits and recipes as a normal run. Only the
// current chapter's materials are staged in the bag, never its completion.
export function demoCheckpoint(number){
  const chapter=chapterNumber(number)
  const e=createEconomy(),colony=createColony()
  colony.reset({chapter,demo:true})
  function supply(task){
    for(const [kind,n] of Object.entries(costs[task])){
      const sources=resources.filter(item=>item.kind===kind&&!e.depleted.includes(item.id))
      for(const node of sources.slice(0,n))collect(e,node.id)
    }
  }
  supply('repair')
  if(chapter>=2){
    repair(e)
    for(const kind of ['solar','hab','greenhouse']){
      if(kind==='greenhouse'&&chapter===2)break
      supply(kind)
      if(chapter>=(kind==='greenhouse'?4:3)){
        const {x,z}=plots[kind]
        build(e,kind,x,z)
      }
    }
  }
  if(e.buildings.length)e.reserve=150
  if(chapter>=4)tickBase(e,22)
  return {seed:1220,stage:'surface',hour:7.7,...(SIZE===1536?{planetSize:SIZE}:{}),player:{...ramp,yaw:0,seated:false},economy:e,
    tracking:chapter===2?'solar':chapter===3?'greenhouse':null,colony:colony.save()}
}
