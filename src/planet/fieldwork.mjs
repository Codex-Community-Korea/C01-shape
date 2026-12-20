import {species} from './fieldguide.mjs'
import {SIZE} from './terrain.mjs'

const position=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z)

// Choose a passable summit or basin on the current terrain. Prefer nearby
// ground if several cells reach the same height.
function relief(ground,home,sign,wrap){
  let score=-Infinity,offset
  for(let i=-39;i<=39;i++)for(let j=-39;j<=39;j++){
    const range=Math.hypot(i,j)
    if(range<9||range>39)continue
    const x=wrap(home.x+i),z=wrap(home.z+j)
    if(ground.slope(x,z)>.28)continue
    const value=sign*ground.height(x,z)-range*.015
    if(value>score){score=value;offset=[i,j]}
  }
  return offset??[0,10]
}

// The landing map uses permanent habitats. The outer world has its own
// survey districts, independent of where animals happen to be standing.
function plan(ground,wrap){
  const districts=ground.districts
  const homeFor=(id,key)=>districts?.find(d=>d.id===id)??species.find(a=>a.key===key)
  const summit=relief(ground,homeFor('basalt','horn'),1,wrap)
  const basin=relief(ground,homeFor('sea','tide'),-1,wrap)
  function site(id,key,record,points){
    const home=homeFor(id,key)
    const steps=points.map(([action,hint,dx=0,dz=0])=>{
      const x=wrap(home.x+dx),z=wrap(home.z+dz)
      return {action,hint,x,z,y:ground.height(x,z)}
    })
    return {id,home,name:home.source??home.name,record,steps}
  }
  return [
    site('lava','whisker','남쪽 출구에서 서쪽으로 보낸 소리가 들린다. 두 통로가 이어져 있다.',[
      ['echo','서쪽 바위에서 음파 보내기',-13,-4],
      ['echo','아치 아래서 반사음 채집',-1.45,-4],
      ['echo','남쪽 출구에서 신호 확인',0,8]
    ]),
    site('polar','frost','녹은 얼음에서 산소 기포가 올라왔다.',[
      ['mine','빙원에서 도보 드릴로 얼음 채취',-7,-13],
      ['hold',districts?'빙원 기준점에서 시료 녹이기':'서리부리 서식지에서 시료 녹이기']
    ]),
    site('sea','tide','분지의 바닥과 해안에 같은 무늬가 남아 있다. 이곳도 바다였다.',[
      ['hold',districts?'해안 기준점에서 높이 측정':'물갈퀴고둥 옆에서 해안 높이 측정'],
      ['hold','분지 바닥의 높이 측정',...basin]
    ]),
    site('basalt','horn','도약하는 순간 신호가 산등성이를 넘었다.',[
      ['hold','능선에서 송신기 교정',...summit],
      ['jump','교정한 자리에서 뛰어올라 송신',...summit]
    ]),
    site('volcano','coal','두 관측선이 만나는 화구 동쪽에서 희미한 전파가 잡힌다.',[
      ['aim','첫 수신 방향 고정'],
      ['aim','북쪽 관측점에서 교차 수신',0,-18]
    ]),
    site('storm','sand','세 번의 측정에서 모래바람이 잦아드는 간격을 찾아냈다.',[
      ['wind','첫 돌풍 측정'],['wind','두 번째 돌풍 측정'],['wind','마지막 돌풍 측정']
    ]),
    site('red','red','황무지에 처음으로 로버가 지나간 길을 그렸다.',[
      ['start','황무지에서 로버 정차 후 주행계 켜기'],
      ['drive','경로를 기록하며 28m 이상 주행'],
      ['stop','제동 후 궤적 확정']
    ])
  ]
}

