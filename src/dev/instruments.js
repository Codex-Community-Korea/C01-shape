// All positions are in HUD canvas units, independent of renderer pixel ratio.
const ice = '#91ebff', white = '#f4faff', muted = '#bdd0df', amber = '#ffbd76'
const pad = value => String(value).padStart(2,'0')
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v))

export function instrumentLayout(w,h,touch) {
  const safe = globalThis.__sfLab?.safeArea
  const scale = w/(globalThis.innerWidth||w)
  const left = Math.max(0,safe?.left||0)*scale
  const right = w-Math.max(0,safe?.right||0)*scale
  const small = right-left<720 || h<520
  const edge = small ? 10 : 17
  const x = left+edge
  const width = Math.min(small?186:228,right-x-edge)
  const top = w-x<475 ? 56 : edge
  const head = small?58:68, lower = small?76:90
  const y = h-lower-(touch?(w<610?113:80):edge)
  const slot = x+width+10, end = right-edge
  const stacked = end-slot<212
  const begin = stacked ? x : slot
  const room = Math.max(0,end-begin)
  const span = Math.min(room,room>=360&&w>=716?360:210)
  const center = clamp(w/2,begin+span/2,end-span/2)
  // The stock control strip has three intrinsic widths (121, 314, 504).
  const keys = room>=520?w:room>=330?Math.min(999,w):Math.min(715,w)
  const half = keys>=1000?258:keys>=716?164:65
  return {small,x,width,top,head,y,lower,end,stacked,span,center,keys,
    keyX:clamp(w/2,begin+half,end-half), keyY:stacked?y-24:h-edge-16}
}

// Only move the text strip. Hazard brackets and the reticle stay in camera space.
export function noticePosition(layout,w,y,width) {
  if (!layout) return [w/2,y]
  const {x,end,top,head} = layout
  const after = x+layout.width+8
  const below = y-20>top+head+36
  const alongside = end-after>=width
  if (!below&&!alongside) y = top+head+58
  const left = below||!alongside?x:after
  return [clamp(w/2,left+width/2,end-width/2),y]
}

function timeString(seconds) {
  const ticks = Math.round(Math.max(0,seconds)*100)
  return pad(Math.floor(ticks/6000))+':'+pad(Math.floor(ticks/100)%60)+'.'+pad(ticks%100)
}

export function drawInstruments(g,c,w,h,touch,course,mode,hint,limit) {
  const layout = instrumentLayout(w,h,touch)
  const {x,width,small,top,head,y,lower} = layout
  if (width<96) return layout
  const inset = small?10:13, left = x+inset, right = x+width-inset, lane = right-left
  const manual = globalThis.__sfLab.v.manual===true
  const timed = !manual && g.trial && !g.story
  const clock = timed ? limit-g.time-g.penalty : g.time+(g.story?0:g.penalty)
  const warn = timed && clock<8
  const label = small?12:14
  c.save()
  c.shadowBlur = 0
  c.textBaseline = 'middle'
  function print(str,px,py,size,tone,align,space,display=false) {
    c.font = display ? size+'px grid, sans-serif' : '600 '+size+'px Pretendard, "Malgun Gothic", sans-serif'
    c.textAlign = align
    c.fillStyle = tone
    c.fillText(str,px,py,space)
  }
  function plate(py,height) {
    c.beginPath()
    c.roundRect(x+.5,py+.5,width-1,height-1,12)
    c.fillStyle = '#071320e8'
    c.fill()
    c.strokeStyle = '#c4ebff42'
    c.lineWidth = 1
    c.stroke()
  }
  if (g.lesson) {
    plate(top,31)
    print('SIM   /   '+course,left,top+16,14,amber,'left',lane)
  } else {
    const chase = g.pursuit?.active
    const progress = chase?'추적':g.free?'도킹':g.story?'응급 키트 '+Math.min(3,g.pass)+' / 3':
      '통과 '+pad(g.pass)+' / '+pad(g.gates.length)
    plate(top,head)
    const row = top+(small?15:18), baseline = top+(small?39:46)
    print(course,left,row,label,ice,'left',lane*.44)
    print(progress,right,row,label,white,'right',lane*.54)
    const mission = chase?'KEPLER':g.free?'MERIDIAN 07':timeString(clock)
    const shield = g.story && g.protection>0
    const state = g.story ? shield ? manual?'방어막 가동':'방어막 '+Math.ceil(g.protection)+'초' : '방어막 해제' :
      timed?'남은 시간':g.free?'':g.penalty?'벌점 포함':'비행 기록'
    print(mission,left,baseline,small?27:33,warn?amber:white,'left',state?lane*.60:lane,true)
    if (state) print(state,right,baseline,label,warn||g.story&&(!shield||!manual&&g.protection<=5)?amber:muted,'right',lane*.39)
  }

  plate(y,lower)
  const speed = g.speed<10?g.speed.toFixed(1):String(Math.round(g.speed))
  const speedWidth = small?49:64, mid = y+(small?22:26)
  print(speed,left+speedWidth,mid,small?35:43,white,'right',speedWidth,true)
  print('m/s',left+speedWidth+2,mid+5,label,muted,'left',27)
  const detail = g.precision?'정밀 모드':g.lesson?'조종 연습':g.trial?.stock?'대기권 상승':
    g.story?'대기권 진입':'제동 '+Math.ceil(g.stopDist)+' m'
  const state = g.brake?'제동':g.reverse?'후진':g.boost?'가속 중':mode
  const assist = !manual&&!small&&!g.minimal&&!g.lesson ? (g.assist?' · 보정 ON':' · 보정 OFF') : ''
  const side = lane-speedWidth-32
  print(state+assist,right,mid-7,label,g.brake||g.boost?amber:ice,'right',side)
  print(detail,right,mid+10,label-1,muted,'right',side)
  const offline = g.damage?.engine>=.75 || g.overheat || g.repair>0
  const fuel = clamp(g.fuel,0,1)
  const pct = fuel===1 ? 100 : Math.min(99,Math.round(fuel*100))
  const status = offline?'사용 불가':hint?.startsWith('충전 중')?'충전 중':hint||''
  const tone = offline?'#ff917b':g.boostLock||g.boost||g.boostCooldown>0?amber:ice
  const track = y+lower-(small?15:19), readout = track-(small?12:14)
  print('부스트',left,readout,label,white,'left',lane*.24)
  if (status) print(status,(left+right)/2,readout,label-1,tone,'center',lane*.52)
  print(pct+'%',right,readout,label,tone,'right',lane*.23)
  const depth = small?6:8
  c.fillStyle='#3c5062';c.fillRect(left,track,lane,depth)
  c.fillStyle=tone;c.fillRect(left,track,lane*fuel,depth)
  for(let i=1;i<4;i++){
    c.fillStyle='#071320aa';c.fillRect(left+lane*i/4-.8,track,1.6,depth)
  }
  c.restore()
  return layout
}
