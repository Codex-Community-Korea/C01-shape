import { createDockStation } from '../pilot/dock-station.mjs'
import { flightTick, stepFlight } from '../pilot/flight.mjs'
import { applyFrame } from '../pilot/kite-fit.mjs'
import './docking.css'

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
const degrees=r=>Math.round(Math.abs(r)*180/Math.PI)+'°'
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const ease=t=>t*t*(3-2*t)
// Either wing can meet either of the two opposing alignment lights.
const rollGap=a=>a-Math.PI*Math.round(a/Math.PI)

// Local metres, measured from the coupling face. Keep the hollow spans
// between the moving ribs and the fixed solar arrays open to free flight.
function structure(x,y,z,t,pad) {
  if(z>1+pad || z < -57-pad) return ''
  const r=Math.hypot(x,y), ax=Math.abs(x), ay=Math.abs(y)
  const between=(v,a,b)=>v>=a-pad && v<=b+pad
  if(between(r,12,20) && between(z,-14,1)) return '접속구 테두리'
  if(between(r,12,21.6) && between(z,-56.5,-14)) return '중앙 구조물'
  if(between(r,70.8,85.3) && between(z,-38.4,-25)) return '거주 구역'
  if(between(r,19,72) && between(z,-35.6,-28.9)) {
    const angle=Math.atan2(y,x)-(.22-.042*t)
    const nearest=Math.round(angle*4/Math.PI)*Math.PI/4
    if(Math.abs(Math.sin(angle-nearest))*r<=5.16+pad) return '회전 지지대'
  }
  if(between(ax,98.4,204.9) && ay<=23.2+pad && between(z,-53,-50)) return '태양 전지판'
  if(between(ax,18,204) && ay<=2.15+pad && between(z,-54.5,-49)) return '전지판 지지대'
  if(between(z,-50.8,-47.2)) {
    if(ax<=1.65+pad && between(ay,19,147)) return '통신 안테나'
    for(let i=0;i<4;i++) if(Math.abs(ay-105-8*i)<=.9+pad && ax<=14-2*i+pad) return '통신 안테나'
  }
  return ''
}

function instruments(hud) {
  const root=document.createElement('div')
  root.className='dock-instruments'
  root.innerHTML=`
    <div class="dock-vector">
      <div class="dock-label">MERIDIAN <b>07</b></div>
      <div class="dock-range"><strong data-distance></strong> m</div>
      <div class="dock-check"><span>중심</span><b data-axis></b></div>
      <div class="dock-check"><span>기수</span><b data-nose></b></div>
      <div class="dock-check"><span>속도</span><b data-speed></b></div>
      <div class="dock-check"><span>접근</span><b data-depth></b></div>
    </div>
    <div class="dock-attitude">
      <div class="dock-scope" aria-hidden="true">
        <i class="dock-cross"></i><i class="dock-seat"></i>
        <i class="dock-target"></i><i class="dock-wing"></i><i class="dock-dot"></i>
      </div>
      <b data-angle></b>
    </div>
    <div class="dock-command"><strong data-guide role="status"></strong><span data-keys></span></div>`
  hud.append(root)
  const field=name=>root.querySelector('[data-'+name+']')
  const distance=field('distance'),guide=field('guide'),keys=field('keys'),angle=field('angle')
  const rows=['axis','nose','speed','depth'].map(field)
  const text=(el,s)=>{ if(el.textContent!==s) el.textContent=s }
  function check(i,value,ok) {
    text(rows[i],value)
    rows[i].parentElement.classList.toggle('is-ready',ok)
  }
  function draw(d,port,ship,prompt,detail) {
    text(distance,d.distance.toFixed(d.distance<100?1:0))
    check(0,d.range.toFixed(1)+' / 6 m',d.centered)
    check(1,degrees(d.heading)+' / 15°',d.facing)
    check(2,d.speed.toFixed(1)+' / 9 m/s',d.slow)
    check(3,d.depth.toFixed(1)+' / 12 m',d.inPort)
    const roll=document.body.classList.contains('touch')?['좌롤','우롤']:['Q','E']
    text(angle,d.aligned?'날개 정렬 완료':'날개 '+degrees(d.bankError)+' · '+roll[Number(d.bankError>0)])
    text(guide,prompt)
    text(keys,detail)
    root.dataset.phase=d.phase
    root.classList.toggle('dock-alert',d.braking || d.phase==='retry')
    root.classList.toggle('dock-aligned',d.aligned)
    // CSS rotates clockwise, unlike the station's right-handed Z axis.
    root.style.setProperty('--dock-target',-port.roll+'rad')
    root.style.setProperty('--dock-wing',-ship.bank+'rad')
    const scale=40/Math.max(12,d.range)
    root.style.setProperty('--dock-x',50+(ship.x-port.x)*scale+'%')
    root.style.setProperty('--dock-y',50-(ship.y-port.y)*scale+'%')
  }
  return {draw,dispose:()=>root.remove()}
}

