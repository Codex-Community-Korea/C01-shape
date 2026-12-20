import {delta,distance} from '../planet/terrain.mjs'
import {damageUtility} from './terra-utilities.mjs'

// Clear, level sites outside the ramp, roads, future housing and tree plots.
const events={
  storm:{title:'동쪽 모래폭풍',x:165,z:134,duration:26,ready:6,label:'방풍막 전개',reward:{stockWater:2}},
  meteor:{title:'운석우',x:136,z:156,duration:24,ready:4,label:'운석 요격',reward:{glass:3}},
  supply:{title:'궤도 보급품',x:141,z:158,duration:40,ready:6,label:'보급품 회수',reach:2.8,reward:{food:3,glass:3,wood:2}},
  geyser:{title:'간헐천 대분출',x:138,z:163,duration:32,ready:4,label:'간헐천 채수',reach:3,reward:{stockWater:4}},
  vortex:{title:'먼지 회오리',x:162,z:143,duration:30,ready:4,label:'회오리 표본 채집',reach:3,reward:{glass:2,wood:2}},
  herd:{title:'젤리 무리',x:153,z:128,duration:55,ready:2,label:'젤리 쓰다듬기',reach:2.4,reward:{stockWater:3,glass:3,food:2}}
}
const kinds=Object.keys(events),names={food:'식량',stockWater:'물',glass:'유리',wood:'목재'}
const impact=18,delay=20,epsilon=1e-8
const cycle=kinds.length*61
// The rehearsal adds a refinery and a dome at the two ordinary event origins.
const alternate={vortex:{...events.vortex,x:163,z:146.5},herd:{...events.herd,x:159,z:120}}
const siteOf=a=>a.camp?alternate[a.kind]:events[a.kind]
const admin=s=>Number.isInteger(s.checkpoint)&&s.checkpoint>=1&&s.checkpoint<=5
const seconds=n=>Math.max(0,Math.ceil(n-epsilon))
const timer=(v,max,initial=0)=>Number.isFinite(v)&&v>=0?Math.min(max,v):initial
const stock=n=>Number.isSafeInteger(n)&&n>=0?Math.min(99,n):0

function pets(mask){
  let total=0
  for(let i=0;i<6;i++)if(mask&(1<<i))total++
  return total
}

// Six stable IDs in two columns. The same clock drives the meshes, the HUD
// target and petting range, including the first frame after a reload.
export function herdPoint(event,i){
  const x=event.groupX??(event.camp?alternate.herd.x:events.herd.x)
  const z=event.groupZ??(event.camp?alternate.herd.z:events.herd.z)
  const t=timer(event.age,events.herd.duration)
  const compact=x===alternate.herd.x
  const dx=(i%2?1:-1)*1.38+.13*Math.sin(t*.35)+.06*Math.sin(t*.56+i)
  const dz=(Math.floor(i/2)-1)*2.66+(t/events.herd.duration-.62)*2+.08*Math.sin(i*2+t*.65)
  return {x:x+(compact?.8*dx:dx+.42),z:z+(compact?.72*dz:dz)}
}

function target(a,c){
  if(a.kind!=='herd'||a.countered)return siteOf(a)
  let closest,range=Infinity
  for(let i=0;i<6;i++){
    if(a.greeted&(1<<i))continue
    const point=herdPoint(a,i)
    const d=c.pilot?distance(point,c.pilot):0
    if(!closest||d<range){closest={...point,i};range=d}
  }
  return closest??siteOf(a)
}

export function restoreEvents(s,stored){
  const a=stored?.active
  const valid=(s.seeded||admin(s))&&kinds.includes(a?.kind)&&Number.isFinite(a.age)&&
    a.age>=0&&a.age<events[a.kind].duration
  s.events={
    wait:timer(stored?.wait,130,35),
    index:Number.isSafeInteger(stored?.index)&&stored.index>=0?stored.index%cycle:0,
    cooldown:admin(s)?0:timer(stored?.cooldown,delay),
    active:valid?{kind:a.kind,age:a.age,countered:a.countered===true,launched:a.launched===true}:null
  }
  if(valid){
    const active=s.events.active
    if(a.camp===true&&alternate[a.kind])active.camp=true
    if(a.kind==='herd'){
      active.greeted=Number.isInteger(a.greeted)&&a.greeted>=0&&a.greeted<=63?a.greeted:0
      if(pets(active.greeted)>=3)active.countered=true
    }
    if(a.kind==='vortex'&&active.launched)active.spin=timer(a.spin,1.65)
  }
  return s.events
}

function start(state,kind,context){
  // The next start is 70–130 s from this one. Saving the interval keeps a
  // reload from rerolling the next event or advancing it while the tab is idle.
  state.index=(state.index+1)%cycle
  state.wait=70+(state.index*37)%61-events[kind].duration
  state.cooldown=0
  state.active={kind,age:0,countered:false,launched:false}
  const stage=context.stage??context.test
  if(kind==='herd')state.active.greeted=0
  if(kind==='vortex'&&(stage==='upgrade'||stage==='escape')||
     kind==='herd'&&stage==='escape')state.active.camp=true
}

