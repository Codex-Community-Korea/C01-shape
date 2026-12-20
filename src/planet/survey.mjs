import { SIZE, wrap, distance, delta } from './terrain.mjs'
import {createCoverage} from './coverage.mjs'
export const surveyPointLimit=12288
export const segmentLimit=SIZE===1536?12:5
const sampleSpacing=SIZE===1536?3.5:1
const postLimit=48, initialKits=3
const point = p=>({x:wrap(p.x)%SIZE,z:wrap(p.z)%SIZE})
const dry = (ground,p,water)=>ground.height(p.x,p.z)>water && ground.slope(p.x,p.z)<.28
// Even finite coordinates can overflow when reduced to a map tile.
const metre=n=>Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER
const valid=p=>metre(p?.x)&&metre(p.z)&&(p.y===undefined||metre(p.y))

export function createSurvey(ground, saved) {
  const restore=saved?.v===1 && saved.seed===ground.seed && saved.size===SIZE
  const coverage=restore?createCoverage(saved.coverage,saved.lastCell):createCoverage()
  const trail=[],posts=[]
  let split=true,meters=0,serial=0
  const state={recording:restore&&saved.recording===true,trail,posts,kits:initialKits,coverage,
    get meters(){return meters},
    get full(){return trail.length>=surveyPointLimit},
    get active(){return this.recording&&!split}}

  function supported(post,water){
    return post.y>water&&Math.abs(ground.height(post.x,post.z)-post.y)<1e-6&&ground.slope(post.x,post.z)<.28
  }
  function addPost(position,number=++serial,active=true){
    serial=Math.max(serial,number)
    posts.push({...position,id:'post-'+number,name:'보급소 '+String(number).padStart(2,'0'),active})
  }

  // Legacy saves have no elevation. A measured y can differ from the surface
  // at a ramp, so keep it verbatim when present.
  function position(p){
    if(!valid(p))return null
    const q=point(p)
    q.y=p.y??ground.height(q.x,q.z)
    return metre(q.y)?q:null
  }
  function append(q,rover,air,loading){
    const last=trail.at(-1)
    const span=last?distance(last,q):Infinity
    const start=split||air||!last||span>segmentLimit||last.rover!==rover||Math.abs(last.y-q.y)>4
    if(!loading&&!start&&span<sampleSpacing)return
    // Rebuild the same total on load, counting only connected surface travel.
    if(!start)meters+=span
    trail.push({...q,rover,start,...(air?{air:true}:{})})
    split=air
    if(state.full)state.recording=false
  }

  if(restore){
    if(Array.isArray(saved.trail))for(const raw of saved.trail.slice(0,surveyPointLimit)){
      const q=position(raw)
      if(!q){split=true;continue}
      if(raw.start)split=true
      append(q,raw.rover===true,raw.air===true||raw.grounded===false,true)
    }
    split=true
    if(Number.isSafeInteger(saved.serial)&&saved.serial>=0&&saved.serial<1e9)serial=saved.serial
    if(Array.isArray(saved.posts))for(const raw of saved.posts.slice(0,postLimit)){
      const q=position(raw)
      if(!q||posts.some(s=>distance(s,q)<20))continue
      const number=Number(/^post-([1-9]\d{0,8})$/.exec(raw.id)?.[1])
      const unique=number&&!posts.some(s=>s.id===raw.id)
      addPost(q,unique?number:undefined,raw.active!==false&&supported(q,-Infinity))
    }
    const kits=saved.kits
    state.kits=Number.isInteger(kits)&&kits>=0&&kits+posts.length<=postLimit
      ?kits:Math.max(0,initialKits-posts.length)
    if(!coverage.restored){
      for(const s of trail)coverage.visit(s,s.rover)
      for(const post of posts)coverage.station(post)
    }
  }
  function toggle() {
    split=true
    state.recording=!state.full&&!state.recording
    return state.recording
  }
  function sample(p,rover) {
    if(!valid(p)){split=true;return}
    coverage.visit(p,rover)
    if(!state.recording||state.full)return
    const q=position(p)
    if(!q){split=true;return}
    const air=p.grounded===false
    // A single break marker keeps old track readers from drawing over jumps.
    if(air&&split)return
    append(q,!!rover,air,false)
  }
  function station(p,speed,water=-Infinity,site=p,craft) {
    if(!Number.isFinite(speed)||Math.abs(speed)>.3) return '먼저 정차하세요'
    if(!valid(p)||p.grounded===false)return '지면에 착지하세요'
    const here=position(p)
    if(!here)return '설치 범위를 벗어났습니다'
    const i=posts.findIndex(s=>distance(here,s)<=4&&Math.abs(here.y-s.y)<5)
    if(i!==-1) {
      posts.splice(i,1)
      state.kits++
      return '보급소 회수'
    }
    if(posts.length>=postLimit)return '보급소 설치 한도 도달'
    if(!valid(site)||distance(site,here)>4)return '설치 범위를 벗어났습니다'
    if(posts.some(s=>distance(site,s)<20)) return '보급소 간격은 20m 이상'
    const post=point(site)
    post.y=ground.height(post.x,post.z)
    if(!metre(post.y)||Math.abs(post.y-here.y)>1.6||!dry(ground,post,water))
      return '물 밖의 평지를 찾으세요'
    // The host owns the inventory and any reserve for repairing the ship.
    // Charge once, after all checks, and only when no recovered kit remains.
    if(state.kits>0)state.kits--
    else if(typeof craft!=='function')return '남은 키트 없음'
    else if(craft({scrap:2,iron:1})!==true)return '보급소 제작에 고철 2개와 철광석 1개가 필요합니다'
    addPost(post)
    coverage.station(post)
    return '보급소 설치'
  }
  function active(p,water=-Infinity){
    if(!valid(p))return false
    const y=p.y??ground.height(p.x,p.z)
    let supplied=false
    for(const post of posts){
      post.active=supported(post,water)
      if(post.active&&distance(post,p)<=10&&Math.abs(y-post.y)<5)supplied=true
    }
    return supplied
  }
  const save=()=>({v:1,seed:ground.seed,size:SIZE,coverage:coverage.save(),lastCell:coverage.lastCell??-1,
    recording:state.recording,kits:state.kits,serial,posts:posts.map(s=>({...s})),trail:trail.map(p=>({...p}))})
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
  if(!valid(player)||player.grounded===false)return {reason:'지면에 착지하세요'}
  if(!Number.isFinite(speed)||Math.abs(speed)>.3)return {reason:'먼저 정차하세요'}
  if(riding){
    const site=dismount(ground,player,yaw,water,animal,posts)
    if(!site)return {reason:'내릴 수 있는 마른 평지로 이동하세요'}
    return {player:site,park:point(player),riding:false}
  }
  if(!valid(park)||distance(park,player)>4)return {reason:'로버 4m 안에서 탑승하세요'}
  const x=player.x+delta(park.x-player.x),z=player.z+delta(park.z-player.z)
  return {player:{x,z},park:point(park),riding:true}
}