export function createFieldwork(ground){
  const size=ground.size??SIZE
  const outer=size===1536
  const wrap=v=>v-size*Math.floor(v/size)
  const delta=v=>wrap(v+size/2)-size/2
  const distance=(a,b)=>Math.hypot(delta(a.x-b.x),delta(a.z-b.z))
  const sites=plan(ground,wrap)
  const counts=new Map()
  const discovered=new Set()
  const seen=id=>discovered.has(id)
  // Restoring the map or resuming Y preserves the drawing, but it does not
  // rejoin an old drive. Older hosts only supply trail and recording.
  function recordedFrom(frame,home){
    const {trail,active}=frame.survey
    if(active===false||!Array.isArray(trail))return false
    let next=frame
    for(let i=trail.length-1;i>=0;i--){
      const p=trail[i]
      if(!position(p)||!p.rover||p.air||p.grounded===false)break
      const span=distance(p,next)
      if(span>(outer?12:5)||Math.abs(p.y-next.y)>4)break
      if(trail.length-i>=6&&distance(p,home)<6)return true
      if(p.start)break
      next=p
    }
    return false
  }
  function visit(p){
    if(!position(p))return null
    for(const {id,home,name} of sites){
      if(seen(id)||distance(home,p)>46)continue
      discovered.add(id)
      return name
    }
    return null
  }
  let focus,elapsed,held,retry
  function clear(){
    focus=null
    elapsed=held=retry=0
  }
  function reset(saved){
    clear()
    discovered.clear()
    const valid=saved?.v===1&&saved.seed===ground.seed&&saved.size===size
    const known=valid&&Array.isArray(saved.discovered)?saved.discovered:[]
    for(const site of sites){
      const n=valid?saved.progress?.[site.id]:0
      const steps=Number.isInteger(n)&&n>=0&&n<=site.steps.length?n:0
      counts.set(site.id,steps)
      if(!outer||steps>0||known.includes(site.id))discovered.add(site.id)
    }
  }
  function save(){
    const data={v:1,size,seed:ground.seed,progress:Object.fromEntries(counts)}
    if(outer)data.discovered=[...discovered]
    return data
  }
  function targets(){
    const pending=[]
    for(const {id,name,steps} of sites){
      const i=counts.get(id)
      if(seen(id)&&i<steps.length)pending.push({id,name,step:i+1,total:steps.length,...steps[i]})
    }
    return pending
  }
  // Rebuild the log from validated completion counts. A save need not
  // contain a separate copy of the text or a list of undiscovered sites.
  function records(){
    return sites.filter(s=>counts.get(s.id)===s.steps.length)
      .map(({id,name,record})=>({id,name,record}))
  }
  // Host maps pressed (edge) and held (level) to the field action. Pass
  // rig.heading in radians and survey.state. minedIce is the actual foot
  // deposit, either just harvested or already depleted on this save.
  function update(frame,dt){
    const out={target:null,hint:'',advanced:false,reward:null,archive:false,startRecording:false,meter:0,window:null}
    if(!frame||!Number.isFinite(dt)||dt<=0||![frame.x,frame.y,frame.z].every(Number.isFinite)){
      held=0
      return out
    }
    let range=Infinity
    for(const point of targets()){
      if(frame.siteId!=null&&point.id!==frame.siteId)continue
      const d=distance(point,frame)
      if(frame.riding&&point.id==='red'&&point.step>1&&d<64){
        range=d;out.target=point
        break
      }
      if(d<range){range=d;out.target=point}
    }
    const t=out.target
    if(!t){clear();return out}
    const site=sites.find(s=>s.id===t.id)
    const hint=message=>{out.hint=message;return out}
    const radius=distance(site.home,frame)
    if(radius>=64){clear();return hint(outer?'조사 지역에 접근하세요.':'서식지에 접근하세요.')}
    if(focus!==t.id){clear();focus=t.id}
    elapsed+=dt
    const inZone=range<=5&&Math.abs(t.y-frame.y)<4
    const speed=Math.abs(frame.speed)
    const drive=t.id==='red'
    if(drive!==!!frame.riding){
      held=0
      return hint(drive?'로버에 탑승하세요.':'로버에서 내려 조사하세요.')
    }
    if(drive&&(frame.grounded===false||!Number.isFinite(frame.speed)))return hint('로버를 지면에 정차하세요.')
    if(!inZone&&t.action!=='mine'&&!(drive&&t.step>1)){
      held=0
      return hint(t.hint+' · '+Math.ceil(range)+'m')
    }
    switch(t.action){
      case 'echo':
        if(!frame.pressed)return hint(t.hint)
        break
      case 'mine': {
        const ice=frame.minedIce
        if(!position(ice)||ice.kind!=null&&ice.kind!=='ice'||frame.grounded===false||
          distance(ice,site.home)>46||distance(ice,frame)>8)return hint(t.hint)
        break
      }
      case 'aim':
      case 'hold': {
        const aiming=t.action==='aim'
        if(aiming){
          const dx=delta(site.home.x+25-frame.x),dz=delta(site.home.z-23-frame.z)
          const turn=Math.atan2(dx,-dz)-frame.yaw
          out.turn=Math.atan2(Math.sin(turn),Math.cos(turn))
          if(!(Math.abs(out.turn)<.22-1e-12)){
            held=0
            return hint(Number.isFinite(out.turn)?(out.turn<0?'왼쪽 ':'오른쪽 ')+Math.ceil(Math.abs(out.turn)*180/Math.PI)+'° 회전':'분화구를 향하세요.')
          }
        }else if(!frame.grounded||!(speed<.85)){
          held=0
          return hint('지면에 멈춰 서세요.')
        }
        const duration=aiming?1.15:1.25
        held=frame.held?held+dt:0
        out.meter=Math.min(1,held/duration)
        if(held+1e-9<duration)return hint(t.hint+' · 길게 누르기')
        out.meter=1
        break
      }
      case 'jump':
        if(!frame.pressed||frame.grounded!==false||frame.y<t.y+.75)return hint(t.hint)
        break
      case 'wind': {
        const center=[.24,.72,.47][t.step-1]
        const rate=2.15+.38*(t.step-1)
        out.meter=Math.sin(elapsed*rate/2)**2
        out.window={min:center-.145,max:center+.145}
        if(!frame.pressed)return hint(elapsed<retry?'다시 시도하세요.':t.hint+' · 밝은 구간에 누르기')
        if(out.meter<out.window.min||out.meter>out.window.max){
          retry=elapsed+.4
          return hint('돌풍을 놓쳤습니다. 다음 구간에 누르세요.')
        }
        break
      }
      case 'start':
        if(!(speed<1)||!frame.pressed)return hint(t.hint)
        out.startRecording=!frame.survey?.recording
        break
      case 'drive':
        out.meter=Math.min(1,radius/28)
        if(!frame.survey?.recording)return hint('Y로 주행 기록을 켜세요.')
        if(!recordedFrom(frame,site.home))return hint('기준점을 지나며 경로를 기록하세요.')
        if(radius<28)return hint(Math.floor(radius)+' / 28 m')
        if(!(speed*3.6>=15))return hint('시속 15km 이상으로 가속하세요.')
        break
      case 'stop':
        if(!frame.survey?.recording)return hint('Y로 주행 기록을 켜세요.')
        if(!(speed<1)||!frame.pressed)return hint(t.hint)
        break
      default:return out
    }

    clear()
    counts.set(t.id,t.step)
    out.advanced=true
    if(t.step===t.total){
      out.reward={id:t.id,record:site.record}
      out.archive=sites.every(s=>counts.get(s.id)===s.steps.length)
      return hint(site.record)
    }
    return hint(site.steps[t.step].hint)
  }
  reset()
  return {reset,save,targets,update,visit,seen,records}
}
