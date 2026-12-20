import {Tape,encodePlan,decodePlan} from './tape.mjs'
import {groundState,restoreGround} from './ground-state.js'
import {flightState,restoreFlight} from './flight-state.js'

const flightKeys=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyG','KeyB','KeyT','KeyX','KeyZ','KeyK','KeyI','KeyL','ShiftLeft','ShiftRight','Space']
// Other flights use J for pursuit or R for restart. Only record these as
// continuous controls in the escape mission, including sub-frame key taps.
const escapeKeys=[...flightKeys,'KeyJ','Digit1','Digit2','Digit3','KeyR']
const controlsFor=g=>g.mission==='escape'?escapeKeys:flightKeys
const instant=new Set(['KeyF','KeyM','KeyC','KeyV','KeyH','KeyU'])
const valid=k=>/^(?:Key[A-Z]|Digit[0-9]|ShiftLeft|ShiftRight|Space|Enter|NumpadEnter|Period|Comma|Slash|Arrow(?:Left|Right|Up|Down))$/.test(k)
const ready=G=>G.mode==='play'&&!G.menu&&!G.paused&&!G.player?.dead&&!G.buildings?.ghost?'ground':
 G.mode==='orbit'&&G.orbit.game?.state==='run'&&!G.orbit.game.lesson&&!G.orbit.game.sortie?.active&&!G.orbit.game.impact&&!G.orbit.game.result?'flight':''
const player=(G,kind)=>kind==='flight'?G.orbit.game:G.player
const terminal=g=>g?.mission&&(g.result?.reason||(g.impact?'impact':''))
// Rewind only the same live ship, before its result returns to the surface.
const restorable=(G,s)=>s?.kind==='flight'&&G.mode==='orbit'&&G.orbit.game===s.unit&&
 s.unit.state==='run'&&terminal(s.unit)

