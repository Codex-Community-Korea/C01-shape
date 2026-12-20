import {route,schedule,moveEnemy} from './route.mjs'
import {stepReentry} from './reentry.mjs'
import {manifest,loadout,refit,switchBarrier,collect} from './arsenal.mjs'
import {kiteDepth} from '../race/kite-equipment.mjs'
import {handling} from './handling.mjs'

export const dt=1/120
const {hypot,min,max,abs,cos,sin,PI}=Math
const clamp=(n,a,b)=>min(b,max(a,n))
const health=8
const base={drone:80,ace:280,sentry:180,pod:300,queen:1800,rock:35,ice:75,heart:1100}
const dist=(a,b)=>hypot(a.x-b.x,a.y-b.y)
const spot=o=>({x:o.x,y:o.y,z:o.z})

export function createMission({pilot,intercept},options={},emit=()=>{}){
  let index=options.index??1
  // Snapshot paid levels and minerals once. The live campaign keeps the ledger.
  const modules={...(options.modules??options.economy?.upgrades??{engine:1,gyro:1,missile:2,shield:2})}
  const inventory=manifest(options.bag??options.economy?.bag)
  const weapon=options.weapon??options.equipment?.weapon??modules.weapon
  const barrier=options.barrier??options.equipment?.barrier??modules.barrier??'ice'
  const {tuning={assist:2.6}}=options
  const g={mode:'ready',chapter:0,clock:0,t:0,elapsed:0,points:0,mult:1,hp:health,kills:0,
    weapon:0,energy:100,upgrade:false,retries:0,flux:35,grazes:0,
    ground:options.ground,landing:options.landing,
    selectable:options.selectable,shipName:pilot.ships[index].name}
  function resetGear(){
    g.stock={...inventory}
    g.barrier=barrier
    g.ship=pilot.launch({index,modules})
  }
  resetGear()
  let wave,cursor,checkpoint,flight
  function mode(name){g.mode=name;g.clock=0}
  function note(text,duration=1.6){g.note=text;g.noteUntil=g.t+duration}
  function spawn(spec){
    const o={vz:0,age:0,fireAt:1.43,round:0,flash:0,charge:0,ox:spec.x,oy:spec.y,
      ...spec,max:spec.hp}
    g.enemies.push(o)
    return o
  }
  function enter(chapter){
    mode('play')
    const ship=pilot.launch({index,modules:g.ship.modules})
    g.handling=handling(ship,pilot.ships)
    ship.ammo=g.ship.ammo
    ship.shield=g.ship.shield
    Object.assign(g,{chapter,ship,t:0,phase:0,boss:null,hit:0,hitColor:'',comboHit:0,shock:0,
      note:'',noteUntil:0,bolts:[],enemies:[],dangers:[],vx:0,vy:0,dash:0,inv:0,dashCd:0,
      lock:null,target:null,cd:0,exitAt:Infinity,nextRock:2,lastRain:-10,reason:'',
      nova:0,beamTick:0,skim:0,chain:0,hitStop:0})
    Object.assign(g,{laser:null,salvage:[],lootUntil:0,lootText:'',armoryMessage:''})
    loadout(g)
    flight={ship,rocks:[],missiles:[],score:0,kills:0,elapsed:0}
    g.missiles=flight.missiles
    checkpoint={modules:{...ship.modules},stock:{...g.stock},barrier:g.barrier,ammo:ship.ammo,shield:ship.shield,hp:g.hp,energy:g.energy,points:g.points,
      kills:g.kills,mult:g.mult,weapon:g.weapon,flux:g.flux,grazes:g.grazes}
    g.stageDone=false
    g.reentry=null
    wave=schedule(chapter)
    cursor=0
    if(chapter===3){
      g.phase=1
      g.boss=spawn({kind:'queen',x:0,y:0,z:-76,hp:88,radius:2.25,fireAt:2.4,blocked:true})
      for(const x of [-6.7,6.7])for(const y of [-3.6,3.6])
        spawn({kind:'pod',x,y,z:-73,radius:1.65,hp:12})
      emit('boss')
    }
    if(chapter===6){
      g.phase=1
      g.boss=spawn({kind:'heart',x:0,y:0,z:-85,hp:176,radius:3.8})
      emit('boss')
    }
    emit('reset')
  }
  function start(chapter=0){
    if(![0,3,4,6,7].includes(chapter))throw new RangeError('Unsupported entry')
    resetGear()
    Object.assign(g,{points:0,mult:1,hp:health,kills:0,
      weapon:0,energy:100,upgrade:false,elapsed:0,retries:0,practice:chapter!==0,entry:chapter,
      flux:chapter===0?35:75,grazes:0})
    if(weapon==='laser'&&g.ship.modules.missile)g.weapon=3
    if(weapon==='scatter')g.weapon=1
    if(weapon==='guided'&&g.ship.modules.missile)g.weapon=2
    enter(chapter)
  }
  function lose(reason){
    if(g.mode!=='play')return
    g.reason=reason
    mode('lost')
    emit('loss',spot(g.ship))
  }
  function service(code){
    if(code!=='Enter'){
      if(g.points<300)return
      g.points-=300
      if(code==='Digit1'){g.hp=health;g.ship.shield=2*g.ship.modules.shield}
      else g.upgrade=true
    }
    g.energy=100
    enter(4)
  }
  function press(code){
    if(g.mode==='ready'){
      if(g.selectable && (code==='ArrowLeft'||code==='ArrowRight')){
        index=(index+pilot.ships.length+(code==='ArrowLeft'?-1:1))%pilot.ships.length
        g.ship=pilot.launch({index,modules})
        g.shipName=pilot.ships[index].name
        emit('select')
      }
      if(code==='Enter'||code==='Space')start()
      else if(code==='Digit2')start(3)
      else if(code==='Digit3')start(4)
      else if(code==='Digit4')start(6)
      else if(code==='Digit5')start(7)
      return
    }
    if(code==='Escape'){resetGear();enter(0);mode('ready');return}
    if(g.mode==='lost' && code==='Enter'){
      const {ammo,shield,modules:gear,stock,...rest}=checkpoint
      Object.assign(g,rest,{stock:{...stock}})
      Object.assign(g.ship,{ammo,shield,modules:{...gear}})
      g.retries++
      enter(g.chapter)
      return
    }
    if(g.mode==='service' && ['Enter','Digit1','Digit2'].includes(code))return service(code)
    if(code==='KeyP'&&['play','paused'].includes(g.mode)){mode(g.mode==='play'?'paused':'play');return}
    if(g.mode==='complete'&&code==='Enter')return start(g.entry)
    if(g.mode==='armory'){
      if(code==='KeyB'||code==='Enter')return mode('play')
      if(code==='KeyV')g.armoryMessage=switchBarrier(g)
      else if(code.startsWith('barrier-'))g.armoryMessage=switchBarrier(g,code.slice(8))
      else if(/^Digit[1-4]$/.test(code)){
        g.armoryMessage=refit(g,+code.at(-1)-1,pilot)
        g.handling=handling(g.ship,pilot.ships)
      }else return
      emit('select')
      return
    }
    if(g.mode!=='play')return
    if(g.chapter!==7){
      if(code==='KeyB'){g.armoryMessage='';return mode('armory')}
      if(code==='KeyV')return note(switchBarrier(g))
    }else if(!code.startsWith('Shift'))return
    if(code==='KeyX' && !g.nova){
      if(g.flux<100)return note('근접 회피와 격파로 노바 충전',1)
      g.nova=1.15
      g.beamTick=0
      g.flux=0
      g.inv=max(1.15,g.inv)
      g.shock=.21
      for(const b of g.dangers)if(b.warn<=0)emit('cancel',spot(b))
      g.dangers=[]
      emit('nova',spot(g.ship))
    }
    const count=g.ship.modules.missile?4:2
    if(/^Digit[1-4]$/.test(code)){
      if(+code.at(-1)>count)return note('B 전투 정비   ·   무기 시스템 1단계 필요')
      g.weapon=+code.at(-1)-1
      emit('select')
    }
    if(code==='KeyQ'||code==='KeyE'){g.weapon=(g.weapon+(code==='KeyQ'?count-1:1))%count;emit('select')}
    if(code.startsWith('Shift') && g.dashCd<=0){
      g.dash=.2
      g.inv=max(g.inv,.31)
      g.dashCd=g.handling.dashCooldown
      emit('dash')
    }
  }
  function damage(owner){
    if(g.inv>0||g.mode!=='play')return
    const result=pilot.hitFlight(g.ship)
    if(result==='protected')return
    g.mult=1
    g.hit=.48
    g.inv=1.05
    g.shock=.22
    const shield=result==='shield'
    if(!shield)g.hp=max(0,Math.round(10*(g.hp-1+g.build.defense))/10)
    else if(g.barrier==='pulse')g.inv=2
    else if(g.barrier==='reflect'&&owner)hit(owner,12*g.build.power)
    else if(g.barrier==='ice'){
      for(const b of g.dangers)if(b.warn<=0&&b.z>-18){b.dead=true;emit('cancel',spot(b))}
    }
    g.hitColor=shield?'#4eeaff':'#ff4339'
    emit(shield?'shield':'hurt',spot(g.ship))
    if(g.hp<=0)lose('선체 파손')
  }
  function award(value,combo=true){
    g.points+=value*g.mult
    if(combo)g.mult=min(8,g.mult+1)
  }
  function charge(amount){
    if(g.nova||g.flux===100)return
    g.flux=min(100,Math.round((g.flux+amount*g.build.novaGain)*100)/100)
    if(g.flux===100)emit('ready')
  }
  function nearMiss(){
    if(g.hit||g.nova||g.mode!=='play')return
    g.grazes++
    g.skim=.58
    award(45,false)
    charge(14)
    emit('graze',spot(g.ship))
  }
  function beam(){
    if(!g.nova||g.beamTick>0)return
    g.beamTick=.076
    for(const e of g.enemies){
      if(!e.dead&&e.hp>0&&dist(e,g.ship)<e.radius+2.8)hit(e,3.6)
    }
  }
  function hit(o,amount){
    if(o.dead||o.blocked||g.mode!=='play')return
    o.flash=.11
    g.comboHit=.13
    o.hp=max(0,o.hp-amount)
    if(o.kind==='queen'&&g.phase===2&&o.hp<=44){
      o.hp=44
      g.phase=3
      o.fireAt=o.age+1.1
      g.dangers=[]
      note('방패 붕괴   ·   회전 탄막을 피하세요')
      emit('break',spot(o))
      return
    }
    if(o.hp>0){emit('hit',spot(o));return}
    o.dead=true
    g.kills++
    collect(g,o)
    charge(o.kind==='rock'?4:8)
    award(base[o.kind],!['rock','ice'].includes(o.kind))
    const major=['pod','heart','queen'].includes(o.kind)
    emit(major?'break':'kill',spot(o))
    if(major){g.shock=.29;g.hitStop=.06}
    if(o.kind==='pod'&&!g.enemies.some(p=>p.kind==='pod'&&!p.dead)){
      g.phase=2
      g.boss.fireAt=g.boss.age+1.8
      g.dangers=[]
      note('방패 회전   ·   청록색으로 열릴 때 사격',2)
    }
    if(o.kind==='queen'){
      g.dangers=[]
      mode('victory')
      emit('clear')
    }
    if(o.kind==='heart'){
      g.phase=2
      g.exitAt=g.t+.38
      g.enemies.forEach(e=>{e.dead=true})
      note('틈이 열렸습니다   ·   초록 고리 안으로 비행',2.1)
    }
    if(o.kind==='ice')g.energy=min(100,g.energy+24)
    if(o.split && o.z < -19){
      for(const s of [-1,1])spawn({kind:'rock',x:o.x+1.2*s,y:o.y,z:o.z,
        vx:s*4,vy:s*1.4,vz:25,radius:1.16,hp:1})
    }
  }
  function volley(owner,x,y,delay,speed){
    const length=hypot(x-owner.x,y-owner.y,owner.z)
    const d={...spot(owner),owner,dx:x,dy:y,warn:delay,delay,
      vx:(x-owner.x)*speed/length,vy:(y-owner.y)*speed/length,vz:-owner.z*speed/length}
    if(!owner.charge)emit('alert')
    owner.charge=delay
    g.dangers.push(d)
  }
  function hazards(){
    for(const b of g.dangers) {
      if(b.dead)continue
      if(b.warn>0){
        if(b.owner.dead){b.dead=true;continue}
        b.warn-=dt
        if(b.warn<=0 && b.owner.lastSound!==g.t){emit('hostile');b.owner.lastSound=g.t}
      }else{
        b.x+=dt*b.vx;b.y+=dt*b.vy;b.z+=dt*b.vz
        if(b.z>=0){
          b.dead=true
          const clearance=dist(b,g.ship)
          if(clearance<1.2)damage(b.owner)
          else if(clearance<2.25)nearMiss()
        }
      }
    }
    g.dangers=g.dangers.filter(b=>!b.dead)
  }
  function pass(e){
    e.dead=true
    const gate=e.kind==='gate',exit=e.kind==='exit'
    const p=g.ship
    if(gate||exit){
      if(hypot((p.x-e.x)/e.radius,(p.y-e.y)/(gate?3.2:3.6))<1){
        award(160)
        if(exit){
          g.stageDone=true
          emit('pass')
        }else{
          p.ammo=min(4*p.modules.missile,p.ammo+2)
          p.shield=min(2*p.modules.shield,p.shield+1)
          emit('pass')
          note('정밀 통과   ·   재충전 완료',1)
        }
      }else if(exit){
        g.exitAt=g.t+.32
        note('재진입   ·   다음 틈으로 이동',1.2)
      }else if(dist(e,p)<5.6)damage()
    }else if(dist(e,p)<e.radius+.72)damage()
    else if(dist(e,p)<e.radius+1.95)nearMiss()
  }
  function routeTick(){
    while(wave[cursor]?.time<=g.t){
      const o=spawn(wave[cursor++])
      if(o.rain && o.time-g.lastRain>1){
        g.lastRain=o.time
        note(o.vx>0?'◀   왼쪽 운석 접근':'오른쪽 운석 접근   ▶',1.15)
        emit('alert')
      }
    }
    if(g.chapter===6){
      if(g.t>=45)return lose('통로 붕괴  ·  45초 초과')
      if(g.phase===1&&g.t>=g.nextRock){
        const p=g.ship
        const side=g.nextRock%4<2?1:-1
        spawn({kind:'rock',x:p.x+side*7,y:p.y,z:-48,vx:-side*3.5,vz:24,hp:3,radius:1.7})
        g.nextRock+=1.98
      }
      if(g.t>=g.exitAt){
        spawn({kind:'exit',x:g.t%6<3?6:-6,y:1.8,z:-60,hp:0,radius:5,vz:20})
        g.exitAt=Infinity
      }
    }
    for(const o of g.enemies){
      o.age+=dt
      o.flash=max(0,o.flash-dt)
      o.charge=max(0,o.charge-dt)
      moveEnemy(o,g,dt,volley)
      if(o.z>=0)pass(o)
    }
    hazards()
  }
  function fire(keys){
    const p=g.ship
    let best=Infinity
    g.target=null
    const rocks=[]
    for(const o of g.enemies){
      if(o.dead||o.hp<=0||o.blocked)continue
      const offset=dist(o,p)
      const priority=offset-.47*o.radius-o.z*.014
      const inSight=g.weapon===3?kiteDepth('laser',p,o)>0:offset<o.radius+tuning.assist
      if(inSight && priority<best){
        g.target=o
        best=priority
      }
      // The live intercept code destroys a one-hit rock. One proxy per
      // impact keeps its lock identity without bypassing boss hit points.
      if(!o.proxy||o.proxy.destroyed)o.proxy={}
      rocks.push(Object.assign(o.proxy,spot(o),{radius:o.radius,vz:o.vz,vx:o.vx,vy:o.vy}))
    }
    flight.rocks=rocks
    flight.elapsed=g.elapsed
    const aim=intercept.lockTarget(flight)
    g.lock=aim?g.enemies.find(o=>o.proxy===aim):null
    const pressed=!g.nova&&(keys.has('Space')||keys.has('Mouse0'))
    const trigger=keys.has('KeyK')||pressed&&g.weapon===2
    const shots=p.shots
    pilot.stepFlight(p,{fire:!!(aim&&trigger)},dt)
    if(p.shots!==shots){
      intercept.launchMissile(flight,p,aim)
      emit('missile')
    }
    intercept.stepMissiles(flight,dt)
    for(const o of g.enemies)if(o.proxy?.destroyed){o.proxy=null;hit(o,10*g.build.power)}
    if(pressed&&g.weapon===3&&g.cd<=0&&g.energy>=24){
      g.cd=.42
      g.energy-=24
      g.laser={from:spot(p),to:{x:p.x,y:p.y,z:-112},life:.18}
      for(const o of g.enemies.slice()){
        if(!o.dead&&o.hp>0&&kiteDepth('laser',p,o))hit(o,10*g.build.power)
      }
      emit('spread')
    }
    if(pressed && g.weapon<2 && g.cd<=0){
      const spread=g.weapon===1 && g.energy>=g.build.spreadCost
      if(spread)g.energy-=g.build.spreadCost
      const o=g.target
      const depth=o?max(6,-o.z):48
      const tx=o?o.x-p.x:0,ty=o?o.y-p.y:0
      const n=spread?5:2
      for(let i=0;i<n;i++){
        const u=i-(n-1)/2,offset=spread?u*.36:u*1.96
        g.bolts.push({x:p.x+offset,y:p.y,z:0,vx:(tx-offset)*152/depth+(spread?u*12:0),
          vy:ty*152/depth,vz:-152,power:(spread?1.7:.97)*g.build.power,spread})
      }
      g.cd=spread?.26:.115
      emit(spread?'spread':'pulse')
    }
    for(const b of g.bolts){
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt
      for(const e of g.enemies){
        if(!e.dead && e.hp>0 && !e.blocked && abs(b.z-e.z)<=1.1 && dist(e,b)<=e.radius+.45){
          hit(e,b.power)
          b.dead=true
          break
        }
      }
    }
    g.bolts=g.bolts.filter(b=>!b.dead&&b.z>-113)
  }
  function tick(keys){
    if(['paused','armory','ready','lost','complete'].includes(g.mode))return
    g.clock+=dt
    if(g.mode!=='play'){
      if(g.mode==='victory'&&g.clock>2.4)mode('service')
      if(g.mode==='service'&&g.clock>=9)service('Enter')
      if(g.mode==='ending'&&g.clock>=6)mode('complete')
      return
    }
    g.t+=dt;g.elapsed+=dt
    for(const k of ['cd','dash','dashCd','inv','hit','comboHit','shock','skim','nova','beamTick','hitStop'])g[k]=max(0,g[k]-dt)
    const p=g.ship
    const down=(a,b)=>Number(keys.has(a)||keys.has(b))
    const dx=down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')
    const dy=down('KeyW','ArrowUp')-down('KeyS','ArrowDown')
    const speed=(g.dash?g.handling.dashSpeed:g.handling.speed)/max(1,hypot(dx,dy))
    const response=1-Math.exp(-dt*g.handling.response)
    g.vx+=(dx*speed-g.vx)*response;g.vy+=(dy*speed-g.vy)*response
    p.x=clamp(p.x+g.vx*dt,-12,12);p.y=clamp(p.y+g.vy*dt,-6,6)
    g.energy=min(100,g.energy+dt*g.build.recharge)
    if(g.laser&&(g.laser.life-=dt)<=0)g.laser=null
    if(g.salvage.length)g.salvage=g.salvage.filter(o=>(o.life-=dt)>0)
    if(g.chapter===7){
      const outcome=stepReentry(g,dt,emit)
      if(outcome==='clear'){
        g.points+=500+125*g.reentry.passed
        mode('ending')
        emit('clear')
      }else if(outcome)lose(outcome)
      return
    }
    routeTick()
    if(g.stageDone)return enter(7)
    if(g.mode==='play')beam()
    if(g.mode==='play')fire(keys)
    g.enemies=g.enemies.filter(e=>!e.dead)
    if(g.mode==='play' && g.chapter!==6 && g.t+1e-8>=route[g.chapter][1])enter(g.chapter+1)
  }
  enter(0)
  mode('ready')
  return {g,tick,press,start}
}