function onFoot(c,site){
  const p=c.pilot
  if(c.phase!=='walking'||c.riding||c.director||!p?.grounded)return false
  const floor=c.ground?.height?.(site.x,site.z)
  return !Number.isFinite(floor)||Math.abs(p.y-floor)<=5
}

function drain(e,amount){
  // Never empty the emergency reserve or create charge in an empty battery.
  if(e.reserve>20)e.reserve=Math.max(20,e.reserve-amount)
}

function lift(a,c,site,dt,notify){
  const p=c.pilot,vortex=a.kind==='vortex'
  if(c.busy||c.shotTime||c.firstBreath||c.riding||c.director||c.phase!=='walking'||!p)return
  const r=distance(p,site)
  if(!a.launched){
    if(!onFoot(c,site)||!(r<=(vortex?2.2:1.5)))return
    // Boarding integrates gravity and ground contact. A pilot can steer out
    // of the rotating core at any time using normal movement.
    a.launched=true
    p.grounded=false
    p.vy=Math.sqrt(2*9.2*(vortex?7.8:14.3))
    if(vortex)a.spin=1.65
    notify(vortex?'회오리 상승 · 정점에서 추진팩으로 날아가세요.':'간헐천 상승 · 공중에서 이동해 착지 지점을 고르세요.')
  }else if(vortex&&a.spin>0){
    if(p.grounded||!(r<=2.2)){a.spin=0;return}
    const step=Math.min(dt,a.spin)
    const turn=step*(a.spin-step/2)/1.65
    const angle=Math.atan2(p.z-site.z,p.x-site.x)+turn*4.6
    const radius=.78+(r-.78)*Math.exp(-3*turn)
    p.x=site.x+Math.cos(angle)*radius
    p.z=site.z+Math.sin(angle)*radius
    a.spin-=step
  }
}

function advance(e,a,dt,c,notify){
  const site=siteOf(a),before=a.age
  a.age+=dt
  const passed=t=>before<t&&a.age>=t-epsilon
  if(passed(site.ready)){
    a.age=Math.max(a.age,site.ready)
    if(!a.countered)notify({
      storm:'모래가 발전판을 덮습니다. B에서 방풍막을 펼치세요.',
      meteor:'충돌까지 14초 · B에서 운석을 요격하세요.',
      supply:'보급품 착지 · 141 E / 158 S에 다가가 B로 회수하세요.',
      geyser:'간헐천 분출 · 138 E / 163 S에서 솟구치는 물을 타 보세요.',
      vortex:'먼지 회오리 · 중심에서 도약하거나 가장자리에서 표본을 채집하세요.',
      herd:'젤리 무리 · 서로 다른 세 마리에게 다가가 B로 쓰다듬으세요.'
    }[a.kind])
  }
  if(a.kind==='storm'&&!a.countered){
    drain(e,1.6*Math.max(0,a.age-Math.max(before,site.ready)))
  }
  if(a.kind==='meteor'&&passed(impact)){
    a.age=Math.max(a.age,impact)
    if(!a.countered){
      drain(e,12)
      if(!damageUtility(e,'meteor',notify))notify('운석 충돌 · 비상 전력으로 기지 시설을 보호했습니다.')
    }
  }
  if((a.kind==='geyser'||a.kind==='vortex')&&a.age>=site.ready&&a.age<site.duration)
    lift(a,c,site,dt,notify)
}

export function stepEvents(e,dt,context={},notify=()=>{}){
  const s=e.terra
  if(!s||(!s.seeded&&!admin(s))||context.paused||!Number.isFinite(dt)||dt<=0)return
  const state=s.events??restoreEvents(s)
  // No offline simulation. Bound catch-up even if a clock jumps wildly.
  let left=Math.min(dt,600)
  while(left>0){
    if(!state.active){
      if(admin(s))return
      const quiet=Math.min(left,state.wait)
      state.cooldown=state.cooldown<=quiet+epsilon?0:state.cooldown-quiet
      state.wait-=quiet
      left-=quiet
      if(state.wait>epsilon)return
      const kind=kinds[state.index%kinds.length]
      start(state,kind,context)
      notify(events[kind].title+' · B에서 대응 방법을 확인하세요.')
    }
    const a=state.active,site=events[a.kind]
    const tick=Math.min(site.duration-a.age,left)
    advance(e,a,tick,context,notify)
    if(a.age<site.duration-epsilon)return
    if(a.kind==='storm'&&!a.countered)damageUtility(e,'storm',notify)
    state.active=null
    state.cooldown=admin(s)?0:delay
    left-=tick
  }
}

