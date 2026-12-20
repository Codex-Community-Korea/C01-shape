import {SIZE,wrap,delta,distance} from './terrain.mjs'
import {waterAt} from './waterline.mjs'

// Bearings increase clockwise from north. The pilot looks forward while
// the rover deploys to starboard, clear of the route ahead.
const offsets=[0]
for(const turn of [.5,1,1.6])offsets.push(turn,-turn)
offsets.push(Math.PI)
const centre=n=>wrap(Math.floor(n)+.5)%SIZE
const depot={x:134.55,z:142.4}
const corners=[[-.37,-.37],[.37,-.37],[-.37,.37],[.37,.37]]

// Existing posts keep their original height. A change to the terrain or
// local shoreline can disable the supply without consuming another kit.
export function supportedPost(ground,site,water=-Infinity){
  const {x,y,z}=site
  if(!Number.isFinite(y)||!(y>waterAt(ground,site,water)))return false
  if(!(Math.abs(ground.height(x,z)-y)<1e-6))return false
  if(!(ground.slope(x,z)<.28))return false
  // The centre alone can miss a ledge or a submerged corner on the diagonal
  // of a terrain triangle. Sample the actual base and its four approaches.
  for(const [dx,dz] of corners){
    const corner={x:wrap(x+dx),z:wrap(z+dz)}
    const h=ground.height(corner.x,corner.z)
    if(!(h>waterAt(ground,corner,water)&&Math.abs(h-y)<=1))return false
  }
  return true
}

function foundation(ground,site,level,water){
  const {x,y,z}=site
  if(Math.abs(y-level)>1.6||!supportedPost(ground,site,water))return false
  for(const sign of [-1,1]){
    const east=ground.height(wrap(x+sign),z)
    const south=ground.height(x,wrap(z+sign))
    if(!(Math.abs(east-y)<=1&&Math.abs(south-y)<=1))return false
  }
  return true
}

function occupies(site,building){
  // Current outposts save kind, x and z. Their foundation is a 3 m square.
  const halfWidth=(building.w??3)/2,halfDepth=(building.d??3)/2
  return Math.abs(delta(site.x-building.x))<halfWidth+1&&
    Math.abs(delta(site.z-building.z))<halfDepth+1
}

export function findPostSite(ground,p,{
  riding=false,heading=p.heading,park,posts=[],buildings=[],plots={},free,water=-Infinity
}){
  if(![p.x,p.z,heading].every(Number.isFinite)||p.grounded===false)return null
  const level=p.y??ground.height(p.x,p.z)
  if(!Number.isFinite(level))return null
  const car=riding?p:park
  const aim=heading+(riding?Math.PI/2:0)
  const reserved=Object.values(plots)
  for(const offset of offsets){
    const bearing=aim+offset
    const x=centre(p.x+3*Math.sin(bearing)),z=centre(p.z-3*Math.cos(bearing))
    const site={x,z,y:ground.height(x,z)}
    if(distance(site,p)>4||car&&distance(site,car)<2.2)continue
    if(distance(site,depot)<2.2||reserved.some(plot=>distance(site,plot)<2.1))continue
    if(buildings.some(b=>occupies(site,b))||posts.some(post=>distance(site,post)<20))continue
    // The expedition owns ship, ramp, wildlife, relay and camp collisions.
    if(!free(site,.53)||!foundation(ground,site,level,water))continue
    return site
  }
  return null
}

// The existing inventory transaction runs once, including kit recovery.
export function usePost(ground,survey,p,options){
  const {speed,water=-Infinity,craft}=options
  const {posts}=survey.state
  const level=p.y??ground.height(p.x,p.z)
  const nearby=posts.some(post=>distance(post,p)<=4&&Math.abs(post.y-level)<5)
  // The original U action checks speed only while driving.
  const slow=!options.riding||Number.isFinite(speed)&&Math.abs(speed)<=1
  if(!slow||p.grounded===false)return '평지에 멈춘 뒤 U로 보급소를 설치하세요.'
  if(!nearby&&posts.some(post=>distance(post,p)<20))return '다른 보급소에서 20m 이상 떨어지세요.'
  const site=!nearby?findPostSite(ground,p,{...options,posts}):null
  if(!nearby&&!site)return '보급소를 세울 평지와 여유 공간이 필요합니다.'
  const count=posts.length
  const previous=nearby&&posts.find(post=>distance(post,p)<=4&&Math.abs(post.y-level)<5)
  const result=survey.station(p,0,water,site,craft)
  if(posts.length<count)return previous.name+' 회수 · 키트 '+survey.state.kits
  if(posts.length>count)return posts.at(-1).name+' 설치 · 10m 이내 충전 · 4m 이내 회수 · 키트 '+survey.state.kits
  return result
}
