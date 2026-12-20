import { SIZE, wrap, distance, delta } from './terrain.mjs'
import {createCoverage} from './coverage.mjs'
const point = p=>({x:wrap(p.x),z:wrap(p.z)})
const dry = (ground,p,water)=>ground.height(p.x,p.z)>water && ground.slope(p.x,p.z)<.28
const valid = p=>p && Number.isFinite(p.x) && Number.isFinite(p.z)

export function createSurvey(ground, saved) {
  const restore=saved?.v===1 && saved.seed===ground.seed && saved.size===SIZE
  const state={
    recording:false,
    trail: restore && Array.isArray(saved.trail) ? saved.trail.filter(valid).slice(-4096).map(p=>({...point(p),rover:!!p.rover,start:!!p.start,...(p.air?{air:true}:{})})) : [],
    posts: restore && Array.isArray(saved.posts) ? saved.posts.filter(valid).slice(0,3).map(point) : [],
  }
  const coverage=createCoverage(restore?saved.coverage:null)
  state.coverage=coverage
  // Recover evidence from pre-survey saves without connecting recording gaps.
  if(restore&&!saved.coverage){
    for(const s of state.trail)coverage.visit(s,s.rover)
    for(const post of state.posts)coverage.station(post)
  }
  let split=true
  function toggle() {
    split=true
    state.recording=!state.recording
    return state.recording
  }
  function sample(p,rover) {
    coverage.visit(p,rover)
    if(!state.recording) return
    const last=state.trail.at(-1)
    if(!split && last && last.rover===rover && distance(last,p)<1) return
    const air=!rover&&p.grounded===false
    state.trail.push({...point(p),rover,...(air?{air:true}:{}),start:split||!last||last.rover!==rover||distance(last,p)>5})
    if(state.trail.length>4096) state.trail.shift()
    split=false
  }
  function station(p,speed,water=-Infinity,site=p) {
    if(Math.abs(speed)>.3) return '먼저 정차하세요'
    const i=state.posts.findIndex(s=>distance(p,s)<=4)
    if(i!==-1) {
      state.posts.splice(i,1)
      return '보급소 회수'
    }
    if(state.posts.length>=3) return '남은 키트 없음'
    if(!valid(site)||distance(site,p)>4) return '설치 범위를 벗어났습니다'
    if(state.posts.some(s=>distance(site,s)<20)) return '보급소 간격은 20m 이상'
    if(!dry(ground,site,water)) return '물 밖의 평지를 찾으세요'
    state.posts.push(point(site))
    coverage.station(site)
    return '보급소 설치'
  }
  const active=(p,water=-Infinity)=>state.posts.some(s=>distance(s,p)<=10 && dry(ground,s,water))
  const save=()=>({v:1,seed:ground.seed,size:SIZE,coverage:coverage.save(),posts:state.posts.map(point),trail:state.trail.map(p=>({...p}))})
  return {state,toggle,sample,station,active,save}
}

// Prefer the right door. A blocked landing must leave the player inside.
export function dismount(ground, p, yaw, water=-Infinity, animal=null, posts=[]) {
  for(const angle of [yaw,yaw+Math.PI,yaw+Math.PI/2,yaw-Math.PI/2]){
    const site={x:p.x+2*Math.cos(angle),z:p.z+2*Math.sin(angle)}
    if(!dry(ground,site,water) || Math.abs(ground.height(site.x,site.z)-ground.height(p.x,p.z))>.7) continue
    if(animal && distance(site,animal)<1.65) continue
    if(posts.some(post=>distance(site,post)<.8)) continue
    return site
  }
  return null
}

// Does not mutate the host. On rejection keep the existing player and parked rover.
export function changeRide({ground,player,park,yaw,speed,riding,water,animal,posts}){
  if(Math.abs(speed)>.3)return {reason:'먼저 정차하세요'}
  if(riding){
    const site=dismount(ground,player,yaw,water,animal,posts)
    if(!site)return {reason:'내릴 수 있는 마른 평지로 이동하세요'}
    return {player:site,park:point(player),riding:false}
  }
  if(distance(park,player)>4)return {reason:'로버 4m 안에서 탑승하세요'}
  const x=player.x+delta(park.x-player.x),z=player.z+delta(park.z-player.z)
  return {player:{x,z},park:point(park),riding:true}
}