function location(p,site){
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z))return site.x+' E / '+site.z+' S'
  const x=delta(site.x-p.x),z=delta(site.z-p.z)
  const ns=Math.abs(z)<.42*Math.abs(x)?'':z<0?'북':'남'
  const ew=Math.abs(x)<.42*Math.abs(z)?'':x<0?'서':'동'
  const d=Math.hypot(x,z)
  return ns+ew+'쪽 '+(d<10?Math.ceil(d*10-epsilon)/10:Math.ceil(d))+' m'
}

// The modal and the transaction check the same current position, time and stock.
function command(e,a,c,point=target(a,c)){
  const site=siteOf(a),direct=!!site.reach
  const cost=!direct&&e.unlimited!==true?1:0
  const id='base-event-'+a.kind
  const blocked=error=>({id,label:site.label,detail:error,disabled:true,error})
  if(a.countered)return blocked(site.label+' 완료')
  if(a.kind==='meteor'&&a.age>=impact)return blocked('요격 시간 종료')
  if(a.kind!=='storm'&&a.age<site.ready){
    const verb={meteor:'요격 가능',supply:'착지',geyser:'분출',vortex:'회오리 형성',herd:'무리 도착'}[a.kind]
    return blocked(seconds(site.ready-a.age)+'초 후 '+verb)
  }
  if(direct){
    if(!onFoot(c,point))return blocked('내려서 지면에 서세요.')
    if(!(distance(c.pilot,point)<=site.reach+epsilon))return blocked(location(c.pilot,point)+' · '+site.reach+' m 안으로 이동')
  }
  if(a.kind==='herd'&&pets(a.greeted)<2)
    return {id,label:site.label,detail:'젤리 '+(point.i+1)+' · '+pets(a.greeted)+' / 3',cost:0,gains:[]}
  if(cost&&stock(e.terra.food)<cost)return blocked('식량 1개 필요')
  const gains=Object.entries(site.reward).map(([key,n])=>[key,Math.min(n,99-stock(e.terra[key]))]).filter(([,n])=>n)
  if(direct&&!gains.length)return blocked('보관함이 가득 찼습니다.')
  const detail=gains.map(([key,n])=>names[key]+' +'+n).join(' · ')||'기지 전력 보호'
  return {id,label:site.label,detail:(cost?'식량 1 → ':'')+detail,cost,gains}
}

export function eventState(e,context={}){
  const a=e.terra?.events?.active
  if(!a)return null
  const {kind,age,countered,launched}=a,site=siteOf(a)
  const {duration,title,ready}=site,point=target(a,context)
  const action=command(e,a,context,point)
  let hint=action.error||'B · '+action.label+'　'+action.detail
  if(!action.disabled&&kind==='storm')hint=age<6?'B 방풍막 · '+seconds(6-age)+'초 뒤 축전지 소모':'B 방풍막 · 축전지 소모 중'
  if(!action.disabled&&kind==='meteor')hint='B 요격 · 충돌까지 '+seconds(impact-age)+'초'
  const result={kind,x:point.x,z:point.z,age,duration,ready,phase:age/duration,countered,launched,title,hint,
    seconds:seconds(duration-age),blocked:action.error}
  if(kind==='herd')Object.assign(result,{groupX:site.x,groupZ:site.z,greeted:a.greeted,pets:pets(a.greeted)})
  return result
}

export function eventActions(e,context={}){
  const a=e.terra?.events?.active
  if(!a)return []
  const {cost,gains,...action}=command(e,a,context)
  return [action]
}

export function actEvent(e,action,context={}){
  const s=e.terra
  const fail=message=>({ok:false,changed:false,message})
  if(!s||(!s.seeded&&!admin(s)))return fail('먼저 생명 파종기를 설치하세요.')
  const a=s.events?.active
  const kind=kinds.find(k=>action==='base-event-start-'+k)
  if(kind){
    if(a)return fail('진행 중인 사건이 끝나면 시작하세요.')
    if(!admin(s)&&s.events?.cooldown>epsilon)return fail(seconds(s.events.cooldown)+'초 뒤에 다시 요청하세요.')
    start(s.events??restoreEvents(s),kind,context)
    return {ok:true,changed:true,message:events[kind].title+' 시작 · B에서 대응하세요.'}
  }
  if(!a||action!=='base-event-'+a.kind)return fail('현재 진행 중인 사건을 확인하세요.')
  const point=target(a,context),cmd=command(e,a,context,point)
  if(cmd.disabled)return fail(cmd.error)
  if(a.kind==='herd'){
    a.greeted|=1<<point.i
    const count=pets(a.greeted)
    if(count<3)return {ok:true,changed:true,message:'젤리가 반갑게 인사합니다. '+count+' / 3 · 다음 젤리에게 다가가세요.'}
  }
  if(cmd.cost)s.food-=cmd.cost
  for(const [key,n] of cmd.gains)s[key]=stock(s[key])+n
  a.countered=true
  return {ok:true,changed:true,message:cmd.label+' 완료 · '+cmd.detail}
}
