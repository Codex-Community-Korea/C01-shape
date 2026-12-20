import {usePost} from '../planet/post-site.mjs'
import {createCavePassage} from '../planet/cave-passage.mjs'
import {makeStation} from '../planet/supplies.mjs'
import {delta,distance,wrap,SIZE} from '../planet/terrain.mjs'
import {createRelays} from '../planet/relay.mjs'
import {findTowSite,emergencySpeed} from '../planet/tow.mjs'
import {createSurvey,changeRide} from '../planet/survey.mjs'
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const roverRadius=1.08
const boostSpeed=18
const stationRate=SIZE===1536?18:14
const depot={x:134.55,z:142.4}
const home={x:144,z:144}
export const sites=[
  {x:134.5,z:104,name:'새벽 협곡',kind:'quartz',label:'규사 결정'},
  {x:152,z:77,name:'붉은 사구',kind:'iron',label:'철광석'},
  {x:143,z:44,name:'북부 관측소',kind:'ice',label:'얼음'}
]
const checkSites=a=>sites.map((_,i)=>i).filter(i=>Array.isArray(a)&&a.includes(i))
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)
function coordinate(v){
  // A tiny negative step can round up to SIZE when wrapped.
  const n=wrap(v)
  return n===SIZE?0:n
}
function clearOfShip(p,margin){
  const x=Math.abs(delta(p.x-home.x)),z=Math.abs(delta(p.z-home.z))
  return (x>=1.5+margin||z>=4+margin)&&(x>=3.12+margin||z>=2.5+margin)
}
export function createExpedition(ground,notify){
  const relays=createRelays(ground)
  const passage=createCavePassage(ground)
  let revision=0
  let survey,park,riding,yaw,speed,charge,carried,returned,steer,travel,animal,campSites
  function reset(saved){
    survey=createSurvey(ground,saved?.survey)
    relays.reset(saved?.relays)
    revision=0
    park=validPoint(saved?.park)?{x:coordinate(saved.park.x),z:coordinate(saved.park.z)}:{...depot}
    riding=saved?.riding===true
    yaw=Number.isFinite(saved?.yaw)?saved.yaw:0
    charge=Number.isFinite(saved?.charge)?clamp(saved.charge,0,100):100
    returned=checkSites(saved?.returned)
    carried=checkSites(saved?.carried).filter(i=>!returned.includes(i))
    speed=steer=travel=0
    animal=null
    campSites=[]
  }
  function save(){
    return {survey:survey.save(),relays:relays.save(),park:{...park},riding,yaw,charge,carried:[...carried],returned:[...returned]}
  }
  function free(p,board,e,m=0,from){
    const ramp=board.ramp
    // A rover already overlapping an obstacle may only move out of it.
    const rampDepth=q=>Math.min(.85+m-Math.abs(q.z-ramp.end.z),1.61+m-Math.abs(q.x-(ramp.start.x+ramp.end.x)/2))
    const depth=rampDepth(p)
    const hits=(center,radius)=>{
      const d=distance(p,center)
      return d<radius+m&&(!from||d<=distance(from,center))
    }
    return passage.clear(p,m,from)&&clearOfShip(p,m)&&
      (depth<=0||from&&depth<rampDepth(from))&&
      !e.buildings.some(b=>hits(b,1.72))&&
      !campSites.some(b=>hits(b,b.radius+.1))&&
      !(animal&&hits(animal,1.6))&&
      !survey.state.posts.some(post=>hits(post,.63))&&
      !relays.state.relays.some(node=>hits(node,.38))
  }
  function place(board,p){
    const x=coordinate(p.x),z=coordinate(p.z),y=ground.height(x,z)
    Object.assign(board.pilot,{x,z,y,grounded:true,vy:0,speed:0,heading:yaw})
    Object.assign(board.lumi,{x:x+.93,z:z-.45,y:y+1.65})
    board.canBoard=!riding&&distance(p,board.ramp.end)<=1.35
  }
  function toggle(board,e){
    const player=board.pilot
    if(!player.grounded)return notify('지면에 착지한 뒤 탑승하세요.')
    for(let attempt=0;attempt<4;attempt++){
      const r=changeRide({ground,player,park,yaw:yaw+attempt*Math.PI/2,speed,riding,animal,posts:survey.state.posts})
      if(r.reason)return notify(r.reason)
      if(riding&&!free(r.park,board,e,roverRadius))return notify('시설에서 조금 더 떨어져 주차하세요.')
      if(!passage.clear(riding?r.player:park,0,player))continue
      if(riding&&!free(r.player,board,e))continue
      riding=r.riding
      park=r.park
      speed=0
      place(board,riding?park:r.player)
      notify(riding?'로버 탑승 · W 가속, Space 제동':'도보 탐사')
      return true
    }
    notify('문 옆이 막혀 있습니다. 조금 이동해 주세요.')
    return false
  }
  function recover(board,e={buildings:[]}){
    riding=false
    speed=yaw=0
    charge=100
    // Both alternatives are within boarding range and 6 m apart, so one
    // station cannot obstruct both. Stations must be at least 20 m apart.
    const {end,side}=board.ramp
    const x=end.x+side*2.5
    const spots=[depot,{x,z:end.z-3},{x,z:end.z+3}]
    park={...(spots.find(p=>free(p,board,e,roverRadius))??depot)}
    place(board,board.ramp.end)
    notify('조종사와 로버가 착륙지로 복귀했습니다.')
  }
  function service(action,board,e){
    const p=board.pilot
    if(riding||board.phase!=='walking'||!p.grounded)return notify('내려서 평지에 발을 디딘 뒤 다시 시도하세요.')
    if(action==='tow'){
      const site=findTowSite(ground,p,q=>!free(q,board,e)||!passage.clear(q,0,p))
      if(!site)return notify('가까운 평지가 없습니다. 조금 이동한 뒤 다시 시도하세요.')
      park=site
      yaw=p.heading
      speed=steer=travel=0
      revision++
      const d=distance(p,park)
      return notify('로버 회수 완료 · '+Math.ceil(d-1e-8)+' m · '+(d<=4?'R 탑승':'4 m 안에서 R 탑승'))
    }
    if(action!=='relay')return
    if(relays.remove(p)){
      revision++
      const isolated=relays.state.relays.filter(r=>!r.connected).length
      return notify('중계기 회수'+(isolated?' · 공급 중단 '+isolated+'곳':''))
    }
    const site={x:coordinate(p.x+Math.cos(p.heading)*1.15),z:coordinate(p.z+Math.sin(p.heading)*1.15)}
    if(!free(site,board,e)||distance(site,park)<1.85)return notify('로버와 시설에서 떨어진 곳에 설치하세요.')
    if(relays.state.relays.length>=8)return notify('중계기 8개 사용 중 · 기존 장치 옆에서 X로 회수')
    if(!relays.place(site))return notify('회수 기지나 연결된 중계기에서 4~19m 간격으로 설치하세요.')
    revision++
    notify('산소 중계기 '+relays.state.relays.length+'/8 · 반경 10m 공급')
  }
  function next(p){
    if(carried.length&&distance(p,depot)<9)return {...depot,name:'표본 반납',home:true}
    const i=sites.findIndex((s,i)=>!carried.includes(i)&&!returned.includes(i))
    return i<0?{...depot,name:carried.length?'표본 반납':'착륙지',home:true}:{...sites[i],i}
  }
  function drill(p,e){
    if(Math.abs(speed)>.3)return notify('Space로 먼저 정차하세요.')
    if(distance(p,depot)<=9&&carried.length){
      for(const i of carried)e.bag[sites[i].kind]++
      returned.push(...carried)
      notify('표본 분석 완료 · '+carried.map(i=>sites[i].label+' +1').join(', '))
      carried=[]
      return
    }
    const i=sites.findIndex((s,i)=>distance(p,s)<=6&&!carried.includes(i)&&!returned.includes(i))
    if(i<0)return notify(sites.some(s=>distance(p,s)<=6)?'이곳의 시료는 이미 수집했습니다.':'표본 지점 6 m 안에 정차해 주세요.')
    carried.push(i)
    notify(sites[i].name+' 시추 완료 · '+(SIZE===1536?next(p).name+' 안내 중':'착륙지에 반납하세요.'))
  }
  function commands(board,e,input,plots,heading=board.pilot.heading){
    const p=board.pilot
    if(input.pressed.has('KeyY')){
      if(SIZE===1536&&survey.state.full)notify('탐사로 저장 한도 도달 · 지형 측량은 계속됩니다.')
      else notify(survey.toggle()?'탐사 경로 기록 시작':'탐사 경로 기록 정지')
    }
    if(SIZE===1536&&input.pressed.has('KeyU')){
      const previous=survey.state.posts.length
      notify(usePost(ground,survey,p,{
        riding,heading:riding?yaw:heading,speed:riding?speed:p.speed,park,
        plots,buildings:e.buildings,free:(site,margin)=>free(site,board,e,margin),
        craft:()=>makeStation(e)
      }))
      if(previous!==survey.state.posts.length)revision++
    }else if(input.pressed.has('KeyU')){
      const angle=riding?yaw:p.heading
      const site={x:coordinate(p.x+2.15*Math.cos(angle)+Math.sin(angle)),z:coordinate(p.z+2.15*Math.sin(angle)-Math.cos(angle))}
      const retrieve=survey.state.posts.some(post=>distance(p,post)<=4)
      if(!retrieve&&(!free(site,board,e)||(!riding&&distance(park,site)<1.85)))notify('시설을 피해 평지에 설치하세요.')
      else notify(survey.station(p,riding?speed:p.speed,undefined,site))
    }
    if(riding&&input.pressed.has('KeyE'))drill(p,e)
  }
  function chargeParked(dt){
    if(SIZE!==1536||riding||charge>=100||!Number.isFinite(dt)||dt<=0)return
    if(!survey.active(park))return
    const prior=Math.floor(charge/5)
    charge=Math.min(100,charge+stationRate*dt)
    revision+=Math.floor(charge/5)-prior
  }
  function drive(board,e,input,dt){
    const p=board.pilot
    const brake=input.held.has('Space')||input.pressed.has('Space')
    const limit=input.z>0?(input.boost?boostSpeed:13):6
    // Wind changes the target, so crossing a boundary still respects acceleration.
    const thrust=emergencySpeed(charge,input.z)??limit*input.z*(input.region?.speed??1)
    const rate=(brake?40:input.z===0?12:10)*dt
    speed+=clamp((brake?0:thrust)-speed,-rate,rate)
    steer=input.x
    // Keep at least the normal full-boost steering authority at higher speeds.
    yaw+=steer*dt*(1.55-.039*Math.min(Math.abs(speed),boostSpeed))
    const x=coordinate(p.x+Math.sin(yaw)*speed*dt),z=coordinate(p.z-Math.cos(yaw)*speed*dt)
    const y=ground.height(x,z)
    if(!free({x,z},board,e,roverRadius,p)||Math.abs(y-p.y)>Math.abs(speed)*dt*1.2+.02)speed=0
    else{
      Object.assign(p,{x,y,z})
      travel+=speed*dt
    }
    p.speed=Math.abs(speed)
    p.heading=yaw
    const charging=survey.active(p)?stationRate:distance(p,depot)<9?14:0
    const rateIn=(charging||(Math.abs(speed)<.15?(returned.length===3?3:1):0))+(input.region?.charge??0)
    charge=clamp(charge+dt*(rateIn-Math.abs(speed)*.115),0,100)

    survey.sample(p,true)
  }
  function roll(){const d=travel;travel=0;return d}
  reset()
  return {reset,save,service,relays,get revision(){return revision},commands,toggle,drive,chargeParked,next,roll,recover,setAnimal(pos){animal=pos},
    walkPassage:passage.walk,
    canStand(point,board,e){return free(point,board,e,.22)},
    setSites(sites){campSites=sites??[]},
    get survey(){return survey},get park(){return park},get riding(){return riding},
    get speed(){return speed},get yaw(){return yaw},get charge(){return charge},get steer(){return steer},
    get cargo(){return carried.length},get samples(){return returned.length},get collected(){return carried.length+returned.length}}
}