export function flightMetrics(g){
 if(!g?.mission)return null
 return {mission:g.mission,attempt:g.attempt,sector:g.sector,distance:-g.p.z,
  seconds:g.time,signals:g.signalCount||0,intercepts:g.kills||0,ammo:g.ammo,shields:g.shields,
  damage:{...g.damage},outcome:terminal(g)||null}
}
function anchor(G,kind){
 const state=kind==='ground'?groundState(G):flightState(G.orbit.game)
 if(!state)throw Error('기체가 출발한 후 다시 시도하세요.')
 return {kind,state,world:G.world,unit:player(G,kind)}
}
function input(G,kind){
 if(kind==='ground'){
  const {keys,pressed,locked,mouse,free=false,taps=[],cx=.5,cy=.5,touch,touchMode=false}=G.input
  // Buttons and aim are already merged. Short WASD taps use the longer
  // duration, but keep the key sources separate for touch sprint vs Shift+F.
  const duration=new Map()
  for(const [key,t] of [...taps,...(touch?.taps??[])])
   duration.set(key,Math.min(60,Math.max(duration.get(key)??0,t.seconds)))
  const edge=v=>free&&locked?Math.min(1,Math.max(0,v)):.5
  return {keys:[...keys].filter(valid),hits:[...pressed].filter(valid),locked,...mouse,
   touchMode,touchKeys:[...(touch?.keys??[])].filter(valid),touchHits:[...(touch?.pressed??[])].filter(valid),
   taps:[...duration],free,cx:edge(cx),cy:edge(cy)}
 }
 const c=G.orbit.lab.controls,j=G.orbit.game.joystick,codes=controlsFor(G.orbit.game)
 const point=G.orbit.game.pointer
 return {pointer:point?[point.x,point.y]:null,keys:codes.filter(k=>c.held.has(k)),hits:codes.filter(k=>!c.held.has(k)&&c.has(k)),stick:j?[j.x,j.y]:null}
}
function inject(G,kind,frame){
 const {keys,hits,locked,stick,pointer,taps,free,cx,cy,touchMode,touchKeys,touchHits,...mouse}=frame
 if(kind==='ground'){
  const i=G.input
  i.clearTouch?.()
  i.keys.clear();i.pressed.clear()
  for(const k of touchKeys)i.touch.keys.add(k)
  for(const k of touchHits)i.touch.pressed.add(k)
  for(const k of keys)i.keys.add(k)
  for(const k of hits)i.pressed.add(k)
  i.taps?.clear()
  for(const [key,seconds] of taps)i.taps?.set(key,{start:0,seconds})
  Object.assign(i.mouse,mouse)
  Object.assign(i,{locked,free,cx,cy,touchMode})
 }else{
  const c=G.orbit.lab.controls
  for(const k of c.held)if(!keys.includes(k))c.release(k)
  for(const k of keys)c.press(k)
  for(const k of hits){
   if(instant.has(k))G.orbit.lab.action(k)
   else if(!c.has(k)){c.press(k);c.release(k)}
  }
  if(G.orbit.game.mission==='escape')G.orbit.game.pointer=pointer?{x:pointer[0],y:pointer[1]}:null
  G.orbit.game.joystick=stick?{x:stick[0],y:stick[1]}:null
 }
}
export function clearKeys(G){
 if(!G?.input)return
 const i=G.input
 if(i.releaseInput)i.releaseInput()
 else {i.keys.clear();i.endFrame();i.mouse.left=i.mouse.right=false}
 i.cx=i.cy=.5
 G.orbit?.lab?.forgetInput()
}
export function recorder(lab){
 const tape=new Tape()
 let active=null,clip=null,slot=null,time=0,anchors=[],lastAction=0,results={},problem='',lock=false
 const pending=[]
 let beforeAction=null,lastPointer=null
 function reset(){
  tape.clear();time=0;anchors=[];lastAction=0;problem=''
  pending.length=0;beforeAction=null;lastPointer=null
 }
 function select(unit){
  if(slot!==unit){slot=unit;clip=null;results={};reset()}
 }
 function restartFlight(G){
  if(!slot||slot!==G.orbit?.game||(!time&&!clip&&!pending.length&&!active))return
  if(active)finish(G,false)
  clip=null;results={};reset()
  problem='비행을 다시 시작했거나 조종이 중단되어 이전 기록을 지웠습니다. 다시 조작하면 녹화됩니다.'
  lab.notice(problem)
 }
 function checkPending(){
  if(pending.length)throw Error('방금 누른 비행 조작을 기록하려면 한 프레임 진행하세요.')
 }
 function finish(G,done){
  const {index,unit,side,from,kind,peak,compare}=active
  if(done){
   const meters=unit.p.distanceTo(from)
   const result={meters,peak,seconds:index/60,position:unit.p.toArray()}
   if(kind==='flight'&&unit.mission)result.flight=flightMetrics(unit)
   results[side]=result
   lab.notice(side+' 재생 완료 · '+meters.toFixed(2)+' m 이동')
  }else lab.notice('재생 중단 · 장면 또는 입력 상태가 바뀌었습니다.')
  active=null;clearKeys(G)
  if(kind==='ground')Object.assign(G.input,lock)
  if(kind==='flight')G.orbit.lab.clear()
  lab.paused=done
  reset();lab.refresh()
  if(done&&compare&&side==='A'){
   try{api.play('B')}
   catch(err){lab.notice('B 재생 중단 · '+err.message)}
  }
 }
 function freeze(){
  if(!lastAction)throw Error(problem||'지상이나 비행에서 먼저 움직여 주세요.')
  const point=anchors.find(a=>a.frame>=time-tape.size)
  if(!point||point.frame>=lastAction)throw Error('최근 60초에 재생할 입력이 없습니다.')
  const frames=tape.frames.slice(point.frame-(time-tape.size),Math.min(lastAction+12,time)-(time-tape.size))
  clip={...point,frames};results={}
  return clip
 }
 function check(s){
  const G=window.G
  if(!G?.testDeck||G.testDeck.paused)throw Error('단계 선택을 닫고 게임으로 돌아오세요.')
  if(!ready(G)&&!restorable(G,s))throw Error('지상 조작 또는 비행 중에 사용할 수 있습니다.')
  return G
 }
 const api={
  restartFlight,
  flightAction(G,code){
   if(active||!instant.has(code))return
   if(ready(G)!=='flight'){restartFlight(G);return}
   select(G.orbit.game)
   // The live handler runs immediately, before the next lab tick. An anchor
   // on that tick must represent the state *before* the first command.
   if(!pending.length && time%60===0)beforeAction=anchor(G,'flight')
   pending.push(code)
  },
  invalidateB(){delete results.B},
  get playing(){return !!active},
  get finishing(){return active&&active.index+1>=active.frames.length},
  get info(){return {duration:tape.size/60,clip:(clip?.frames.length||0)/60,index:active?.index,results,problem}},
  clear(){if(active)finish(window.G,false);clip=null;results={};reset()},
  save(){
   if(active)throw Error('재생을 먼저 마쳐 주세요.')
   checkPending()
   const saved=lastAction?freeze():clip||freeze()
   return {format:'starfall-input-1',kind:saved.kind,stage:lab.stage,viewport:[innerWidth,innerHeight],
    ship:saved.kind==='flight'?saved.unit.shipIndex:lab.ship,values:{...lab.b},input:encodePlan(saved.frames)}
  },
  load(file){
   if(active)throw Error('재생을 먼저 마쳐 주세요.')
   const G=check(),kind=ready(G)
   if(file?.format!=='starfall-input-1'||file.kind!==kind||file.stage!==lab.stage||
     file.ship!==(kind==='flight'?G.orbit.game.shipIndex:lab.ship))throw Error('같은 단계와 기체에서 입력을 불러오세요.')
   const frames=decodePlan(file.input)
   if(!frames.length)throw Error('저장한 입력이 없습니다.')
   if(kind==='flight'){
    const codes=controlsFor(G.orbit.game)
    if(frames.some(f=>f.touchKeys.length||f.touchHits.length||f.keys.some(k=>!codes.includes(k))||
      f.hits.some(k=>!instant.has(k)&&!codes.includes(k))))throw Error('지원하지 않는 비행 입력이 포함되어 있습니다.')
   }
   const start=anchor(G,kind)
   select(start.unit);reset();clip={...start,frames};results={}
  },
  compare(){
   this.play('A')
   active.compare=true
   results={}
  },
  play(side){
   if(side!=='A'&&side!=='B')throw Error('A 또는 B를 선택하세요.')
   if(active)throw Error('재생 중입니다.')
   checkPending()
   const s=clip||freeze(),G=check(s)
   if(s.world!==G.world||(!restorable(G,s)&&ready(G)!==s.kind)||s.unit!==player(G,s.kind))throw Error('시작 지점이 달라졌습니다. 새 기록을 시작하세요.')
   const orbit=s.kind==='flight'
   if(orbit&&!G.orbit.lab.action&&s.frames.some(f=>f.hits.some(k=>instant.has(k))))
    throw Error('반전과 시점 전환을 재생할 수 없습니다. 실험실을 다시 여세요.')
   const ok=orbit?restoreFlight(s.unit,s.state):restoreGround(G,s.state)
   if(ok===false)throw Error('시작 상태를 복원할 수 없습니다. 새 기록을 시작하세요.')
   clearKeys(G)
   if(orbit){G.orbit.lab.clear();G.orbit.lab.resume()}
   lock={locked:G.input.locked,free:G.input.free,touchMode:G.input.touchMode}
   active={...s,index:0,from:s.unit.p.clone(),peak:0,side}
   lab.paused=false;lab.set(side);lab.notice(side+' 재생 중')
  },
  stop(){if(active)finish(window.G,false)},
  before(G){
   const kind=ready(G)
   if(active){
    if(kind!==active.kind||player(G,kind)!==active.unit){finish(G,false);return false}
    inject(G,kind,active.frames[active.index]);return true
   }
   if(!kind)return false
   const unit=player(G,kind)
   select(unit)
   try{
    const f=input(G,kind)
    if(kind==='flight')f.hits.push(...pending)
    const aimed=f.pointer?.[0]!==lastPointer?.[0]||f.pointer?.[1]!==lastPointer?.[1]
    lastPointer=f.pointer
    const action=aimed||f.keys.length||f.hits.length||f.touchKeys?.length||f.touchHits?.length||(kind==='flight'&&unit.flip)||f.dx||f.dy||f.left||f.right||f.leftDown||f.rightDown||f.wheel||f.stick||
      f.taps?.some(([,t])=>t>0)||f.free&&(f.cx<.06||f.cx>.94||f.cy<.06||f.cy>.94)
    if(!action&&!time)return false
    if(time%60===0){
     anchors.push({...beforeAction??anchor(G,kind),frame:time})
     if(anchors.length>61)anchors.shift()
    }
    tape.push(f);time++;pending.length=0;beforeAction=null
    if(action)lastAction=time
    if(time-lastAction>=3600)reset()
   }catch(err){reset();problem=err.message}
   return false
  },
  after(G){
   if(!active)return
   active.peak=Math.max(active.peak,active.unit.v.length())
   if(++active.index===active.frames.length||restorable(G,active))finish(G,true)
  }
 }
 return api
}
