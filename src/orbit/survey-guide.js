// The approach owns the clock and the signal recoveries. These cues only
// observe them, including short taps retained by pilotInput between frames.
export function updateSurveyGuide(g,keys,dt){
  if(g.mission!=='survey'||g.lesson)return
  if(g.impact||g.wreck){g.lumiTalking=false;return}
  if(!g.surveyStarted||g.state!=='run'||dt<=0)return
  if(!g.surveyGuide||g.time<g.surveyGuide.time){
    g.surveyGuide={count:g.signalCount||0,recovered:-Infinity}
  }
  const state=g.surveyGuide
  state.time=g.time
  state.turned ||= keys.has('KeyA')!==keys.has('KeyD')||Math.hypot(g.joystick?.x||0,g.joystick?.y||0)>.035
  state.braked ||= keys.has('KeyS')
  state.boosted ||= g.boost||keys.has('ShiftLeft')||keys.has('ShiftRight')
  if(g.signalCount>state.count){
    state.count=g.signalCount
    state.recovered=g.time
  }
}

const seat=['LUMI','최고의 파일럿님, 이번엔 제 자리도 잠갔어요.']
const depart=['W','눌러서 출발하세요','가속']
const turn=['A / D','신호 쪽으로 살짝 돌리세요','◀ / ▶']
const skim=['LUMI','위성 옆을 스쳐 주세요. 제가 기록을 읽을게요.']
const brake=['S','속도를 줄여 잔해를 먼저 보내세요','제동']
const boost=['Shift','부스트는 짧게 끊어 쓰세요','부스트','짧게 끊어 쓰세요']
const ambush=['LUMI','저건 위성 신호가 아니에요. 선장님, 뒤쪽!']
const recovered=[
  ['LUMI','첫 신호 잡았어요!'],
  ['LUMI','두 번째 기록도 읽었어요.'],
  ['LUMI','세 개 다 복구했어요!']
]

function cue(g){
  if(g.sortie?.active){
    const t=g.sortie.elapsed
    return t>=2.25&&t<4.95?seat:null
  }
  if(!g.surveyStarted)return depart
  const t=g.time, state=g.surveyGuide
  if(t>=27.65)return t<30?ambush:null
  if(state&&t-state.recovered<1.85)return recovered[state.count-1]
  if(t<10){
    if(t>1.15&&t<4.25&&!state?.turned&&!g.signalCount)return turn
    if(t>=4.65&&t<8&&!g.signalCount)return skim
  }else if(t<20){
    if(t<14&&!state?.braked)return brake
  }else if(t<24.1&&!state?.boosted&&!g.boostLock&&!g.overheat&&g.fuel>.1)return boost
  return null
}

const face='Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif'
const touch=globalThis.matchMedia?.('(pointer:coarse)')

export function drawSurveyGuide(g,ctx,w,h){
  if(g.mission!=='survey')return
  const line=g.state==='run'&&!g.lesson&&!g.impact&&!g.wreck?cue(g):null
  g.lumiTalking=line?.[0]==='LUMI'
  const skip=g.sortie?.active&&g.state==='run'
  if(!line&&!skip)return
  ctx.save()
  ctx.textBaseline='middle'
  ctx.shadowBlur=5
  ctx.shadowColor='#030a10'
  if(skip){
    ctx.textAlign=touch?.matches?'left':'right'
    ctx.font='600 13px '+face
    ctx.fillStyle='#f7f3ea'
    if(touch?.matches)ctx.fillText('▲  건너뛰기',18,38)
    else ctx.fillText('Space  건너뛰기',w-22,h-26)
  }
  if(line){
    const [key,instruction,button,touchInstruction]=line
    const label=touch?.matches&&button?button:key
    const body=touch?.matches&&touchInstruction?touchInstruction:instruction
    const size=Math.max(14,Math.min(19,Math.round(h*.021)))
    const font='600 '+size+'px '+face
    const tag=g.lumiTalking?(size*.82)+'px grid':'700 '+size+'px '+face
    ctx.font=tag
    const lead=ctx.measureText(label).width+size*.76
    ctx.font=font
    const width=lead+ctx.measureText(body).width
    const scale=Math.min(1,(w-32)/width)
    const x=-width*.5
    ctx.translate(w*.5,h*.67)
    ctx.scale(scale,1)
    const shade=ctx.createLinearGradient(x-35,0,-x+35,0)
    shade.addColorStop(0,'#090f1600')
    shade.addColorStop(.13,'#090f16d9')
    shade.addColorStop(.87,'#090f16d9')
    shade.addColorStop(1,'#090f1600')
    ctx.fillStyle=shade
    ctx.fillRect(x-35,-size*1.03,width+70,size*2.06)
    ctx.textAlign='left'
    ctx.fillStyle=line===ambush?'#ff9c66':'#fff8ec'
    ctx.fillText(body,x+lead,0)
    ctx.fillStyle=g.lumiTalking?'#a6edee':'#ffb36c'
    ctx.font=tag
    ctx.fillText(label,x,0)
  }
  ctx.restore()
}
