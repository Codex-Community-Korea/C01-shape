import {delta,distance,wrap} from '../planet/terrain.mjs'
import {createSurvey,changeRide} from '../planet/survey.mjs'
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const depot={x:134.55,z:142.4}
const home={x:144,z:144}
export const sites=[
  {x:134.5,z:104,name:'새벽 협곡',kind:'quartz',label:'규사 결정'},
  {x:152,z:77,name:'붉은 사구',kind:'iron',label:'철광석'},
  {x:143,z:44,name:'북부 관측소',kind:'ice',label:'얼음'}
]
const checkSites=a=>sites.map((_,i)=>i).filter(i=>Array.isArray(a)&&a.includes(i))
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)
function clearOfShip(p,margin){
  const x=Math.abs(delta(p.x-home.x)),z=Math.abs(delta(p.z-home.z))
  return (x>=1.5+margin||z>=4+margin)&&(x>=3.12+margin||z>=2.5+margin)
}
export function createExpedition(ground,notify){
  let survey,park,riding,yaw,speed,charge,carried,returned,steer,travel,animal
  function reset(saved){
    survey=createSurvey(ground,saved?.survey)
    park=validPoint(saved?.park)?{x:wrap(saved.park.x),z:wrap(saved.park.z)}:{...depot}
    riding=saved?.riding===true
    yaw=Number.isFinite(saved?.yaw)?saved.yaw:0
    charge=Number.isFinite(saved?.charge)?clamp(saved.charge,0,100):100
    returned=checkSites(saved?.returned)
    carried=checkSites(saved?.carried).filter(i=>!returned.includes(i))
    speed=steer=travel=0
    animal=null
  }
  function save(){
    return {survey:survey.save(),park:{...park},riding,yaw,charge,carried:[...carried],returned:[...returned]}
  }
  function free(p,board,e,m=0){
    const ramp=board.ramp
    return clearOfShip(p,m)&&
      !(Math.abs(p.z-ramp.end.z)<.85+m&&Math.abs(p.x-(ramp.start.x+ramp.end.x)/2)<1.61+m)&&
      !e.buildings.some(b=>distance(p,b)<1.72+m)&&
      !(animal&&distance(p,animal)<1.6+m)&&
      !survey.state.posts.some(post=>distance(p,post)<.63+m)
  }
  function place(board,p){
    const y=ground.height(p.x,p.z)
    Object.assign(board.pilot,{x:p.x,z:p.z,y,grounded:true,vy:0,speed:0,heading:yaw})
    Object.assign(board.lumi,{x:p.x+.93,z:p.z-.45,y:y+1.65})
    board.canBoard=!riding&&distance(p,board.ramp.end)<=1.35
  }
  function toggle(board,e){
    const player=board.pilot
    if(!player.grounded)return notify('지면에 착지한 뒤 탑승하세요.')
    for(let attempt=0;attempt<4;attempt++){
      const r=changeRide({ground,player,park,yaw:yaw+attempt*Math.PI/2,speed,riding,animal,posts:survey.state.posts})
      if(r.reason)return notify(r.reason)
      if(riding&&!free(r.player,board,e))continue
      riding=r.riding
      park=r.park
      speed=0
      place(board,r.player)
      notify(riding?'로버 탑승 · W 가속, Space 제동':'도보 탐사')
      return true
    }
    notify('문 옆이 막혀 있습니다. 조금 이동해 주세요.')
    return false
  }
  function recover(board){
    riding=false
    speed=yaw=0
    charge=100
    park={...depot}
    place(board,board.ramp.end)
    notify('조종사와 로버가 착륙지로 복귀했습니다.')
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
    notify(sites[i].name+' 시추 완료 · 착륙지에 반납하세요.')
  }
  function commands(board,e,input){
    const p=board.pilot
    if(input.pressed.has('KeyY'))notify(survey.toggle()?'탐사 경로 기록 시작':'탐사 경로 기록 정지')
    if(input.pressed.has('KeyU')){
      const angle=riding?yaw:p.heading
      const site={x:wrap(p.x+2.15*Math.cos(angle)+Math.sin(angle)),z:wrap(p.z+2.15*Math.sin(angle)-Math.cos(angle))}
      const retrieve=survey.state.posts.some(post=>distance(p,post)<=4)
      if(!retrieve&&(!free(site,board,e)||(!riding&&distance(park,site)<1.85)))notify('시설을 피해 평지에 설치하세요.')
      else notify(survey.station(p,riding?speed:p.speed,undefined,site))
    }
    if(riding&&input.pressed.has('KeyE'))drill(p,e)
  }
  function drive(board,e,input,dt){
    const p=board.pilot
    const brake=input.held.has('Space')||input.pressed.has('Space')
    const thrust=charge>0?(input.z>0?(input.boost?18:13):6)*input.z:0
    const rate=(brake?40:input.z===0?12:10)*dt
    speed+=clamp((brake?0:thrust)-speed,-rate,rate)
    steer=input.x
    yaw+=steer*dt*(1.55-.039*Math.abs(speed))
    const x=wrap(p.x+Math.sin(yaw)*speed*dt),z=wrap(p.z-Math.cos(yaw)*speed*dt)
    const y=ground.height(x,z)
    if(!free({x,z},board,e,1.08)||Math.abs(y-p.y)>Math.abs(speed)*dt*1.2+.02)speed=0
    else{
      Object.assign(p,{x,y,z})
      travel+=speed*dt
    }
    p.speed=Math.abs(speed)
    p.heading=yaw
    const charging=survey.active(p)||distance(p,depot)<9
    const rateIn=charging?14:Math.abs(speed)<.15?(returned.length===3?3:1):0
    charge=clamp(charge+dt*(rateIn-Math.abs(speed)*.115),0,100)

    survey.sample(p,true)
  }
  function roll(){const d=travel;travel=0;return d}
  reset()
  return {reset,save,commands,toggle,drive,next,roll,recover,setAnimal(pos){animal=pos},
    get survey(){return survey},get park(){return park},get riding(){return riding},
    get speed(){return speed},get yaw(){return yaw},get charge(){return charge},get steer(){return steer},
    get cargo(){return carried.length},get samples(){return returned.length},get collected(){return carried.length+returned.length}}
}