export function createMode(ctx) {
  const {scene,ship,hud}=ctx
  const station=createDockStation(scene), port=station.port, panel=instruments(hud)
  applyFrame(ship,'standard')
  let phase='approach', elapsed=0, contacts=0, carry=0, vertical=0
  let roll=ship.bank, turnBank=0, motion, hit='', disposed=false

  function snapshot() {
    const range=Math.hypot(ship.x-port.x,ship.y-port.y), depth=ship.z-port.z
    const heading=wrap(ship.bearing), bankError=rollGap(port.roll-ship.bank)
    const speed=Math.hypot(ship.speed,vertical)
    const closing=ship.speed*Math.cos(ship.course)
    const stop=ship.stopDist ?? ship.speed**2/(2*(108+.71*ship.stability))
    const braking=phase==='approach' && closing>0 && speed>9 && depth>0 && depth<stop+.48*closing+12
    return {phase,docked:phase==='docked',elapsed,contacts,depth,range,speed,closing,heading,
      distance:Math.hypot(range,depth),bankError,braking,centered:range<=6,slow:speed<=9,
      inPort:depth>=-1 && depth<=12,aligned:Math.abs(bankError)<.26,facing:Math.abs(heading)<Math.PI/12}
  }
  function stop() {
    ship.speed=vertical=ship.stopDist=0
    ship.boosting=false
    ship.course=ship.bearing
  }
  function transfer(success,reason='') {
    stop()
    hit=reason
    phase=success?'capture':'retry'
    if(!success) contacts++
    motion={age:0,x:ship.x,y:ship.y,z:ship.z,bearing:ship.bearing,bank:ship.bank,
      side:Math.round((ship.bank-port.roll)/Math.PI)*Math.PI}
  }
  function animate(dt) {
    const m=motion
    m.age+=dt
    if(phase==='retry') {
      // A failed approach pushes the pilot back into open space. The
      // coupling cannot latch just because the collision stopped the ship.
      const u=Math.min(1,m.age/1.65)
      ship.z=m.z+(port.z+42-m.z)*(1-(1-u)**2)
      if(u===1) {
        phase='approach'
        roll=ship.bank
        turnBank=0
      }
      return
    }
    const u=ease(Math.min(1,m.age/1.15))
    ship.x=m.x+(port.x-m.x)*u
    ship.y=m.y+(port.y-m.y)*u
    ship.z=m.z+(port.z+1-m.z)*u
    ship.course=ship.bearing=m.bearing*(1-u)
    ship.bank=m.bank+(port.roll+m.side-m.bank)*u
    if(u===1) phase='docked'
  }
  function fly(input,time) {
    const dt=flightTick
    const trim=input.precision, lift=Number(!!input.up)-Number(!!input.down)
    const steering=(input.x||0)*(trim?.28:1)
    const gap=ship.z-port.z
    // G straightens the nose on final instead of swinging it around as the
    // pilot crosses the docking plane. Manual flight remains available.
    const target=input.align ? {x:port.x,z:ship.z-Math.max(26,gap)} : null
    const desired=lift ? lift*(trim?2:14) : input.align ? clamp((port.y-ship.y)*2,-14,14) : 0
    vertical+=(desired-vertical)*(1-Math.exp(-9*dt))
    ship.y+=vertical*dt
    ship.bank=turnBank
    stepFlight(ship,{...input,x:steering,fire:false},dt,target)
    turnBank=ship.bank
    roll=wrap(roll+(input.roll||0)*(trim?.52:1.95)*dt)
    ship.bank=roll+turnBank
    elapsed+=dt
    const d=snapshot()
    if(d.inPort && d.centered && d.facing && d.aligned && d.slow) {
      transfer(true)
      return
    }
    if(d.range<=20 && gap>=1 && d.depth<=1) {
      transfer(false,!d.slow?'과속':!d.centered?'중심 이탈':!d.facing?'기수 불일치':'날개 불일치')
      return
    }
    const part=structure(ship.x-port.x,ship.y-port.y,d.depth,time,ship.hitRadius)
    if(part) transfer(false,part+' 접촉')
  }
  function draw() {
    const d=snapshot()
    let prompt, detail='A/D 선회　Space/Z 상하 이동　X 후진　R 다시 시작'
    if(d.docked) {
      prompt='07번 접속구 도킹 완료'
      detail='비행 '+elapsed.toFixed(2)+'초　재접근 '+contacts+'회　R 다시 비행'
    } else if(phase==='capture') {
      prompt='접속 장치 고정 중'
      detail='추진기 정지'
    } else if(phase==='retry') {
      prompt=hit+' · 재접근 중'
      detail='W를 놓고 T를 누른 채 천천히 접근하세요'
    } else if(d.depth < -1) {
      prompt='접속구 뒷면 · 정면에서 다시 접근하세요'
      detail='X 후진　R 출발 지점으로'
    } else if(d.braking) {
      prompt='S　지금 제동하세요'
      detail='접속 속도 9 m/s 이하　T + W 저속 접근'
    } else if(!d.centered || !d.facing) {
      prompt=d.depth<22 && !d.centered?'X　뒤로 물러나 중심을 맞추세요':'G　접속구 쪽으로 기수를 맞추세요'
    } else if(d.depth>185) {
      prompt='W　정거장으로 접근하세요'
    } else {
      prompt=d.aligned?'T + W　천천히 접근하세요':(d.bankError>0?'E':'Q')+'　날개를 주황색 유도등에 맞추세요'
      detail='T + W 저속 접근　S 제동　Q/E 롤　X 후진'
    }
    if(document.body.classList.contains('touch')){
      if(phase==='retry')detail='가속을 놓고 정밀 접근을 누르세요'
      if(phase==='approach'){
        if(d.depth< -1)prompt='후진해 접속구 정면으로 돌아오세요'
        else if(d.braking)prompt='지금 제동하세요'
        else if(!d.centered||!d.facing)prompt=d.depth<22&&!d.centered?'후진 후 중심을 맞추세요':'정렬을 길게 누르세요'
        else if(d.depth>185)prompt='정거장으로 가속하세요'
        else prompt=d.aligned?'정밀 접근을 길게 누르세요':(d.bankError>0?'우롤':'좌롤')+'로 날개를 맞추세요'
      }
    }
    panel.draw(d,port,ship,prompt,detail)
  }
  function update(input,dt,time) {
    if(disposed) return
    if(input.pressed?.has('KeyR')) return ctx.reset()
    station.update(time)
    carry+=clamp(dt,0,.25)
    while(carry+1e-10>=flightTick) {
      if(phase==='approach') fly(input,time)
      else animate(flightTick)
      carry-=flightTick
    }
    draw()
  }
  function dispose() {
    if(disposed) return
    disposed=true
    station.dispose()
    panel.dispose()
  }
  draw()
  return {update,snapshot,dispose}
}
